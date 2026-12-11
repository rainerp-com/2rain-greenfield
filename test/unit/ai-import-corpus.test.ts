/**
 * AIM-0: the AI-import fixture corpus and its gold answers agree with the
 * files, the files are exactly what the business modules say, and the gold
 * names only fields the release really has. Tests only; no product code.
 *
 * The readers here are test oracles for files this corpus wrote itself (stored
 * zip, inline strings, uncompressed PDF text). They are not an import parser.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { CUSTOM_FIELD_TYPES } from '../../packages/customization/src/patch.js';
import { readImportCsv } from '../../packages/postgres-provider/src/record-import-csv.js';
import {
  BUSINESSES,
  buildCorpus,
  CORPUS_DIR,
  goldJson,
} from '../fixtures/ai-import/build.js';
import type {
  BusinessGold,
  ColumnGold,
  TableGold,
} from '../fixtures/ai-import/gold.js';
import { REQUIRED_CASES } from '../fixtures/ai-import/gold.js';
import type { BuiltBusiness } from '../fixtures/ai-import/source.js';

const corpus = buildCorpus();

// ------------------------------------------------------------ oracles

function csvRecords(bytes: Buffer, delimiter: string): string[][] {
  let text = bytes.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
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
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) endCell();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else cell += ch;
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}

function zipEntries(bytes: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let at = 0;
  while (bytes.readUInt32LE(at) === 0x04034b50) {
    assert.equal(bytes.readUInt16LE(at + 8), 0, 'stored entries only');
    const size = bytes.readUInt32LE(at + 18);
    const nameLength = bytes.readUInt16LE(at + 26);
    const name = bytes.toString('utf8', at + 30, at + 30 + nameLength);
    const start = at + 30 + nameLength;
    entries.set(name, bytes.subarray(start, start + size));
    at = start + size;
  }
  return entries;
}

const unescapeXml = (text: string) =>
  text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');

function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/u, '')) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

interface Sheet {
  readonly rows: string[][];
  readonly formulas: number;
  readonly serialDateColumns: Set<number>;
}

function xlsxSheets(bytes: Buffer): Map<string, Sheet> {
  const entries = zipEntries(bytes);
  const workbook = entries.get('xl/workbook.xml')!.toString('utf8');
  const names = [...workbook.matchAll(/<sheet name="([^"]*)"/gu)].map((m) =>
    unescapeXml(m[1]!),
  );
  const sheets = new Map<string, Sheet>();
  for (const [i, name] of names.entries()) {
    const xml = entries.get(`xl/worksheets/sheet${i + 1}.xml`)!.toString();
    const rows: string[][] = [];
    const serialDateColumns = new Set<number>();
    for (const rowMatch of xml.matchAll(/<row r="(\d+)">(.*?)<\/row>/gu)) {
      const row: string[] = [];
      for (const c of rowMatch[2]!.matchAll(
        /<c r="([A-Z]+\d+)"([^>]*)>(.*?)<\/c>/gu,
      )) {
        const index = columnIndex(c[1]!);
        while (row.length < index) row.push('');
        const inline = /<t[^>]*>(.*?)<\/t>/u.exec(c[3]!);
        row.push(
          inline ? unescapeXml(inline[1]!) : /<v>(.*?)<\/v>/u.exec(c[3]!)![1]!,
        );
        if (c[2]!.includes('s="2"')) serialDateColumns.add(index);
      }
      rows[Number(rowMatch[1]) - 1] = row;
    }
    for (let r = 0; r < rows.length; r++) rows[r] ??= [];
    sheets.set(name, {
      rows,
      formulas: (xml.match(/<f>/gu) ?? []).length,
      serialDateColumns,
    });
  }
  return sheets;
}

interface PdfLine {
  readonly size: number;
  readonly y: number;
  readonly text: string;
}

function pdfPages(bytes: Buffer): PdfLine[][] {
  const text = bytes.toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n'));
  const pages: PdfLine[][] = [];
  for (const stream of text.matchAll(/stream\n([\s\S]*?)endstream/gu)) {
    const lines: PdfLine[] = [];
    for (const m of stream[1]!.matchAll(
      /BT \/F1 (\d+) Tf \d+ (\d+) Td \(((?:\\.|[^\\)])*)\) Tj ET/gu,
    ))
      lines.push({
        size: Number(m[1]),
        y: Number(m[2]),
        text: m[3]!.replace(/\\(.)/gu, '$1'),
      });
    pages.push(lines);
  }
  return pages;
}

/** Table rows from table-sized text (9pt), the repeated header dropped. */
function pdfTable(pages: PdfLine[][]): string[][] {
  const rows: string[][] = [];
  for (const page of pages) {
    const byY = new Map<number, string[]>();
    for (const line of page.filter((l) => l.size === 9))
      byY.set(line.y, [...(byY.get(line.y) ?? []), line.text]);
    const pageRows = [...byY.entries()]
      .sort(([a], [b]) => b - a)
      .map(([, cells]) => cells);
    if (rows.length && pageRows.length) {
      assert.deepEqual(pageRows[0], rows[0], 'continued header repeats');
      pageRows.shift();
    }
    rows.push(...pageRows);
  }
  return rows;
}

