/**
 * OPENED-FILLS-1: the days of `opened-fills.test.ts`, each press as its page
 * sends it. Hires, pumps and checks are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import { clicksOn } from './happened-world.js';
import { later } from './proof-hire-price.js';
import { CHECK, HIRE, PUMP, refusal, stocked } from './proof-hire-stock.js';
import { N, field, type Json, type ProofWorld } from './proof-world.js';

export async function openedFillsDays(
  t: Pick<TestContext, 'test'>,
  w: ProofWorld,
) {
  await w.books();
  const y = await stocked(w);
  const alder = await w.party('Alder');
  const today = later(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
  /** Hours of their own for each test, so no pump is taken twice. */
  let week = 0;
  const hired = async () => {
    week += 1;
    const starts = later(today, week * 7);
    await w.clock(starts);
    const hire = await y.hire(alder, starts, later(starts, 2));
    await hire.move('agree');
    return hire;
  };
  /** The checks of one hire, and the pump each one's page names. */
  const checks = async (hire: string) => {
    const of = (await w.world.read(HIRE, hire)).values[field(`${HIRE}_name`)];
    const rows = (await w.world.list(`${N}query.${CHECK}_list`)).filter(
      ({ values }) => values[field(`${CHECK}_name`)] === of,
    );
    return Promise.all(
      rows.map(async ({ recordId }) => {
        const page = await w.page(CHECK, recordId);
        assert.ok(page.includes(`Hire ${String(of)}`), page);
        return { id: recordId, pump: / Pump (P-\d)/u.exec(page)?.[1] ?? null };
      }),
    );
  };
  const pumps = async (hire: string) =>
    (await checks(hire)).map(({ pump }) => pump).toSorted();

  await t.test(
    'agreed and held: none; confirmed: one, with its hire and its pump; the same press again: still one',
    async () => {
      const hire = await hired();
      await hire.hold(y.p1);
      assert.deepEqual(await checks(hire.id), []);
      const input = await w.onRecord(HIRE, hire.id, hire.now());
      const idempotencyKey = randomUUID();
      for (let n = 0; n < 2; n += 1)
        assert.equal(
          (
            await w.world.invoke(`${HIRE}_pump_confirm`, input as never, {
              idempotencyKey,
            })
          ).outcome,
          'succeeded',
        );
      const [check, ...more] = await checks(hire.id);
      assert.deepEqual([check!.pump, more.length], ['P-1', 0]);
      assert.equal(await w.state(CHECK, check!.id), 'new');
    },
  );

  await t.test(
    'cancelled later, the check stays as it is; the next booking has its own',
    async () => {
      const hire = await hired();
      await hire.hold(y.p1);
      await hire.confirm();
      const [first] = await checks(hire.id);
      await w.edit(CHECK, first!.id, { note: 'Hose is worn' });
      await hire.cancel();
      assert.deepEqual(await pumps(hire.id), ['P-1']);
      await hire.hold(y.p2);
      await hire.confirm();
      assert.deepEqual(await pumps(hire.id), ['P-1', 'P-2']);
      const { values } = await w.world.read(CHECK, first!.id);
      assert.equal(values[field(`${CHECK}_note`)], 'Hose is worn');
      await hire.cancel();
    },
  );

  await t.test(
    'exchanged before the hand-over: as the approver read, no check for the other one; the Return opens its own',
    async () => {
      const hire = await hired();
      await hire.hold(y.p1);
      await hire.confirm();
      await hire.exchange(y.p2);
      assert.deepEqual(await pumps(hire.id), ['P-1']);
      await hire.out();
      assert.equal(await y.pieces(), '2/1');
      // Out and back at one instant would have no order in the stock.
      await w.clock(later(today, week * 7 + 1));
      await hire.back();
      assert.equal(await y.pieces(), '3/0');
      assert.deepEqual(await pumps(hire.id), ['P-1', 'P-2']);
      assert.equal(await w.state(PUMP, y.p1), 'available');
      assert.equal(await w.state(PUMP, y.p2), 'in_check');
    },
  );

  await t.test('who may not add a check confirms nothing', async () => {
    const hire = await hired();
    await hire.hold(y.p3);
    const right = (on: boolean) =>
      w.pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
              WHERE permission_id = ANY($1)`,
        [
          (w.authored().operations as Json[])
            .filter((op) => op.operationId === `${N}operation.${CHECK}_create`)
            .map((op) => (op.permission as Json).targetId),
        ],
      );
    await right(false);
    try {
      assert.match(
        await refusal(hire.confirm()),
        /Confirm Pump was not recorded, because it also opens a Checks record and that was refused\. You need permission to add one\. Nothing was changed\./u,
      );
    } finally {
      await right(true);
    }
    assert.deepEqual(await checks(hire.id), []);
    // Still only held: the same step goes through now.
    await hire.confirm();
    assert.deepEqual(await pumps(hire.id), ['P-3']);
  });

  await t.test(
    'by clicking: the page says before the yes that a check is opened',
    async () => {
      const hire = await hired();
      await hire.hold(y.p3);
      const { o, page, close } = await clicksOn(w.app.baseUrl);
      try {
        await page.goto(w.urlOf(HIRE, hire.id).href);
        await o.press('Confirm Pump');
        await o.press('Review Confirm Pump');
        assert.match(await o.text(), /also opens one Checks record/u);
        assert.deepEqual(await checks(hire.id), []);
        await o.press('Confirm Confirm Pump');
        assert.match(await o.text(), /Confirm Pump: done/u);
        assert.deepEqual(await pumps(hire.id), ['P-3']);
      } finally {
        await close();
      }
    },
  );

  await t.test(
    'a yes/no starts as the customer’s, may be typed over, and stays',
    async () => {
      const said = async (id: string) => {
        const { values } = await w.world.read(HIRE, id);
        return ['', '_looked_up', '_comes_from'].map(
          (more) => values[field(`${HIRE}_pays_cash${more}`)] ?? null,
        );
      };
      const pays = async (answer: boolean | null) =>
        w.press('party_update', {
          ...(await w.onRecord('party', alder)),
          patch: { [field('custom_party_pays_cash')]: answer },
        });
      const from = 'Pays cash of Customer';
      await pays(true);
      const yes = (await hired()).id;
      assert.deepEqual(await said(yes), [true, true, from]);
      await w.edit(HIRE, yes, { pays_cash: false });
      assert.deepEqual(await said(yes), [false, true, `Typed over: ${from}`]);
      await pays(false);
      assert.deepEqual(await said(yes), [false, true, `Typed over: ${from}`]);
      assert.deepEqual(await said((await hired()).id), [false, false, from]);
      await pays(null);
      assert.equal((await said((await hired()).id))[0], null);
    },
  );
}
