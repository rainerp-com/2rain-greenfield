import { companyAccountHorizon } from './open-item-detail.js';
import type { Pool, PoolClient } from 'pg';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import {
  reversalRefusalKnown,
  reversalRefusalWords,
} from '../../canonical-model/src/reversal-words.js';
import type { TrustedRequestContext } from '@north-star/runtime';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type OperationReview,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

/**
 * SIGNIN-CARE-1: the reversal a posted journal named ("Reverse on"), put in
 * the books by a person. Posted by nobody, it stops the month from closing
 * (`ledger.closeReversalDue`). The journal's own Post operation, permission
 * and single-use confirmation carry it: on a journal that is posted already,
 * its review is the exact mirror, and its confirmation posts that mirror once
 * on the day the journal named, never before it (migration 0278).
 */
export const REVERSAL_DIGEST = 'reversalDigest';
export const APPLY_REVERSAL = 'platform.ledger_apply_reversal_post';
/** BOOKS-GAPS-1: a journal that named no day, on one the person names (0394). */
export const TURNED_BACK_ON = 'reverseOn';
export const APPLY_TURN_BACK = 'platform.ledger_apply_turn_back';

/** The system's last try that was refused, in the ledger's own words. */
interface Tried {
  readonly reason?: string;
  readonly triedAt?: string | null;
}

export interface OpenReversal extends Tried {
  readonly state: 'open';
  readonly revision: number;
  readonly entryNumber: number;
  readonly currency: string;
  readonly reverseOn: string;
  readonly kinds: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly reversalDigest: string;
  /** Whether the day has come in the company's own calendar. */
  readonly due: boolean;
}
export interface PostedReversal {
  readonly state: 'posted';
  readonly entryNumber: number;
  readonly reverseOn: string;
  readonly reversalEntryNumber: number;
  readonly byHand: boolean;
  /** Who confirmed it, or who confirmed the journal the system mirrored. */
  readonly person: string | null;
}

interface At {
  readonly releaseId: string;
  readonly operationId: string;
  readonly company: string;
  readonly recordId: string;
}

/** The reversal as this person may read it; null when the journal has none. */
const readReversal = async (client: PoolClient, at: At) =>
  (
    await client.query<{ review: OpenReversal | PostedReversal | null }>(
      'SELECT platform.ledger_reversal_review($1,$2,$3,$4) AS review',
      [at.releaseId, at.operationId, at.company, at.recordId],
    )
  ).rows[0]!.review;

/** Who turned a journal back, when and by which entry; null where nobody did,
 * or for a person who may not post journals here. */
const turnedBack = async (
  client: PoolClient,
  { releaseId, operationId, company, recordId }: At,
): Promise<PostedReversal | null> => {
  const { told } = (
    await client.query<{ told: PostedReversal | { state: 'open' } | null }>(
      'SELECT platform.ledger_turned_back($1,$2,$3,$4) AS told',
      [releaseId, operationId, company, recordId],
    )
  ).rows[0]!;
  return told?.state === 'posted' ? told : null;
};

export const reversalReview = (
  pool: Pool,
  context: TrustedRequestContext,
  at: At,
) =>
  withTrustedRequestTransaction(pool, context, (client) =>
    readReversal(client, at),
  );

/** A job of the staff worker seen to run in the last ten minutes. */
export interface OpenHousekeeping {
  readonly job: string;
  readonly rulingDate: string;
  readonly answer: number;
  readonly since: string;
}
export const openHousekeeping = async (client: PoolClient) =>
  (
    await client.query<{ jobs: readonly OpenHousekeeping[] }>(
      'SELECT platform.staff_housekeeping_open() AS jobs',
    )
  ).rows[0]!.jobs;

/** Whether reversals are posted here without a press, right now. */
export const reversesByItself = async (client: PoolClient) =>
  (await openHousekeeping(client)).some(({ job }) => job === 'reversals');

export function reviewedReversal(
  recordId: string,
  mirror: OpenReversal,
  kinds: readonly string[],
): OperationReview {
  return {
    input: {
      recordId,
      expectedRevision: mirror.revision,
      arguments: { [REVERSAL_DIGEST]: mirror.reversalDigest },
    },
    summary: `Post the reversal of journal entry ${String(mirror.entryNumber)}, dated ${mirror.reverseOn}. It is the exact opposite of that entry and is posted once.`,
    columns: [
      'Account',
      'Debit ' + mirror.currency,
      'Credit ' + mirror.currency,
      ...kinds,
    ],
    rows: mirror.rows,
  };
}

