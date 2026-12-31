// postgres-suite: postgres-701 (estimate 260 s)
/**
 * PICK-LIST-1 on PostgreSQL: one list for the day over the kinds of record a
 * company chose. A distributor's orders and its kits to build; by place and
 * item, the older order first; a box of twelve; two companies; and who may not
 * see all of it reads a sentence and no part of the list.
 * Lots, many lines, rights and the second company: pick-sheet-lots.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { pickSheetRead } from '../../packages/postgres-provider/src/pick-sheet-read.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  choosePicks,
  managerIsOwner,
  openDailyStock,
  sheetRows,
} from '../helpers/daily-stock-world.js';
import {
  engineHttp,
  placedButton,
  pressOnPage,
} from '../helpers/engine-press.js';
import { companyPage } from '../helpers/lot-press.js';
import { ent } from '../helpers/line-stock-fixture.js';
import { MANAGER, NS } from '../helpers/line-stock-world.js';
import { MONDAY, TUESDAY, withPickSheet } from '../helpers/pick-sheet-world.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { words } from '../helpers/tracked-stock-world.js';

test('PICK-LIST-1 the list of the day', { timeout: 900_000 }, async (t) => {
  await withPickSheet(
    'pick-sheet',
    async ({
      w,
      pool,
      runtimePool,
      succeeded,
      EA,
      base,
      scope,
      south,
      item,
      goods,
      make,
      move,
      page,
      day,
      STAGES,
      KITS,
    }) => {
      const filter = await goods('FILTER', '5');
      const belt = await goods('BELT', '10');
      // The younger number is made first: the older order goes first, not the
      // one whose name or day comes first.
      const first = await make('repair_order', 'Order 101', MONDAY, [
        [filter, '4'],
        [belt, '2'],
      ]);
      await make('repair_order', 'Order 100b', MONDAY, [[filter, '3']]);
      const off = await make('repair_order', 'Order 103', MONDAY, [
        [filter, '9'],
      ]);
      await move('repair_order', 'cancel', off.recordId);
      await make('repair_order', 'Order 104', MONDAY, [[filter, '6']], south);

      await openDailyStock(pool, scope, ['pickList']);
      await t.test(
        'the database itself lets nobody but the owner choose',
        async () => {
          assert.match(
            (await w.app.runtime.entry.run(MANAGER, (view) =>
              pickSheetRead(runtimePool, w.app.runtime.queryGateway).setSource(
                view,
                COMPANY,
                {
                  entityId: ent('repair_order'),
                  stages: STAGES.stages,
                  dayField: STAGES.by,
                  unitPlaces: {},
                },
                true,
              ),
            )) ?? 'changed',
            /^Only the owner can change this/u,
          );
        },
      );
      await t.test(
        'nobody but the owner chooses; nobody else opens the page',
        async () => {
          const open = await choosePicks(base, ent('repair_order'), STAGES);
          assert.equal(open.given, false, 'not the owner yet');
          assert.match(
            words((await page(day)).html),
            /Nobody has said yet which records take something from stock/u,
          );
          const owner = await managerIsOwner(w, pool, scope);
          await switchStockTracking(pool, scope, owner, COMPANY);
          // Asked for one kind of record: its own stages, dates and no more.
          const { said, html: form } = await choosePicks(
            base,
            ent('repair_order'),
            { stages: [] },
          );
          assert.match(said, /Tick at least one stage/u);
          assert.match(said, /Open.*Parts used.*Done/u);
          // Marked as cancelled by the design: never offered.
          assert.doesNotMatch(form, /_cancelled/u);
          const cancelled = await choosePicks(base, ent('repair_order'), {
            ...STAGES,
            stages: [`${NS}state.custom_repair_order_cancelled`],
          });
          assert.equal(cancelled.given, false);
          assert.match(
            cancelled.said,
            /have other stages now, or a cancelled one was named/u,
          );
          // Review on the first form, where only the kind is asked.
          const early = await pressOnPage(
            (form) =>
              engineHttp(base, MANAGER.headers).post(
                companyPage(COMPANY),
                form,
              ),
            placedButton('takesFromStock', 'legal_entity', 'detail'),
            { type: ent('repair_order') },
          );
          assert.match(words(early.done.html), /Say whether what it needs/u);
          assert.doesNotMatch(early.done.html, / data-step-review/u);
          assert.equal(
            (await choosePicks(base, ent('repair_order'), STAGES)).given,
            true,
          );
        },
      );

      await t.test(
        'Monday, North: 7 needed, 5 there, 2 short: 101 takes 4, the younger 1 of 3',
        async () => {
          const { html, status } = await page({ ...day, place: 'North' });
          assert.equal(status, 200);
          assert.deepEqual(sheetRows(html), [
            ['North', 'BELT (BELT)', `2 ${EA}`, '10', '0', 'Order 101 takes 2'],
            [
              'North',
              'FILTER (FILTER)',
              `7 ${EA}`,
              '5',
              '2',
              'Order 100b takes 1 of 3; Order 101 takes 4',
            ],
          ]);
          assert.match(words(html), /Made \d{4}-\d\d-\d\d \d\d:\d\d/u);
          const main = html.slice(html.indexOf('<main'));
          assert.doesNotMatch(words(main), /103|CAD|USD|cost/iu);
          // Order 104 lies in South: a choice there is, and no row.
          assert.doesNotMatch(
            words(main.split('data-source-report>')[1]!),
            /104|South/u,
          );
          assert.match(words(main), /Only what was chosen is listed/u);
        },
      );
      await t.test('all places: South stands apart', async () => {
        const rows = sheetRows((await page(day)).html);
        assert.deepEqual(rows.at(-1), [
          'South',
          'FILTER (FILTER)',
          `6 ${EA}`,
          '0',
          '6',
          'Order 104 takes 0 of 6',
        ]);
      });

      await t.test(
        'reading and printing write nothing and hold nothing',
        async () => {
          const written = async () =>
            (
              await pool.query<{ n: string }>(
                `SELECT (SELECT count(*) FROM platform.trust_business_change_documents)::text
                          ||'/'||(SELECT count(*) FROM platform.pick_list_sources)::text AS n`,
              )
            ).rows[0]!.n;
          const before = await written();
          const { html } = await page(day);
          // The part to print holds the figures and no form.
          assert.match(
            html,
            /<div class="packing-document" data-source-report>/u,
          );
          assert.doesNotMatch(
            html.split('data-source-report>')[1]!.split('</div>')[0]!,
            /<form/u,
          );
          assert.equal(sheetRows(html).length, 3);
          assert.equal(await written(), before);
        },
      );

      await t.test(
        'a part that was taken is needed no more; a kit brings its parts beside the orders',
        async () => {
          succeeded(
            await w.take(first.recordId, {
              recordId: first.recordId,
              quantities: [{ lineId: first.lineIds[0], quantity: '3' }],
            }),
          );
          const [slip] = await w.slips(first.recordId);
          // Prepared and not confirmed: it lies on the shelf and is picked.
          assert.equal(
            sheetRows((await page({ ...day, place: 'North' })).html)[1]![2],
            `7 ${EA}`,
          );
          succeeded((await w.post(await w.review(slip!.id))) as never);
          const kits = await make('kit_build', 'Kit 7', MONDAY, [
            [filter, '2'],
            [belt, '4'],
          ]);
          // Not chosen: kits are on no list.
          assert.deepEqual(
            sheetRows((await page({ ...day, place: 'North' })).html)[1],
            [
              'North',
              'FILTER (FILTER)',
              `4 ${EA}`,
              '2',
              '2',
              'Order 100b takes 1 of 3; Order 101 takes 1',
            ],
          );
          assert.equal(
            (await choosePicks(base, ent('kit_build'), KITS)).given,
            true,
          );
          assert.deepEqual(
            sheetRows((await page({ ...day, place: 'North' })).html).map(
              (row) => row.slice(1),
            ),
            [
              [
                'BELT (BELT)',
                `6 ${EA}`,
                '10',
                '0',
                'Kit 7 takes 4 (Take is not offered in its stage); Order 101 takes 2',
              ],
              [
                'FILTER (FILTER)',
                `6 ${EA}`,
                '2',
                '4',
                'Kit 7 takes 0 of 2 (Take is not offered in its stage); Order 100b takes 1 of 3; Order 101 takes 1',
              ],
            ],
          );
          // A stage that was not chosen is not on it.
          await move('kit_build', 'parts_used', kits.recordId);
          assert.equal(
            sheetRows((await page({ ...day, place: 'North' })).html)[0]![5],
            'Order 101 takes 2',
          );
        },
      );

      await t.test(
        'several days; without a day and with an earlier one are counted in words',
        async () => {
          const bulb = await goods('BULB', '3');
          await make('repair_order', 'Order 105', TUESDAY, [[bulb, '1']]);
          await make('repair_order', 'Order 106', null, [[bulb, '1']]);
          const at = { from: TUESDAY, to: '2027-05-05', place: 'North' };
          const { html } = await page(at);
          assert.deepEqual(
            sheetRows(html).map((row) => row.slice(1)),
            [
              [
                'BULB (BULB)',
                `1 ${EA}`,
                '3',
                '0',
                `Order 105 ${TUESDAY} takes 1`,
              ],
            ],
          );
          assert.match(words(html), /1 record has no day/u);
          assert.match(words(html), /3 records have an earlier day/u);
          assert.deepEqual(
            sheetRows((await page({ ...at, undated: '1' })).html).map(
              (row) => row[5],
            ),
            [`Order 105 ${TUESDAY} takes 1; Order 106 takes 1`],
          );
        },
      );

      await t.test(
        'what is held for the younger is its own; a line without a place is on every shop’s list',
        async () => {
          const JUNE = '2027-06-01';
          const asked = { from: JUNE, to: JUNE };
          const seal = await goods('SEAL', '5');
          await make('repair_order', 'Order 107', JUNE, [[seal, '4']]);
          const kit = await make('kit_build', 'Kit 8', JUNE, [[seal, '3']]);
          await move('kit_build', 'parts_used', kit.recordId);
          await choosePicks(base, ent('kit_build'), {
            ...KITS,
            stages: [...KITS.stages, `${NS}state.custom_kit_build_parts_used`],
          });
          const nut = await item('none', 'NUT');
          await make('repair_order', 'Order 109', JUNE, [[nut, '2']], null);
          const lost = [
            '',
            'NUT (NUT)',
            `2 ${EA}`,
            'Not known',
            'Not known',
            'Order 109 needs 2',
          ];
          assert.deepEqual(
            sheetRows((await page({ ...asked, place: 'North' })).html),
            [
              [
                'North',
                'SEAL (SEAL)',
                `7 ${EA}`,
                '5',
                '2',
                'Kit 8 takes 3; Order 107 takes 2 of 4',
              ],
              lost,
            ],
          );
          const { html } = await page({ ...asked, place: 'South' });
          assert.deepEqual(sheetRows(html), [lost]);
        },
      );
      await t.test(
        'a unit spelled another way is counted, and Take’s warning stays',
        async () => {
          const JULY = '2027-07-01';
          const cap = await goods('CAP', '5');
          await make('repair_order', 'Order 110', JULY, [
            [cap, '4', EA.toLowerCase()],
          ]);
          assert.deepEqual(
            sheetRows((await page({ from: JULY, to: JULY })).html).map((row) =>
              row.slice(3),
            ),
            [
              [
                '5',
                '0',
                `Order 110 takes 4 (change the line to ${EA} before it is taken)`,
              ],
            ],
          );
        },
      );
    },
  );
});
