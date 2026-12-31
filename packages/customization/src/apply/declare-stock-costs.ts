import {
  STOCK_COST_BINDING_VERSION,
  STOCK_COST_CAPABILITIES,
  STOCK_COST_ACTS,
  comparedBillTypes,
  stockCostBillTypes,
  type StockCostAct,
} from '../../../canonical-model/src/stock-cost.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { recordComposition } from './editor.js';
import { applyRefusedGoods } from './refused-goods.js';
import {
  type Json,
  type Outcome,
  RECORD_ACTION_DISPLAY_LIMIT,
  isTenantId,
  list,
  localOf,
  nextOrder,
  refusal,
} from './shared.js';

/**
 * FREIGHT-COST-1: costs a supplier bill charged (freight, duty) can become
 * part of what received goods cost. The member names the bill's record type;
 * every ID is derived from it. It writes, for each of the two acts, a
 * permission given by name only, a person-confirmed ledger operation on the
 * bill and its Task on the bill's page. Nothing changes for a bill until a
 * person who holds the permission presses it.
 */
export const STOCK_COSTS_SENTENCES = {
  notOffered:
    'Adding costs to stock needs a supplier bill you built that posts to an expense account.',
  declared: '{Type} already adds its costs to stock.',
  notCompared:
    'A bill at another price can follow the goods only on a supplier bill whose lines are compared with what arrived. {Type} is not one.',
  priceDeclared: 'A {Type} at another price already follows the goods.',
  taken: '{Type} already has a member this change did not create ({id}).',
  oneOfTwo:
    'Refused goods are said on an arrival, and another price on a bill: choose one of the two.',
  pageFull:
    'The {Type} page already shows {count} actions; adding costs to stock needs 2 more.',
} as const;

const TASKS: Readonly<
  Record<
    StockCostAct,
    {
      readonly label: string;
      readonly description: string;
      readonly inputs: readonly (readonly [
        argument: string,
        label: string,
        required: boolean,
      ])[];
    }
  >
> = {
  add: {
    label: 'Add cost to stock',
    description:
      'Spreads a cost this bill charged, such as freight or duty, over received goods. What is still in stock goes up in value; the part of goods already gone goes to cost of sales. The review shows every cent before you confirm.',
    inputs: [
      ['charge', 'Charge on this bill', false],
      ['amount', 'Amount to add (for example 12.50)', true],
      ['receipts', 'Received goods it belongs to', true],
      ['split', 'Spread it', true],
      [
        'typed',
        'Only when you type the amounts: one for each ticked line, in the order listed, separated by semicolons',
        false,
      ],
      ['digest', 'Review code (leave empty; the review fills it)', false],
    ],
  },
  undo: {
    label: 'Undo cost added to stock',
    description:
      'Takes one added cost out of stock and cost of sales again, exactly as it went in. Not possible after stock of those items left with a part of the cost.',
    inputs: [
      ['addition', 'Added cost', true],
      ['digest', 'Review code (leave empty; the review fills it)', false],
    ],
  },
};

export function stockCostsIds(entityId: string, act: StockCostAct) {
  const ns = entityId.split(':')[0]!;
  const own = localOf(entityId);
  const at = (kind: string, suffix = '') =>
    `${ns}:${kind}.${own}_stock_cost_${act}${suffix}`;
  return {
    operationId: at('operation'),
    permissionId: at('permission'),
    taskId: at('action'),
    stepId: at('step'),
    input: (argument: string) => at('input', '_' + argument),
  };
}

const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
const target = (value: unknown) =>
  typeof value === 'object' && value !== null
    ? (value as Json).targetId
    : undefined;
const active = (row: Json) => row.lifecycle !== 'retired';

export function hasStockCosts(authored: Readonly<Json>, entityId: string) {
  return list(authored, 'operations').some(
    (op) =>
      active(op) && (op.stockCost as Json | undefined)?.entityId === entityId,
  );
}

/** The active Add operation of a bill type. */
const addOf = (authored: Readonly<Json>, entityId: string) =>
  list(authored, 'operations').find((op) => {
    const binding = op.stockCost as Json | undefined;
    return (
      active(op) && binding?.act === 'add' && binding.entityId === entityId
    );
  });
/** BILL-PRICE-1: whether another price of this bill already follows the goods. */
export const hasBillPriceChoice = (
  authored: Readonly<Json>,
  entityId: string,
) =>
  (addOf(authored, entityId)?.stockCost as Json | undefined)?.billPrice !==
  undefined;

/** The supplier bills an owner built that post to an expense account. */
export function stockCostsHosts(authored: Readonly<Json>) {
  const bills = stockCostBillTypes(authored);
  return list(authored, 'entities').filter(
    (entity) =>
      active(entity) &&
      isTenantId(String(entity.entityId)) &&
      bills.includes(String(entity.entityId)),
  );
}

