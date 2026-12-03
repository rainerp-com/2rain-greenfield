import type { Pool, PoolClient } from 'pg';
import {
  type CardRoute,
  type FakeHostedCardProvider,
  verifyRegisteredHostedCapture,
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
  work: (client: PoolClient) => Promise<T>,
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
  provider: Pick<
    FakeHostedCardProvider,
    'create' | 'lookup' | 'acceptedOccurrences'
  >,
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
  const acceptedIds = await provider.acceptedOccurrences(request.merchant);
  const current = await scopedWorker(
    worker,
    scope,
    async (client) =>
      (
        await client.query<{ ok: boolean }>(
          'SELECT platform.card_ledger_current($1,$2,$3) AS ok',
          [scope.company, scope.installation, acceptedIds],
        )
      ).rows[0]!.ok,
  );
  if (!current) throw new Error('card.reconciliationRequired');
  const original = generation > 1 ? await provider.lookup(request) : null;
  const accepted = original ?? (await provider.create(request));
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

export async function reconcileHostedLink(
  worker: Pool,
  scope: CardInstallation,
  occurrence: string,
  provider: Pick<FakeHostedCardProvider, 'lookup'>,
) {
  const terms = await scopedWorker(
    worker,
    scope,
    async (client) =>
      (
        await client.query<{
          request: Parameters<FakeHostedCardProvider['lookup']>[0] | null;
        }>('SELECT platform.card_original($1,$2,$3) AS request', [
          scope.company,
          scope.installation,
          occurrence,
        ])
      ).rows[0]!.request,
  );
  if (!terms) return false;
  const found = await provider.lookup(terms);
  if (!found) return false;
  return scopedWorker(
    worker,
    scope,
    async (client) =>
      (
        await client.query<{ noted: boolean }>(
          'SELECT platform.card_reconciled($1,$2,$3,$4,$5) AS noted',
          [
            scope.company,
            scope.installation,
            occurrence,
            found.session,
            found.payment,
          ],
        )
      ).rows[0]!.noted,
  );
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
  const { event, digest, keyVersion } = verifyRegisteredHostedCapture(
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
  try {
    return (
      await settlement.query<{ status: 'booked' | 'review' }>(
        'SELECT platform.card_complete($1) AS status',
        [inbox],
      )
    ).rows[0]!.status;
  } catch (error) {
    const pgError = error as { code?: string; message?: string };
    if (!['P0001', 'P0002', '23505'].includes(pgError.code ?? '')) throw error;
    const reason = /^card\.[A-Za-z]{1,48}$/u.test(pgError.message ?? '')
      ? pgError.message
      : pgError.message?.startsWith('ledger.closedBooks')
        ? 'card.closedPeriod'
        : 'card.bookingRefused';
    return (
      await settlement.query<{ status: 'booked' | 'review' }>(
        'SELECT platform.card_hold($1,$2) AS status',
        [inbox, reason],
      )
    ).rows[0]!.status;
  }
}

export async function settleNextHostedCapture(
  settlement: Pool,
  installation: string,
) {
  const id = (
    await settlement.query<{ id: string | null }>(
      'SELECT platform.card_complete_next($1) AS id',
      [installation],
    )
  ).rows[0]!.id;
  return id ? completeHostedCapture(settlement, id) : null;
}
