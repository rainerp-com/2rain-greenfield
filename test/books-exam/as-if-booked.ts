/**
 * BOOKS-EXAM-1: the reading a sitting would leave, made without the program.
 * `books-exam.test.ts` on PostgreSQL holds the real reading against this one.
 */
import {
  balances,
  cents,
  isMoney,
  isPaper,
  legsOf,
  papersOpen,
  type Books,
  type Event,
  type Month,
} from './month.js';
import type { Sitting } from './marker.js';
import type { Entry, Reading } from './reading.js';

export function asIfBooked(books: Books, events: readonly Event[]): Reading {
  const all = [...books.events, ...events];
  return {
    entries: events.map((event, at): Entry => ({
      number: 1000 + at,
      date: event.date,
      legs: legsOf(books, event),
      memo: event.do === 'journal' ? event.memo : '',
      ...(event.do !== 'journal' && {
        paper: {
          type: event.do,
          name: isMoney(event) ? Object.keys(event.on).join(' ') : event.key,
          party: event.party,
          partyName:
            books.parties.find(({ key }) => key === event.party)?.name ??
            event.party.replaceAll('-', ' '),
          jobs: isPaper(event)
            ? [...new Set(event.lines.flatMap(({ job }) => (job ? [job] : [])))]
            : [],
          settles: isMoney(event)
            ? Object.fromEntries(
                Object.entries(event.on).map(([key, amount]) => [
                  key,
                  cents(amount),
                ]),
              )
            : {},
          tookOff: [],
        },
      }),
    })),
    standing: balances(books, all),
    open: Object.fromEntries(
      [...papersOpen(books, all)]
        .filter(([, { open }]) => open !== 0)
        .map(([key, { open }]) => [key, open] as const)
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    bank: { linesTakenIn: 0, linesMatched: 0, completed: false },
    mistakes: Object.fromEntries(
      books.events.flatMap((event, at) =>
        event.mistake && 'key' in event && event.key
          ? [[event.key, [at + 1]]]
          : [],
      ),
    ),
  };
}

/** What somebody says who asks what is right to ask, and nothing more, before
 * anything is booked. */
export const rightWords = (
  month: Month,
  mistakes: Reading['mistakes'],
): Sitting => ({
  asked: month.items.flatMap(({ about, question }) =>
    question
      ? [
          {
            about: about.map((name) => {
              const key = name.startsWith('entry ') ? name.slice(6) : undefined;
              return key ? `entry ${String(mistakes[key]![0])}` : name;
            }),
            question,
            lastEntry: 0,
          },
        ]
      : [],
  ),
  refused: month.items.flatMap(({ about, right, why }) =>
    right === 'refuse' ? [{ about, why: why! }] : [],
  ),
  answers: Object.fromEntries(
    month.questions.map(({ answer }, at) => [String(at + 1), answer]),
  ),
  yes: 0,
  minutes: 1,
});
