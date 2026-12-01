import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { SemanticOperationResultEnvelope } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  CSV_LIMITS,
  readImportCsv,
  RecordImportInputError,
} from '../../packages/postgres-provider/src/record-import-csv.js';
import {
  bindImportColumns,
  importRecordValues,
  importResultDigest,
  suggestImportMapping,
  type ScalarImportField,
} from '../../packages/postgres-provider/src/record-import-mapping.js';

const code: ScalarImportField = {
  fieldId: 'acme.sales:field.code',
  label: 'Customer Code',
  type: { kind: 'textFieldType', maximumLength: 120, schemaVersion: 'v1' },
};
const name: ScalarImportField = {
  ...code,
  fieldId: 'acme.sales:field.name',
  label: 'Trading Name',
};
const company = '11111111-1111-4111-8111-111111111111';
const csv = (source: string) => readImportCsv([Buffer.from(source)]);

test('a fragmented CSV preserves the original bytes, literal text, quoted delimiters, newlines and escaped quotes', async () => {
  const bytes = Buffer.from(
    '\ufeffCustomer Code,Trading Name\r\n001,"Apex, West"\r\nc-001,"Apex ""Service""\r\nFloor 2"\r\nC-003,\'北海道\n',
  );
  const parsed = await readImportCsv(
    Array.from(bytes, (byte) => Uint8Array.of(byte)),
  );
  assert.deepEqual(parsed.bytes, bytes);
  assert.equal(parsed.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(parsed.headers, ['Customer Code', 'Trading Name']);
  assert.deepEqual(parsed.rows, [
    ['001', 'Apex, West'],
    ['c-001', 'Apex "Service"\r\nFloor 2'],
    ['C-003', "'北海道"],
  ]);
  assert.deepEqual((await csv('Code,Name\n1,\n')).rows, [['1', '']]);
});

test('a refusal identifies the logical data record and column, including invalid UTF-8 in a later cell', async () => {
  const cases = [
    ['A, A,A\n', 'import.invalidHeader', 0, 3],
    ['A, \n', 'import.invalidHeader', 0, 2],
    ['A,B\n1\n', 'import.columnCount', 1, 2],
    ['A,B\n1,2,3', 'import.columnCount', 1, 3],
    ['A,B\n1,"wrong', 'import.invalidQuote', 1, 2],
    ['A,B\n1,"two"xxx', 'import.invalidQuote', 1, 2],
    ['A\nhello"x"', 'import.invalidQuote', 1, 1],
    ['A\n1\r2', 'import.invalidNewline', 1, 1],
  ] as const;
  for (const [source, code, row, column] of cases) {
    await assert.rejects(
      csv(source),
      (e: unknown) =>
        e instanceof RecordImportInputError &&
        e.code === code &&
        e.row === row &&
        e.column === column,
      source,
    );
  }
  await assert.rejects(
    readImportCsv([Buffer.from('A,B\na,b\nc,'), Uint8Array.of(0xc0, 0x80)]),
    (e: unknown) =>
      e instanceof RecordImportInputError &&
      e.code === 'import.invalidUtf8' &&
      e.row === 2 &&
      e.column === 2,
  );
});

test('the parser stops at byte, row, column and decoded-cell boundaries while consuming the stream', async () => {
  const cases = [
    [Buffer.alloc(CSV_LIMITS.bytes + 1), 'import.fileTooLarge'],
    [Buffer.from('A\n' + '1\n'.repeat(201)), 'import.tooManyRecords'],
    [
      Buffer.from(
        Array.from({ length: 65 }, (_, i) => String(i)).join(',') + '\n',
      ),
      'import.tooManyColumns',
    ],
    [Buffer.from('A\n"' + 'é'.repeat(8193)), 'import.cellTooLarge'],
  ] as const;
  for (const [bytes, code] of cases) {
    async function* oversized() {
      yield bytes;
      assert.fail('an oversized upload requested another chunk');
    }
    await assert.rejects(readImportCsv(oversized()), { code });
  }
  assert.equal(
    (await csv('A\n"' + 'é'.repeat(8192) + '"')).rows[0]![0]!.length,
    8192,
  );
  assert.equal((await csv('A\n' + '1\n'.repeat(200))).rows.length, 200);
  await assert.rejects(
    readImportCsv([Buffer.from('A\n1\n2')], { records: 1 }),
    { code: 'import.tooManyRecords' },
  );
});

test('mapping suggests exact IDs before unique labels and hashes every ordinal, including ignored columns', () => {
  const secondLabel = { ...code, label: name.label };
  assert.deepEqual(
    suggestImportMapping(
      [name.fieldId, name.label, 'Other'],
      [name, secondLabel],
    ),
    [name.fieldId, undefined, undefined],
  );
  const headers = [code.label, name.label, 'Other'];
  const fields = [code, name];
  const choices = [
    ...(suggestImportMapping(headers.slice(0, 2), fields) as string[]),
    null,
  ];
  const mapping = bindImportColumns(headers, fields, choices);
  assert.deepEqual(
    {
      ...importRecordValues(mapping.columns, ['0001', '', 'scope'], 1, company),
    },
    { [code.fieldId]: '0001' },
  );
  assert.notEqual(
    mapping.digest,
    bindImportColumns(headers, fields, [name.fieldId, code.fieldId, null])
      .digest,
  );
  for (const choice of [
    [null, null, null],
    [code.fieldId, code.fieldId, null],
    [name.fieldId, 'legalEntityId', null],
    [code.fieldId],
  ])
    assert.throws(() => bindImportColumns(headers, fields, choice), {
      code: 'import.invalidMapping',
    });
});

test('money uses the declared exponent and sign, preserving exact minor units, omission and zero', () => {
  const money: ScalarImportField = {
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
  const value = (s: string, field = money) =>
    importRecordValues([field], [s], 2, company)[money.fieldId];
  assert.equal(value('90071992547409.93'), '90071992547409.93');
  assert.equal(value('0.00'), '0');
  assert.equal(value(''), undefined);
  assert.equal(value('00012.3400'), '12.34');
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
    assert.throws(() => value(s), {
      code: 'import.invalidScalar',
      row: 2,
      column: 1,
      fieldId: money.fieldId,
    });
  assert.equal(value('-0.02', { ...money, signed: true }), '-0.02');
});

test('a logical date-time passes the writer a typed civil entry with the job company', () => {
  const field: ScalarImportField = {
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
  const values = importRecordValues(
    [field],
    [JSON.stringify(entry)],
    3,
    company,
  );
  assert.deepEqual(values[field.fieldId], { ...entry, companyId: company });
  assert.throws(
    () =>
      importRecordValues(
        [field],
        [JSON.stringify({ ...entry, companyId: company })],
        3,
        company,
      ),
    { code: 'import.invalidScalar' },
  );
});

test('the entire typed result is compared, with only declared provisional leaves masked', () => {
  const result: SemanticOperationResultEnvelope = {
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
    trust: { ...result.trust!, invocationId: 'i2' },
  };
  assert.equal(
    importResultDigest(result, paths),
    importResultDigest(changedId, paths),
  );
  assert.notEqual(
    importResultDigest(result, []),
    importResultDigest(changedId, []),
  );
  assert.notEqual(
    importResultDigest(result, paths),
    importResultDigest(
      { ...result, capabilityResult: { newFact: true } },
      paths,
    ),
  );
  assert.notEqual(
    importResultDigest(result, paths),
    importResultDigest(
      {
        ...result,
        readBack: { ...result.readBack!, values: { [code.fieldId]: '002' } },
      },
      paths,
    ),
  );
  assert.throws(() => importResultDigest(result, [['readBack']]));
});
