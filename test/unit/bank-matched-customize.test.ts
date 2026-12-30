/**
 * BANK-MATCH-1 in Customize: "only when the bank showed its money", on types a company made: from
 * the form, from the assistant and as the approver reads it; what cannot be asked is refused in
 * words; and a workflow is offered the start on it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ownWorkForms,
  ownWorkSubmission,
} from '../../apps/web/src/customize-screen.js';
import {
  BANK_MATCHED_FACT,
  BANK_MATCHED_VALUES,
  bankedTypes,
  neverBooks,
} from '../../packages/canonical-model/src/bank-matched.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { engineFactDeclarations } from '../../packages/canonical-model/src/engine-facts.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  BANK_MATCHED_OPERATION_READER,
  MOVE_CONDITION_SENTENCES,
} from '../../packages/canonical-model/src/move-condition.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  parseCustomizationPatch,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import {
  TAKINGS,
  takingsRule,
  takingsType,
  TRIP_OF,
  TRIPS,
  waitsForTheBank,
} from '../helpers/bank-known-design.js';
import {
  booksAuthored,
  NS,
  type Json,
} from '../helpers/monthly-books-designs.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
  PAID,
} from '../helpers/write-off-designs.js';

const typed = booksAuthored([takingsType]) as Json;
const base = booksAuthored([takingsType, takingsRule(typed)]) as Json;
const member = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.ok(result.status === 'parsed', JSON.stringify(result));
  return result.patch;
};
const normalized = (design: unknown) =>
  normalizeApplicationPackage(structuredClone(design) as never);
const change = (patch: Json) =>
  applyCustomizationPatches(base as never, [member(patch)]);
const asked = change(waitsForTheBank);
assert.ok(asked.status === 'applied', JSON.stringify(asked));
const before = normalized(base);
const after = normalized(asked.authored);
const targets = customizationTargets(before as never) as CustomizationTargets;
const target = targets.guardMoves!.find(
  ({ entityId }) => entityId === `${NS}:entity.${TRIPS}`,
)!;

test('a type counts by what the design lets it book, and by nothing else', () => {
  const found = bankedTypes(before);
  assert.ok(found.has(`${NS}:entity.${TAKINGS}`));
  assert.ok(found.has(`${NS}:entity.bookkeeping_draft`));
  assert.ok(!found.has(`${NS}:entity.${TRIPS}`));
  assert.ok(
    !bankedTypes(normalized(typed)).has(`${NS}:entity.${TAKINGS}`),
    'a type without its rule books nothing',
  );
  // A payment is booked on such an account, the invoice it pays is not.
  const invoices = mooringInvoice();
  const paid = bankedTypes(
    normalized(booksAuthored([invoices, mooringPayment([invoices])])),
  );
  assert.ok(paid.has(`${NS}:entity.${PAID}`));
  assert.ok(!paid.has(`${NS}:entity.${MOORING}`));
  // Without the act of matching nothing is matched, so nothing waits for it.
  const without = structuredClone(before) as unknown as { operations: Json[] };
  without.operations = without.operations.filter(
    ({ operationId }) => !String(operationId).endsWith('_bank_match'),
  );
  assert.equal(bankedTypes(without).size, 0);
});

test('only a stage with no way back to the posting step never books', () => {
  const machine = (
    before as unknown as { stateMachines: Json[] }
  ).stateMachines.find(
    (one) => (one.entity as Json).targetId === `${NS}:entity.${TAKINGS}`,
  )!;
  const labels = (ids: readonly string[] | undefined) =>
    ids?.map(
      (id) =>
        (machine.states as Json[]).find((one) => one.stateId === id)!.label,
    );
  // Banked can be taken back and banked again; Lost leads nowhere.
  assert.deepEqual(
    labels(neverBooks(before, `${NS}:entity.${TAKINGS}`)?.stateIds),
    ['Lost'],
  );
  const invoices = mooringInvoice();
  assert.equal(
    neverBooks(
      normalized(booksAuthored([invoices, mooringPayment([invoices])])),
      `${NS}:entity.${PAID}`,
    ),
    null,
    'a payment is asked of the ledger alone',
  );
});

test('a workflow is offered that it happened, both ways, for each such type', () => {
  const mine = engineFactDeclarations(before).find(
    ({ factId, ownerTypeId }) =>
      factId === BANK_MATCHED_FACT && ownerTypeId === `${NS}:entity.${TAKINGS}`,
  );
  assert.deepEqual(
    mine?.moves.map(({ from, to, via }) => [from, to, via]),
    [
      [BANK_MATCHED_VALUES.not, BANK_MATCHED_VALUES.matched, 'command'],
      [BANK_MATCHED_VALUES.matched, BANK_MATCHED_VALUES.not, 'command'],
    ],
  );
});

test('the approver reads it, and an older runtime does not run it', () => {
  const floors = (design: unknown) =>
    postingOperationReaderFloors(design as never);
  assert.ok(floors(after).includes(BANK_MATCHED_OPERATION_READER));
  assert.ok(!floors(before).includes(BANK_MATCHED_OPERATION_READER));
  const [line] = moveConditionLines(before as never, after as never);
  assert.match(
    line!,
    /^Close on Tide trips is refused until the bank has shown the money of every Harbour takings that links to it: .* Without any Harbour takings it is refused too\./u,
  );
});

test('the form and the assistant draft the same rule', async () => {
  const html = ownWorkForms(target).find((one) =>
    one.includes('value="bankMatched"'),
  );
  assert.ok(html, 'no form offers it');
  assert.match(
    html,
    /waits until the bank shows the money of Harbour takings/u,
  );
  assert.deepEqual(
    ownWorkSubmission(target, {
      requires: 'bankMatched',
      banked: TRIP_OF,
    } as never),
    waitsForTheBank.requires,
  );
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'guardMove',
        entity: target.entityId,
        action: target.moves[0]!.operationId,
        bankMatched: TRIP_OF,
      },
    },
  ];
  const drafted = await draftPatchFromRequest(
    {
      modelId: 'bank-matched-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Close a trip only when its takings are matched with the bank',
    targets,
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 600),
  );
  assert.deepEqual(drafted.patch, member(waitsForTheBank));
});

test('what cannot be asked is refused in words, and nobody is told what they may not read', () => {
  const refused = change({
    ...waitsForTheBank,
    requires: { kind: 'bankMatched', link: `${NS}:relation.party_contact` },
  });
  assert.notEqual(refused.status, 'applied');
  assert.match(
    JSON.stringify(refused),
    /has no such link with a record type that books on an account with statements/u,
  );
  const says = (linked: number, open: number, may = true) =>
    MOVE_CONDITION_SENTENCES.notMatched('T-1', 'Takings', linked, open, may);
  assert.equal(
    says(0, 0),
    'T-1 is linked with no Takings yet, so no bank can show its money.',
  );
  assert.equal(
    says(1, 1),
    'T-1 waits for the bank: its Takings is not matched with the bank yet.',
  );
  assert.equal(
    says(3, 2),
    'T-1 waits for the bank: 2 of its 3 Takings records are not matched with the bank yet.',
  );
  assert.equal(says(3, 2, false), 'T-1 waits for something you cannot see.');
});