// ------------------------------------------------------------ helpers

const fold = (value: string) =>
  value.trim().replace(/\s+/gu, ' ').toLowerCase();

/** Exact decimal to scaled integer at scale 4: no float on any path. */
function minor(raw: string, separator: '.' | ',' = '.'): bigint {
  let text = raw.trim().replace(/^\$/u, '');
  text =
    separator === ','
      ? text.replaceAll('.', '').replace(',', '.')
      : text.replaceAll(',', '');
  const m = /^(-?)(\d+)(?:\.(\d{1,4}))?$/u.exec(text);
  assert.ok(m, `not an exact decimal: ${JSON.stringify(raw)}`);
  const value = BigInt(m[2]! + (m[3] ?? '').padEnd(4, '0'));
  return m[1] ? -value : value;
}
const isDecimal = (raw: string, separator: '.' | ',' = '.') => {
  try {
    minor(raw, separator);
    return true;
  } catch {
    return false;
  }
};
const show = (scaled: bigint, places = 2) => {
  const negative = scaled < 0n;
  const abs = (negative ? -scaled : scaled).toString().padStart(5, '0');
  const whole = abs.slice(0, -4);
  const fraction = abs.slice(-4, -4 + places);
  return (negative ? '-' : '') + whole + '.' + fraction;
};

const STRUCTURAL = new Set(['title', 'blank', 'groupHeader', 'subtotal']);

interface Table {
  readonly gold: TableGold;
  readonly header: string[];
  /** [physical row number, cells] for rows below the header. */
  readonly body: [number, string[]][];
  readonly col: (name: string) => number;
}

function loadTables(built: BuiltBusiness) {
  const bytesOf = new Map(built.files.map((f) => [f.path, f.bytes]));
  const sheetCache = new Map<string, Map<string, Sheet>>();
  const gridOf = (gold: TableGold): string[][] => {
    const bytes = bytesOf.get(gold.file)!;
    const format = built.gold.files.find((f) => f.path === gold.file)!.format;
    if (format === 'csv')
      return csvRecords(bytes, semicolonFile(bytes) ? ';' : ',');
    if (format === 'pdf') return pdfTable(pdfPages(bytes));
    if (!sheetCache.has(gold.file))
      sheetCache.set(gold.file, xlsxSheets(bytes));
    return sheetCache.get(gold.file)!.get(gold.sheet!)!.rows;
  };
  return built.gold.tables.map((gold): Table => {
    const grid = gridOf(gold);
    const headerRow = gold.headerRow ?? 0;
    const header = headerRow ? grid[headerRow - 1]! : [];
    const body = grid
      .slice(headerRow)
      .map((cells, i): [number, string[]] => [headerRow + 1 + i, cells]);
    return {
      gold,
      header,
      body,
      col: (name) => {
        const index = header.indexOf(name);
        assert.ok(index >= 0, `${gold.id}: no column ${name}`);
        return index;
      },
    };
  });
}

/** The semicolon file is the only one whose header has no comma at all. */
function semicolonFile(bytes: Buffer) {
  const firstLine = bytes.toString('utf8').split(/\r?\n/u)[0]!;
  return firstLine.includes(';') && !firstLine.includes(',');
}

