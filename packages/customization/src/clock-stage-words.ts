import {
  CLOCK_STAGE_SENTENCES,
  clockInRules,
  clockStageOwners,
  type ClockStageOwner,
} from '../../canonical-model/src/clock-stages.js';

/**
 * CLOCK-FIX-1: what the author and the approver read of a change to where a
 * clock may start, and of a new stage that such a rule leaves out.
 */
export function clockStageChangeSentences(from: unknown, to: unknown) {
  const out: string[] = [];
  const before = new Map(
    clockInRules(from).map((one) => [one.entityId, one.rules] as const),
  );
  for (const { entityId, rules } of clockInRules(to)) {
    const was = before.get(entityId) ?? [];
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

const labelOf = (design: unknown, entityId: string) =>
  String(
    (
      (design as { entities?: readonly Record<string, unknown>[] }).entities ??
      []
    ).find((e) => e.entityId === entityId)?.label ?? entityId,
  );
