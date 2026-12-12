// FILL-FROM-FILE slice 1: the shared file-reading core and the adapter's read()
// (docs/design-notes/FILL-FROM-FILE.md §4, §6). No network: the model is scripted.
import assert from 'node:assert/strict';
import test from 'node:test';

import { toContentBlock } from '../../packages/operations-agent/src/anthropic-model.js';
import { ModelKey } from '../../packages/operations-agent/src/keys.js';
import { scriptedReader } from '../../packages/operations-agent/src/model.js';
import { openAiModel } from '../../packages/operations-agent/src/openai-model.js';
import { fileReadCost } from '../../apps/api/src/composition-root.js';
import { withFormFillOffer } from '../../apps/web/src/form-fill.js';
import { renderFillButton } from '../../apps/web/src/surface-composition.js';
import {
  admitProposal,
  admitValue,
  fileReadFloorTokens,
  fileReadParts,
  fillOutputSchema,
  fillSystemPrompt,
  FORM_FILL_RECOMMENDED,
  isCheckedKind,
  isNeverFilled,
  ProposalStreamParser,
  type FillField,
} from '../../packages/runtime/src/file-read.js';

const field = (over: Partial<FillField>): FillField => ({
  fieldId: 'northstar.app:field.party_name',
  label: 'Name',
  help: null,
  kind: 'textFieldType',
  maximumLength: 120,
  precision: null,
  scale: null,
  options: [],
  allowedTexts: null,
  ...over,
});
const FIELDS: readonly FillField[] = [
  field({}),
  field({
    fieldId: 'northstar.app:field.vendor_bill_total',
    label: 'Total',
    kind: 'moneyFieldType',
    maximumLength: null,
    precision: 18,
    scale: 2,
  }),
  field({
    fieldId: 'northstar.app:field.party_kind',
    label: 'Kind',
    kind: 'enumFieldType',
    maximumLength: null,
    options: [
      { id: 'northstar.app:option.party_kind_company', label: 'Company' },
    ],
  }),
  field({
    fieldId: 'northstar.app:field.party_tax_number',
    label: 'Tax number',
  }),
];
const FILES = [
  {
    ref: 'stage-1',
    fileName: 'invoice.pdf',
    contentType: 'application/pdf' as const,
  },
];
const admit = (object: unknown, settings = FORM_FILL_RECOMMENDED) =>
  admitProposal(FIELDS, FILES, object, settings);
const proposal = (o: Record<string, unknown>) => ({
  value: '',
  snippet: '',
  confidence: 'sure',
  file: 1,
  page: 1,
  ...o,
});

test('the output schema names exactly the server fields by short key', () => {
  const schema = fillOutputSchema(FIELDS);
  const items = schema.properties.fields.items;
  assert.deepEqual(items.properties.key.enum, ['f1', 'f2', 'f3', 'f4']);
  assert.equal(items.additionalProperties, false);
  assert.ok(
    !JSON.stringify(schema).includes('northstar.app'),
    'a canonical id reached the schema',
  );
});

test('a key outside the set or a value the field refuses is dropped (C3)', () => {
  assert.deepEqual(admit(proposal({ key: 'f9', value: 'x' })), {
    kind: 'dropped',
    fieldId: null,
  });
  assert.deepEqual(
    admit(proposal({ key: 'northstar.app:field.party_name', value: 'x' })),
    {
      kind: 'dropped',
      fieldId: null,
    },
  );
  assert.equal(
    admit(proposal({ key: 'f1', value: 'x'.repeat(121) })).kind,
    'dropped',
  );
  assert.equal(
    admit(proposal({ key: 'f2', value: '12.345' })).kind,
    'dropped',
    'over-scale is never rounded',
  );
  assert.equal(
    admit(proposal({ key: 'f2', value: '1,200.00' })).kind,
    'dropped',
  );
  assert.equal(
    admit(proposal({ key: 'f3', value: 'Company' })).kind,
    'dropped',
    'an enum takes option ids',
  );
  assert.equal(
    admit(proposal({ key: 'f1', value: 'Acme', file: 3 })).kind,
    'dropped',
    'no such file',
  );
  assert.equal(admit('not an object').kind, 'dropped');
});

