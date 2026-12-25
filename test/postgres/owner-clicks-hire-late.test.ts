// postgres-suite: postgres-488 (estimate 480 s)
/**
 * HIRE-FAULTS-2, clicked by the owner alone from a blank company, under the
 * rules of owner-clicks-rental.test.ts: a tool that is stock is handed over,
 * "it never happened" takes that back, the booked hours end, and the same page
 * records the hand-over with the time it really took place. Its application
 * lets a hand-over be put right; the signed-in form does not offer that yet
 * (BATCH-268). No clock is moved: the hours are a few minutes and the test
 * waits for their end.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftBookedRecord,
  draftLinkedDocument,
} from '../../packages/customization/src/index.js';
import { withInstalled } from '../helpers/installed-design.js';
import {
  clickBooks,
  clickTool,
  CUSTOMER,
  JOURNEY_LIMIT,
  UNIT,
  VISIT,
  visitClicks,
  visitCompany,
  wall,
} from '../helpers/owner-clicks-contract.js';
import {
  clickProductAndParties,
  clickSupply,
  companyTask,
  stockAccounting,
} from '../helpers/owner-clicks-journey.js';

const [HOME, OUT] = ['North depot', 'Out with customers'];
const entity = (name: string) => `northstar.app:entity.${name}`;
const product = { label: 'Product', target: entity('item') };
/** What puts one unit in stock, as the Builder's own form drafts it. */
const SUPPLY = [
  {
    name: 'Source requests',
    draft: (authored: unknown) =>
      draftLinkedDocument(
        authored,
        entity('location'),
        'Source requests',
        'exactDecimal',
        {
          linesLabel: 'Entries',
          valueLabel: 'Requested',
          columns: [
            { label: 'Unit', format: 'shortCode' },
            { label: 'Unit rate', format: 'exactDecimal' },
            { label: 'Amount', format: 'money' },
          ],
          headerReference: { label: 'Supplier', target: entity('party') },
          reference: product,
          stock: 'supply',
        },
      ),
  },
  {
    name: 'Arrivals',
    draft: (authored: unknown) =>
      draftLinkedDocument(
        authored,
        entity('location'),
        'Arrivals',
        'exactDecimal',
        {
          linesLabel: 'Entries',
          valueLabel: 'Arrived',
          headerReference: {
            label: 'Source',
            target: entity('custom_source_requests'),
          },
          reference: product,
          stock: 'receiveAgainstSupplyWithCost',
        },
      ),
  },
] as const;
const VISITS = {
  name: 'Visits',
  draft: (authored: unknown) =>
    draftBookedRecord(authored, {
      label: 'Visit',
      customer: { target: 'northstar.app:entity.party', label: 'Customer' },
      booked: { newLabel: 'Tool' },
      stock: {
        itemLink: 'Stock item',
        homeLink: 'Kept at',
        outLink: 'Out at',
      },
      corrections: true,
    }),
};

test(
  'an owner alone records a hand-over again that was taken back, after the booked hours are over',
  JOURNEY_LIMIT,
  async (t) => {
    await withInstalled([...SUPPLY, VISITS], (initial) =>
      visitCompany(
        t,
        {
          designs: [],
          initial,
        },
        async ({ o, mark }) => {
          await clickBooks(o);
          const [receiving, chosen] = stockAccounting(
            'Receive stock (Arrivals)',
          );
          await companyTask(o, 'Set up stock accounting', receiving, chosen);
          await clickProductAndParties(o, [
            ['S-01', 'Supplier A'],
            ['C-01', CUSTOMER],
          ]);
          await clickSupply(o, {
            request: 'Request 1',
            line: 'First request line',
            quantity: '1',
            rate: '4',
            amount: '4',
            arrival: 'First delivery',
            cost: '4',
            receivedDaysAgo: 5,
          });
          await o.press('Receive stock');
          await o.press('Confirm Receive stock');
          await o.sidebar('Locations');
          await o.press('New');
          await o.fill('Code', 'OUT');
          await o.fill('Name', OUT);
          await o.fill('Type', 'Warehouse');
          await o.press('Save');
          await clickTool(o, [
            ['Stock item', 'Seal kit'],
            ['Kept at', HOME],
            ['Out at', OUT],
          ]);
          mark('books and one unit in stock');

          const places = async () => {
            await o.sidebar('Stock by location');
            return Object.fromEntries(
              (await o.table()).rows.map((row) => [row[2]!, row[3]!]),
            );
          };
          const until = async (time: string) => {
            while (wall(0) < time)
              await new Promise((resolve) => setTimeout(resolve, 1000));
          };
          const { open, task } = visitClicks(o);
          const [opens, ends] = [wall(2), wall(5)];
          await o.sidebar('Visit');
          await o.press('New');
          await o.fill('Name', VISIT);
          await o.fill('Currency', 'CAD');
          await o.fill('Customer', CUSTOMER);
          await o.fill('Starts at', opens);
          await o.fill('Ends at', ends);
          await o.press('Save');
          await task('Hold Tool', [
            ['Start', opens],
            ['End', ends],
            ['Which Tool', UNIT],
          ]);
          await task('Confirm Tool');
          await until(opens);
          await task('Hand over Tool');
          assert.deepEqual(await places(), { NORTH: '0', OUT: '1' });
          await task('Tool: it never happened', [
            ['Reason', 'The wrong one was pressed'],
          ]);
          assert.deepEqual(await places(), { NORTH: '1', OUT: '0' });
          mark('out, and taken back');

          await until(ends);
          await open();
          assert.ok(
            await o.offers('Hand over Tool'),
            'it cannot be recorded any more',
          );
          assert.match(
            await task('Hand over Tool', [
              ['When it was handed over', opens],
              ['Note', 'It did leave'],
            ]),
            new RegExp(`1 EA of Seal kit moves from ${HOME} to ${OUT}\\.`, 'u'),
          );
          assert.deepEqual(await places(), { NORTH: '0', OUT: '1' });
          await task('Return Tool');
          assert.deepEqual(await places(), { NORTH: '1', OUT: '0' });
          mark('out again with its real time, and back');
        },
      ),
    );
  },
);
