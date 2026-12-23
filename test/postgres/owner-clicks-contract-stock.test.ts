// postgres-suite: postgres-263 (estimate 390 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { netByRole } from '../helpers/from-blank-journey.js';
import {
  clickProductAndParties,
  clickSupply,
  companyTask,
  stockAccounting,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import {
  clickBooking,
  clickBooks,
  clickMove,
  clickQuote,
  clickTool,
  CUSTOMER,
  JOURNEY_LIMIT,
  VISIT_STOCK_DESIGN,
  visitClicks,
  visitCompany,
} from '../helpers/owner-clicks-contract.js';
import { trialBalance } from '../helpers/owner-clicks-deposit.js';
import { SUPPLY_DESIGNS } from '../helpers/owner-clicks-purchase-designs.js';

// BOOKED-STAGES-1, stock: a contracted record's tool goes out and comes back,
// by the owner alone in a blank company. The form is clicked with stock and
// no document, and the two designs that put a unit in stock. Stock follows the
// tool, its value does not move, and the record cannot be closed while the
// tool is booked. What is done by a fixture:
// test/helpers/owner-clicks-contract.ts.
const [HOME, OUT] = ['North depot', 'Out with customers'];

test(
  'an owner alone hands a contracted unit of stock out and takes it back',
  JOURNEY_LIMIT,
  async (t) => {
    await visitCompany(
      t,
      {
        designs: [
          VISIT_STOCK_DESIGN,
          ...SUPPLY_DESIGNS.filter((design) => design.kind === 'record'),
        ],
        // Close while the tool is booked.
        refused: { owner: 1 },
      },
      async ({ f, o, mark }) => {
        // ---- The books, stock accounts last; one unit bought into stock.
        await clickBooks(o);
        const [receiving, chosen] = stockAccounting('Receive stock (Arrivals)');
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
        assert.match(await o.text(), /Receive stock complete\./u);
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

        const { approve, open, task } = visitClicks(o);
        await clickQuote(o);
        await approve('Alone here; price checked');
        await clickMove(o, 'Contract');
        mark('contracted');

        // ---- Booked, out and back; stock follows, its value does not move.
        const places = async () => {
          await o.sidebar('Stock by location');
          return Object.fromEntries(
            (await o.table()).rows.map((row) => [row[2]!, row[3]!]),
          );
        };
        const opened = await clickBooking(o);
        await open();
        await o.press('Close');
        await o.press('Confirm Close');
        assert.match(
          await o.text(),
          /Close cannot go ahead while this record has an open booking: Tool \(confirmed\)\./u,
          'closed while the tool was booked',
        );
        await opened();
        assert.match(
          await task('Hand over Tool'),
          new RegExp(`1 EA of Seal kit moves from ${HOME} to ${OUT}\\.`, 'u'),
        );
        assert.deepEqual(await places(), { NORTH: '0', OUT: '1' });
        assert.match(
          await task('Return Tool'),
          new RegExp(`1 EA of Seal kit moves from ${OUT} to ${HOME}\\.`, 'u'),
        );
        assert.deepEqual(
          await places(),
          { NORTH: '1', OUT: '0' },
          'the unit is not back in stock',
        );
        await clickMove(o, 'Close');
        mark('booked, out, back and closed');

        // ---- The books on the page (it says "Balanced"), then storage: the
        // tool went out and came back, and its value did not move.
        assert.deepEqual(await trialBalance(o), [
          ['1200', 'Inventory', '4.00', '0.00'],
          ['2400', 'Accrued liabilities', '0.00', '4.00'],
        ]);
        assert.deepEqual(await netByRole(f), {
          accrued_liability: '-400',
          inventory_asset: '400',
        });
        assert.deepEqual(
          (await stockMovements(f)).map((m) => m.quantity).sort(),
          ['-1', '-1', '1', '1', '1'],
        );
      },
    );
  },
);
