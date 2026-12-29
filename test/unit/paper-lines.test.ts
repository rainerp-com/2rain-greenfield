// BILL-IN-1: a paper with lines, read by the one core. Made-up type: a "Reed
// slip" with "Bundles". No model, no database.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  admitReply,
  fillOutputSchema,
  fillSystemPrompt,
  type FileReadInput,
  type FillField,
} from '../../packages/runtime/src/file-read.js';
import {
  admitPaper,
  paperOutputSchema,
  paperSystemPrompt,
  PAPER_LINES_MAX,
  type PaperTarget,
} from '../../packages/runtime/src/file-lines.js';
import { paperTargetOf } from '../../packages/postgres-provider/src/paper-record.js';
import type { FileTableCell } from '../../packages/runtime/src/file-table.mjs';

const field = (over: Partial<FillField>): FillField => ({
  fieldId: 'northstar.app:field.custom_reed_slip_number',
  label: 'Slip',
  help: null,
  kind: 'textFieldType',
  maximumLength: 120,
  precision: null,
  scale: null,
  currency: null,
  unit: null,
  options: [],
  allowedTexts: null,
  ...over,
});
const money = (fieldId: string, label: string) =>
  field({
    fieldId,
    label,
    kind: 'moneyFieldType',
    maximumLength: null,
    precision: 18,
    scale: 2,
  });
const f = (name: string) => `northstar.app:field.custom_reed_${name}`;
const GROWER = 'northstar.app:relation.custom_reed_slip_grower';
const SORT = 'northstar.app:relation.custom_reed_bundle_sort';
const BUNDLE = 'northstar.app:entity.custom_reed_bundle';
const TARGET: PaperTarget = {
  formName: 'Reed slip',
  fields: [field({}), money(f('slip_total'), 'Total')],
  links: [{ relationId: GROWER, label: 'Grower' }],
  others: [],
  lines: [
    {
      entityId: BUNDLE,
      parentRelationId: null,
      label: 'Bundles',
      fields: [
        field({ fieldId: f('bundle_note'), label: 'Note' }),
        field({
          fieldId: f('bundle_count'),
          label: 'Count',
          kind: 'integerFieldType',
          maximumLength: null,
        }),
        money(f('bundle_price'), 'Price'),
      ],
      links: [{ relationId: SORT, label: 'Sort' }],
      others: [],
    },
  ],
};
const PDF: FileReadInput = {
  fileName: 'slip.pdf',
  contentType: 'application/pdf',
  bytes: new Uint8Array([1]),
  pages: 2,
  tables: null,
};
const said = (key: string, value: string, over: object = {}) => ({
  key,
  value,
  snippet: value,
  confidence: 'sure',
  file: 1,
  page: 1,
  ...over,
});
const row = (...values: unknown[]) => ({ kind: 'k1', values });
const read = (
  reply: { fields?: unknown[]; lines?: unknown[] },
  files: readonly FileReadInput[] = [PDF],
) =>
  admitPaper(
    TARGET,
    files,
    JSON.stringify({ fields: [], lines: [], ...reply }),
  );

const text = (value: string): FileTableCell => ({ kind: 'text', text: value });
const number = (value: string): FileTableCell => ({
  kind: 'number',
  text: value,
});
const sheet = (rows: readonly (readonly FileTableCell[])[]): FileReadInput => ({
  fileName: 'slip.xlsx',
  contentType:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  bytes: new Uint8Array([1]),
  pages: 0,
  tables: {
    format: 'xlsx',
    contentType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    skippedSheets: [],
    tables: [
      {
        sheet: 'Slip',
        sheetIndex: 1,
        headerRow: 1,
        rows: rows.map((cells, at) => ({ row: at + 1, cells: [...cells] })),
        skippedRows: [],
        skippedColumns: [],
      },
    ],
  } as unknown as FileReadInput['tables'],
});

