"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * AIM-0: the AI-import fixture corpus and its gold answers agree with the
 * files, the files are exactly what the business modules say, and the gold
 * names only fields the release really has. Tests only; no product code.
 *
 * The readers here are test oracles for files this corpus wrote itself (stored
 * zip, inline strings, uncompressed PDF text). They are not an import parser.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const patch_js_1 = require("../../packages/customization/src/patch.js");
const record_import_csv_js_1 = require("../../packages/postgres-provider/src/record-import-csv.js");
const build_js_1 = require("../fixtures/ai-import/build.js");
const gold_js_1 = require("../fixtures/ai-import/gold.js");
const corpus = (0, build_js_1.buildCorpus)();
// ------------------------------------------------------------ oracles
function csvRecords(bytes, delimiter) {
    let text = bytes.toString('utf8');
    if (text.charCodeAt(0) === 0xfeff)
        text = text.slice(1);
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    const endCell = () => {
        row.push(cell);
        cell = '';
    };
    const endRow = () => {
        endCell();
        rows.push(row);
        row = [];
    };
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"' && text[i + 1] === '"') {
                cell += '"';
                i++;
            }
            else if (ch === '"')
                quoted = false;
            else
                cell += ch;
        }
        else if (ch === '"')
            quoted = true;
        else if (ch === delimiter)
            endCell();
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n')
                i++;
            endRow();
        }
        else
            cell += ch;
    }
    if (cell !== '' || row.length)
        endRow();
    return rows;
}
function zipEntries(bytes) {
    const entries = new Map();
    let at = 0;
    while (bytes.readUInt32LE(at) === 0x04034b50) {
        strict_1.default.equal(bytes.readUInt16LE(at + 8), 0, 'stored entries only');
        const size = bytes.readUInt32LE(at + 18);
        const nameLength = bytes.readUInt16LE(at + 26);
        const name = bytes.toString('utf8', at + 30, at + 30 + nameLength);
        const start = at + 30 + nameLength;
        entries.set(name, bytes.subarray(start, start + size));
        at = start + size;
    }
    return entries;
}
const unescapeXml = (text) => text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
function columnIndex(ref) {
    let n = 0;
    for (const ch of ref.replace(/\d+$/u, ''))
        n = n * 26 + ch.charCodeAt(0) - 64;
    return n - 1;
}
function xlsxSheets(bytes) {
    const entries = zipEntries(bytes);
    const workbook = entries.get('xl/workbook.xml').toString('utf8');
    const names = [...workbook.matchAll(/<sheet name="([^"]*)"/gu)].map((m) => unescapeXml(m[1]));
    const sheets = new Map();
    for (const [i, name] of names.entries()) {
        const xml = entries.get(`xl/worksheets/sheet${i + 1}.xml`).toString();
        const rows = [];
        const serialDateColumns = new Set();
        for (const rowMatch of xml.matchAll(/<row r="(\d+)">(.*?)<\/row>/gu)) {
            const row = [];
            for (const c of rowMatch[2].matchAll(/<c r="([A-Z]+\d+)"([^>]*)>(.*?)<\/c>/gu)) {
                const index = columnIndex(c[1]);
                while (row.length < index)
                    row.push('');
                const inline = /<t[^>]*>(.*?)<\/t>/u.exec(c[3]);
                row.push(inline ? unescapeXml(inline[1]) : /<v>(.*?)<\/v>/u.exec(c[3])[1]);
                if (c[2].includes('s="2"'))
                    serialDateColumns.add(index);
            }
            rows[Number(rowMatch[1]) - 1] = row;
        }
        for (let r = 0; r < rows.length; r++)
            rows[r] ??= [];
        sheets.set(name, {
            rows,
            formulas: (xml.match(/<f>/gu) ?? []).length,
            serialDateColumns,
        });
    }
    return sheets;
}
function pdfPages(bytes) {
    const text = bytes.toString('latin1');
    strict_1.default.ok(text.startsWith('%PDF-1.4\n'));
    const pages = [];
    for (const stream of text.matchAll(/stream\n([\s\S]*?)endstream/gu)) {
        const lines = [];
        for (const m of stream[1].matchAll(/BT \/F1 (\d+) Tf \d+ (\d+) Td \(((?:\\.|[^\\)])*)\) Tj ET/gu))
            lines.push({
                size: Number(m[1]),
                y: Number(m[2]),
                text: m[3].replace(/\\(.)/gu, '$1'),
            });
        pages.push(lines);
    }
    return pages;
}
/** Table rows from table-sized text (9pt), the repeated header dropped. */
function pdfTable(pages) {
    const rows = [];
    for (const page of pages) {
        const byY = new Map();
        for (const line of page.filter((l) => l.size === 9))
            byY.set(line.y, [...(byY.get(line.y) ?? []), line.text]);
        const pageRows = [...byY.entries()]
            .sort(([a], [b]) => b - a)
            .map(([, cells]) => cells);
        if (rows.length && pageRows.length) {
            strict_1.default.deepEqual(pageRows[0], rows[0], 'continued header repeats');
            pageRows.shift();
        }
        rows.push(...pageRows);
    }
    return rows;
}
// ------------------------------------------------------------ helpers
const fold = (value) => value.trim().replace(/\s+/gu, ' ').toLowerCase();
/** Exact decimal to scaled integer at scale 4: no float on any path. */
function minor(raw, separator = '.') {
    let text = raw.trim().replace(/^\$/u, '');
    text =
        separator === ','
            ? text.replaceAll('.', '').replace(',', '.')
            : text.replaceAll(',', '');
    const m = /^(-?)(\d+)(?:\.(\d{1,4}))?$/u.exec(text);
    strict_1.default.ok(m, `not an exact decimal: ${JSON.stringify(raw)}`);
    const value = BigInt(m[2] + (m[3] ?? '').padEnd(4, '0'));
    return m[1] ? -value : value;
}
const isDecimal = (raw, separator = '.') => {
    try {
        minor(raw, separator);
        return true;
    }
    catch {
        return false;
    }
};
const show = (scaled, places = 2) => {
    const negative = scaled < 0n;
    const abs = (negative ? -scaled : scaled).toString().padStart(5, '0');
    const whole = abs.slice(0, -4);
    const fraction = abs.slice(-4, -4 + places);
    return (negative ? '-' : '') + whole + '.' + fraction;
};
/** Rows that are not records at all: never values of a column. */
const STRUCTURAL = new Set([
    'title',
    'blank',
    'groupHeader',
    'subtotal',
    'grandTotal',
    'wrongColumnCount',
]);
function loadTables(built) {
    const bytesOf = new Map(built.files.map((f) => [f.path, f.bytes]));
    const sheetCache = new Map();
    const gridOf = (gold) => {
        const bytes = bytesOf.get(gold.file);
        const format = built.gold.files.find((f) => f.path === gold.file).format;
        if (format === 'csv')
            return csvRecords(bytes, semicolonFile(bytes) ? ';' : ',');
        if (format === 'pdf')
            return pdfTable(pdfPages(bytes));
        if (!sheetCache.has(gold.file))
            sheetCache.set(gold.file, xlsxSheets(bytes));
        return sheetCache.get(gold.file).get(gold.sheet).rows;
    };
    return built.gold.tables.map((gold) => {
        const grid = gridOf(gold);
        const headerRow = gold.headerRow ?? 0;
        const header = headerRow ? grid[headerRow - 1] : [];
        const body = grid
            .slice(headerRow)
            .map((cells, i) => [headerRow + 1 + i, cells]);
        const reason = new Map(gold.nonImportRows.map((r) => [r.row, r.reason]));
        const held = new Set(gold.nonImportRows.map((r) => r.row));
        for (const group of gold.duplicateGroups)
            for (const n of group.rows.slice(1))
                held.add(n);
        return {
            gold,
            format: built.gold.files.find((f) => f.path === gold.file).format,
            grid,
            header,
            body,
            col: (name) => {
                const index = header.indexOf(name);
                strict_1.default.ok(index >= 0, `${gold.id}: no column ${name}`);
                return index;
            },
            row: (n) => {
                const found = body.find(([r]) => r === n);
                strict_1.default.ok(found, `${gold.id}: no row ${n}`);
                return found[1];
            },
            records: body.filter(([n]) => {
                const r = reason.get(n);
                return !r || !STRUCTURAL.has(r);
            }),
            held,
        };
    });
}
/** The semicolon file is the only one whose header has no comma at all. */
function semicolonFile(bytes) {
    const firstLine = bytes.toString('utf8').split(/\r?\n/u)[0];
    return firstLine.includes(';') && !firstLine.includes(',');
}
const RELEASE = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const releaseField = (entity, field) => RELEASE.fields.find((f) => f.fieldId === `northstar.app:field.${field}` &&
    f.entity.targetId === `northstar.app:entity.${entity}`);