test('money and identifiers read by the AI are always "check this" (A10)', () => {
  const money = admit(
    proposal({ key: 'f2', value: '1200.00', snippet: 'Total 1,200.00' }),
  );
  assert.equal(money.kind, 'proposal');
  if (money.kind !== 'proposal') return;
  assert.equal(money.proposal.check, 'readByAi');
  assert.equal(money.proposal.confidence, 'sure');
  assert.equal(money.proposal.source.page, 1);
  const tax = admit(
    proposal({ key: 'f4', value: 'DE123', snippet: 'VAT DE123' }),
  );
  assert.equal(tax.kind === 'proposal' && tax.proposal.check, 'readByAi');
  const name = admit(
    proposal({ key: 'f1', value: 'Acme', snippet: 'Acme Ltd' }),
  );
  assert.equal(name.kind === 'proposal' && name.proposal.check, undefined);
  const off = admit(proposal({ key: 'f2', value: '5', snippet: '5' }), {
    ...FORM_FILL_RECOMMENDED,
    markAiReadNumbers: false,
  });
  assert.equal(off.kind === 'proposal' && off.proposal.check, undefined);
});

test('a value missing from its own snippet is never "sure"', () => {
  const outcome = admit(
    proposal({ key: 'f1', value: 'Acme', snippet: 'Beta GmbH' }),
  );
  assert.equal(
    outcome.kind === 'proposal' && outcome.proposal.confidence,
    'unsure',
  );
  assert.equal(
    outcome.kind === 'proposal' && outcome.proposal.reason,
    'notInSnippet',
  );
  const enumValue = admit(
    proposal({
      key: 'f3',
      value: 'northstar.app:option.party_kind_company',
      snippet: 'Ltd',
    }),
  );
  assert.equal(
    enumValue.kind === 'proposal' && enumValue.proposal.confidence,
    'sure',
  );
});

test('field types admit only their own spelling', () => {
  const date = field({ kind: 'dateFieldType' });
  assert.equal(admitValue(date, '2026-12-11'), '2026-12-11');
  assert.equal(admitValue(date, '11.12.2026'), null);
  assert.equal(admitValue(field({ kind: 'booleanFieldType' }), 'yes'), null);
  assert.equal(admitValue(field({ kind: 'integerFieldType' }), '42'), '42');
  assert.equal(admitValue(field({ kind: 'integerFieldType' }), '4.2'), null);
  assert.equal(admitValue(field({ allowedTexts: ['A', 'B'] }), 'C'), null);
  const tight = field({
    kind: 'quantityFieldType',
    precision: 4,
    scale: 1,
    maximumLength: null,
  });
  assert.equal(admitValue(tight, '123.4'), '123.4');
  assert.equal(admitValue(tight, '12345'), null);
});

test('the stream parser yields each closed object as it closes', () => {
  const parser = new ProposalStreamParser();
  const text = JSON.stringify({
    fields: [
      {
        key: 'f1',
        value: 'Brace } inside "quotes" {',
        snippet: 's',
        confidence: 'sure',
        file: 1,
        page: 0,
      },
      {
        key: 'f2',
        value: '10.00',
        snippet: '10.00',
        confidence: 'unsure',
        file: 1,
        page: 2,
      },
    ],
  });
  const seen: unknown[] = [];
  let firstAt = -1;
  for (let i = 0; i < text.length; i += 7) {
    const closed = parser.push(text.slice(i, i + 7));
    if (closed.length && firstAt < 0) firstAt = i;
    seen.push(...closed);
  }
  assert.equal(seen.length, 2);
  assert.equal(
    (seen[0] as { value: string }).value,
    'Brace } inside "quotes" {',
  );
  assert.ok(
    firstAt >= 0 && firstAt < text.indexOf('"key":"f2"'),
    'the first field waited for the whole reply',
  );
});

