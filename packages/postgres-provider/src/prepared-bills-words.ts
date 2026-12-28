/**
 * REPEAT-BILL-1: what a person reads of a prepared draft: its period, why it is
 * there now, by whom and for which price rule, and what to know before it is
 * issued. This file only words; `prepared-source-read.ts` puts them in a list.
 */
import { reading } from '../../canonical-model/src/billing-refusals.js';
import type { PreparedCharge, PreparedDraft } from './prepared-bills.js';

/** "1 Jan to 1 Feb", the days as the price rule counts them. */
export function periodWords(charge: PreparedCharge, zone: string): string {
  const day = reading(zone);
  return `${day(charge.from)} to ${day(charge.to)}`;
}

/** Why it stands here now: from what is stored, never worked out again. */
export function whyNow(draft: PreparedDraft): string {
  const day = reading(draft.zone);
  const said = new Set(
    draft.charges
      .filter((charge) => charge.prepared)
      .map(({ from, to, earnedThrough, draftedAt, billed }) =>
        // Earned well before its period ends: the price of all of it was reached.
        earnedThrough !== null &&
        Date.parse(earnedThrough) < Date.parse(to) - 2 * DAY
          ? `The price of its whole period was reached on ${day(`${earnedThrough}T12:00:00Z`)}.`
          : Date.parse(to) <= Date.parse(draftedAt)
            ? `Its period ended on ${day(to)}.`
            : billed === 'start'
              ? `Its period began on ${day(from)} and is billed at its start.`
              : // CLOSED-WORDS-1: what the price rule says, never guessed.
                billed === 'end'
                ? `Its period ends on ${day(to)} and is billed at its end.`
                : `Its period is ${day(from)} to ${day(to)}.`,
      ),
  );
  return [...said].join(' ');
}
const DAY = 86_400_000;

/** Who made it, for a person who opens it: the system, for which rule and in
 * whose name. */
export function madeByWords(draft: PreparedDraft): string {
  const rules = [
    ...new Set(draft.charges.filter((c) => c.prepared).map((c) => c.rule)),
  ];
  const on = reading(draft.zone)(draft.draftedAt);
  const which = `${rules.length === 1 ? 'price rule' : 'price rules'} ${rules.map((rule) => `“${rule}”`).join(' and ')}`;
  const who = draft.person ?? 'a person without a staff name';
  return (
    (draft.byRun
      ? `Prepared by the system on ${on} for ${which}, in the name of ${who}.`
      : `Prepared by the system on ${on} for ${which}, when ${who} pressed “Prepare what is due”.`) +
    (draft.charges.some((charge) => !charge.prepared)
      ? ' A person added charges to it.'
      : '')
  );
}

/** What a person must know before they tick it: it changed, or its record did. */
export const changedWords = (
  draft: Pick<PreparedDraft, 'changed' | 'stale' | 'chargedAgain'>,
): readonly string[] => [
  ...(draft.chargedAgain ? [draft.chargedAgain] : []),
  ...(draft.changed
    ? [
        'A person changed it since: the review shows its figures as they are now, and nothing more is prepared for its record until it is issued.',
      ]
    : []),
  ...(draft.stale
    ? [
        'What it bills changed since it was made, so it cannot be issued as it is. “Prepare what is due” makes it again when it is still owed; if nothing is owed any more, remove the draft.',
      ]
    : []),
];

/** Why it cannot be issued yet, or null: the books take a charge only once its
 * time is earned. */
export function notYet(draft: PreparedDraft, today: string): string | null {
  const last = draft.charges
    .flatMap((charge) => charge.earnedThrough ?? [])
    .sort()
    .at(-1);
  return last !== undefined && last > today
    ? `The books take it only once its period has been earned: it can be issued from ${last} on, dated that day or later.`
    : null;
}