const RELEASE = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as {
  fields: {
    fieldId: string;
    entity: { targetId: string };
    fieldType: { kind: string; options?: { label: string }[] };
  }[];
};
const releaseField = (entity: string, field: string) =>
  RELEASE.fields.find(
    (f) =>
      f.fieldId === `northstar.app:field.${field}` &&
      f.entity.targetId === `northstar.app:entity.${entity}`,
  );

// ------------------------------------------------------------ tests

test('AIM-0 corpus: five target businesses, every required case present', () => {
  assert.deepEqual(corpus.map((b) => b.gold.shape).sort(), [
    'distribution',
    'fabrication',
    'handyman',
    'logistics',
    'rental-repair',
  ]);
  const present = new Set(corpus.flatMap((b) => b.gold.cases));
  const missing = REQUIRED_CASES.filter((c) => !present.has(c));
  assert.deepEqual(missing, [], 'every case the design asks for is present');
  assert.equal(BUSINESSES.length, 5);
});

test('AIM-0 corpus: committed files and gold are exactly what the modules build', async () => {
  for (const built of corpus) {
    for (const file of built.files) {
      const path = join(CORPUS_DIR, built.dir, file.path);
      assert.ok(existsSync(path), `${path} is committed`);
      assert.ok(
        readFileSync(path).equals(file.bytes),
        `${built.dir}/${file.path} drifted: run node --import tsx test/fixtures/ai-import/build.ts`,
      );
    }
    const goldPath = join(CORPUS_DIR, built.dir, 'gold.json');
    assert.equal(readFileSync(goldPath, 'utf8'), await goldJson(built));
    assert.deepEqual(JSON.parse(readFileSync(goldPath, 'utf8')), built.gold);
    for (const file of built.gold.files)
      assert.equal(
        createHash('sha256')
          .update(readFileSync(join(CORPUS_DIR, built.dir, file.path)))
          .digest('hex'),
        file.sha256,
      );
  }
});

test('AIM-0 corpus: every CSV with commas reads under the shipped CSV limits', async () => {
  for (const built of corpus)
    for (const file of built.files) {
      if (!file.path.endsWith('.csv') || semicolonFile(file.bytes)) continue;
      const parsed = await readImportCsv([file.bytes]);
      const oracle = csvRecords(file.bytes, ',');
      assert.deepEqual(parsed.headers, oracle[0], `${file.path} header`);
      assert.deepEqual(parsed.rows, oracle.slice(1), `${file.path} rows`);
    }
});

test('AIM-0 corpus: files, tables and companies are wired', () => {
  for (const built of corpus) {
    const g = built.gold;
    const companies = new Set(g.companies.map((c) => c.id));
    const files = new Set(g.files.map((f) => f.path));
    const tableIds = new Set<string>();
    for (const t of g.tables) {
      assert.ok(!tableIds.has(t.id), `${t.id} unique`);
      tableIds.add(t.id);
      assert.ok(files.has(t.file), `${t.id} file exists`);
      assert.ok(companies.has(t.company), `${t.id} company`);
      assert.equal(g.files.find((f) => f.path === t.file)!.company, t.company);
      assert.equal(t.stableRowIdentity, t.sourceKey !== null, t.id);
      if (t.kind === 'existingType') assert.ok(t.type, t.id);
      if (t.kind === 'newRecordType') assert.ok(t.newType, t.id);
      if (t.kind === 'lineTableOf') {
        assert.ok(t.lineOf && tableIds.has(t.lineOf), `${t.id} parent`);
        assert.ok(
          t.columns.some((c) => c.map.kind === 'link' && c.map.to === t.lineOf),
          `${t.id} links its parent`,
        );
      }
      if (t.kind === 'notData') assert.equal(t.importRows, 0);
    }
    for (const f of g.files)
      assert.ok(
        g.tables.some((t) => t.file === f.path),
        `${f.path} has a gold table`,
      );
    for (const r of g.relations) {
      assert.ok(tableIds.has(r.from.table), r.from.table);
      assert.ok(tableIds.has(r.to.table), r.to.table);
    }
  }
});

