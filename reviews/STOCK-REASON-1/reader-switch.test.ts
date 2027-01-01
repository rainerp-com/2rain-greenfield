/**
 * READ-STOCK-REASON-1, the reader's own cases (copy into test/postgres to run).
 * A customer with five companies, on the made-up type of the helper: the switch
 * by every road, many presses against it, an older draft, exact decimals.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';

import { managerIsOwner } from '../helpers/daily-stock-world.js';
import { N } from '../helpers/engine-press.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';
import {
  boxes,
  correctedStock,
  correcting,
  correctingApplication,
  correctingPages,
  notSaidBefore,
} from '../helpers/stock-correct-world.js';
import { visibleText } from '../helpers/visible-text.js';

test('the reader: the switch', { timeout: 600_000 }, async (t) =>
  withOrderEntryFixture(
    async (fixture) => {
      const { app, pool, scope: tide, location: room } = fixture;
      const { tenantId, environmentId } = app.runtime.identity;
      const at = { tenantId, environmentId };
      const w = await correctedStock(fixture);
      const c = correcting(app.runtime, tide);
      await w.onlyPlace(room);
      const target = await governedStorageTarget();
      const kim = await managerIsOwner(fixture as never, pool, at);
      const asked = async (company: string) =>
        (
          await pool.query<{ a: string }>(
            'SELECT adjustment_reason_requirement AS a FROM platform.inventory_posting_configurations WHERE legal_entity_id=$1',
            [company],
          )
        ).rows[0]!.a;
      const rowsOf = async (company: string) =>
        (
          await pool.query<{ on: boolean }>(
            "SELECT turned_on AS on FROM platform.stock_part_switches WHERE part='correctionReason' AND company_id=$1 ORDER BY change_no",
            [company],
          )
        ).rows.map(({ on }) => on);
      const as = async <T>(
        who: string,
        work: (client: pg.PoolClient) => Promise<T>,
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL ROLE north_star_runtime');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [tenantId, environmentId, who],
          );
          const done = await work(client);
          await client.query('COMMIT');
          return done;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      };
      const set = (who: string, company: string, on: boolean) =>
        as(who, async (db) =>
          (
            await db.query<{ done: boolean }>(
              'SELECT platform.stock_reason_set($1,$2) AS done',
              [company, on],
            )
          ).rows[0]!.done,
        );
      const press = (company: string, asks: boolean) =>
        app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) => app.runtime.stockTracking.reasons(view, { company, asks }),
        );

      await t.test('what was sent unasked, each way the switch turns', async () => {
        const pages = correctingPages(app.baseUrl, tide);
        const plums = await w.product('Plum stones');
        const sly = { reason: 'THEFT', happened: 'Somebody took them' };
        // Not asked: dropped, and the review says what is written.
        let seen = await pages.look('addStock', plums, { quantity: '7.50', ...sly });
        assert.equal(seen.facts.get('Reason'), 'Added');
        assert.ok(!seen.facts.has('What happened'));
        assert.ok(seen.facts.get('Day') && seen.facts.get('Company'));
        // Sent with the yes: neither read nor written.
        const done = await seen.yes({
          'ask:reason': 'THEFT',
          'ask:happened': 'Somebody took them',
        });
        console.log('OUT yes with more', done.done, done.words);
        if (done.done)
          assert.deepEqual(
            await notSaidBefore(pool, target, plums, 'addStock', seen.facts),
            [],
          );
        // Not asked at the review, asked at the yes.
        const base = await w.onHand(plums);
        seen = await pages.look('addStock', plums, { quantity: '1', ...sly });
        await press(tide, true);
        let late = await seen.yes();
        console.log('OUT on between', late.done, late.words);
        assert.equal(late.done, false);
        // Asked and answered at the review, not asked at the yes.
        seen = await pages.look('addStock', plums, {
          quantity: '1',
          reason: 'FOUND',
          happened: 'Under the bench',
        });
        assert.equal(seen.facts.get('What happened'), 'Under the bench');
        await press(tide, false);
        late = await seen.yes();
        console.log('OUT off between', late.done, late.words);
        if (late.done)
          assert.deepEqual(
            await notSaidBefore(pool, target, plums, 'addStock', seen.facts),
            [],
          );
        else assert.equal(await w.onHand(plums), base);
        // A reason no list offers, where it is asked.
        await press(tide, true);
        for (const reason of ['OPENING', 'ADDED', 'NO_SUCH']) {
          const odd = await pages.look('addStock', plums, {
            quantity: '1',
            reason,
            happened: 'x',
          });
          console.log('OUT odd reason', reason, odd.reviewed, odd.facts.get('Reason'));
        }
        await press(tide, false);
      });

      await t.test('exact: thirds of a metre, and the smallest piece', async () => {
        const twine = await w.product('Loft twine', 'none', 'M');
        for (let i = 0; i < 3; i += 1)
          await c.done('addStock', twine, { quantity: '0.1' });
        await c.done('takeOffStock', twine, { quantity: '0.3' });
        assert.equal(await w.onHand(twine), 0);
        for (const quantity of [
          '0',
          '0.0',
          '-1',
          '1e3',
          '1,5',
          '0.0000000000000000001',
          '99999999999999999999999999999999999999',
        ]) {
          const one = await c.read('addStock', twine, { quantity });
          const o = one as { kind: string; sentence?: string; problem?: string };
          console.log('OUT quantity', quantity, o.kind, o.sentence ?? o.problem ?? '');
          if (o.kind === 'review') {
            const { yes } = await c.look('addStock', twine, { quantity });
            const answer = await yes();
            console.log('OUT   yes', JSON.stringify(answer).slice(0, 200));
          }
        }
        assert.equal(await w.onHand(twine), 0);
      });

      const companies = [tide];
      for (const [i, name] of ['Harbour Kites', 'Loft Nine', 'Pine Dock', 'Reed Works'].entries()) {
        const id = (
          await fixture.create(
            'legal_entity',
            {
              code: `CO-${String(i)}`,
              name,
              status: `${N}option.legal_entity_status_active`,
              is_default: false,
            },
            {},
            false,
          )
        ).recordId;
        await w.setUp(id);
        companies.push(id);
      }

      await t.test('five companies: each alone, by its page', async () => {
        for (const one of companies) assert.equal(await asked(one), 'codeOnly');
        await press(companies[3]!, true);
        assert.deepEqual(
          await Promise.all(companies.map(asked)),
          ['codeOnly', 'codeOnly', 'codeOnly', 'codeAndNarrative', 'codeOnly'],
        );
        const html = await (
          await fetch(new URL('/?customize=stock-tracking', app.baseUrl), {
            headers: { cookie: 'northstar-demo-actor=manager' },
          })
        ).text();
        assert.equal(html.match(/data-stock-reason-company/gu)?.length, 5);
        console.log('OUT page', visibleText(html).slice(-1800));
        await press(companies[3]!, false);
        // Goods of one company are not taken by the button for another.
        const reels = await w.product('Kite reels');
        await c.done('addStock', reels, { company: tide, quantity: '3' });
        const other = await c.read('takeOffStock', reels, {
          company: companies[1]!,
          quantity: '1',
        });
        console.log('OUT other company', JSON.stringify(other).slice(0, 220));
        assert.equal(other?.kind, 'refused');
        assert.equal(await w.onHand(reels), 3);
      });

      await t.test('two owners at once: one change, one row', async () => {
        const second = await seatStaffAccount(pool, at, 'staff-owner');
        const one = companies[2]!;
        const before = (await rowsOf(one)).length;
        const answers = await Promise.all(
          [kim, second, kim, second].map((who) => set(who, one, true)),
        );
        assert.equal(answers.filter(Boolean).length, 1, JSON.stringify(answers));
        assert.deepEqual((await rowsOf(one)).slice(before), [true]);
        assert.equal(await asked(one), 'codeAndNarrative');
        await set(second, one, false);
      });

      await t.test('many presses against a switch that turns', async () => {
        const corks = await w.product('Corks');
        let stop = false;
        const said = new Map<string, number>();
        const count = (k: string) => said.set(k, (said.get(k) ?? 0) + 1);
        const turning = (async () => {
          for (let on = true; !stop; on = !on) {
            const { refusal } = await press(tide, on);
            count(refusal ?? 'switched');
            await new Promise((r) => setTimeout(r, 60));
          }
        })();
        let done = 0;
        const person = async (who: 'buyer' | 'manager') => {
          for (let i = 0; i < 12; i += 1) {
            try {
              const seen = await c.read('addStock', corks, {
                company: tide,
                quantity: '1',
              }, who);
              if (seen?.kind !== 'review') {
                count(`read ${String(seen?.kind)} ${'sentence' in (seen ?? {}) ? (seen as { sentence: string }).sentence : ''}`);
                continue;
              }
              const { yes } = await c.look('addStock', corks, {
                company: tide,
                quantity: '1',
              }, who);
              const answer = await yes();
              if (answer?.kind === 'done') done += 1;
              count(`yes ${String(answer?.kind)} ${JSON.stringify((answer as { sentence?: string }).sentence ?? '')}`);
            } catch (error) {
              count(`threw ${String(error).slice(0, 160)}`);
            }
          }
        };
        await Promise.all([person('buyer'), person('manager'), person('buyer'), person('manager')]);
        stop = true;
        await turning;
        console.log('OUT race', done, JSON.stringify([...said], null, 1));
        assert.equal(await w.onHand(corks), done);
        // Nothing without words was written while it was asked: papers and the
        // history in the order of the database.
        const rows = await rowsOf(tide);
        for (let i = 1; i < rows.length; i += 1)
          assert.notEqual(rows[i], rows[i - 1], 'two rows say the same');
        await press(tide, false);
      });

      await t.test('a draft saved before it was asked is not stuck', async () => {
        const lids = await w.product('Lids');
        const recordId = randomUUID();
        const now = new Date().toISOString();
        const header = await fixture.create(
          'inventory_transaction',
          {
            actor_id: await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              (view) => Promise.resolve(view.principalId),
            ),
            effective_at: now,
            recorded_at: now,
            reason_code: 'FOUND',
            reason_narrative: null,
            source_type: 'inventoryTransaction',
            source_id: recordId,
            state: `${N}option.inventory_transaction_state_draft`,
            type: `${N}option.inventory_transaction_type_adjustment`,
          },
          {},
          true,
          recordId,
        );
        await fixture.create(
          'inventory_transaction_line',
          { to_location_id: room, item_id: lids, line_number: '1', quantity: '2', unit_id: 'EA' },
          { transaction: recordId },
        );
        await press(tide, true);
        const post = (revision: number) =>
          fixture.invoke('inventory_transaction_post', {
            recordId,
            expectedRevision: revision,
          });
        await assert.rejects(
          post(header.revision),
          /INVENTORY_ADJUSTMENT_REASON_REQUIRED/u,
        );
        const edited = await fixture.invoke('inventory_transaction_update', {
          recordId,
          expectedRevision: header.revision,
          patch: {
            [`${N}field.inventory_transaction_reason_narrative`]: 'In a box',
          },
        });
        assert.equal(edited.outcome, 'succeeded');
        await post(header.revision + 1);
        assert.equal(await w.onHand(lids), 2);
        await press(tide, false);
      });

      await t.test('no road to the column but the switch', async () => {
        const colleague = await seatStaffAccount(pool, at, 'every-right');
        for (const sql of [
          "INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,turned_on,principal_id) VALUES(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'correctionReason',true,gen_random_uuid())",
          'UPDATE platform.inventory_posting_configurations SET revision=revision',
          `SELECT platform.stock_part_set('${tide}','correctionReason',NULL,true)`,
          "SELECT platform.provision_inventory_scope(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'a','a','UTC','00:00','0',1::smallint,'reject',1,'codeOnly','codeOnly','codeOnly','codeOnly','codeOnly',NULL,NULL,NULL,NULL,NULL)",
        ])
          await assert.rejects(
            as(kim, (db) => db.query(sql)),
            /permission denied|stockLot\.notOpen/u,
            sql,
          );
        // What a colleague reads: whether it asks; nobody's name.
        const { rows } = await as(colleague, (db) =>
          db.query<{ changes: unknown }>('SELECT * FROM platform.stock_reasons_shown()'),
        );
        assert.equal(rows.length, 5);
        assert.ok(rows.every(({ changes }) => changes === null));
        // Nobody: nothing.
        assert.equal(
          (await as(randomUUID(), (db) => db.query('SELECT * FROM platform.stock_reasons_shown()'))).rows.length,
          0,
        );
        for (const role of ['north_star_module_runtime', 'north_star_workflow_worker']) {
          const { rows: may } = await pool.query<{ a: boolean; b: boolean }>(
            "SELECT has_function_privilege($1,'platform.stock_reason_set(uuid,boolean)','EXECUTE') AS a,has_function_privilege($1,'platform.stock_reasons_shown()','EXECUTE') AS b",
            [role],
          );
          assert.deepEqual(may, [{ a: false, b: false }], role);
        }
        // An archived company, and a null.
        await assert.rejects(as(kim, (db) => db.query('SELECT platform.stock_reason_set($1,NULL)', [tide])), /companyUnknown/u);
        assert.deepEqual(boxes(await c.read('addStock', await w.product('Last'), { company: tide })), ['company', 'quantity']);
      });
    },
    'demo',
    0,
    0,
    correctingApplication(),
  ),
);
