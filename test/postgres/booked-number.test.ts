// postgres-suite: postgres-103 (estimate 542 s)
/**
 * BOOKED-NUMBER-1: with D-1 and D-2 in the yard and D-2 booked, D-1 may leave
 * and D-2 may not, by every way stock leaves; a stock count, and the booking's
 * own hand over and return, stay as they were.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { bookedNumbersRead } from '../../packages/postgres-provider/src/booked-stock-read.js';
import { COMPANY } from '../agent/agent-world.js';
import { MANAGER, NS, TAKE } from '../helpers/line-stock-world.js';
import {
  keptBy,
  wallTime,
  withBookedNumbers,
} from '../helpers/booked-number-world.js';
import { comesIn } from '../helpers/tracked-documents.js';
import { words } from '../helpers/tracked-stock-world.js';

const DAY = 24;
const named = (visit: string, how = 'booked') =>
  new RegExp(
    `is ${how} for ${visit} from \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d, so it is not free to take\\. Nothing was moved\\.`,
    'u',
  );

test('BOOKED-NUMBER-1', { timeout: 1_200_000 }, async (t) => {
  await withBookedNumbers('booked-number', async (w) => {
    /** A followed item with its numbers in the yard. */
    const stocked = async (
      name: string,
      numbers: readonly (readonly [string, string])[],
      mode: 'unit' | 'batch' = 'unit',
    ) => {
      const item = await w.pages.item(mode, name);
      await comesIn(w.world, item, w.yard, numbers);
      return item;
    };
    const two = (name: string) =>
      stocked(name, [
        ['D-1', '1'],
        ['D-2', '1'],
      ]);
    const both = { 'D-1': '1', 'D-2': '1' };

    await t.test(
      'BOOKED-NUMBER-1 ways: a transfer and an adjustment take D-1, never the booked D-2',
      async () => {
        const drill = await two('Drill');
        const visit = await w.book(await w.tool('d-2', drill), 'Smith');
        for (const kind of ['transfer', 'adjustment'] as const)
          await assert.rejects(
            (
              await w.move(
                kind,
                drill,
                'D-2',
                kind === 'transfer' ? '1' : '-1',
                w.yard,
                kind === 'transfer' ? w.out : null,
              )
            )(),
            keptBy('D-2', named('Smith'), { booked: '1', onHandAfter: '0' }),
            'a booked number left',
          );
        assert.deepEqual(await w.held(drill), both, 'nothing moved');
        await (
          await w.move('transfer', drill, 'D-1', '1', w.yard, w.out)
        )();
        assert.deepEqual(await w.held(drill), { 'D-1@out': '1', 'D-2': '1' });
        await visit.handOver();
        await visit.giveBack();
        assert.deepEqual(await w.held(drill), { 'D-1@out': '1', 'D-2': '1' });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 reserve: an order reserves D-1, never the booked D-2',
      async () => {
        const drill = await two('Reserved');
        await w.book(await w.tool('D-2', drill), 'Smith');
        await assert.rejects(
          w.reserve(drill, 'd-2'),
          keptBy('D-2', named('Smith')),
          'an order reserved a booked number',
        );
        await w.reserve(drill, 'D-1');
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 ship: what an order reserved before the booking does not take the booked number',
      async () => {
        const drill = await two('Shipped');
        const [first, second] = [
          await w.reserve(drill, 'D-1'),
          await w.reserve(drill, 'D-2'),
        ];
        await w.book(await w.tool('D-2', drill), 'Smith');
        const ship = (order: typeof first, number: string) =>
          w.ship(order.sale, order.recordId, drill, number);
        await assert.rejects(
          (await ship(second, 'D-2'))(),
          keptBy('D-2', named('Smith')),
          'a booked number was shipped',
        );
        await (
          await ship(first, 'D-1')
        )();
        assert.deepEqual(await w.held(drill), { 'D-2': '1' });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 pages: the sale lists D-1 only, says why D-2 is not there, and sells D-1',
      async () => {
        const drill = await two('Listed');
        await w.book(await w.tool('D-2', drill), 'Smith');
        const sale = await w.pages.sell([[drill, '1']]);
        const line = sale.lines[0]!;
        const sell = (fill: Record<string, string>) =>
          w.pages.task(w.pages.salesPage(sale.orderId), 'ship_lines', {
            ship_lines_location: w.yard,
            ship_lines_reference_kind: `${NS}option.shipment_shipping_reference_kind_tracking`,
            [`ship_lines_quantity@${line}`]: '1',
            ...fill,
          });
        const typed = await sell({ [`ship_lines_numbers@${line}`]: 'd-2' });
        assert.match(
          words(typed.review),
          /Number d-2 is booked for Smith from \d{4}-\d\d-\d\d \d\d:\d\d, so it cannot be taken here\./u,
        );
        assert.match(
          words(typed.review),
          /1 more is booked and not listed\. Type one to see for what\./u,
        );
        assert.match(typed.review, /ship_lines_numbers@[0-9a-f-]+~D-1/u);
        assert.doesNotMatch(typed.review, /~D-2/u, 'a booked number is listed');
        const run = await sell({ [`ship_lines_numbers@${line}~D-1`]: '1' });
        await run.confirm();
        assert.deepEqual(await w.held(drill), { 'D-2': '1' });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 supplier: D-2 does not go back to the supplier while it is booked, D-1 does',
      async () => {
        const drill = await w.pages.item('unit', 'Bought');
        const order = await w.pages.buy([[drill, '2', '40']]);
        const line = order.lines[0]!;
        await (
          await w.pages.task(
            w.pages.purchasePage(order.orderId),
            'receive_lines_known',
            {
              receive_lines_location: w.yard,
              receive_lines_currency: 'CAD',
              [`receive_lines_quantity@${line}`]: '2',
              [`receive_lines_cost@${line}`]: '40',
              [`receive_lines_numbers@${line}`]: 'D-1\nD-2',
            },
          )
        ).confirm();
        assert.deepEqual(await w.held(drill), both);
        await w.book(await w.tool('D-2', drill), 'Smith');
        const { rows } = await w.pool.query<{ id: string }>(
          `SELECT DISTINCT record_id::text AS id FROM platform.record_creation_occurrences
            WHERE record_type = $1`,
          [`${NS}entity.goods_receipt`],
        );
        let receipt = '';
        for (const { id } of rows)
          if ((await w.pages.movementsOf(id)).length) receipt = id;
        const came = await w.pages.movementsOf(receipt);
        const back = async (number: 'D-1' | 'D-2') => {
          const header = await w.world.create(
            'goods_receipt',
            {
              state: `${NS}option.goods_receipt_state_draft`,
              kind: `${NS}option.goods_receipt_kind_supplier_return`,
              effective_at: new Date().toISOString(),
              location_id: w.yard,
              reason_code: 'RETURN_TO_SUPPLIER',
              reason_narrative: 'Dented',
            },
            { order: order.orderId, supersedes: receipt },
          );
          await w.world.create(
            'goods_receipt_line',
            {
              line_number: '1',
              item_id: drill,
              quantity: '-1',
              unit_id: 'EA',
              cost_status: `${NS}option.goods_receipt_line_cost_status_known`,
              unit_cost: '40',
              currency: 'CAD',
              reversal_of_movement_id: came.find((m) => m.number === number)!
                .id,
              tracking_number: number,
            },
            { receipt: header.recordId, order_line: line },
          );
          return w.pages.operate('goods_receipt_return', header, 'manager');
        };
        await assert.rejects(
          back('D-2'),
          keptBy('D-2', named('Smith')),
          'a booked number went back to the supplier',
        );
        await back('D-1');
        assert.deepEqual(await w.held(drill), { 'D-2': '1' });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 job: a job on its own slip takes D-1, never the booked D-2',
      async () => {
        const drill = await two('Taken');
        // The job's lines take from where the order says: the yard's van.
        await comesIn(w.world, drill, w.line.van, [
          ['J-1', '1'],
          ['J-2', '1'],
        ]);
        await w.book(await w.tool('J-2', drill, w.line.van), 'Smith');
        const take = async (number: string) => {
          const job = await w.line.order('RP-1', [
            { description: 'Drill', qty: '1', item: drill },
          ]);
          w.line.succeeded(
            await w.world.invoke(TAKE, {
              recordId: job.recordId,
              quantities: [
                {
                  lineId: job.lineIds[0]!,
                  quantity: '1',
                  trackingNumber: number,
                },
              ],
            }),
          );
          const [slip] = await w.line.slips(job.recordId);
          return w.line.post(await w.line.review(slip!.id));
        };
        await assert.rejects(
          take('J-2'),
          keptBy('J-2', named('Smith')),
          'a job took a booked number',
        );
        assert.equal((await take('J-1')).outcome, 'succeeded');
        assert.deepEqual(await w.held(drill, w.line.van), {
          'D-1@out': '1',
          'D-2@out': '1',
          'J-2': '1',
        });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 count: a stock count of a booked unit stays allowed, also when it is missing',
      async () => {
        const drill = await two('Counted');
        await w.book(await w.tool('D-2', drill), 'Smith');
        const place = await w.location('COUNT');
        await comesIn(w.world, drill, place, [['C-2', '1']]);
        await w.book(await w.tool('C-2', drill, place), 'Smith');
        await w.pages.count(
          place,
          async (lines) => new Map(lines.map(({ id }) => [id, '0'])),
        );
        assert.deepEqual(await w.held(drill), both);
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 out: while D-2 is out it is not taken there under its number, whatever it is called now',
      async () => {
        const drill = await two('Out');
        const unit = await w.tool('D-2', drill);
        const visit = await w.book(unit, 'Smith');
        await visit.handOver();
        await comesIn(w.world, drill, w.out, [['D-3', '1']]);
        await w.rename(unit, 'D-3');
        await assert.rejects(
          (await w.move('adjustment', drill, 'D-2', '-1', w.out, null))(),
          keptBy('D-2', named('Smith', 'out on a booking')),
          'the unit that is out was taken under its own number',
        );
        // Its new name is another drill's number, which stays free.
        await (
          await w.move('adjustment', drill, 'D-3', '-1', w.out, null)
        )();
        await visit.giveBack();
        assert.deepEqual(await w.held(drill), both);
        await (
          await w.move('adjustment', drill, 'D-2', '-1', w.yard, null)
        )();
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 free: a cancelled booking, another unit in its place, or another number on the unit frees D-2',
      async () => {
        const drill = await stocked('Freed', [
          ['D-1', '1'],
          ['D-2', '1'],
          ['D-3', '1'],
          ['D-4', '1'],
        ]);
        const leaves = async (number: string) =>
          (await w.move('adjustment', drill, number, '-1', w.yard, null))();
        const unit = await w.tool('D-2', drill);
        const first = await w.book(unit, 'Smith');
        // Other days: it is still promised, and the words give the new day.
        const day = wallTime(9 * DAY).slice(0, 10);
        await first.move({
          kind: 'time',
          start: day + 'T09:00',
          end: day + 'T17:00',
        });
        await assert.rejects(
          leaves('D-2'),
          keptBy('D-2', new RegExp(`is booked for Smith from ${day} 09:00`)),
        );
        // Another unit instead: D-2 is free and D-3 is not.
        await first.cancel();
        const second = await w.book(await w.tool('D-3', drill), 'Smith');
        await assert.rejects(leaves('D-3'), keptBy('D-3', named('Smith')));
        await leaves('D-2');
        // The unit gets another number while it is booked: that one is kept.
        const other = await w.tool('D-1', drill);
        await w.book(other, 'Jones');
        await w.rename(other, 'D-4');
        await assert.rejects(leaves('D-4'), keptBy('D-4', named('Jones')));
        await leaves('D-1');
        await second.handOver();
        assert.deepEqual(await w.held(drill), { 'D-3@out': '1', 'D-4': '1' });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 several: every unit that is booked keeps its number, and only those',
      async () => {
        const drill = await stocked('Several', [
          ['D-1', '1'],
          ['D-2', '1'],
          ['D-3', '1'],
        ]);
        await w.book(await w.tool('D-1', drill), 'Smith');
        await w.book(await w.tool('D-3', drill), 'Jones', undefined, false);
        const leaves = async (number: string) =>
          (await w.move('adjustment', drill, number, '-1', w.yard, null))();
        await assert.rejects(leaves('D-1'), keptBy('D-1', named('Smith')));
        await assert.rejects(leaves('D-3'), keptBy('D-3', named('Jones')));
        await leaves('D-2');
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 exchange: the unit that went out keeps its own number, the one that came back is free',
      async () => {
        const drill = await stocked('Exchanged', [
          ['D-1', '1'],
          ['D-2', '1'],
          ['D-3', '1'],
        ]);
        const scope = [
          w.line.app.runtime.identity.tenantId,
          w.line.app.runtime.identity.environmentId,
        ];
        const live =
          '(SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2))';
        const kept = async (item: string) =>
          (
            await w.pool.query<{ number: string }>(
              `SELECT number||CASE WHEN is_out THEN '@out' ELSE '' END AS number
                 FROM north_star_internal.booking_stock_numbers($1,$2,${live},$3,NULL,NULL,NULL) WHERE item_id=$4 ORDER BY 1`,
              [...scope, COMPANY, item],
            )
          ).rows.map((row) => row.number);
        const [second, third] = [
          await w.tool('D-2', drill),
          await w.tool('D-3', drill),
        ];
        const visit = await w.book(second, 'Smith');
        await visit.handOver();
        assert.deepEqual(await kept(drill), ['D-2@out']);
        await visit.exchange(third);
        assert.deepEqual(
          await kept(drill),
          ['D-3@out'],
          'the unit that went out keeps the number of the one that came back',
        );
        // The unit's page says both: its number here, and the exchange.
        const { rows } = await w.pool.query<{ shown: string }>(
          `SELECT north_star_internal.booking_stock_shown($1,$2,${live},$3,$4)::text AS shown`,
          [
            ...scope,
            `${NS}entity.custom_tool`,
            JSON.stringify({ resources: [{ recordId: third }] }),
          ],
        );
        const shown = JSON.parse(rows[0]!.shown) as {
          exchanged?: readonly unknown[];
          stock: {
            places: { itemId: string; numbers?: { number: string }[] }[];
          };
        };
        assert.equal(shown.exchanged?.length, 1, 'the exchange is gone');
        assert.deepEqual(
          shown.stock.places
            .filter(({ itemId }) => itemId === drill)
            .flatMap(({ numbers }) => numbers?.map(({ number }) => number)),
          ['D-3'],
        );
        // What came back may go everywhere; what is out may not.
        await (
          await w.move('transfer', drill, 'D-2', '1', w.yard, w.out)
        )();
        await assert.rejects(
          (await w.move('transfer', drill, 'D-3', '1', w.out, w.yard))(),
          keptBy('D-3', named('Smith', 'out on a booking')),
        );
        await (
          await w.move('transfer', drill, 'D-2', '1', w.out, w.yard)
        )();
        // And back to the first one.
        await visit.exchange(second);
        assert.deepEqual(await kept(drill), ['D-2@out']);
        await visit.giveBack();
        assert.deepEqual(await kept(drill), []);

        // Two units of one lot: the booking keeps one of it, never two.
        const glue = await stocked('Lot exchanged', [['L-1', '3']], 'batch');
        const [one, other] = [
          await w.tool('L-1', glue),
          await w.tool('L-1', glue),
        ];
        const lot = await w.book(one, 'Smith');
        await lot.handOver();
        await lot.exchange(other);
        assert.deepEqual(await kept(glue), ['L-1@out']);
        await lot.giveBack();
        assert.deepEqual(await w.held(glue), { 'L-1': '3' });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 lot: a booked unit of a lot keeps one of it; the rest may go, less what orders reserve',
      async () => {
        const paint = await stocked(
          'Paint',
          [
            ['P-1', '10'],
            ['P-2', '10'],
          ],
          'batch',
        );
        const leaves = async (quantity: string, lot = 'P-1') =>
          (
            await w.move('adjustment', paint, lot, '-' + quantity, w.yard, null)
          )();
        await w.book(await w.tool('p-1', paint), 'Smith');
        await assert.rejects(
          leaves('10'),
          keptBy('P-1', named('Smith'), { freeAfter: '-1', booked: '1' }),
          'the booked part of a lot left',
        );
        await w.reserve(paint, 'P-1', '4');
        await assert.rejects(
          leaves('6'),
          keptBy('P-1', /an order reserves some of it/u, {
            onHandAfter: '4',
            reserved: '4',
          }),
          'the booked part of a lot left beside an order',
        );
        await leaves('5');
        await leaves('10', 'P-2');
        assert.deepEqual(await w.held(paint), { 'P-1': '5' });
        // Promised twice before the booking: the earlier order still ships.
        const glue = await stocked('Glue', [['G-1', '5']], 'batch');
        const early = await w.reserve(glue, 'G-1', '2');
        await w.reserve(glue, 'G-1', '3');
        await w.book(await w.tool('G-1', glue), 'Smith');
        await (
          await w.ship(early.sale, early.recordId, glue, 'G-1', '2')
        )();
        assert.deepEqual(await w.held(glue), { 'G-1': '3' });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 count only: a unit without a received number, or of an item nobody follows, keeps back one of any',
      async () => {
        const drill = await two('Unknown');
        await w.book(await w.tool('No plate', drill), 'Smith');
        const leaves = async (item: string, number: string | null) =>
          (await w.move('adjustment', item, number, '-1', w.yard, null))();
        await leaves(drill, 'D-2');
        await assert.rejects(leaves(drill, 'D-1'), {
          code: 'INVENTORY_STOCK_BOOKED',
          message: /^INVENTORY_STOCK_BOOKED: This stock is booked, or is out/u,
        });
        const plain = await w.pages.item('none', 'Plain');
        await (
          await w.move('adjustment', plain, null, '2', null, w.yard)
        )();
        await w.book(await w.tool('D-9', plain), 'Smith');
        await leaves(plain, null);
        await assert.rejects(leaves(plain, null), {
          code: 'INVENTORY_STOCK_BOOKED',
          message: /^INVENTORY_STOCK_BOOKED: This stock is booked, or is out/u,
        });
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 at once: one books D-2 while another ships it; exactly one gets it and nothing is stuck',
      async (inner) => {
        const ROUNDS = 6;
        let booker = 0;
        for (let round = 0; round < ROUNDS; round += 1) {
          const drill = await two(`Race ${String(round)}`);
          const unit = await w.tool('D-2', drill);
          const leave = await w.move(
            'adjustment',
            drill,
            'D-2',
            '-1',
            w.yard,
            null,
          );
          // First the booking whole, last the other whole; between them both at
          // once, the other a little later each time.
          const book = () => w.book(unit, 'Smith');
          const later = () =>
            new Promise((go) => setTimeout(go, round * 40)).then(leave);
          const leaving = round === ROUNDS - 1 ? leave() : null;
          const booking = leaving ? leaving.then(book) : book();
          const [booked, left] = await Promise.allSettled([
            booking,
            leaving ?? (round === 0 ? booking.then(leave) : later()),
          ]);
          // A booking made is never undone by the other: it is there, or it
          // lost the moment and is made again.
          const visit =
            booked.status === 'fulfilled' ? booked.value : await book();
          if (left.status === 'rejected') {
            booker += 1;
            assert.equal(
              (left.reason as { code?: string }).code,
              'INVENTORY_STOCK_BOOKED',
              String(left.reason),
            );
            await assert.rejects(leave(), keptBy('D-2', named('Smith')));
            await visit.handOver();
            assert.deepEqual(await w.held(drill), {
              'D-1': '1',
              'D-2@out': '1',
            });
          } else {
            // It was gone first: D-1 is never handed over in its place, and the
            // booking can be taken back.
            assert.deepEqual(await w.held(drill), { 'D-1': '1' });
            await assert.rejects(visit.handOver(), {
              code: 'INVENTORY_STOCK_NEGATIVE',
            });
            await visit.cancel();
            assert.deepEqual(await w.held(drill), { 'D-1': '1' });
          }
        }
        assert.ok(booker > 0 && booker < ROUNDS, 'both orders were met');
        inner.diagnostic(`the booking had it ${booker} times of ${ROUNDS}`);
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 names: who may not read the record is told it exists, who may not read bookings gets no name',
      async () => {
        const drill = await two('Hidden');
        await w.book(await w.tool('D-2', drill), 'Secret client');
        const grant = async (like: string, on: boolean) =>
          assert.ok(
            (
              await w.pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'now()'}
                  WHERE permission_id LIKE $1`,
                [like],
              )
            ).rowCount,
          );
        const said = async () => {
          const leave = await w.move(
            'adjustment',
            drill,
            'D-2',
            '-1',
            w.yard,
            null,
          );
          const error = await leave().then(
            () => assert.fail('a booked number left'),
            (reason: unknown) => reason as Error,
          );
          return error.message;
        };
        const listed = async () => {
          const found = await w.line.app.runtime.entry.run(MANAGER, (view) =>
            w.line.app.runtime.stockNumbers.onHand(view, {
              company: COMPANY,
              itemId: drill,
              locationId: w.yard,
            }),
          );
          assert.ok(found !== 'withheld');
          assert.equal(found.total, found.rows.length);
          return found.rows.map(({ number }) => number);
        };
        assert.match(await said(), /for Secret client from/u);
        const visits = '%custom_visit_read';
        await grant(visits, false);
        try {
          const without = await said();
          assert.match(without, /booked for a record you may not see from/u);
          assert.doesNotMatch(without, /Secret/u);
          const [kept] = await w.line.app.runtime.entry.run(MANAGER, (view) =>
            bookedNumbersRead(w.line.app.runtime.queryGateway).at(
              view,
              COMPANY,
              drill,
              w.yard,
            ),
          );
          assert.equal(kept?.number, 'D-2');
          assert.equal(
            kept.work,
            undefined,
            'which record it is for was told without the right to read it',
          );
        } finally {
          await grant(visits, true);
        }
        const tools = '%custom_tool_read';
        await grant(tools, false);
        try {
          assert.match(
            await said(),
            /Number D-2 is booked, or is out with somebody on a booking, so/u,
          );
          // The list still offers it to them: only the posting knows.
          assert.deepEqual(await listed(), ['D-1', 'D-2']);
        } finally {
          await grant(tools, true);
        }
        assert.deepEqual(await listed(), ['D-1']);
      },
    );

    await t.test(
      'BOOKED-NUMBER-1 clicks: receive D-1 and D-2, book D-2, try to sell it, sell D-1, hand D-2 over, take it back',
      async (inner) => {
        const drill = await w.pages.item('unit', 'Clicked');
        const unit = await w.tool('D-2', drill);
        const visit = randomUUID();
        await w.world.create('custom_visit', { name: 'Smith' }, {}, visit);
        const order = await w.pages.buy([[drill, '2', '40']]);
        const sale = await w.pages.sell([[drill, '1']]);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        inner.after(() => browser.close());
        const context = await browser.newContext({
          timezoneId: 'America/Edmonton',
        });
        await context.addCookies([
          {
            name: 'northstar-demo-actor',
            value: 'manager',
            url: w.line.app.baseUrl,
          },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        const main = page.locator('main').first();
        const said = async () => (await main.innerText()).replace(/\s+/gu, ' ');
        const press = async (name: string) => {
          // A click waits for the page it leads to; on a busy machine a booking
          // takes longer than a page. What comes of it is asked below.
          await main
            .getByRole('button', { name, exact: true })
            .first()
            .click({ timeout: 60_000 });
          await page.waitForLoadState('networkidle');
        };
        const input = (name: string) =>
          page.locator(`[name="${NS}input.${name}"]`);
        const start = (action: string) =>
          page
            .locator(`button[data-action-id="${NS}action.${action}"]`)
            .first();
        const stage = async (name: 'prepare' | 'confirm') => {
          const button = page
            .locator(`button[name="taskStage"][value="${name}"]`)
            .last();
          await button.waitFor({ timeout: 60_000 }).catch(async () => {
            assert.fail(`no ${name}: ${(await said()).slice(-1500)}`);
          });
          await button.click();
          // The page answers once every row of the Task has run.
          if (name === 'confirm')
            await button.waitFor({ state: 'detached', timeout: 60_000 });
          // After Prepare the caller waits for the offered number, the
          // refusal or the confirmation itself, whichever is due.
        };

        await page.goto(w.pages.purchasePage(order.orderId));
        await start('receive_lines_known').click();
        const bought = order.lines[0]!;
        await input('receive_lines_location').selectOption(w.yard);
        await input('receive_lines_currency')
          .fill('CAD')
          .catch(() => input('receive_lines_currency').selectOption('CAD'));
        await input(`receive_lines_quantity@${bought}`).fill('2');
        await input(`receive_lines_cost@${bought}`).fill('40');
        await input(`receive_lines_numbers@${bought}`).fill('D-1\nD-2');
        await stage('prepare');
        await stage('confirm');
        assert.deepEqual(await w.held(drill), both, await said());

        // Book D-2, from the next whole minute on.
        const visitPage = `${w.line.app.baseUrl}/?${new URLSearchParams({
          surface: `${NS}surface.custom_visit_detail`,
          record: visit,
          [`${NS}parameter.custom_visit_get_legal_entity_scope`]: COMPANY,
        }).toString()}`;
        const book = async (verb: string) => {
          await page.goto(visitPage);
          await press(`${verb} Tool`);
          if (verb === 'Hold') {
            await main.getByLabel(/^Start/u).fill(wallTime(from / HOUR));
            await main.getByLabel(/^End/u).fill(wallTime(3));
            await input('custom_visit_tool_hold_resource').selectOption(unit);
          }
          await press(`Review ${verb} Tool`);
          await press(`Confirm ${verb} Tool`);
          await main
            .getByText(`${verb} Tool: done`)
            .first()
            .waitFor({ timeout: 60_000 })
            .catch(async () => {
              assert.fail(
                `${verb} is not done: ${(await said()).slice(-1500)}`,
              );
            });
        };
        const HOUR = 3_600_000;
        const begins = Math.ceil(Date.now() / 60_000 + 0.4) * 60_000;
        const from = begins - Date.now();
        await book('Hold');
        await book('Confirm');

        // Try to sell it: the list has D-1 only, and a typed D-2 is explained.
        const sold = sale.lines[0]!;
        const sell = async () => {
          await page.goto(w.pages.salesPage(sale.orderId));
          await start('ship_lines').click();
          await input('ship_lines_location').selectOption(w.yard);
          await input('ship_lines_reference_kind').selectOption({ index: 1 });
          await stage('prepare');
          await input(`ship_lines_numbers@${sold}~D-1`).waitFor({
            timeout: 60_000,
          });
          await input(`ship_lines_quantity@${sold}`).fill('1');
          assert.equal(
            await input(`ship_lines_numbers@${sold}~D-2`).count(),
            0,
            'a booked number is offered for sale',
          );
        };
        await sell();
        await input(`ship_lines_numbers@${sold}`).fill('D-2');
        await stage('prepare');
        await main
          .getByText(
            /Number D-2 is booked for Smith from \d{4}-\d\d-\d\d \d\d:\d\d, so it cannot be taken here\./u,
          )
          .first()
          .waitFor({ timeout: 60_000 })
          .catch(async () => {
            assert.fail(`no reason given: ${(await said()).slice(0, 1500)}`);
          });
        assert.deepEqual(await w.held(drill), both);
        await sell();
        await input(`ship_lines_numbers@${sold}~D-1`).check();
        await stage('prepare');
        await stage('confirm');
        assert.deepEqual(await w.held(drill), { 'D-2': '1' }, await said());

        await page.waitForTimeout(Math.max(0, begins - Date.now()) + 1_000);
        await book('Hand over');
        assert.deepEqual(await w.held(drill), { 'D-2@out': '1' });
        await book('Return');
        assert.deepEqual(await w.held(drill), { 'D-2': '1' });
      },
    );
  });
});
