import {
  TIME_CAPABILITY,
  TIME_ENTRY_BINDING_VERSION,
} from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import { clockedLines, LINE_HOURS_SENTENCES } from '../line-hours.js';
import { linkTarget, recordComposition } from './editor.js';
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
 * LABOUR-COST-2: pay rates on a record type that has clocked time and is a
 * cost object. The member names the record type and the person record type
 * (the worker a sign-in is linked to); every ID is derived from them, so
 * replay never re-derives anything a person chose. It writes:
 *
 * - "See <Type> pay rates" (read) and "Add <Type> pay rates", both given by
 *   name only (LABOUR-COST-1's mark): no role with all permissions holds
 *   either; the owner seat and a role that names them do.
 * - "Add a pay rate", a time-capability operation (`setRate`) that appends
 *   one dated rate line for a person in the record's company. Rate lines
 *   live in their own append-only store, never on a record.
 * - The Task on the record page: person, from date, rate per hour, currency.
 *
 * Labour itself is computed per read on the record's Profit and loss panel,
 * only for a viewer who may read the rate of every entry on the record. The
 * page's Pay rates list shows the rates to a holder of the read permission.
 */
export const LABOUR_COST_SENTENCES = {
  notOffered:
    'Pay rates need a record type you built that records time and is a cost object.',
  person: 'Choose the record type sign-ins are linked to as workers.',
  declared: '{Type} already has pay rates.',
  taken: '{Type} already has a member this change did not create ({id}).',
  pageFull:
    'The {Type} page already shows {count} actions; pay rates need 1 more.',
} as const;

export function labourCostIds(entityId: string) {
  const ns = entityId.split(':')[0]!;
  const own = localOf(entityId);
  const at = (kind: string, suffix: string) =>
    ns + ':' + kind + '.' + own + suffix;
  return {
    blockId: at('time', ''),
    operationId: at('operation', '_set_rate'),
    taskId: at('action', '_set_rate'),
    stepId: at('step', '_set_rate'),
    readPermission: at('permission', '_pay_rates'),
    addPermission: at('permission', '_pay_rates_add'),
    inputs: {
      person: at('input', '_set_rate_person'),
      from: at('input', '_set_rate_from'),
      rate: at('input', '_set_rate_rate'),
      currency: at('input', '_set_rate_currency'),
    },
    get: at('query', '_get'),
    read: at('permission', '_read'),
    update: at('permission', '_update'),
    page: at('surface', '_detail'),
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

/** The time block on a record type: its clock-in binding, or undefined. */
function timeBlock(authored: Readonly<Json>, entityId: string) {
  return list(authored, 'operations')
    .filter(active)
    .map((op) => op.timeClock as Json | undefined)
    .find(
      (binding) =>
        binding?.operation === 'clockIn' &&
        binding.day !== true &&
        binding.entityId === entityId,
    );
}

/** Whether a record type already declares pay rates. */
export function hasLabourCost(authored: Readonly<Json>, entityId: string) {
  return list(authored, 'operations').some(
    (op) =>
      active(op) &&
      (op.timeClock as Json | undefined)?.operation === 'setRate' &&
      (op.timeClock as Json).entityId === entityId,
  );
}

/** The record types an owner may give pay rates (time block + cost object). */
export function labourCostHosts(authored: Readonly<Json>) {
  const costObjects = new Set(
    ((authored.costObjects ?? []) as readonly Json[]).map((c) =>
      String(c.entityId),
    ),
  );
  return list(authored, 'entities').filter(
    (entity) =>
      active(entity) &&
      isTenantId(String(entity.entityId)) &&
      costObjects.has(String(entity.entityId)) &&
      timeBlock(authored, String(entity.entityId)) !== undefined,
  );
}

/**
 * The record types a person can be: the type sign-ins are linked to (a time
 * entry carries that record, so a rate of any other type would match none),
 * when it has a list to pick from.
 */
export function labourCostPeople(authored: Readonly<Json>) {
  return list(authored, 'entities').filter(
    (entity) =>
      active(entity) &&
      Boolean(entity.accountLinkTarget) &&
      linkTarget(authored, String(entity.entityId)) !== null,
  );
}

export function applyLabourCost(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareLabourCost' }>,
  previous: readonly SingleCustomizationPatch[] = [],
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_LABOUR_COST_INVALID', sentence);
  const entity = labourCostHosts(authored).find(
    (candidate) => candidate.entityId === patch.entity,
  );
  // LINE-HOST-1: say why, when people clock on the lines of a record.
  const lines = clockedLines(authored as never).find(
    (one) => one.entityId === patch.entity,
  );
  if (!entity && lines)
    return fail(
      LINE_HOURS_SENTENCES.notBilled(lines.label, lines.parent.label),
    );
  if (!entity)
    return fail(LABOUR_COST_SENTENCES.notOffered + ' (' + patch.entity + ')');
  const Type = String(entity.label);
  const words = (text: string, extra: Record<string, string> = {}) =>
    Object.entries({ Type, ...extra }).reduce(
      (out, [key, value]) => out.replaceAll('{' + key + '}', value),
      text,
    );
  if (
    hasLabourCost(authored, patch.entity) ||
    previous.some(
      (p) => p.kind === 'declareLabourCost' && p.entity === patch.entity,
    )
  )
    return fail(words(LABOUR_COST_SENTENCES.declared));
  const person = labourCostPeople(authored).find(
    (candidate) => candidate.entityId === patch.worker,
  );
  const pick = person && linkTarget(authored, patch.worker);
  if (!person || !pick)
    return fail(LABOUR_COST_SENTENCES.person + ' (' + patch.worker + ')');
  const ids = labourCostIds(patch.entity);
  const block = timeBlock(authored, patch.entity)!;
  const permissions = list(authored, 'permissions');
  const operations = list(authored, 'operations');
  const read = permissions.find(
    (p) =>
      p.permissionId === ids.read &&
      active(p) &&
      p.action === 'read' &&
      target(p.resource) === patch.entity,
  );
  const update = permissions.find(
    (p) =>
      p.permissionId === ids.update &&
      active(p) &&
      p.action === 'update' &&
      target(p.resource) === patch.entity,
  );
  const page = list(authored, 'surfaces').find(
    (s) => s.surfaceId === ids.page && s.surfaceRole === 'record' && active(s),
  );
  if (!read || !update || !page || block.blockId !== ids.blockId)
    return fail(LABOUR_COST_SENTENCES.notOffered + ' (' + patch.entity + ')');
  const taken =
    [ids.readPermission, ids.addPermission].find((id) =>
      permissions.some((p) => p.permissionId === id),
    ) ??
    (operations.some((o) => o.operationId === ids.operationId)
      ? ids.operationId
      : undefined);
  if (taken) return fail(words(LABOUR_COST_SENTENCES.taken, { id: taken }));
  const composition = recordComposition(authored, page, patch.entity);
  const actions = composition.actions as Json[];
  if (actions.some((a) => a.actionId === ids.taskId))
    return fail(words(LABOUR_COST_SENTENCES.taken, { id: ids.taskId }));
  if (actions.length + 1 > RECORD_ACTION_DISPLAY_LIMIT)
    return fail(
      words(LABOUR_COST_SENTENCES.pageFull, { count: String(actions.length) }),
    );
  // Given by name only (LABOUR-COST-1): never part of an "all" selection.
  permissions.push(
    {
      ...read,
      permissionId: ids.readPermission,
      label: 'See ' + Type + ' pay rates',
      byNameOnly: true,
    },
    {
      ...update,
      permissionId: ids.addPermission,
      label: 'Add ' + Type + ' pay rates',
      byNameOnly: true,
    },
  );
  operations.push({
    kind: 'operationDefinition',
    schemaVersion: 'v6',
    tier: 'o1',
    operationId: ids.operationId,
    label: 'Add a pay rate',
    module: entity.module,
    permission: ref('permissionReference', ids.addPermission),
    readBack: ref('queryReference', ids.get),
    confirmation: 'none',
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: 'v6',
      capability: ref('capabilityReference', TIME_CAPABILITY),
    },
    timeClock: {
      bindingVersion: TIME_ENTRY_BINDING_VERSION,
      operation: 'setRate',
      blockId: ids.blockId,
      entityId: patch.entity,
      recordReadPermission: ids.read,
      rateReadPermission: ids.readPermission,
      workerEntityId: patch.worker,
    },
  });
  const fromInput = (inputId: string) => ({ source: 'input', inputId });
  actions.push({
    actionId: ids.taskId,
    label: 'Add a pay rate',
    description:
      'Add the hourly pay rate of a person from a date. An earlier rate stays in force for time before that date; a correction is a new rate.',
    orderKey: nextOrder(actions),
    conditions: [],
    inputs: [
      {
        inputId: ids.inputs.person,
        label: 'Person',
        orderKey: 1,
        type: 'reference',
        required: true,
        query: ref('queryReference', pick.queryId),
        labelField: ref('fieldReference', pick.fieldId),
      },
      {
        inputId: ids.inputs.from,
        label: 'From date (YYYY-MM-DD)',
        orderKey: 2,
        type: 'text',
        required: true,
      },
      {
        inputId: ids.inputs.rate,
        label: 'Rate per hour',
        orderKey: 3,
        type: 'text',
        required: true,
      },
      {
        inputId: ids.inputs.currency,
        label: 'Currency (for example CAD)',
        orderKey: 4,
        type: 'text',
        required: true,
      },
    ],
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
            path: ['arguments', 'workerRecordId'],
            value: fromInput(ids.inputs.person),
          },
          {
            path: ['arguments', 'effectiveFrom'],
            value: fromInput(ids.inputs.from),
          },
          { path: ['arguments', 'rate'], value: fromInput(ids.inputs.rate) },
          {
            path: ['arguments', 'currency'],
            value: fromInput(ids.inputs.currency),
          },
        ],
      },
    ],
  });
  return null;
}
