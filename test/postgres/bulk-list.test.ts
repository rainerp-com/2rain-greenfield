// postgres-suite: postgres-820 (estimate 240 s)
// BULK-1 by clicking, in a real browser on the running application: a button a
// company made over the list of its own record type, done to all that match.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import { BOX, boxField, bulkRelease } from '../helpers/bulk-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';

const PRICE = boxField('price');
const DAY = boxField('day');

test('a button of a list, for all that match', async (t) => {
  await withAgentWorlds('bulk-list', async (worlds) => {
    const compiledApplication = bulkRelease();
    const world = await worlds.fresh('bulk-list', compiledApplication);
    const app = await startComposedApplication({
      databaseUrl: world.databaseUrl,
      tenantSlug: world.tenantSlug,
      compiledApplication,
      port: 0,
    } as never);
    const { o, page, close } = await clicksOn(app.baseUrl);
    const admin = new pg.Pool({ connectionString: world.databaseUrl, max: 1 });
    const main = page.locator('main');
    const text = async () => (await main.innerText()).replace(/\s+/gu, ' ');
    const box = async (name: string, values: Record<string, unknown>) => {
      const recordId = randomUUID();
      const made = await world.invoke(`${BOX}_create`, {
        recordId,
        legalEntityId: COMPANY,
        values: { [boxField('name')]: name, ...values } as never,
        relations: {},
      });
      assert.equal(made.outcome, 'succeeded');
      return recordId;
    };
    const boxes = async () =>
      new Map(
        (await world.list(`${NS}:query.${BOX}_list`)).map((one) => [
          String(one.values[boxField('name')]),
          [
            Number(one.values[PRICE]),
            String(one.values[DAY] ?? '').slice(0, 10),
            one.revision,
          ],
        ]),
      );
    const visit = (search: string) =>
      o.visit(
        `${app.baseUrl}/?${new URLSearchParams({
          surface: `${NS}:surface.${BOX}_list`,
          [`${NS}:parameter.${BOX}_list_legal_entity_scope`]: COMPANY,
          q: search,
        }).toString()}`,
      );
    /** The bar comes with the first ticked row. */
    const open = async (search: string, matching: string) => {
      await visit(search);
      await main.locator('.record-selector__input').first().check();
      await o.press(`Reprice: all ${matching} that match`);
    };
    // The installation tries out a new type itself; only what comes now counts.
    const began = new Date();
    try {
      for (let from = 0; from < 60; from += 6)
        await Promise.all(
          Array.from({ length: 6 }, (_, at) =>
            box(`Oak ${String(from + at)}`, {
              [PRICE]: '100',
              ...(from + at === 0 ? {} : { [DAY]: '2026-01-31' }),
            }),
          ),
        );
      await box('Pine', { [PRICE]: '100', [DAY]: '2026-01-31' });

      await t.test('ten percent up and a week later, read first', async () => {
        await open('Oak', '60');
        await page.getByLabel('Price: how').selectOption('percentUp');
        await page.getByLabel('Price', { exact: true }).fill('10');
        await page.getByLabel('Day: how').selectOption('later');
        await page.getByLabel('Day: days').fill('7');
        await o.press('Read what will happen');
        const read = await text();
        assert.match(read, /59 records of 60 will change/u);
        assert.match(read, /Day: Jan 31, 2026; Price: 100\.00 CAD/u);
        assert.match(read, /Day: Feb 7, 2026; Price: 110\.00 CAD/u);
        assert.match(read, /1 record: A field that the new value/u);
        assert.deepEqual((await boxes()).get('Oak 1'), [100, '2026-01-31', 1]);
        await o.press('Confirm: Reprice, 59 records');
        for (let tries = 0; !/finished/u.test(await text()); tries += 1) {
          assert.ok(tries < 40, await text());
          await o.press('Look again');
        }
        assert.match(await text(), /60 of 60 done, finished/u);
        assert.match(await text(), /Changed: 59\. Left as they are: 1\./u);
        const now = await boxes();
        assert.deepEqual(now.get('Oak 0'), [100, '', 1]);
        assert.deepEqual(now.get('Oak 59'), [110, '2026-02-07', 2]);
        assert.deepEqual(now.get('Pine'), [100, '2026-01-31', 1]);
        // A person did it, and the history of each record says so.
        const { rows } = await admin.query<{ channel: string; n: string }>(
          `SELECT i.channel, count(*) AS n FROM platform.trust_action_invocations i
            WHERE i.action_id = $1 AND i.recorded_at >= $2 GROUP BY 1`,
          [`${NS}:operation.${BOX}_update`, began],
        );
        assert.deepEqual(rows, [{ channel: 'UI', n: '59' }]);
      });

      await t.test('found again under the list, and put back', async () => {
        await visit('Oak');
        assert.match(await text(), /Change .*60 of 60 done, finished/u);
        await o.press('Look');
        await o.press('Put it back');
        assert.match(await text(), /59 records of 59 will change/u);
        await o.press('Confirm: Put back, 59 records');
        for (let tries = 0; !/finished/u.test(await text()); tries += 1) {
          assert.ok(tries < 40, await text());
          await o.press('Look again');
        }
        assert.deepEqual((await boxes()).get('Oak 59'), [100, '2026-01-31', 3]);
      });

      await t.test('what is no answer is asked again', async () => {
        await open('Pine', '1');
        await page.getByLabel('Price: how').selectOption('percentDown');
        await page.getByLabel('Price', { exact: true }).fill('101');
        await page.getByLabel('Day', { exact: true }).fill('2026-05-01');
        await o.press('Read what will happen');
        assert.match(await text(), /Fill in “Price”\./u);
        assert.deepEqual((await boxes()).get('Pine'), [100, '2026-01-31', 1]);
      });
    } catch (error) {
      console.error(await text().catch(() => 'no page'));
      throw error;
    } finally {
      await admin.end();
      await close();
      await app.close();
      await world.close();
    }
  });
});
