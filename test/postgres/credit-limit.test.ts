// postgres-suite: postgres-356 (estimate 150 s)
/**
 * CREDIT-LIMIT-2 on PostgreSQL: an order of a company's own type stops at its
 * customer's credit limit, to the cent. Orders and kits are a test case only
 * (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { THROUGH } from '../helpers/credit-limit-design.js';
import { withCreditLimit } from '../helpers/credit-limit-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import { BILL } from '../helpers/taken-billing-fixture.js';
import { issueCredit } from '../helpers/taken-credit-world.js';
import { needsBeside } from '../helpers/needs-beside.js';

// OUTSIDE-1-A2: before each press the page says what it still needs.
needsBeside(['creditLimit']);

test('the credit limit, to the cent', { timeout: 900_000 }, (t) =>
  withCreditLimit('credit-limit', async (company) => {
    const { buyer, draft, move, stop, shown, stage, billed, setLimit } =
      company;
    const { figures, through, giveReason } = company;

    await t.test(
      'limit 5,000.00, open 3,200.00, agreed 1,000.00: 800.00 passes and 800.01 is stopped',
      async () => {
        const customer = await buyer('5000');
        await billed('Order 1', customer, '3200');
        const agreed = await draft('Order 2', customer, ['400', '600']);
        assert.equal(await move(agreed.id), 'accepted');
        const over = await draft('Order 3', customer, ['800.01']);
        const says =
          /^Open is not possible now\. Order 3 goes over the credit limit of Account A\. Open invoices less payments and credits CAD 3,200\.00, agreed and not billed CAD 1,000\.00, Order 3 CAD 800\.01: together CAD 5,000\.01\. The limit is CAD 5,000\.00, so CAD 0\.01 is over\. Nothing was changed\.$/u;
        // The review says it before the press, in the words of the refusal.
        assert.match((await stop(over.id))!, says);
        assert.match(await move(over.id), says);
        // It is no warning that somebody could confirm.
        assert.deepEqual(await shown(over.id), []);
        assert.equal(await stage(over.id), 'draft');
        const within = await draft('Order 4', customer, ['800']);
        assert.equal(await stop(within.id), null);
        assert.match(
          (await shown(within.id)).join(' '),
          /Order 4 is within the credit limit of Account A\. Open invoices less payments and credits CAD 3,200\.00, agreed and not billed CAD 1,000\.00, Order 4 CAD 800\.00: together CAD 5,000\.00\. The limit is CAD 5,000\.00\./u,
        );
        assert.equal(await move(within.id), 'accepted');
        // It counts from now on: nothing is left.
        const cent = await draft('Order 5', customer, ['0.01']);
        assert.match(
          await move(cent.id),
          /agreed and not billed CAD 1,800\.00/u,
        );
      },
    );

    await t.test('empty is no limit, 0.00 is nothing on credit', async () => {
      const free = await buyer(null);
      const large = await draft('Order 6', free, ['999999']);
      assert.deepEqual(await shown(large.id), []);
      assert.equal(await move(large.id), 'accepted');
      const none = await buyer('0');
      const cent = await draft('Order 7', none, ['0.01']);
      assert.match(
        await move(cent.id),
        /The limit is CAD 0\.00, so CAD 0\.01 is over\./u,
      );
      await setLimit(none, null);
      assert.equal(await move(cent.id), 'accepted');
      assert.equal(await stage(cent.id), 'open');
    });

    await t.test(
      'an invoice takes over from the agreed work, a credit gives room back, a draft and a void do not count',
      async () => {
        const customer = await buyer('1000');
        const first = await draft('Order 8', customer, ['700', '200']);
        assert.equal(await move(first.id), 'accepted');
        const probe = await draft('Order 9', customer, ['100.01']);
        const figures = async () =>
          /payments and credits CAD (\S+), agreed and not billed CAD (\S+), Order 9/u
            .exec((await stop(probe.id)) ?? (await shown(probe.id)).join(' '))
            ?.slice(1);
        assert.deepEqual(await figures(), ['0.00', '900.00']);
        await company.ship(first.id);
        const { documentId } = await company.press(first.id);
        // Only drafted: it is still agreed work.
        assert.deepEqual(await figures(), ['0.00', '900.00']);
        await company.issue(documentId!, '900');
        assert.deepEqual(await figures(), ['900.00', '0.00']);
        const line = (await company.billLines(documentId!)).find(
          (one) => Number(one.amount) === 200,
        )!;
        const credit = await company.creditOf(
          customer,
          documentId!,
          line.id,
          '50',
        );
        assert.deepEqual(await figures(), ['900.00', '0.00'], 'a draft credit');
        await company.confirm(issueCredit, credit);
        assert.deepEqual(await figures(), ['850.00', '0.00']);
        assert.equal(await move(probe.id), 'accepted');
        // A void: it is agreed again, and no longer owed.
        const other = await buyer('1000');
        const two = await draft('Order 10', other, ['300', '400']);
        assert.equal(await move(two.id), 'accepted');
        await company.ship(two.id);
        const bill = (await company.press(two.id)).documentId!;
        await company.issue(bill, '700');
        const next = await draft('Order 11', other, ['300.01']);
        assert.match(
          (await stop(next.id))!,
          /credits CAD 700\.00, agreed and not billed CAD 0\.00,/u,
        );
        await company.voided(BILL, bill);
        assert.match(
          (await stop(next.id))!,
          /credits CAD 0\.00, agreed and not billed CAD 700\.00,/u,
        );
      },
    );

    await t.test(
      'what cannot be compared or known stops, in words',
      async () => {
        const customer = await buyer('1000');
        const dollars = await draft('Order 12', customer, ['1'], 'USD');
        assert.equal(
          await move(dollars.id),
          'Open is not possible now. Order 12 is in USD and the credit limit of the customer is in CAD. Nothing is converted, so they cannot be compared. Nothing was changed.',
        );
        // An invoice in another currency is named, and never converted.
        const abroad = await buyer(null);
        const sold = await draft('Order 15', abroad, ['90000'], 'USD');
        assert.equal(await move(sold.id), 'accepted');
        await setLimit(abroad, '100');
        const home = await draft('Order 16', abroad, ['100']);
        assert.match(
          (await shown(home.id)).join(' '),
          /together CAD 100\.00\. The limit is CAD 100\.00\. Not counted, because it is in another currency: agreed Dispatch orders, USD 90,000\.00\./u,
        );
        // CURRENCY-1: books take another currency once a company set it up.
        await useOtherCurrencies(company.pool, COMPANY, {
          USD: [[company.today, '1.35']],
        });
        await company.ship(sold.id);
        const bill = (await company.press(sold.id)).documentId!;
        await company.issue(bill, '90000');
        const said = (await shown(home.id)).join(' ');
        assert.match(
          said,
          /Not counted, because it is in another currency: Customer bill CB-\S+, USD 90,000\.00\./u,
        );
        assert.equal(await move(home.id), 'accepted');
      },
    );

    await t.test(
      'one is let through with a reason, and only that one',
      async () => {
        const customer = await buyer('100');
        const large = await draft('Order 17', customer, ['250']);
        assert.match(await move(large.id), /CAD 150\.00 is over\./u);
        // The same figures as a warning, before the yes.
        assert.equal(await stop(large.id, THROUGH), null);
        const says =
          /goes over the credit limit of Account A\. .*agreed and not billed CAD 0\.00, Order 17 CAD 250\.00: .* CAD 150\.00 is over\./u;
        assert.match((await shown(large.id, THROUGH)).join(' '), says);
        const first = await figures(large.id);
        assert.match(first.sentence!, says);
        assert.match(
          await through(large.id, first.seen),
          /“Why over the limit” on Order 17 is empty\./u,
        );
        await giveReason(large.id);
        assert.match(await move(large.id), /is over\./u, 'a reason alone');
        // A press that never showed the figures is no yes to them.
        assert.match(
          await through(large.id),
          /can be let through only from its own page/u,
        );
        // They changed since: the press asks again and moves nothing.
        const small = await draft('Order 19', customer, ['40']);
        assert.equal(await move(small.id), 'accepted');
        assert.match(
          await through(large.id, first.seen),
          /The figures of Order 17 are not the ones you confirmed\. .*agreed and not billed CAD 40\.00.* CAD 190\.00 is over\..* Look at them and do it again\./u,
        );
        assert.equal(await stage(large.id), 'draft');
        const { seen } = await figures(large.id);
        assert.equal(await through(large.id, seen), 'accepted');
        assert.equal(await stage(large.id), 'open');
        const next = await draft('Order 18', customer, ['0.01']);
        assert.match(
          await move(next.id),
          /agreed and not billed CAD 290\.00.* CAD 190\.01 is over\./u,
        );
        const { rows } = await company.pool.query<{ person: string | null }>(
          `SELECT initiating_human_id::text AS person
             FROM platform.trust_business_change_documents
            WHERE tenant_id=$1 AND record_id=$2 AND action_id LIKE '%${THROUGH}'`,
          [company.scope[0], large.id],
        );
        assert.equal(rows.length, 1);
      },
    );
  }),
);
