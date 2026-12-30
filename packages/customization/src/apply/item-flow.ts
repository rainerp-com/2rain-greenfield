/**
 * BOM-5 ITEM-FLOW: apply "Lines count toward stock planning"
 * (`declareItemFlow`, `docs/design-notes/BOM-PLANNING.md` §5, amendments 13
 * and 14).
 *
 * The flow is written into the two first-party stock Lists -- Stock by item
 * and the Buying worklist -- as one figure sum each, never into
 * `list-declarations.ts`: a business without a flow keeps both Lists byte
 * for byte, and the first flow adds Committed and On order (amendment 13).
 * Everything is written on a copy and committed only when every check
 * passes. Apply says in a sentence what it refuses; the list statement, which
 * re-authorizes every figure query per request, stays the authority.
 *
 * Declaring a flow again for the same lines and direction changes that flow
 * in place (its figure keeps its id), and a state a later `extendLifecycle`
 * adds to the record joins every flow of that record when records can leave
 * it (`joinItemFlowStates`): a record moved into it is never silently
 * dropped from Committed or On order.
 */
import { customizationTargets } from '../targets.js';
import {
  fieldComparisonValidationDraft,
  literalValidationDraft,
} from '../validation-draft.js';
import { addValidation } from './validation.js';
import { catalogDefinition } from '../document-generation-draft.js';
import { isDeepStrictEqual } from 'node:util';
import {
  CanonicalModelError,
  ITEM_FLOW_LIMIT,
  lineStockBindings,
  stockSettlementRead,
  ITEM_FLOW_LISTS,
  itemFlowFigureIds,
  type ItemFlowList,
} from '@north-star/canonical-model';

import type { DeclareItemFlow } from '../item-flow.js';
import { isLineEntity } from './editor.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
  slug,
  version,
} from './shared.js';

const invalid = (message: string) =>
  refusal('CUSTOMIZE_ITEM_FLOW_INVALID', message);

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;

const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';

/**
 * A flow's figure id local. A label whose letters or digits are not all
 * Latin (Japanese, Greek, ...) would lose them to `slug`, so two different
 * names would share one id: such a label takes a short hash of itself.
 */
