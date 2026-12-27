// postgres-suite: postgres-38 (estimate 717 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { netByRole, phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickedDocument,
  clickFirstLocation,
  clickProductAndParties,
  clickSupply,
  companyTask,
  companyToday,
  STARTER_CHART,
  stockAccounting,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickAdditions,
  clickRecordDesign,
  openBuilder,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';
import {
  clockedEntries,
  JOB_ADDITIONS,
  JOB_PLAIN,
  linkStaffRecord,
} from '../helpers/owner-clicks-repair.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

// BUILDER-EXISTING-1. An owner alone makes a record type without clocked
// time, stock cost or an invoice, and works with it: Job 1 takes two parts,
// Job 2 waits. Then, on Customize, under "Add to Jobs", the owner
// ticks all of it in one design, approves it as the only person who may, and
// it goes live. Nothing stored on the two jobs changed. Then the old Job 2
// and a new Job 3 are both clocked on, take parts whose cost is on the job,
// and are billed; the old one is paid. The hosting steps and the disclosed
// limits are those of owner-clicks-repair; the owner's own Staff ID is copied
// from the Staff page.

/**
 * Every stored value of the jobs and their lines, the stock and the books. A
 * release check leaves its own records behind, archived; a job is never
 * archived here, so one that were would be missing.
 */
async function storedJobs(f: BrowserStaffFixture) {
  const all: Record<string, unknown> = {
    movements: await stockMovements(f),
    ledger: await netByRole(f),
  };
  for (const type of ['custom_jobs', 'custom_jobs_lines'])
    all[type] = (
      await f.pool.query<{ row: unknown }>(
        `SELECT to_jsonb(t) AS row
           FROM north_star_module.${physicalNameFor('table', 'northstar.app:entity.' + type)} t
          WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
          ORDER BY record_id`,
        [f.realm.tenantId, f.realm.environmentId],
      )
    ).rows.map(({ row }) => row);
  return all;
}

