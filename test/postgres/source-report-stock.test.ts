// postgres-suite: postgres-242 (estimate 90 s)
/**
 * BOOKS-REPORT-1 on PostgreSQL: reports on stock that a company makes on the
 * form. 12 filters came in for 58.80 and 5 went out: 7 are there, worth 34.30.
 * What stood at the start, what moved and what is there at the end agree, and
 * the end of a day is still the same when it is read later. A lot that ends in
 * ten days is on the list for 14 days and not on the one for 7. The reports of
 * another company hold none of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ROWS_COLUMN } from '../../packages/canonical-model/src/source-report.js';
import { STOCK_COLUMNS as K } from '../../packages/canonical-model/src/stock-sources.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { baseAuthored } from '../helpers/monthly-books-designs.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  FIRED,
  KILN_COLUMNS,
  KILN_RESTS_ON,
  SOLD,
  SOLD_COLUMNS,
} from '../helpers/invented-engine.js';
import {
  lotsReport,
  reportRows,
  servedWith,
  sourceReportPatch,
  sourceReportUrl,
  STOCK_LIST,
} from '../helpers/source-report-designs.js';
import { trackedStockWorld, words } from '../helpers/tracked-stock-world.js';

const NS = 'northstar.app';
const S = 'northstar.stock:source.';
const made = (reads: string, filled: Readonly<Record<string, string>>) =>
  sourceReportPatch(
    baseAuthored(),
    STOCK_LIST,
    { reads: `${S}${reads}` },
    filled,
  );
const LOTS = lotsReport();
const MOVED = made('movements', {
  label: 'Stock this month',
  rows: 'lines',
  'line0.label': 'Bought',
  'line0.when0.column': K.forWhat,
  'line0.when0.answers': 'Received',
  'line1.label': 'Sold',
  'line1.when0.column': K.forWhat,
  'line1.when0.answers': 'Taken or shipped',
  'figure0.column': K.quantity,
  'figure0.label': 'Together',
  balance: 'on',
  balanceBy0: K.item,
  total: 'Movement',
});
const DAY = made('stock_at_day', {
  label: 'Stock at the end of a day',
  'by0.column': K.item,
  'by1.column': K.place,
  'figure0.column': K.quantity,
  'figure0.label': 'There',
  total: '',
});
const FREE = made('free_now', {
  label: 'What is free',
  'by0.column': K.item,
  'figure0.column': K.quantity,
  'figure0.label': 'There',
  'figure1.column': K.held,
  'figure1.label': 'Held',
  'figure2.column': K.free,
  'figure2.label': 'Free',
  total: '',
});

const FIRINGS = sourceReportPatch(
  baseAuthored(),
  STOCK_LIST,
  { reads: FIRED },
  {
    label: 'Pots',
    rows: 'lines',
    'line0.label': 'Blue ware',
    'line0.when0.column': KILN_COLUMNS.glaze,
    'line0.when0.answers': 'Cobalt blue',
    rest: 'Other ware',
    'figure0.column': KILN_COLUMNS.pieces,
    'figure0.show': 'in',
    'figure0.label': 'Fired',
    'figure1.column': KILN_COLUMNS.pieces,
    'figure1.show': 'out',
    'figure1.label': 'Sold',
    balance: 'on',
    balanceBy0: KILN_COLUMNS.glaze,
    total: 'Together',
    compare: 'before',
  },
);

const TILL = sourceReportPatch(
  baseAuthored(),
  STOCK_LIST,
  { reads: SOLD },
  {
    label: 'Pots sold',
    'by0.column': KILN_COLUMNS.glaze,
    'figure0.column': ROWS_COLUMN,
    'figure0.label': 'Pots',
    'figure1.column': SOLD_COLUMNS.taken,
    'figure1.label': 'Taken',
  },
);

test('BOOKS-REPORT-1: reports on stock', { timeout: 600_000 }, async (t) => {
  await withOrderEntryFixture(
    async (f) => {
      const w = await trackedStockWorld(f);
      const scope = {
        tenantId: f.app.runtime.identity.tenantId,
        environmentId: f.app.runtime.identity.environmentId,
      };
      await managerIsOwner(f as never, f.pool, scope);
      await openDailyStock(f.pool, scope, ['lotExpiry']);
      const filter = await w.item('batch', 'Filter');
      const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
      const day = async (after: number) =>
        (
          await f.pool.query<{ day: string }>(
            `SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`,
            [scope.tenantId, after],
          )
        ).rows[0]!.day;
      const open = async (
        report: Record<string, unknown>,
        asked: Record<string, string> = {},
        company: string = f.scope,
      ) => {
        const response = await fetch(
          sourceReportUrl(f.app.baseUrl, report, STOCK_LIST, company, asked),
          manager,
        );
        const html = await response.text();
        return { status: response.status, html, rows: reportRows(html) };
      };
      /** Only the rows of the filter: the demo company has other stock. */
      const ofFilter = (rows: readonly string[][]) =>
        rows.filter((row) => row.some((cell) => cell.startsWith('Filter')));

      const order = await w.buy([[filter, '12', '4.9']]);
      const line = order.lines[0]!;
      const arrived = await w.task(
        w.purchasePage(order.orderId),
        'receive_lines_known',
        {
          receive_lines_location: f.location,
          receive_lines_currency: 'CAD',
          [`receive_lines_quantity@${line}`]: '12',
          [`receive_lines_cost@${line}`]: '4.9',
          [`receive_lines_numbers@${line}`]: 'F-1',
        },
      );
      await arrived.confirm();
      const sale = await w.sell([[filter, '5']]);
      const sold = sale.lines[0]!;
      const left = await w.task(w.salesPage(sale.orderId), 'ship_lines', {
        ship_lines_location: f.location,
        ship_lines_reference_kind: `${NS}:option.shipment_shipping_reference_kind_tracking`,
        ship_lines_reference: 'TRK-1',
        [`ship_lines_quantity@${sold}`]: '5',
        [`ship_lines_numbers@${sold}~F-1`]: '5',
      });
      await left.confirm();
      assert.deepEqual(await w.stock(filter), { 'F-1': '7' });

      await t.test('what moved ties to where it stood', async () => {
        const [today, tomorrow] = [await day(0), await day(1)];
        const { status, html, rows } = await open(MOVED, {
          from: today,
          through: today,
        });
        assert.equal(status, 200, words(html));
        assert.deepEqual(
          rows.filter(([name]) => name === 'Bought' || name === 'Sold'),
          [
            ['Bought', '12'],
            ['Sold', '-5'],
          ],
          words(html).slice(-1500),
        );
        assert.match(html, /data-report-ties="yes"/u);
        assert.match(words(html), /Filter[^ ]* \([^)]*\) 0 7 7/u);
        // Read for a later time, the same end is the start: nothing moves back.
        const later = await open(MOVED, { from: tomorrow, through: tomorrow });
        assert.match(words(later.html), /Filter[^ ]* \([^)]*\) 7 0 7/u);
        assert.match(later.html, /data-report-ties="yes"/u);
      });

      await t.test('stock at the end of a day, then and now', async () => {
        const at = async (after: number) => {
          const through = await day(after);
          return ofFilter(
            (await open(DAY, { from: through, through })).rows,
          ).map((row) => row.at(-1));
        };
        assert.deepEqual(await at(-1), []);
        assert.deepEqual(await at(0), ['7 EA']);
        assert.deepEqual(await at(1), ['7 EA']);
      });

      await t.test('there, held and free', async () => {
        const [row] = ofFilter((await open(FREE)).rows);
        assert.deepEqual(row?.slice(1), ['7 EA', '0 EA', '7 EA']);
        const more = await w.sell([[filter, '3']]);
        assert.ok(more.orderId);
      });

      await t.test(
        'a lot that ends in ten days: on 14, not on 7, with what it is worth',
        async () => {
          // The last day of a lot is kept once the owner turned it on.
          const before = await open(LOTS);
          assert.deepEqual(ofFilter(before.rows), []);
          assert.doesNotMatch(words(before.html), /no last day/u);
          const ends = await day(10);
          await f.app.runtime.entry.run(manager, async (view) => {
            const { dailyStock } = f.app.runtime;
            assert.equal(
              await dailyStock.setPart(view, {
                company: f.scope,
                part: 'lotExpiry',
                itemId: filter,
                on: true,
              }),
              null,
            );
          });
          const undated = await open(LOTS);
          assert.match(
            words(undated.html),
            /1 lot that is there has no last day: a list by days does not show it\./u,
          );
          await f.app.runtime.entry.run(manager, async (view) =>
            assert.equal(
              await f.app.runtime.dailyStock.setDate(view, {
                company: f.scope,
                itemId: filter,
                lot: 'F-1',
                expires: ends,
              }),
              null,
            ),
          );
          const rows = async (days?: string) =>
            ofFilter((await open(LOTS, days ? { days } : {})).rows);
          const [row] = await rows('14');
          assert.deepEqual(
            [row?.[0], row?.[1], row?.[3], row?.slice(5)],
            [ends, 'Good', 'F-1', ['7 EA', '34.30 CAD']],
          );
          assert.deepEqual(await rows('7'), []);
          assert.equal((await rows()).length, 1);
        },
      );

      await t.test(
        'an engine the program was never told of runs the same way',
        async () => {
          const may = { from: '2027-05-01', through: '2027-05-31' };
          const { status, html, rows } = await open(FIRINGS, may);
          assert.equal(status, 200, words(html));
          // May beside April.
          assert.deepEqual(rows, [
            ['Blue ware', '12', '9', '40', '0'],
            ['Other ware', '5', '0', '0', '0'],
            ['Together', '17', '9', '40', '0'],
          ]);
          const said = words(html);
          assert.match(said, /Cobalt blue 40 3 43/u);
          assert.match(said, /Not given 0 5 5/u);
          assert.match(said, /The kiln was cold on Sunday\./u);
          assert.doesNotMatch(html, /data-report-ties="no"/u);
          // Its own right is asked before anything is read.
          const { queryGateway } = f.app.runtime;
          const seen = await f.app.runtime.entry.run(manager, (view) =>
            queryGateway.askRests(
              view,
              f.scope,
            )({ queryIds: [KILN_RESTS_ON], fieldIds: [] }),
          );
          assert.ok(seen);
        },
      );

      await t.test(
        'a file asked for a minute later holds the same report',
        async () => {
          const page = await open(TILL);
          const [, result] = /[?&;]result=([0-9a-f]+)/u.exec(page.html)!;
          const made = /Made (\S+ \d\d:\d\d)/u.exec(words(page.html))![1];
          // The clock of the report goes on to its next minute.
          await new Promise((done) =>
            setTimeout(done, 60_500 - (Date.now() % 60_000)),
          );
          const later = await open(TILL);
          assert.notEqual(
            /Made (\S+ \d\d:\d\d)/u.exec(words(later.html))![1],
            made,
          );
          const file = await open(TILL, { export: 'csv', result: result! });
          assert.equal(file.status, 200, 'a minute later it had changed');
          assert.match(file.html, /"Row",[^\n]*"Cobalt blue","2"/u);
        },
      );

      await t.test(
        'two currencies are never added when the currency is kept, and a part is not told as the whole',
        async () => {
          const whole = await open(TILL);
          assert.deepEqual(whole.rows, [
            ['Cobalt blue', '2', '100.00 CAD100.00 USD'],
            ['Tin white', '1', '7.00 CAD'],
            ['Total', '3', '107.00 CAD100.00 USD'],
          ]);
          assert.doesNotMatch(
            words(whole.html),
            /Not everything is shown|Something else can count/u,
          );
          const { rowCount } = await f.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=transaction_timestamp()
              WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL`,
            [scope.tenantId, `${NS}:permission.party_read`],
          );
          assert.ok(rowCount);
          await f.pool.query(
            'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1',
            [scope.tenantId],
          );
          const part = await open(TILL);
          assert.deepEqual(
            part.rows,
            [
              ['Cobalt blue', '2', 'Not shown to you'],
              ['Total', '2', 'Not shown to you'],
            ],
            'two currencies were added, or an amount told without its own',
          );
          assert.match(
            words(part.html),
            /Not everything is shown to you\. Something else can count here too/u,
          );
          const [, result] = /[?&;]result=([0-9a-f]+)/u.exec(part.html)!;
          const file = await open(TILL, { export: 'csv', result: result! });
          assert.match(
            file.html,
            /"Note",[^\n]*"Not everything is shown to you\. Something else can count/u,
          );
          assert.doesNotMatch(file.html, /200/u);
        },
      );

      await t.test('another company sees none of it', async () => {
        const other = await f.create(
          'legal_entity',
          {
            code: 'SECOND',
            name: 'Second company',
            status: `${NS}:option.legal_entity_status_active`,
            is_default: false,
          },
          {},
          false,
        );
        for (const report of [LOTS, DAY, FREE, MOVED]) {
          const { html, rows } = await open(report, {}, other.recordId);
          assert.deepEqual(ofFilter(rows), []);
          assert.doesNotMatch(words(html), /Filter/u);
        }
      });
    },
    'demo',
    0,
    0,
    servedWith(LOTS, MOVED, DAY, FREE, FIRINGS, TILL),
  );
});
