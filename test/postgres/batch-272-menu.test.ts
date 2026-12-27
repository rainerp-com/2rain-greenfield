// postgres-suite: postgres-325 (estimate 130 s)
/**
 * BATCH-272: the menu's question about the pick list and the dates of lots is
 * carried by the statement that opens a page's read snapshot. The two links
 * still come and go with the owner's switch on the very next page, and only
 * for a person who works in the company that added the part.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  RequestWorkMeter,
  runWithRequestWorkMeter,
} from '../../packages/postgres-provider/src/request-work-meter.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';

const as = (actor: 'buyer' | 'manager') => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
const BUYER = as('buyer');
const MANAGER = as('manager');
const ITEMS = '/?surface=northstar.app:surface.item_list';

test('BATCH-272 menu', { timeout: 600_000 }, async (t) => {
  await withOrderEntryFixture(async ({ app, pool, scope: company }) => {
    const { runtime } = app;
    const scope = {
      tenantId: runtime.identity.tenantId,
      environmentId: runtime.identity.environmentId,
    };
    const { dailyStock } = runtime;
    const person = (who: typeof BUYER) =>
      runtime.entry.run(who, (view) => Promise.resolve(view.principalId));
    /** The two links in the menu of this person's next page. */
    const links = async (who: typeof BUYER, path = '') => {
      const response = await fetch(app.baseUrl + path, who);
      const html = await response.text();
      assert.equal(response.status, 200);
      assert.match(html, /class="shell-account/u, 'the page has its menu');
      return [
        ...html.matchAll(
          /<a href="[^"]*">(Pick list|Expiry dates of lots)<\/a>/gu,
        ),
      ].map(([, name]) => name);
    };
    /** What a page is told, and what the same read says alone. */
    const told = async (who: typeof BUYER) => {
      const ask = () =>
        runtime.entry.run(who, (view) => dailyStock.shown(view));
      const alone = await ask();
      assert.deepEqual(await runtime.readSnapshot(ask), alone);
      return alone;
    };
    const item = randomUUID();
    const turn = async (
      part: 'lotExpiry' | 'pickList',
      on: boolean,
      where = company,
    ) =>
      assert.equal(
        await runtime.entry.run(MANAGER, (view) =>
          dailyStock.setPart(view, {
            company: where,
            part,
            // Off needs no lot-followed item; on is written below.
            itemId: part === 'lotExpiry' ? item : null,
            on,
          }),
        ),
        null,
      );
    /** Everything the buyer does, in this one company only. */
    const buyerWorksIn = (where: string | null) =>
      pool.query(
        `UPDATE platform.current_policy_memberships SET legal_entity_id=$4
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
        [scope.tenantId, scope.environmentId, buyer, where],
      );
    const buyer = await person(BUYER);
    const owner = await managerIsOwner({ app } as never, pool, scope);
    await switchStockTracking(pool, scope, owner, company);

    await t.test('closed here: no link, for the owner either', async () => {
      assert.deepEqual(await links(MANAGER), []);
      assert.deepEqual(await links(BUYER), []);
    });
    await openDailyStock(pool, scope, ['lotExpiry', 'pickList']);
    await t.test('open: the owner’s menu leads to both at once', async () => {
      assert.deepEqual(await links(MANAGER), [
        'Pick list',
        'Expiry dates of lots',
      ]);
      assert.deepEqual(await links(BUYER), [], 'no company added one yet');
    });
    await t.test(
      'the links come and go with the owner’s switch, on the next page',
      async () => {
        await turn('pickList', true);
        assert.deepEqual(await links(BUYER), ['Pick list']);
        // The date of one item; its own page asks more of the item (0306).
        await pool.query(
          `INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
           VALUES($1,$2,$3,'lotExpiry',$4,true,$5)`,
          [scope.tenantId, scope.environmentId, company, item, owner],
        );
        assert.deepEqual(await links(BUYER), [
          'Pick list',
          'Expiry dates of lots',
        ]);
        await turn('pickList', false);
        assert.deepEqual(await links(BUYER), ['Expiry dates of lots']);
        await turn('lotExpiry', false);
        assert.deepEqual(await links(BUYER), []);
        await turn('pickList', true);
        assert.deepEqual(await links(BUYER), ['Pick list']);
      },
    );
    await t.test(
      'a person of another company, and one with no role, get no link',
      async () => {
        assert.equal((await told(BUYER)).added.length, 1);
        const before = await pool.query<{ id: string; at: string | null }>(
          `SELECT membership_id AS id, legal_entity_id AS at FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
          [scope.tenantId, scope.environmentId, buyer],
        );
        await buyerWorksIn(randomUUID());
        assert.deepEqual((await told(BUYER)).added, []);
        assert.equal((await told(BUYER)).owner, false);
        // Items are shared: this page serves a person of any company.
        assert.deepEqual(await links(BUYER, ITEMS), []);
        await buyerWorksIn(company);
        assert.deepEqual(await links(BUYER, ITEMS), ['Pick list']);
        assert.equal((await told(BUYER)).added.length, 1);
        await pool.query(
          `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
          [scope.tenantId, scope.environmentId, buyer],
        );
        assert.deepEqual((await told(BUYER)).added, []);
        await pool.query(
          `UPDATE platform.current_policy_memberships SET revoked_at=NULL
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
          [scope.tenantId, scope.environmentId, buyer],
        );
        for (const { id, at } of before.rows)
          await pool.query(
            'UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE membership_id=$1',
            [id, at],
          );
      },
    );
    await t.test(
      'one held snapshot: two people keep their own answers, and a write is seen',
      async () => {
        const seen = await runtime.readSnapshot(async () => {
          const ask = (who: typeof BUYER) =>
            runtime.entry.run(who, (view) => dailyStock.shown(view));
          const first = [
            (await ask(MANAGER)).owner,
            (await ask(BUYER)).owner,
            (await ask(MANAGER)).owner,
          ];
          await turn('pickList', false);
          return [...first, (await ask(BUYER)).added.length];
        });
        assert.deepEqual(seen, [true, false, true, 0]);
      },
    );
    await t.test('on a page the question is no statement of its own', () =>
      runtime.readSnapshot(() =>
        runtime.entry.run(BUYER, async (view) => {
          // The page's first read opens its snapshot.
          await dailyStock.parts(view, company);
          const meter = new RequestWorkMeter();
          await runWithRequestWorkMeter(meter, () => dailyStock.shown(view));
          assert.equal(meter.counts().statements, 0);
          await runWithRequestWorkMeter(meter, () =>
            dailyStock.parts(view, company),
          );
          assert.equal(meter.counts().statements, 1, 'the meter counts here');
        }),
      ),
    );
  });
});
