// postgres-suite: postgres-908 (estimate 152 s)
/**
 * CASH-BASIS-1: money that comes before its paper, by the real presses. A deposit
 * of a customer and money paid ahead to a supplier stand under their own name
 * until a paper takes them, whatever account the company keeps them on; then they
 * leave it and go to the lines of that paper. What is paid back leaves too.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { formWith } from '../helpers/bill-control-world.js';
import { JOB } from '../helpers/money-asks-design.js';
import { withMoneyWorld } from '../helpers/money-asks-world.js';
import {
  PAYMENT_TYPE,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  AHEAD,
  BACK,
  supplierMoney,
} from '../helpers/supplier-money-designs.js';
import {
  steps,
  sums,
  whenPaid,
  type WhenPaidOn,
} from '../helpers/when-paid-world.js';

async function reading(pool: Pool, runtime: ComposedApplicationRuntime) {
  const { tenantId, environmentId } = runtime.identity;
  const principalId = await runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      Promise.resolve(trustedContextForRequestRuntimeView(view).principalId),
  );
  const { rows } = await pool.query<{ id: string }>(
    'SELECT release_id AS id FROM platform.active_release_pointers WHERE tenant_id=$1',
    [tenantId],
  );
  const on: WhenPaidOn = {
    pool,
    tenantId,
    environmentId,
    releaseId: rows[0]!.id,
    principalId,
    company: COMPANY,
    accounts: new Map(),
    table: () => {
      throw new Error('it is only read');
    },
  };
  /** All there is so far, by what it is; the proof ends at the same profit. */
  return async () => {
    const found = await whenPaid(on, 'paid', '2020-01-01', '2100-01-01');
    const why = sums(
      await steps(on, 'paid', '2020-01-01', '2100-01-01'),
      ({ reason }) => reason,
    );
    for (const left of ['not_explained', 'tie_money', 'tie_owed'])
      assert.equal(why[left], undefined, JSON.stringify(why));
    assert.equal(
      Object.values(why).reduce((sum, one) => sum + one, 0),
      found.reduce(
        (sum, one) => sum + (one.counts === 'yes' ? one.amount : 0),
        0,
      ),
    );
    return Object.fromEntries(
      Object.entries(sums(found, ({ what }) => what)).map(([what, cents]) => [
        what,
        cents / 100,
      ]),
    );
  };
}

test('a deposit of a customer', { timeout: 600_000 }, () =>
  withMoneyWorld('when-paid-deposit', async (w) => {
    const read = await reading(w.pool, w.runtime);
    const job = await w.priced(JOB, 'Gate', [['North', '500']]);
    const money = await w.receive('200');
    assert.deepEqual(await read(), { unmatched: 200 });
    const held = await w.hold(money, job.id, '200');
    assert.deepEqual(
      await read(),
      { held: 200 },
      'a deposit is told as something else',
    );
    // Given free and held again: the deposit is there once.
    await w.freeHeld(money, held.id);
    assert.deepEqual(await read(), { unmatched: 200 });
    await w.hold(money, job.id, '200');
    const bill = await w.billAndIssue(JOB, job.id);
    assert.deepEqual(await read(), { held: 200 });
    await w.useHeld(money, bill, '200');
    assert.deepEqual(
      await read(),
      { income: 200 },
      'a deposit that was used is still held',
    );
  }),
);

test('money paid ahead to a supplier', { timeout: 600_000 }, () =>
  // On an account of prepaid costs: it is the paper that says what it is.
  withMonthlyBooks(
    'when-paid-ahead',
    supplierMoney('northstar.ledger:role.prepaid_expense'),
    async (w) => {
      const read = await reading(w.pool, w.app.runtime);
      const local = (type: string) => type.split(':entity.')[1]!;
      const bank = w.accounts.get(`${COMPANY} 1010`)!;
      await w.asOwner(
        "SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'1400','northstar.ledger:role.prepaid_expense','Prepaid costs',true)",
        [COMPANY],
      );
      const supplier = await w.supplier('Supplier A');
      const draft = async (entity: string, amount: string) => {
        const type = local(entity);
        const recordId = randomUUID();
        const own = (name: string) => `${NS}:field.${type}_${name}`;
        const done = await w.world.invoke(`${type}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [own('name')]: `${type} ${amount}`,
            [own('currency')]: 'CAD',
            [own('document_date')]: today(),
            [own('amount')]: amount,
          },
          relations: { [`${NS}:relation.${type}_supplier`]: supplier },
        } as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
      };
      const payment = await draft(PAYMENT_TYPE, '100');
      await w.issue(local(PAYMENT_TYPE), payment, bank);
      assert.deepEqual(await read(), { unmatched: -100 });
      /** Issued on its own page, with the payment it comes from. */
      const from = async (entity: string, amount: string) => {
        const at = w.recordUrl(local(entity), await draft(entity, amount));
        const chosen = await w.visit(
          at,
          formWith((await w.visit(at)).html, `${local(entity)}_action_issue`),
        );
        const asked = await w.visit(at, {
          ...formWith(chosen.html, 'targetIssueSource'),
          targetIssueSource: payment,
          ...(entity === BACK && { cashAccount: bank }),
        });
        await w.visit(at, formWith(asked.html, 'confirmationGrant'));
      };
      await from(AHEAD, '70');
      assert.deepEqual(
        await read(),
        { held: -70, unmatched: -30 },
        'money paid ahead is told as a cost',
      );
      // The supplier gives the other 30.00 back.
      await from(BACK, '30');
      assert.deepEqual(await read(), { held: -70 });
      const bill = await w.bill(supplier, 'Rope', '90');
      const at = w.recordUrl(local(PAYMENT_TYPE), payment, {
        openBalances: 'held',
      });
      const asked = await w.visit(at, {
        ...formWith((await w.visit(at)).html, 'heldUseReview'),
        balanceTarget: bill,
        balanceAmount: '70',
      });
      await w.visit(at, formWith(asked.html, 'confirmationGrant'));
      assert.deepEqual(await read(), { cost: -70 });
    },
  ),
);
