// postgres-suite: postgres-692 (estimate 220 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: a line that no person typed. A button that
 * makes an order from a quote takes the quote's price over, as it does today;
 * one the quote left empty is looked up. A ready-made list brings no price, so
 * each of its lines is looked up for the quantity it comes to.
 *
 * Quotes, orders and kits are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  changeSet,
  entity,
  field,
  LINES,
  ORDERS,
  PRICE_RULES,
  PRICE_SETUP,
  relation,
} from '../helpers/line-prices-fixture.js';
import { pricesWorld } from '../helpers/line-prices-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

const QUOTES = 'custom_quotes';
const KITS = 'custom_kits';
const same = (from: string, to: string, names: readonly string[]) =>
  names.map((name) => ({
    from: field(`${from}_${name}`),
    to: field(`${to}_${name}`),
  }));
const count = (label: string) => ({ label, type: 'decimal', scale: 2 });
const link = (of: string, to: string, label: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(to),
  label,
  required: false,
});
const step = (name: string, patch: unknown) => ({ name, draft: () => patch });
const COPIES = [
  step(
    'Quotes and kits',
    changeSet([
      {
        kind: 'addRecordType',
        label: 'Quotes',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
          { label: 'Order date', type: 'date' },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Kits',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }, count('For')],
      },
      link(QUOTES, 'party', 'Customer'),
      link(ORDERS, QUOTES, 'Quote'),
      link(ORDERS, KITS, 'Kit'),
      { kind: 'addField', entity: entity(ORDERS), field: count('Sets') },
    ]),
  ),
  step(
    'Their lines',
    changeSet([
      {
        kind: 'addLineTable',
        entity: entity(QUOTES),
        label: 'Lines',
        fields: [
          { label: 'What', type: 'text' },
          count('Quantity'),
          {
            label: 'Price',
            type: 'money',
            currency: { kind: 'stored', fieldId: field(`${QUOTES}_currency`) },
          },
        ],
      },
      {
        kind: 'addLineTable',
        entity: entity(KITS),
        label: 'Lines',
        fields: [{ label: 'What', type: 'text' }, count('Quantity')],
      },
      link(`${QUOTES}_lines`, 'item', 'Item'),
      link(`${KITS}_lines`, 'item', 'Item'),
      {
        kind: 'declareLifecycle',
        entity: entity(ORDERS),
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Done', role: 'success' }],
        transitions: [{ label: 'Finish', from: 'Draft', to: 'Done' }],
      },
    ]),
  ),
  step('A quote makes an order', {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make order',
    source: entity(QUOTES),
    target: {
      kind: 'create',
      entity: entity(ORDERS),
      backLink: relation(`${ORDERS}_quote`),
      header: [
        ...same(QUOTES, ORDERS, ['name', 'currency', 'order_date']),
        {
          from: relation(`${QUOTES}_customer`),
          to: relation(`${ORDERS}_customer`),
        },
      ],
      lines: {
        from: relation(`${QUOTES}_lines_parent`),
        to: relation(`${LINES}_parent`),
        map: [
          ...same(`${QUOTES}_lines`, LINES, ['what', 'quantity', 'price']),
          {
            from: relation(`${QUOTES}_lines_item`),
            to: relation(`${LINES}_item`),
          },
        ],
      },
      repeat: 'eachPress',
    },
  }),
  step('A kit fills an order', {
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: entity(ORDERS),
    lines: relation(`${LINES}_parent`),
    sourceLink: relation(`${ORDERS}_kit`),
    sourceLines: relation(`${KITS}_lines_parent`),
    quantity: field(`${ORDERS}_sets`),
    batch: field(`${KITS}_for`),
    map: [
      ...same(`${KITS}_lines`, LINES, ['line_number', 'what']).map((one) => ({
        ...one,
        scaled: false,
      })),
      ...same(`${KITS}_lines`, LINES, ['quantity']).map((one) => ({
        ...one,
        scaled: true,
      })),
      {
        from: relation(`${KITS}_lines_item`),
        to: relation(`${LINES}_item`),
        scaled: false,
      },
    ],
    states: [`northstar.app:state.${ORDERS}_draft`],
  }),
];

test(
  'lines that are copied start from a price too',
  { timeout: 900_000 },
  (t) =>
    withProofWorld(
      'line-prices-copies',
      [...PRICE_SETUP, ...PRICE_RULES, ...COPIES],
      async (w) => {
        const p = pricesWorld(w);
        const [customer, bolt] = [await w.party('Plain'), await p.item('Bolt')];
        await p.priceList('A', {
          of: bolt,
          prices: [
            ['1', '10'],
            ['10', '9'],
          ],
          customers: [customer],
        });
        /** The dearest line first: a list has no order of its own. */
        const linesOf = async (order: string) =>
          (
            await Promise.all(
              (await w.linesOf(ORDERS, order)).map(async (one) =>
                p.shown(one.recordId),
              ),
            )
          ).sort((a, b) => Number(b[0]) - Number(a[0]));

        await t.test(
          'a quote: its price goes along, an empty one is found',
          async () => {
            const quote = await w.create(
              QUOTES,
              { name: 'Quote', currency: 'CAD', order_date: '2026-07-02' },
              { customer },
            );
            for (const [at, price] of [['1', '9.75'], ['2']] as const)
              await w.create(
                `${QUOTES}_lines`,
                {
                  line_number: at,
                  quantity: '12',
                  ...(price ? { price } : {}),
                },
                { parent: quote, item: bolt },
              );
            await w.press(
              `${QUOTES}_orders_generate`,
              await w.onRecord(QUOTES, quote),
            );
            const orders = await w.world.list(
              `northstar.app:query.${ORDERS}_list`,
            );
            assert.equal(orders.length, 1);
            assert.deepEqual(await linesOf(orders[0]!.recordId), [
              ['9.75', '117.00', 'Typed over: Price list “A”, from 10'],
              ['9.00', '108.00', 'Price list “A”, from 10'],
            ]);
          },
        );

        await t.test('a kit: 3 sets of 4 are 12 at 9.00', async () => {
          const kit = await w.create(KITS, { name: 'Kit', for: '1' });
          await w.create(
            `${KITS}_lines`,
            { line_number: '1', quantity: '4' },
            { parent: kit, item: bolt },
          );
          const made = await w.create(
            ORDERS,
            {
              name: 'Kits',
              currency: 'CAD',
              order_date: '2026-07-02',
              sets: '3',
            },
            { customer, kit },
          );
          const preview = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              w.app.runtime.operationGateway.previewLineFill(
                view,
                `northstar.app:operation.${ORDERS}_fill_kit`,
                made,
              ),
          );
          await w.press(`${ORDERS}_fill_kit`, preview.input as never);
          assert.deepEqual(await linesOf(made), [
            ['9.00', '108.00', 'Price list “A”, from 10'],
          ]);
        });
      },
    ),
);
