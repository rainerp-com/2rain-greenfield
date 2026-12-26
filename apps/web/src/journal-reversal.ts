import { companyMomentWords } from '../../../packages/runtime/src/company-time.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

/**
 * SIGNIN-CARE-1: a journal that is to be reversed on a day. From that day a
 * person who may post the journal opens it, reads the exact opposite entry and
 * confirms it, once, unless the staff worker did it first. Until it is in the
 * books it is on Today, on the company's page and on the journal, with why it
 * could not be posted, and the month of that day cannot be closed.
 */
interface Refused {
  /** The try the system made; null when the time is not known. */
  readonly at: string | null;
  /** LOST-SAYS-1: the zone of the journal's company. */
  readonly zone?: string | null;
  readonly why: string;
}
export type JournalReversalPanel =
  | {
      readonly state: 'open';
      readonly operationId: string;
      readonly entryNumber: number;
      readonly reverseOn: string;
      readonly due: boolean;
      /** The staff worker posts reversals here without a press, right now. */
      readonly byItself: boolean;
      readonly refused?: Refused;
    }
  | {
      readonly state: 'posted';
      readonly entryNumber: number;
      readonly reverseOn: string;
      readonly reversalEntryNumber: number;
      readonly byHand: boolean;
      readonly person: string | null;
    };

interface WaitingJournal {
  readonly entryNumber: number;
  readonly reverseOn: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly refused?: Refused;
}
export interface ReversalsWaiting {
  readonly total: number;
  readonly totals: readonly {
    readonly currency: string;
    readonly count: number;
    readonly amount: string;
  }[];
  readonly journals: readonly (WaitingJournal & {
    readonly companyId: string;
    readonly currency: string;
    readonly amount: string;
  })[];
}

export interface JournalReversalsGateway {
  /** The reversal of one journal, for a person who may post it. */
  ofJournal(
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ): Promise<JournalReversalPanel | null>;
  /** Every one overdue, in each company (or the one named) where this person
   * may post journals. */
  waiting(
    view: RequestRuntimeView,
    company?: string,
  ): Promise<ReversalsWaiting>;
  /** What a close through `through` is refused for, for who may read it. */
  due(
    view: RequestRuntimeView,
    company: string,
    through: string,
  ): Promise<{
    readonly total: number;
    readonly journals: readonly WaitingJournal[];
  }>;
}

const refusedWords = ({ at, why, zone }: Refused) =>
  `The system tried to post it${at ? ` on ${companyMomentWords(at, zone ?? null)}` : ''} and could not. ${why}`;

/** What the journal's page says; `press` only once the day has come. */
export function journalReversalWords(reversal: JournalReversalPanel): {
  readonly state: 'due' | 'later' | 'posted';
  readonly sentences: readonly string[];
  readonly press: string | null;
} {
  const entry = `Journal entry ${String(reversal.entryNumber)}`;
  if (reversal.state === 'posted')
    return {
      state: 'posted',
      sentences: [
        `${entry} was reversed on ${reversal.reverseOn} by journal entry ${String(reversal.reversalEntryNumber)}, ${
          reversal.byHand
            ? `confirmed by ${reversal.person ?? 'a person whose name is not kept'}.`
            : `posted by the system, approved by ${reversal.person ?? 'whoever confirmed the journal'} with the journal itself.`
        }`,
      ],
      press: null,
    };
  if (!reversal.due)
    return {
      state: 'later',
      sentences: [
        reversal.byItself
          ? `${entry} is to be reversed on ${reversal.reverseOn}. The system posts the reversal by itself on that day.`
          : `${entry} is to be reversed by hand on ${reversal.reverseOn}. From that day the reversal can be reviewed and confirmed here.`,
      ],
      press: null,
    };
  return {
    state: 'due',
    sentences: [
      `${entry} was to be reversed on ${reversal.reverseOn}, and the reversal is not in the books yet. The books cannot be closed through that day without it.`,
      ...(reversal.refused
        ? [
            refusedWords(reversal.refused),
            'Remove that cause, then review and confirm the reversal here.',
          ]
        : []),
    ],
    press: 'Review the reversal',
  };
}

