/**
 * PAY-ONLINE-1: the half that asks. It takes one ticket after another
 * (`pay_work_next`), puts that one question to the service, and hands the answer in
 * (`pay_work_told`). No transaction is open while it waits for the service, and it never
 * says anything the service did not say: with no answer it says that there was none.
 *
 * NOTHING STARTS IT. No service is declared, and a live call is refused as today.
 */
import type { Pool } from 'pg';

import type { ConnectorTransport } from './connector-transport.js';
import {
  paymentService,
  PaymentServiceError,
  type PaymentServiceDeclaration,
} from './payment-service.js';

/** The declared services by their connector ID. */
export type PaymentServices = ReadonlyMap<string, PaymentServiceDeclaration>;
export const paymentServices = (
  declared: readonly PaymentServiceDeclaration[],
): PaymentServices => {
  const services = new Map(
    declared.map((one) => [one.transport.connectorId, one]),
  );
  if (services.size !== declared.length)
    throw new Error('Two services have one connector ID');
  // Else a payment on a page of ours stands for up to a day as one nobody asked for.
  for (const { transport, message, payment } of declared)
    if (message.about === 'payment' && !payment.page)
      throw new Error(
        `${transport.connectorId} tells of payments and never says on which page: a message has to be about the page, or a payment has to name it`,
      );
  return services;
};
/** The services this program knows. None ships. */
export const PAYMENT_SERVICES: PaymentServices = paymentServices([]);

/** The slot of the key that opens, reads and closes pages; the worker opens it alone. */
export const CALLING_SLOT = 'calling';
/** The slot of the key that checks messages; the listener opens it alone. */
export const SIGNING_SLOT = 'signing';

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}
interface Ticket {
  readonly ticket: string;
  readonly do:
    | 'open'
    | 'again'
    | 'page'
    | 'end'
    | 'strange'
    | 'payment'
    | 'payout'
    | 'payouts';
  readonly connector: string;
  readonly connection: string;
  readonly company: string;
  readonly key?: string;
  readonly reference: string | null;
  readonly amount?: string;
  readonly currency?: string;
  readonly paper?: string;
  readonly until?: string;
  readonly since?: string;
  readonly closing?: boolean;
  readonly places: Readonly<Record<string, number>>;
}

export async function payOnce(options: {
  readonly pool: Pool;
  readonly scope: Scope;
  readonly services: PaymentServices;
  readonly transport: ConnectorTransport;
  /** What the payer reads on the page, before the number of the paper. */
  readonly companyName: (companyId: string) => Promise<string>;
}): Promise<string | null> {
  const { pool, scope, services, transport, companyName } = options;
  const ask = async <T>(sql: string, values: readonly unknown[]) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [scope.tenantId, scope.environmentId],
      );
      const { rows } = await client.query<{ told: T }>(sql, [...values]);
      await client.query('COMMIT');
      return rows[0]!.told;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const job = await ask<Ticket | null>(
    'SELECT platform.pay_work_next() AS told',
    [],
  );
  if (!job) return null;
  const tell = (said: Readonly<Record<string, unknown>>) =>
    ask<string>('SELECT platform.pay_work_told($1,$2) AS told', [
      job.ticket,
      JSON.stringify(said),
    ]);
  const declared = services.get(job.connector);
  // A service this program does not know (any more) is one that cannot be reached.
  if (!declared) return tell({ trouble: 'away' });
  const service = paymentService({
    service: declared,
    transport,
    connection: {
      connectorId: job.connector,
      secret: {
        tenantId: scope.tenantId,
        environmentId: scope.environmentId,
        companyId: job.company,
        connectionId: job.connection,
        slot: CALLING_SLOT,
      },
    },
    correlationId: job.ticket,
    placesOf: (currency) =>
      Object.hasOwn(job.places, currency) ? job.places[currency]! : null,
  });
  let said: Readonly<Record<string, unknown>>;
  try {
    switch (job.do) {
      case 'open':
        said = {
          page: await service.open({
            amount: job.amount!,
            currency: job.currency!,
            words: `${await companyName(job.company)}, ${job.paper!}`.slice(
              0,
              200,
            ),
            key: job.key!,
            until: job.until!,
          }),
        };
        break;
      case 'again':
        said = { page: await service.byKey(job.key!) };
        break;
      case 'end':
        said = { page: await service.end(job.reference!) };
        break;
      case 'payment':
        said = { payment: await service.payment(job.reference!) };
        break;
      case 'payout':
        said = { payout: await service.payout(job.reference!) };
        break;
      case 'payouts':
        said = { payouts: await service.payouts(job.since!) };
        break;
      default:
        said = { page: await service.page(job.reference!) };
    }
  } catch (error) {
    const code = error instanceof PaymentServiceError ? error.code : null;
    said = {
      trouble:
        code === 'pay.refused'
          ? 'refused'
          : code === 'pay.answer' ||
              code === 'pay.page' ||
              code === 'pay.amount'
            ? 'answer'
            : 'away',
    };
  }
  return tell(said);
}
