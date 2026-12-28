import {
  clockAskFields,
  clockAsksOf,
  plannedHoursFields,
  secondsAsHours,
} from '../../canonical-model/src/clock-asks.js';
import { clockOperations } from '../../canonical-model/src/clock-starts.js';

const PERIOD = {
  week: 'a week',
  twoWeeks: 'two weeks',
  month: 'a month',
} as const;

/** TIME-RULES-1: what the author and the approver read of what a clock asks. */
export function clockAsksChangeSentences(from: unknown, to: unknown): string[] {
  const types = new Set(
    [from, to].flatMap((design) =>
      clockOperations(design).map(({ clock }) => clock.entityId),
    ),
  );
  return [...types].flatMap((entityId) => {
    const was = clockAsksOf(from, entityId);
    const now = clockAsksOf(to, entityId);
    if (JSON.stringify(was) === JSON.stringify(now)) return [];
    const type = String(
      (
        (to as { entities?: readonly Record<string, unknown>[] }).entities ?? []
      ).find((one) => one.entityId === entityId)?.label ?? entityId,
    );
    const out: string[] = [];
    const same = (part: 'atEnd' | 'breaks' | 'late' | 'over' | 'approve') =>
      JSON.stringify(was?.[part]) === JSON.stringify(now?.[part]);
    if (!same('atEnd')) {
      const labels = (now?.atEnd ?? []).map(
        ({ fieldId, kind }) =>
          `${clockAskFields(to, entityId).find(({ id }) => id === fieldId)?.label ?? fieldId}${kind === 'photo' ? ' (a picture, added on the record while the clock runs)' : ''}`,
      );
      out.push(
        labels.length
          ? `Before a clock on ${type} ends, its person answers: ${labels.join(', ')}. Left empty, the clock runs on and the page says what is missing. The answer is kept with the time, not on the record. A clock that somebody else ends, or whose person may no longer open the record or cannot add a picture there, is marked “To be filled in”.`
          : `A clock on ${type} ends without asking anything. What was answered so far stays readable.`,
      );
    }
    if (!same('breaks')) {
      const { name = 'Break', pressed, rule } = now?.breaks ?? {};
      out.push(
        ...(now?.breaks
          ? [
              ...(pressed
                ? [
                    `People start and end a break (“${name}”) themselves while their clock on ${type} runs.`,
                  ]
                : []),
              ...(rule
                ? [
                    `From each clocked time on ${type} that ran longer than ${secondsAsHours(rule.afterSeconds)} hours, ${secondsAsHours(rule.offSeconds)} hours are taken off as “${name}”. Each clocked time counts by itself: several short ones of one day are not put together.`,
                  ]
                : []),
              ...(pressed && rule
                ? ['The longer of the two breaks counts, never both.']
                : []),
              'A break is not in the hours, not in the cost and not on a bill; the time says how long it was. Whoever may correct time can count it again, with a reason. Time that has ended keeps the rule it ended under, also when somebody corrects it later: this changes none of it.',
            ]
          : [
              `No break is taken off clocked time on ${type} any more. What was taken off before stays off, also when somebody corrects that time later. Whoever is on a break now can still end it.`,
            ]),
      );
    }
    if (!same('late'))
      out.push(
        now?.late
          ? `When the first clock of a person’s day on ${type} starts later than ${now.late.after}, they are asked: “${now.late.words}” It does not stop the work; without an answer the time says so.`
          : `Nobody is asked any more why a clock on ${type} started late.`,
      );
    if (!same('over'))
      out.push(
        now?.over
          ? `When the hours of a ${type} pass its ${plannedHoursFields(to, entityId).find(({ id }) => id === now.over!.fieldId)?.label ?? now.over.fieldId}, whoever clocks out then is asked: “${now.over.words}” It does not stop the work; without an answer the time says so.`
          : `Nobody is asked any more why a ${type} takes longer than planned.`,
      );
    if (!same('approve'))
      out.push(
        now?.approve
          ? `Whoever may correct time on ${type} can approve the hours of ${PERIOD[now.approve.every]} once it is over, counted from ${now.approve.from}. After that nothing of those hours is added, changed or removed, and the refusal says who approved them and when. Taking an approval back needs a reason and stays readable. It gives nobody a new right.`
          : `Hours on ${type} are no longer approved. What was approved stays closed until the approval is taken back.`,
      );
    return out;
  });
}
