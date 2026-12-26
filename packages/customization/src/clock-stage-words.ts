import {
  CLOCK_STAGE_SENTENCES,
  clockInRules,
  clockWorkOwners,
  clockStageOwners,
  type ClockStageOwner,
} from '../../canonical-model/src/clock-stages.js';
import type { ClockOpenWork } from '../../canonical-model/src/time-clock.js';

/**
 * CLOCK-FIX-1: what the author and the approver read of a change to where a
 * clock may start, and of a new stage that such a rule leaves out.
 */
export function clockStageChangeSentences(from: unknown, to: unknown) {
  const out: string[] = [];
  const before = new Map(
    clockInRules(from).map((one) => [one.entityId, one] as const),
  );
  for (const { entityId, rules, openWork } of clockInRules(to)) {
    const was = before.get(entityId)?.rules ?? [];
    out.push(
      ...openWorkSentences(
        to,
        entityId,
        before.get(entityId)?.openWork,
        openWork,
      ),
    );
    const owners = clockStageOwners(to, entityId);
    const self = labelOf(to, entityId);
    const words = (owner: ClockStageOwner) =>
      owner.entityId === entityId ? null : self;
    for (const owner of owners) {
      const now = rules.find((rule) => rule.entityId === owner.entityId);
      const old = was.find((rule) => rule.entityId === owner.entityId);
      if (!now && !old) continue;
      if (!now) {
        out.push(
          words(owner) === null
            ? `People can clock in on ${self} at every stage again at which its work is not over.`
            : `People can clock in on ${self} at every stage of its ${owner.label} again at which the work is not over.`,
        );
        continue;
      }
      if (now.stateIds.join() !== old?.stateIds.join()) {
        out.push(
          CLOCK_STAGE_SENTENCES.only(
            owner.label,
            words(owner),
            owner.stages
              .filter((stage) => now.stateIds.includes(stage.id))
              .map((stage) => stage.label),
          ),
          'Clock out is always possible. A clock that is running when the record moves on keeps running until its person stops it.',
        );
        continue;
      }
      const known = new Set(
        clockStageOwners(from, entityId)
          .find((one) => one.entityId === owner.entityId)
          ?.stages.map((stage) => stage.id),
      );
      const added = owner.stages.filter(
        (stage) => !known.has(stage.id) && !stage.over,
      );
      if (added.length)
        out.push(
          `People cannot clock in on ${self} at the new ${added.length === 1 ? 'stage' : 'stages'} ${added.map((stage) => stage.label).join(', ')} of ${owner.label}: only chosen stages let a clock start.`,
        );
    }
  }
  return out;
}

/** OPENED-FILLS-1: time goes on what belongs to a record while one is open. */
function openWorkSentences(
  to: unknown,
  entityId: string,
  was: ClockOpenWork | undefined,
  now: ClockOpenWork | undefined,
): string[] {
  if (JSON.stringify(was) === JSON.stringify(now)) return [];
  const self = labelOf(to, entityId);
  if (!now)
    return [
      `People can clock in on ${self} again also while one of its ${labelOf(to, was!.entityId)} is open.`,
    ];
  const line = labelOf(to, now.entityId);
  const stages = clockWorkOwners(to, entityId)
    .find((one) => one.entityId === now.entityId)
    ?.stages.filter((stage) => now.stateIds.includes(stage.id))
    .map((stage) => stage.label);
  return [
    CLOCK_STAGE_SENTENCES.openWork(self, line, stages ?? now.stateIds),
    `Time clocked on ${line} is not time of the ${self} itself: the pay rates of the ${self} do not cost it, and what bills the time of the ${self} does not bill it. A clock that already runs on a ${self} goes on until its person stops it, and “Correct time” asks nothing. A work plan of ${self} counts time on ${line} as begun, for whoever may see it, and does not take its hours off.`,
  ];
}

const labelOf = (design: unknown, entityId: string) =>
  String(
    (
      (design as { entities?: readonly Record<string, unknown>[] }).entities ??
      []
    ).find((e) => e.entityId === entityId)?.label ?? entityId,
  );
