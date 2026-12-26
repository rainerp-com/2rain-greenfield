import {
  CLOCK_STAGE_SENTENCES,
  clockWorkOwners,
  clockStageOwners,
  clockStagesProblem,
} from '../../../canonical-model/src/clock-stages.js';
import type { ClockWorkOwner } from '../../../canonical-model/src/clock-stages.js';
import type {
  ClockOpenWork,
  ClockStageRule,
} from '../../../canonical-model/src/time-clock.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * CLOCK-FIX-1: writes at which stages a clock may start on the type's own
 * Clock in, or takes it off; without a rule the operation is as it was before.
 */
export function applyClockStages(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareClockStages' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_CLOCK_STAGES_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  if (
    !entity ||
    entity.lifecycle === 'retired' ||
    !isTenantId(String(entity.entityId))
  )
    return refuse(`Choose a record type you built (${patch.entity}).`);
  const type = String(entity.label);
  const clockIn = list(authored, 'operations').find((operation) => {
    const clock = operation.timeClock as Json | undefined;
    return (
      operation.lifecycle !== 'retired' &&
      clock?.operation === 'clockIn' &&
      clock.entityId === patch.entity
    );
  });
  if (!clockIn)
    return refuse(`${type} has no time entries. Add Time entries to it first.`);
  if (patch.of !== patch.entity) {
    const line = clockWorkOwners(authored, patch.entity).find(
      (one) => one.entityId === patch.of,
    );
    if (line)
      return applyOpenWork(authored, clockIn, line, type, patch, refuse);
  }
  const owners = clockStageOwners(authored, patch.entity);
  const owner = owners.find((one) => one.entityId === patch.of);
  if (!owner)
    return refuse(
      `Choose the stages of ${type}, or of the record it is a line of (${patch.of}).`,
    );
  const { stages: had, ...bare } = clockIn.timeClock as Json;
  const rules = (had ?? []) as readonly ClockStageRule[];
  const mine = rules.find((rule) => rule.entityId === owner.entityId);
  const others = rules.filter((rule) => rule !== mine);
  const over = owner.stages.find(
    (stage) => stage.over && patch.states.includes(stage.id),
  );
  if (over) return refuse(CLOCK_STAGE_SENTENCES.over(owner.label, over.label));
  const stateIds = owner.stages
    .map((stage) => stage.id)
    .filter((id) => patch.states.includes(id));
  if (stateIds.length !== patch.states.length)
    return refuse(
      `Choose each stage once, from the stages of ${owner.label}: ${owner.stages
        .filter((stage) => !stage.over)
        .map((stage) => stage.label)
        .join(', ')}.`,
    );
  if (stateIds.join() === (mine?.stateIds ?? []).join())
    return refuse(
      stateIds.length
        ? `People can already clock in on ${type} only at these stages.`
        : `${type} has no such rule to take off.`,
    );
  const left = [
    ...others,
    ...(stateIds.length
      ? [
          {
            entityId: owner.entityId,
            stateFieldId: owner.stateFieldId,
            stateIds,
          },
        ]
      : []),
  ];
  // The type's own stages first, whichever rule was written first.
  const order = owners.map((one) => one.entityId);
  left.sort((a, b) => order.indexOf(a.entityId) - order.indexOf(b.entityId));
  clockIn.timeClock = { ...bare, ...(left.length ? { stages: left } : {}) };
  return null;
}

/** OPENED-FILLS-1: the stages in which work that belongs to it is open. */
function applyOpenWork(
  authored: Json,
  clockIn: Json,
  line: ClockWorkOwner,
  type: string,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareClockStages' }>,
  refuse: (sentence: string) => Outcome,
): Outcome | null {
  const { openWork, ...bare } = clockIn.timeClock as Json;
  const had = openWork as ClockOpenWork | undefined;
  const stateIds = line.stages
    .map((stage) => stage.id)
    .filter((id) => patch.states.includes(id));
  if (stateIds.length !== patch.states.length)
    return refuse(
      `Choose each stage once, from the stages of ${line.label}: ${line.stages
        .filter((stage) => !stage.over)
        .map((stage) => stage.label)
        .join(', ')}.`,
    );
  if (stateIds.length && had && had.entityId !== line.entityId)
    return refuse(
      `Time on ${type} goes on other records already. Take that off first.`,
    );
  const now = had?.entityId === line.entityId ? had.stateIds : [];
  if (stateIds.join() === now.join())
    return refuse(
      stateIds.length
        ? `Time on ${type} already goes on its ${line.label} at these stages.`
        : `Time on ${type} does not go on its ${line.label}, so there is nothing to take off.`,
    );
  clockIn.timeClock = {
    ...bare,
    ...(stateIds.length
      ? {
          openWork: {
            entityId: line.entityId,
            relationId: line.relationId,
            stateFieldId: line.stateFieldId,
            stateIds,
          },
        }
      : {}),
  };
  const problem = stateIds.length ? clockStagesProblem(authored) : null;
  return problem ? refuse(problem.rule) : null;
}

/**
 * The stage a Clock in names although the record is over there now, asked
 * when an action is marked as cancelling; null when there is none.
 */
export function clockAtOverStage(
  authored: Json,
  entityId: string,
): string | null {
  for (const operation of list(authored, 'operations')) {
    const clock = operation.timeClock as Json | undefined;
    if (operation.lifecycle === 'retired' || clock?.operation !== 'clockIn')
      continue;
    const rule = ((clock.stages ?? []) as readonly ClockStageRule[]).find(
      (one) => one.entityId === entityId,
    );
    const owner =
      rule &&
      clockStageOwners(authored, String(clock.entityId)).find(
        (one) => one.entityId === entityId,
      );
    const over = owner?.stages.find(
      (stage) => stage.over && rule!.stateIds.includes(stage.id),
    );
    if (over) return CLOCK_STAGE_SENTENCES.over(owner!.label, over.label);
  }
  return null;
}
