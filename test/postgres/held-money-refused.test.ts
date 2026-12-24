// postgres-suite: postgres-167 (estimate 190 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  BILL,
  heldMoneyBench,
  HOLD,
  HOLD_LINE,
  ORDER,
  heldPresses,
  PAYMENT_LINE,
  publishCreditUse,
  RECEIPT,
} from '../helpers/staff-held-money.js';
import { billInitial } from '../helpers/staff-credit-lines.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

// CREDIT-PART-1: a press on held money that cannot finish leaves nothing behind,
// and of two people pressing on the same held money only one uses it.
// Two confirmations at once need one server: the usual switch between the two
// is turned off for them.
let together = false;
test('one press uses held money: all of its steps, or none, and never twice', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await publishCreditUse(session, {
        label: 'Held money',
        application: 'Hold allocation',
        prefix: 'HM',
        heldFor: ORDER,
      });
      const b = await heldMoneyBench(f, session, model.permissions);
      const ns = 'northstar.app:';
      const customer = await b.create('party', { number: 'C-01', name: 'A' });
      const { hold, state, everything } = await heldPresses(
        b,
        customer,
        f.locationId,
      );

      const receipt = await b.receive(customer, '300');

      // ---- given back to the customer's credit: two steps, no invoice
      const second = await hold('100', receipt.id);
      const back = await b.reviewHeldUse(receipt.id, second.line);
      assert.equal((await back.confirm()).status, 303);
      assert.equal(await b.agree(), 0);
      assert.equal(await state(HOLD, second.held.id), 'void');
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '300');

      // ---- the last step cannot be done: nothing of it happens
      const third = await hold('200', receipt.id);
      const late = await b.bill(customer, '40');
      const doomed = await b.reviewHeldUse(receipt.id, third.line, {
        target: late.id,
        amount: '40',
      });
      const elsewhere = await b.receive(customer, '40');
      await b.apply(elsewhere.id, late.id, '40');
      const still: [string, string][] = [
        [RECEIPT, receipt.id],
        [HOLD, third.held.id],
        [BILL, late.id],
      ];
      const held = await everything(...still);
      const refused = await doomed.confirm();
      assert.notEqual(refused.status, 303, 'a paid invoice was paid again');
      assert.deepEqual(
        await everything(...still),
        held,
        'a refused press left part of its steps behind',
      );
      assert.equal(await b.agree(), 20000);
      const { rows: failures } = await f.pool.query(
        `SELECT outcome, action_id FROM platform.trust_action_invocations
          WHERE tenant_id=$1 AND environment_id=$2 AND outcome <> 'SUCCEEDED'
            AND action_id=$3`,
        [
          f.realm.tenantId,
          f.realm.environmentId,
          ns + 'operation.' + PAYMENT_LINE + '_create',
        ],
      );
      assert.equal(failures.length, 1, 'the refused press left no audit row');

      // ---- a hold released elsewhere after the review is stale
      const stale = await b.reviewHeldUse(receipt.id, third.line);
      await b.invoke(
        await b.request(HOLD_LINE + '_archive', {
          recordId: receipt.id,
          expectedRevision: (await b.header(RECEIPT, receipt.id)).revision,
          arguments: { applicationIds: [third.line] },
        }),
      );
      const released = await everything(...still);
      assert.notEqual((await stale.confirm()).status, 303);
      assert.deepEqual(await everything(...still), released);

      // ---- two people press on the same held money at the same moment
      await b.voidHold(third.held.id);
      const fourth = await hold('60', receipt.id);
      const shared = await b.bill(customer, '60');
      together = true;
      const two = [
        await b.reviewHeldUse(receipt.id, fourth.line, {
          target: shared.id,
          amount: '60',
        }),
        await b.reviewHeldUse(receipt.id, fourth.line, {
          target: shared.id,
          amount: '60',
        }),
      ];
      const uses = (await b.applied(PAYMENT_LINE)).length;
      const { balance } = await b.header(RECEIPT, receipt.id);
      const answers = await Promise.all(two.map((one) => one.press()));
      assert.equal(
        answers.filter((one) => one.status === 303).length,
        1,
        'two people used the same held money',
      );
      const loser = answers.find((one) => one.status !== 303)!;
      assert.equal(loser.status, 422, 'the second press was not refused');
      assert.match(
        loser.html,
        /changed since this was reviewed[^<]*Nothing was done\./u,
        'the second press was not refused in words',
      );
      assert.equal((await b.applied(PAYMENT_LINE)).length, uses + 1);
      assert.equal((await b.header(BILL, shared.id)).balance, '0');
      assert.equal(await state(HOLD, fourth.held.id), 'void');
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, balance);
      await b.agree();
    },
    { drafts: true, initial: billInitial('payment'), sticky: () => together },
  );
});