export function itemFlowSlug(label: string): string {
  const base = slug(label);
  const letters = label.normalize('NFKD').replace(/\p{M}/gu, '');
  if (!/[^a-zA-Z0-9]/u.test(letters.replace(/[^\p{L}\p{N}]/gu, '')))
    return base;
  // FNV-1a, 32 bits: deterministic, and the same in every runtime.
  let hash = 0x811c9dc5;
  for (const unit of label.trim()) {
    hash ^= unit.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${base}_${hash.toString(16).padStart(8, '0')}`;
}

/** Refusal sentences, each said once here. */
export const ITEM_FLOW_SENTENCES = Object.freeze({
  notCompanyOwned:
    "Choose a record type you built that belongs to one company; its lines count in that company's stock.",
  isLineTable: 'Choose the record type itself, not its lines.',
  lines: 'Choose a lines table of this record type.',
  item: 'Choose a link on these lines to an Item.',
  quantity: 'Choose a number field on these lines for how many.',
  settled:
    'Choose a number field on these lines for how many are already done, or none.',
  settledLater:
    'Choose a stock action on the same lines, item and quantity. Use issues for demand or matching receipts for open supply.',
  /** SETS-1: the parts of these lines count, on a table of their own. */
  sets: (record: string) =>
    `The lines of ${record} stand for sets, and it is their parts that are needed. Counted here as well, everything would be bought twice. Choose the lines their parts are written on.`,
  lifecycle: (record: string) =>
    `${record} needs a lifecycle before its lines can count: they count only in the states you choose.`,
  states: (record: string) =>
    `Choose states of ${record} its lines count in: not its first state (a draft never counts) and not one it never leaves.`,
  lists:
    'Stock by item and the Buying worklist are not in this release, so there is nothing to count on.',
  hiddenColumn: (list: string, column: string) =>
    `${column} is hidden on ${list}. Show it again first: Committed and On order are placed and named beside Incoming and Open demand.`,
  joinedTooMany: (record: string) =>
    `Lines of ${record} count toward stock planning in at most 8 states; this new state would be the ninth. Declare the flow again with fewer states first.`,
  label: (label: string) =>
    `A flow named “${label}” already counts on the stock lists. Choose another name.`,
  tooMany: `The stock lists already count ${String(ITEM_FLOW_LIMIT)} flows; that is the most they read.`,
});

/** What the lists' figures say a flow counts, for the duplicate checks. */
function flowsOn(figures: Json, ids: ReturnType<typeof itemFlowFigureIds>) {
  const sums = (figures.sums ?? []) as Json[];
  return sums.filter((sum) => String(sum.figureId).startsWith(ids.flowPrefix));
}

export function declareItemFlow(
  authored: Json,
  patch: DeclareItemFlow,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const entities = list(authored, 'entities');
  const relations = list(authored, 'relations');
  const fields = list(authored, 'fields');
  const host = entities.find((e) => e.entityId === patch.recordType);
  if (
    !active(host) ||
    !isTenantId(patch.recordType) ||
    host.companyOwnership !== 'entityOwned'
  )
    return invalid(ITEM_FLOW_SENTENCES.notCompanyOwned);
  if (isLineEntity(authored, patch.recordType))
    return invalid(ITEM_FLOW_SENTENCES.isLineTable);
  const recordLabel = String(host.label);
  const parent = relations.find((r) => r.relationId === patch.lines);
  if (
    !active(parent) ||
    parent.ownership !== 'parentScopedChild' ||
    targetOf(parent.targetEntity) !== patch.recordType
  )
    return invalid(ITEM_FLOW_SENTENCES.lines);
  const lineEntityId = String(targetOf(parent.sourceEntity));
  const lineEntity = entities.find((e) => e.entityId === lineEntityId);
  if (!active(lineEntity)) return invalid(ITEM_FLOW_SENTENCES.lines);
  const item = relations.find((r) => r.relationId === patch.item);
  if (
    !active(item) ||
    item.ownership !== 'reference' ||
    item.cardinality !== 'manyToOne' ||
    targetOf(item.sourceEntity) !== lineEntityId ||
    targetOf(item.targetEntity) !== `${namespace}:entity.item`
  )
    return invalid(ITEM_FLOW_SENTENCES.item);
  const number = (fieldId: string) => {
    const field = fields.find((f) => f.fieldId === fieldId);
    const kind = (field?.fieldType as Json | undefined)?.kind;
    return (
      active(field) &&
      targetOf(field.entity) === lineEntityId &&
      (kind === 'integerFieldType' || kind === 'exactDecimalFieldType')
    );
  };
  if (!number(patch.quantity)) return invalid(ITEM_FLOW_SENTENCES.quantity);
  const taking = lineStockBindings(authored).map(({ binding }) => binding.host);
  if (
    patch.direction === 'demand' &&
    taking.some(({ sets }) => sets?.lines === patch.lines) &&
    !taking.some(({ lines }) => lines === patch.lines)
  )
    return invalid(ITEM_FLOW_SENTENCES.sets(recordLabel));
  let settledStock: string | undefined;
  const receive =
    patch.settled.kind === 'lineStock' && patch.direction === 'supply';
  if (receive) {
    const receipts = list(authored, 'operations')
      .filter(
        (op) => (op.documentPosting as Json | undefined)?.effect === 'receive',
      )
      .map((op) => stockSettlementRead(authored, String(op.operationId)))
      .filter(
        (read) =>
          read?.direction === 'supply' &&
          read.hostEntityId === patch.recordType &&
          read.hostLineEntityId === lineEntityId &&
          read.hostParentRelationId === patch.lines &&
          read.hostItemRelationId === patch.item &&
          read.hostQuantityFieldId === patch.quantity,
      );
    if (receipts.length !== 1 || !receipts[0])
      return invalid(ITEM_FLOW_SENTENCES.settledLater);
    settledStock = receipts[0].operationId;
  } else if (patch.settled.kind === 'lineStock') {
    const candidates = lineStockBindings(authored).filter(
      ({ binding: { host } }) =>
        host.entity === patch.recordType &&
        host.lineEntity === lineEntityId &&
        host.lines === patch.lines &&
        host.item === patch.item &&
        host.quantity === patch.quantity,
    );
    const take = candidates[0];
    if (
      patch.direction !== 'demand' ||
      candidates.length !== 1 ||
      !take ||
      !stockSettlementRead(authored, take.operationId)
    )
      return invalid(ITEM_FLOW_SENTENCES.settledLater);
    settledStock = take.operationId;
  }
  if (
    patch.settled.kind === 'field' &&
    (!number(patch.settled.field) || patch.settled.field === patch.quantity)
  )
    return invalid(ITEM_FLOW_SENTENCES.settled);
  // The record's own states: never its first (a draft never counts as stock
  // to come or to go) and never one it cannot leave (a done or cancelled
  // record would count for ever).
  const machine = list(authored, 'stateMachines').find(
    (m) => targetOf(m.entity) === patch.recordType && m.lifecycle !== 'retired',
  );
  if (!machine) return invalid(ITEM_FLOW_SENTENCES.lifecycle(recordLabel));
  const states = (machine.states ?? []) as Json[];
  const initial = targetOf(machine.initialState);
  const counted = new Set(patch.states);
  if (
    counted.size !== patch.states.length ||
    patch.states.some((stateId) => {
      const state = states.find((s) => s.stateId === stateId);
      return !state || state.terminal === true || stateId === initial;
    })
  )
    return invalid(ITEM_FLOW_SENTENCES.states(recordLabel));
  const stateFieldId = `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
  const local = (id: string) => (id.split(':')[1] ?? '').split('.')[1] ?? '';
  const lineQueryId = `${namespace}:query.${local(lineEntityId)}_list`;
  const recordQueryId = `${namespace}:query.${local(patch.recordType)}_list`;
  const queries = list(authored, 'queries');
  if (
    ![lineQueryId, recordQueryId].every((queryId) =>
      queries.some((q) => q.queryId === queryId && q.lifecycle !== 'retired'),
    )
  )
    return invalid(ITEM_FLOW_SENTENCES.lines);

  const work = structuredClone(authored);
  const surfaces = list(work, 'surfaces');
  const flowSlug = itemFlowSlug(patch.label);
  for (const local of ITEM_FLOW_LISTS) {
    const surface = surfaces.find(
      (s) => s.surfaceId === `${namespace}:surface.${local}`,
    );
    const target = surface?.list as Json | undefined;
    const figures = target?.figures as Json | undefined;
    if (!target || !figures) return invalid(ITEM_FLOW_SENTENCES.lists);
    const ids = itemFlowFigureIds(namespace, local);
    const existing = flowsOn(figures, ids);
    // One line table counts once in each direction (amendment 14): a second
    // flow of the same lines and direction would count every line twice.
    const totals = (figures.totals ?? []) as Json[];
    const intoTotal =
      patch.direction === 'demand' ? ids.committed : ids.onOrder;
    const sameDirection = new Set(
      (
        (totals.find((t) => t.figureId === intoTotal)?.plus ?? []) as Json[]
      ).map((operand) => operand.figure),
    );
    // Declared again: the flow of these lines and this direction changes in
    // place and keeps its figure id, so no line is ever counted twice.
    const same = existing.find(
      (sum) =>
        (sum.within as Json | undefined)?.relation === patch.lines &&
        sameDirection.has(sum.figureId),
    );
    if (receive) {
      // Both stock lists must already count this exact open supply. Attach
      // the receipt without replacing an owner's existing settlement rule.
      const rows = same?.rows as Json | undefined;
      const within = same?.within as Json | undefined;
      if (
        !same ||
        same.sum !== 'rows' ||
        same.settled !== undefined ||
        same.settledStock !== undefined ||
        targetOf(rows?.query) !== lineQueryId ||
        rows?.match !== patch.item ||
        rows.quantity !== patch.quantity ||
        targetOf(within?.query) !== recordQueryId ||
        within?.field !== stateFieldId ||
        !isDeepStrictEqual(within.values, patch.states)
      )
        return invalid(ITEM_FLOW_SENTENCES.settledLater);
    }
    if (!same && existing.some((sum) => sum.figureId === ids.flow(flowSlug)))
      return invalid(ITEM_FLOW_SENTENCES.label(patch.label));
    if (!same && existing.length >= ITEM_FLOW_LIMIT)
      return invalid(ITEM_FLOW_SENTENCES.tooMany);
    const refused = addFlow(
      surface!,
      target,
      figures,
      ids,
      local,
      {
        figureId: same ? same.figureId : ids.flow(flowSlug),
        rows: {
          query: {
            kind: 'queryReference',
            schemaVersion: version,
            targetId: lineQueryId,
          },
          match: patch.item,
          quantity: patch.quantity,
          relation: true,
        },
        within: {
          relation: patch.lines,
          query: {
            kind: 'queryReference',
            schemaVersion: version,
            targetId: recordQueryId,
          },
          field: stateFieldId,
          values: [...patch.states],
        },
        ...(patch.settled.kind === 'field'
          ? { settled: patch.settled.field, sum: 'remaining' }
          : settledStock
            ? { settledStock, sum: 'remaining' }
            : { sum: 'rows' }),
      },
      patch.direction,
      same,
    );
    if (refused) return refused;
  }
  if (patch.baseUnitField !== undefined) {
    const problem = requireBaseQuantity(authored, work, lineEntityId, {
      item: patch.item,
      quantity: patch.quantity,
      baseUnitField: patch.baseUnitField,
    });
    if (problem) return problem;
  }
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/** The same item and quantity must pass both before planning and before
 * posting. Author the rule while the draft's line fields can still change. */
export function requireBaseQuantity(
  authored: Json,
  work: Json,
  lineEntityId: string,
  patch: { item: string; quantity: string; baseUnitField: string },
): Outcome | null {
  const fields = list(authored, 'fields');
  const item = list(authored, 'relations').find(
    (r) => r.relationId === patch.item,
  );
  const message =
    'Choose a required unit field and an item link on these lines.';
  const field = fields.find((f) => f.fieldId === patch.baseUnitField);
  if (
    !active(item) ||
    !active(field) ||
    field.presence !== 'required' ||
    item.required !== true ||
    targetOf(field.entity) !== lineEntityId ||
    (field.fieldType as Json)?.kind !== 'textFieldType'
  )
    return invalid(message);
  let definition;
  try {
    definition = catalogDefinition(authored);
  } catch (error) {
    if (error instanceof CanonicalModelError) return invalid(message);
    throw error;
  }
  const target = customizationTargets(
    definition as unknown as Parameters<typeof customizationTargets>[0],
  ).validationTargets?.find((v) => v.entityId === lineEntityId);
  const writes = new Set(
    definition.operations
      .filter((op) => target?.operationIds.includes(op.operationId))
      .map((op) => op.effect.kind),
  );
  const baseUnit =
    String(targetOf(item.targetEntity)).replace(':entity.', ':field.') +
    '_base_unit';
  if (
    !target ||
    !writes.has('createRecordEffect') ||
    !writes.has('updateRecordEffect') ||
    !target.fields.some((f) => f.fieldId === patch.baseUnitField) ||
    !target.relatedFields?.some(
      (f) => f.relationId === patch.item && f.fieldId === baseUnit,
    )
  )
    return invalid(message);
  const quantity = target.fields.find((f) => f.fieldId === patch.quantity);
  if (
    !quantity ||
    !['decimal', 'integer'].includes(quantity.valueType.kind) ||
    fields.find((f) => f.fieldId === patch.quantity)?.presence !== 'required'
  )
    return invalid(message);
  // Recheck the unit when the quantity changes, including a valid change
  // from one positive quantity to another in the same unit.
  const feedback =
    "Enter a positive quantity in the selected item's base unit.";
  const minimum = literalValidationDraft(target, {
    fieldId: patch.quantity,
    check: 'minimum',
    limit: '0',
    message: feedback,
  }).rule.predicate;
  if (minimum.kind !== 'comparison') return invalid(message);
  const comparison = fieldComparisonValidationDraft(target, {
    fieldId: patch.baseUnitField,
    relationId: patch.item,
    otherFieldId: baseUnit,
    operator: 'equal',
    message: feedback,
  });
  const check: typeof comparison = {
    ...comparison,
    rule: {
      ...comparison.rule,
      fieldAnchors: [patch.baseUnitField, patch.quantity],
      predicate: {
        kind: 'all',
        schemaVersion: comparison.rule.schemaVersion,
        terms: [
          comparison.rule.predicate,
          { ...minimum, operator: 'greaterThan' },
        ],
      },
    },
  };
  // A flow can be updated in place. Reuse only an identical generated rule.
  if (
    work.formulaRules === undefined ||
    !list(work, 'formulaRules').some((rule) =>
      isDeepStrictEqual(rule, check.rule),
    )
  ) {
    const refused = addValidation(work, check);
    if (refused) return refused;
  }
  return null;
}

/**
 * The flow's sum, after every sum the List declares, and -- with the first
 * flow -- Committed and On order: Committed adds the List's open sales
 * demand and every demand flow, On order its incoming purchase supply and
 * every supply flow, and Projected becomes usable stock plus On order less
 * Committed, so Suggested and the bands judge what the flows count.
 *
 * HOLDS-HOME-1: a List of a release without sales or purchase orders has no
 * such figure to begin with. Committed or On order then comes with the first
 * flow of its own direction, and is left out until there is one.
 */
function addFlow(
  surface: Json,
  target: Json,
  figures: Json,
  ids: ReturnType<typeof itemFlowFigureIds>,
  local: ItemFlowList,
  sum: Json,
  direction: 'demand' | 'supply',
  same: Json | undefined,
): Outcome | null {
  const sums = figures.sums as Json[];
  if (same) {
    sums[sums.indexOf(same)] = sum;
    return null;
  }
  sums.push(sum);
  const totals = (figures.totals ??= []) as Json[];
  const counts = (figureId: string) =>
    sums.some((entry) => entry.figureId === figureId);
  const totalled = (figureId: string) =>
    totals.some((total) => total.figureId === figureId);
  // What orders already count, and what this flow is the first to count.
  const adding = [
    {
      name: 'committed',
      figureId: ids.committed,
      orders: counts(ids.openDemand) ? ids.openDemand : null,
      counted: direction === 'demand',
    },
    {
      name: 'on_order',
      figureId: ids.onOrder,
      orders: counts(ids.incoming) ? ids.incoming : null,
      counted: direction === 'supply',
    },
  ].filter(
    ({ figureId, orders, counted }) =>
      !totalled(figureId) && (orders !== null || counted),
  );
  if (adding.length) {
    // A person may have hidden Incoming or Open demand (arrangeLayout):
    // Committed and On order would have nowhere to stand, so say which.
    const columns = target.columns as Json[];
    const column = (name: string) =>
      columns.find(
        (c) =>
          c.columnId ===
          `${ids.committed.split(':')[0]}:list_column.${local}_${name}`,
      );
    const adds = (name: string) => adding.find((total) => total.name === name);
    for (const [total, name, shipped] of [
      ['on_order', 'incoming', 'Incoming'],
      ['committed', 'open_demand', 'Open demand'],
    ] as const)
      if (adds(total)?.orders && !column(name))
        return invalid(
          ITEM_FLOW_SENTENCES.hiddenColumn(String(surface.label), shipped),
        );
    const projectedAt = totals.findIndex(
      (total) => total.figureId === ids.projected,
    );
    totals.splice(
      projectedAt,
      0,
      ...adding.map(({ figureId, orders }) => ({
        figureId,
        plus: orders ? [{ figure: orders }] : [],
        minus: [],
      })),
    );
    const projected = totals.find((total) => total.figureId === ids.projected)!;
    projected.plus = [
      { figure: ids.usable },
      ...(totalled(ids.onOrder) ? [{ figure: ids.onOrder }] : []),
    ];
    projected.minus = totalled(ids.committed)
      ? [{ figure: ids.committed }]
      : [];
    // The columns: purchase and sales orders keep their figures under the
    // names they now are, beside what they add into -- unless a person
    // already named them in their own words, which stay.
    const incoming = column('incoming');
    const openDemand = column('open_demand');
    if (adds('on_order') && incoming?.label === 'Incoming')
      incoming.label = 'Purchase orders';
    if (adds('committed') && openDemand?.label === 'Open demand')
      openDemand.label = 'Sales orders';
    const priority = Math.max(...columns.map((c) => Number(c.priority))) + 1;
    // Where no order has a column, just before Projected, or at the end.
    const last = Math.max(...columns.map((c) => Number(c.orderKey)));
    const before = Number(column('projected')?.orderKey ?? last + 10);
    const shown = (
      name: string,
      label: string,
      orderKey: number,
      rank: number,
    ) => ({
      columnId: `${ids.committed.split(':')[0]}:list_column.${local}_${name}`,
      label,
      orderKey,
      field: name === 'committed' ? ids.committed : ids.onOrder,
      role: 'value',
      priority: rank,
      sortable: false,
    });
    const order = adds('on_order');
    if (order)
      columns.push(
        shown(
          'on_order',
          'On order',
          order.orders ? Number(incoming!.orderKey) + 5 : before - 4,
          priority,
        ),
      );
    const commitment = adds('committed');
    if (commitment)
      columns.push(
        shown(
          'committed',
          'Committed',
          commitment.orders ? Number(openDemand!.orderKey) + 5 : before - 3,
          order ? priority + 1 : priority,
        ),
      );
    columns.sort((a, b) => Number(a.orderKey) - Number(b.orderKey));
  }
  const into = totals.find(
    (total) =>
      total.figureId === (direction === 'demand' ? ids.committed : ids.onOrder),
  )!;
  (into.plus as Json[]).push({ figure: sum.figureId });
  return null;
}

/**
 * `extendLifecycle` added `added` to `machine`: each one records can leave
 * (not terminal) joins the counted states of every flow of that record, on
 * both Lists, so a record moved into it stays in Committed or On order. A
 * state records cannot leave is done, and is not counted.
 */
export function joinItemFlowStates(
  authored: Json,
  machine: Json,
  added: readonly string[],
): Outcome | null {
  const namespace = namespaceOf(authored);
  const stateFieldId = `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
  const joining = ((machine.states ?? []) as Json[])
    .filter((state) => added.includes(String(state.stateId)))
    .filter((state) => state.terminal !== true)
    .map((state) => String(state.stateId));
  if (joining.length === 0) return null;
  const record = list(authored, 'entities').find(
    (e) => e.entityId === targetOf(machine.entity),
  );
  for (const local of ITEM_FLOW_LISTS) {
    const surface = list(authored, 'surfaces').find(
      (s) => s.surfaceId === `${namespace}:surface.${local}`,
    );
    const figures = (surface?.list as Json | undefined)?.figures as
      Json | undefined;
    if (!figures) continue;
    for (const sum of flowsOn(figures, itemFlowFigureIds(namespace, local))) {
      const within = sum.within as Json | undefined;
      if (within?.field !== stateFieldId) continue;
      const values = within.values as string[];
      const next = [
        ...values,
        ...joining.filter((stateId) => !values.includes(stateId)),
      ];
      if (next.length > 8)
        return invalid(
          ITEM_FLOW_SENTENCES.joinedTooMany(String(record?.label ?? '')),
        );
      within.values = next;
    }
  }
  return null;
}