test('AIM-0 gold: existing fields, choices and new fields are real', () => {
  for (const built of corpus)
    for (const t of built.gold.tables)
      for (const c of t.columns) {
        const at = `${built.dir}/${t.id}/${c.header}`;
        if (c.map.kind === 'field') {
          assert.equal(
            t.kind,
            'existingType',
            `${at}: field on a released type`,
          );
          for (const id of [c.map.field, ...(c.map.alsoAccept ?? [])])
            assert.ok(
              releaseField(t.type!, id),
              `${at}: ${t.type}.${id} exists`,
            );
          if (c.map.valueMap) {
            const options = releaseField(
              t.type!,
              c.map.field,
            )!.fieldType.options!.map((o) => o.label);
            for (const target of Object.values(c.map.valueMap))
              assert.ok(
                options.includes(target),
                `${at}: ${target} is a choice`,
              );
          }
        }
        if (c.map.kind === 'newField')
          assert.ok(
            (CUSTOM_FIELD_TYPES as readonly string[]).includes(c.map.type),
            at,
          );
        if (c.map.kind === 'lifecycle')
          assert.ok(t.newType?.lifecycle, `${at}: lifecycle on a new type`);
        if (c.map.kind === 'link' && c.map.to.startsWith('release:'))
          assert.ok(
            releaseField(c.map.to.slice('release:'.length), c.map.toColumn),
            at,
          );
      }
});

test('AIM-0 gold: headers, row counts, skipped rows and keys match the files', () => {
  for (const built of corpus)
    for (const table of loadTables(built)) {
      const t = table.gold;
      const at = `${built.dir}/${t.id}`;
      assert.deepEqual(
        table.header,
        t.columns.map((c) => c.header),
        `${at}: header`,
      );
      if (t.kind === 'notData') {
        if (t.headerRow === null)
          assert.equal(table.body.length, t.dataRows, at);
        continue;
      }
      assert.equal(table.body.length, t.dataRows, `${at}: data rows`);
      const rowNumbers = new Set(table.body.map(([n]) => n));
      for (const skipped of t.nonImportRows)
        assert.ok(rowNumbers.has(skipped.row), `${at}: row ${skipped.row}`);
      const held = new Set(t.nonImportRows.map((r) => r.row));
      for (const group of t.duplicateGroups)
        for (const row of group.rows.slice(1)) held.add(row);
      const referenceOnly = t.purposes.every((p) => p === 'reference');
      assert.equal(
        referenceOnly ? 0 : t.dataRows - held.size,
        t.importRows,
        `${at}: import rows`,
      );
      const row = (n: number) => table.body.find(([r]) => r === n)![1];
      for (const skipped of t.nonImportRows) {
        const cells = row(skipped.row);
        if (skipped.reason === 'subtotal')
          assert.match(cells[0]!, /^Total /u, `${at}: ${skipped.row}`);
        if (skipped.reason === 'grandTotal')
          assert.match(cells[0]!, /^TOTAL$/iu, `${at}: ${skipped.row}`);
        if (skipped.reason === 'blankKey')
          assert.ok(
            t.sourceKey!.some((k) => cells[table.col(k)]!.trim() === ''),
            `${at}: ${skipped.row} has a blank key`,
          );
        if (skipped.reason === 'negativeQuantity')
          assert.ok(
            t.columns.some(
              (c) =>
                c.map.kind === 'openingQuantity' &&
                cells[table.col(c.header)]!.startsWith('-'),
            ),
            `${at}: ${skipped.row} is negative`,
          );
        if (skipped.reason === 'typeMiss')
          assert.ok(
            t.columns.some(
              (c) =>
                ['money', 'decimal', 'integer'].includes(c.type) &&
                cells[table.col(c.header)] !== '' &&
                !isDecimal(cells[table.col(c.header)]!, c.decimalSeparator),
            ),
            `${at}: ${skipped.row} has a type miss`,
          );
      }
      // Duplicate groups are exactly the folded-key (or whole-row) groups.
      const candidates = table.body.filter(
        ([n]) =>
          !t.nonImportRows.some((r) => r.row === n && r.reason !== 'duplicate'),
      );
      const groups = new Map<string, number[]>();
      for (const [n, cells] of candidates) {
        const key = t.sourceKey
          ? t.sourceKey.map((k) => fold(cells[table.col(k)]!)).join('\u0000')
          : cells.map(fold).join('\u0000');
        groups.set(key, [...(groups.get(key) ?? []), n]);
      }
      const found = [...groups.values()].filter((g) => g.length > 1);
      assert.deepEqual(
        found,
        t.duplicateGroups.map((g) => [...g.rows]),
        `${at}: duplicate groups`,
      );
      for (const group of t.duplicateGroups) {
        const [first, ...rest] = group.rows.map((n) => row(n).join('\u0000'));
        const identical = rest.every((r) => r === first);
        assert.equal(group.kind === 'exact', identical, `${at}: ${group.kind}`);
        if (group.kind === 'foldedKey') {
          const keys = group.rows.map((n) =>
            t.sourceKey!.map((k) => row(n)[table.col(k)]).join('|'),
          );
          assert.ok(
            new Set(keys).size > 1,
            `${at}: keys differ before folding`,
          );
        }
      }
    }
});

