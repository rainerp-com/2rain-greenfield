/**
 * HOLD-WRITERS-1 (review H1 of batch 246, owner ruling 1): a customer's
 * Accept or Decline on a link is written by its own door (migration 0127),
 * which holds no stock, checks no waiting slip and runs no calculation. So a
 * move that a "Lines take stock" binding names, or a move of a record type
 * with a calculation reading its step, is never offered on the link form,
 * is refused when the link is drafted, and refuses the whole package at
 * compile, also when the hold or calculation arrives after the link.
 * A repair order is a test case only (rule 17).
 *
 * Controls (test/evidence/HOLD-WRITERS-1.expected-red.json):
 * hold-writers-decide-stock-compile, hold-writers-decide-calculation-compile.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CUSTOMER_DECISION_CALCULATION_REFUSAL,
  CUSTOMER_DECISION_STOCK_REFUSAL,
  customerDecisionStaffOnly,
} from '../../packages/canonical-model/src/line-stock.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compileDocuments,
  customerDecisionRefusal,
} from '../../packages/compiler/src/documents.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import {
  draftMoveKinds,
  moveKindTargets,
} from '../../packages/customization/src/move-kind.js';
import { lineStockHoldMoveFeedsLines } from '../../packages/postgres-provider/src/line-stock-guard.js';
import { refusalForMoveCode } from '../../packages/postgres-provider/src/linked-step-runner.js';
import {
  NS,
  applyChain,
  ent,
  fld,
  hostChange,
  lineStockMember,
  op,
  rel,
  type Authored,
} from '../helpers/line-stock-fixture.js';

const ENTITY = ent('repair_order');
const RECIPIENT = `${NS}:relation.custom_repair_order_approver`;
const REVISION = `${NS}:revision.custom_repair_order_1`;
const move = (local: string) => op(`repair_order_action_${local}`);
const PLACE = move('parts_used');
const CANCEL = move('cancel');
const hold = {
  hold: {
    on: [PLACE],
    releaseOn: [move('cancel'), move('invoice'), move('reopen')],
  },
};

function applied(chain: readonly unknown[], from?: Authored): Authored {
  const result = applyChain(chain, from);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return (result as { authored: Authored }).authored;
}

/** A repair order with a recipient and a publication a link can share. */
const shareable = () =>
  applied([
    hostChange(),
    {
      kind: 'addLink',
      entity: ENTITY,
      target: `${NS}:entity.party`,
      recipientScope: 'tenantShared',
      label: 'Approver',
      required: false,
    },
    {
      kind: 'addDocumentTemplateRevision',
      schemaVersion: 'northstar.document-template-revision/v1',
      templateId: `${NS}:template.custom_repair_order`,
      revisionId: REVISION,
      previousRevisionId: null,
      entityId: ENTITY,
      label: 'Repair order for decision',
      documentKind: 'workOrder',
      headerQueryId: `${NS}:query.custom_repair_order_get`,
      identityFieldId: `${NS}:field.custom_repair_order_name`,
      currencyFieldId: null,
      format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
      },
      layout: [{ kind: 'heading', text: 'Repair order' }],
      pageNumbers: true,
    },
  ]);

/** The patch the link form drafts, from the offers before any hold. */
const decide = (approve: string, decline: string) =>
  draftCustomerLink(
    customizationTargets(
      normalizeApplicationPackage(shareable()) as unknown as Parameters<
        typeof customizationTargets
      >[0],
    ).customerLinkTargets ?? [],
    {
      kind: 'declareCustomerLink',
      label: 'Repair order decision',
      revisionId: REVISION,
      contactRelationId: RECIPIENT,
      maximumLifetimeHours: 8,
      approveOperationId: approve,
      declineOperationId: decline,
    },
  );

type Admitted = Parameters<typeof customerDecisionRefusal>[0];
const normalized = (authored: Authored) =>
  normalizeApplicationPackage(authored) as unknown as Admitted;

test('the link form does not offer a move the hold names, and still offers the others', () => {
  const offered = (authored: Authored) =>
    customizationTargets(
      normalizeApplicationPackage(authored) as unknown as Parameters<
        typeof customizationTargets
      >[0],
    )
      .customerLinkTargets?.find((t) => t.revisionId === REVISION)
      ?.moves?.map((m) => m.operationId)
      .sort();
  const before = offered(shareable());
  assert.ok(before?.includes(PLACE) && before.includes(CANCEL));
  const after = offered(
    applied([lineStockMember({ noun: 'parts' }, hold)], shareable()),
  );
  assert.deepEqual(after, [move('done')]);
});

test('drafting a decision on a move that holds or releases stock is refused in plain words', () => {
  const holding = applied(
    [lineStockMember({ noun: 'parts' }, hold)],
    shareable(),
  );
  const result = applyChain([decide(PLACE, CANCEL)], holding);
  assert.equal(result.status, 'refused');
  assert.equal(
    (result as { message?: string }).message,
    CUSTOMER_DECISION_STOCK_REFUSAL,
  );
});