export function applyStockCosts(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareStockCosts' }>,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_STOCK_COSTS_INVALID', sentence);
  if (patch.refused)
    return patch.billPrice
      ? fail(STOCK_COSTS_SENTENCES.oneOfTwo)
      : applyRefusedGoods(authored, patch.entity);
  const entity = stockCostsHosts(authored).find(
    (candidate) => candidate.entityId === patch.entity,
  );
  const ns = patch.entity.split(':')[0]!;
  const own = localOf(patch.entity);
  const permissions = list(authored, 'permissions');
  const operations = list(authored, 'operations');
  const update = permissions.find(
    (p) =>
      p.permissionId === `${ns}:permission.${own}_update` &&
      active(p) &&
      target(p.resource) === patch.entity,
  );
  const readBack = `${ns}:query.${own}_get`;
  const page = list(authored, 'surfaces').find(
    (s) =>
      s.surfaceId === `${ns}:surface.${own}_detail` &&
      s.surfaceRole === 'record' &&
      active(s),
  );
  if (
    !entity ||
    !update ||
    !page ||
    !list(authored, 'queries').some((q) => q.queryId === readBack && active(q))
  )
    return fail(`${STOCK_COSTS_SENTENCES.notOffered} (${patch.entity})`);
  const words = (text: string, extra: Record<string, string> = {}) =>
    Object.entries({ Type: String(entity.label), ...extra }).reduce(
      (out, [key, value]) => out.replaceAll(`{${key}}`, value),
      text,
    );
  if (patch.billPrice && !comparedBillTypes(authored).includes(patch.entity))
    return fail(words(STOCK_COSTS_SENTENCES.notCompared));
  if (hasStockCosts(authored, patch.entity)) {
    if (!patch.billPrice) return fail(words(STOCK_COSTS_SENTENCES.declared));
    if (hasBillPriceChoice(authored, patch.entity))
      return fail(words(STOCK_COSTS_SENTENCES.priceDeclared));
    // The rights and buttons stand; only the one choice is added.
    const add = addOf(authored, patch.entity)!;
    add.stockCost = { ...(add.stockCost as Json), billPrice: 'followsGoods' };
    return null;
  }
  const actions = recordComposition(authored, page, patch.entity)
    .actions as Json[];
  if (actions.length + STOCK_COST_ACTS.length > RECORD_ACTION_DISPLAY_LIMIT)
    return fail(
      words(STOCK_COSTS_SENTENCES.pageFull, { count: String(actions.length) }),
    );
  for (const act of STOCK_COST_ACTS) {
    const ids = stockCostsIds(patch.entity, act);
    const taken = [
      permissions.some((p) => p.permissionId === ids.permissionId) &&
        ids.permissionId,
      operations.some((o) => o.operationId === ids.operationId) &&
        ids.operationId,
      actions.some((a) => a.actionId === ids.taskId) && ids.taskId,
    ].find(Boolean);
    if (taken)
      return fail(words(STOCK_COSTS_SENTENCES.taken, { id: String(taken) }));
  }
  const requirements = list(authored, 'capabilityRequirements');
  for (const act of STOCK_COST_ACTS) {
    const ids = stockCostsIds(patch.entity, act);
    const task = TASKS[act];
    const capabilityId = STOCK_COST_CAPABILITIES[act];
    // Given by name only: never part of an "all" selection.
    permissions.push({
      ...update,
      permissionId: ids.permissionId,
      label:
        act === 'add'
          ? `Add ${String(entity.label)} costs to stock`
          : `Undo ${String(entity.label)} costs added to stock`,
      byNameOnly: true,
    });
    if (!requirements.some((row) => row.capabilityId === capabilityId))
      requirements.push({
        kind: 'capabilityRequirement',
        schemaVersion: 'v6',
        capabilityId,
        capabilityVersion: 1,
        supportStatus: 'supported',
        declaredEffects: ['recordMutation'],
        requiredProjections: ['operation', 'policy', 'query', 'storage'],
      });
    operations.push({
      kind: 'operationDefinition',
      schemaVersion: 'v6',
      tier: 'o1',
      operationId: ids.operationId,
      label: task.label,
      module: entity.module,
      permission: ref('permissionReference', ids.permissionId),
      readBack: ref('queryReference', readBack),
      confirmation: 'humanRequired',
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', capabilityId),
      },
      stockCost: {
        bindingVersion: STOCK_COST_BINDING_VERSION,
        act,
        entityId: patch.entity,
        ...(patch.billPrice &&
          act === 'add' && { billPrice: 'followsGoods' as const }),
      },
    });
    actions.push({
      actionId: ids.taskId,
      label: task.label,
      description: task.description,
      orderKey: nextOrder(actions),
      conditions: [],
      inputs: task.inputs.map(([argument, label, required], index) => ({
        inputId: ids.input(argument),
        label,
        orderKey: index + 1,
        type: 'text',
        required,
      })),
      steps: [
        {
          stepId: ids.stepId,
          operation: ref('operationReference', ids.operationId),
          bindings: [
            {
              path: ['recordId'],
              value: { source: 'record', field: 'recordId' },
            },
            {
              path: ['expectedRevision'],
              value: { source: 'record', field: 'revision' },
            },
            ...task.inputs.map(([argument]) => ({
              path: ['arguments', argument],
              value: { source: 'input', inputId: ids.input(argument) },
            })),
          ],
        },
      ],
    });
  }
  return null;
}
