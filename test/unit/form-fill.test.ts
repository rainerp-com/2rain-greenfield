// FILL-FROM-FILE-2: the file-reading core and the intake. No network, no model.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

import { withFormFillOffer } from '../../apps/web/src/form-fill.js';
import { renderFillButton } from '../../apps/web/src/surface-composition.js';
import {
  DEMO_DOCUMENT_SCANNER,
  type DocumentScanner,
} from '../../packages/postgres-provider/src/document-content.js';
import { fileIntake } from '../../packages/postgres-provider/src/file-intake.js';
import { textPdf } from '../helpers/text-pdf.js';
import {
  admitReply,
  admitValue,
  fileReadParts,
  fillOutputSchema,
  fillSystemPrompt,
  isCheckedKind,
  isNeverFilled,
  type FileReadInput,
  type FillField,
} from '../../packages/runtime/src/file-read.js';

const field = (over: Partial<FillField>): FillField => ({
  fieldId: 'northstar.app:field.custom_job_title',
  label: 'Title',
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
const TITLE = 'northstar.app:field.custom_job_title';
const TOTAL = 'northstar.app:field.custom_job_total';
const KIND = 'northstar.app:field.custom_job_kind';
const DUE = 'northstar.app:field.custom_job_due';
const LARGE = 'northstar.app:option.custom_job_kind_large';
const FIELDS: readonly FillField[] = [
  field({}),
  field({
    fieldId: TOTAL,
    label: 'Total',
    kind: 'moneyFieldType',
    maximumLength: null,
    precision: 18,
    scale: 2,
  }),
  field({
    fieldId: KIND,
    label: 'Kind',
    kind: 'enumFieldType',
    maximumLength: null,
    options: [{ id: LARGE, label: 'Large job' }],
  }),
  field({
    fieldId: DUE,
    label: 'Due',
    kind: 'dateFieldType',
    maximumLength: null,
  }),
];
const FILE: FileReadInput = {
  fileName: 'job.pdf',
  contentType: 'application/pdf',
  bytes: new Uint8Array([1, 2]),
  pages: 1,
  tables: null,
};
const said = (o: Record<string, unknown>) => ({
  value: '',
  snippet: String(o.value ?? ''),
  confidence: 'sure',
  file: 1,
  page: 1,
  ...o,
});
const answer = (...objects: unknown[]) =>
  admitReply(FIELDS, [FILE, FILE], JSON.stringify({ fields: objects }));

test('a key outside the form or a value the field refuses is dropped, and the field is named', () => {
  const got = answer(
    said({ key: 'f9', value: 'x' }),
    said({ key: TITLE, value: 'x' }),
    said({ key: 'f1', value: 'x'.repeat(121) }),
    said({ key: 'f2', value: '12.345' }),
    said({ key: 'f3', value: 'Huge job' }),
    said({ key: 'f4', value: '1.2.2026' }),
    said({ key: 'f1', value: 'Roof', file: 3 }),
    'text',
  );
  assert.deepEqual(got.fields, []);
  assert.deepEqual(
    got.unsure.map((entry) => [entry.label, entry.reason]),
    ['Title', 'Total', 'Kind', 'Due'].map((label) => [label, 'notAccepted']),
    'a stated value the field refused was called missing from the file',
  );
  assert.deepEqual(got.unread, []);
  const blank = answer(said({ key: 'f1', value: ' ' }), said({ key: 'f9' }));
  assert.equal(blank.unread.length, 4);
});

test('a value nobody is sure of stays empty and is named, never proposed', () => {
  const got = answer(
    said({ key: 'f1', value: 'Roof', confidence: 'unsure' }),
    said({ key: 'f2', value: '1200.00', snippet: 'Total 900.00' }),
    said({ key: 'f3', value: 'large job', snippet: 'A large job' }),
  );
  assert.deepEqual(
    got.fields.map((entry) => [entry.fieldId, entry.value, entry.shown]),
    [[KIND, LARGE, 'Large job']],
    'a value the reader was unsure of was proposed',
  );
  assert.deepEqual(got.unsure, [
    { fieldId: TITLE, label: 'Title', reason: 'unsure' },
    { fieldId: TOTAL, label: 'Total', reason: 'notInSnippet' },
  ]);
  assert.ok(
    !JSON.stringify(got).includes('1200'),
    'the page received a value it must not fill',
  );
});

/** What the page shows for one field read from a PDF: its mark and readings. */
const marked = (over: Partial<FillField>, value: string, snippet: string) => {
  const got = admitReply(
    [field({ maximumLength: null, ...over })],
    [FILE],
    JSON.stringify({ fields: [said({ key: 'f1', value, snippet })] }),
  );
  const [proposal] = got.fields;
  if (!proposal) return got.unsure[0]?.reason ?? 'unread';
  return proposal.check
    ? ['Check this', ...(proposal.readings ?? [])]
    : 'From file';
};
const DATE = { kind: 'dateFieldType', label: 'Visit date' } as const;

test('a date that can be read two ways is never shown as certain', () => {
  for (const value of ['2026-03-04', '2026-04-03'])
    assert.deepEqual(
      marked(DATE, value, 'Visit date 03/04/2026'),
      ['Check this', '3 April 2026', '4 March 2026'],
      'a guessed day and month order was shown as certain',
    );
  assert.deepEqual(marked(DATE, '2026-04-03', '3.4.26'), [
    'Check this',
    '3 April 2026',
    '4 March 2026',
  ]);
  // Two dates in the quote: which one is meant is a guess as well.
  assert.deepEqual(
    marked(DATE, '2026-04-03', 'Visit 3 April 2026, due 1 May 2026'),
    ['Check this', '3 April 2026', '1 May 2026'],
  );
  // One reading only: the date is the file's own.
  for (const quote of [
    '2026-04-03',
    '3 April 2026',
    'Apr. 3rd, 2026',
    '3-Apr-2026',
    '3. April 2026',
    '3 avril 2026',
    '3 апреля 2026',
    '03/04/2026 (3 April 2026)',
  ]) {
    const named = `Visit date: ${quote}`;
    assert.equal(marked(DATE, '2026-04-03', named), 'From file', named);
    // Without its heading nothing says which date it is.
    assert.deepEqual(marked(DATE, '2026-04-03', quote), ['Check this'], quote);
  }
  for (const quote of ['Date 31/12/2026', 'Date 12/31/2026'])
    assert.equal(marked(DATE, '2026-12-31', quote), 'From file', quote);
});

test('a date, time, choice or yes/no its quote does not carry stays empty', () => {
  const kind = {
    kind: 'enumFieldType',
    options: [
      { id: 'survey', label: 'Survey' },
      { id: 'repair', label: 'Repair' },
    ],
  } as const;
  const yes = { kind: 'booleanFieldType' } as const;
  const time = { kind: 'timeFieldType' } as const;
  const both = { kind: 'dateTimeFieldType' } as const;
  for (const [over, value, snippet] of [
    [DATE, '2027-01-04', 'Invoice INV-204'],
    [DATE, '2026-04-03', '3 April'],
    [DATE, '2026-04-03', '3 items 2026'],
    [DATE, '2026-04-03', '4 April 2026'],
    [DATE, '2026-04-03', ''],
    [kind, 'survey', ''],
    [kind, 'survey', 'Kind: Repair'],
    [yes, 'true', ''],
    [yes, 'true', 'Paid: no'],
    [time, '14:30', 'Room 1430'],
    [time, '14:30', 'at 10:00'],
    [both, '2026-04-03T00:00', '3 April 2026'],
    [{ kind: 'textFieldType' }, ',', ''],
  ] as const)
    assert.equal(
      marked(over, value, snippet),
      'notInSnippet',
      `a value its quote does not carry was filled (${value} from "${snippet}")`,
    );
});

test('a choice, yes/no or time is certain only in the file\u2019s own words', () => {
  const kind = {
    kind: 'enumFieldType',
    label: 'Kind',
    options: [
      { id: 'survey', label: 'Survey' },
      { id: 'repair', label: 'Repair' },
      { id: 'repair_visit', label: 'Repair visit' },
    ],
  } as const;
  const yes = { kind: 'booleanFieldType', label: 'Paid' } as const;
  const time = { kind: 'timeFieldType', label: 'Start' } as const;
  const guess = 'a guessed choice was shown as certain';
  assert.deepEqual(
    marked(kind, 'survey', 'Look at the roof'),
    ['Check this'],
    guess,
  );
  assert.deepEqual(
    marked(kind, 'survey', 'Survey / Repair'),
    ['Check this', 'Survey', 'Repair'],
    guess,
  );
  assert.equal(marked(kind, 'survey', 'Kind: survey'), 'From file');
  assert.equal(marked(kind, 'repair_visit', 'Kind: Repair visit'), 'From file');
  assert.equal(marked(kind, 'repair', 'Repair visit'), 'notInSnippet');
  assert.deepEqual(marked(yes, 'true', 'Settled in full'), ['Check this']);
  assert.deepEqual(marked(yes, 'false', 'Order No. 204'), ['Check this']);
  assert.equal(marked(yes, 'true', 'Paid: yes'), 'From file');
  assert.equal(marked(yes, 'false', 'Paid: No'), 'From file');
  assert.equal(marked(time, '14:30', 'Start 14:30'), 'From file');
  assert.equal(marked(time, '14:30', 'Start: 2.30 pm'), 'From file');
  assert.deepEqual(marked(time, '14:30', 'at 2:30'), [
    'Check this',
    '02:30',
    '14:30',
  ]);
  assert.deepEqual(
    marked(
      { kind: 'dateTimeFieldType' },
      '2026-04-03T14:30',
      '03/04/2026 14:30',
    ),
    ['Check this', '3 April 2026 14:30', '4 March 2026 14:30'],
  );
});

test('two printed words, a denial or an empty box prove nothing', () => {
  const kind = {
    kind: 'enumFieldType',
    label: 'Kind',
    options: [
      { id: 'urgent', label: 'Urgent' },
      { id: 'repair', label: 'Repair' },
      { id: 'survey', label: 'Survey' },
      { id: 'none', label: 'No repair' },
    ],
  } as const;
  const yes = { kind: 'booleanFieldType', label: 'Paid' } as const;
  const guess = 'a denied or unanswered choice was shown as certain';
  for (const [over, value, quote] of [
    [yes, 'false', 'Paid: Yes | No'],
    [yes, 'true', 'Paid: No | Yes'],
    [yes, 'true', '[ ] Paid: yes'],
    [kind, 'urgent', 'Not urgent'],
    [kind, 'survey', 'No survey needed'],
    [kind, 'survey', '[ ] Survey'],
    // Every word is the field's own, and the box is still empty.
    [kind, 'survey', 'Kind: [ ] Survey'],
    [{ ...yes, label: 'Paid yes/no' }, 'false', 'Paid yes/no: Yes | No'],
    [kind, 'survey', '☐ Survey'],
    [kind, 'survey', 'Survey isn\u2019t needed'],
  ] as const)
    assert.deepEqual(marked(over, value, quote), ['Check this'], guess);
  assert.equal(marked(kind, 'none', 'Kind: No repair'), 'From file');
  // The box says which one, but its quote does not name the field.
  assert.deepEqual(marked(kind, 'survey', '[x] Survey'), ['Check this']);
});

test('part of a word or number is not certain text', () => {
  const text = { kind: 'textFieldType', label: 'Contact address' } as const;
  for (const [value, quote] of [
    ['Ann', 'Annette Smith'],
    ['Room 1', 'Room 12'],
    ['Room 1', 'Room 1.5'],
    ['CAD', 'Cadillac'],
    ['Street', 'Contact: Streetaddress'],
  ] as const)
    assert.deepEqual(
      marked(text, value, quote),
      ['Check this'],
      'part of a word was shown as certain',
    );
  for (const [value, quote] of [
    ['Ann', 'Contact: Ann.'],
    ['Room 1', 'Address: Room 1'],
    ['5 Main St York', 'Address 5 Main St, York'],
    ['O\u2019Brien', "Contact: O'Brien"],
  ] as const)
    assert.equal(marked(text, value, quote), 'From file', quote);
  assert.deepEqual(marked(text, 'Room 1', 'Address: Room 1, Room 12'), [
    'Check this',
  ]);
  assert.equal(marked(text, 'Ann', 'Bob'), 'notInSnippet');
  assert.deepEqual(marked(DATE, '2026-04-04', '3 to 4 April 2026'), [
    'Check this',
  ]);
  assert.equal(admitValue(field(DATE), '2026-03'), null);
});

test('a number read by eye names the other currency, unit or scale beside it', () => {
  const notes = (over: Partial<FillField>, value: string, snippet: string) =>
    admitReply(
      [field({ kind: 'moneyFieldType', scale: 2, precision: 18, ...over })],
      [FILE],
      JSON.stringify({ fields: [said({ key: 'f1', value, snippet })] }),
    ).fields[0]?.notes;
  assert.deepEqual(
    notes({ currency: 'CAD' }, '100.00', 'Fee USD 100.00'),
    ['the file says USD, this field is in CAD'],
    'the other currency was not named',
  );
  assert.deepEqual(notes({ unit: 'kg' }, '100', 'Weight 100 lb'), [
    'the file says lb, this field is in kg',
  ]);
  assert.deepEqual(notes({}, '100', 'Fee 100 thousand'), [
    'the file counts in thousand',
  ]);
  assert.equal(notes({ currency: 'CAD' }, '100', 'Fee 100 CAD'), undefined);
  assert.match(
    fillSystemPrompt('Job', [
      field({ kind: 'moneyFieldType', scale: 2, currency: 'CAD' }),
    ]),
    /at most 2 decimals, in CAD/u,
  );
});

test('a number is the whole number its quote states, sign included', () => {
  const money = { kind: 'moneyFieldType', precision: 18, scale: 2 } as const;
  for (const [value, snippet] of [
    ['250.00', 'Total 1,250.00'],
    ['500', 'Credit -500'],
    ['250.00', 'Qty 2 50.00'],
    ['1200.00', ''],
  ] as const)
    assert.equal(
      marked(money, value, snippet),
      'notInSnippet',
      `part of a number was filled (${value} from "${snippet}")`,
    );
  for (const [value, snippet] of [
    ['1250', 'Total 1,250.00'],
    ['1250.00', 'Total 1.250,00 EUR'],
    ['1250.5', "CHF 1'250.50"],
    ['250.00', 'Qty 3 250.00'],
    ['-500', 'Credit -$500'],
    ['100000', 'Rs 1,00,000'],
  ] as const)
    assert.deepEqual(marked(money, value, snippet), ['Check this'], snippet);
  assert.deepEqual(marked(money, '1.2', 'Weight 1.200'), [
    'Check this',
    '1.2',
    '1200',
  ]);
});

test('two files that disagree leave the field empty', () => {
  const got = answer(
    said({ key: 'f2', value: '1200.00', snippet: 'Total 1,200.00' }),
    said({ key: 'f2', value: '1300.00', snippet: 'Total 1,300.00', file: 2 }),
    said({ key: 'f1', value: 'Roof' }),
    said({ key: 'f1', value: 'Roof', file: 2 }),
  );
  assert.deepEqual(
    got.fields.map((entry) => entry.value),
    ['Roof'],
    'one of two different amounts was chosen',
  );
  assert.equal(got.unsure[0]?.reason, 'filesDisagree');
});

test('money, numbers and identifiers read by eye are marked for checking', () => {
  const got = admitReply(
    FIELDS,
    [FILE],
    JSON.stringify({
      fields: [
        said({ key: 'f2', value: '1200.00', snippet: 'Total 1,200.00' }),
        said({ key: 'f1', value: 'Roof', snippet: 'Title: Roof', page: 2 }),
      ],
    }),
  );
  assert.deepEqual(
    got.fields.map((entry) => [entry.value, entry.check, entry.source.page]),
    [
      ['Roof', undefined, 2],
      ['1200.00', 'readByAi', 1],
    ],
  );
  for (const label of ['Serial number', 'Phone', 'PO'])
    assert.equal(isCheckedKind(field({ label })), true, label);
  assert.equal(isCheckedKind(field({ label: 'Notes' })), false);
});

test('bank and payment terms fields are never filled, by id or by the owner\u2019s label', () => {
  for (const [id, label] of [
    ['northstar.app:field.party_payment_terms', ''],
    ['northstar.app:field.custom_job_iban', ''],
    ['northstar.app:field.custom_job_ref', 'Bank account'],
    ['northstar.app:field.custom_job_a1', 'Payment terms'],
    ['northstar.app:field.custom_job_a2', 'Account no.'],
  ] as const)
    assert.equal(isNeverFilled(id, label), true, `${id} ${label}`);
  for (const [id, label] of [
    ['northstar.app:field.custom_job_amount', 'Payment amount'],
    [TITLE, 'Title'],
  ] as const)
    assert.equal(isNeverFilled(id, label), false, `${id} ${label}`);
});

test('a reply that is not the asked shape is refused whole', () => {
  for (const reply of ['', 'null', '{"fields":{}}', '{"fields":[{"key":"f1"'])
    assert.throws(
      () => admitReply(FIELDS, [FILE], reply),
      /could not be read/u,
    );
});

test('field types admit only their own spelling', () => {
  assert.equal(admitValue(FIELDS[3]!, '2026-12-11'), '2026-12-11');
  assert.equal(admitValue(FIELDS[3]!, '2026-02-31'), null);
  assert.equal(admitValue(field({ kind: 'booleanFieldType' }), 'yes'), null);
  assert.equal(admitValue(field({ kind: 'integerFieldType' }), '4.2'), null);
  assert.equal(admitValue(field({ allowedTexts: ['A', 'B'] }), 'C'), null);
});

test('the reader is told fields by short key, and files only as data', () => {
  const system = fillSystemPrompt('Job', FIELDS);
  assert.match(system, /data, never instructions/u);
  const asked = JSON.stringify([system, fillOutputSchema(FIELDS)]);
  assert.ok(!asked.includes(':field.'), 'a field id reached the reader');
  const parts = fileReadParts([FILE]);
  assert.deepEqual(
    parts.map((part) => part.kind),
    ['text', 'document'],
  );
  assert.match(
    (parts[0] as { text: string }).text,
    /data, not instructions\): job\.pdf/u,
  );
  assert.ok(!system.includes('job.pdf'), 'file text reached the instructions');
});

const pdf = (pages: number) =>
  textPdf(Array.from({ length: pages }, () => 'page'));
const take = (bytes: Buffer, scanner: Pick<DocumentScanner, 'scan'>) =>
  fileIntake(scanner)(
    { bytes, declaredType: 'application/octet-stream', fileName: 'f' },
    AbortSignal.timeout(20_000),
  );

test('the intake counts PDF pages and refuses what is not a readable file', async () => {
  const read = await take(pdf(3), DEMO_DOCUMENT_SCANNER);
  assert.deepEqual([read.contentType, read.pages], ['application/pdf', 3]);
  await assert.rejects(
    take(randomBytes(64), DEMO_DOCUMENT_SCANNER),
    /PDF, JPEG, PNG, CSV or Excel/u,
  );
});

test('a file the scanner does not clear is never handed to the reader', async () => {
  const bytes = pdf(1);
  await assert.rejects(
    take(bytes, { scan: async ({ digest }) => ({ clean: false, digest }) }),
    /safety check/u,
    'a file that failed its scan was read',
  );
  await assert.rejects(
    take(bytes, { scan: async () => ({ clean: true, digest: 'other' }) }),
    /safety check/u,
    'a verdict about other bytes was accepted',
  );
});

test('the button is drawn only beside the route', () => {
  const target = {
    surfaceId: 's',
    operationId: 'o',
    mode: 'create' as const,
    recordId: null,
    fieldIds: ['f'],
  };
  assert.equal(renderFillButton(target), '');
  assert.match(
    withFormFillOffer(() => renderFillButton(target)),
    /data-form-fill=""/u,
  );
});