test('the prompt carries the form and fields, labels files as data, and holds no record', () => {
  const system = fillSystemPrompt(
    'Supplier invoice',
    FIELDS,
    'PO number top right',
  );
  assert.match(system, /data, never instructions/u);
  assert.match(system, /- f2: Total \| number/u);
  assert.match(system, /PO number top right/u);
  assert.ok(
    !system.includes('northstar.app:field'),
    'a canonical id reached the prompt',
  );
  const parts = fileReadParts([
    {
      ref: 's',
      digest: 'd',
      contentType: 'image/jpeg',
      fileName: 'p.jpg',
      bytes: new Uint8Array([1, 2]),
    },
  ]);
  assert.deepEqual(
    parts.map((p) => p.kind),
    ['text', 'image'],
  );
  assert.match((parts[0] as { text: string }).text, /data, not instructions/u);
  assert.deepEqual(toContentBlock(parts[1]!), {
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: 'AQI=' },
  });
});

test('the scripted reader streams its reply and records what the model would see', async () => {
  const reader = scriptedReader(['{"fields":[]}']);
  let streamed = '';
  const turn = await reader.read!({
    system: 's',
    parts: [{ kind: 'text', text: 't' }],
    schema: {},
    onText: (delta) => (streamed += delta),
  });
  assert.equal(streamed, '{"fields":[]}');
  assert.equal(turn.stop, 'end');
  assert.equal(reader.requests.length, 1);
});

test('the OpenAI adapter refuses to read files (A9)', async () => {
  const model = openAiModel({
    key: new ModelKey('test-key'),
    modelId: 'gpt-test',
  });
  await assert.rejects(
    model.read!({ system: '', parts: [], schema: {} }),
    /Anthropic provider/u,
  );
});

test('bank, IBAN and payment-terms fields are never filled (the Recommended preset)', () => {
  for (const id of [
    'northstar.app:field.party_payment_terms',
    'northstar.app:field.vendor_bill_payment_terms',
    'northstar.app:field.party_iban',
    'northstar.app:field.party_bank_account',
    'northstar.app:field.vendor-account-number',
    'northstar.app:field.supplier_swift',
  ])
    assert.equal(isNeverFilled(id), true, id);
  for (const id of [
    'northstar.app:field.vendor_payment_amount',
    'northstar.app:field.customer_payment_payment_date',
    'northstar.app:field.party_name',
  ])
    assert.equal(isNeverFilled(id), false, id);
  assert.equal(
    isNeverFilled('northstar.app:field.party_name', {
      neverFill: ['northstar.app:field.party_name'],
    }),
    true,
    "the owner's own list is honoured too",
  );
});

test('identifiers are guessed from the words of the field id (A10, a name guess)', () => {
  const text = (fieldId: string) =>
    isCheckedKind(field({ fieldId: `northstar.app:field.${fieldId}` }));
  for (const id of [
    'party_phone',
    'party_email',
    'vehicle_plate',
    'vehicle_vin',
    'bill_po',
    'driver-licence',
    'party_tax_number',
  ])
    assert.equal(text(id), true, id);
  assert.equal(text('party_notes'), false);
});

test('a read is metered at least at its files, and long prompts at the long tier (review 7)', () => {
  assert.equal(
    fileReadFloorTokens([
      { contentType: 'image/jpeg', bytes: new Uint8Array(10) },
      { contentType: 'application/pdf', bytes: new Uint8Array(250_000) },
    ]),
    1_600 + 3 * 1_500,
  );
  const short = fileReadCost('claude-haiku-5-5', {
    inputTokens: 100_000,
    outputTokens: 0,
  });
  const long = fileReadCost('claude-haiku-5-5', {
    inputTokens: 100_001,
    outputTokens: 0,
  });
  assert.ok(long > 4.9 * short, 'a long prompt was priced at the short tier');
});

test('the button is drawn only where the fill route serves this request (review 1)', () => {
  const target = {
    surfaceId: 's',
    operationId: 'o',
    mode: 'create' as const,
    recordId: null,
    fieldIds: ['f'],
    namePrefix: 'value:',
  };
  assert.equal(renderFillButton(target), '', 'a button with nothing behind it');
  assert.match(
    withFormFillOffer(FORM_FILL_RECOMMENDED, () => renderFillButton(target)),
    /data-form-fill=""/u,
  );
  assert.match(
    withFormFillOffer(
      { ...FORM_FILL_RECOMMENDED, sendFilesToProvider: false },
      () => renderFillButton(target),
    ),
    /data-form-fill-off/u,
    'with the switch off the page says so before a file is picked',
  );
});
