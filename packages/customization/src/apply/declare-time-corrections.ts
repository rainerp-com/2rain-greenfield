import {
  OWNER_SEAT_ROLE,
  TIME_CAPABILITY,
  TIME_ENTRY_BINDING_VERSION,
  blockHost,
} from '@north-star/canonical-model';
import {
  bindOpenItems,
  isOpenItemIssue,
} from '../../../canonical-model/src/open-item.js';
import {
  timeInvoices,
  type DocumentGenerationDeclaration,
} from '../../../canonical-model/src/document-generation.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { labourCostPeople } from './declare-labour-cost.js';
import { catalogDefinition } from '../catalog-definition.js';
import type { declareCorrectedTimeCredit } from './document-generation.js';
import { linkTarget, recordComposition } from './editor.js';
import { placeEngineButtons } from './engine-buttons.js';
import {
  type Json,
  type Outcome,
  RECORD_ACTION_DISPLAY_LIMIT,
  list,
  localOf,
  nextOrder,
  refusal,
} from './shared.js';

/**
 * CLOCK-FIX-1: "Correct time" on a record type with time entries. It writes
 *
 * - "Correct <Type> time", a permission given by name only (LABOUR-COST-1's
 *   mark), so no role with every permission holds it;
 * - one operation of the time capability under it (`correct`), from which the
 *   owner's seat is left out by the restriction every action can have: the
 *   seat holds every permission, and the owner decided that this one is held
 *   by named people only, themselves included;
 * - the Task "Add time". Correcting and removing start from the entry itself,
 *   on the page's Time list.
 */
export function timeCorrectionIds(entityId: string) {
  const ns = entityId.split(':')[0]!;
  const own = localOf(entityId);
  const at = (kind: string, suffix: string) => `${ns}:${kind}.${own}${suffix}`;
  return {
    blockId: at('time', ''),
    operationId: at('operation', '_correct_time'),
    permission: at('permission', '_correct_time'),
    taskId: at('action', '_add_time'),
    stepId: at('step', '_add_time'),
    inputs: {
      person: at('input', '_add_time_person'),
      from: at('input', '_add_time_from'),
      to: at('input', '_add_time_to'),
      reason: at('input', '_add_time_reason'),
    },
  };
}

type Clock = Json | undefined;
const clockOf = (operation: Json) => operation.timeClock as Clock;
const operationsOf = (authored: Readonly<Json>, entityId: string, of: string) =>
  list(authored, 'operations').filter(
    (operation) =>
      operation.lifecycle !== 'retired' &&
      clockOf(operation)?.operation === of &&
      clockOf(operation)?.entityId === entityId,
  );

/** The record types with a time block of their own. */
export const correctionHosts = (authored: Readonly<Json>) =>
  list(authored, 'entities').filter(
    (entity) =>
      entity.lifecycle !== 'retired' &&
      operationsOf(authored, String(entity.entityId), 'clockIn').length === 1,
  );
export const hasTimeCorrections = (
  authored: Readonly<Json>,
  entityId: string,
) => operationsOf(authored, entityId, 'correct').length > 0;

/** The credit note types that can take corrected time of a type back: their
 * lines name lines of an invoice its time is billed onto. */
export function creditsForTime(
  authored: Readonly<Json>,
  entityId: string,
): readonly {
  readonly entityId: string;
  readonly label: string;
  readonly describe?: string;
}[] {
  const generations = (authored.documentGenerations ??
    []) as unknown as DocumentGenerationDeclaration[];
  const invoices = timeInvoices(generations, entityId);
  if (!invoices.size) return [];
  const bound = bindOpenItems(catalogDefinition(authored));
  if (bound.status !== 'bound') return [];
  const items = [...bound.binding.operations.values()].flatMap((one) =>
    isOpenItemIssue(one) ? [one.item] : [],
  );
  return items
    .filter(
      (item) =>
        item.credits &&
        item.lines &&
        invoices.has(item.credits.invoice.entityId) &&
        !generations.some(
          ({ sourceEntityId, target }) =>
            sourceEntityId === entityId &&
            target.kind === 'correctedTime' &&
            target.documentEntityId === item.entityId,
        ),
    )
    .map((item) => {
      const describe = `${item.lines!.entityId.replace(':entity.', ':field.')}_item`;
      return {
        entityId: item.entityId,
        label: String(
          list(authored, 'entities').find((e) => e.entityId === item.entityId)
            ?.label ?? item.entityId,
        ),
        ...(list(authored, 'fields').some(
          (f) =>
            f.fieldId === describe &&
            (f.fieldType as Json | undefined)?.kind === 'textFieldType',
        ) && { describe }),
      };
    })
    .sort((a, b) => a.entityId.localeCompare(b.entityId));
}

const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});

