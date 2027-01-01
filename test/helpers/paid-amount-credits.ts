/**
 * OUTSIDE-1-A7: the company of `paid-amount-design.ts` with every way to take
 * something off a bill that is no payment: a write-off, a credit against one
 * account, and a credit of the bill's own lines; and a credit that is held for a
 * job. What a visit asks stands in its own field. Words of the tests only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  CREDIT_INVOICE_LINES,
  CREDIT_WRITTEN_OFF,
} from '../../packages/canonical-model/src/record-members.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import {
  draftSalesTax,
  salesTaxTargets,
} from '../../packages/customization/src/document-tax-draft.js';
import { draftSettlement } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { paidRule } from './going-out-design.js';
import type { GoingWorld } from './going-out-world.js';
import { BILL, EXTRA, HELD, JOB } from './money-asks-design.js';
import {
  AMOUNT_BASE,
  amountRule,
  ASKED,
  BEFORE_TOGETHER,
  together as collected,
  VISIT,
} from './paid-amount-design.js';
import { entity, field, ZONE } from './proof-names.js';
import { type Step } from './three-in-one-setup.js';

export const LOST = 'custom_never_paid';
export const GOODWILL = 'custom_goodwill';
export const LINE_CREDIT = 'custom_line_credits';
export const HELD_CREDIT = 'custom_credits_held';
export const VISIT_ASKED = field(`${VISIT}_asked`);

const credit = (label: string, prefix: string, creditRole: string): Step => ({
  name: label,
  draft: (authored) => {
    const change = draftSettlement(authored, label, {
      target: entity(BILL),
      applicationLabel: `${label} uses`,
      prefix,
      creditRole,
    });
    assert.ok(change, `${label} is not offered`);
    return change;
  },
});

const RULES_AND_CREDITS: readonly Step[] = [
  {
    name: 'What a visit asks',
    draft: () => ({
      kind: 'addField',
      entity: entity(VISIT),
      field: {
        label: 'Asked',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    }),
  },
  credit('Never paid', 'NP', CREDIT_WRITTEN_OFF),
  credit('Goodwill', 'GW', 'northstar.ledger:role.revenue'),
  credit('Line credits', 'LC', CREDIT_INVOICE_LINES),
  {
    name: 'Credits held',
    draft: (authored) => {
      const made = draftCustomerCreditRefund(
        authored as never,
        'Credits held',
        {
          credit: entity(GOODWILL),
          applicationLabel: 'Credits held uses',
          prefix: 'CH',
          heldFor: entity(JOB),
        },
      );
      assert.equal(made.status, 'drafted', JSON.stringify(made));
      return (made as { change: unknown }).change;
    },
  },
  amountRule(JOB, 'Settle', {
    paidField: ASKED,
    held: [HELD, HELD_CREDIT],
  }),
  amountRule(VISIT, 'Close', { paidField: VISIT_ASKED }),
  paidRule(EXTRA, 'Go', { share: '50' }),
];

export const TAKES_OFF: readonly Step[] = [
  ...AMOUNT_BASE,
  ...RULES_AND_CREDITS,
];
/** The same with tax: the line of a visit by the code the visit names. */
export const TAXED: readonly Step[] = [
  ...BEFORE_TOGETHER,
  {
    name: 'The tax code of a visit',
    draft: () => ({
      kind: 'addField',
      entity: entity(VISIT),
      field: { label: 'Taxed as', type: 'text' },
    }),
  },
  {
    name: 'Tax on the bills',
    draft: (authored) =>
      draftSalesTax(salesTaxTargets(authored), { invoice: entity(BILL) }),
  },
  collected(field(`${VISIT}_taxed_as`)),
  ...RULES_AND_CREDITS,
];