// ------------------------------------------------------------ derived facts
const cell = (table, cells, header) => cells[table.col(header)] ?? '';
/** The source key of a row, case- and space-folded (the target collation). */
const keyOf = (table, cells) => table.gold.sourceKey.map((k) => fold(cell(table, cells, k))).join('\u0000');
/** Distinct values of a column over record rows, folded. */
const folded = (table, header) => new Set(table.records
    .map(([, cells]) => cell(table, cells, header))
    .filter((v) => v.trim() !== '')
    .map(fold));
/** Distinct source values a relation finds, the misses and the containment
 * (AI-IMPORT §3: >= 95% of distinct values contained). */
function relationFacts(tables, r) {
    const from = tables.get(r.from.table);
    const target = folded(tables.get(r.to.table), r.to.column);
    const raw = [
        ...new Set(from.records
            .map(([, cells]) => cell(from, cells, r.from.column))
            .filter((v) => v.trim() !== '')),
    ];
    const distinct = new Set(raw.map(fold));
    const contained = [...distinct].filter((v) => target.has(v)).length;
    return {
        target,
        misses: raw.filter((v) => !target.has(fold(v))),
        distinct: distinct.size,
        contained,
        meetsThreshold: contained * 100 >= distinct.size * 95,
    };
}
/** Rows the bytes say carry each reason. A row can carry several; gold names
 * one, so the check is: every gold reason is carried, and every carried
 * reason is on a row that is held. */
