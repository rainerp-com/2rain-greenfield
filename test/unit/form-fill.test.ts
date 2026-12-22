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
  pages: 2,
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
    got.unread.map((entry) => entry.label),
    ['Title', 'Total', 'Kind', 'Due'],
  );
});

test('a value nobody is sure of stays empty and is named, never proposed', () => {
  const got = answer(
    said({ key: 'f1', value: 'Roof', confidence: 'unsure' }),
    said({ key: 'f2', value: '1200.00', snippet: 'Total 900.00' }),
    said({ key: 'f3', value: 'large job', snippet: 'size L' }),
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
  const got = answer(
    said({ key: 'f2', value: '1200.00', snippet: 'Total 1,200.00' }),
    said({ key: 'f1', value: 'Roof', page: 2 }),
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
