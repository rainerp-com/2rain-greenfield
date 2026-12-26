/**
 * CREDIT-LINE-ACCOUNT-1: a company whose customer bill lets each line choose
 * between two income accounts, 4000 and 4500, with the credit that takes back
 * its lines, with or without sales tax, and projects billed in shares onto it.
 * All of it is design data, drafted as the Builder's forms draft it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftLineBilling,
  draftSettlement,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { billInitialWith, type creditBench } from './staff-credit-lines.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { BILL, TYPED, TYPED_LINE } from './staff-held-money.js';
import {
  ownerHolds,
  planGrant,
  type planningSession,
} from './staff-planning-session.js';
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

export const EXPENSE = 'northstar.ledger:role.expense';
export const OTHER_EXPENSE = 'northstar.ledger:role.other_expense';
export const FIXED_ASSET = 'northstar.ledger:role.fixed_asset';
export const SUPPLIER_BILL = 'custom_supplier_bill';
export const SUPPLIER_CREDIT = 'custom_supplier_credit';

const choosing = (
  type: string,
  label: string,
  prefix: string,
  direction: 'receivable' | 'payable',
  roles: readonly string[],
): Step => ({
  name: `${label}: its lines choose between two accounts`,
  draft: () => {
    const patches = openDocument(
      entity(type),
      label,
      entity('party'),
      prefix,
      'debit',
      direction,
    ) as unknown as Record<string, unknown>[];
    return set([
      ...patches.slice(0, -1),
      { ...patches.at(-1), allowedRoleIds: roles, lineChoosesAccount: true },
    ]);
  },
});
const sold = choosing(BILL, 'Customer bill', 'CB', 'receivable', [
  OTHER_INCOME,
  REVENUE,
]);
const bought = choosing(SUPPLIER_BILL, 'Supplier bill', 'SB', 'payable', [
  EXPENSE,
  FIXED_ASSET,
  OTHER_EXPENSE,
]);
const withTax = (type: string): Step => ({
  name: `Sales tax on ${type}`,
  draft: () => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: entity(type),
  }),
});
const supplierCredit: Step = {
  name: 'A credit of that supplier bill, line by line',
  draft: (authored) => {
    const made = draftSettlement(authored, 'Supplier credit', {
      target: entity(SUPPLIER_BILL),
      applicationLabel: 'Supplier credit use',
      prefix: 'SC',
      creditRole: CREDIT_INVOICE_LINES,
    });
    assert.ok(made, 'no credit line by line is offered for a supplier bill');
    return made;
  },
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
      bill:
        kind === 'taxed'
          ? [sold, withTax(BILL), bought, withTax(SUPPLIER_BILL)]
          : [sold, bought],
      after: [
        supplierCredit,
        ...(kind === 'taxed' ? [] : [projects, inShares]),
      ],
    } satisfies {
      bill: Parameters<typeof composeSteps>[0];
      after: Parameters<typeof composeSteps>[0];
    },
    'lineCredit',
    'typedCredit',
  );

type Row = readonly [amount: string, account: string, code?: string];
/** Bills with an account on each line, the accounts they go to, and a
 * supplier whose bills and credits do the same on the other side. */
