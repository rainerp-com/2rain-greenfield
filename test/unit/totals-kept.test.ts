/**
 * TOTALS-KEPT-1: a total keeps working when a price rule, a booked unit's
 * stock move or a goods receipt is added to its record type, or to a type that
 * links to it. The design is the configured company of THREE-IN-ONE-1; the
 * figures themselves are proven by test/postgres/totals-kept.test.ts.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CAPABILITY_INSERTS,
  capabilityInserts,
  type CapabilityInsertRow,
} from '../../packages/canonical-model/src/capability-inserts.js';
import {
  aggregateStageField,
  directlyWrittenEntityIds,
} from '../../packages/canonical-model/src/filtered-aggregates.js';
import {
  bindLineTotals,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { billingBindingProblem } from '../../packages/compiler/src/billing.js';
import {
  applyCustomizationPatches,
  composeMoveApproval,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { composeThreeInOne, TYPES } from '../helpers/three-in-one-setup.js';
import {
  GROUP,
  HOST_STEPS,
  PURCHASE,
  RECEIPT,
  total,
  TOTALS,
} from '../helpers/totals-kept-steps.js';

type Authored = Record<string, unknown>;
type V6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Operation = V6['operations'][number];
const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;
const v6 = (authored: Authored) =>
  normalizeApplicationPackage(structuredClone(authored) as never) as V6;
const { authored } = composeThreeInOne(HOST_STEPS);
const apply = (patches: readonly unknown[], from: Authored = authored) => {
  const result = applyCustomizationPatches(
    from,
    patches.map((patch) => CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 900));
  return result.authored as Authored;
};
const answer = (design: Authored) => {
  const bound = bindLineTotals(v6(design));
  return bound.status === 'refused' ? bound.message : 'bound';
};
const revision = v6(authored);
const own = (ids: Iterable<string>) =>
  [...ids]
    .map((id) => id.split(':entity.')[1]!)
    .filter((id) => id.startsWith('custom_'))
    .sort();
const operation = (local: string) => {
  const found = revision.operations.find(
    (op) => op.operationId === `${NS}:operation.${local}`,
  );
  assert.ok(found, local);
  return found;
};
const GENERATE = operation(`${TYPES.rental}_billing_generate`);
const RECEIVE = operation(`${RECEIPT}_action_receive_stock`);
const MOVE = operation(`${TYPES.rental}_unit_move_stock`);
const TAKE = operation(`${TYPES.job}_lines_stock_slip_take`);
const PUT_BACK = operation(`${TYPES.job}_lines_stock_return_put_back`);
const inserted = (op: Operation) => {
  const inserts = capabilityInserts(op, revision);
  assert.equal(inserts.kind, 'entities', `${op.operationId} is not narrowed`);
  return inserts.kind === 'entities' ? inserts.ids : [];
};

test('TOTALS-KEPT-1: each total binds beside the price rule, the unit’s stock move and the goods receipt', () => {
  for (const [name, patch] of Object.entries(TOTALS))
    assert.equal(answer(apply([patch])), 'bound', `${name} is refused`);
  assert.equal(answer(apply(Object.values(TOTALS))), 'bound');
});

test('TOTALS-KEPT-1: the types an engine makes stay refused, and only those', () => {
  assert.deepEqual(
    own(directlyWrittenEntityIds(revision)),
    [
      // Amounts owed, their lines and what settles them.
      'custom_customer_invoices',
      'custom_customer_invoices_lines',
      'custom_customer_payment_uses',
      'custom_customer_payments',
      'custom_customer_refunds',
      'custom_deposit_uses',
      'custom_deposits_held',
      'custom_refund_uses',
      'custom_supplier_bills',
      'custom_supplier_bills_lines',
      'custom_supplier_payment_uses',
      'custom_supplier_payments',
      // Slips and returns the stock buttons draft.
      'custom_jobs_lines_stock_return',
      'custom_jobs_lines_stock_slip',
      'custom_jobs_lines_stock_slip_lines',
      'custom_sales_orders_lines_stock_return',
      'custom_sales_orders_lines_stock_slip',
      'custom_sales_orders_lines_stock_slip_lines',
    ].sort(),
    'the record types a server writer makes changed',
  );
});

test('TOTALS-KEPT-1: a price rule makes its invoice and the invoice lines, and nothing else', () => {
  assert.deepEqual(
    own(inserted(GENERATE)),
    [TYPES.invoice, `${TYPES.invoice}_lines`],
    'Generate charges does not make exactly its invoice and the invoice lines',
  );
  // A Generate no plan names is not known to make one thing.
  assert.deepEqual(
    capabilityInserts(GENERATE, { ...revision, billingPlans: [] } as V6),
    { kind: 'unknown' },
    'a Generate without a plan was narrowed',
  );
});

test('TOTALS-KEPT-1: a stock document makes the engine’s own books, never the document it posts', () => {
  for (const op of [RECEIVE, MOVE, TAKE]) {
    const ids = inserted(op);
    for (const local of [
      'inventory_movement',
      'inventory_transaction',
      'inventory_transaction_line',
      'posted_stock_balance',
      'reservation',
    ])
      assert.ok(
        ids.includes(entity(local)),
        `${op.operationId} does not state that it makes ${local}`,
      );
    assert.deepEqual(own(ids), [], `${op.operationId} makes an owner's type`);
  }
  // A return also stores on its own lines what is no longer owed.
  assert.ok(
    inserted(PUT_BACK).includes(entity(`${TYPES.job}_lines_stock_return`)),
    'a return does not state that it writes its own lines',
  );
  // The supplied stock commands share the capability and stay module-wide.
  assert.deepEqual(
    capabilityInserts(operation('inventory_transaction_post'), revision),
    { kind: 'unknown' },
    'a supplied stock command was narrowed',
  );
  const effectless = structuredClone(RECEIVE) as unknown as {
    documentPosting: { effect?: string };
  };
  delete effectless.documentPosting.effect;
  assert.deepEqual(
    capabilityInserts(effectless as never, revision),
    { kind: 'unknown' },
    'a stock document without an effect was narrowed',
  );
});

test('TOTALS-KEPT-1: a row put back to unknown, or without its moves, refuses the total again; so does a writer of the type', () => {
  const rows: readonly [Operation, keyof typeof TOTALS, string][] = [
    [GENERATE, 'extras', `${TYPES.rental}_lines`],
    [MOVE, 'units', TYPES.unit],
    [RECEIVE, 'received', `${RECEIPT}_lines`],
  ];
  for (const [op, name, counted] of rows) {
    assert.ok(op.effect.kind === 'registeredCapabilityEffect');
    const id = op.effect.capability.targetId;
    const { moves: _moves, ...silent } = CAPABILITY_INSERTS[id]!;
    void _moves;
    assert.deepEqual(
      capabilityInserts(op, revision, {
        ...CAPABILITY_INSERTS,
        [id]: silent as CapabilityInsertRow,
      }),
      { kind: 'unknown' },
      `${id} was narrowed without stating its moves`,
    );
    // An engine nobody classified, working on the same record type.
    const design = apply([TOTALS[name]]);
    const operations = design.operations as Authored[];
    const twin = structuredClone(
      operations.find((o) => o.operationId === op.operationId)!,
    );
    const { lifecycle: _l, documentPosting: _p, ...plain } = twin;
    void _l;
    void _p;
    operations.push({
      ...plain,
      label: 'Stamp',
      operationId: `${op.operationId}_stamp`,
      effect: {
        ...(twin.effect as object),
        capability: {
          ...(twin.effect as { capability: object }).capability,
          targetId: 'northstar.settlement:capability.stated_total',
        },
      },
    });
    const refused = answer(design);
    assert.match(refused, /server writes itself/u, `${counted} was admitted`);
    assert.match(refused, /“Stamp” does not say which records it makes/u);
  }
});

test('TOTALS-KEPT-1: a receipt’s stage is moved by its posting, so a total by stage is refused in words', () => {
  const stage = aggregateStageField(revision, entity(RECEIPT), 'Arrivals')!;
  assert.equal(
    stage.postedBy,
    'Receive stock',
    'the move a posting declares is not seen, so a stage total would be admitted without the parent lock',
  );
  assert.equal(
    answer(
      apply([
        total(PURCHASE, {
          ...TOTALS.arrivals.value,
          stages: ['Received'],
        }),
      ]),
    ),
    "A total cannot count Goods receipts by stage: “Receive stock” moves its stage when it posts, outside the record's own actions. Count Goods receipts without a stage, or by a field that people fill in.",
  );
  // A unit's own stage is moved by people only; its posting declares no move.
  assert.equal(
    aggregateStageField(revision, entity(TYPES.unit), 'Units')?.movedBy,
    undefined,
  );
  assert.equal(
    aggregateStageField(revision, entity(GROUP), 'Groups'),
    undefined,
  );
});

test('TOTALS-KEPT-1: the refusal that remains names what stands in the way and what to do', () => {
  const base =
    'A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum. ';
  const count = (local: string, relationId: string) =>
    answer(
      apply([
        total(local, {
          label: 'How many',
          relationId: `${NS}:relation.${relationId}`,
          operator: 'count',
        }),
      ]),
    );
  assert.equal(
    count(TYPES.job, `${TYPES.job}_lines_stock_slip_jobs`),
    `${base}“Take work lines from stock” makes Jobs work lines slip itself. Total records that people add themselves, or take that action off first.`,
  );
  assert.match(
    count(TYPES.rental, `${TYPES.deposit}_held_for`),
    /“Issue” does not say which records it makes, so Deposits held counts as made by it|Deposits held keeps what is owed or paid/u,
  );
});

test('TOTALS-KEPT-1: an approval on a record that takes stock is refused in words on the form', () => {
  const choice = {
    entity: entity(TYPES.job),
    action: 'Open',
    required: true,
    requesterMayDecide: true,
  };
  const refused = composeMoveApproval(revision, authored, choice);
  assert.deepEqual(refused, {
    status: 'refused',
    field: 'move',
    message:
      'Jobs takes stock on its lines, and Take works at every step, so stock could leave before anyone approves. First choose the steps where Take works, under “How Jobs holds stock”; then this action can need an approval.',
  });
  // A record that takes no stock is offered it as before.
  assert.equal(
    composeMoveApproval(revision, authored, {
      ...choice,
      entity: entity(TYPES.rental),
      action: 'Agree',
    }).status,
    'proposed',
  );
});

test('TOTALS-KEPT-1: with a price rule in the design, a refusal about counting blames counting', () => {
  const broken = structuredClone(revision) as unknown as {
    progressLinks: { quantityField: string }[];
  };
  broken.progressLinks[0]!.quantityField = `${NS}:field.nothing`;
  const problem = billingBindingProblem(broken as never);
  assert.match(
    String(problem),
    /^BILLING_DRAFT_TARGET_INVALID: How lines are counted stands in the way, not the price rule\. \S/u,
    'a refusal about counting reads as one about the price rule',
  );
  assert.equal(billingBindingProblem(revision), undefined);
});

test('TOTALS-KEPT-1: a ledger post makes no record, and the stage it moves is the one its posting declares', () => {
  const post = operation('bookkeeping_draft_post');
  assert.deepEqual(
    capabilityInserts(post, revision),
    { kind: 'none' },
    'a ledger post is not narrowed',
  );
  assert.equal(
    aggregateStageField(revision, entity('bookkeeping_draft'), 'Drafts')
      ?.postedBy,
    'Post',
  );
  const { documentPosting: _posting, ...undeclared } = post;
  void _posting;
  assert.deepEqual(
    capabilityInserts(undeclared as Operation, revision),
    { kind: 'unknown' },
    'a ledger post that declares no stage move was narrowed',
  );
});