export function applyTimeCorrections(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareTimeCorrections' }>,
  draftCredit?: typeof declareCorrectedTimeCredit,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_TIME_CORRECTIONS_INVALID', sentence);
  const entity = correctionHosts(authored).find(
    (candidate) => candidate.entityId === patch.entity,
  );
  const host = entity && blockHost(authored as never, patch.entity);
  if (!host)
    return refuse(
      `Choose a record type you built that has time entries (${patch.entity}).`,
    );
  const Type = String(entity.label);
  const credit = creditsForTime(authored, patch.entity).find(
    (one) => one.entityId === patch.credit,
  );
  if (patch.credit !== undefined && !credit)
    return refuse(
      `Choose a credit note whose lines take back lines of the invoice the time of ${Type} is billed onto, and that has no such button yet (${patch.credit}).`,
    );
  if (credit && !draftCredit)
    throw new Error('Correct time: nothing here can write its credit button');
  const addCredit = () =>
    credit && draftCredit
      ? draftCredit(authored, {
          source: patch.entity,
          document: credit.entityId,
          describe: credit.describe,
        })
      : null;
  if (hasTimeCorrections(authored, patch.entity))
    return credit
      ? addCredit()
      : refuse(`The time of ${Type} can be corrected already.`);
  const ids = timeCorrectionIds(patch.entity);
  const block = clockOf(operationsOf(authored, patch.entity, 'clockIn')[0]!)!;
  const timeRead = list(authored, 'queries').find(
    (query) =>
      query.lifecycle !== 'retired' &&
      query.queryId ===
        `${patch.entity.split(':')[0]!}:query.${localOf(patch.entity)}_time_entries`,
  );
  const person = labourCostPeople(authored)[0];
  const pick = person && linkTarget(authored, String(person.entityId));
  if (!timeRead || !person || !pick || block.blockId !== ids.blockId)
    return refuse(
      `${Type} has no list of its time, or no record type is linked to sign-ins as workers.`,
    );
  const permissions = list(authored, 'permissions');
  const operations = list(authored, 'operations');
  const composition = recordComposition(authored, host.page, patch.entity);
  const actions = composition.actions as Json[];
  if (
    permissions.some((p) => p.permissionId === ids.permission) ||
    operations.some((o) => o.operationId === ids.operationId) ||
    actions.some((a) => a.actionId === ids.taskId)
  )
    return refuse(
      `${Type} already has a member this change did not create (${ids.operationId}).`,
    );
  if (actions.length + 1 > RECORD_ACTION_DISPLAY_LIMIT)
    return refuse(
      `The ${Type} page already shows ${String(actions.length)} actions; Add time needs 1 more.`,
    );
  permissions.push({
    ...host.update,
    permissionId: ids.permission,
    label: `Correct ${Type} time`,
    byNameOnly: true,
  });
  operations.push({
    kind: 'operationDefinition',
    schemaVersion: 'v6',
    tier: 'o1',
    operationId: ids.operationId,
    label: 'Correct time',
    module: entity.module,
    permission: ref('permissionReference', ids.permission),
    readBack: ref('queryReference', String(host.get.queryId)),
    confirmation: 'none',
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: 'v6',
      capability: ref('capabilityReference', TIME_CAPABILITY),
    },
    timeClock: {
      bindingVersion: TIME_ENTRY_BINDING_VERSION,
      operation: 'correct',
      blockId: ids.blockId,
      entityId: patch.entity,
      recordReadPermission: block.recordReadPermission,
      timeReadPermission: (timeRead.permission as Json).targetId,
      workerEntityId: person.entityId,
      ...(block.day === true && { day: true }),
    },
  });
  authored.operationRoleNarrowings = [
    ...((authored.operationRoleNarrowings ?? []) as Json[]),
    { operationId: ids.operationId, roleKey: OWNER_SEAT_ROLE },
  ];
  const from = (inputId: string) => ({ source: 'input', inputId });
  const input = (
    inputId: string,
    label: string,
    orderKey: number,
    more: Json,
  ) => ({ inputId, label, orderKey, required: true, ...more });
  actions.push({
    actionId: ids.taskId,
    label: 'Add time',
    description:
      'Add time that nobody clocked, with a reason. It counts like clocked time and is marked as added.',
    orderKey: nextOrder(actions),
    conditions: [],
    inputs: [
      input(ids.inputs.person, 'Person', 1, {
        type: 'reference',
        query: ref('queryReference', pick.queryId),
        labelField: ref('fieldReference', pick.fieldId),
      }),
      input(ids.inputs.from, 'From', 2, { type: 'instant' }),
      input(ids.inputs.to, 'To', 3, { type: 'instant' }),
      input(ids.inputs.reason, 'Reason', 4, { type: 'text' }),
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
            path: ['arguments', 'act'],
            value: { source: 'literal', value: 'add' },
          },
          {
            path: ['arguments', 'workerRecordId'],
            value: from(ids.inputs.person),
          },
          { path: ['arguments', 'startedAt'], value: from(ids.inputs.from) },
          { path: ['arguments', 'endedAt'], value: from(ids.inputs.to) },
          { path: ['arguments', 'reason'], value: from(ids.inputs.reason) },
        ],
      },
    ],
  });
  placeEngineButtons(authored, patch.entity, [
    { action: 'correctTime' },
    { action: 'removeTime' },
  ]);
  return addCredit();
}