const CLOSE_REFUSED = /^ledger\.closeReversalDue: \d+$/u;

/** The close was refused, for certain, for a reversal that is not posted. */
export const reversalStopsClose = (failure: unknown): boolean =>
  failure instanceof Error && CLOSE_REFUSED.test(failure.message);

const listed = (journal: WaitingJournal, amount = '') => ({
  entityId: journal.entityId,
  recordId: journal.recordId,
  name: `Journal entry ${String(journal.entryNumber)}`,
  when: `${amount}, to be reversed on ${journal.reverseOn}${journal.refused ? `. ${refusedWords(journal.refused)}` : ''}`,
});

const WAY_OUT =
  'Open each journal, choose Review the reversal and confirm it. This needs a person who may post journals.';

/** Which journals stop the close. Without the read it still says why and what
 * to do. */
export async function closeStoppedWords(
  view: RequestRuntimeView,
  gateway: JournalReversalsGateway | undefined,
  company: string,
  through: unknown,
) {
  const found =
    typeof through === 'string'
      ? await gateway?.due(view, company, through).catch(() => undefined)
      : undefined;
  const journals = (found?.journals ?? []).map((journal) => listed(journal));
  const more = journals.length ? found!.total - journals.length : 0;
  return {
    why: `The books were not closed. ${
      journals.length
        ? 'These journals were to be reversed on or before that day, and their reversals are not in the books yet:'
        : 'A journal was to be reversed on or before that day, and its reversal is not in the books yet.'
    }`,
    journals,
    more: more > 0 ? `And ${String(more)} more.` : null,
    wayOut: `${WAY_OUT} Then close the books again.`,
  };
}

const sums = ({ totals }: ReversalsWaiting) =>
  totals.map(({ currency, amount }) => `${currency} ${amount}`).join(' and ');

/** The notice on Today and on a company's page: how many wait, their total and
 * the first of them. Null when none does. */
export function reversalsWaitingWords(waiting: ReversalsWaiting) {
  if (waiting.total === 0) return null;
  const more = waiting.total - waiting.journals.length;
  return {
    title:
      waiting.total === 1
        ? 'A journal still has to be reversed'
        : `${String(waiting.total)} journals still have to be reversed`,
    total: `Their day has come and the reversals are not in the books: ${sums(waiting)} in all.`,
    journals: waiting.journals.map((journal) => ({
      ...listed(journal, `, ${journal.currency} ${journal.amount}`),
      companyId: journal.companyId,
    })),
    more: more > 0 ? `And ${String(more)} more.` : null,
    wayOut: WAY_OUT,
  };
}

export interface HousekeepingShown {
  readonly open: readonly {
    readonly job: string;
    readonly rulingDate: string;
    readonly answer: number;
    readonly since: string;
  }[];
  readonly waiting: Pick<ReversalsWaiting, 'total' | 'totals' | 'journals'>;
}

/** Go-live settings: what this installation does without a press, and under
 * which ruling of the owner. */
export function housekeepingWords({ open, waiting }: HousekeepingShown) {
  const jobs: readonly (readonly [string, string])[] = [
    ['reversals', 'Reverse a journal on the day it names'],
    [
      'bookings',
      'End reservations that ran out: a hold past its deadline is cancelled, a booking past its end is finished, or a no-show when the unit was never handed over',
    ],
    ['discussionNotices', 'Put mentions and replies in people’s inboxes'],
  ];
  return {
    jobs: jobs.map(([job, label]) => {
      const on = open.find((row) => row.job === job);
      return {
        job,
        on: !!on,
        text: `${label}: ${
          on
            ? `on since ${on.since.slice(0, 10)}, under the owner’s ruling of ${on.rulingDate}, answer ${String(on.answer)}.`
            : `off.${job === 'reversals' ? ' A person who may post journals does it by hand.' : ''}`
        }`,
      };
    }),
    waiting: waiting.total
      ? `Reversals whose day has come and that are not in the books, where you may post journals: ${String(waiting.total)}, ${sums(waiting as ReversalsWaiting)} in all.${open.some(({ job }) => job === 'reversals') ? '' : ' Turning the first one on posts all of them at once, each dated its own day.'}`
      : null,
  };
}
