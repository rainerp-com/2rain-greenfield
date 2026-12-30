/**
 * SAY-ENTRY-1: "the same every month", behind the catalogue. What is kept, when
 * a month stands ready and how its draft is made are those of BOOKS-MONTH-1 and
 * JOURNAL-READY-1 (`repeating-journals.ts`): this half reads the journal, says
 * what is set up, and puts it once.
 */
import {
  dayInMonth,
  monthOf,
  monthsOn,
  monthWords,
  repeatDayWords,
  repeatDebit,
  repeatRefusalWords,
  repeatTrouble,
} from '../../canonical-model/src/monthly-books.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import { approvalFieldWords } from '../../runtime/src/approval-card.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { Pool, PoolClient } from 'pg';

import { withActReceipt } from './act-receipt.js';
import type { repeatingJournals } from './repeating-journals.js';
import type { StepEngine, StepRefused, StepThing } from './step-engines.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';

const MOST_MONTHS = 120;
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const amountOf = (amount: string) =>
  moneyText(
    amount.includes('.') ? amount.replace(/\.(\d)$/u, '.$10') : `${amount}.00`,
  );

/** The months and the day two days say, or what is wrong with them. The 31st
 * stays the 31st where the first month is a shorter one. */
export function repeatedMonths(
  journalDay: string,
  first: string,
  last: string,
):
  | { readonly from: string; readonly until: string; readonly day: number }
  | { readonly problem: string; readonly at: 'first' | 'last' } {
  const from = monthOf(first);
  const own = Number(journalDay.slice(8, 10));
  const day =
    first === dayInMonth(from, 31) && first === dayInMonth(from, own)
      ? own
      : Number(first.slice(8, 10));
  const until =
    dayInMonth(monthOf(last), day) <= last
      ? monthOf(last)
      : monthsOn(monthOf(last), -1);
  if (until < from)
    return {
      at: 'last',
      problem: `No day it repeats on lies between ${repeatDayWords(first)} and ${repeatDayWords(last)}. Name a later last day.`,
    };
  if (until >= monthsOn(from, MOST_MONTHS))
    return {
      at: 'last',
      problem: `It repeats for at most ${String(MOST_MONTHS)} months at a time. Name an earlier last day.`,
    };
  return { from, until, day };
}

