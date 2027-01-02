import type { Pool } from 'pg';

import type { StockReasonAnswer } from '../../canonical-model/src/stock-correcting.js';
import { STOCK_REASON_SETTING } from '../../canonical-model/src/stock-reason.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * STOCK-REASON-1: whether a company asks why its stock is corrected by hand
 * (migration `stock_reason_switch`), and since PICK-1 how much it asks
 * (`stock_reason_alone`). Only the owner seat changes it, for one
 * company; the database decides that, and writes who and when.
 */
const REFUSALS: Readonly<Record<string, string>> = {
  'stockReason.ownerOnly':
    'Only the owner can change this. Nothing was changed.',
  'stockReason.companyUnknown':
    'Choose one of your own active companies. Nothing was changed.',
  'stockReason.notOpen':
    'This answer is not open here yet. The owner can ask whoever set this system up to open it. Nothing was changed.',
  'stockReason.noStock':
    'This company cannot keep stock yet: its stock has to be set up first. Nothing was changed.',
};
/** PostgreSQL: the lock was not to be had in time. */
const LOCK_NOT_AVAILABLE = '55P03';
const BUSY =
  'Somebody is saving right now. Nothing was changed. Press again in a moment.';

export interface StockReasonSettings {
  readonly owner: boolean;
  /** Whether a reason without the words can be chosen here. */
  readonly between: boolean;
  /** Each company the reader works in that keeps stock. */
  readonly companies: ReadonlyMap<
    string,
    {
      readonly answer: StockReasonAnswer;
      /** Newest first; null for whoever is not the owner. */
      readonly changes:
        | readonly {
            readonly answer: StockReasonAnswer;
            readonly by: string | null;
            readonly at: string;
          }[]
        | null;
    }
  >;
  readonly refusal: string | null;
  readonly words: typeof STOCK_REASON_SETTING;
}
export interface StockReasonChange {
  readonly company: string;
  readonly answer: StockReasonAnswer;
}

export async function stockReasonSettings(
  pool: Pool,
  view: RequestRuntimeView,
  change?: StockReasonChange,
): Promise<StockReasonSettings> {
  const context = trustedContextForRequestRuntimeView(view);
  let refusal: string | null = null;
  if (change)
    try {
      await withTrustedRequestTransaction(pool, context, (client) =>
        client.query('SELECT platform.stock_reason_choose($1::uuid,$2)', [
          change.company,
          change.answer,
        ]),
      );
    } catch (error) {
      const { code, message } = (error ?? {}) as Record<string, unknown>;
      const said =
        code === LOCK_NOT_AVAILABLE ? BUSY : REFUSALS[String(message)];
      if (!said) throw error;
      refusal = said;
    }
  return withTrustedRequestTransaction(pool, context, async (client) => {
    const { rows } = await client.query<{
      owner: boolean;
      company: string | null;
      answer: StockReasonAnswer;
      between: boolean | null;
      changes:
        { answer: StockReasonAnswer; by: string | null; at: string }[] | null;
    }>(
      `SELECT platform.stock_tracking_owner() AS owner,s.company::text AS company,s.answer,s.alone_open AS between,s.changes
         FROM (VALUES (1)) one LEFT JOIN platform.stock_reason_answers() s ON true`,
    );
    return {
      owner: rows[0]?.owner === true,
      between: rows[0]?.between === true,
      companies: new Map(
        rows.flatMap(({ company, answer, changes }) =>
          company ? [[company, { answer, changes }] as const] : [],
        ),
      ),
      refusal,
      words: STOCK_REASON_SETTING,
    };
  });
}
