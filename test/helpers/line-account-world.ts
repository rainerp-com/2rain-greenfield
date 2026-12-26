/**
 * CREDIT-LINE-ACCOUNT-1: a company whose customer bill lets each line choose
 * between two income accounts, 4000 and 4500, with the credit that takes back
 * its lines, with or without sales tax, and projects billed in shares onto it.
 * All of it is design data, drafted as the Builder's forms draft it.
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { billInitialWith, type creditBench } from './staff-credit-lines.js';
import { BILL } from './staff-held-money.js';
import { PHASE, PROJECT, projects } from './shares-setup.js';
import {
  type composeSteps,
  entity,
  field,
  set,
  type Step,
} from './three-in-one-setup.js';

export const REVENUE = 'northstar.ledger:role.revenue';
export const OTHER_INCOME = 'northstar.ledger:role.other_income';

const choosing: Step = {
  name: 'A bill whose lines choose between two accounts',
  draft: () => {
    const patches = openDocument(
      entity(BILL),
      'Customer bill',
      entity('party'),
      'CB',
    ) as unknown as Record<string, unknown>[];
    return set([
      ...patches.slice(0, -1),
      {
        ...patches.at(-1),
        allowedRoleIds: [OTHER_INCOME, REVENUE],
        lineChoosesAccount: true,
      },
    ]);
  },
};
const withTax: Step = {
  name: 'Sales tax on that bill',
  draft: () => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: entity(BILL),
  }),
};
/** Row (11): the account is asked beside the choice, as for a whole line. */
const inShares: Step = {
  name: 'Projects bill their phases in shares, onto 4500',
  draft: (authored) => {
    const offers = shareBillingTargets(authored).filter(
      (t) =>
        t.source === entity(PROJECT) &&
        t.document === entity(BILL) &&
        t.amount === field(`${PHASE}_agreed`) &&
        t.share?.deposit === undefined,
    );
    assert.equal(offers.length, 1, 'no offer to bill the phases in shares');
    const [offer] = offers as [(typeof offers)[number]];
    assert.throws(
      () => draftLineBilling(offers, lineBillingKey(offer), 'Bill phases'),
      /Choose the one these lines are posted to: /u,
      'the account of a share was not asked',
    );
    const drafted = draftLineBilling(
      offers,
      lineBillingKey(offer),
      'Bill phases',
      {},
      undefined,
      undefined,
      undefined,
      OTHER_INCOME,
    );
    assert.match(drafted.account ?? '', /^Each line is posted to /u);
    return drafted.member;
  },
};
export const lineAccountInitial = (
  kind: 'plain' | 'taxed',
): ReturnType<typeof billInitialWith> =>
  billInitialWith(
    {
      bill: kind === 'taxed' ? [choosing, withTax] : [choosing],
      after: kind === 'taxed' ? [] : [projects, inShares],
    } satisfies {
      bill: Parameters<typeof composeSteps>[0];
      after: Parameters<typeof composeSteps>[0];
    },
    'lineCredit',
    'typedCredit',
  );

type Row = readonly [amount: string, account: string, code?: string];
/** Bills with an account on each line, and the accounts they go to. */
export async function lineAccountBench(
  pool: { query: (sql: string, values: unknown[]) => Promise<unknown> },
  c: Awaited<ReturnType<typeof creditBench>>,
) {
  const { b, scope, customer } = c;
  const account = async (code: string, label: string, chosen = false) => {
    await pool.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
       VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,$6)`,
      [...scope, code, OTHER_INCOME, label],
    );
    if (chosen)
      await pool.query(
        `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
         SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
          WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`,
        [...scope, code],
      );
  };
  await account('4500', 'Hall income');
  const draft = async (...rows: readonly Row[]) => {
    const id = await b.create(
      BILL,
      { name: 'Mixed', ...b.terms },
      { customer },
    );
    const lines: string[] = [];
    for (const [at, [amount, role, code]] of rows.entries())
      lines.push(
        await c.line(BILL, id, amount, {}, at + 1, {
          posting_role: role,
          ...(code && { tax_code: code }),
        }),
      );
    return { id, lines };
  };
  return {
    account,
    billed: async (...rows: readonly Row[]) => {
      const made = await draft(...rows);
      await b.issue(BILL, made.id);
      return made;
    },
  };
}