export function journalRepeatEngine(options: {
  readonly repeats: Pick<
    ReturnType<typeof repeatingJournals>,
    'read' | 'journal' | 'put' | 'beside'
  >;
  readonly pool: Pool;
  readonly actorIssuer: TrustedActorEnvelopeIssuer;
}): StepEngine {
  const { repeats } = options;
  const setUp = async (view: RequestRuntimeView, company: string) => {
    const all = await repeats.read(view, company);
    return all === 'withheld' ? null : all;
  };
  const here = async (view: RequestRuntimeView, thing: StepThing) =>
    thing.recordId &&
    thing.company &&
    (await repeats.beside(view))?.entityId === thing.entityId
      ? { company: thing.company, recordId: thing.recordId }
      : null;
  const idOf = (requestKey: string) => openedRecordKey(requestKey, 'repeat');
  const saysOf = (from: string, until: string) =>
    `It stands ready again each month from ${monthWords(from)} to ${monthWords(until)}.`;
  return Object.freeze({
    kind: 'repeat',
    may: async (view: RequestRuntimeView, thing: StepThing) => {
      const at = await here(view, thing);
      return at !== null && (await setUp(view, at.company)) !== null;
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ) => {
      const at = await here(view, thing);
      const mine =
        at &&
        (await setUp(view, at.company))?.repeats.find(
          ({ repeatId }) => repeatId === idOf(requestKey),
        );
      const first = mine?.versions.find(({ version }) => version === 1);
      return first
        ? { kind: 'done' as const, says: [saysOf(first.from, first.until!)] }
        : null;
    },
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      { first, last, prepared }: Readonly<Record<string, string>>,
      { filled }: Parameters<StepEngine['read']>[3],
    ): ReturnType<StepEngine['read']> {
      const at = await here(view, thing);
      if (!at) return refused('unavailable');
      const all = await setUp(view, at.company);
      const found =
        all && (await repeats.journal(view, at.company, at.recordId));
      if (!all || !found) return refused('notAllowed');
      if (found.opening)
        return refused(
          'refused',
          'An opening journal belongs to the day before the books start, so it cannot repeat.',
        );
      const { journal, date } = found;
      if (journal.lines.length < 2)
        return refused(
          'refused',
          'Give the journal its lines first: at least one debit and one credit.',
        );
      const already = all.repeats.find(
        ({ source, months }) =>
          source === at.recordId ||
          months.some(({ draftId }) => draftId === at.recordId),
      );
      if (already)
        return refused(
          'already',
          'This journal is set up to repeat already. Change or stop that on the page “Journals that repeat”. Nothing was set up now.',
        );
      const next = monthsOn(monthOf(date), 1);
      const starts = { first: dayInMonth(next, Number(date.slice(8, 10))) };
      if (!filled || !first || !last)
        return {
          kind: 'ask',
          parts: [],
          starts,
          hints: [`The journal is dated ${repeatDayWords(date)}.`],
          problem: null,
        };
      const months = repeatedMonths(date, first, last);
      if ('problem' in months)
        return {
          kind: 'ask',
          parts: [],
          starts,
          problem: months.problem,
          problemAt: months.at,
        };
      const trouble = repeatTrouble(journal, []);
      if (trouble)
        return refused('refused', repeatRefusalWords(new Error(trouble))!);
      const byRun = prepared === 'yes';
      const total = repeatDebit(journal);
      const agreed = {
        journal: at.recordId,
        ...months,
        byRun,
        lines: journal,
      };
      const side = (one: 'D' | 'C', line: (typeof journal.lines)[number]) =>
        line.side === one ? amountOf(line.amount) : '';
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              { label: 'First', value: dayInMonth(months.from, months.day) },
              { label: 'Last', value: dayInMonth(months.until, months.day) },
              ...(journal.memo ? [{ label: 'Memo', value: journal.memo }] : []),
            ],
          },
          {
            kind: 'table',
            title: 'What stands ready each month',
            columns: [
              { label: 'Account' },
              { label: `Debit ${journal.currency}`, figures: true },
              { label: `Credit ${journal.currency}`, figures: true },
            ],
            rows: journal.lines.map((line) => [
              line.account,
              side('D', line),
              side('C', line),
            ]),
          },
          {
            kind: 'follows',
            sentences: [
              `${saysOf(months.from, months.until)} Then it ends.`,
              byRun
                ? 'The daily run makes each draft on its day, as long as you may make it yourself. A person marks it ready and posts it.'
                : 'A person makes each draft by a press, marks it ready and posts it.',
              'Nothing is posted by this.',
              ...(found.reverses
                ? [
                    'This journal is reversed on a later day. The repeated ones are not.',
                  ]
                : []),
              ...(found.leftOut.length
                ? [
                    `Not copied, so fill it in on each draft: ${found.leftOut.map(approvalFieldWords(view)).join(', ')}.`,
                  ]
                : []),
            ],
          },
        ],
        agreed,
        money: { currency: journal.currency, total },
        // The ledger takes the key of the journal itself, last.
        locks: null,
        run: async ({ requestKey, byAi }) => {
          const put = (
            within?: <T>(
              work: (client: PoolClient) => Promise<T>,
            ) => Promise<T>,
          ) =>
            repeats.put(
              view,
              at.company,
              {
                repeatId: idOf(requestKey),
                expected: 0,
                source: at.recordId,
                ...months,
                journal,
                byRun,
              },
              within,
            );
          try {
            // The ledger leaves no receipt of it. What the assistant did has
            // one all the same, in the same transaction, which its proof ties.
            const no = byAi
              ? await withActReceipt(
                  options,
                  view,
                  {
                    ...{ kind: 'repeat', company: at.company, people: 0 },
                    about: { entityId: thing.entityId!, recordId: at.recordId },
                    ...{ key: requestKey, agreed, byAi: true },
                  },
                  async (client) =>
                    (await put((work) => work(client))) === 'withheld'
                      ? refused('notAllowed')
                      : null,
                )
              : (await put()) === 'withheld'
                ? refused('notAllowed')
                : null;
            if (no) return no;
          } catch (error) {
            if ((error as Error).message === 'ledger.repeatTwice')
              return refused('already');
            const words = repeatRefusalWords(error);
            if (words) return refused('refused', words);
            throw error;
          }
          return { kind: 'done', says: [saysOf(months.from, months.until)] };
        },
      };
    },
  } satisfies StepEngine);
}
