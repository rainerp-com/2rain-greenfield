import type { Pool } from 'pg';
import {
  type CardRoute,
  type FakeHostedCardProvider,
  verifyHostedCardCapture,
} from './hosted-card-provider.js';

export interface CardInstallation {
  tenant: string;
  environment: string;
  company: string;
  installation: string;
}

async function scopedWorker<T>(
  pool: Pool,
  scope: CardInstallation,
  work: (client: import('pg').PoolClient) => Promise<T>,
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      [scope.tenant, scope.environment],
    );
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function dispatchHostedLink(
  worker: Pool,
  scope: CardInstallation,
  provider: Pick<FakeHostedCardProvider, 'create'>,
) {
  const terms = await scopedWorker(
    worker,
    scope,
    async (client) =>
      (
        await client.query<{
          claim:
            | (Parameters<FakeHostedCardProvider['create']>[0] & {
                generation: number;
              })
            | null;
        }>('SELECT platform.card_claim($1,$2,$3,$4) AS claim', [
          scope.tenant,
          scope.environment,
          scope.company,
          scope.installation,
        ])
      ).rows[0]!.claim,
  );
  if (!terms) return false;
  // The provider sees exactly the immutable request. A new lease generation is
  // local delivery state and cannot enter its idempotency key or payload.
  const { generation, ...request } = terms;
  const accepted = await provider.create(request);
  await scopedWorker(worker, scope, (client) =>
    client.query('SELECT platform.card_sent($1,$2,$3,$4,$5,$6)', [
      scope.company,
      scope.installation,
      terms.occurrence,
      generation,
      accepted.session,
      accepted.payment,
    ]),
  );
  return true;
}

/** The route, merchant and verification key come from host registration. The
 * attestation commits before returning the acknowledgement to the provider. */
export async function acceptHostedCapture(
  verifier: Pool,
  installation: string,
  route: CardRoute,
  body: Buffer,
  signature: string,
  now: number,
) {
  const { event, digest, keyVersion } = verifyHostedCardCapture(
    route,
    body,
    signature,
    now,
  );
  const accepted = await verifier.query<{ id: string }>(
    'SELECT platform.card_attest($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS id',
    [
      installation,
      event.merchant,
      event.eventId,
      digest,
      keyVersion,
      event.occurrence,
      event.session,
      event.payment,
      event.minor,
      event.currency,
      event.capturedAt,
    ],
  );
  return accepted.rows[0]!.id;
}

export async function completeHostedCapture(settlement: Pool, inbox: string) {
  const { rows } = await settlement.query<{ status: 'booked' | 'review' }>(
    'SELECT platform.card_complete($1) AS status',
    [inbox],
  );
  return rows[0]!.status;
}
