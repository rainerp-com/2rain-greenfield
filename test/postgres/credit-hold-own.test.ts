// postgres-suite: postgres-700 (estimate 120 s)
/**
 * BUILT-IN-OUT-1 on PostgreSQL: a customer on credit hold stops the records of
 * a company's own type that the company made stop at the credit limit, with a
 * limit or without one, in each of its companies, and nothing else. No yes that
 * passes a limit passes a hold. Orders are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { creditPageWords } from '../../packages/canonical-model/src/credit-limit.js';
import { MANAGER, withCreditLimit } from '../helpers/credit-limit-world.js';
import { NS, ORDER } from '../helpers/taken-billing-fixture.js';
import { issueCredit } from '../helpers/taken-credit-world.js';

const HOLD = `${NS}field.party_credit_hold`;
const HELD =
  /The customer of Order \d+ is on credit hold, and nobody can let it through while the hold stands\. .*“Release credit hold”/u;

test('a customer on credit hold', { timeout: 900_000 }, (t) =>
  withCreditLimit('credit-hold-own', async (company) => {
    const { buyer, draft, move, stop, shown, stage, billed, world } = company;
    const { invoke, refusal, revision, runtime, customerPage } = company;
    const holds = async (recordId: string, value: boolean) =>
      invoke('party_update', {
        recordId,
        expectedRevision: await revision('party', recordId),
        patch: { [HOLD]: value },
      });
    const charge = async (line: string, amount: string) =>
      refusal(
        world.invoke(`${ORDER}_lines_update`, {
          recordId: line,
          expectedRevision: await revision(`${ORDER}_lines`, line),
          patch: { [`${NS}field.${ORDER}_lines_charge`]: amount },
        }),
      );

    await t.test('stops with a limit and without one', async () => {
      for (const [title, limit] of [
        ['Order 1', null],
        ['Order 2', '5000'],
      ] as const) {
        const customer = await buyer(limit);
        const order = await draft(title, customer, ['10']);
        await holds(customer, true);
        // The review says it before the press, in the words of the refusal.
        assert.match((await stop(order.id))!, HELD);
        assert.deepEqual(await shown(order.id), []);
        assert.match(await move(order.id), HELD);
        assert.equal(await stage(order.id), 'draft');
        assert.equal((await customerPage(customer)).status, 'On hold');
        await holds(customer, false);
        assert.equal(await stop(order.id), null);
        assert.equal(await move(order.id), 'accepted');
      }
    });

    await t.test('the yes that passes a limit does not pass it', async () => {
      const customer = await buyer('1');
      const order = await draft('Order 3', customer, ['10']);
      await company.giveReason(order.id);
      const before = await company.figures(order.id);
      assert.match(before.sentence!, /CAD 9\.00 is over/u);
      await holds(customer, true);
      const now = await company.figures(order.id);
      assert.match(now.sentence!, HELD);
      for (const seen of [before.seen, now.seen, undefined])
        assert.match(await company.through(order.id, seen), HELD);
      assert.equal(await stage(order.id), 'draft');
      await holds(customer, false);
      assert.equal(await company.through(order.id, before.seen), 'accepted');
    });

    await t.test(
      'agreed work stays, and cannot become worth more',
      async () => {
        const customer = await buyer(null);
        const order = await draft('Order 4', customer, ['100']);
        assert.equal(await move(order.id), 'accepted');
        await holds(customer, true);
        assert.match(await charge(order.lines[0]!, '101'), HELD);
        assert.equal(await stage(order.id), 'open');
      },
    );

    await t.test('a type without the rule goes on', async () => {
      const customer = await buyer(null);
      const { bill } = await billed('Order 5', customer, '20');
      const [line] = await company.billLines(bill);
      const credit = await company.creditOf(customer, bill, line!.id, '5');
      await holds(customer, true);
      // Its bills and credits are no work that is agreed: they are issued.
      await company.confirm(issueCredit, credit);
      assert.equal((await customerPage(customer)).status, 'On hold');
    });

    await t.test('it counts in every company of the business', async () => {
      const south = randomUUID();
      await invoke('legal_entity_create', {
        recordId: south,
        values: {
          [`${NS}field.legal_entity_name`]: 'South Yard',
          [`${NS}field.legal_entity_code`]: 'SOUTH',
          [`${NS}field.legal_entity_is_default`]: false,
          [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
        },
      });
      const customer = await buyer(null);
      const recordId = randomUUID();
      await invoke(`${ORDER}_create`, {
        recordId,
        legalEntityId: south,
        values: {
          [`${NS}field.${ORDER}_name`]: 'Order 7',
          [`${NS}field.${ORDER}_currency`]: 'CAD',
        },
        relations: {
          [`${NS}relation.${ORDER}_customer`]: customer,
          [`${NS}relation.${ORDER}_location`]: company.location,
        },
      });
      const open = () => move(recordId);
      await holds(customer, true);
      assert.match(await open(), HELD);
      await holds(customer, false);
      assert.doesNotMatch(await open(), HELD);
    });

    await t.test('the page of the customer names what it stops', async () => {
      const page = JSON.stringify(
        await runtime.entry.run(MANAGER, (view) =>
          Promise.resolve(view.projections.surface.payload),
        ),
      );
      for (const words of Object.values(
        creditPageWords(['Dispatch orders']),
      ))
        assert.ok(page.includes(JSON.stringify(words).slice(1, -1)), words);
      assert.ok(!page.includes('Nothing reads this yet'));
    });
  }),
);
