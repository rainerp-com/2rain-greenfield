import {
  costFields,
  finishOf,
  GATHERED_COST_ACTS,
  GATHERED_COST_CAPABILITIES,
  GATHERED_COST_SENTENCES,
  GATHERED_COST_VERSION,
  type GatheredLine,
  gatheredCostOperation,
  gatheredLinesOf,
  gatheredLinesProblem,
  PARTS_LINE,
} from '../../../canonical-model/src/gathered-cost.js';
import { rateAsksOf } from '../../../canonical-model/src/rate-asks.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { copyEngineButtons } from './engine-buttons.js';
import { type Json, type Outcome, list, localOf, refusal } from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'declareCostLines' }>;
/** What the hours are called while a company gives them no name. */
export const HOURS_LABEL = 'Hours';
const active = (row: Json) => row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});

/** The record types whose finish may name cost lines, and what each can name. */
export function costLineHosts(authored: Readonly<Json>) {
  return list(authored, 'entities').flatMap((entity) => {
    const entityId = String(entity.entityId);
    if (!active(entity) || !finishOf(authored, entityId)) return [];
    return [
      {
        entityId,
        label: String(entity.label),
        hours: rateAsksOf(authored, entityId) !== null,
        numbers: costFields(authored, entityId),
        now: gatheredLinesOf(authored, entityId),
      },
    ];
  });
}

const at = (entityId: string, kind: string, suffix: string) =>
  `${entityId.split(':')[0]!}:${kind}.${localOf(entityId)}_${suffix}`;

/** The lines a change asks for, each under an ID of its own that stays. */
function linesOf(authored: Json, patch: Patch): GatheredLine[] | string {
  const line = (suffix: string) => at(patch.entity, 'cost_line', suffix);
  const numbers = costFields(authored, patch.entity);
  const own = { hours: line('hours'), perHour: line('per_hour') };
  if (patch.hoursLabel && !patch.hours)
    return 'A name for the hours goes with the hours. Say that they go into the cost, or leave their name empty.';
  const lines: GatheredLine[] = [
    ...(patch.hours
      ? [
          {
            line: own.hours,
            label: patch.hoursLabel ?? HOURS_LABEL,
            kind: 'hours' as const,
          },
        ]
      : []),
    ...(patch.perHour
      ? [
          {
            line: own.perHour,
            label: patch.perHour,
            kind: 'perHour' as const,
          },
        ]
      : []),
  ];
  for (const fieldId of patch.fields ?? []) {
    const field = numbers.find(({ id }) => id === fieldId);
    if (!field)
      return `Choose from the numbers of this record type: ${numbers.map(({ label }) => label).join(', ') || 'it has none yet'}.`;
    lines.push({
      line: line(`field_${fieldId.split('.').at(-1)!}`),
      label: field.label,
      kind: 'field',
      fieldId,
    });
  }
  if ((patch.percent === undefined) !== !patch.percentOf?.length)
    return 'Say both: what the percentage is called, and what it is a percentage of.';
  if (patch.percent && patch.percentOf)
    lines.push({
      line: line('percent'),
      label: patch.percent,
      kind: 'percent',
      of: patch.percentOf.map((of) => (of === 'parts' ? PARTS_LINE : own[of])),
    });
  return lines;
}

/**
 * MADE-COST-1: "What goes into its cost" on a record type that puts what it
 * makes into stock. It names the lines on that finish and, once, writes the two
 * operations of the acts, under the finish's own permission and the type's own
 * right to change a record: no permission is new. Which accounts, how much and
 * since when is each company's own choice, made on a record's page.
 */
export function applyCostLines(authored: Json, patch: Patch): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_COST_LINES_INVALID', sentence);
  const host = costLineHosts(authored).find(
    ({ entityId }) => entityId === patch.entity,
  );
  const finish = finishOf(authored, patch.entity);
  if (!host || !finish)
    return fail(
      `Choose a record type whose goods go into stock at what they cost. (${patch.entity})`,
    );
  const lines = linesOf(authored, patch);
  if (typeof lines === 'string') return fail(lines);
  if (!lines.length)
    return fail(
      `Choose at least one cost that goes into what ${host.label} makes, beside its parts and bills.`,
    );
  const problem = gatheredLinesProblem(authored, patch.entity, lines);
  if (problem) return fail(problem);
  if (JSON.stringify(lines) === JSON.stringify(host.now))
    return fail(`${host.label} gathers exactly these costs already.`);
  const operation = finish.operation as Json;
  const posting = operation.documentPosting as Json;
  operation.documentPosting = {
    ...posting,
    gathers: { ...(posting.gathers as Json), lines },
  };
  const permission = target(operation.permission);
  const update = at(patch.entity, 'permission', 'update');
  const readBack = at(patch.entity, 'query', 'get');
  const permissions = list(authored, 'permissions');
  const resourceOf = (id: string) =>
    target(
      permissions.find((p) => p.permissionId === id && active(p))?.resource,
    );
  const entity = list(authored, 'entities').find(
    ({ entityId }) => entityId === patch.entity,
  )!;
  for (const act of GATHERED_COST_ACTS) {
    if (gatheredCostOperation(authored, patch.entity, act)) continue;
    const capabilityId = GATHERED_COST_CAPABILITIES[act];
    const permissionId = act === 'wait' ? permission : update;
    const operationId = at(patch.entity, 'operation', `cost_${act}`);
    if (
      resourceOf(permissionId) === 'undefined' ||
      list(authored, 'operations').some((o) => o.operationId === operationId)
    )
      return fail(GATHERED_COST_SENTENCES.operation);
    const requirements = list(authored, 'capabilityRequirements');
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
    list(authored, 'operations').push({
      kind: 'operationDefinition',
      schemaVersion: 'v6',
      tier: 'o1',
      operationId,
      label:
        act === 'wait'
          ? 'Put the cost so far on its account'
          : 'Choose how cost is gathered',
      module: entity.module,
      permission: ref('permissionReference', permissionId),
      readBack: ref('queryReference', readBack),
      confirmation: 'humanRequired',
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', capabilityId),
      },
      gatheredCost: {
        bindingVersion: GATHERED_COST_VERSION,
        act,
        entityId: patch.entity,
        finish: String(operation.operationId),
        resource: resourceOf(permissionId),
      },
    });
  }
  copyEngineButtons(authored, patch.buttons);
  return null;
}
