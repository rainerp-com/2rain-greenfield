"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const record_import_csv_js_1 = require("../../packages/postgres-provider/src/record-import-csv.js");
const record_import_mapping_js_1 = require("../../packages/postgres-provider/src/record-import-mapping.js");
const code = {
    fieldId: 'acme.sales:field.code',
    label: 'Customer Code',
    type: { kind: 'textFieldType', maximumLength: 120, schemaVersion: 'v1' },
};
const name = {
    ...code,
    fieldId: 'acme.sales:field.name',
    label: 'Trading Name',
};
const company = '11111111-1111-4111-8111-111111111111';
const csv = (source) => (0, record_import_csv_js_1.readImportCsv)([Buffer.from(source)]);
(0, node_test_1.default)('a fragmented CSV preserves the original bytes, literal text, quoted delimiters, newlines and escaped quotes', async () => {
    const bytes = Buffer.from('\ufeffCustomer Code,Trading Name\r\n001,"Apex, West"\r\nc-001,"Apex ""Service""\r\nFloor 2"\r\nC-003,\'北海道\n');
    const parsed = await (0, record_import_csv_js_1.readImportCsv)(Array.from(bytes, (byte) => Uint8Array.of(byte)));
    strict_1.default.deepEqual(parsed.bytes, bytes);
    strict_1.default.equal(parsed.sha256, (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex'));
    strict_1.default.deepEqual(parsed.headers, ['Customer Code', 'Trading Name']);
    strict_1.default.deepEqual(parsed.rows, [
        ['001', 'Apex, West'],
        ['c-001', 'Apex "Service"\r\nFloor 2'],
        ['C-003', "'北海道"],
    ]);
    strict_1.default.deepEqual((await csv('Code,Name\n1,\n')).rows, [['1', '']]);
});
(0, node_test_1.default)('a refusal identifies the logical data record and column, including invalid UTF-8 in a later cell', async () => {
    const cases = [
        ['A, A,A\n', 'import.invalidHeader', 0, 3],
        ['A, \n', 'import.invalidHeader', 0, 2],
        ['A,B\n1\n', 'import.columnCount', 1, 2],
        ['A,B\n1,2,3', 'import.columnCount', 1, 3],
        ['A,B\n1,"wrong', 'import.invalidQuote', 1, 2],
        ['A,B\n1,"two"xxx', 'import.invalidQuote', 1, 2],
        ['A\nhello"x"', 'import.invalidQuote', 1, 1],
        ['A\n1\r2', 'import.invalidNewline', 1, 1],
    ];
    for (const [source, code, row, column] of cases) {
        await strict_1.default.rejects(csv(source), (e) => e instanceof record_import_csv_js_1.RecordImportInputError &&
            e.code === code &&
            e.row === row &&
            e.column === column, source);
    }
    await strict_1.default.rejects((0, record_import_csv_js_1.readImportCsv)([Buffer.from('A,B\na,b\nc,'), Uint8Array.of(0xc0, 0x80)]), (e) => e instanceof record_import_csv_js_1.RecordImportInputError &&
        e.code === 'import.invalidUtf8' &&
        e.row === 2 &&
        e.column === 2);
});
(0, node_test_1.default)('the parser stops at byte, row, column and decoded-cell boundaries while consuming the stream', async () => {
    const cases = [
        [Buffer.alloc(record_import_csv_js_1.CSV_LIMITS.bytes + 1), 'import.fileTooLarge'],
        [Buffer.from('A\n' + '1\n'.repeat(201)), 'import.tooManyRecords'],
        [
            Buffer.from(Array.from({ length: 65 }, (_, i) => String(i)).join(',') + '\n'),
            'import.tooManyColumns',
        ],
        [Buffer.from('A\n"' + 'é'.repeat(8193)), 'import.cellTooLarge'],
    ];
    for (const [bytes, code] of cases) {
        async function* oversized() {
            yield bytes;
            strict_1.default.fail('an oversized upload requested another chunk');
        }
        await strict_1.default.rejects((0, record_import_csv_js_1.readImportCsv)(oversized()), { code });
    }
    strict_1.default.equal((await csv('A\n"' + 'é'.repeat(8192) + '"')).rows[0][0].length, 8192);
    strict_1.default.equal((await csv('A\n' + '1\n'.repeat(200))).rows.length, 200);
    await strict_1.default.rejects((0, record_import_csv_js_1.readImportCsv)([Buffer.from('A\n1\n2')], { records: 1 }), { code: 'import.tooManyRecords' });
});
(0, node_test_1.default)('mapping suggests exact IDs before unique labels and hashes every ordinal, including ignored columns', () => {
    const secondLabel = { ...code, label: name.label };
    strict_1.default.deepEqual((0, record_import_mapping_js_1.suggestImportMapping)([name.fieldId, name.label, 'Other'], [name, secondLabel]), [name.fieldId, undefined, undefined]);
    const headers = [code.label, name.label, 'Other'];
    const fields = [code, name];
    const choices = [
        ...(0, record_import_mapping_js_1.suggestImportMapping)(headers.slice(0, 2), fields),
        null,
    ];
    const mapping = (0, record_import_mapping_js_1.bindImportColumns)(headers, fields, choices);
    strict_1.default.deepEqual({
        ...(0, record_import_mapping_js_1.importRecordValues)(mapping.columns, ['0001', '', 'scope'], 1, company),
    }, { [code.fieldId]: '0001' });
    strict_1.default.notEqual(mapping.digest, (0, record_import_mapping_js_1.bindImportColumns)(headers, fields, [name.fieldId, code.fieldId, null])
        .digest);
    for (const choice of [
        [null, null, null],
        [code.fieldId, code.fieldId, null],
        [name.fieldId, 'legalEntityId', null],
        [code.fieldId],
    ])
        strict_1.default.throws(() => (0, record_import_mapping_js_1.bindImportColumns)(headers, fields, choice), {
            code: 'import.invalidMapping',
        });
});
(0, node_test_1.default)('money uses the declared exponent and sign, preserving exact minor units, omission and zero', () => {
    const money = {
        fieldId: 'acme.sales:field.amount',
        label: 'Amount',
        type: {
            kind: 'moneyFieldType',
            schemaVersion: 'v1',
            currencyCode: 'CAD',
            minorUnit: 2,
            precision: 38,
            scale: 2,
            representation: 'canonicalString',
        },
    };
    const value = (s, field = money) => (0, record_import_mapping_js_1.importRecordValues)([field], [s], 2, company)[money.fieldId];
    strict_1.default.equal(value('90071992547409.93'), '90071992547409.93');
    strict_1.default.equal(value('0.00'), '0');
    strict_1.default.equal(value(''), undefined);
    strict_1.default.equal(value('00012.3400'), '12.34');
    for (const s of [
        '12.345',
        '(100.00)',
        '$100.00',
        '-100.00',
        '1,000.00',
        '1e3',
        ' 1',
        '1.',
    ])
        strict_1.default.throws(() => value(s), {
            code: 'import.invalidScalar',
            row: 2,
            column: 1,
            fieldId: money.fieldId,
        });
    strict_1.default.equal(value('-0.02', { ...money, signed: true }), '-0.02');
});
(0, node_test_1.default)('a logical date-time passes the writer a typed civil entry with the job company', () => {
    const field = {
        ...code,
        dateTime: 'companyBusinessCalendar',
        type: {
            kind: 'dateTimeFieldType',
            precision: 'millisecond',
            timezoneSemantics: 'utcInstant',
            schemaVersion: 'v1',
        },
    };
    const civil = '2026-11-01T01:30';
    const entry = {
        schemaVersion: 'northstar.date-time-value/v1',
        civil,
        offsetSeconds: -25200,
    };
    const values = (0, record_import_mapping_js_1.importRecordValues)([field], [JSON.stringify(entry)], 3, company);
    strict_1.default.deepEqual(values[field.fieldId], { ...entry, companyId: company });
    strict_1.default.throws(() => (0, record_import_mapping_js_1.importRecordValues)([field], [JSON.stringify({ ...entry, companyId: company })], 3, company), { code: 'import.invalidScalar' });
});
(0, node_test_1.default)('the entire typed result is compared, with only declared provisional leaves masked', () => {
    const result = {
        kind: 'semanticOperationResult',
        schemaVersion: 'northstar.semantic-operation-result/v1',
        operationId: 'acme.sales:operation.create',
        outcome: 'succeeded',
        unsupportedReason: null,
        readBack: {
            entityId: 'acme.sales:entity.master',
            recordId: company,
            archived: false,
            revision: 1,
            values: { [code.fieldId]: '001' },
        },
        trust: {
            changeDocumentId: 'c',
            domainEventId: 'd',
            invocationId: 'i',
            outboxId: 'o',
        },
    };
    const paths = [['trust', 'invocationId']];
    const changedId = {
        ...result,
        trust: { ...result.trust, invocationId: 'i2' },
    };
    strict_1.default.equal((0, record_import_mapping_js_1.importResultDigest)(result, paths), (0, record_import_mapping_js_1.importResultDigest)(changedId, paths));
    strict_1.default.notEqual((0, record_import_mapping_js_1.importResultDigest)(result, []), (0, record_import_mapping_js_1.importResultDigest)(changedId, []));
    strict_1.default.notEqual((0, record_import_mapping_js_1.importResultDigest)(result, paths), (0, record_import_mapping_js_1.importResultDigest)({ ...result, capabilityResult: { newFact: true } }, paths));
    strict_1.default.notEqual((0, record_import_mapping_js_1.importResultDigest)(result, paths), (0, record_import_mapping_js_1.importResultDigest)({
        ...result,
        readBack: { ...result.readBack, values: { [code.fieldId]: '002' } },
    }, paths));
    strict_1.default.throws(() => (0, record_import_mapping_js_1.importResultDigest)(result, [['readBack']]));
});
