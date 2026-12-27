// postgres-suite: postgres-512 (estimate 260 s)
/**
 * MARKUP-UNSEEN-1 on PostgreSQL: a price was once made with the mark-up table
 * of last year. The tick that shows it to technicians hides this year's table
 * alone. Where no role of the person reads the old one, the price is shown;
 * where one does, it stays hidden until that table is hidden as well.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { withProofWorld } from '../helpers/proof-world.js';
import { hide } from '../helpers/role-reads-fixture.js';
import { readsJobs, showItemPrice } from '../helpers/shown-prices-fixture.js';
import { technicianOf } from '../helpers/shown-prices-world.js';
import {
  entity,
  field,
  ITEM_PRICE,
  ITEM_STEPS,
  itemRule,
  JOBS,
  PARTS,
  STARTING_SETUP,
} from '../helpers/starting-values-fixture.js';
import { startingWorld } from '../helpers/starting-values-world.js';

const OLD = 'custom_old_markups';
const [UP_TO, PERCENT] = [field(`${OLD}_cost_up_to`), field(`${OLD}_percent`)];
const OLD_TABLE = {
  kind: 'addRecordType',
  label: 'Old markups',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    {
      label: 'Cost up to',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
    { label: 'Percent', type: 'decimal', scale: 2 },
  ],
};

test(
  'a mark-up table of an older rule hides the price only from who may read it',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld(
      'mark-up-unseen',
      [
        ...STARTING_SETUP,
        ITEM_STEPS[0]!,
        { name: 'Last year’s mark-ups', draft: () => OLD_TABLE },
        {
          name: 'The price is made with them',
          draft: () => ({
            ...itemRule,
            markUp: [entity(OLD), UP_TO, PERCENT].join(' '),
          }),
        },
      ],
      async (w) => {
        const s = startingWorld(w);
        // A release of its own, so that the older rule was live before it.
        await w.ship([
          { name: 'With this year’s from now on', draft: () => itemRule },
        ]);
        await w.ship([{ name: 'Technicians', draft: readsJobs }]);
        await s.band('60');
        const { technician, ship, read } = await technicianOf(w);
        const item = await w.create('item', {
          sku: 'BRG-7',
          name: 'Bearing 7',
          standard_cost_cad: '20',
          price_cad: '25',
          base_unit: 'EA',
          description: 'Test bearing',
        });
        const job = await s.job(
          { hours: '3' },
          await s.customer('Agreed', '85.00'),
        );
        const line = await w.create(
          PARTS,
          { line_number: '1', task: 'Fit', quantity: '2' },
          { parent: job, item },
        );
        /** The price as Ben reads it, and never the cost or the mark-up. */
        const price = async () => {
          const { values } = await read(PARTS, line);
          assert.doesNotMatch(
            JSON.stringify([values, (await read(JOBS, job)).values]),
            /(?<![\d.])(?:20|60)(?:\.0+)?(?![\d.])|plus/u,
          );
          const said = values[ITEM_PRICE];
          return said === undefined ? 'hidden' : Number(said);
        };
        await ship('Technicians see the price', showItemPrice);

        await t.test('no role of his reads the old table: 32.00', async () => {
          await technician(null, undefined, [`${OLD}_read`]);
          assert.equal(await price(), 32, 'hidden from everybody');
        });
        await t.test('his role reads it: hidden', async () => {
          await technician();
          assert.equal(await price(), 'hidden', 'the mark-up can be read');
        });
        await t.test('a second role alone reads it: hidden', async () => {
          await technician(null, `${OLD}_read`, [`${OLD}_read`]);
          assert.equal(await price(), 'hidden', 'the mark-up can be read');
        });
        await ship('The old table hidden too', hide(OLD, UP_TO, PERCENT));
        await t.test('hidden from the role as well: 32.00', async () => {
          await technician();
          assert.equal(await price(), 32);
        });
      },
    ),
);