test('a hold declared after the link refuses the package at compile, and the link alone compiles', () => {
  const linked = applied([decide(PLACE, CANCEL)], shareable());
  assert.equal(
    customerDecisionRefusal(normalized(linked), ENTITY, [PLACE, CANCEL]),
    null,
  );
  const compiledBefore = compileDocuments(normalizeApplicationPackage(linked));
  assert.ok(
    compiledBefore && 'payload' in compiledBefore,
    JSON.stringify(compiledBefore),
  );
  // Review (lower): saving the hold after the link is refused when it is
  // saved, in the same words; a package carrying both (put together by hand
  // here, as a release from elsewhere could) is still refused whole.
  const late = applyChain([lineStockMember({ noun: 'parts' }, hold)], linked);
  assert.equal(late.status, 'refused');
  assert.equal(
    (late as { message?: string }).message,
    `Repair order decision lets a customer make one of these moves. ${CUSTOMER_DECISION_STOCK_REFUSAL} Choose other moves, or change that link first.`,
  );
  const holding = {
    ...applied([lineStockMember({ noun: 'parts' }, hold)], shareable()),
    customerLinks: linked.customerLinks,
  } as Authored;
  assert.equal(
    customerDecisionRefusal(normalized(holding), ENTITY, [PLACE, CANCEL]),
    CUSTOMER_DECISION_STOCK_REFUSAL,
  );
  // Either move alone is enough: the release move as the decline.
  assert.equal(
    customerDecisionStaffOnly(normalized(holding), ENTITY, CANCEL),
    'stock',
  );
  const compiled = compileDocuments(normalizeApplicationPackage(holding));
  assert.equal(
    (compiled as { message?: string } | null)?.message,
    CUSTOMER_DECISION_STOCK_REFUSAL,
  );
});

test('review B1: a decline before the take steps is still offered and compiles; a decision out of a take step is refused', () => {
  // Take works at "Parts used" only, with no hold: Cancel (Open to
  // Cancelled) ends outside the take steps but starts before them, where no
  // slip can wait; Done leaves the take step.
  const takeIn = {
    take: {
      when: 'button',
      inStates: [`${NS}:state.custom_repair_order_parts_used`],
    },
  };
  const taking = applied(
    [lineStockMember({ noun: 'parts' }, takeIn)],
    shareable(),
  );
  const offered = customizationTargets(
    normalizeApplicationPackage(taking) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  )
    .customerLinkTargets?.find((t) => t.revisionId === REVISION)
    ?.moves?.map((m) => m.operationId);
  assert.ok(offered?.includes(CANCEL), JSON.stringify(offered));
  assert.ok(
    !offered?.includes(move('done')),
    `a customer decision could move the record out of a take step: ${JSON.stringify(offered)}`,
  );
  assert.equal(
    customerDecisionStaffOnly(normalized(taking), ENTITY, CANCEL),
    null,
  );
  assert.equal(
    customerDecisionStaffOnly(normalized(taking), ENTITY, move('done')),
    'stock',
    'a customer decision could move the record out of a take step',
  );
  const linked = applied([decide(PLACE, CANCEL)], taking);
  assert.equal(
    customerDecisionRefusal(normalized(linked), ENTITY, [PLACE, CANCEL]),
    null,
  );
  const compiled = compileDocuments(normalizeApplicationPackage(linked));
  assert.ok(compiled && 'payload' in compiled, JSON.stringify(compiled));
});

test("a calculation that reads the record's step refuses the decision; one that does not leaves it", () => {
  const linked = normalized(applied([decide(PLACE, CANCEL)], shareable()));
  const machine = (
    linked.stateMachines as unknown as {
      entity: { targetId: string };
      stateField: { fieldId: string };
    }[]
  ).find((m) => m.entity.targetId === ENTITY)!;
  const withUse = (fieldId: string) =>
    ({
      ...linked,
      logicBlocks: [
        {
          uses: [
            {
              entityId: ENTITY,
              inputs: [{ port: 'step', fieldId }],
              sets: [],
              guards: [],
            },
          ],
        },
      ],
    }) as unknown as Admitted;
  assert.equal(
    customerDecisionRefusal(withUse(machine.stateField.fieldId), ENTITY, [
      PLACE,
      CANCEL,
    ]),
    CUSTOMER_DECISION_CALCULATION_REFUSAL,
  );
  assert.equal(
    customerDecisionRefusal(
      withUse(`${NS}:field.custom_repair_order_name`),
      ENTITY,
      [PLACE, CANCEL],
    ),
    null,
  );
  // The authored package (no derived field stored) reads the same.
  const authored = {
    ...shareable(),
    logicBlocks: [
      {
        uses: [
          {
            entityId: ENTITY,
            inputs: [{ port: 'step', fieldId: machine.stateField.fieldId }],
          },
        ],
      },
    ],
  };
  assert.equal(
    customerDecisionStaffOnly(authored, ENTITY, move('done')),
    'calculation',
  );
});

