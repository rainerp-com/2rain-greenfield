import { randomUUID } from 'node:crypto';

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
       WHERE company_id = $1),$3,$4,'person',NULL,gen_random_uuid())`,
    [company, currency, day, rate],
  );
}
