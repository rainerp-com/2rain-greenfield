// postgres-suite: postgres-37 (estimate 721 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickedDocument,
  clickFirstLocation,
  companyTask,
  companyToday,
  ISSUE_COLUMNS,
  STARTER_CHART,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickFormDesign,
  clickSettlementDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { RENTAL_DESIGNS } from '../helpers/owner-clicks-rental-designs.js';
import {
  chargesOf,
  publishedPrices,
} from '../helpers/owner-clicks-rental-reads.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';
import { assertColumns } from '../helpers/staff-record-pages.js';

// RENTAL-FORMS-1, a record billed by time, clicked by the owner alone. As the
// sale (owner-clicks-sale): the same three hosting steps first, then through
// the deployed staff ERP, identity and worker processes the owner designs, by
// clicking on Customize, a list of machines and an order that books one of
// them for an agreed time; a price rule for the actual time out, with its
// invoice; a one-off fee as a second rule on the same order; and the customer
// receipt. Each is sent, approved by the owner as the only person who may
// approve, and watched until live. Then: one machine, one order, two prices
// published from the order's page, hold, confirm, hand over and return,
// Generate charges (its review shows each amount), pressed again, the invoice
// issued and paid. Amounts are read on the pages first and in the database
// second. Machines and orders are a test case only (rule 17).
const DAILY = 'CAD 45.00';
const FEE = 'CAD 25.00';
const TOTAL = '70.00';