test('an owner adds clocked time, stock cost and an invoice to a record type already in use', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let recording = true;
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

        const goLive = async (
          title: string,
          entry?: string,
          says?: readonly RegExp[],
        ) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true, says);
          await waitUntilLive(o, title, entry);
        };
        // Goods come in at a cost first; only then can a job take them at one.
        for (const design of SUPPLY_DESIGNS) {
          assert.ok(design.kind === 'record');
          await goLive(await clickRecordDesign(o, design), design.entry);
        }
        await goLive(await clickRecordDesign(o, JOB_PLAIN), 'Jobs');
        clock.mark('three designs, no box ticked');

        // Accounts for the receipt and for the take. Later only the take is
        // confirmed again: "Record the cost" changes how it works, and the
        // receipt stays enabled (STOCK-BOOKS-CARRY-2).
        const stockAccounts = async (again: boolean) => {
          await o.sidebar('Companies');
          await o.open('DEFAULT');
          if (!again) {
            const start = { 'Books start (YYYY-MM-DD)': '2000-01-01' };
            await companyTask(o, 'Set books start', start, start);
            await companyTask(o, 'Set up chart', STARTER_CHART, STARTER_CHART);
            await companyTask(
              o,
              'Set up stock accounting',
              ...stockAccounting('Receive stock (Arrivals)'),
            );
          }
          await companyTask(
            o,
            'Set up stock accounting',
            ...stockAccounting(
              'Take from stock (Jobs work lines slip)',
              '5000',
            ),
          );
        };
        await stockAccounts(false);
        await clickProductAndParties(o, [
          ['S-01', 'Supplier A'],
          ['C-01', 'Customer A'],
          ['W-01', 'Pilot owner'],
        ]);
        const { arrival } = await clickSupply(o, {
          request: 'Purchase 1',
          line: 'Ten pieces',
          quantity: '10',
          rate: '3',
          amount: '30',
          arrival: 'Delivery 1',
          cost: '2.5',
        });
        await o.press('Receive stock');
        await o.press('Confirm Receive stock');
        assert.match(await o.text(), /Receive stock complete\./u);
        clock.mark('accounts, products and ten parts');

        const job = async (name: string, quantity: string, charge: string) => {
          await o.sidebar('Jobs');
          await o.press('New');
          await o.fill('Name', name);
          await o.fill('Currency', 'CAD');
          await o.choose('Location', 'North', 'North depot');
          await o.choose('Customer', 'Customer', 'Customer A');
          await o.fill('Line 1 description', 'Seals');
          await o.fill('Line 1 quantity', quantity);
          await o.fill('Line 1 charge', charge);
          await o.choose('Line 1 product', 'Seal', 'Seal kit');
          await o.press('Save draft');
          assert.equal(await o.heading(), name);
          const made = { id: o.record(), address: o.address() };
          await o.press('Open');
          await o.press('Confirm Open');
          assert.match(await o.text(), / Open Open complete\./u);
          return made;
        };
        const doTask = async (label: string, note?: string) => {
          await o.press(label);
          if (note) await o.fill('Note', note);
          await o.press('Review ' + label);
          await o.press('Confirm ' + label);
          assert.match(await o.text(), new RegExp(label + ': done', 'u'));
          await o.press('Back to order');
        };
        /** Every remaining part of the job on one slip, confirmed. */
        const take = async (address: string) => {
          await o.visit(address);
          await doTask('Take work lines from stock');
          await o.press('Open work lines slip');
          const slip = o.record();
          await o.press('Take from stock');
          const { summary, rows } = await o.preview();
          await o.press('Confirm Take from stock');
          assert.match(await o.text(), /Take from stock complete\./u);
          return { slip, summary, rows };
        };
        const margin = async (address: string) => {
          await o.visit(address);
          const panels = await o.tables();
          t.diagnostic('job on screen: ' + JSON.stringify(panels));
          return panels.find(
            (table) => table.caption === 'Posted to this record',
          )?.rows;
        };

        // Before: a job with parts taken, and one still waiting.
        const first = await job('Job 1', '2', '20');
        const early = await take(first.address);
        assert.doesNotMatch(early.summary, /on the record these lines/u);
        const second = await job('Job 2', '3', '45');
        await o.visit(second.address);
        for (const absent of ['Bill lines', 'Clock in as Pilot owner'])
          assert.ok(!(await o.offers(absent)), absent + ' was there before');
        assert.equal(await margin(second.address), undefined);
        clock.mark('two jobs before');

        // Add to Jobs, on the Builder.
        const before = await storedJobs(f);
        // The approver reads what the author was told about older records.
        await goLive(await clickAdditions(o, JOB_ADDITIONS), 'Customer bill', [
          /From now on, when stock accounting is on, each confirmed "[^"]+" slip records its cost of sales on its "Jobs"/u,
          /expenses and income to Jobs, selected on each line\./u,
          /Lines on records of “Jobs” that exist already can be billed with this too, at their full amount\. The system does not know what was billed another way before/u,
          /Where a company has stock accounting switched on for “[^”]+” on “[^”]+”, it stops when this goes live, until the accounts are confirmed again\./u,
        ]);
        assert.deepEqual(
          await storedJobs(f),
          before,
          'going live changed what an existing record had stored',
        );
        await assertOwnApprovals(f.pool, realm, 4);
        await openBuilder(o);
        await o.reveal('Add to Jobs');
        assert.match(
          await o.text(),
          /Jobs already has clocked time and the cost of taken stock and returns of part of a slip and billing of its lines\./u,
        );
        // What is left to add is what nobody chose: ordering for its lines.
        const left = o
          .form('Preview additions')
          .filter({ has: o.valued('previewLabel', 'Jobs') });
        assert.equal(await left.count(), 1);
        assert.match(
          await left.innerText(),
          /Order what its lines are short of on/u,
        );
        assert.equal(
          await left
            .locator('input:not([type="hidden"]), details, select')
            .count(),
          1,
          'a box was offered a second time',
        );
        clock.mark('added to Jobs and live');

        // The accounts again, and the owner's sign-in linked to a contact.
        await stockAccounts(true);
        await o.sidebar('Customers and suppliers');
        await o.open('Pilot owner');
        const contact = o.record();
        await o.taskWindow('Add role', { Role: 'Worker' });
        o.assertClean('before the Staff page');
        assertBrowserOnly(requests.splice(0), o.takeRequests(), o.aborted());
        recording = false;
        await page.goto(realm.identityOrigin + '/staff');
        const staffId = /Staff ID ([0-9a-f-]{36})/u.exec(
          await page.locator('body').innerText(),
        )?.[1];
        assert.ok(staffId, 'the Staff page does not show the owner’s Staff ID');
        await linkStaffRecord(page, staffId, contact);
        await o.home();
        o.takeRequests();
        requests.splice(0);
        recording = true;
        clock.mark('accounts again and contact');

        // The old job and a new one do the same.
        const third = await job('Job 3', '1', '15');
        const slips: string[] = [];
        let invoice = '';
        // The old job's invoice, issued and paid.
        const invoiced = async () => {
          await o.sidebar('Customer bill');
          await o.openRow('Customer A', 'Draft');
          invoice = o.record();
          const today = companyToday();
          await o.press('Edit');
          await o.fill('Document date', today);
          await o.press('Save draft');
          await o.press('Issue');
          assert.match((await o.preview()).summary, /Total CAD 45\.00\./u);
          await o.press('Confirm Issue');
          assert.match(await o.text(), /Number CB-000001/u);
          await o.sidebar('Customer receipt');
          await o.press('New');
          await o.fill('Customer', 'Customer A');
          await o.fill('Name', 'Transfer');
          await o.fill('Currency', 'CAD');
          await o.fill('Document date', today);
          await o.fill('Amount', '45');
          await o.press('Save');
          await o.open('Transfer');
          await o.press('Issue');
          await o.press('Confirm Issue');
          await o.press('Show open balances');
          await o.fill(
            'Document',
            `Customer A · CAD 45.00 on ${today} · CB-000001 · CAD 45.00`,
          );
          await o.fill('Amount to apply (CAD)', '45');
          await o.press('Review payment');
          await o.press('Confirm payment application');
          assert.match(await o.text(), /Applied 45\.00 CAD Balance 0\.00 CAD/u);
        };
        for (const [made, quantity, cost] of [
          [second, '3', '7.50'],
          [third, '1', '2.50'],
        ] as const) {
          await o.visit(made.address);
          await doTask('Clock in as Pilot owner');
          await doTask('Clock out as Pilot owner', 'Fitted');
          assert.match(
            await o.text(),
            /Hours Status Marks Note Pilot owner .* Closed/u,
            'the job does not show the time',
          );
          const taken = await take(made.address);
          slips.push(taken.slip);
          assert.match(
            taken.summary,
            /Debit cost of sales on the record these lines are taken for and credit inventory/u,
          );
          assert.equal(taken.rows[0]?.[2], quantity);
          assert.deepEqual(
            await margin(made.address),
            [['CAD', '0.00', cost, '0.00', cost]],
            'the job does not show its parts’ cost',
          );
          await o.press('Bill lines');
          await o.press('Review Bill lines');
          await o.press('Confirm Bill lines');
          assert.match(await o.text(), /Bill lines: done/u);
          if (made === second) await invoiced();
        }
        // Job 1's parts were taken before: its page collects no cost.
        assert.doesNotMatch(
          JSON.stringify((await margin(first.address)) ?? []),
          /5\.00/u,
          'a slip confirmed before the change was counted afterwards',
        );
        clock.mark('old and new job: time, parts, billed; one paid');

        // The same in storage.
        assert.deepEqual(await stockMovements(f), [
          { record: arrival, quantity: '10', value: '25' },
          { record: early.slip, quantity: '-2', value: '-5' },
          { record: slips[0], quantity: '-3', value: '-7.5' },
          { record: slips[1], quantity: '-1', value: '-2.5' },
        ]);
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-2500',
          cost_of_sales: '1500',
          inventory_asset: '1000',
          receivable: '0',
          revenue: '-4500',
          undeposited_funds: '4500',
        });
        assert.deepEqual(
          await clickedDocument(f, 'custom_customer_bill', invoice),
          { state: 'settled', number: 'CB-000001', balance: '0' },
        );
        assert.deepEqual(
          (await clockedEntries(f))
            .map(({ entry }) => entry as Record<string, unknown>)
            .map((e) => [e.record_id, e.worker_record_id, e.state])
            .sort(),
          [
            [second.id, contact, 'closed'],
            [third.id, contact, 'closed'],
          ].sort(),
        );
        o.assertClean('at the end');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        onErpRequest: ({ method, path }) => {
          if (recording) requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast steps:\n' +
        (clicks?.trace() ?? []).slice(-14).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
