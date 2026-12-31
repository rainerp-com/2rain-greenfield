// postgres-suite: postgres-691 (estimate 90 s)
/**
 * BUTTON-ACTS-2, door 5: a company names and places the two acts on lots its
 * own way. One form gives one yes however often it is sent, a lot that was not
 * offered is refused, and a person who may bring no stock in dates nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { engineForm, engineHttp, N } from '../helpers/engine-press.js';
import {
  companyPage,
  itemPage,
  placeLotButtons,
  lotSetup,
} from '../helpers/lot-press.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { trackedStockWorld, words } from '../helpers/tracked-stock-world.js';

const OWN = `${N}action.custom_look_at_the_tin`;
const DATED = `${N}action.custom_stamp_the_tin`;

test('BUTTON-ACTS-2 lots', { timeout: 500_000 }, async (t) => {
  await withOrderEntryFixture(
    async (f) => {
      const w = await trackedStockWorld(f);
      const scope = {
        tenantId: f.app.runtime.identity.tenantId,
        environmentId: f.app.runtime.identity.environmentId,
      };
      await managerIsOwner(f as never, f.pool, scope);
      const paint = await w.item('batch', 'Paint');
      const other = await w.item('batch', 'Varnish');
      const COOKIE = 'northstar-demo-actor=manager';
      const http = engineHttp(f.app.baseUrl, { cookie: COOKIE });
      const day = async (after: number) =>
        (
          await f.pool.query<{ day: string }>(
            `SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`,
            [scope.tenantId, after],
          )
        ).rows[0]!.day;
      const yesterday = await day(-1);
      const at = new Date().toISOString();
      for (const [item, lot] of [
        [paint, 'T-1'],
        [other, 'V-1'],
      ] as const) {
        const recordId = randomUUID();
        const header = await f.create(
          'inventory_transaction',
          {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'SETUP',
            reason_narrative: 'Counted in',
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: `${N}option.inventory_transaction_state_draft`,
            type: `${N}option.inventory_transaction_type_adjustment`,
          },
          {},
          true,
          recordId,
        );
        await f.create(
          'inventory_transaction_line',
          {
            item_id: item,
            to_location_id: f.location,
            line_number: '1',
            quantity: '6',
            unit_id: 'EA',
            tracking_number: lot,
          },
          { transaction: recordId },
        );
        await w.operate('inventory_transaction_post', header, 'manager');
      }
      const button = (html: string, id: string) =>
        html.includes(`name="stepButton" value="${id}"`);
      const page = async () =>
        (
          await fetch(new URL(itemPage(paint), f.app.baseUrl), {
            headers: { cookie: COOKIE },
          })
        ).text();
      const yeses = async () =>
        (
          await f.pool.query<{ lot: string; quantity: string }>(
            'SELECT lot,trim_scale(quantity)::text AS quantity FROM platform.stock_expired_yes',
          )
        ).rows;

      await t.test('no lots with a day here: no button', async () => {
        const html = await page();
        assert.deepEqual(
          [button(html, OWN), button(html, DATED)],
          [false, false],
        );
      });
      await openDailyStock(f.pool, scope, ['lotExpiry']);
      const { turn } = lotSetup(f.app.baseUrl, COOKIE, f.scope);
      const on = await turn(paint, true);
      assert.ok(on.given, words(on.html).slice(0, 900));

      await t.test(
        'the company’s own words on the page and the form',
        async () => {
          const html = await page();
          assert.ok(button(html, OWN) && button(html, DATED));
          assert.match(words(html), /Look at the tin/u);
          const asked = await http.open(itemPage(paint), OWN);
          assert.match(words(asked.html), /Look at the tin/u);
          assert.match(
            words(asked.html),
            /No expired lot of this item is on hand/u,
          );
        },
      );

      await t.test(
        'a day, then one form sent twice gives one yes',
        async () => {
          const dated = await http.review(itemPage(paint), DATED, {
            company: f.scope,
            lot: 'T-1',
            expires: yesterday,
          });
          assert.match(
            words(dated.html),
            new RegExp(`no day ${yesterday}`, 'u'),
          );
          const stamp = engineForm(dated.html, 'review');
          assert.match(
            (await http.post(itemPage(paint), stamp)).html,
            /data-step-done/u,
          );
          const review = await http.review(itemPage(paint), OWN, {
            company: f.scope,
            lot: 'T-1',
            quantity: '2',
            reason: 'Smelled it, still good',
          });
          const form = engineForm(review.html, 'review');
          assert.ok(form.stepDigest, words(review.html).slice(0, 800));
          assert.deepEqual(await yeses(), []);
          const both = await Promise.all([
            http.post(itemPage(paint), form),
            http.post(itemPage(paint), form),
          ]);
          assert.ok(both.some(({ html }) => / data-step-done/u.test(html)));
          assert.equal(
            (await yeses()).length,
            1,
            'one form gave two yeses to an expired lot',
          );
          const third = await http.post(itemPage(paint), form);
          assert.match(
            words(third.html),
            /Your yes for 2 of lot T-1 was given/u,
          );
          assert.deepEqual(await yeses(), [{ lot: 'T-1', quantity: '2' }]);
          // The day of the lot has changed since: that review is no yes to it.
          const old = await http.review(itemPage(paint), OWN, {
            company: f.scope,
            lot: 'T-1',
            quantity: '3',
            reason: 'Smelled it, still good',
          });
          const again = await http.review(itemPage(paint), DATED, {
            company: f.scope,
            lot: 'T-1',
            expires: await day(-2),
            reason: 'Read wrong on the tin',
          });
          await http.post(itemPage(paint), engineForm(again.html, 'review'));
          const late = await http.post(
            itemPage(paint),
            engineForm(old.html, 'review'),
          );
          assert.doesNotMatch(late.html, / data-step-done/u);
          assert.equal((await yeses()).length, 1);
        },
      );

      await t.test(
        'a lot or a company that was not offered is refused',
        async () => {
          for (const forged of [
            { company: f.scope, lot: 'V-1' },
            { company: randomUUID(), lot: 'T-1' },
          ]) {
            const { html } = await http.review(itemPage(paint), OWN, {
              ...forged,
              quantity: '1',
              reason: 'Made up by hand',
            });
            assert.equal(engineForm(html, 'review').stepDigest, undefined);
          }
          assert.deepEqual(
            (await yeses()).filter(({ quantity }) => quantity === '1'),
            [],
          );
        },
      );

      await t.test(
        'who may bring no stock in finds no button for the day, and a form sent by hand dates nothing',
        async () => {
          const buyer = await f.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=buyer' } },
            (view) => Promise.resolve(view.principalId),
          );
          const role = randomUUID();
          await f.pool.query(
            "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'looks-only')",
            [scope.tenantId, scope.environmentId, role],
          );
          await f.pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT DISTINCT tenant_id,environment_id,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
              WHERE (tenant_id,environment_id)=($1,$2) AND revoked_at IS NULL
                AND split_part(permission_id,':permission.',2) NOT IN ('goods_receipt_post','inventory_transaction_post','stock_count_post')`,
            [scope.tenantId, scope.environmentId, role],
          );
          await f.pool.query(
            'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
            [scope.tenantId, scope.environmentId, buyer],
          );
          await f.pool.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
            [scope.tenantId, scope.environmentId, buyer, role],
          );
          const theirs = engineHttp(f.app.baseUrl, {
            cookie: 'northstar-demo-actor=buyer',
          });
          const html = await (
            await fetch(new URL(itemPage(paint), f.app.baseUrl), {
              headers: { cookie: 'northstar-demo-actor=buyer' },
            })
          ).text();
          assert.deepEqual(
            [button(html, OWN), button(html, DATED)],
            [true, false],
          );
          const forged = await theirs.review(itemPage(paint), DATED, {
            company: f.scope,
            lot: 'T-1',
            expires: '2098-01-31',
            reason: 'Made up by hand',
          });
          assert.equal(engineForm(forged.html, 'review').stepDigest, undefined);
          const { rows } = await f.pool.query(
            "SELECT 1 FROM platform.stock_lot_dates WHERE expires_on='2098-01-31'",
          );
          assert.equal(rows.length, 0);
          // Nor by a list, on the page of the company: that right is the same.
          assert.equal((await turn(paint, true)).status, 200);
          const list = lotSetup(
            f.app.baseUrl,
            'northstar-demo-actor=buyer',
            f.scope,
          );
          const page = await (
            await fetch(new URL(companyPage(f.scope), f.app.baseUrl), {
              headers: { cookie: 'northstar-demo-actor=buyer' },
            })
          ).text();
          assert.match(page, /class="shell-account/u);
          assert.doesNotMatch(page, /Dates of lots from a list/u);
          const pasted = await list.list('PAINT; T-1; 2098-01-31');
          assert.equal(pasted.given, false);
          assert.equal(
            (
              await f.pool.query(
                "SELECT 1 FROM platform.stock_lot_dates WHERE expires_on='2098-01-31'",
              )
            ).rows.length,
            0,
          );
        },
      );
    },
    undefined,
    undefined,
    undefined,
    installableRelease([], (authored) => {
      placeLotButtons(authored);
      // Renamed, and the first two on the page instead of the last.
      const surface = (
        authored.surfaces as {
          surfaceId: string;
          popupActions: Record<string, unknown>[];
        }[]
      ).find(({ surfaceId }) => surfaceId === `${N}surface.item_detail`)!;
      const isOwn = ({ target }: Record<string, unknown>) =>
        ['dateLot', 'allowExpiredLot'].includes(
          (target as { action: string }).action,
        );
      const own = surface.popupActions.filter(isOwn);
      surface.popupActions = surface.popupActions.filter((one) => !isOwn(one));
      Object.assign(own[0]!, {
        actionId: DATED,
        label: { schemaVersion: 'v6', text: 'Stamp the tin' },
      });
      Object.assign(own[1]!, {
        actionId: OWN,
        label: { schemaVersion: 'v6', text: 'Look at the tin' },
      });
      surface.popupActions.unshift(...own);
    }),
  );
});
