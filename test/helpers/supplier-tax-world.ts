/**
 * SALES-TAX-T7A: the invented taxes of the supplier-bill tests, entered as an
 * installer's fixture enters them (the page for them is SALES-TAX-T2's).
 * Tax A is 10 % and claimed in full, tax B 4 % and not claimed, tax H 10 % and
 * claimed by half. Place 1 has a tax number of the company; place 2 has none.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { documentTaxRefusal } from '../../apps/web/src/document-tax-refusals.js';
import type { CreditWorld } from './supplier-credit-world.js';

export const TAX_A = 'tax-a';
export const TAX_B = 'tax-b';
export const TAX_H = 'tax-h';
/** A tax of the place where the company has no number. */
export const TAX_N = 'tax-n';
/** A tax whose own name holds a comma and a semicolon. */
export const TAX_C = 'tax-c';
/** TAX-BOXES-1: a tax the company owes itself on what it buys. */
export const TAX_S = 'tax-s';
/** The same, of the place where the company has no number. */
export const TAX_SN = 'tax-sn';
const TAXES = {
  [TAX_A]: ['Tax A', 'place-1', '10', '100'],
  [TAX_B]: ['Tax B', 'place-1', '4', '0'],
  [TAX_H]: ['Tax H', 'place-1', '10', '50'],
  [TAX_N]: ['Tax N', 'place-2', '10', '100'],
  [TAX_C]: ['Tax C, special; part 2', 'place-1', '10', '100'],
  [TAX_S]: ['Tax S', 'place-1', '5', '40'],
  [TAX_SN]: ['Tax SN', 'place-2', '5', '40'],
} as const;

export async function supplierTaxes(
  pool: Pool,
  [tenant, environment, company]: readonly [string, string, string],
) {
  const receipt = async (action: string) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
      [tenant, environment, id, randomUUID(), action],
    );
    return id;
  };
  await pool.query(
    "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-1','Place 1'),($1,$2,'place-2','Place 2')",
    [tenant, environment],
  );
  const code = async (
    name: string,
    taxes: readonly (keyof typeof TAXES)[],
    from = '2020-01-01',
    rates: Partial<Record<keyof typeof TAXES, string>> = {},
    /** TAX-IN-COST-1: another claimed share than the tax's usual one. */
    claimed: Partial<Record<keyof typeof TAXES, string>> = {},
  ) =>
    pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
      tenant,
      environment,
      JSON.stringify({
        code: name,
        label: `${name} (invented)`,
        active: true,
        version: {
          effectiveFrom: from,
          components: taxes.map((id) => ({
            componentId: id,
            label: TAXES[id][0],
            jurisdictionId: TAXES[id][1],
            ratePercent: rates[id] ?? TAXES[id][2],
            recoverablePercent: claimed[id] ?? TAXES[id][3],
            ...((id === TAX_S || id === TAX_SN) && { ownedByUs: true }),
          })),
        },
      }),
      await receipt('putCode'),
    ]);
  await code('BOTH', [TAX_A, TAX_B]);
  await code('ONLY-A', [TAX_A]);
  await code('ONLY-H', [TAX_H]);
  await code('ONLY-N', [TAX_N]);
  await code('ONLY-C', [TAX_C]);
  await code('NONE', []);
  await pool.query(
    `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
       registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'place-1','NO-31','2020-01-01',$4)`,
    [tenant, environment, company, await receipt('putRegistration')],
  );
  /** An account of a tax: what is claimed back of it, or what is collected. */
  const account = async (
    number: string,
    taxes: readonly string[],
    use: 'tax_recoverable' | 'tax_payable' = 'tax_recoverable',
  ) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       VALUES ($1,$2,$3,$4,$5,'northstar.ledger:role.'||$6,true,$5)`,
      [tenant, environment, company, id, number, use],
    );
    for (const tax of taxes)
      await pool.query(
        `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id)
         VALUES ($1,$2,$3,'northstar.ledger:role.'||$4,$5,$6)`,
        [tenant, environment, company, use, tax, id],
      );
  };
  /** The entries of one record: reason, then account, tax, side and cents. */
  const entries = async (recordId: string) =>
    (
      await pool.query<{ reason: string | null; legs: string[] }>(
        `SELECT x.reason_code AS reason, array_agg(concat_ws(' ',a.account_code,l.qualifier,l.side,l.amount) ORDER BY a.account_code,l.qualifier,l.side) AS legs
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.account_id)=(l.tenant_id,l.environment_id,l.account_id)
          WHERE x.record_id=$1 GROUP BY x.entry_id,x.entry_number,x.reason_code ORDER BY x.entry_number`,
        [recordId],
      )
    ).rows.map(({ reason, legs }) => [
      reason?.split('.').at(-1) ?? 'hand',
      ...legs,
    ]);
  /** The stored figures of one document: tax, claimed, ours when typed. */
  const evidence = async (recordId: string) =>
    (
      await pool.query<{ row: string }>(
        `SELECT concat_ws(' ',c.component_id,c.tax,c.recoverable,c.computed_tax) AS row FROM platform.document_tax_assessments a
           JOIN platform.document_tax_component_totals c USING (tenant_id,environment_id,assessment_id)
          WHERE a.record_id=$1 ORDER BY c.component_id`,
        [recordId],
      )
    ).rows.map(({ row }) => row);
  /** Another account is chosen for a tax, as Put account records it. */
  const move = async (tax: string, number: string) => {
    const id = randomUUID();
    const at = [tenant, environment, company];
    const kind = 'northstar.ledger:role.tax_recoverable';
    await pool.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       VALUES ($1,$2,$3,$4,$5,$6,true,$5)`,
      [...at, id, number, kind],
    );
    await pool.query(
      'UPDATE platform.ledger_account_bindings SET account_id=$6 WHERE (tenant_id,environment_id,company_id,role_id,qualifier)=($1,$2,$3,$4,$5)',
      [...at, kind, tax, id],
    );
  };
  return { code, account, entries, evidence, move };
}

