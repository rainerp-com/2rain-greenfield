import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type {
  StepAnswers,
  StepThing,
} from '../../packages/postgres-provider/src/step-engines.js';

/** What this needs of a connection: the owner's, with tenant and environment set. */
interface Owner {
  query(text: string, values?: unknown[]): Promise<unknown>;
}

/**
 * CURRENCY-1: other currencies set up for a company whose books have started, as the act of the
 * part leaves them, for a test that is about something else: the two accounts, the choice and one
 * rate for each currency. Written as the owner of the tables; the act itself has its own test.
 */
export async function setUpOtherCurrencies(
  owner: Owner,
  company: string,
  rates: Readonly<
    Record<string, readonly (readonly [day: string, rate: string])[]>
  >,
  codes: readonly [gain: string, loss: string] = ['7100', '7200'],
): Promise<{ readonly gain: string; readonly loss: string }> {
  const gain = randomUUID();
  const loss = randomUUID();
  for (const [id, code, kind] of [
    [gain, codes[0], 'exchange_gain'],
    [loss, codes[1], 'exchange_loss'],
  ])
    await owner.query(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [company, id, code, `northstar.ledger:role.${kind!}`, `Account ${code!}`],
    );
  await owner.query(
    `INSERT INTO platform.currency_setups VALUES (north_star_internal.trusted_tenant_id(),
       north_star_internal.trusted_environment_id(),$1,1,$2,$3,$4,$3,$4,5,gen_random_uuid(),gen_random_uuid())`,
    [company, Object.keys(rates).sort(), gain, loss],
  );
  for (const [currency, days] of Object.entries(rates))
    for (const [day, rate] of days)
      await typeRate(owner, company, currency, day, rate);
  return { gain, loss };
}

/** One rate, or its next version, into the company's own home currency. */
export async function typeRate(
  owner: Owner,
  company: string,
  currency: string,
  day: string,
  rate: string,
): Promise<void> {
  await owner.query(
    `SELECT north_star_internal.dated_factor_record($1,'currency',$2,(SELECT home_currency FROM platform.ledger_companies
       WHERE (tenant_id,company_id) = (north_star_internal.trusted_tenant_id(),$1)),$3,$4,'person',NULL,gen_random_uuid())`,
    [company, currency, day, rate],
  );
}

/** The same through a pool of the owner's, for a world that keeps its context to itself. */
export async function useOtherCurrencies(
  pool: Pool,
  company: string,
  rates: Parameters<typeof setUpOtherCurrencies>[2],
  {
    accounts = {},
    tenant = null,
  }: {
    /** New bank accounts: by the code, their ID and the one currency they take. */
    readonly accounts?: Readonly<
      Record<string, readonly [id: string, currency: string]>
    >;
    /** Where several tenants of one database have a company of that ID. */
    readonly tenant?: string | null | undefined;
  } = {},
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true)
         FROM platform.ledger_companies WHERE company_id=$1 AND ($2::uuid IS NULL OR tenant_id=$2::uuid)`,
      [company, tenant],
    );
    await setUpOtherCurrencies(client, company, rates);
    for (const [code, [id, currency]] of Object.entries(accounts)) {
      await client.query(
        "SELECT north_star_internal.ledger_put_account($1,$2,$3,'northstar.ledger:role.cash',$4,true)",
        [company, id, code, `Bank in ${currency}`],
      );
      await sayAccountCurrency(client, id, currency);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** The currency of books that hold no entry yet, as a person says it. */
export async function sayHomeCurrency(
  owner: Owner,
  company: string,
  currency: string,
): Promise<void> {
  await owner.query(
    "UPDATE platform.ledger_companies SET home_currency=$2, home_currency_from='said' WHERE company_id=$1",
    [company, currency],
  );
}

/** A company whose books held several currencies before there was a home currency: it has none,
 * and everything of it stays apart by currency. Only the migration makes one. */
export async function withoutHomeCurrency(
  pool: Pool,
  company: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role = 'replica'");
    await client.query(
      'UPDATE platform.ledger_companies SET home_currency=NULL WHERE company_id=$1',
      [company],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

/** A bank account or till that is in one currency, as its act leaves it. */
export async function sayAccountCurrency(
  owner: Owner,
  account: string,
  currency: string,
): Promise<void> {
  await owner.query(
    'UPDATE platform.ledger_accounts SET takes_currency=$2 WHERE account_id=$1',
    [account, currency],
  );
}

/** The text of a writer from before there was a home currency, for a test that puts it back: the
 * sums at home stand beside the others and are never empty; in home money they are the same.
 * Nothing the entry signs is touched. */
export const writerOfBefore = (writer: string): string =>
  [
    [
      'credit_total, recorded_horizon)',
      'credit_total, recorded_horizon, home_debit_total, home_credit_total)',
    ],
    [
      "FILTER (WHERE a->>'side' = 'C'), 0), recorded\n",
      `FILTER (WHERE a->>'side' = 'C'), 0), recorded,
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0)\n`,
    ],
    [
      'SET debit_total = b.debit_total + EXCLUDED.debit_total,',
      `SET home_debit_total = b.home_debit_total + EXCLUDED.home_debit_total,
          home_credit_total = b.home_credit_total + EXCLUDED.home_credit_total,
          debit_total = b.debit_total + EXCLUDED.debit_total,`,
    ],
  ].reduce((text, [was, now]) => {
    assert.equal(text.split(was!).length, 2, was);
    return text.replace(was!, () => now!);
  }, writer);

/** A colleague corrects the rate of a day while somebody else has a page open. */
export async function correctRate(
  pool: Pool,
  company: string,
  currency: string,
  day: string,
  rate: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true)
         FROM platform.ledger_companies WHERE company_id=$1`,
      [company],
    );
    await typeRate(client, company, currency, day, rate);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** The press of an act that was read, with something done between its last reading and its
 * booking: the place where a comparison made before the transaction sees nothing. */
export const runAfter = (
  runtime: ComposedApplicationRuntime,
  kind: string,
  thing: Partial<StepThing> & { readonly company: string },
  answers: StepAnswers,
  between: () => Promise<unknown>,
) =>
  runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => {
      const seen = await runtime.engines
        .of(kind as never)!
        .read(
          view as never,
          { entityId: null, recordId: null, rowId: null, ...thing },
          answers,
          { filled: true, search: {} },
        );
      assert.ok(seen.kind === 'review', JSON.stringify(seen));
      await between();
      const done = await seen.run({
        requestKey: randomUUID(),
        proof: null,
        carry: null,
        stillAgreed: () => true,
      });
      return {
        read: JSON.stringify(seen.parts),
        kind: done.kind,
        says: JSON.stringify(done),
      };
    },
  );