export async function lineAccountBench(
  f: BrowserStaffFixture,
  permissions: Parameters<typeof planGrant>[1],
  c: Awaited<ReturnType<typeof creditBench>>,
) {
  const { b, scope, customer } = c;
  const { pool } = f;
  const grant = planGrant(f, permissions);
  for (const type of [SUPPLIER_BILL, SUPPLIER_CREDIT])
    for (const what of [
      'read',
      'create',
      'action_issue',
      'action_void',
      'lines_read',
      'lines_create',
    ])
      await grant(`northstar.app:permission.${type}_${what}`);
  const account = async (
    code: string,
    kind: string,
    label: string,
    chosen = false,
  ) => {
    await pool.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
       VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,$6)`,
      [...scope, code, kind, label],
    );
    if (chosen)
      await pool.query(
        `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
         SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
          WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`,
        [...scope, code],
      );
  };
  await account('4500', OTHER_INCOME, 'Hall income');
  await account('2000', 'northstar.ledger:role.payable', 'Payables');
  await account('6000', EXPENSE, 'Running costs');
  await account('6900', OTHER_EXPENSE, 'Other costs');
  await account('1500', FIXED_ASSET, 'Machines');
  const issued = async (type: string, party: string, rows: readonly Row[]) => {
    const id = await b.create(
      type,
      { name: 'Mixed', ...b.terms },
      { [party]: customer },
    );
    const lines: string[] = [];
    for (const [at, [amount, role, code]] of rows.entries())
      lines.push(
        await c.line(type, id, amount, {}, at + 1, {
          posting_role: role,
          ...(code && { tax_code: code }),
        }),
      );
    await b.issue(type, id);
    return { id, lines };
  };
  return {
    account,
    billed: (...rows: readonly Row[]) => issued(BILL, 'customer', rows),
    supplied: (...rows: readonly Row[]) =>
      issued(SUPPLIER_BILL, 'supplier', rows),
    /** What the page says before a typed credit is used on a bill. */
    reviewUse: async (
      session: Awaited<ReturnType<typeof planningSession>>,
      source: string,
      target: string,
      amount: string,
    ) => {
      const path =
        '/?' +
        new URLSearchParams({
          surface: `northstar.app:surface.${TYPED}_detail`,
          record: source,
          [`northstar.app:parameter.${TYPED}_get_legal_entity_scope`]:
            f.company,
          openBalances: '1',
        });
      const shown = await session.visit(path);
      assert.equal(shown.status, 200);
      const reviewed = await session.visit(
        path,
        new URLSearchParams({
          _csrf: csrf(session.handle),
          operationId: `northstar.app:operation.${TYPED_LINE}_create`,
          paymentAction: 'review',
          expectedRevision: String((await b.header(TYPED, source)).revision),
          balanceTarget: target,
          balanceAmount: amount,
        }),
      );
      assert.equal(reviewed.status, 200, reviewed.html.slice(0, 400));
      return reviewed.html;
    },
    /** A draft credit of a supplier's bill, line by line. */
    supplierCredit: async (
      bill: { readonly id: string },
      taken: readonly (readonly [line: string, amount: string])[],
    ) => {
      const id = await b.create(
        SUPPLIER_CREDIT,
        { name: 'Less', ...b.terms },
        { supplier: customer, bill: bill.id },
      );
      for (const [at, [line, amount]] of taken.entries())
        await c.line(
          SUPPLIER_CREDIT,
          id,
          amount,
          {
            [`northstar.app:relation.${SUPPLIER_CREDIT}_lines_bill_line`]: line,
          },
          at + 1,
        );
      return id;
    },
    /** The asset bought by that bill's line, in the register: the program's own
     * registration, and the number a person knows it by. */
    registered: async (bill: string, principal: string) => {
      await account(
        '1590',
        'northstar.ledger:role.accumulated_depreciation',
        'Written off',
      );
      await ownerHolds(
        pool,
        { tenantId: f.realm.tenantId, environmentId: f.realm.environmentId },
        {
          permissionId: 'northstar.ledger:permission.assets_configure',
          resourceId: 'northstar.ledger:capability.fixed_assets',
        },
      );
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
          [...scope.slice(0, 2), principal],
        );
        const { rows } = await client.query<{ made: { cost: string } }>(
          `WITH code AS (SELECT account_code AS c, account_id AS id FROM platform.ledger_accounts
                          WHERE (tenant_id,environment_id,company_id)=($1,$2,$3))
           SELECT platform.fixed_asset_register($3,$4,jsonb_build_object('entityId','example.office:entity.machine',
               'recordId',gen_random_uuid(),'sourceEntryId',x.entry_id,'sourceLineNumber',l.line_number,'residual','0',
               'inService',x.accounting_date::text,'lifeMonths',12,'method','straightLine',
               'accumulatedAccountId',(SELECT id FROM code WHERE c='1590'),'expenseAccountId',(SELECT id FROM code WHERE c='6000'),
               'disposalAccountId',(SELECT id FROM code WHERE c='6900'))) AS made
             FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$5) AND l.role_id=$6`,
          [...scope, randomUUID(), bill, FIXED_ASSET],
        );
        await client.query(
          `INSERT INTO platform.fixed_asset_numbers(tenant_id,environment_id,company_id,asset_number,asset_id,description,invocation_id)
           SELECT tenant_id,environment_id,company_id,7,asset_id,'Press',gen_random_uuid() FROM platform.fixed_assets
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`,
          scope,
        );
        await client.query('COMMIT');
        return rows[0]!.made.cost;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    /** Why the review of a supplier's credit is refused. */
    supplierRefused: async (id: string, words: RegExp, what: string) => {
      const before = await b.ledger();
      await assert.rejects(
        b.entry.run({}, (view) =>
          b.operationGateway.prepareIssueConfirmation(
            view,
            `northstar.app:operation.${SUPPLIER_CREDIT}_action_issue`,
            id,
            f.company,
          ),
        ),
        words,
        what,
      );
      assert.deepEqual(await b.ledger(), before, 'a refusal posted');
    },
  };
}