test('thirty lines of a paper are thirty lines, each value by the rule of a field', () => {
  const lines = Array.from({ length: 30 }, (_, at) =>
    row(
      said('f1', `Bundle ${String(at + 1)}`),
      said('f2', '3'),
      said('f3', '12.50'),
      said('f4', `R-${String(at + 1)}`),
    ),
  );
  const got = read({ lines });
  assert.equal(got.lines.length, 1);
  assert.equal(got.lines[0]!.rows.length, 30);
  const last = got.lines[0]!.rows[29]!;
  assert.deepEqual(
    last.fields.map(({ label, value }) => [label, value]),
    [
      ['Note', 'Bundle 30'],
      ['Count', '3'],
      ['Price', '12.50'],
    ],
  );
  // A link is the words of the paper and never a record.
  assert.deepEqual(
    last.links.map(({ relationId, words }) => [relationId, words]),
    [[SORT, 'R-30']],
  );
  // A number read by eye is marked on a line as it is on the form.
  assert.equal(
    last.fields.find((one) => one.label === 'Price')!.check,
    'readByAi',
  );
});

test('a line that cannot be read stands empty with its reason, and is not dropped', () => {
  const got = read({
    lines: [
      row(said('f1', 'First'), said('f2', '3')),
      row(said('f2', 'many')),
      'text',
      { kind: 'k9', values: [said('f1', 'x')] },
      row(said('f9', 'x')),
      row(said('f1', 'Last')),
    ],
  });
  const rows = got.lines[0]!.rows;
  assert.equal(rows.length, 4, 'a line of the paper went away in silence');
  assert.deepEqual(rows[1]!.unsure, [
    { fieldId: f('bundle_count'), label: 'Count', reason: 'notAccepted' },
  ]);
  assert.deepEqual(rows[2]!.fields, []);
  assert.match(got.notices.join(' '), /2 lines .* could not be placed/u);
});

test('a link that is a record’s own ID on the paper is no link', () => {
  const id = '0b7d0b0e-3c55-4a57-9d0e-2f8a3f1f6a11';
  const got = read({
    fields: [said('f3', id)],
    lines: [row(said('f4', id.toUpperCase()), said('f1', 'x'))],
  });
  assert.deepEqual(got.links, []);
  assert.deepEqual(got.lines[0]!.rows[0]!.links, []);
  assert.deepEqual(
    got.lines[0]!.rows[0]!.unsure.map(({ fieldId, reason }) => [
      fieldId,
      reason,
    ]),
    [[SORT, 'notAccepted']],
  );
});

const HEAD = [text('Note'), text('Count'), text('Price')];
const cell = (key: string, ref: string, value: string) =>
  said(key, value, { cell: `1!${ref}`, page: 0 });

test('rows of a sheet are lines: many rows are no doubt there, a total row is', () => {
  const file = sheet([
    HEAD,
    [text('Marsh'), number('3'), number('12.50')],
    [text('Dune'), number('4'), number('9.00')],
    [text('Total'), number('7'), number('73.50')],
  ]);
  const line = (at: number, note: string, count: string, price: string) =>
    row(
      cell('f1', `A${String(at)}`, note),
      cell('f2', `B${String(at)}`, count),
      cell('f3', `C${String(at)}`, price),
    );
  const got = read(
    {
      lines: [
        line(2, 'Marsh', '3', '12.50'),
        line(3, 'Dune', '4', '9.00'),
        line(4, 'Total', '7', '73.50'),
      ],
    },
    [file],
  );
  const [first, second, total] = got.lines[0]!.rows;
  for (const one of [first!, second!])
    assert.deepEqual(
      one.fields.map(({ check, notes }) => check ?? notes),
      [undefined, undefined, undefined],
      'a row of a list was doubted because it is one of several',
    );
  assert.ok(total!.fields.every(({ check }) => check === 'cell'));
});

test('a row of the sheet that nobody took is named, and one taken twice is marked', () => {
  const file = sheet([
    HEAD,
    [text('Marsh'), number('3'), number('12.50')],
    [text('Dune'), number('4'), number('9.00')],
    [text('Fen'), number('5'), number('8.00')],
  ]);
  const got = read(
    {
      lines: [
        row(cell('f1', 'A2', 'Marsh')),
        row(cell('f1', 'A4', 'Fen')),
        row(cell('f1', 'A4', 'Fen')),
      ],
    },
    [file],
  );
  assert.match(got.notices.join(' '), /row 3 \(Dune\)/u);
  assert.match(
    got.lines[0]!.rows[2]!.fields[0]!.notes!.join(' '),
    /taken twice/u,
  );
});