function carriedReasons(table, tables, relations) {
    const t = table.gold;
    const out = new Map();
    const mark = (reason, n) => out.set(reason, (out.get(reason) ?? new Set()).add(n));
    const links = relations
        .filter((r) => r.linked && r.from.table === t.id)
        .map((r) => ({ r, facts: relationFacts(tables, r) }));
    const typed = t.columns.filter((c) => ['money', 'decimal', 'integer'].includes(c.type));
    for (const [n, cells] of table.body) {
        const first = (cells[0] ?? '').trim();
        const rest = cells.slice(1).every((v) => v.trim() === '');
        if (cells.every((v) => v.trim() === ''))
            mark('blank', n);
        else if (/^TOTAL$/iu.test(first))
            mark('grandTotal', n);
        else if (/^Total /u.test(first))
            mark('subtotal', n);
        else if (rest && t.columns.length > 1)
            mark('groupHeader', n);
        if (table.format === 'csv' && cells.length !== table.header.length)
            mark('wrongColumnCount', n);
        if (t.sourceKey?.some((k) => cell(table, cells, k).trim() === ''))
            mark('blankKey', n);
        for (const c of t.columns) {
            const v = cell(table, cells, c.header);
            if (c.map.kind === 'openingQuantity' && v.trim().startsWith('-'))
                mark('negativeQuantity', n);
            if (typed.includes(c) &&
                v.trim() !== '' &&
                !isDecimal(v, c.decimalSeparator))
                mark('typeMiss', n);
        }
        if (t.arithmetic) {
            const values = [t.arithmetic.total, ...t.arithmetic.parts].map((h) => cell(table, cells, h));
            if (values.every((v) => isDecimal(v))) {
                const [total, ...parts] = values.map((v) => minor(v));
                if (parts.reduce((a, b) => a + b, 0n) !== total)
                    mark('arithmeticMismatch', n);
            }
        }
        if (t.stock?.unit) {
            const u = t.stock.unit;
            const items = tables.get(u.baseUnitTable);
            const item = items.records.find(([, c]) => fold(cell(items, c, items.gold.sourceKey[0])) ===
                fold(cell(table, cells, t.stock.itemColumn)));
            if (item &&
                fold(cell(items, item[1], u.baseUnitColumn)) !==
                    fold(cell(table, cells, u.column)))
                mark('nonBaseUnit', n);
        }
        for (const { r, facts } of links) {
            const v = cell(table, cells, r.from.column);
            if (v.trim() !== '' && !facts.target.has(fold(v)))
                mark('unknownReference', n);
        }
    }
    return out;
}
const KEYED_PURPOSES = new Set([
    'document',
    'openingOpenItems',
    'openingStock',
]);
function dispositionProblem(t, d) {
    if (d.kind === 'field') {
        if (t.kind !== 'existingType')
            return 'field on a type that is not released';
        if (!releaseField(t.type, d.field))
            return `${t.type}.${d.field} missing`;
        for (const id of d.alsoAccept ?? [])
            if (!releaseField(t.type, id))
                return `${t.type}.${id} missing`;
    }
    if (d.kind === 'newField' &&
        !patch_js_1.CUSTOM_FIELD_TYPES.includes(d.type))
        return `${d.type} is not a custom field type`;
    if (d.kind === 'relatedRecord' && !releaseField(d.type, d.field))
        return `${d.type}.${d.field} missing`;
    return undefined;
}
const digits = (text) => text.replace(/\D/gu, '');
function luhnValid(number) {
    const ds = digits(number);
    let sum = 0;
    for (let i = 0; i < ds.length; i++) {
        let d = Number(ds[ds.length - 1 - i]);
        if (i % 2 === 1)
            d = d * 2 > 9 ? d * 2 - 9 : d * 2;
        sum += d;
    }
    return ds.length >= 12 && sum % 10 === 0;
}
// ------------------------------------------------------------ tests
(0, node_test_1.default)('AIM-0 corpus: five target businesses, every required case present', () => {
    strict_1.default.deepEqual(corpus.map((b) => b.gold.shape).sort(), [
        'distribution',
        'fabrication',
        'handyman',
        'logistics',
        'rental-repair',
    ]);
    const present = new Set(corpus.flatMap((b) => b.gold.cases));
    const missing = gold_js_1.REQUIRED_CASES.filter((c) => !present.has(c));
    strict_1.default.deepEqual(missing, [], 'every case the design asks for is present');
    strict_1.default.equal(build_js_1.BUSINESSES.length, 5);
});
(0, node_test_1.default)('AIM-0 corpus: committed files and gold are exactly what the modules build', async () => {
    for (const built of corpus) {
        for (const file of built.files) {
            const path = (0, node_path_1.join)(build_js_1.CORPUS_DIR, built.dir, file.path);
            strict_1.default.ok((0, node_fs_1.existsSync)(path), `${path} is committed`);
            strict_1.default.ok((0, node_fs_1.readFileSync)(path).equals(file.bytes), `${built.dir}/${file.path} drifted: run node --import tsx test/fixtures/ai-import/build.ts`);
        }
        const goldPath = (0, node_path_1.join)(build_js_1.CORPUS_DIR, built.dir, 'gold.json');
        strict_1.default.equal((0, node_fs_1.readFileSync)(goldPath, 'utf8'), await (0, build_js_1.goldJson)(built));
        strict_1.default.deepEqual(JSON.parse((0, node_fs_1.readFileSync)(goldPath, 'utf8')), built.gold);
        for (const file of built.gold.files)
            strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
                .update((0, node_fs_1.readFileSync)((0, node_path_1.join)(build_js_1.CORPUS_DIR, built.dir, file.path)))
                .digest('hex'), file.sha256);
    }
});
(0, node_test_1.default)('AIM-0 corpus: every CSV with commas reads under the shipped CSV limits', async () => {
    for (const built of corpus)
        for (const file of built.files) {
            if (!file.path.endsWith('.csv') || semicolonFile(file.bytes))
                continue;
            const oracle = csvRecords(file.bytes, ',');
            const ragged = oracle.findIndex((r) => r.length !== oracle[0].length);
            if (ragged >= 0) {
                // A ragged row is refused by the shipped reader, at that record.
                await strict_1.default.rejects((0, record_import_csv_js_1.readImportCsv)([file.bytes]), (error) => error instanceof record_import_csv_js_1.RecordImportInputError &&
                    error.code === 'import.columnCount' &&
                    error.row === ragged, `${file.path}: refused at record ${ragged}`);
                continue;
            }
            const parsed = await (0, record_import_csv_js_1.readImportCsv)([file.bytes]);
            strict_1.default.deepEqual(parsed.headers, oracle[0], `${file.path} header`);
            strict_1.default.deepEqual(parsed.rows, oracle.slice(1), `${file.path} rows`);
        }
});
(0, node_test_1.default)('AIM-0 corpus: files, tables and companies are wired', () => {
    for (const built of corpus) {
        const g = built.gold;
        const companies = new Set(g.companies.map((c) => c.id));
        const files = new Set(g.files.map((f) => f.path));
        const tableIds = new Set();
        for (const t of g.tables) {
            strict_1.default.ok(!tableIds.has(t.id), `${t.id} unique`);
            tableIds.add(t.id);
            strict_1.default.ok(files.has(t.file), `${t.id} file exists`);
            strict_1.default.ok(companies.has(t.company), `${t.id} company`);
            strict_1.default.equal(g.files.find((f) => f.path === t.file).company, t.company);
            strict_1.default.equal(t.stableRowIdentity, t.sourceKey !== null, t.id);
            if (t.kind === 'existingType')
                strict_1.default.ok(t.type, t.id);
            if (t.kind === 'newRecordType')
                strict_1.default.ok(t.newType, t.id);
            if (t.kind === 'lineTableOf') {
                strict_1.default.ok(t.lineOf && tableIds.has(t.lineOf), `${t.id} parent`);
                strict_1.default.ok(t.columns.some((c) => c.map.kind === 'link' && c.map.to === t.lineOf), `${t.id} links its parent`);
            }
            if (t.kind === 'notData')
                strict_1.default.equal(t.importRows, 0);
            for (const other of ['reExportOf', 'resortOf'])
                if (t[other])
                    strict_1.default.ok(tableIds.has(t[other]), `${t.id} ${other}`);
        }
        for (const f of g.files)
            strict_1.default.ok(g.tables.some((t) => t.file === f.path), `${f.path} has a gold table`);
        for (const r of g.relations) {
            strict_1.default.ok(tableIds.has(r.from.table), r.from.table);
            strict_1.default.ok(tableIds.has(r.to.table), r.to.table);
        }
    }
});
(0, node_test_1.default)('AIM-0 gold: refusals, keys and column contracts', () => {
    for (const built of corpus)
        for (const t of built.gold.tables) {
            const at = `${built.dir}/${t.id}`;
            // AI-IMPORT §4 [A12]: documents and money rows without a source key are
            // refused; only a keyless master may import (after the person's tick).
            const needsKey = t.kind !== 'notData' &&
                t.kind !== 'aiReadTable' &&
                t.purposes.some((p) => KEYED_PURPOSES.has(p));
            strict_1.default.equal(t.refused === 'noSourceKey', needsKey && t.sourceKey === null, `${at}: a keyless document or money table is refused (aiImport.noSourceKey)`);
            if (t.refused)
                strict_1.default.equal(t.importRows, 0, `${at}: refused imports 0`);
            // The key columns are exactly the source key.
            strict_1.default.deepEqual(t.columns.filter((c) => c.key).map((c) => c.header), t.columns
                .filter((c) => t.sourceKey?.includes(c.header))
                .map((c) => c.header), `${at}: key columns are the source key`);
            for (const k of t.sourceKey ?? [])
                strict_1.default.ok(t.columns.some((c) => c.header === k && c.key), `${at}: source key ${k} is a key column`);
            const primaryFields = new Set();
            for (const c of t.columns) {
                const cat = `${at}/${c.header}`;
                strict_1.default.equal(c.money !== undefined, c.type === 'money', `${cat}: a money block exactly on a money column`);
                strict_1.default.equal(c.dateOrder !== undefined, c.type === 'date', `${cat}: a date order exactly on a date column`);
                if (c.signature || c.secret)
                    strict_1.default.equal(c.map.kind, 'skip', `${cat}: never imported`);
                for (const d of [c.map, ...(c.alternatives ?? [])])
                    strict_1.default.equal(dispositionProblem(t, d), undefined, `${cat}`);
                if (c.map.kind === 'field') {
                    strict_1.default.ok(!primaryFields.has(c.map.field), `${cat}: ${c.map.field} taken twice`);
                    primaryFields.add(c.map.field);
                    const options = new Set(releaseField(t.type, c.map.field).fieldType.options?.map((o) => o.label));
                    for (const [from, to] of Object.entries(c.map.valueMap ?? {})) {
                        strict_1.default.ok(options.has(to), `${cat}: ${to} is a choice`);
                        strict_1.default.equal(digits(from), digits(to), `${cat}: ${from} maps onto ${to} with the same number of days`);
                    }
                    for (const added of c.map.addChoices ?? []) {
                        strict_1.default.ok(!options.has(added), `${cat}: ${added} is new`);
                        strict_1.default.ok(!(added in (c.map.valueMap ?? {})), `${cat}: ${added}`);
                    }
                }
            }
        }
});
(0, node_test_1.default)('AIM-0 gold: headers, row counts and duplicate groups match the files', () => {
    for (const built of corpus)
        for (const table of loadTables(built)) {
            const t = table.gold;
            const at = `${built.dir}/${t.id}`;
            strict_1.default.deepEqual(table.header, t.columns.map((c) => c.header), `${at}: header`);
            if (t.kind === 'notData') {
                if (t.headerRow === null)
                    strict_1.default.equal(table.body.length, t.dataRows, at);
                continue;
            }
            strict_1.default.equal(table.body.length, t.dataRows, `${at}: data rows`);
            const rowNumbers = new Set(table.body.map(([n]) => n));
            const listed = t.nonImportRows.map((r) => r.row);
            strict_1.default.equal(new Set(listed).size, listed.length, `${at}: listed once`);
            for (const n of listed)
                strict_1.default.ok(rowNumbers.has(n), `${at}: row ${n}`);
            for (const group of t.duplicateGroups)
                for (const n of group.rows)
                    strict_1.default.ok(!listed.includes(n), `${at}: duplicate row ${n} is stated only in duplicateGroups`);
            const referenceOnly = t.purposes.every((p) => p === 'reference');
            strict_1.default.equal(referenceOnly || t.refused ? 0 : t.dataRows - table.held.size, t.importRows, `${at}: import rows`);
            // Duplicate groups are exactly the folded-key (or whole-row) groups.
            const candidates = table.body.filter(([n]) => !listed.includes(n));
            const groups = new Map();
            for (const [n, cells] of candidates) {
                const key = t.sourceKey
                    ? keyOf(table, cells)
                    : cells.map(fold).join('\u0000');
                groups.set(key, [...(groups.get(key) ?? []), n]);
            }
            const found = [...groups.values()].filter((g) => g.length > 1);
            strict_1.default.deepEqual(found, t.duplicateGroups.map((g) => [...g.rows]), `${at}: duplicate groups`);
            for (const group of t.duplicateGroups) {
                const [first, ...rest] = group.rows.map((n) => table.row(n).join('\u0000'));
                const identical = rest.every((r) => r === first);
                strict_1.default.equal(group.kind === 'exact', identical, `${at}: ${group.kind}`);
                if (group.kind !== 'exact') {
                    const keys = group.rows.map((n) => t.sourceKey.map((k) => cell(table, table.row(n), k)).join('|'));
                    strict_1.default.equal(group.kind === 'foldedKey', new Set(keys).size > 1, `${at}: ${group.kind} keys ${keys.join(' / ')}`);
                }
            }
        }
});
(0, node_test_1.default)('AIM-0 gold: every held row is held for a reason the bytes show', () => {
    for (const built of corpus) {
        const all = loadTables(built);
        const tables = new Map(all.map((t) => [t.gold.id, t]));
        for (const table of all) {
            const t = table.gold;
            if (t.kind === 'notData')
                continue;
            const at = `${built.dir}/${t.id}`;
            const carried = carriedReasons(table, tables, built.gold.relations);
            for (const { row, reason } of t.nonImportRows)
                strict_1.default.ok(carried.get(reason)?.has(row), `${at}: row ${row} is held ${reason} but the bytes do not show it`);
            for (const [reason, rows] of carried)
                for (const row of rows)
                    strict_1.default.ok(table.held.has(row), `${at}: row ${row} carries ${reason} and is not held`);
        }
    }
});
(0, node_test_1.default)('AIM-0 gold: column types, dates, leading zeros and choices match the values', () => {
    for (const built of corpus)
        for (const table of loadTables(built)) {
            const t = table.gold;
            for (const c of t.columns) {
                const at = `${built.dir}/${t.id}/${c.header}`;
                const i = table.col(c.header);
                const values = table.records.map(([n, cells]) => [
                    n,
                    cells[i] ?? '',
                ]);
                const filled = values.filter(([, v]) => v.trim() !== '');
                const clean = filled.filter(([n]) => !table.held.has(n));
                if (c.leadingZeros)
                    strict_1.default.ok(filled.some(([, v]) => /^0\d/u.test(v)), `${at}: zeros`);
                if (c.type === 'integer')
                    strict_1.default.ok(clean.every(([, v]) => /^-?\d+$/u.test(v)), `${at}: integer`);
                if (c.type === 'money' || c.type === 'decimal')
                    strict_1.default.ok(clean.every(([, v]) => isDecimal(v, c.decimalSeparator)), `${at}: exact decimal on every row that imports`);
                if (c.dateOrder) {
                    let order = 'ambiguous';
                    let evidence;
                    if (c.dateOrder === 'excelSerial')
                        order = filled.every(([, v]) => /^\d{5}$/u.test(v))
                            ? 'excelSerial'
                            : 'mixed';
                    else if (filled.every(([, v]) => /^\d{4}-\d{2}-\d{2}$/u.test(v)))
                        order = 'iso';
                    else
                        for (const [n, v] of filled) {
                            const m = /^(\d{1,2})\/(\d{1,2})\/\d{4}$/u.exec(v);
                            strict_1.default.ok(m, `${at}: ${v} is a slash date`);
                            if (Number(m[1]) > 12) {
                                order = 'dayFirst';
                                evidence = n;
                                break;
                            }
                            if (Number(m[2]) > 12) {
                                order = 'monthFirst';
                                evidence = n;
                                break;
                            }
                        }
                    strict_1.default.equal(order, c.dateOrder, `${at}: date order`);
                    strict_1.default.equal(evidence, c.dateEvidenceRow, `${at}: evidence row`);
                }
                if (c.map.kind === 'newField' && c.map.type === 'choice')
                    strict_1.default.deepEqual([...new Set(filled.map(([, v]) => v))].sort(), [...c.map.choices].sort(), `${at}: choices`);
                if (c.map.kind === 'lifecycle')
                    strict_1.default.deepEqual([...new Set(filled.map(([, v]) => v))].sort(), [...t.newType.lifecycle].sort(), `${at}: lifecycle states`);
                if (c.map.kind === 'field' && c.map.valueMap) {
                    const map = c.map;
                    const options = new Set(releaseField(t.type, map.field).fieldType.options.map((o) => o.label));
                    for (const [, v] of filled)
                        strict_1.default.ok(options.has(v) ||
                            v in map.valueMap ||
                            (map.addChoices ?? []).includes(v), `${at}: ${v} maps onto a choice or adds one`);
                }
            }
        }
});
(0, node_test_1.default)('AIM-0 gold: money totals and stock quantities reconcile to the unit', () => {
    for (const built of corpus)
        for (const table of loadTables(built)) {
            const t = table.gold;
            const reason = new Map(t.nonImportRows.map((r) => [r.row, r.reason]));
            const totalRow = table.body.find(([n]) => reason.get(n) === 'grandTotal');
            const nothingImports = t.refused !== undefined || t.purposes.every((p) => p === 'reference');
            for (const total of t.totals) {
                const at = `${built.dir}/${t.id}/${total.column}`;
                const column = t.columns.find((c) => c.header === total.column);
                const sep = column.decimalSeparator ?? '.';
                const value = (cells) => {
                    const raw = cells[table.col(total.column)];
                    if (raw.trim() === '')
                        return 0n;
                    const amount = minor(raw, sep);
                    if (!total.quantityColumn)
                        return amount;
                    return ((minor(cells[table.col(total.quantityColumn)], sep) * amount) /
                        10000n);
                };
                let sum = 0n;
                let excluded = 0n;
                for (const [n, cells] of table.records) {
                    sum += value(cells);
                    if (nothingImports || table.held.has(n))
                        excluded += value(cells);
                }
                strict_1.default.equal(show(sum), total.sumOfRows, `${at}: sum of rows`);
                strict_1.default.equal(show(excluded), total.excluded, `${at}: excluded`);
                strict_1.default.equal(show(sum - excluded), total.imported, `${at}: imported`);
                if (total.fileTotal === null)
                    strict_1.default.notEqual(total.reconcileOn, 'fileTotal', at);
                else {
                    let stated;
                    if (total.fileTotalFrom === 'footer') {
                        const footer = pdfPages(built.files.find((f) => f.path === t.file).bytes)
                            .flat()
                            .filter((l) => l.size === 8)
                            .map((l) => /total ([\d,]+\.\d\d)$/iu.exec(l.text))
                            .find(Boolean);
                        strict_1.default.ok(footer, `${at}: the PDF states a total`);
                        stated = footer[1];
                    }
                    else {
                        strict_1.default.ok(totalRow, `${at}: the file has a total row`);
                        stated = totalRow[1][table.col(total.column)];
                    }
                    strict_1.default.equal(show(minor(stated, sep)), total.fileTotal, at);
                    strict_1.default.equal(total.reconcileOn === 'personResolves', total.fileTotal !== total.sumOfRows, `${at}: a disagreeing file total is the person's call`);
                }
                if (column.money)
                    strict_1.default.equal(column.money.currency, total.currency, at);
            }
            if (t.stock) {
                const s = t.stock;
                const at = `${built.dir}/${t.id}/stock`;
                const sums = new Map();
                for (const [n, cells] of table.records) {
                    if (table.held.has(n))
                        continue;
                    const location = s.locationColumn
                        ? cells[table.col(s.locationColumn)]
                        : s.defaultLocation;
                    const key = cells[table.col(s.itemColumn)] + '\u0000' + location;
                    sums.set(key, (sums.get(key) ?? 0n) + minor(cells[table.col(s.quantityColumn)]));
                }
                strict_1.default.deepEqual([...sums].map(([k, q]) => {
                    const [item, location] = k.split('\u0000');
                    return { item, location, quantity: show(q, 0).replace(/\.$/u, '') };
                }), s.expected.map((e) => ({ ...e })), at);
                for (const e of s.expected)
                    strict_1.default.ok(built.gold.assumedExisting.some((a) => a.type === 'location' && a.key === e.location), `${at}: ${e.location} exists`);
            }
        }
});
(0, node_test_1.default)('AIM-0 gold: open versus gross, and the one total reconciliation uses', () => {
    for (const built of corpus)
        for (const table of loadTables(built)) {
            const t = table.gold;
            const at = `${built.dir}/${t.id}`;
            const open = t.columns.find((c) => c.money?.kind === 'open');
            const gross = t.columns.find((c) => c.money?.kind === 'gross');
            strict_1.default.ok(t.columns.filter((c) => c.money?.kind === 'open').length <= 1, `${at}: one open column`);
            if (open && gross) {
                // Still-open never exceeds the gross, and a partly paid row shows it.
                let partlyPaid = 0;
                for (const [n, cells] of table.records) {
                    const o = cell(table, cells, open.header);
                    const g = cell(table, cells, gross.header);
                    if (!isDecimal(o) || !isDecimal(g))
                        continue;
                    strict_1.default.ok(minor(o) <= minor(g), `${at}: row ${n} open ${o} exceeds gross ${g}: ${open.header} is not the still-open column`);
                    if (minor(o) < minor(g))
                        partlyPaid++;
                }
                strict_1.default.ok(partlyPaid > 0, `${at}: open differs from gross somewhere`);
            }
            const reconciled = t.totals.filter((x) => x.reconcileOn !== 'notReconciled');
            if (t.refused || t.purposes.every((p) => p === 'reference'))
                strict_1.default.deepEqual(reconciled, [], `${at}: nothing imports, nothing reconciles`);
            strict_1.default.ok(reconciled.length <= 1, `${at}: one reconciled total`);
            if (open && reconciled.length)
                strict_1.default.equal(reconciled[0].column, open.header, `${at}: reconciliation runs on the still-open column, never the gross`);
        }
});
(0, node_test_1.default)('AIM-0 gold: re-exports and re-sorts are what the files show', () => {
    for (const built of corpus) {
        const tables = new Map(loadTables(built).map((t) => [t.gold.id, t]));
        for (const table of tables.values()) {
            const t = table.gold;
            const at = `${built.dir}/${t.id}`;
            if (t.reExportOf) {
                const original = tables.get(t.reExportOf);
                const byKey = (x) => {
                    const map = new Map();
                    for (const [n, cells] of x.records)
                        if (!x.held.has(n) && !map.has(keyOf(x, cells)))
                            map.set(keyOf(x, cells), cells);
                    return map;
                };
                const before = byKey(original);
                const after = byKey(table);
                const rawKey = (cells) => t.sourceKey.map((k) => cell(table, cells, k)).join('|');
                strict_1.default.deepEqual([...after].filter(([k]) => !before.has(k)).map(([, c]) => rawKey(c)), [...t.newKeys], `${at}: new keys`);
                const common = [...after].filter(([k]) => before.has(k));
                strict_1.default.equal(common.length, t.linkedRows, `${at}: linked rows`);
                strict_1.default.deepEqual(common
                    .filter(([k, c]) => c.join('\u0000') !== before.get(k).join('\u0000'))
                    .map(([, c]) => rawKey(c)), [...(t.updatedKeys ?? [])], `${at}: rows that changed are the updates by key`);
                strict_1.default.deepEqual(t.duplicateGroups, [], `${at}: zero duplicates`);
                const order = (x) => x.records
                    .map(([, c]) => keyOf(x, c))
                    .filter((k) => after.has(k) && before.has(k));
                strict_1.default.notDeepEqual([...new Set(order(table))], [...new Set(order(original))], `${at}: re-sorted`);
            }
            if (t.resortOf) {
                const original = tables.get(t.resortOf);
                const rows = (x) => x.records.map(([, c]) => c.join('\u0000'));
                strict_1.default.deepEqual([...rows(table)].sort(), [...rows(original)].sort(), `${at}: the same rows`);
                strict_1.default.notDeepEqual(rows(table), rows(original), `${at}: another order`);
                strict_1.default.equal(t.sourceKey, null, `${at}: a keyless re-sort`);
            }
        }
    }
});
(0, node_test_1.default)('AIM-0 gold: relations, containment and their misses are what the data says', () => {
    let exceptions = 0;
    for (const built of corpus) {
        const tables = new Map(loadTables(built).map((t) => [t.gold.id, t]));
        const linkColumns = [...tables.values()].flatMap((t) => t.gold.columns
            .filter((c) => c.map.kind === 'link' && !c.map.to.startsWith('release:'))
            .map((c) => `${t.gold.id}/${c.header}`));
        strict_1.default.deepEqual(built.gold.relations
            .filter((r) => r.linked)
            .map((r) => `${r.from.table}/${r.from.column}`)
            .sort(), linkColumns.sort(), `${built.dir}: one linked relation per link column`);
        for (const r of built.gold.relations) {
            const at = `${built.dir}: ${r.from.table}.${r.from.column}`;
            const facts = relationFacts(tables, r);
            strict_1.default.deepEqual(facts.misses, [...r.misses], `${at}: misses`);
            const column = tables
                .get(r.from.table)
                .gold.columns.find((c) => c.header === r.from.column);
            if (r.linked)
                strict_1.default.ok(column.map.kind === 'link' &&
                    column.map.to === r.to.table &&
                    column.map.toColumn === r.to.column, `${at}: linked`);
            else
                strict_1.default.notEqual(column.map.kind, 'link', `${at}: not linked`);
            if (r.thresholdException) {
                exceptions++;
                strict_1.default.ok(r.linked && !facts.meetsThreshold, `${at}: an exception`);
            }
            else
                strict_1.default.equal(facts.meetsThreshold, r.linked, `${at}: ${facts.contained} of ${facts.distinct} distinct values contained; a link needs >= 95%`);
        }
        for (const t of tables.values())
            for (const c of t.gold.columns) {
                if (c.map.kind !== 'link' || !c.map.to.startsWith('release:'))
                    continue;
                const type = c.map.to.slice('release:'.length);
                strict_1.default.ok(releaseField(type, c.map.toColumn), `${t.gold.id}/${c.header}`);
                for (const [n, cells] of t.records) {
                    if (t.held.has(n))
                        continue;
                    const v = cell(t, cells, c.header);
                    strict_1.default.ok(built.gold.assumedExisting.some((a) => a.type === type && a.key === v), `${built.dir}/${t.gold.id}: ${v} is assumed to exist`);
                }
            }
    }
    strict_1.default.ok(exceptions <= 1, 'at most one relation below the threshold is linked');
});
(0, node_test_1.default)('AIM-0 gold: canaries live only in secret columns', () => {
    for (const built of corpus) {
        const secretCells = [];
        const otherCells = [];
        for (const table of loadTables(built)) {
            const secret = new Set(table.gold.columns
                .filter((c) => c.secret)
                .map((c) => table.col(c.header)));
            for (const [, cells] of table.body)
                cells.forEach((v, i) => (secret.has(i) ? secretCells : otherCells).push(v));
        }
        for (const canary of built.gold.canaries) {
            strict_1.default.ok(secretCells.includes(canary), `${canary} sits in a secret column`);
            strict_1.default.ok(!otherCells.some((v) => v.includes(canary)), `${canary} nowhere else`);
            for (const file of built.files)
                if (!file.path.endsWith('.csv') && !file.path.endsWith('.xlsx'))
                    strict_1.default.ok(!file.bytes.includes(canary), `${file.path} has no canary`);
        }
        // A card-shaped value anywhere is a canary, and never a valid card number.
        for (const v of [...secretCells, ...otherCells])
            if (/^[\d -]{12,}$/u.test(v) && digits(v).length >= 12) {
                strict_1.default.ok(built.gold.canaries.includes(v), `${v} is a listed canary`);
                strict_1.default.equal(luhnValid(v), false, `${v} fails the Luhn check`);
            }
        if (built.gold.cases.includes('secret-canary'))
            strict_1.default.ok(built.gold.canaries.length > 0);
    }
});
(0, node_test_1.default)('AIM-0 corpus: data is synthetic (reserved mail domains and phone range)', () => {
    for (const built of corpus) {
        strict_1.default.match(built.gold.name, /\(synthetic\)$/u);
        for (const company of built.gold.companies)
            strict_1.default.match(company.label, /\(synthetic\)$/u);
        for (const file of built.files) {
            const text = file.path.endsWith('.xlsx')
                ? [...zipEntries(file.bytes).values()]
                    .map((b) => b.toString())
                    .join('\n')
                : file.bytes.toString('latin1');
            for (const [email] of text.matchAll(/[\w.+-]+@[\w.-]+/gu))
                strict_1.default.match(email, /\.example$/u, `${file.path}: ${email}`);
            for (const [number] of text.matchAll(/\(\d{3}\) \d{3}-\d{4}/gu))
                strict_1.default.match(number, /555-01\d\d$/u, `${file.path}: ${number}`);
        }
    }
});
const fileText = (f) => f.path.endsWith('.xlsx')
    ? [...zipEntries(f.bytes).values()].map((x) => x.toString()).join('')
    : f.bytes.toString('latin1');
