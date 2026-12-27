// postgres-suite: postgres-125 (estimate 511 s)
/**
 * READ-SCOPE-1, part 3, on PostgreSQL: the company shows a price made of a
 * cost to technicians, who may not see the cost. They read and change the
 * price and its totals, and are never told the cost, the mark-up or where the
 * price came from: while the rule is on, after it is taken off, and by no
 * filter, sort or save.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { withProofWorld, words } from '../helpers/proof-world.js';
import { hide } from '../helpers/role-reads-fixture.js';
import {
  COMES_FROM,
  LOOKED_UP,
  PERCENT,
  readsJobs,
  showItemPrice,
} from '../helpers/shown-prices-fixture.js';
import { BEN, technicianOf } from '../helpers/shown-prices-world.js';
import {
  BANDS,
  entity,
  field,
  ITEM_PRICE,
  ITEM_STEPS,
  JOBS,
  PARTS,
  STARTING_SETUP,
} from '../helpers/starting-values-fixture.js';
import { startingWorld } from '../helpers/starting-values-world.js';

const AMOUNT = field(`${PARTS}_item_amount`);
const TOTAL = field(`${JOBS}_items_total`);
const COST = field('item_standard_cost_cad');
const number = (value: unknown) =>
  value === undefined || value === null ? value : Number(value);
/** The cost, the mark-up, and the sentence that holds both. */
const TELLS = /"(?:20|60)(?:\.0+)?"|plus 60/u;

test(
  'a price made of a cost is shown to a role, and nothing it was made of',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld(
      'role-shown-prices',
      [...STARTING_SETUP, ...ITEM_STEPS],
      async (w) => {
        const s = startingWorld(w);
        await w.ship([{ name: 'Technicians', draft: readsJobs }]);
        const mark = await s.band('60');
        const { give, technician, ship, read, list } = await technicianOf(w);
        const item = await w.create('item', {
          sku: 'BRG-7',
          name: 'Bearing 7',
          standard_cost_cad: '20',
          price_cad: '25',
          base_unit: 'EA',
          description: 'Test bearing',
        });
        const customer = await s.customer('Agreed', '85.00');
        const job = await s.job({ hours: '3' }, customer);
        const line = await w.create(
          PARTS,
          { line_number: '1', task: 'Fit', quantity: '2' },
          { parent: job, item },
        );
        const page = async () =>
          words(
            await (
              await fetch(w.urlOf(JOBS, job), {
                headers: { cookie: `northstar-demo-actor=${BEN}` },
              })
            ).text(),
          );
        /** What Ben reads: price, amount, total of the job. */
        const prices = async (withItem = true) => {
          const [l, j] = [await read(PARTS, line), await read(JOBS, job)];
          const { values, withheldFieldIds = [] } = l;
          assert.ok(withheldFieldIds.includes(COMES_FROM), 'the evidence');
          assert.ok(withheldFieldIds.includes(LOOKED_UP), 'what was looked up');
          assert.doesNotMatch(
            JSON.stringify([values, j.values]),
            TELLS,
            'the cost or the mark-up is told',
          );
          // Items are every company's: a role of one company reads none.
          if (withItem)
            assert.ok(
              (await read('item', item)).withheldFieldIds?.includes(COST),
              'the cost',
            );
          return [
            number(values[ITEM_PRICE]),
            number(values[AMOUNT]),
            number(j.values[TOTAL]),
          ];
        };
        const HIDDEN = [undefined, undefined, undefined];

        await technician();
        await t.test('without the tick it is hidden', async () => {
          assert.deepEqual(await prices(), HIDDEN);
        });

        await ship('Technicians see the price', showItemPrice);
        await t.test('with it, the price and what is made of it', async () => {
          assert.deepEqual(await prices(), [32, 64, 64]);
          const seen = await page();
          assert.match(seen, /(?<!\d)32\.00/u);
          assert.doesNotMatch(seen, /plus 60|(?<!\d)20\.00/u);
          // The mark-up is gone from its own record.
          const band = await read(BANDS, mark);
          assert.ok(!(PERCENT in band.values));
          assert.ok(band.withheldFieldIds?.includes(PERCENT));
        });

        await t.test(
          'no filter or sort tells more than the price',
          async () => {
            assert.equal((await list({ search: '' })).records.length, 1);
            for (const id of [LOOKED_UP, COMES_FROM]) {
              const said = [];
              for (const direction of ['ascending', 'descending'])
                said.push(
                  await list({ sort: [{ fieldId: id, direction }] }).then(
                    () => 'answered',
                    (error: Error) => error.message,
                  ),
                );
              assert.notEqual(said[0], 'answered', id);
              assert.equal(said[0], said[1]);
            }
            for (const search of ['plus 60', 'Standard cost'])
              assert.equal((await list({ search })).records.length, 0, search);
          },
        );

        await t.test(
          'who sees the price may change it, and empty it',
          async () => {
            const patch = async (price: string | null) => {
              const done = await w.world.invoke(
                `${PARTS}_update`,
                {
                  recordId: line,
                  expectedRevision: await w.revision(PARTS, line),
                  patch: { [ITEM_PRICE]: price },
                } as never,
                { actor: BEN } as never,
              );
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              assert.doesNotMatch(JSON.stringify(done.readBack), TELLS);
              return number(done.readBack!.values[ITEM_PRICE]);
            };
            assert.equal(await patch('41'), 41);
            assert.deepEqual(await prices(), [41, 82, 82]);
            // Emptied by somebody who sees it, it is looked up again.
            assert.equal(await patch(null), 32);
            assert.deepEqual(await prices(), [32, 64, 64]);
          },
        );

        await t.test(
          'who also sees the mark-up is not shown the price',
          async () => {
            await technician(null, `${BANDS}_read`);
            const band = await read(BANDS, mark);
            assert.equal(number(band.values[PERCENT]), 60);
            const line32 = await read(PARTS, line);
            assert.equal(line32.values[ITEM_PRICE], undefined);
            assert.ok(line32.withheldFieldIds?.includes(ITEM_PRICE));
            const seen = await page();
            assert.doesNotMatch(seen, /(?<!\d)32\.00/u);
            await technician();
            assert.deepEqual(await prices(), [32, 64, 64]);
          },
        );

        await t.test('another role is not shown it by this tick', async () => {
          await give({ company: null, without: ['vendor_bill_read'] });
          assert.deepEqual(await prices(), HIDDEN);
          await technician(COMPANY);
          assert.deepEqual(await prices(false), [32, 64, 64]);
          await technician();
        });

        await ship('No rule', {
          kind: 'declareStartingValue',
          entity: entity(PARTS),
          fieldId: ITEM_PRICE,
          remove: 'yes',
        });
        await t.test('the rule is taken off: the same is shown', async () => {
          assert.deepEqual(await prices(), [32, 64, 64]);
          assert.doesNotMatch(await page(), /plus 60|(?<!\d)20\.00/u);
        });

        await ship('No tick', hide(PARTS));
        await t.test('the tick is taken off: hidden again', async () => {
          assert.deepEqual(await prices(), HIDDEN);
        });
      },
    ),
);
