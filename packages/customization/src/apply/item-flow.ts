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
 */
import {
  ITEM_FLOW_LIMIT,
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
    'Counting what was taken on stock slips is coming soon; choose a number field on the lines, or none.',
  lifecycle: (record: string) =>
    `${record} needs a lifecycle before its lines can count: they count only in the states you choose.`,
  states: (record: string) =>
    `Choose states of ${record} its lines count in: not its first state (a draft never counts) and not one it never leaves.`,
  lists:
    'Stock by item and the Buying worklist are not in this release, so there is nothing to count on.',
  sameDirection: (lines: string, direction: string) =>
    `${lines} already count as ${direction}. Change that setting instead of adding another, so no line is counted twice.`,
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
  if (patch.settled.kind === 'lineStock')
    return invalid(ITEM_FLOW_SENTENCES.settledLater);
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
  const flowSlug = slug(patch.label);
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
    if (
      existing.some(
        (sum) =>
          (sum.within as Json | undefined)?.relation === patch.lines &&
          sameDirection.has(sum.figureId),
      )
    )
      return invalid(
        ITEM_FLOW_SENTENCES.sameDirection(
          String(lineEntity.label),
          patch.direction,
        ),
      );
    if (existing.some((sum) => sum.figureId === ids.flow(flowSlug)))
      return invalid(ITEM_FLOW_SENTENCES.label(patch.label));
    if (existing.length >= ITEM_FLOW_LIMIT)
      return invalid(ITEM_FLOW_SENTENCES.tooMany);
    addFlow(
      target,
      figures,
      ids,
      local,
      {
        figureId: ids.flow(flowSlug),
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
          : { sum: 'rows' }),
      },
      patch.direction,
    );
  }
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/**
 * The flow's sum, after every sum the List declares, and -- with the first
 * flow -- Committed and On order: Committed adds the List's open sales
 * demand and every demand flow, On order its incoming purchase supply and
 * every supply flow, and Projected becomes usable stock plus On order less
 * Committed, so Suggested and the bands judge what the flows count.
 */
function addFlow(
  target: Json,
  figures: Json,
  ids: ReturnType<typeof itemFlowFigureIds>,
  local: ItemFlowList,
  sum: Json,
  direction: 'demand' | 'supply',
): void {
  (figures.sums as Json[]).push(sum);
  const totals = (figures.totals ??= []) as Json[];
  if (!totals.some((total) => total.figureId === ids.committed)) {
    const projectedAt = totals.findIndex(
      (total) => total.figureId === ids.projected,
    );
    totals.splice(
      projectedAt,
      0,
      {
        figureId: ids.committed,
        plus: [{ figure: ids.openDemand }],
        minus: [],
      },
      { figureId: ids.onOrder, plus: [{ figure: ids.incoming }], minus: [] },
    );
    const projected = totals.find((total) => total.figureId === ids.projected)!;
    projected.plus = [{ figure: ids.usable }, { figure: ids.onOrder }];
    projected.minus = [{ figure: ids.committed }];
    // The columns: purchase and sales orders keep their figures under the
    // names they now are, beside what they add into.
    const columns = target.columns as Json[];
    const column = (name: string) =>
      columns.find(
        (c) =>
          c.columnId ===
          `${ids.committed.split(':')[0]}:list_column.${local}_${name}`,
      );
    column('incoming')!.label = 'Purchase orders';
    column('open_demand')!.label = 'Sales orders';
    const priority = Math.max(...columns.map((c) => Number(c.priority))) + 1;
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
    const after = (name: string) => Number(column(name)!.orderKey) + 5;
    columns.push(
      shown('on_order', 'On order', after('incoming'), priority),
      shown('committed', 'Committed', after('open_demand'), priority + 1),
    );
    columns.sort((a, b) => Number(a.orderKey) - Number(b.orderKey));
  }
  const into = totals.find(
    (total) =>
      total.figureId === (direction === 'demand' ? ids.committed : ids.onOrder),
  )!;
  (into.plus as Json[]).push({ figure: sum.figureId });
}