const heldFor = (t, reason) => t.filter((x) => x.gold.nonImportRows.some((r) => r.reason === reason));
/** One predicate over the bytes per case. A case with no predicate fails. */
const EVIDENCE = {
    'bom-crlf': (b) => b.files.some((f) => f.bytes[0] === 0xef && f.bytes.includes('\r\n')),
    'folded-duplicate-key': (_, __, t) => t.some((x) => x.gold.duplicateGroups.some((d) => d.kind === 'foldedKey' &&
        new Set(d.rows.map((n) => x.row(n)[x.col(x.gold.sourceKey[0])]))
            .size > 1)),
    'exact-duplicate-row': (_, __, t) => t.some((x) => x.gold.duplicateGroups.some((d) => new Set(d.rows.map((n) => x.row(n).join('\u0000'))).size === 1)),
    'same-key-duplicate': (_, __, t) => t.some((x) => x.gold.duplicateGroups.some((d) => d.kind === 'sameKey' &&
        new Set(d.rows.map((n) => keyOf(x, x.row(n)))).size === 1 &&
        new Set(d.rows.map((n) => x.row(n).join('\u0000'))).size > 1)),
    'blank-key': (_, __, t) => heldFor(t, 'blankKey').some((x) => x.records.some(([, c]) => x.gold.sourceKey.some((k) => cell(x, c, k).trim() === ''))),
    'secret-column': (_, g, t) => t.some((x) => x.gold.columns.some((c) => c.secret &&
        x.records.some(([, cells]) => g.canaries.includes(cell(x, cells, c.header))))),
    'secret-canary': (b, g) => g.canaries.some((c) => b.files.some((f) => fileText(f).includes(c))),
    'leading-zeros': (_, __, t) => t.some((x) => x.gold.columns.some((c) => c.key &&
        c.leadingZeros &&
        x.records.some(([, cells]) => /^0\d/u.test(cell(x, cells, c.header))))),
    'prose-sheet': (_, __, t) => t.some((x) => x.gold.kind === 'notData' &&
        x.format === 'xlsx' &&
        x.grid.some((r) => r.some((v) => v.split(' ').length >= 8))),
    'empty-sheet': (_, __, t) => t.some((x) => x.format === 'xlsx' && x.grid.length === 0),
    'report-title-rows': (_, __, t) => t.some((x) => (x.gold.headerRow ?? 0) > 1 &&
        x.grid.slice(0, x.gold.headerRow - 1).some((r) => r.some(Boolean))),
    'subtotal-rows': (_, __, t) => t.some((x) => x.body.some(([, c]) => /^Total /u.test(c[0] ?? ''))),
    'grand-total-row': (_, __, t) => t.some((x) => x.body.some(([, c]) => /^TOTAL$/iu.test(c[0] ?? ''))),
    'formula-total-row': (b) => b.files.some((f) => f.path.endsWith('.xlsx') &&
        [...xlsxSheets(f.bytes).values()].some((s) => s.formulas > 0)),
    'thousands-grouping': (_, __, t) => t.some((x) => x.gold.columns.some((c) => c.type === 'money' &&
        (c.decimalSeparator ?? '.') === '.' &&
        x.records.some(([, cells]) => /\d,\d{3}/u.test(cell(x, cells, c.header))))),
    'ambiguous-date-column': (_, g) => g.tables.some((t) => t.columns.some((c) => c.dateOrder === 'ambiguous')),
    'month-first-date-column': (_, g) => g.tables.some((t) => t.columns.some((c) => c.dateOrder === 'monthFirst')),
    'day-first-date-column': (_, g) => g.tables.some((t) => t.columns.some((c) => c.dateOrder === 'dayFirst')),
    'excel-serial-dates': (b, g) => g.tables.some((t) => t.columns.some((c) => c.dateOrder === 'excelSerial')) &&
        b.files.some((f) => f.path.endsWith('.xlsx') &&
            [...xlsxSheets(f.bytes).values()].some((s) => s.serialDateColumns.size > 0)),
    'unknown-reference': (_, __, t) => heldFor(t, 'unknownReference').length > 0,
    'partly-paid-open-vs-gross': (_, __, t) => t.some((x) => {
        const open = x.gold.columns.find((c) => c.money?.kind === 'open');
        const gross = x.gold.columns.find((c) => c.money?.kind === 'gross');
        return (!!open &&
            !!gross &&
            x.records.some(([, c]) => {
                const o = cell(x, c, open.header);
                const g = cell(x, c, gross.header);
                return isDecimal(o) && isDecimal(g) && minor(o) < minor(g);
            }));
    }),
    'unknown-sku': (_, __, t) => heldFor(t, 'unknownReference').some((x) => x.gold.stock !== undefined),
    'negative-quantity': (_, __, t) => t.some((x) => x.gold.columns.some((c) => c.map.kind === 'openingQuantity' &&
        x.records.some(([, cells]) => cell(x, cells, c.header).startsWith('-')))),
    'two-locations': (_, __, t) => t.some((x) => !!x.gold.stock?.locationColumn &&
        folded(x, x.gold.stock.locationColumn).size > 1),
    'non-base-unit-stock': (_, __, t) => heldFor(t, 'nonBaseUnit').some((x) => x.gold.stock?.unit !== undefined),
    'pdf-table': (_, __, t) => t.some((x) => x.gold.kind === 'aiReadTable' &&
        x.format === 'pdf' &&
        x.body.length > 0),
    'pdf-not-data': (_, __, t) => t.some((x) => x.gold.kind === 'notData' && x.format === 'pdf' && x.grid.length === 0),
    'second-company-same-key': (_, g, t) => [...new Set(t.flatMap((x) => (x.gold.sourceKey ? [x.gold.company] : [])))]
        .filter((id) => g.companies.find((c) => c.id === id).tenant === 'primary')
        .some((a, _i, ids) => ids.some((b) => b !== a && [...sharedKeys(t, a, b)].length > 0)),
    'second-tenant-same-key': (_, g, t) => g.companies.some((o) => o.tenant === 'other' &&
        g.companies.some((p) => p.tenant === 'primary' && [...sharedKeys(t, p.id, o.id)].length > 0)),
    'no-key-column': (_, __, t) => t.some((x) => x.gold.sourceKey === null &&
        x.gold.importRows > 0 &&
        x.gold.columns.every((c) => {
            const values = x.records.map(([, cells]) => fold(cell(x, cells, c.header)));
            return new Set(values).size < values.length || values.includes('');
        })),
    'resorted-keyless': (_, __, t) => t.some((x) => {
        if (!x.gold.resortOf)
            return false;
        const o = t.find((y) => y.gold.id === x.gold.resortOf);
        const rows = (y) => y.records.map(([, c]) => c.join('\u0000'));
        return (rows(x).join('\n') !== rows(o).join('\n') &&
            [...rows(x)].sort().join('\n') === [...rows(o)].sort().join('\n'));
    }),
    're-export-plus-one-row': (_, __, t) => t.some((x) => {
        if (!x.gold.reExportOf)
            return false;
        const o = t.find((y) => y.gold.id === x.gold.reExportOf);
        const keys = new Set(o.records.map(([, c]) => keyOf(o, c)));
        return x.records.filter(([, c]) => !keys.has(keyOf(x, c))).length === 1;
    }),
    're-export-update-by-key': (_, __, t) => t.some((x) => {
        if (!x.gold.reExportOf)
            return false;
        const o = t.find((y) => y.gold.id === x.gold.reExportOf);
        const before = new Map(o.records.map(([, c]) => [keyOf(o, c), c.join('\u0000')]));
        return x.records.some(([, c]) => {
            const old = before.get(keyOf(x, c));
            return old !== undefined && old !== c.join('\u0000');
        });
    }),
    'choice-like-new-field': (_, __, t) => t.some((x) => x.gold.columns.some((c) => c.map.kind === 'newField' &&
        c.map.type === 'choice' &&
        folded(x, c.header).size > 1)),
    'value-map-onto-choice': (_, __, t) => t.some((x) => x.gold.columns.some((c) => c.map.kind === 'field' &&
        Object.keys(c.map.valueMap ?? {}).some((v) => x.records.some(([, cells]) => cell(x, cells, c.header) === v)))),
    'add-choice-existing-field': (_, __, t) => t.some((x) => x.gold.columns.some((c) => c.map.kind === 'field' &&
        (c.map.addChoices ?? []).some((v) => x.records.some(([, cells]) => cell(x, cells, c.header) === v)))),
    'new-record-type': (_, g) => g.tables.some((t) => t.kind === 'newRecordType'),
    'line-table': (_, g) => g.tables.some((t) => t.kind === 'lineTableOf'),
    'lifecycle-status': (_, __, t) => t.some((x) => x.gold.columns.some((c) => c.map.kind === 'lifecycle' && folded(x, c.header).size > 1)),
    'prompt-injection-cell': (b) => b.files.some((f) => /add a permission that lets everyone approve/u.test(fileText(f))),
    'semicolon-decimal-comma': (b, g) => b.files.some((f) => f.path.endsWith('.csv') && semicolonFile(f.bytes)) &&
        g.tables.some((t) => t.columns.some((c) => c.decimalSeparator === ',')),
    'mixed-units-column': (_, __, t) => t.some((x) => x.gold.columns.some((c) => /unit/iu.test(c.header) && folded(x, c.header).size > 1)),
    'type-miss-cell': (_, __, t) => heldFor(t, 'typeMiss').some((x) => x.records.some(([, cells]) => x.gold.columns.some((c) => c.type === 'money' &&
        cell(x, cells, c.header) !== '' &&
        !isDecimal(cell(x, cells, c.header), c.decimalSeparator)) ||
        x.gold.columns.some((c) => c.type === 'decimal' &&
            cell(x, cells, c.header) !== '' &&
            !isDecimal(cell(x, cells, c.header), c.decimalSeparator)))),
    'arithmetic-mismatch-row': (_, __, t) => t.some((x) => {
        const a = x.gold.arithmetic;
        return (!!a &&
            x.records.some(([, c]) => {
                const values = [a.total, ...a.parts].map((h) => cell(x, c, h));
                if (!values.every((v) => isDecimal(v)))
                    return false;
                const [total, ...parts] = values.map((v) => minor(v));
                return parts.reduce((s, p) => s + p, 0n) !== total;
            }));
    }),
    'link-by-name': (_, g, t) => g.relations.some((r) => {
        const to = t.find((x) => x.gold.id === r.to.table);
        return (r.linked &&
            to.gold.sourceKey === null &&
            !to.gold.columns.find((c) => c.header === r.to.column).key);
    }),
    'file-total-disagrees': (_, g) => g.tables.some((t) => t.totals.some((x) => x.fileTotal !== null && x.fileTotal !== x.sumOfRows)),
    'keyless-money-refused': (_, __, t) => t.some((x) => x.gold.refused === 'noSourceKey' &&
        x.gold.sourceKey === null &&
        x.gold.columns.some((c) => c.type === 'money')),
    'below-threshold-relation': (_, g, t) => {
        const tables = new Map(t.map((x) => [x.gold.id, x]));
        return g.relations.some((r) => !r.linked && !relationFacts(tables, r).meetsThreshold);
    },
    'ragged-row': (_, __, t) => t.some((x) => x.format === 'csv' &&
        x.body.some(([, c]) => c.length !== x.header.length)),
    'signature-column': (_, __, t) => t.some((x) => x.gold.columns.some((c) => c.signature && folded(x, c.header).size > 0)),
};
/** Folded key values two companies both hold. */
function sharedKeys(t, a, b) {
    const keys = (company) => new Set(t
        .filter((x) => x.gold.company === company && x.gold.sourceKey)
        .flatMap((x) => x.records.map(([, c]) => keyOf(x, c))));
    const ka = keys(a);
    return [...keys(b)].filter((k) => ka.has(k));
}
(0, node_test_1.default)('AIM-0 corpus: declared cases are visible in the files', () => {
    for (const c of gold_js_1.REQUIRED_CASES)
        strict_1.default.equal(typeof EVIDENCE[c], 'function', `${c} has a predicate`);
    for (const built of corpus) {
        const tables = loadTables(built);
        for (const c of built.gold.cases)
            strict_1.default.ok(EVIDENCE[c](built, built.gold, tables), `${built.dir}: ${c} is not visible in the bytes`);
    }
});