/** The supplier design with these taxes: bought, billed, sent back, credited. */
export async function supplierTaxShop(w: CreditWorld) {
  const { operation: op } = w;
  const taxes = await supplierTaxes(w.pool, w.keys as [string, string, string]);
  await taxes.account('1300', [TAX_A, TAX_H]);
  await taxes.account('1310', [TAX_B]);
  await w.account('5100', 'purchase_price_variance');
  const supplier = await w.supplier('ACME');
  let items = 0;
  /** One line for each quantity and cost, of an item of its own. */
  const bought = async (
    quantity: string,
    cost: string,
    ...more: { quantity: string; cost: string }[]
  ) =>
    w.buy(supplier, await w.item(`KIT-${String(++items)}`), [
      { quantity, cost },
      ...more,
    ]);
  type Lot = Awaited<ReturnType<typeof bought>>;
  const draft = (
    lot: Lot,
    quantity: string,
    price: string,
    amount: string,
    code: string | undefined,
    printed?: string,
  ) =>
    w.draftBill(
      lot,
      [{ quantity, price, amount, ...(code && { code }) }],
      printed === undefined ? {} : { tax_as_printed: printed },
    );
  /** What changed on the accounts while `run` ran, in cents. */
  const moved = async (run: () => Promise<unknown>) => {
    const before = await w.balances();
    await run();
    const after = await w.balances();
    return Object.fromEntries(
      [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .map((k) => [k, Number(after[k] ?? 0) - Number(before[k] ?? 0)])
        .filter(([, v]) => v !== 0),
    );
  };
  const back = async (lot: Lot, quantity: string) => {
    const sent = await w.draftReturn(lot, [{ quantity }]);
    await w.confirm(sent.id, op.sendBack);
    return { ...sent, line: sent.lines[0]! };
  };
  const credit = (
    sent: { id: string; line: string },
    quantity: string,
    amount: string,
  ) => w.draftCredit(supplier, sent, [{ line: sent.line, quantity, amount }]);
  const refused = async (work: Promise<unknown>) => {
    const error = await work.then(
      () => assert.fail('it was accepted'),
      (reason: unknown) => reason as Error,
    );
    return documentTaxRefusal(error) ?? error.message;
  };
  return { op, taxes, supplier, bought, draft, moved, back, credit, refused };
}