/** A press by hand that the ledger refused for a cause a person can remove. */
export function reversalPressRefused(error: unknown): never {
  if (error instanceof Error && reversalRefusalKnown(error.message))
    throw Object.assign(
      new Error(
        `The reversal was not posted. ${reversalRefusalWords(error.message)}`,
      ),
      { code: 'SEMANTIC_OPERATION_INPUT_INVALID' },
    );
  throw error;
}

/** LOST-SAYS-1: the zone of the journal's company, only where a try is told. */
const tried = async (client: PoolClient, company: string, row: Tried) =>
  row.reason === undefined
    ? {}
    : {
        refused: {
          at: row.triedAt ?? null,
          zone: (await companyAccountHorizon(client, company)).zone,
          why: reversalRefusalWords(row.reason),
        },
      };

async function eachTried<T extends Tried & { readonly companyId?: string }>(
  client: PoolClient,
  journals: readonly T[],
  company = '',
) {
  const told = [];
  for (const { reason, triedAt, ...journal } of journals)
    told.push({
      ...journal,
      ...(await tried(client, journal.companyId ?? company, {
        ...(reason !== undefined && { reason, triedAt }),
      })),
    });
  return told;
}

export interface WaitingReversals {
  readonly total: number;
  readonly totals: readonly {
    readonly currency: string;
    readonly count: number;
    readonly amount: string;
  }[];
  readonly journals: readonly ({
    readonly companyId: string;
    readonly entryNumber: number;
    readonly reverseOn: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly currency: string;
    readonly amount: string;
  } & Tried)[];
}
export const waitingReversals = async (
  client: PoolClient,
  company: string | null = null,
) => {
  const { waiting } = (
    await client.query<{ waiting: WaitingReversals }>(
      'SELECT platform.ledger_reversals_waiting($1) AS waiting',
      [company],
    )
  ).rows[0]!;
  return {
    total: waiting.total,
    totals: waiting.totals,
    journals: await eachTried(client, waiting.journals),
  };
};

/** What the pages read: one journal's reversal and every one that waits, for a
 * person who may post journals, and the journals that stop a close, for a
 * person who may close. What a page shows joins the page's read snapshot; what
 * stopped a close is read afresh, after the refusal. */
export function journalReversalsRead(pool: Pool) {
  const read = <T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      run,
    );
  return {
    async ofJournal(
      view: RequestRuntimeView,
      company: string,
      record: { readonly entityId: string; readonly recordId: string },
    ) {
      const post = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find(
        (operation) =>
          operation.lifecycle === 'active' &&
          (
            operation as {
              documentPosting?: { header?: { entity?: string } };
            }
          ).documentPosting?.header?.entity === record.entityId,
      );
      if (!post) return null;
      const at: At = {
        releaseId: view.release.releaseId,
        operationId: post.operationId,
        company,
        recordId: record.recordId,
      };
      return read(view, async (client) => {
        // BOOKS-GAPS-1: without a cost column its Post takes no day of its own,
        // so all there can be is that a person turned it back.
        if (!declaresJournalCostObject(post)) return turnedBack(client, at);
        const found = await readReversal(client, at);
        if (found?.state !== 'open') return found;
        return {
          state: 'open' as const,
          operationId: post.operationId,
          entryNumber: found.entryNumber,
          reverseOn: found.reverseOn,
          due: found.due,
          byItself: await reversesByItself(client),
          ...(await tried(client, company, found)),
        };
      });
    },
    waiting: (view: RequestRuntimeView, company?: string) =>
      read(view, (client) => waitingReversals(client, company)),
    due: (view: RequestRuntimeView, company: string, through: string) =>
      withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          const { due } = (
            await client.query<{
              due: {
                total: number;
                journals: readonly ({
                  entryNumber: number;
                  reverseOn: string;
                  entityId: string;
                  recordId: string;
                } & Tried)[];
              };
            }>('SELECT platform.ledger_reversals_due($1,$2::date) AS due', [
              company,
              through,
            ])
          ).rows[0]!;
          return {
            total: due.total,
            journals: await eachTried(client, due.journals, company),
          };
        },
      ),
  };
}

export type JournalReversals = ReturnType<typeof journalReversalsRead>;
