// postgres-suite: postgres-15 (estimate 841 s)
import '../helpers/use-orders-design.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  booksOnScreen,
  clickFirstLocation,
  clickProductAndParties,
  clickSupply,
  companyTask,
  STARTER_CHART,
  stockAccounting,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  openDecisionsFromCustomize,
  clickRecordDesign,
  waitUntilLive,
  type ClickedRecordDesign,
} from '../helpers/owner-clicks-designs.js';
import {
  clickCostBillDesign,
  COST_BILL_DESIGN,
  issueCostBill,
} from '../helpers/owner-clicks-carriage.js';
import {
  clickOrder,
  shipNext,
  stockPage,
} from '../helpers/owner-clicks-distribution.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import {
  SALE_DESIGNS,
  SUPPLY_DESIGNS,
} from '../helpers/owner-clicks-purchase-designs.js';

// FREIGHT-COST-1, clicked by the owner alone from a blank company under
// OWNER-JOURNEYS-5's rules (the same two hosting debts; the page's request log
// against the ERP listener's, one for one). The owner designs an order, a
// request, an arrival and a carrier's bill whose costs can be added to stock.
// 4 at CAD 2.50 and 6 at CAD 3.25 arrive (29.50), 4 are shipped (11.80). The
// carrier bills 12.00, spread by value: 4.07 and 7.93; six tenths are still in
// stock (2.44 and 4.76), the rest is cost of sales. The value page and the
// trial balance show it; the next shipment carries its part; the first cost
// can then not be undone and its bill not voided; a second one is undone.
test('an owner alone adds a carrier’s bill to what the goods cost by clicking', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm } = f;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        clock.mark('sign-in and warehouse');

        for (const design of [
          SALE_DESIGNS[0]!,
          ...SUPPLY_DESIGNS,
          COST_BILL_DESIGN,
        ]) {
          const title =
            'kind' in design
              ? await clickRecordDesign(
                  o,
                  design as ClickedRecordDesign & { title: string },
                )
              : await clickCostBillDesign(o);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(
            page,
            title,
            true,
            design === COST_BILL_DESIGN
              ? [
                  /can move an amount an issued Carrier bill charged to an expense account into the cost of received goods\./u,
                  /Adds “Add Carrier bill costs to stock” .* as given by name only\./u,
                ]
              : [],
          );
          await waitUntilLive(o, title, design.entry);
        }
        await assertOwnApprovals(f.pool, realm, 4);
        clock.mark('designs');

        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
        for (const [action, cost] of [
          ['Receive stock (Arrivals)'],
          ['Take from stock (Dispatch orders entries slip)', '5000'],
        ] as const) {
          const [values, chosen] = stockAccounting(action, cost);
          await companyTask(o, 'Set up stock accounting', values, chosen);
        }
        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', 'Customer A'],
          ['F-01', 'Carrier A'],
        ]);
        for (const [lot, quantity, cost] of [
          ['1', '4', '2.5'],
          ['2', '6', '3.25'],
        ] as const) {
          await clickSupply(o, {
            request: 'Purchase ' + lot,
            line: 'Lot ' + lot,
            quantity,
            rate: '3',
            amount: String(3 * Number(quantity)),
            arrival: 'Delivery ' + lot,
            cost,
          });
          await o.press('Receive stock');
          await o.press('Confirm Receive stock');
          assert.match(await o.text(), /Receive stock complete\./u);
        }
        await clickOrder(o, {
          name: 'Order 1',
          quantity: '10',
          price: '5',
          total: '50',
          perSlip: '8',
        });
        const slip = (quantity: string, value: string) => [
          [
            'Seal kit (PART-AX19)',
            'North depot (NORTH)',
            quantity,
            'EA',
            'Order 1',
            'complete',
            value,
            '0/1',
          ],
        ];
        await shipNext(o, 'Order 1', slip('4', 'CAD -11.80'), {
          box: 'Line 1 · Seal kit · 10 EA left to take, at most 8 per slip',
          quantity: '4',
        });
        clock.mark('received and shipped');

        const value = async () => {
          const row = await stockPage(o, 'Inventory value');
          return [row['On hand'], row['Known value'], row['Average cost']];
        };
        const accounts = async () => {
          const { trial } = await booksOnScreen(o, 'Seal kit');
          return trial
            .find((table) => table.caption === 'Account balances')!
            .rows.map((row) => [row[1], row[4], row[5]]);
        };
        assert.deepEqual(await value(), ['6', 'CAD 17.70', 'CAD 2.95']);
        const { rows } = await issueCostBill(o, 'Carriage 1', '12');
        assert.deepEqual(
          rows.map((row) => [row[0], row.at(-2), row.at(-1)]),
          [
            ['6000 Operating expenses', '12.00', ''],
            ['2000 Accounts payable', '', '12.00'],
          ],
        );
        assert.deepEqual(await accounts(), [
          ['1200', '17.70', '0.00'],
          ['2000', '0.00', '12.00'],
          ['2400', '0.00', '29.50'],
          ['5000', '11.80', '0.00'],
          ['6000', '12.00', '0.00'],
        ]);
        clock.mark('the carrier billed');

        // The page: what the bill charged, the goods to tick, how to spread.
        const add = 'Add cost to stock';
        const openTask = async (bill: string, task: string) => {
          await o.sidebar('Carrier bill');
          await o.open(bill);
          await o.press(task);
        };
        const goods = async (name: string) => {
          const all = (
            await page.locator('[data-task-offers] label').allInnerTexts()
          ).map((one) => one.trim());
          const found = all.filter((one) => one.includes(name));
          assert.equal(found.length, 1, `${name} in ${all.join(' | ')}`);
          return found[0]!;
        };
        await openTask('Carriage 1', add);
        assert.match(
          await o.text(),
          /This bill charged CAD 12\.00 to 6000 Operating expenses, of which CAD 12\.00 is not in stock yet\./u,
        );
        const [lotOne, lotTwo] = [
          await goods('Delivery 1'),
          await goods('Delivery 2'),
        ];
        assert.match(lotOne, /^4 EA of Seal kit · Arrivals Delivery 1 · /u);
        // More than the bill charged is refused in words, and nothing is lost.
        await o.fill('Amount to add (for example 12.50)', '12.01');
        await o.tick(lotOne);
        await o.tick(lotTwo);
        await o.fill('Spread it', 'By value: a dearer line takes more');
        await o.press('Review ' + add);
        assert.match(
          await o.text(),
          /Only CAD 12\.00 of this charge is left to add\./u,
        );
        await o.press('Edit inputs');
        await o.fill('Amount to add (for example 12.50)', '12');
        await o.press('Review ' + add);
        const reviewed = await o.text();
        assert.match(
          reviewed,
          /CAD 12\.00 moves out of 6000 Operating expenses on \d{4}-\d\d-\d\d: CAD 7\.20 into stock and CAD 4\.80 into cost of sales, for goods already gone\./u,
        );
        for (const [name, cells] of [
          [
            'Delivery 1',
            ['10.00', '4.07', '14.07', '2.50', '3.5175', '2.44', '1.63'],
          ],
          [
            'Delivery 2',
            ['19.50', '7.93', '27.43', '3.25', '4.571667', '4.76', '3.17'],
          ],
        ] as const) {
          const from = reviewed.indexOf('Arrivals ' + name);
          assert.ok(from > 0, name + ' is not in the review');
          let at = from;
          for (const cell of cells) {
            at = reviewed.indexOf(cell, at);
            assert.ok(at > 0, `${name} does not show ${cell}: ${reviewed}`);
          }
        }
        await o.press('Confirm ' + add);
        assert.match(await o.text(), /Add cost to stock: done/u);
        clock.mark('spread and confirmed');

        assert.deepEqual(await value(), ['6', 'CAD 24.90', 'CAD 4.15']);
        const after = [
          ['1200', '24.90', '0.00'],
          ['2000', '0.00', '12.00'],
          ['2400', '0.00', '29.50'],
          ['5000', '16.60', '0.00'],
        ];
        assert.deepEqual(await accounts(), after);

        // A second bill goes in by quantity and comes out exactly.
        await issueCostBill(o, 'Carriage 2', '1');
        await openTask('Carriage 2', add);
        await o.fill('Amount to add (for example 12.50)', '1');
        await o.tick(await goods('Delivery 2'));
        await o.fill('Spread it', 'By quantity: each unit takes the same');
        await o.press('Review ' + add);
        await o.press('Confirm ' + add);
        assert.match(await o.text(), /Add cost to stock: done/u);
        assert.deepEqual(await value(), ['6', 'CAD 25.50', 'CAD 4.25']);
        const undo = 'Undo cost added to stock';
        const undoOnly = async (bill: string) => {
          await openTask(bill, undo);
          const offered = (
            await page
              .locator('select')
              .filter({ hasText: 'journal entry' })
              .locator('option')
              .allInnerTexts()
          ).slice(1);
          assert.equal(offered.length, 1, 'one cost of this bill is in stock');
          await o.fill('Added cost', offered[0]!.trim());
          await o.press('Review ' + undo);
          return o.text();
        };
        assert.match(
          await undoOnly('Carriage 2'),
          /CAD 0\.60 leaves stock and CAD 0\.40 leaves cost of sales again/u,
        );
        await o.press('Confirm ' + undo);
        assert.match(await o.text(), /Undo cost added to stock: done/u);
        assert.deepEqual(await value(), ['6', 'CAD 24.90', 'CAD 4.15']);
        assert.deepEqual(await accounts(), [
          ...after.map((row) =>
            row[0] === '2000' ? ['2000', '0.00', '13.00'] : row,
          ),
          ['6000', '1.00', '0.00'],
        ]);
        clock.mark('a second cost in and out');

        // The next shipment carries its part; then the first cost stays.
        await shipNext(o, 'Order 1', slip('3', 'CAD -12.45'), {
          box: 'Line 1 · Seal kit · 6 EA left to take, at most 8 per slip',
          quantity: '3',
        });
        assert.match(
          await undoOnly('Carriage 1'),
          /Stock of these items left after this cost was added, and took its part of the cost with it\./u,
        );
        await o.sidebar('Carrier bill');
        await o.open('Carriage 1');
        await o.pressVoid('Entered by mistake');
        await o.pressRefused('Confirm Void');
        assert.match(await o.heading(), /^Void: not done$/u);
        assert.match(
          await o.text(),
          /A cost of this bill was added to stock\. Undo that first, then void the bill\./u,
        );
        await o.press('Back');
        assert.equal(await o.heading(), 'Carriage 1');
        assert.deepEqual(await value(), ['3', 'CAD 12.45', 'CAD 4.15']);
        clock.mark('what is refused');

        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-2950',
          cost_of_sales: '2905',
          expense: '100',
          inventory_asset: '1245',
          payable: '-1300',
        });
        // The books agree with themselves, and the right is asked in the
        // database: the owner's own sign-in reads the page's facts, somebody
        // without the right reads and does nothing, and nobody writes without
        // the confirmation the page gives.
        const inDatabase = async <T>(
          who: string,
          run: (db: PoolClient) => Promise<T>,
        ) => {
          const db = await f.pool.connect();
          try {
            await db.query('BEGIN');
            await db.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [realm.tenantId, realm.environmentId, who],
            );
            return await run(db);
          } finally {
            await db.query('ROLLBACK');
            db.release();
          }
        };
        const { rows: sources } = await f.pool.query<{
          release: string;
          fence: string;
          record: string;
          who: string;
        }>(
          `SELECT p.release_id AS release,p.fence::text AS fence,a.source_record_id AS record,a.principal_id AS who
             FROM platform.active_release_pointers p JOIN platform.stock_cost_additions a USING (tenant_id,environment_id)
            WHERE a.undoes IS NULL ORDER BY a.recorded_at LIMIT 1`,
        );
        const { release, fence, record, who } = sources[0]!;
        const operation = (act: string) =>
          'northstar.app:operation.custom_carrier_bill_stock_cost_' + act;
        const review = (person: string, act: string) =>
          inDatabase(person, async (db) => {
            const { rows: read } = await db.query<{ act: string }>(
              "SELECT platform.stock_cost_review($1,$2,$3,NULL)->>'act' AS act",
              [release, operation(act), record],
            );
            return read[0]!.act;
          });
        for (const act of ['add', 'undo']) {
          assert.equal(await review(who, act), act);
          await assert.rejects(
            review(randomUUID(), act),
            /ledger\.unavailable/u,
            'somebody without the right read the page',
          );
          await assert.rejects(
            inDatabase(who, (db) =>
              db.query(
                `SELECT platform.ledger_apply_stock_cost_${act}(gen_random_uuid(),$1,$2,$3,gen_random_uuid(),'UI','x',$4)`,
                [
                  release,
                  fence,
                  operation(act),
                  { recordId: record, expectedRevision: 1, arguments: {} },
                ],
              ),
            ),
            /ledger\./u,
            'an act without its confirmation went through',
          );
        }
        // Who may undo but not read what items cost is told the bill's own
        // amount, and is offered no goods with a cost (COST-HIDDEN-1's rule).
        const figures = (withheld: string | null) =>
          inDatabase(who, async (db) => {
            if (withheld)
              assert.ok(
                (
                  await db.query(
                    'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
                    [withheld],
                  )
                ).rowCount,
              );
            // Goods left since: only here is that looked past, to read the figures.
            await db.query("SET LOCAL session_replication_role='replica'");
            await db.query(
              `DELETE FROM platform.inventory_movement_facts m USING platform.stock_cost_shares s
                WHERE m.item_id=s.item_id AND m.effect='issue' AND m.effective_at>s.effective_at`,
            );
            const { rows: read } = await db.query<{
              plan: Record<string, string>;
              receipts: unknown[];
            }>(
              `SELECT platform.stock_cost_review($1,$2,$3,jsonb_build_object('addition',(SELECT a.addition_id FROM platform.stock_cost_additions a
                  WHERE a.source_record_id=$3 AND a.undoes IS NULL)))->'plan' AS plan,
                platform.stock_cost_review($1,$4,$3,NULL)->'receipts' AS receipts`,
              [release, operation('undo'), record, operation('add')],
            );
            const { plan, receipts } = read[0]!;
            return [plan.amount, plan.stocked, receipts.length];
          });
        assert.deepEqual(await figures(null), ['1200', '720', 2]);
        assert.deepEqual(
          await figures('northstar.app:permission.vendor_bill_read'),
          ['1200', undefined, 0],
          'a cost was told to somebody who may not read what items cost',
        );
        const [agreed] = await inDatabase(
          who,
          async (db) =>
            (
              await db.query<{ difference: string; wrong: string | null }>(
                `SELECT r.difference,r.first_movement AS wrong FROM platform.stock_accounting_companies c
                   CROSS JOIN LATERAL north_star_internal.stock_books_reconcile(c.company_id) r`,
              )
            ).rows,
        );
        assert.deepEqual([agreed?.difference, agreed?.wrong], ['0', null]);
        o.assertClean('while a cost was added to stock');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        onErpRequest: ({ method, path }) => {
          requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast clicked steps:\n' +
        (clicks?.trace() ?? []).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