/** A wall-clock minute in the company's zone, `minutes` from now. */
const wall = (minutes: number) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
    hourCycle: 'h23',
  }).formatToParts(new Date(Date.now() + minutes * 60_000));
  const of = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${of('year')}-${of('month')}-${of('day')}T${of('hour')}:${of('minute')}`;
};

test('an owner alone builds, prices and bills a booked record by clicking', async (t) => {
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

        for (const design of RENTAL_DESIGNS) {
          const title =
            design.kind === 'form'
              ? await clickFormDesign(o, design)
              : await clickSettlementDesign(o, design);
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, design.entry);
          clock.mark(design.name);
        }
        await assertOwnApprovals(f.pool, realm, RENTAL_DESIGNS.length);

        // The books start, the chart; no stock is used.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
        await companyTask(o, 'Set books start', start, start);
        await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);

        await o.sidebar('Customers and suppliers');
        await o.press('New');
        await o.fill('Number', 'C-01');
        await o.fill('Name', 'Customer A');
        await o.press('Save');
        await o.sidebar('Machines');
        await o.press('New');
        await o.fill('Name', 'Loader 7');
        await o.press('Save');
        clock.mark('company, customer and machine');

        // The order, agreed from a few minutes ago for two days.
        const from = wall(-10);
        const until = wall(2 * 24 * 60);
        await o.sidebar('Rental orders');
        await o.press('New');
        await o.fill('Name', 'Order 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Customer', 'Customer A');
        await o.fill('Starts at', from);
        await o.fill('Ends at', until);
        await o.press('Save');
        await o.sidebar('Rental orders');
        await o.open('Order 1');
        const order = o.record();

        // Prices, from the order's own page.
        const today = companyToday();
        await o.press('Show prices');
        assert.match(
          await o.text(),
          /Daily rate No price is published yet, so nothing can be charged by this rule\./u,
        );
        for (const [rule, words, typed, shown] of [
          ['Daily rate', 'per day', '45', DAILY],
          ['Delivery fee', 'once, at the start', '25.00', FEE],
        ] as const) {
          await o.fill(`${rule} ${words} (CAD)`, typed);
          await o.fill(`${rule} applies from`, '2026-01-01');
          await o.press(`Review ${rule} price`);
          const review = await o.preview();
          assert.equal(review.title, 'Confirm price');
          assert.deepEqual(review.columns, [
            'Price rule',
            'Price',
            'Applies from',
          ]);
          assert.deepEqual(
            review.rows,
            [[rule, `${shown} ${words}`, '2026-01-01']],
            'the price page did not show the amount, its unit and its day',
          );
          assert.deepEqual(
            (await publishedPrices(f)).filter((p) => p.plan === rule),
            [],
            'a price was published before it was confirmed',
          );
          await o.press('Confirm price');
          assert.match(
            await o.text(),
            new RegExp(
              `${rule} From Price 2026-01-01 ${shown.replace('.', '\\.')} ${words}`,
              'u',
            ),
            'the record page does not list the published price',
          );
        }
        assert.deepEqual(await publishedPrices(f), [
          { plan: 'Daily rate', price: '45', from: '2026-01-01' },
          { plan: 'Delivery fee', price: '25.00', from: '2026-01-01' },
        ]);
        clock.mark('prices');

        // PRICE-FORMS-2: a price list, given to the customer, and a price of
        // the customer's own, from the same page. The own price comes first,
        // so the list's CAD 10.00 is never charged below.
        for (const { words, fields, row, reason } of [
          {
            words: 'list price',
            fields: [
              ['list with this price', 'Trade'],
              ['list price per day (CAD)', '10'],
              ['list price from', '2026-01-01'],
            ],
            row: ['Price list TRADE', 'CAD 10.00 per day'],
            reason: 'Customer A has not been given this list.',
          },
          {
            words: 'list for this customer',
            fields: [
              ['list for this customer', 'Trade'],
              ['list given from', '2026-01-01'],
            ],
            row: ['Customer A', 'Price list TRADE'],
            reason: 'If price list TRADE has a price for this rule',
          },
          {
            words: 'customer price',
            fields: [
              ['customer price per day (CAD)', '45'],
              ['customer price from', '2026-01-01'],
            ],
            row: ['Customer A', 'CAD 45.00 per day'],
            reason:
              'charged CAD 45.00 per day, because a price of their own comes before any price list',
          },
        ]) {
          for (const [label, value] of fields)
            await o.fill(`Daily rate ${label!}`, value!);
          await o.press(`Review Daily rate ${words}`);
          const review = await o.preview();
          assert.deepEqual(review.rows, [
            ['Daily rate', ...row, '2026-01-01', 'No end'],
          ]);
          assert.ok(review.summary.includes(reason), review.summary);
          await o.press('Confirm price');
        }
        assert.match(
          await o.text(),
          /this customer is charged CAD 45\.00 per day, because a price of their own comes before any price list/u,
        );
        clock.mark('customer price and list');

        // A task on the order's page: pressed, reviewed, read, confirmed.
        const reviewed = async (label: string) => {
          await o.press('Review ' + label);
          return o.text();
        };
        const task = async (
          label: string,
          fields: readonly (readonly [string, string])[] = [],
        ) => {
          await o.press(label);
          for (const [name, value] of fields) await o.fill(name, value);
          await reviewed(label);
          await o.press(
            /^Confirm\b/iu.test(label) ? label : 'Confirm ' + label,
          );
          assert.match(await o.text(), new RegExp(label + ': done', 'u'));
          await o.press('Back');
        };

        // Before any hand-over nothing is due, and the review says so.
        await o.press('Generate charges');
        assert.match(
          await reviewed('Generate charges'),
          /Nothing new to charge\./u,
        );
        await o.press('Back');
        assert.deepEqual(await chargesOf(f, order), []);

        // Hold, confirm, hand over and take back the one machine.
        // A hold starts in the future and a hand-over waits for the booked
        // hours: both by the clock on the wall, which nobody moves here.
        const opens = wall(2);
        await task('Hold Machines', [
          ['Start', opens],
          ['End', until],
          ['Which Machines', 'Loader 7'],
        ]);
        await task('Confirm Machines');
        while (wall(0) < opens)
          await new Promise((resolve) => setTimeout(resolve, 1000));
        await task('Hand over Machines');
        await task('Return Machines');
        clock.mark('booked, out and back');

        // RUNNING-CHARGE-2: the order's own page says what is owed so far.
        const owed = async (billed: string, unbilled: string) =>
          assert.match(
            (await o.text()).replace(/\s+/gu, ' '),
            new RegExp(
              `Charge so far Already on an invoice, drafts included CAD ${billed} Not yet billed CAD ${unbilled} Charge so far CAD ${TOTAL}`,
              'u',
            ),
            `the order does not show ${billed} billed and ${unbilled} not yet billed`,
          );
        await owed('0.00', TOTAL);

        // Generate charges: its review is the preview, amount by amount.
        await o.press('Generate charges');
        const preview = await reviewed('Generate charges');
        assert.match(
          preview,
          new RegExp(
            `These charges are drafted onto one invoice\\. Total CAD ${TOTAL}\\.`,
            'u',
          ),
        );
        const lines = await o.table();
        assert.deepEqual(lines.columns, ['Price rule', 'From', 'To', 'Amount']);
        assert.deepEqual(
          lines.rows.map((row) => [row[0], row[3]]),
          [
            ['Daily rate', DAILY],
            ['Delivery fee', FEE],
          ],
          'the preview does not show one day at CAD 45.00 and the fee once',
        );
        assert.deepEqual(
          await chargesOf(f, order),
          [],
          'the preview drafted something',
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        const drafted = await chargesOf(f, order);
        assert.deepEqual(
          drafted.map(({ plan, cents, issued }) => [plan, cents, issued]),
          [
            ['Daily rate', '4500', false],
            ['Delivery fee', '2500', false],
          ],
          'one press did not draft one line per rule at the shown amounts',
        );
        assert.equal(new Set(drafted.map((line) => line.invoice)).size, 1);

        // A second press adds nothing, and its review says so.
        await o.press('Back');
        await owed(TOTAL, '0.00');
        await o.press('Generate charges');
        assert.match(
          await reviewed('Generate charges'),
          /Nothing new to charge\./u,
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        assert.deepEqual(
          await chargesOf(f, order),
          drafted,
          'a second press charged the same time or fee again',
        );
        clock.mark('charges');

        // The invoice: found by its customer, dated, issued.
        await o.sidebar('Rental invoice');
        await o.openRow('Customer A', 'Draft');
        const invoice = o.record();
        assert.equal(invoice, drafted[0]!.invoice);
        await o.press('Edit');
        await o.fill('Document date', today);
        await o.press('Save draft');
        await o.press('Issue');
        const issued = await o.preview();
        assertColumns(issued.columns, ISSUE_COLUMNS);
        assert.deepEqual(
          [issued.summary, issued.rows],
          [
            `Total CAD ${TOTAL}.`,
            [
              ['1100 Accounts receivable', 'receivable', '', TOTAL, ''],
              ['4000 Revenue', 'revenue', '', '', TOTAL],
            ],
          ],
          'the invoice page did not move CAD 70.00 from revenue to the receivable',
        );
        await o.press('Confirm Issue');
        assert.match(await o.text(), /Number RI-000001/u);

        // MARK-SENT-1: the app sends nothing. The invoice says that it was not
        // sent until the owner says how it went out. Which papers still wait is a
        // list of the company's own (SOURCES-MORE-1), and this owner, who works
        // with no help, cannot make it yet: owner-clicks-contract-money reads it.
        await o.sidebar('Rental invoice');
        await o.openRow('Customer A', 'Open');
        assert.equal(o.record(), invoice);
        assert.match(await o.text(), /Not sent yet\./u);
        const sentPage = o.address();
        const sent = async (way: string) => {
          await o.press('Mark as sent');
          await o.fill('Sent on', today);
          await o.fill('How it was sent', way);
          await o.fill('Sent to', 'Customer A, accounts');
          await o.press('Review');
          assert.ok(
            (await o.text()).includes(
              `${today}, by ${way.toLowerCase()}, to Customer A, accounts`,
            ),
          );
          await o.press('Mark as sent');
          await o.visit(sentPage);
        };
        await sent('Email');
        assert.ok(
          (await o.text()).includes(
            `Sent on ${today}, by email, to Customer A, accounts. Recorded by Pilot owner on `,
          ),
        );
        // BATCH-257: taken back by the same named person, then sent again.
        await o.press('Not sent after all');
        await o.fill('Why it was not sent', 'It came back');
        await o.press('Review');
        const undo = await o.text();
        assert.ok(
          undo.includes(
            `Sent by email on ${today} to Customer A, accounts, recorded by Pilot owner`,
          ) && undo.includes('It came back'),
        );
        await o.press('Not sent after all');
        await o.visit(sentPage);
        assert.match(await o.text(), /Not sent yet\./u);
        await sent('Post');
        assert.ok(
          (await o.text()).includes(`Sent on ${today}, by post, to Customer A`),
        );
        assert.doesNotMatch(await o.text(), /Not sent yet/u);

        // Billed and issued: the order still owes nothing new.
        await o.sidebar('Rental orders');
        await o.open('Order 1');
        await o.press('Generate charges');
        assert.match(
          await reviewed('Generate charges'),
          /Nothing new to charge\./u,
        );
        await o.press('Confirm Generate charges');
        assert.equal((await chargesOf(f, order)).length, 2);

        // The customer's payment, issued and applied to the invoice.
        await o.sidebar('Customer receipt');
        await o.press('New');
        await o.fill('Customer', 'Customer A');
        await o.fill('Name', 'Transfer');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.fill('Amount', TOTAL);
        await o.press('Save');
        await o.open('Transfer');
        const payment = o.record();
        await o.press('Issue');
        const paid = await o.preview();
        assert.deepEqual(paid.rows, [
          ['1100 Accounts receivable', 'receivable', '', '', TOTAL],
          ['1050 Undeposited funds', 'undeposited funds', '', TOTAL, ''],
        ]);
        await o.press('Confirm Issue');
        await o.press('Show open balances');
        await o.fill('Document', `RI-000001 · CAD ${TOTAL}`);
        await o.fill('Amount to apply (CAD)', TOTAL);
        await o.press('Review payment');
        assert.deepEqual((await o.preview()).rows, [
          [`CAD ${TOTAL}`, `CAD ${TOTAL}`, `CAD ${TOTAL}`],
        ]);
        await o.press('Confirm payment application');
        assert.match(await o.text(), /Applied 70\.00 CAD Balance 0\.00 CAD/u);
        clock.mark('invoice, payment and application');

        // The books on the company page first, the database second.
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        await o.open('Trial balance');
        assert.deepEqual(
          (await o.tables()).map((table) => table.rows),
          [
            [
              ['CAD', '1050', 'Undeposited funds', 'asset', TOTAL, '0.00'],
              ['CAD', '4000', 'Revenue', 'income', '0.00', TOTAL],
            ],
            [['CAD', TOTAL, TOTAL, '0.00', 'Balanced']],
          ],
          'the trial balance on the company page',
        );
        assert.deepEqual(await netByRole(f), {
          receivable: '0',
          revenue: '-7000',
          undeposited_funds: '7000',
        });
        assert.deepEqual(
          [
            await clickedDocument(f, 'custom_rental_invoice', invoice),
            await clickedDocument(f, 'custom_customer_receipt', payment),
          ],
          [
            { state: 'settled', number: 'RI-000001', balance: '0' },
            { state: 'settled', number: 'RC-000001', balance: '0' },
          ],
        );
        o.assertClean('during the booked record');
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
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('last clicked steps:');
    for (const line of clicks?.trace() ?? []) t.diagnostic(line);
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
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
