/**
 * JOURNAL-READY-1: the daily run prepares a journal that repeats as a draft (the
 * owner's yes of 26 December; ADR-0073). This is the due reader and the step of
 * `daily-work.ts` for the journals a person asked it for, and the owner's setup.
 *
 * One item is one month of one journal; its record is the draft to be made. The
 * draft is made by `repeatingJournals.make`, the very press of the page. The run
 * can do nothing else: 0353 holds what it writes to the draft its item took.
 */
import type { RequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import type { Pool } from 'pg';

import { repeatRefusalWords } from '../../canonical-model/src/monthly-books.js';
import type { DailyWork } from '../../runtime/src/daily-work.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import { setUpDailyRun } from './daily-items.js';
import type { repeatingJournals } from './repeating-journals.js';

export const REPEATING_JOURNALS_KIND = 'ledger.repeat';

/** What the run needs of the journals, and no more. */
export type JournalsForRun = Pick<
  ReturnType<typeof repeatingJournals>,
  'toPrepare' | 'make' | 'runRights'
>;

class RunRefusal extends Error {
  readonly code = 'SEMANTIC_OPERATION_INPUT_INVALID' as const;
}

const stepOf = (payload: unknown) => {
  const step = (payload as { createOperationId?: unknown } | null)
    ?.createOperationId;
  if (typeof step !== 'string')
    throw new RunRefusal('This daily run names no journal draft.');
  return step;
};

export function repeatingJournalsWork(
  journals: Pick<JournalsForRun, 'toPrepare' | 'make'>,
): DailyWork {
  const waiting = async (view: RequestRuntimeView, company: string) => {
    const found = await journals.toPrepare(view, company);
    if (found === 'withheld')
      throw new RunRefusal(
        'The person this runs for may no longer read every journal of the company.',
      );
    return [...found].sort((a, b) => (a.draftId < b.draftId ? -1 : 1));
  };
  return {
    kind: REPEATING_JOURNALS_KIND,
    due: {
      async read({ view, companyId, after, limit }) {
        const left = (await waiting(view, companyId)).filter(
          ({ draftId }) => after === null || draftId > after,
        );
        const due = left.slice(0, limit);
        return {
          due: due.map(({ draftId, repeatId, month, version }) => ({
            recordId: draftId,
            because: `journal ${repeatId}, ${month.slice(0, 7)}, version ${String(version)}`,
          })),
          next: left.length > due.length ? due.at(-1)!.draftId : null,
        };
      },
    },
    step: {
      operationId: stepOf,
      async prepare({ view, companyId, recordId }) {
        const one = (await waiting(view, companyId)).find(
          ({ draftId }) => draftId === recordId,
        );
        return one
          ? {
              input: {
                recordId,
                legalEntityId: companyId,
                repeatId: one.repeatId,
                month: one.month,
                version: one.version,
              },
            }
          : {
              nothing:
                'It was made already, or it cannot be made just now. The page "Journals that repeat" says which.',
            };
      },
    },
    async act(view, { input, idempotencyKey }) {
      const { legalEntityId, repeatId, month, version } = input as {
        readonly legalEntityId: string;
        readonly repeatId: string;
        readonly month: string;
        readonly version: number;
      };
      const made = await journals.make(
        view,
        legalEntityId,
        { repeatId, month, version },
        idempotencyKey,
      );
      if (made === 'withheld') throw new Error('ledger.unavailable');
      if (made.status === 'refused') throw made.error;
      return made.status === 'made'
        ? { succeeded: true, result: { recordId: made.draftId } }
        : {
            succeeded: true,
            nothing: 'A person made the draft of this month before.',
            result: {},
          };
    },
    refusal: (error) => repeatRefusalWords(error),
  };
}

/**
 * An owner's own setup of the run in one company, for them to sign. Nothing offers
 * it on a page: in the signed-in app the daily run stays closed (ADR-0073).
 */
export async function setUpRepeatingJournals(
  pool: Pool,
  owner: TrustedRequestContext,
  view: RequestRuntimeView,
  journals: Pick<JournalsForRun, 'runRights'>,
  input: {
    readonly companyId: string;
    readonly scheduleId: string;
    readonly at: string;
    readonly start: string;
  },
): Promise<string> {
  const rights = await journals.runRights(view);
  if (!rights)
    throw new RunRefusal('This company has no journals that repeat.');
  return setUpDailyRun(pool, owner, {
    ...input,
    kind: REPEATING_JOURNALS_KIND,
    payload: { createOperationId: rights.createOperationId },
    allowed: rights.allowed,
  });
}
