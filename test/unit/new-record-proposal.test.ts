/**
 * AI-NEW-RECORD-1: what the signed-in Builder's assistant may propose for "New
 * record with lines": only links the author may read, only choices the form
 * accepts, and never through the drafter that saves. Scripted models only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  draftLinkedDocument,
  draftPatchFromRequest,
  proposeLinkedDocument,
  type DraftingModel,
  type LinkedDocumentChoice,
} from '../../packages/customization/src/index.js';
import {
  asSelection,
  selectionModel,
  type TypedDocument,
} from '../helpers/new-record-proposal.js';

type Row = Record<string, unknown>;
type Turn = Parameters<DraftingModel['next']>[0];
const ns = 'northstar.app:';
const authored = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const definition = normalizeApplicationPackage(authored) as unknown as Row;
const PARTY = { target: ns + 'entity.party', label: 'Customer' };
const ITEM = { target: ns + 'entity.item', label: 'Product' };
const LOCATION = { target: ns + 'entity.location', label: 'Location' };
const typed = (
  document: Partial<LinkedDocumentChoice> = {},
): TypedDocument => ({
  label: 'Jobs',
  fieldType: 'exactDecimal',
  document: {
    linesLabel: 'Work lines',
    valueLabel: 'Quantity',
    ...document,
  },
});
const propose = async (
  answers: readonly unknown[],
  readable = [PARTY, ITEM],
) => {
  const turns: Turn[] = [];
  const answer = await proposeLinkedDocument(
    selectionModel(answers, turns),
    'Track jobs for customers',
    { definition, parent: LOCATION, readable },
  );
  return { answer, turns };
};

test('a link the author may not read is neither shown to the model nor accepted from it', async () => {
  const unreadable = asSelection(typed({ headerReference: PARTY }));
  const { answer, turns } = await propose([unreadable], [ITEM]);
  assert.equal(
    answer.status,
    'invalid',
    'a link the author may not read was proposed',
  );
  assert.equal(turns.length, 3, 'one answer and at most two repairs');
  // The model was told neither its ID nor that it exists.
  const told = JSON.stringify([turns[0]!.system, turns[0]!.tools]);
  assert.ok(told.includes(ITEM.target));
  assert.ok(!told.includes(PARTY.target));
  // A repaired answer that keeps to the list is proposed.
  const repaired = await propose(
    [unreadable, asSelection(typed({ reference: ITEM }))],
    [ITEM],
  );
  assert.equal(repaired.answer.status, 'proposed');
  assert.equal(repaired.turns.length, 2);
  // With nothing readable, neither link is offered at all.
  const none = await propose([asSelection(typed())], []);
  assert.equal(none.answer.status, 'proposed');
  assert.doesNotMatch(
    JSON.stringify(none.turns[0]!.tools[0]!.inputSchema),
    /headerReference|"reference"/u,
  );
});

test('every stock and unit choice of the form is proposed as typed', async () => {
  for (const [fieldType, document] of [
    ['number', { reference: ITEM, stock: true }],
    ['number', { reference: ITEM, stock: 'withCost' }],
    [
      'exactDecimal',
      { reference: ITEM, stock: 'withCost', enteredUnits: true },
    ],
    ['date', {}],
    ['yesNo', { columns: [{ label: 'Code', format: 'code' }] }],
    ['text', { columns: [{ label: 'Rate', format: 'exactDecimal' }] }],
  ] as const) {
    const choice = {
      ...typed(document as Partial<LinkedDocumentChoice>),
      fieldType,
    };
    const { answer } = await propose([asSelection(choice)]);
    assert.deepEqual(answer, { status: 'proposed', ...choice });
    assert.ok(
      draftLinkedDocument(
        authored,
        LOCATION.target,
        choice.label,
        fieldType,
        choice.document,
      ),
    );
  }
  // An unticked box is the same as one that is not named.
  const { answer } = await propose([
    { ...asSelection(typed()), timeEntries: false, columns: [] },
  ]);
  assert.deepEqual(answer, { status: 'proposed', ...typed() });
});

test('choices the form refuses go back to the model, never to the person', async () => {
  const refused = async (over: Row) =>
    (await propose([{ ...asSelection(typed()), ...over }])).answer.status;
  // No item to take, no approval without an Open record, no invoice without
  // a customer, a field name already in use, an unknown key.
  assert.equal(await refused({ stock: 'take' }), 'invalid');
  assert.equal(await refused({ openApproval: true }), 'invalid');
  assert.equal(
    await refused({
      invoice: { label: 'Bill', amountLabel: 'Charge', prefix: 'B' },
    }),
    'invalid',
  );
  assert.equal(await refused({ valueLabel: 'Description' }), 'invalid');
  assert.equal(await refused({ entity: 'x' }), 'invalid');
});

test('the drafter that saves never offers or accepts the new record selection', async () => {
  const turns: Turn[] = [];
  const kinds = selectionModel([asSelection(typed())], turns);
  const result = await draftPatchFromRequest(
    {
      modelId: 'planted',
      next: (turn) =>
        turn.tools[0]!.name === CHOOSE_CUSTOMIZATION_KINDS_TOOL
          ? Promise.resolve({
              text: '',
              toolCalls: [
                {
                  id: 'k',
                  name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                  input: { kinds: ['addRecordType'] },
                },
              ],
            })
          : kinds.next(turn),
    },
    'Track jobs for customers',
    {
      ...customizationTargets(
        definition as unknown as Parameters<typeof customizationTargets>[0],
      ),
      // A list the caller planted is not trusted.
      linkedDocuments: { parent: LOCATION, links: [PARTY, ITEM] },
    },
    { definition },
  );
  assert.equal(result.status, 'invalid');
  assert.doesNotMatch(
    JSON.stringify([turns[0]!.system, turns[0]!.tools]),
    /linkedDocument/u,
  );
});