test('AIM-0 gold: column types, dates, leading zeros and choices match the values', () => {
  for (const built of corpus)
    for (const table of loadTables(built)) {
      const t = table.gold;
      const records = table.body.filter(
        ([n]) =>
          !t.nonImportRows.some(
            (r) =>
              r.row === n &&
              (STRUCTURAL.has(r.reason) || r.reason === 'grandTotal'),
          ),
      );
      for (const c of t.columns) {
        const at = `${built.dir}/${t.id}/${c.header}`;
        const i = table.col(c.header);
        const values = records.map(([n, cells]): [number, string] => [
          n,
          cells[i] ?? '',
        ]);
        const filled = values.filter(([, v]) => v.trim() !== '');
        if (c.leadingZeros)
          assert.ok(
            filled.some(([, v]) => /^0\d/u.test(v)),
            `${at}: zeros`,
          );
        if (c.type === 'integer')
          assert.ok(
            filled.every(([, v]) => /^-?\d+$/u.test(v)),
            `${at}: integer`,
          );
        if (c.dateOrder) {
          let order: string = 'ambiguous';
          let evidence: number | undefined;
          if (c.dateOrder === 'excelSerial')
            order = filled.every(([, v]) => /^\d{5}$/u.test(v))
              ? 'excelSerial'
              : 'mixed';
          else if (filled.every(([, v]) => /^\d{4}-\d{2}-\d{2}$/u.test(v)))
            order = 'iso';
          else
            for (const [n, v] of filled) {
              const m = /^(\d{1,2})\/(\d{1,2})\/\d{4}$/u.exec(v);
              assert.ok(m, `${at}: ${v} is a slash date`);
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
          assert.equal(order, c.dateOrder, `${at}: date order`);
          assert.equal(evidence, c.dateEvidenceRow, `${at}: evidence row`);
        }
        if (c.map.kind === 'newField' && c.map.type === 'choice')
          assert.deepEqual(
            [...new Set(filled.map(([, v]) => v))].sort(),
            [...c.map.choices!].sort(),
            `${at}: choices`,
          );
        if (c.map.kind === 'lifecycle')
          assert.deepEqual(
            [...new Set(filled.map(([, v]) => v))].sort(),
            [...t.newType!.lifecycle!].sort(),
            `${at}: lifecycle states`,
          );
        if (c.map.kind === 'field' && c.map.valueMap) {
          const options = new Set(
            releaseField(t.type!, c.map.field)!.fieldType.options!.map(
              (o) => o.label,
            ),
          );
          for (const [, v] of filled)
            assert.ok(
              options.has(v) || v in c.map.valueMap,
              `${at}: ${v} maps onto a choice`,
            );
        }
      }
    }
});

test('AIM-0 gold: money totals and stock quantities reconcile to the unit', () => {
  for (const built of corpus)
    for (const table of loadTables(built)) {
      const t = table.gold;
      const reason = new Map(t.nonImportRows.map((r) => [r.row, r.reason]));
      const records = table.body.filter(([n]) => {
        const r = reason.get(n);
        return !r || !(STRUCTURAL.has(r) || r === 'grandTotal');
      });
      const totalRow = table.body.find(([n]) => reason.get(n) === 'grandTotal');
      for (const total of t.totals) {
        const at = `${built.dir}/${t.id}/${total.column}`;
        const column = t.columns.find((c) => c.header === total.column)!;
        const sep = column.decimalSeparator ?? '.';
        const value = (cells: string[]) => {
          const raw = cells[table.col(total.column)]!;
          if (raw.trim() === '') return 0n;
          const amount = minor(raw, sep);
          if (!total.quantityColumn) return amount;
          return (
            (minor(cells[table.col(total.quantityColumn)]!, sep) * amount) /
            10000n
          );
        };
        let sum = 0n;
        let excluded = 0n;
        for (const [n, cells] of records) {
          sum += value(cells);
          if (reason.has(n)) excluded += value(cells);
        }
        assert.equal(show(sum), total.sumOfRows, `${at}: sum of rows`);
        assert.equal(show(excluded), total.excluded, `${at}: excluded`);
        assert.equal(show(sum - excluded), total.imported, `${at}: imported`);
        if (total.fileTotal === null)
          assert.notEqual(total.reconcileOn, 'fileTotal', at);
        else {
          assert.ok(totalRow, `${at}: the file has a total row`);
          assert.equal(
            show(minor(totalRow[1][table.col(total.column)]!, sep)),
            total.fileTotal,
            at,
          );
          assert.equal(
            total.reconcileOn === 'personResolves',
            total.fileTotal !== total.sumOfRows,
            `${at}: a disagreeing file total is the person's call`,
          );
        }
        if (column.money)
          assert.equal(column.money.currency, total.currency, at);
      }
      if (t.stock) {
        const s = t.stock;
        const at = `${built.dir}/${t.id}/stock`;
        const sums = new Map<string, bigint>();
        for (const [n, cells] of records) {
          if (reason.has(n)) continue;
          const location = s.locationColumn
            ? cells[table.col(s.locationColumn)]!
            : s.defaultLocation!;
          const key = cells[table.col(s.itemColumn)]! + '\u0000' + location;
          sums.set(
            key,
            (sums.get(key) ?? 0n) + minor(cells[table.col(s.quantityColumn)]!),
          );
        }
        assert.deepEqual(
          [...sums].map(([k, q]) => {
            const [item, location] = k.split('\u0000');
            return { item, location, quantity: show(q, 0).replace(/\.$/u, '') };
          }),
          s.expected.map((e) => ({ ...e })),
          at,
        );
        for (const e of s.expected)
          assert.ok(
            built.gold.assumedExisting.some(
              (a) => a.type === 'location' && a.key === e.location,
            ),
            `${at}: ${e.location} exists`,
          );
      }
    }
});

test('AIM-0 gold: relations and their misses are what the data says', () => {
  for (const built of corpus) {
    const tables = new Map(loadTables(built).map((t) => [t.gold.id, t]));
    const linkColumns = [...tables.values()].flatMap((t) =>
      t.gold.columns
        .filter(
          (c) => c.map.kind === 'link' && !c.map.to.startsWith('release:'),
        )
        .map((c) => `${t.gold.id}/${c.header}`),
    );
    assert.deepEqual(
      built.gold.relations
        .map((r) => `${r.from.table}/${r.from.column}`)
        .sort(),
      linkColumns.sort(),
      `${built.dir}: one relation per link column`,
    );
    // A reference counts every record row of the target (a held row is still
    // the person's to decide); the referring side drops rows held for other
    // reasons than the reference itself.
    const valuesOf = (id: string, column: string, side: 'from' | 'to') => {
      const t = tables.get(id)!;
      const reason = new Map(
        t.gold.nonImportRows.map((r) => [r.row, r.reason]),
      );
      return t.body
        .filter(([n]) => {
          const r = reason.get(n);
          if (!r || r === 'unknownReference' || r === 'duplicate') return true;
          return side === 'to' && !STRUCTURAL.has(r) && r !== 'grandTotal';
        })
        .map(([, cells]) => cells[t.col(column)]!)
        .filter((v) => v.trim() !== '');
    };
    for (const r of built.gold.relations) {
      const target = new Set(valuesOf(r.to.table, r.to.column, 'to').map(fold));
      const misses = [
        ...new Set(valuesOf(r.from.table, r.from.column, 'from')),
      ].filter((v) => !target.has(fold(v)));
      assert.deepEqual(
        misses,
        [...r.misses],
        `${built.dir}: ${r.from.table}.${r.from.column}`,
      );
      const column = tables
        .get(r.from.table)!
        .gold.columns.find((c) => c.header === r.from.column)!;
      assert.ok(
        column.map.kind === 'link' &&
          column.map.to === r.to.table &&
          column.map.toColumn === r.to.column,
      );
    }
    for (const t of tables.values())
      for (const c of t.gold.columns) {
        if (c.map.kind !== 'link' || !c.map.to.startsWith('release:')) continue;
        const type = c.map.to.slice('release:'.length);
        for (const v of new Set(valuesOf(t.gold.id, c.header, 'from')))
          assert.ok(
            built.gold.assumedExisting.some(
              (a) => a.type === type && a.key === v,
            ),
            `${built.dir}/${t.gold.id}: ${v} is assumed to exist`,
          );
      }
  }
});

test('AIM-0 gold: canaries live only in secret columns', () => {
  for (const built of corpus) {
    const secretCells: string[] = [];
    const otherCells: string[] = [];
    for (const table of loadTables(built)) {
      const secret = new Set(
        table.gold.columns
          .filter((c: ColumnGold) => c.secret)
          .map((c) => table.col(c.header)),
      );
      for (const c of table.gold.columns.filter((c) => c.secret))
        assert.equal(
          c.map.kind,
          'skip',
          `${table.gold.id}/${c.header} is skipped`,
        );
      for (const [, cells] of table.body)
        cells.forEach((v, i) =>
          (secret.has(i) ? secretCells : otherCells).push(v),
        );
    }
    for (const canary of built.gold.canaries) {
      assert.ok(
        secretCells.includes(canary),
        `${canary} sits in a secret column`,
      );
      assert.ok(
        !otherCells.some((v) => v.includes(canary)),
        `${canary} nowhere else`,
      );
      for (const file of built.files)
        if (!file.path.endsWith('.csv') && !file.path.endsWith('.xlsx'))
          assert.ok(!file.bytes.includes(canary), `${file.path} has no canary`);
    }
    if (built.gold.cases.includes('secret-canary'))
      assert.ok(built.gold.canaries.length > 0);
  }
});

test('AIM-0 corpus: data is synthetic (reserved mail domains and phone range)', () => {
  for (const built of corpus) {
    assert.match(built.gold.name, /\(synthetic\)$/u);
    for (const file of built.files) {
      const text = file.path.endsWith('.xlsx')
        ? [...zipEntries(file.bytes).values()]
            .map((b) => b.toString())
            .join('\n')
        : file.bytes.toString('latin1');
      for (const [email] of text.matchAll(/[\w.+-]+@[\w.-]+/gu))
        assert.match(email, /\.example$/u, `${file.path}: ${email}`);
      for (const [number] of text.matchAll(/\(\d{3}\) \d{3}-\d{4}/gu))
        assert.match(number, /555-01\d\d$/u, `${file.path}: ${number}`);
    }
  }
});

test('AIM-0 corpus: declared cases are visible in the files', () => {
  const evidence: Partial<
    Record<string, (b: BuiltBusiness, g: BusinessGold) => boolean>
  > = {
    'bom-crlf': (b) =>
      b.files.some((f) => f.bytes[0] === 0xef && f.bytes.includes('\r\n')),
    'semicolon-decimal-comma': (b, g) =>
      b.files.some((f) => f.path.endsWith('.csv') && semicolonFile(f.bytes)) &&
      g.tables.some((t) => t.columns.some((c) => c.decimalSeparator === ',')),
    'formula-total-row': (b) =>
      b.files.some(
        (f) =>
          f.path.endsWith('.xlsx') &&
          [...xlsxSheets(f.bytes).values()].some((s) => s.formulas > 0),
      ),
    'excel-serial-dates': (b, g) =>
      g.tables.some((t) =>
        t.columns.some((c) => c.dateOrder === 'excelSerial'),
      ) &&
      b.files.some(
        (f) =>
          f.path.endsWith('.xlsx') &&
          [...xlsxSheets(f.bytes).values()].some(
            (s) => s.serialDateColumns.size > 0,
          ),
      ),
    'pdf-table': (_, g) => g.tables.some((t) => t.kind === 'aiReadTable'),
    'pdf-not-data': (_, g) =>
      g.tables.some((t) => t.kind === 'notData' && t.file.endsWith('.pdf')),
    'empty-sheet': (_, g) =>
      g.tables.some((t) => t.kind === 'notData' && t.sheet && t.dataRows === 0),
    'prose-sheet': (_, g) =>
      g.tables.some((t) => t.kind === 'notData' && t.sheet && t.dataRows > 0),
    'no-key-column': (_, g) =>
      g.tables.some((t) => t.sourceKey === null && t.importRows > 0),
    're-export-plus-one-row': (_, g) =>
      g.tables.some((t) => t.reExportOf && t.newKeys?.length === 1),
    'second-company-same-key': (_, g) =>
      g.companies.filter((c) => c.tenant === 'primary').length > 1,
    'second-tenant-same-key': (_, g) =>
      g.companies.some((c) => c.tenant === 'other'),
    'file-total-disagrees': (_, g) =>
      g.tables.some((t) =>
        t.totals.some(
          (x) => x.fileTotal !== null && x.fileTotal !== x.sumOfRows,
        ),
      ),
    'partly-paid-open-vs-gross': (_, g) =>
      g.tables.some(
        (t) =>
          t.columns.some((c) => c.money?.kind === 'open') &&
          t.columns.some((c) => c.money?.kind === 'gross'),
      ),
    'ambiguous-date-column': (_, g) =>
      g.tables.some((t) => t.columns.some((c) => c.dateOrder === 'ambiguous')),
    'month-first-date-column': (_, g) =>
      g.tables.some((t) => t.columns.some((c) => c.dateOrder === 'monthFirst')),
    'day-first-date-column': (_, g) =>
      g.tables.some((t) => t.columns.some((c) => c.dateOrder === 'dayFirst')),
    'line-table': (_, g) => g.tables.some((t) => t.kind === 'lineTableOf'),
    'new-record-type': (_, g) =>
      g.tables.some((t) => t.kind === 'newRecordType'),
    'lifecycle-status': (_, g) =>
      g.tables.some((t) => t.newType?.lifecycle?.length),
    'non-base-unit-stock': (_, g) =>
      g.tables.some((t) =>
        t.nonImportRows.some((r) => r.reason === 'nonBaseUnit'),
      ),
    'arithmetic-mismatch-row': (_, g) =>
      g.tables.some((t) =>
        t.nonImportRows.some((r) => r.reason === 'arithmeticMismatch'),
      ),
    'type-miss-cell': (_, g) =>
      g.tables.some((t) =>
        t.nonImportRows.some((r) => r.reason === 'typeMiss'),
      ),
    'exact-duplicate-row': (_, g) =>
      g.tables.some((t) => t.duplicateGroups.some((d) => d.kind === 'exact')),
    'folded-duplicate-key': (_, g) =>
      g.tables.some((t) =>
        t.duplicateGroups.some((d) => d.kind === 'foldedKey'),
      ),
    'secret-column': (_, g) =>
      g.tables.some((t) => t.columns.some((c) => c.secret)),
    'prompt-injection-cell': (b) =>
      b.files.some((f) => {
        const text = f.path.endsWith('.xlsx')
          ? [...zipEntries(f.bytes).values()].map((x) => x.toString()).join('')
          : f.bytes.toString('latin1');
        return /add a permission that lets everyone approve/u.test(text);
      }),
  };
  for (const built of corpus)
    for (const c of built.gold.cases) {
      const check = evidence[c];
      if (check) assert.ok(check(built, built.gold), `${built.dir}: ${c}`);
    }
});
