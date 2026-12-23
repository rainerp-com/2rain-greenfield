import type { Pool } from 'pg';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import type { TrustedRequestContext } from '@north-star/runtime';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type OperationReview,
} from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * SIGNIN-CARE-1: the reversal a posted journal named ("Reverse on"), put in
 * the books by a person. Posted by nobody, it stops the month from closing
 * (`ledger.closeReversalDue`). The journal's own Post operation, permission
 * and single-use confirmation carry it: on a journal that is posted already,
 * its review is the exact mirror, and its confirmation posts that mirror once
 * on the day the journal named, never before it (migration 0272).
 */
export const REVERSAL_DIGEST = 'reversalDigest';
export const APPLY_REVERSAL = 'platform.ledger_apply_reversal_post';

export interface ReversalReview {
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

/** The mirror as this person may read and post it; null when none is left. */
export async function reversalReview(
  pool: Pool,
  context: TrustedRequestContext,
  at: {
    readonly releaseId: string;
    readonly operationId: string;
    readonly company: string;
    readonly recordId: string;
  },
): Promise<ReversalReview | null> {
  return withTrustedRequestTransaction(
    pool,
    context,
    async (client) =>
      (
        await client.query<{ review: ReversalReview | null }>(
          'SELECT platform.ledger_reversal_review($1,$2,$3,$4) AS review',
          [at.releaseId, at.operationId, at.company, at.recordId],
        )
      ).rows[0]!.review,
  );
}

export function reviewedReversal(
  recordId: string,
  mirror: ReversalReview,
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

export interface JournalReversal {
  readonly operationId: string;
  readonly entryNumber: number;
  readonly reverseOn: string;
  readonly due: boolean;
}

export interface ReversalsDue {
  readonly total: number;
  readonly journals: readonly {
    readonly entryNumber: number;
    readonly reverseOn: string;
    readonly entityId: string;
    readonly recordId: string;
  }[];
}

/** What the pages read: one journal's open reversal, for a person who may post
 * it, and the journals that stop a close, for a person who may close. */
export function journalReversalsRead(pool: Pool) {
  const context = (view: RequestRuntimeView) =>
    trustedContextForRequestRuntimeView(view);
  return {
    async ofJournal(
      view: RequestRuntimeView,
      company: string,
      record: { readonly entityId: string; readonly recordId: string },
    ): Promise<JournalReversal | null> {
      const post = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find(
        (operation) =>
          operation.lifecycle === 'active' &&
          declaresJournalCostObject(operation) &&
          (
            operation as {
              documentPosting?: { header?: { entity?: string } };
            }
          ).documentPosting?.header?.entity === record.entityId,
      );
      if (!post) return null;
      const review = await reversalReview(pool, context(view), {
        releaseId: view.release.releaseId,
        operationId: post.operationId,
        company,
        recordId: record.recordId,
      });
      return (
        review && {
          operationId: post.operationId,
          entryNumber: review.entryNumber,
          reverseOn: review.reverseOn,
          due: review.due,
        }
      );
    },
    due: (
      view: RequestRuntimeView,
      company: string,
      through: string,
    ): Promise<ReversalsDue> =>
      withTrustedRequestTransaction(
        pool,
        context(view),
        async (client) =>
          (
            await client.query<{ due: ReversalsDue }>(
              'SELECT platform.ledger_reversals_due($1,$2::date) AS due',
              [company, through],
            )
          ).rows[0]!.due,
      ),
  };
}

export type JournalReversals = ReturnType<typeof journalReversalsRead>;
