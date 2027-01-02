// postgres-suite: postgres-833 (estimate 75 s)
/**
 * STOCK-REASON-1: a new company corrects its stock with a number alone, and an
 * owner says for each company whether it asks why. Made-up companies of one
 * customer, by what its page calls: off and on again, one company beside
 * another, who may not, and two people at the same moment.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';

import { fulfillmentTable } from '../../packages/postgres-provider/src/fulfillment.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { managerIsOwner } from '../helpers/daily-stock-world.js';
import { N } from '../helpers/engine-press.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  boxes,
  correctedStock,
  correcting,
  correctingApplication,
  sentence,
  whileItWaits,
} from '../helpers/stock-correct-world.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';
import { visibleText } from '../helpers/visible-text.js';

const WHY = ['reason', 'happened'];

test(
  'whether a company asks why its stock is corrected',
  { timeout: 300_000 },
  async (t) =>
    withOrderEntryFixture(
      async (fixture) => {
        const { app, pool, scope: tidewater, location: room } = fixture;
        const { tenantId, environmentId } = app.runtime.identity;
        const at = { tenantId, environmentId };
        const w = await correctedStock(fixture);
        const c = correcting(app.runtime, tidewater);
        await w.onlyPlace(room);
        const asks = async (company: string) =>
          (
            await pool.query<{ asked: string; revision: string }>(
              'SELECT adjustment_reason_requirement AS asked,revision::text FROM platform.inventory_posting_configurations WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)',
              [tenantId, environmentId, company],
            )
          ).rows[0]!;
        const history = async () =>
          (
            await pool.query<{ company: string; on: boolean; who: string }>(
              "SELECT company_id::text AS company,state='begun' AS on,principal_id::text AS who FROM platform.part_rows WHERE part='northstar.stock:part.correction_reason' ORDER BY change_no",
            )
          ).rows;
        /** The page as it is served. Its forms are of the real sign-in alone:
         * `staff-stock-reason` presses them; here it is their gateway. */
        const page = async (actor: 'buyer' | 'manager') =>
          (
            await fetch(new URL('/?customize=stock-tracking', app.baseUrl), {
              headers: { cookie: `northstar-demo-actor=${actor}` },
            })
          ).text();
        const press = (
          actor: 'buyer' | 'manager',
          company: string,
          asks: boolean,
        ) =>
          app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) =>
              app.runtime.stockTracking.reasons(view, {
                company,
                answer: asks ? 'told' : 'nothing',
              }),
          );
        const as = async <T>(
          principal: string,
          work: (client: pg.PoolClient) => Promise<T>,
          keep = true,
        ) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL ROLE north_star_runtime');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [tenantId, environmentId, principal],
            );
            const done = await work(client);
            await client.query(keep ? 'COMMIT' : 'ROLLBACK');
            return done;
          } catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            client.release();
          }
        };
        const somebodyWaits = async () => {
          for (let tried = 0; ; tried += 1) {
            const { rows } = await pool.query(
              'SELECT 1 FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0',
            );
            if (rows.length) return;
            assert.ok(
              tried < 400,
              'STOCK-REASON-1 nobody waited for the switch',
            );
            await new Promise((again) => setTimeout(again, 25));
          }
        };
        const set = (client: pg.PoolClient, company: string, on: boolean) =>
          client.query('SELECT platform.stock_reason_set($1,$2)', [
            company,
            on,
          ]);

        const peas = await w.product('Sugar peas');
        await t.test('a new company: a number alone', async () => {
          assert.equal((await asks(tidewater)).asked, 'codeOnly');
          assert.deepEqual(boxes(await c.read('addStock', peas)), ['quantity']);
          await c.done('addStock', peas, { quantity: '10' });
          await c.done('takeOffStock', peas, { quantity: '2' });
          assert.equal(await w.onHand(peas), 8);
        });

        const harbour = (
          await fixture.create(
            'legal_entity',
            {
              code: 'HARBOUR',
              name: 'Harbour Kites',
              status: `${N}option.legal_entity_status_active`,
              is_default: false,
            },
            {},
            false,
          )
        ).recordId;

        await t.test('the page of a stock document, not asked', async () => {
          const one = {
            item: peas,
            quantity: '1',
            place: room,
            reason: 'FOUND',
            words: null,
          };
          await w.byThePage(one);
          // The kernel always wants a code, and the page says which box it is.
          await assert.rejects(
            w.byThePage({ ...one, reason: null as never }),
            /INVENTORY_ADJUSTMENT_REASON_REQUIRED/u,
          );
          assert.equal(await w.onHand(peas), 9);
        });

        const kim = await managerIsOwner(fixture as never, pool, at);
        await t.test(
          'a company that is added begins as the first',
          async () => {
            assert.equal((await asks(harbour)).asked, 'codeOnly');
            await w.settings('codeAndNarrative');
            const { recordId: asking } = await fixture.create(
              'legal_entity',
              {
                code: 'JETTY',
                name: 'Jetty Lamps',
                status: `${N}option.legal_entity_status_active`,
                is_default: false,
              },
              {},
              false,
            );
            assert.equal((await asks(asking)).asked, 'codeAndNarrative');
            await w.settings('codeOnly');
          },
        );
        await t.test('a company without its stock row says so', async () => {
          await w.notSetUp(harbour);
          assert.match(
            (await press('manager', harbour, true)).refusal ?? 'it was changed',
            /its stock has to be set up first/u,
            'STOCK-REASON-1 another company was changed in its place',
          );
        });
        await w.setUp(harbour);

        await t.test('the owner says yes for one company', async () => {
          await w.settings('codeOnly');
          const before = await w.written(peas);
          const earlier = await history();
          assert.match(
            await page('manager'),
            new RegExp(
              `data-stock-reason-company="${tidewater}" data-asks="no"`,
              'u',
            ),
          );
          assert.equal((await press('manager', harbour, true)).refusal, null);
          assert.match(
            visibleText(await page('manager')),
            /UTC, Kim Specimen: asks why/u,
          );
          assert.deepEqual((await history()).slice(earlier.length), [
            { company: harbour, on: true, who: kim },
          ]);
          assert.deepEqual(await w.written(peas), before);
        });

        await t.test('two companies of one customer differ', async () => {
          assert.equal(
            (await asks(tidewater)).asked,
            'codeOnly',
            'STOCK-REASON-1 the yes for one company changed another',
          );
          const [here, there] = await Promise.all(
            [tidewater, harbour].map((company) =>
              c.read('addStock', peas, { company }),
            ),
          );
          assert.deepEqual(boxes(here!), ['company', 'quantity']);
          assert.deepEqual(boxes(there!), ['company', 'quantity', ...WHY]);
          await c.done('addStock', peas, { company: tidewater, quantity: '1' });
          await c.done('addStock', peas, {
            company: harbour,
            quantity: '1',
            reason: 'FOUND',
            happened: 'Behind the kites',
          });
        });

        await t.test(
          'off, on and off again; twice changes nothing',
          async () => {
            const { revision } = await asks(harbour);
            for (const on of [false, true, false, false])
              assert.equal((await press('manager', harbour, on)).refusal, null);
            assert.deepEqual(await asks(harbour), {
              asked: 'codeOnly',
              revision: String(Number(revision) + 3),
            });
            assert.deepEqual(
              (await history()).slice(-4).map(({ on }) => on),
              [true, false, true, false],
            );
            assert.deepEqual(
              boxes(await c.read('addStock', peas, { company: harbour })),
              ['company', 'quantity'],
            );
          },
        );

        await t.test('nobody but the owner, and no other company', async () => {
          const before = [await asks(tidewater), await history()];
          const other = await page('buyer');
          assert.match(other, /data-stock-reason-company/u);
          assert.doesNotMatch(
            other,
            /name="stockReasonCompany"|data-stock-reason-history|Kim Specimen/u,
          );
          assert.match(
            (await press('buyer', tidewater, true)).refusal ?? 'it was changed',
            /Only the owner can change this\. Nothing was changed/u,
            'STOCK-REASON-1 somebody without the owner seat switched it',
          );
          // Every right there is, and no seat; a robot put in the seat.
          const colleague = await seatStaffAccount(pool, at, 'every-right');
          const robot = randomUUID();
          await pool.query(
            "INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES ($1,$2,$3,'Assistant',$4)",
            [tenantId, environmentId, robot, kim],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
             SELECT m.tenant_id,m.environment_id,gen_random_uuid(),$3,m.role_id,NULL FROM platform.current_policy_memberships m
               JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id,r.role_key)=($1,$2,$4,'staff-owner')`,
            [tenantId, environmentId, robot, kim],
          );
          for (const who of [colleague, robot, randomUUID()])
            await assert.rejects(
              as(who, (client) => set(client, tidewater, true)),
              /stockReason\.ownerOnly/u,
            );
          await assert.rejects(
            as(kim, (client) => set(client, randomUUID(), true)),
            /stockReason\.companyUnknown/u,
          );
          // The row itself is no login's to write.
          await assert.rejects(
            as(kim, (client) =>
              client.query(
                "UPDATE platform.inventory_posting_configurations SET adjustment_reason_requirement='codeAndNarrative'",
              ),
            ),
            /permission denied/u,
          );
          assert.deepEqual([await asks(tidewater), await history()], before);
        });

        await t.test('one posts while the other switches', async () => {
          await w.settings('codeOnly');
          const before = await w.onHand(peas);
          let answer = '';
          // It has read what this company wants, and waits for the product that
          // somebody else is changing.
          const things = (await governedStorageTarget()).entities.find(
            ({ entityId }) => entityId === `${N}entity.item`,
          )!;
          const other = await pool.connect();
          try {
            await other.query('BEGIN');
            await other.query(
              `SELECT 1 FROM ${fulfillmentTable(things)} WHERE ${things.recordIdentity.column}=$1 FOR NO KEY UPDATE`,
              [peas],
            );
            const posting = w.byThePage({
              item: peas,
              quantity: '1',
              place: room,
              reason: 'FOUND',
              words: null,
            });
            await somebodyWaits();
            answer =
              (await press('manager', tidewater, true)).refusal ?? 'switched';
            await other.query('COMMIT');
            await posting;
          } finally {
            other.release();
          }
          assert.match(
            answer,
            /Somebody is saving right now\. Nothing was changed/u,
            'STOCK-REASON-1 it was switched under a posting',
          );
          assert.equal(await w.onHand(peas), before + 1);
          assert.equal((await asks(tidewater)).asked, 'codeOnly');
        });

        await t.test(
          'switched after the review, before the stock',
          async () => {
            await w.settings('codeOnly');
            const { yes } = await c.look('addStock', peas, {
              company: tidewater,
              quantity: '1',
            });
            const before = await w.onHand(peas);
            const answer = await whileItWaits(
              pool,
              {
                ...at,
                legalEntityId: tidewater,
                itemId: peas,
                locationId: room,
              },
              yes,
              async () => {
                assert.equal(
                  (await press('manager', tidewater, true)).refusal,
                  null,
                );
              },
            );
            assert.match(
              sentence(answer),
              /wants to know now why stock is corrected/u,
            );
            assert.equal(await w.onHand(peas), before);
            assert.equal(
              (await press('manager', tidewater, false)).refusal,
              null,
            );
          },
        );

        await t.test('one switches while the other posts', async () => {
          await w.settings('codeOnly');
          const { yes } = await c.look('addStock', peas, {
            company: tidewater,
            quantity: '1',
          });
          const before = await w.onHand(peas);
          let pressed: ReturnType<typeof yes> | undefined;
          await as(kim, async (client) => {
            await set(client, tidewater, true);
            pressed = yes();
            await somebodyWaits();
          });
          assert.match(
            sentence(await pressed!),
            /wants to know now why stock is corrected/u,
          );
          assert.equal(await w.onHand(peas), before);
          assert.equal((await asks(tidewater)).asked, 'codeAndNarrative');
        });

        await t.test('the page of a stock document, asked', async () => {
          await w.settings('codeAndNarrative');
          await assert.rejects(
            w.byThePage({
              item: peas,
              quantity: '1',
              place: room,
              reason: 'FOUND',
              words: null,
            }),
            /INVENTORY_ADJUSTMENT_REASON_REQUIRED/u,
          );
        });
      },
      'demo',
      0,
      0,
      correctingApplication(),
    ),
);
