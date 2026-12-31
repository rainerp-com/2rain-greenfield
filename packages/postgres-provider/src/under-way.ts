/**
 * UPGRADE-REPAIR-1: what is under way in a part of the design that nobody could
 * end any more without it, in words: how many, who ends it, and where. It is
 * counted in the database (`under_way`, 0447), before the storage of a go-live
 * is changed and once more inside it. It knows nothing of why the part goes.
 */
export type CountedSort = 'clock' | 'out' | 'held' | 'approval';

const many = (count: number, one: string, more: string) =>
  `${String(count)} ${count === 1 ? one : more}`;
const named = (label: string | undefined, before = ' of ') =>
  label ? `${before}“${label}”` : '';

const WORDS: Readonly<
  Record<
    CountedSort,
    {
      readonly now: (count: number, label: string | undefined) => string;
      readonly end: string;
    }
  >
> = Object.freeze({
  clock: {
    now: (count, label) =>
      `${many(count, 'person is', 'people are')} on the clock${named(label)} now`,
    end: 'and could not clock out any more. They clock out first, or somebody who may correct time ends it for them on the record.',
  },
  out: {
    now: (count, label) =>
      `${many(count, 'booking', 'bookings')}${named(label)} ${count === 1 ? 'is' : 'are'} out`,
    end: 'and could not be taken back any more. Take them back first, on the record that holds them.',
  },
  held: {
    now: (count, label) =>
      `${many(count, 'booking', 'bookings')}${named(label)} ${count === 1 ? 'is' : 'are'} still to come`,
    end: 'and could not be called off any more. Cancel them first, on the record that holds them, or keep this and change it to fit.',
  },
  approval: {
    now: (count, label) =>
      `${many(count, 'record waits', 'records wait')} for a yes${named(label, ' to ')}`,
    end: 'and nobody could answer any more. Whoever may approve it answers first, on the page Approvals.',
  },
});

export const underWayWords = (
  sort: CountedSort,
  count: number,
  label?: string,
): string => `${WORDS[sort].now(count, label)}, ${WORDS[sort].end}`;
