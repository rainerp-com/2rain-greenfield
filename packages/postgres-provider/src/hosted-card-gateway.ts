import type { Pool } from 'pg';
import type {
  HostedCardGateway,
  HostedCardStatus,
} from '../../runtime/src/hosted-card.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

export function hostedCardGateway(
  pool: Pool,
  reviewOrigin: string,
  reveal: (merchant: string, session: string) => Promise<string>,
): HostedCardGateway {
  return {
    reviewOrigin,
    options(view, company, operation, invoice) {
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{
              allowed: {
                prepare?: boolean;
                merchant?: boolean;
                queue?: boolean;
              };
            }>('SELECT platform.card_options($1,$2,$3) AS allowed', [
              company,
              operation,
              invoice,
            ])
          ).rows[0]!.allowed,
      );
    },
    prepare(view, company, operation, invoice, revision, key) {
      return withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          const { rows } = await client.query<{ id: string }>(
            'SELECT platform.card_prepare($1,$2,$3,$4,$5) AS id',
            [company, operation, invoice, revision, key],
          );
          return rows[0]!.id;
        },
      );
    },
    statuses(view, company, invoice, entity) {
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<HostedCardStatus>(
              'SELECT occurrence,status,reason,minor,currency,receipt,application,number,applied,journal,checkout_session IS NOT NULL AS revealable FROM platform.card_status($1,$2,$3)',
              [company, invoice, entity],
            )
          ).rows,
      );
    },
    async reveal(view, company, invoice, occurrence, entity) {
      const row = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ merchant: string; checkout_session: string }>(
              'SELECT merchant,checkout_session FROM platform.card_status($1,$2,$3) WHERE occurrence=$4 AND checkout_session IS NOT NULL',
              [company, invoice, entity, occurrence],
            )
          ).rows[0],
      );
      if (!row) throw new Error('card.unavailable');
      return reveal(row.merchant, row.checkout_session);
    },
    queue(view, company, offset = 0) {
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{
              reference: string;
              inbox: string | null;
              reason: string;
              minor: string;
              currency: string;
              scale: number | null;
            }>(
              'SELECT * FROM platform.card_review_queue($1) ORDER BY reference,inbox,reason LIMIT 65 OFFSET $2',
              [company, offset],
            )
          ).rows,
      );
    },
    recover(view, company, inbox) {
      return withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ id: string }>(
              'SELECT platform.card_recover($1,$2) AS id',
              [company, inbox],
            )
          ).rows[0]!.id,
      );
    },
    proposeMerchant(view, company) {
      return withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ id: string }>(
              'SELECT platform.card_propose_merchant($1) AS id',
              [company],
            )
          ).rows[0]!.id,
      );
    },
  };
}
