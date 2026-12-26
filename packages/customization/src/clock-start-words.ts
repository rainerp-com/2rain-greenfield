import {
  billsHoursOf,
  clockOperations,
  clockStartHosts,
  NAMED_WORK_CHARGE,
} from '../../canonical-model/src/clock-starts.js';

/** CLOCKS-1: what the author and the approver read of how a clock starts. */
export function clockStartChangeSentences(from: unknown, to: unknown) {
  const choices = (design: unknown) =>
    new Map(
      clockOperations(design).flatMap(({ clock }) => {
        const { named, startsWithJob, entityId } = clock;
        const end = clockOperations(design).find(
          (one) => one.clock.entityId === entityId && one.clock.jobAtEnd,
        )?.clock.jobAtEnd;
        return named || startsWithJob
          ? [[entityId, { named, startsWithJob, end }] as const]
          : [];
      }),
    );
  const before = choices(from);
  const after = choices(to);
  const words = (design: unknown, key: string, idKey: string, id: string) =>
    String(
      (
        (design as Record<string, readonly Record<string, unknown>[]>)[key] ??
        []
      ).find((one) => one[idKey] === id)?.label ?? id,
    );
  const out: string[] = [];
  for (const [entityId, was] of before)
    if (!after.has(entityId))
      out.push(
        was.startsWithJob
          ? 'Clocking in on a job no longer starts the day. People press Start the day themselves, and End the day leaves a clock on a job running. Days that run now go on.'
          : `Clocking in no longer makes a ${words(from, 'entities', 'entityId', entityId)} from what a person types.`,
      );
  for (const [entityId, now] of after) {
    const was = before.get(entityId);
    if (JSON.stringify(was) === JSON.stringify(now)) continue;
    const type = words(to, 'entities', 'entityId', entityId);
    const field = (id: string) => words(to, 'fields', 'fieldId', id);
    if (now.startsWithJob)
      out.push(
        `The first clock a person starts on a job that day also starts their day, at the same minute: a ${type} is made with the person and the day in ${field(now.startsWithJob.nameFieldId)}. While a day runs, or once one was ended that day, no second one starts.`,
        now.end === 'ends'
          ? 'End the day also ends the clock the person still has on a job, at the same moment.'
          : 'End the day asks first when the person still has a clock on a job; with their yes both end at the same moment.',
        `Breaks and the time between two jobs belong to the day and to no job. Who may not add a ${type} or start the day cannot clock in on a job either, and is told so.`,
        'Corrected time stays inside the day: where both clocks began or ended together the day moves with the job, for whoever may correct both; anything else outside the day is refused. A day left running longer than the time rules allow has to be ended before the next clock on a job.',
      );
    if (now.named) {
      const parent = clockStartHosts(to).find(
        (host) => host.entityId === entityId,
      )?.parent?.label;
      out.push(
        `On a ${parent ?? 'record'} a person may type what they do and clock in: a ${type} with that text in ${field(now.named.textFieldId)} is made, and the clock runs on it. It has no price: ${NAMED_WORK_CHARGE[billsHoursOf((to as { documentGenerations?: unknown }).documentGenerations, entityId) ? 'hours' : 'none']}. Who may not add a ${type} cannot do this.`,
      );
    }
  }
  return out;
}
