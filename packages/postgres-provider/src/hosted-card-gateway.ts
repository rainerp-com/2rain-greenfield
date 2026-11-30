import type { Pool } from 'pg';
import type {
  HostedCardGateway,
  HostedCardStatus,
} from '../../runtime/src/hosted-card.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';

export function hostedCardGateway(
  pool: Pool,
  reviewOrigin: string,
  reveal: (merchant: string, session: string) => Promise<string>,
): HostedCardGateway {
  return {
    reviewOrigin,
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
    statuses(view, company, invoice) {
      return withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<HostedCardStatus>(
              'SELECT occurrence,status,reason,minor,currency,receipt,application FROM platform.card_status($1,$2)',
              [company, invoice],
            )
          ).rows,
      );
    },
    async reveal(view, company, invoice, occurrence) {
      const row = await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ merchant: string; checkout_session: string }>(
              'SELECT merchant,checkout_session FROM platform.card_status($1,$2) WHERE occurrence=$3 AND checkout_session IS NOT NULL',
              [company, invoice, occurrence],
            )
          ).rows[0],
      );
      if (!row) throw new Error('card.unavailable');
      return reveal(row.merchant, row.checkout_session);
    },
    queue(view, company) {
      return withTrustedRequestTransaction(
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
            }>('SELECT * FROM platform.card_review_queue($1)', [company])
          ).rows,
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
