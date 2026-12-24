// postgres-suite: postgres-358 (estimate 380 s)
/**
 * LOST-UNIT-1A: who may report a loss. The press asks for every right of what it
 * does and has none of its own; whoever lacks one reads no figure, no cost least
 * of all, and is told who can do it. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  HIRE,
  INVOICE,
  LOSS_STEPS,
  day,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
  people,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a loss report asks for every right it uses', async (t) => {
  await withProofWorld('loss-people', LOSS_STEPS, async (w) => {
    const s = await lossCompany(w);
    const customer = await w.party('Hillside Works');
    const h = await handedOver(w, s, customer, s.p1, -3, 4);
    const give = await people(w);
    const p = lossPresses(w, 'buyer');
    const before = await ledger(w);

    for (const [right, button] of [
      [`${HIRE}_update`, 'Return'],
      [`${HIRE}_lines_stock_slip_take`, 'Take'],
      [`${HIRE}_lines_stock_draft`, 'Take lines from stock'],
      [`${HIRE}_lines_create`, 'lines'],
      [`${HIRE}_billing_generate`, 'Generate charges'],
      [`${INVOICE}_create`, 'invoice'],
      [`${INVOICE}_action_issue`, 'Issue'],
    ] as const)
      await t.test(`without ${right} nothing is read or done`, async () => {
        await give([right]);
        const answer = await p.preview(h.id, day(-1));
        assert.equal(answer.kind, 'refused');
        const said = await p.refused(h.id, day(-1));
        assert.match(
          said ?? '',
          new RegExp(`you may not use .*${button}`, 'u'),
        );
        assert.match(said ?? '', /Ask the owner|can confirm it/u);
        assert.doesNotMatch(JSON.stringify(answer), /1250|2000\.00/u);
      });
    await t.test('without sight of what stock costs', async () => {
      await give(['goods_receipt_line_read']);
      const answer = await p.preview(h.id, day(-1));
      assert.equal(answer.kind, 'refused');
      assert.match(
        (await p.refused(h.id, day(-1))) ?? '',
        /you may not see every record the cost of this stock comes from\. (Ask the owner|.* can confirm it)/u,
      );
      assert.doesNotMatch(JSON.stringify(answer), /1250|2000\.00/u);
    });
    await t.test('a colleague who may is named', async () => {
      const [who] = (
        await w.pool.query<{ t: string; e: string; id: string }>(
          `SELECT m.tenant_id AS t, m.environment_id AS e, gen_random_uuid() AS id FROM platform.current_policy_memberships m LIMIT 1`,
        )
      ).rows;
      const manager = await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) => Promise.resolve(view.principalId),
      );
      await w.pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES ($1,$2,$3,decode(repeat('ab',32),'hex'),'Robin Example','none','active')`,
        [who!.t, who!.e, manager],
      );
      await give([`${HIRE}_lines_stock_slip_take`]);
      assert.match(
        (await p.refused(h.id, day(-1))) ?? '',
        /Robin Example can confirm it/u,
      );
    });
    await t.test(
      'a yes read by one person is not a yes of another',
      async () => {
        await give([]);
        const read = await lossPresses(w).read(h.id, day(-1));
        const stolen = await p.again(
          h.id,
          day(-1),
          read.confirmation,
          randomUUID(),
        );
        assert.equal(stolen.kind, 'refused');
        assert.deepEqual(await ledger(w), before);
      },
    );
    await t.test('whoever cannot undo is told before the yes', async () => {
      await give([`${INVOICE}_action_void`]);
      const { figures } = await p.read(h.id, day(-1));
      assert.deepEqual(figures.undoNeeds, ['use “Void”']);
      const done = await p.report(h.id, day(-1));
      assert.match(
        (await p.undoRefused(h.id, done.lossId)) ?? '',
        /you may not use “Void”\. Robin Example can confirm it/u,
      );
      await lossPresses(w).undo(h.id, done.lossId);
      assert.deepEqual(await ledger(w), before);
    });
  });
});
