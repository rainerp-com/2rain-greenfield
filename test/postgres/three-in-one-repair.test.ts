// postgres-suite: postgres-204 (estimate 230 s)
/**
 * THREE-IN-ONE-1, repair: in the same configured company as the sale and the
 * rental, a job takes parts off stock at cost, an invited technician clocks
 * time at a pay rate, and the job is billed and paid. All of it on the
 * signed-in staff pages, by two people.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import { stockMovements } from '../helpers/owner-clicks-journey.js';
import { clockedEntries } from '../helpers/owner-clicks-repair.js';
import {
  applyTo,
  buy,
  invitePerson,
  issue,
  issueDraftInvoice,
  money,
  move,
  newItem,
  newJob,
  newParty,
  ownList,
  setUpCompany,
  stockOf,
  takeParts,
  task,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { TECHNICIAN_ROLE } from '../helpers/three-in-one-setup.js';

test('the same company runs a repair job with parts, technician time, invoice and payment', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      const company = await setUpCompany(shop, ['job']);
      await newItem(o, { sku: 'PART-AX19', name: 'Seal kit' });
      for (const [number, name] of [
        ['S-01', 'Supplier A'],
        ['C-01', 'Customer A'],
        ['W-01', 'Terry Tech'],
      ] as const)
        await newParty(o, number, name);
      await o.sidebar('Customers and suppliers');
      await o.open('Terry Tech');
      const contact = o.record();
      await o.taskWindow('Add role', { Role: 'Worker' });
      const receipt = await buy(o, {
        name: 'Lot 1',
        item: 'Seal kit',
        quantity: '10',
        cost: '2.5',
      });
      mark('company, items, people and parts');

      const job = await newJob(o, {
        name: 'Job 1',
        customer: 'Customer A',
        parts: '3',
        charge: '45',
      });
      // CAD 36.00 an hour is one cent a second, so the cost can be checked.
      await task(o, 'Add a pay rate', {
        Person: 'Terry Tech',
        'From date (YYYY-MM-DD)': '2026-01-01',
        'Rate per hour': '36',
        'Currency (for example CAD)': 'CAD',
      });
      // Sold at CAD 480.00 an hour, so a started quarter hour is CAD 120.00.
      await o.sidebar('Billing rates');
      await o.press('New');
      await o.fill('Name', 'Terry Tech, bench');
      await o.fill('Rate per hour', '480');
      await o.fill('Person', 'Terry Tech');
      await o.press('Save');
      const technician = await invitePerson(shop, {
        name: 'Terry Tech',
        role: TECHNICIAN_ROLE.name,
        company,
        contact,
      });
      mark('job, pay rate and technician');

      // The technician finds the job, clocks time and takes the parts.
      await technician.home();
      await technician.sidebar('Jobs');
      await technician.open('Job 1');
      await task(technician, 'Clock in as Terry Tech');
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await task(technician, 'Clock out as Terry Tech', {
        Note: 'Fitted three new seals.',
      });
      const slip = await takeParts(o, technician, job.address, {
        quantity: '3',
        value: 'CAD -7.50',
      });
      const page = await technician.text();
      assert.doesNotMatch(page, /Customer A|Pay rates|Profit and loss/u);
      mark('time and parts');

      // The owner reads both costs on the job.
      const entries = await clockedEntries(f);
      assert.equal(entries.length, 1);
      const entry = entries[0]!.entry as Record<string, unknown>;
      assert.deepEqual(
        [entries[0]!.person, entry.record_id, entry.state],
        ['Terry Tech', job.record, 'closed'],
      );
      const cents = Number(entry.seconds);
      assert.ok(cents >= 2, 'the clock did not run');
      await o.visit(job.address);
      const shown = await o.tables();
      const rows = (caption: string) =>
        shown.find((table) => table.caption === caption)?.rows;
      assert.deepEqual(rows('Margin'), [
        ['CAD', '0.00', '7.50', '0.00', '7.50', '-7.50'],
      ]);
      assert.deepEqual(rows('Labour'), [
        ['CAD', (cents / 100).toFixed(2), (-(750 + cents) / 100).toFixed(2)],
      ]);

      // Bill the parts and the clocked time, nobody typing the charge.
      await task(o, 'Bill lines');
      await o.visit(job.address);
      await task(o, 'Bill time');
      const invoice = await issueDraftInvoice(o, 'Customer A');
      assert.deepEqual(
        invoice.rows.map((row) => [row[0], row.at(-2), row.at(-1)]),
        [
          ['1100 Accounts receivable', '165.00', ''],
          ['4000 Revenue', '', '165.00'],
        ],
      );
      const sent = await o.text();
      assert.match(
        sent,
        /Terry Tech, 15 min at CAD 480\.00 an hour, \d{1,2} \w{3} \d{4}/u,
        'the invoice does not say whose time, how much and at which rate',
      );
      assert.doesNotMatch(sent, /36\.00/u, 'the invoice shows the pay rate');
      await o.visit(job.address);
      assert.match(
        await o.text(),
        new RegExp(`${invoice.number} · CAD 165\\.00`, 'u'),
        'the job does not count the time it was billed for',
      );
      await money(o, 'Customer payments', {
        name: 'Transfer 1',
        customer: 'Customer A',
        amount: '165',
      });
      await issue(o);
      await applyTo(o, `${invoice.number} · CAD 165.00`, '165.00');
      await o.visit(job.address);
      // Gap R4: the invoiced CAD 165 does not reach the job's own margin.
      assert.deepEqual(
        (await o.tables()).find((table) => table.caption === 'Margin')?.rows,
        [['CAD', '0.00', '7.50', '0.00', '7.50', '-7.50']],
      );
      await move(o, 'Close');
      mark('invoiced and paid');

      assert.deepEqual(await stockOf(o, 'Seal kit'), {
        onHand: '7',
        owed: '0',
        value: 'CAD 17.50',
      });
      assert.deepEqual(await trialBalance(o), [
        ['1050', 'Undeposited funds', '165.00', '0.00'],
        ['1200', 'Inventory', '17.50', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '25.00'],
        ['4000', 'Revenue', '0.00', '165.00'],
        ['5000', 'Cost of sales', '7.50', '0.00'],
      ]);
      assert.deepEqual(await stockMovements(f), [
        { record: receipt, quantity: '10', value: '25' },
        { record: slip, quantity: '-3', value: '-7.5' },
      ]);
      assert.deepEqual(await netByRole(f), {
        accrued_liability: '-2500',
        cost_of_sales: '750',
        inventory_asset: '1750',
        receivable: '0',
        revenue: '-16500',
        undeposited_funds: '16500',
      });
      mark('books and stock agree');

      // The technician's role opens no invoice: a refusal page answers.
      await shop.unwatched(async () => {
        technician.stop();
        await ownList(technician, 'Customer invoices').catch(() => undefined);
        assert.doesNotMatch(
          await technician.text(),
          /INV-0|165\.00/u,
          'the technician was shown the invoices',
        );
      }, false);
    },
    { worker: true },
  );
});
