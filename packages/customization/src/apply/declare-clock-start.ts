import {
  clockStartHosts,
  CLOCK_START_SENTENCES,
  clockStartProblem,
  dayStartOf,
} from '../../../canonical-model/src/clock-starts.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * CLOCKS-1: writes how a clock starts on the type's own Clock in (and, for the
 * day, what End the day does), or takes it off; without a choice both
 * operations are as they were before.
 */
export function applyClockStart(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareClockStart' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_CLOCK_START_INVALID', sentence);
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
  const operation = (command: string) =>
    list(authored, 'operations').find((candidate) => {
      const clock = candidate.timeClock as Json | undefined;
      return (
        candidate.lifecycle !== 'retired' &&
        clock?.operation === command &&
        clock.entityId === patch.entity
      );
    });
  const clockIn = operation('clockIn');
  const clockOut = operation('clockOut');
  if (!clockIn || !clockOut)
    return refuse(`${type} has no time entries. Add Time entries to it first.`);
  const { named, startsWithJob, ...start } = clockIn.timeClock as Json;
  const { jobAtEnd, ...end } = clockOut.timeClock as Json;
  const was = JSON.stringify([named, startsWithJob, jobAtEnd]);
  if (patch.wordsField === undefined) {
    if (patch.jobAtEnd !== undefined)
      return refuse('Choose the field that takes the person and the day.');
    if (!named && !startsWithJob)
      return refuse(`${type} has no such choice to take off.`);
    clockIn.timeClock = start;
    clockOut.timeClock = end;
    return null;
  }
  const host = clockStartHosts(authored).find(
    (one) => one.entityId === patch.entity,
  );
  if (!host)
    return refuse(
      start.day ? CLOCK_START_SENTENCES.day : CLOCK_START_SENTENCES.work(type),
    );
  if (!host.fields.some((field) => field.id === patch.wordsField))
    return refuse(
      `Choose one text field of ${type}: ${host.fields.map((f) => f.label).join(', ')}.`,
    );
  if ((host.sort === 'day') !== (patch.jobAtEnd !== undefined))
    return refuse(
      host.sort === 'day'
        ? 'Say what End the day does with a clock that still runs on a job: end it too, or ask first.'
        : `Only the day has something to say about its end; ${type} is work of a ${host.parent!.label}.`,
    );
  const other = dayStartOf(authored);
  if (host.sort === 'day' && other && other.clock.entityId !== patch.entity)
    return refuse(CLOCK_START_SENTENCES.one);
  const { createOperationId } = host;
  const next = host.parent
    ? {
        named: {
          relationId: host.parent.relationId,
          parentEntityId: host.parent.entityId,
          textFieldId: patch.wordsField,
          createOperationId,
        },
      }
    : { startsWithJob: { nameFieldId: patch.wordsField, createOperationId } };
  const now = next as Json;
  if (JSON.stringify([now.named, now.startsWithJob, patch.jobAtEnd]) === was)
    return refuse(`${type} has this choice already.`);
  clockIn.timeClock = { ...start, ...next };
  if (patch.jobAtEnd) clockOut.timeClock = { ...end, jobAtEnd: patch.jobAtEnd };
  const problem = clockStartProblem(authored);
  return problem ? refuse(problem.rule) : null;
}