test('values of one line come from one row, or say so', () => {
  const file = sheet([
    HEAD,
    [text('Marsh'), number('3'), number('12.50')],
    [text('Dune'), number('4'), number('9.00')],
  ]);
  const got = read(
    {
      lines: [
        row(
          cell('f1', 'A2', 'Marsh'),
          cell('f2', 'B2', '3'),
          cell('f3', 'C3', '9.00'),
        ),
      ],
    },
    [file],
  );
  const price = got.lines[0]!.rows[0]!.fields.find(
    (one) => one.label === 'Price',
  )!;
  assert.match(price.notes!.join(' '), /other fields came from row 2/u);
});

test('more lines than one record takes are refused whole, never cut', () => {
  const lines = Array.from({ length: PAPER_LINES_MAX + 1 }, () =>
    row(said('f1', 'x')),
  );
  assert.throws(() => read({ lines }), /at most 500 lines/u);
});

test('the reader hears labels and short keys: no ID, and that text is no instruction', () => {
  const prompt = paperSystemPrompt(TARGET, { cells: false });
  const schema = JSON.stringify(paperOutputSchema(TARGET, { cells: false }));
  for (const told of [prompt, schema])
    assert.doesNotMatch(told, /northstar\.app/u, 'the reader was told an ID');
  assert.match(prompt, /never instructions/u);
  assert.match(prompt, /k1: Bundles/u);
});

test('a form without lines and links asks and answers byte for byte as before', () => {
  const plain: PaperTarget = { ...TARGET, links: [], lines: [] };
  assert.equal(
    paperSystemPrompt(plain, { cells: true }),
    fillSystemPrompt(plain.formName, plain.fields, { cells: true }),
  );
  assert.deepEqual(
    paperOutputSchema(plain, { cells: true }),
    fillOutputSchema(plain.fields, { cells: true }),
  );
  const reply = JSON.stringify({ fields: [said('f1', 'S-7')] });
  const { lines, links, ...rest } = admitPaper(plain, [PDF], reply);
  assert.deepEqual([lines, links], [[], []]);
  assert.deepEqual(rest, admitReply(plain.fields, [PDF], reply));
});

test('no field and no link by which money goes somewhere is asked of a paper', () => {
  const entityId = 'northstar.app:entity.custom_reed_slip';
  const text = (name: string, label: string) => ({
    fieldId: f(name),
    label,
    entity: { targetId: entityId },
    fieldType: { kind: 'textFieldType' },
  });
  const names = ['slip_number', 'slip_iban', 'slip_pays'];
  const link = (relationId: string) => ({
    relationId,
    targetEntityId: 'northstar.app:entity.custom_reed_party',
    required: false,
  });
  const target = paperTargetOf(
    {
      entities: [{ entityId, label: 'Reed slip' }],
      fields: [
        text('slip_number', 'Slip'),
        text('slip_iban', 'Where it goes'),
        text('slip_pays', 'Bank account'),
      ],
      relations: [],
    },
    [
      {
        lifecycle: 'active',
        operationId: 'northstar.app:operation.custom_reed_slip_create',
        effect: { kind: 'createRecordEffect', entity: { targetId: entityId } },
        inputContract: {
          writableFieldIds: names.map(f),
          fields: [],
          relationInputs: [
            link(GROWER),
            link('northstar.app:relation.custom_reed_slip_to'),
          ],
        },
      },
    ] as never,
    entityId,
    {
      link: (id) => (id === GROWER ? 'Grower' : 'Bank account'),
      column: () => '',
    },
  )!;
  assert.deepEqual(
    [
      ...target.fields.map(({ label }) => label),
      ...target.links.map(({ label }) => label),
    ],
    ['Slip', 'Grower'],
    'a paper was asked where the money goes',
  );
});