test('review L1: a linked hold move refused for stock is the step’s rule, with its sentence', () => {
  assert.equal(refusalForMoveCode('LINE_STOCK_HOLD_REFUSED'), 'rule');
  assert.equal(refusalForMoveCode('LINE_STOCK_SLIP_WAITING'), 'rule');
});

test('review B2: a hold move that sets a value a chain of line values feeds into the held quantity is seen', () => {
  const holding = applied([
    hostChange(),
    lineStockMember({ noun: 'parts' }, hold),
  ]);
  const UNITS = fld('repair_order_units');
  const FACTOR = fld('repair_order_lines_factor');
  const QTY = fld('repair_order_lines_qty');
  const lineEdit = (derivedFields: unknown[]) =>
    Object.freeze({
      operations: [
        ...(holding.operations as unknown[]),
        {
          lifecycle: 'active',
          effect: {
            kind: 'updateRecordEffect',
            entity: { targetId: ent('repair_order_lines') },
          },
          inputContract: { derivedFields },
        },
      ],
    });
  const factor = {
    fieldId: FACTOR,
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: fld('repair_order_lines_price') },
      right: {
        kind: 'path',
        relationIds: [rel('repair_order_lines_parent')],
        fieldId: UNITS,
      },
    },
  };
  const write = { operationId: PLACE, entityId: ENTITY };
  // Qty = Factor; Factor = Price x the order's Units.
  const chained = lineEdit([
    factor,
    { fieldId: QTY, expression: { kind: 'field', fieldId: FACTOR } },
  ]);
  assert.equal(
    lineStockHoldMoveFeedsLines(
      chained,
      write,
      { [UNITS]: '3' },
      { [UNITS]: '0' },
    ),
    true,
    'the hold move held the chained lines before their quantities',
  );
  // The same Units again is no change; another move is not a hold move.
  assert.equal(
    lineStockHoldMoveFeedsLines(
      chained,
      write,
      { [UNITS]: '3.00' },
      { [UNITS]: '3' },
    ),
    false,
  );
  assert.equal(
    lineStockHoldMoveFeedsLines(
      chained,
      { operationId: move('done'), entityId: ENTITY },
      { [UNITS]: '3' },
      { [UNITS]: '0' },
    ),
    false,
  );
  // A chain that does not reach the held quantity holds as before.
  assert.equal(
    lineStockHoldMoveFeedsLines(
      lineEdit([
        factor,
        {
          fieldId: fld('repair_order_lines_note'),
          expression: { kind: 'field', fieldId: FACTOR },
        },
      ]),
      write,
      { [UNITS]: '3' },
      { [UNITS]: '0' },
    ),
    false,
  );
});

test('BATCH-247: marking a move a decide link names as cancelling is refused with the stock sentence while a hold would release on it', () => {
  // The hold names neither linked move until Decline is marked: a cancelling
  // move always joins the hold's release moves. Declined has a way back, so
  // the hold does not have to name Decline before that.
  const link = decide(PLACE, CANCEL) as { purpose: object };
  const linked = applied(
    [
      {
        ...link,
        purpose: { ...link.purpose, declineOperationId: move('decline') },
      },
    ],
    applied(
      [
        lineStockMember(
          { noun: 'parts' },
          {
            hold: {
              on: [move('done')],
              releaseOn: [move('cancel'), move('invoice'), move('reopen')],
            },
          },
        ),
      ],
      applied(
        [
          {
            kind: 'extendLifecycle',
            entity: ENTITY,
            states: [{ label: 'Declined' }],
            transitions: [
              { label: 'Decline', from: 'Open', to: 'Declined' },
              { label: 'Revisit', from: 'Declined', to: 'Open' },
            ],
          },
        ],
        shareable(),
      ),
    ),
  );
  const target = moveKindTargets(linked).find((t) => t.entity === ENTITY)!;
  assert.equal(
    target.moves.find((m) => m.label === 'Decline')!.blocked,
    CUSTOMER_DECISION_STOCK_REFUSAL,
    'the form let a move a customer decides cancel a record that holds stock',
  );
  assert.throws(() => draftMoveKinds([target], ENTITY, ['Decline']), {
    message: CUSTOMER_DECISION_STOCK_REFUSAL,
  });
  const result = applyChain(
    [
      {
        kind: 'extendLifecycle',
        entity: ENTITY,
        states: [],
        transitions: [],
        meanings: [{ action: 'Decline', cancels: true }],
      },
    ],
    linked,
  );
  assert.equal(result.status, 'refused');
  assert.equal(
    (result as { message?: string }).message,
    CUSTOMER_DECISION_STOCK_REFUSAL,
  );
  // A move no link names may still be marked.
  assert.equal(
    target.moves.find((m) => m.label === 'Invoice')!.blocked,
    undefined,
  );
});