export async function takesOff(w: GoingWorld) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: ZONE });
  const near = (days: number) =>
    new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  // A cost account of the starter chart, for what is never paid.
  const { rows: costs } = await w.pool.query<{ code: string }>(
    `SELECT account_code AS code FROM platform.ledger_accounts
      WHERE company_id=$1 AND active AND kind_role_id='northstar.ledger:role.other_expense' ORDER BY 1 LIMIT 1`,
    [COMPANY],
  );
  assert.ok(costs[0], 'no cost account');
  const cost = costs[0].code;
  /** An issued credit note of one kind, by hand. */
  const issued = async (
    type: string,
    amount: string,
    links: Record<string, string> = {},
    line: { invoiceLine?: string; values?: Record<string, string> } = {},
  ) => {
    const id = await w.create(
      type,
      { name: 'Less', currency: 'CAD', document_date: today },
      { customer: w.customer, ...links },
    );
    await w.create(
      `${type}_lines`,
      { line_number: '1', item: 'Less', amount, ...line.values },
      {
        parent: id,
        ...(line.invoiceLine && { invoice_line: line.invoiceLine }),
      },
    );
    const operation = `${type}_action_issue`;
    await w.confirm(operation, await w.review(operation, id));
    return id;
  };
  const use = async (type: string, id: string, bill: string, amount: string) =>
    w.press(
      `${type}_uses_create`,
      await w.onRecord(type, id, {
        lines: [{ applicationId: randomUUID(), target: bill, amount }],
      }),
    );
  /** What is left of a bill, or a part, that will never be paid. */
  const writeOff = async (bill: string, amount: string) =>
    use(
      LOST,
      await issued(LOST, amount, {}, { values: { account_number: cost } }),
      bill,
      amount,
    );
  const goodwill = (amount: string) => issued(GOODWILL, amount);
  const ordinary = async (bill: string, amount: string) =>
    use(GOODWILL, await goodwill(amount), bill, amount);
  /** Some of one line of a bill; used for `comesTo`, its tax with it, on that
   * bill or on another one of the same customer. */
  const lineCredit = async (
    bill: string,
    line: string,
    amount: string,
    comesTo: string | null = amount,
    on = bill,
  ) => {
    const id = await issued(
      LINE_CREDIT,
      amount,
      { invoice: bill },
      { invoiceLine: line },
    );
    if (comesTo) await use(LINE_CREDIT, id, on, comesTo);
    return id;
  };
  /** Visits of that price each on one issued bill, with the line of each. */
  const together = async (
    prices: readonly string[],
    asks: string,
    /** What each is taxed as, where bills have tax. */
    codes: readonly string[] = [],
  ) => {
    const visits: string[] = [];
    for (const [k, rate] of prices.entries()) {
      const id = await w.create(
        VISIT,
        {
          name: `Visit ${String(k + 1)}`,
          currency: 'CAD',
          day: near(-2),
          hours: '1',
          rate,
          asked: asks,
          ...(codes[k] && { taxed_as: codes[k] }),
        },
        { customer: w.customer },
      );
      assert.equal(await w.move(VISIT, 'finish', id), 'done');
      visits.push(id);
    }
    const bill = await w.create(
      BILL,
      {
        name: 'Both',
        currency: 'CAD',
        period_from: near(-5),
        period_to: near(5),
      },
      { customer: w.customer },
    );
    await w.press(`${BILL}_collect_generate`, await w.onRecord(BILL, bill));
    await w.issue(bill);
    const lines = await Promise.all(
      visits.map(async (id) => {
        const { rows } = await w.pool.query<{ line: string }>(
          `SELECT line_id::text AS line FROM platform.open_item_supplied_lines
            WHERE item_id=$1 AND released_at IS NULL AND sources::text LIKE '%' || $2 || '%'`,
          [bill, id],
        );
        assert.equal(rows.length, 1, 'one line of each visit');
        return rows[0]!.line;
      }),
    );
    return { bill, visits, lines };
  };
  const job = async (asked: string, billed: string) => {
    const one = await w.priced(JOB, `Job ${asked}`, [['Work', billed]]);
    await w.edit(JOB, one.id, { asked });
    return { id: one.id, bill: await w.billAndIssue(JOB, one.id) };
  };
  const lineOf = async (bill: string) =>
    String((await w.linesOf(bill))[0]!.recordId);
  return {
    ...w,
    writeOff,
    goodwill,
    ordinary,
    lineCredit,
    together,
    job,
    lineOf,
    settle: (id: string) => w.move(JOB, 'settle', id),
    close: (id: string) => w.move(VISIT, 'close', id),
  };
}
