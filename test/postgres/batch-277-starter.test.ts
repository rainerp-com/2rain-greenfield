// postgres-suite: postgres-728 (estimate 300 s)
/**
 * BATCH-277: the ready-made company with every step taken at its start, and
 * the new choices of the batch saved on it through Customize. An order
 * takes its site from the customer and its price from the list, its page opens,
 * and the last choice goes back while the orders stay. Test data only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';

import {
  BUYING,
  NEW_CHOICES,
  SALES,
  SITES,
  wholeStarter,
} from '../helpers/batch-277-starter-steps.js';
import { JIG, JIG_KIND, JOB } from '../helpers/kind-count-steps.js';
import {
  field,
  N,
  relation,
  withProofWorld,
  type Json,
} from '../helpers/proof-world.js';
import { typed } from '../helpers/starting-values-world.js';

const keyed = (type: string, of: Json, id: (local: string) => string) =>
  Object.fromEntries(
    Object.entries(of).map(([name, value]) => [
      name.startsWith('custom_') ? id(name) : id(`${type}_${name}`),
      value,
    ]),
  );

test(
  'BATCH-277: the whole starter with every new choice opens, saves and goes back',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld(
      'batch-277-starter',
      NEW_CHOICES.slice(0, -1),
      async (w) => {
        // The last one is a change of its own, so that it can go back alone.
        await w.ship(NEW_CHOICES.slice(-1));
        /** A record that every company shares. */
        const shared = async (type: string, values: Json, links: Json = {}) => {
          const recordId = randomUUID();
          await w.press(`${type}_create`, {
            recordId,
            values: keyed(type, typed(values), field),
            relations: keyed(type, links, relation),
          });
          return recordId;
        };
        const seen = async (type: string, id: string, name: string) =>
          (await w.world.read(type, id)).values[field(`${type}_${name}`)] ??
          null;
        const site = await shared(SITES, { name: 'North gate' });
        const customer = await shared(
          'party',
          { number: 'C-1', name: 'Maple Farm' },
          { custom_party_usual_site: site },
        );
        const depot = await w.create('location', {
          code: 'DEPOT',
          name: 'Depot',
          type: `${N}option.warehouse`,
        });
        const item = await w.create('item', {
          sku: 'BOLT',
          name: 'Bolt',
          base_unit: 'EA',
        });
        const list = await shared('price_list', {
          code: 'A',
          name: 'A',
          currency: 'CAD',
          priority: '10',
          status: `${N}option.price_list_status_active`,
        });
        await shared(
          'price_list_entry',
          { item_id: item, minimum_quantity: '1', unit_price: '5' },
          { price_list: list },
        );
        await shared(
          'price_list_assignment',
          { party_id: customer },
          { price_list: list },
        );
        const order = async (name: string) => {
          const id = await w.create(
            SALES,
            { name, currency: 'CAD' },
            { location: depot, customer },
          );
          const line = await w.create(
            `${SALES}_lines`,
            {
              line_number: '1',
              description: 'Bolts',
              ...typed({ ordered: '3', amount: '15' }),
            },
            { parent: id, product: item },
          );
          return { id, line };
        };

        await t.test(
          'an order starts from its customer and the list',
          async () => {
            const { id, line } = await order('Sale 1');
            assert.equal(
              await seen(SALES, id, 'site_comes_from'),
              'Usual site of Customer',
            );
            assert.equal(
              Number(await seen(`${SALES}_lines`, line, 'unit_price')),
              5,
            );
            const page = await w.page(SALES, id);
            assert.match(page, /Sale 1/u);
            assert.match(page, /North gate/u);
          },
        );

        await t.test(
          'a supplier’s price stays required on an order',
          async () => {
            const supplier = await shared('party', {
              number: 'S-1',
              name: 'Oak',
            });
            const buy = await w.create(
              BUYING,
              { name: 'Purchase 1', currency: 'CAD' },
              { location: depot, supplier },
            );
            const said = await w.tried(`${BUYING}_lines_create`, {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: keyed(
                `${BUYING}_lines`,
                {
                  line_number: '1',
                  description: 'Bolts',
                  unit: 'EA',
                  ...typed({ ordered: '3', amount: '0' }),
                },
                field,
              ),
              relations: keyed(
                `${BUYING}_lines`,
                { parent: buy, product: item },
                relation,
              ),
            });
            assert.match(said, /Type the value yourself\./u);
          },
        );

        await t.test('a job asks for one of a kind; then no more', async () => {
          const kind = await w.create(JIG_KIND, { name: 'Frame jig' });
          const jig = await w.create(JIG, { name: 'J-1' });
          const verb = `${JOB}_jig_kind`;
          await w.press(`${verb}_add`, {
            ...(await w.onRecord(JIG_KIND, kind)),
            arguments: { resourceId: jig, reason: 'Ours', asNow: true },
          });
          const job = await w.create(JOB, { name: 'Gate' });
          await w.press(`${verb}_hold`, {
            ...(await w.onRecord(JOB, job)),
            arguments: {
              resourceId: kind,
              quantity: '1',
              interval: {
                kind: 'time',
                start: '2030-06-10T09:00',
                end: '2030-06-12T09:00',
              },
            },
          });
          assert.match(await w.page(JOB, job), /Frame jig/u);
        });

        await t.test(
          'the last choice goes back, and the rest works',
          async () => {
            await w.ship([], 'instead');
            const { id, line } = await order('Sale 2');
            assert.equal(
              Number(await seen(`${SALES}_lines`, line, 'unit_price')),
              5,
            );
            assert.match(await w.page(SALES, id), /North gate/u);
            assert.match(await w.page(SITES, site), /North gate/u);
          },
        );
      },
      wholeStarter(),
    ),
);
