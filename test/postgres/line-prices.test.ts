// postgres-suite: postgres-695 (estimate 300 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: the lines of record types that are there,
 * live and with records, start from the price lists; bought lines from what the
 * supplier asks. Set up by the drafts of Customize. Exact amounts throughout.
 *
 * Orders, repairs and buying are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';

import {
  BUY_LINES,
  BUYS,
  cad,
  entity,
  field,
  ORDERS,
  PARTS,
  PRICE_RULES,
  PRICE_SETUP,
  relation,
  REPAIRS,
} from '../helpers/line-prices-fixture.js';
import { pricesWorld } from '../helpers/line-prices-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('lines that are there start from a price', { timeout: 900_000 }, (t) =>
  withProofWorld('line-prices', PRICE_SETUP, async (w) => {
    const p = pricesWorld(w);
    const [plain, special] = [await w.party('Plain'), await w.party('Special')];
    const bolt = await p.item('Bolt', { price_cad: '11.00' });
    const listA = await p.priceList('A', {
      of: bolt,
      prices: [
        ['1', '10'],
        ['10', '9'],
      ],
      customers: [plain, special],
    });
    await p.priceList('B', {
      of: bolt,
      priority: '20',
      prices: [['1', '8.5']],
      customers: [special],
      from: '2026-07-01',
    });
    const before = await p.order(plain, '2026-07-02');
    const old = await p.line(before, bolt, '12', { price: '7', amount: '85' });
    // A lump sum, on a line whose price was left empty.
    const lumpOrder = await w.create(
      REPAIRS,
      { name: 'Lump' },
      { customer: plain },
    );
    const lump = await p.line(lumpOrder, bolt, '12', { amount: '85' }, PARTS);

    for (const rule of PRICE_RULES) await w.ship([rule]);

    await t.test('a saved line keeps its price and its amount', async () => {
      assert.deepEqual(await p.shown(old), ['7.00', '85.00', null]);
      await p.edit(old, { what: 'Looked at' });
      assert.deepEqual((await p.shown(old)).slice(0, 2), ['7.00', '85.00']);
    });

    await t.test('a lump sum stays when a remark is edited', async () => {
      await p.edit(lump, { what: 'Looked at' }, PARTS);
      assert.deepEqual(await p.shown(lump, PARTS), [null, '85.00', null]);
      await p.edit(lump, { quantity: '8' }, PARTS);
      assert.deepEqual(await p.shown(lump, PARTS), [
        '10.00',
        '80.00',
        'Price list “A”',
      ]);
    });

    await t.test('goods that come back: -2 at the price of 2', async () => {
      const order = await p.order(special, '2026-07-02');
      assert.deepEqual(
        (await p.shown(await p.line(order, bolt, '-2'))).slice(0, 2),
        ['8.50', '-17.00'],
      );
    });

    await t.test(
      'a price with more places is never rounded in silence',
      async () => {
        const washer = await p.item('Washer');
        await p.priceList('W', {
          of: washer,
          prices: [['1', '0.125']],
          customers: [plain],
        });
        const line = await p.line(
          await p.order(plain, '2026-07-02'),
          washer,
          '1000',
        );
        assert.deepEqual(await p.shown(line), [
          null,
          null,
          'The price is 0.125, more decimal places than this field keeps, so type it: Price list “W”',
        ]);
        const [found] = [await w.party('Fine')];
        await p.supplierPrice(washer, found, '1', '0.125');
        const buy = await p.order(found, '2026-07-02', 'CAD', BUYS);
        assert.equal(
          (
            await p.shown(
              await p.line(buy, washer, '1000', {}, BUY_LINES),
              BUY_LINES,
            )
          )[1],
          null,
        );
      },
    );

    await t.test('the last day counts, then the next list', async () => {
      const pin = await p.item('Pin');
      await p.priceList('Until', {
        of: pin,
        priority: '20',
        prices: [['1', '3']],
        customers: [plain],
        to: '2026-06-30',
      });
      await p.priceList('After', {
        of: pin,
        prices: [['1', '4']],
        customers: [plain],
      });
      const at = async (day: string) =>
        (await p.shown(await p.line(await p.order(plain, day), pin, '1')))[0];
      assert.deepEqual(
        [await at('2026-06-30'), await at('2026-07-01')],
        ['3.00', '4.00'],
      );
    });

    await t.test('a box on a customer’s line gets no price', async () => {
      const order = await p.order(plain, '2026-07-02');
      assert.deepEqual(
        await p.shown(await p.line(order, bolt, '1', { unit: 'BOX' })),
        [null, null, 'Counted in another unit than the item, so no price'],
      );
      assert.equal(
        (await p.shown(await p.line(order, bolt, '1', { unit: 'ea' })))[0],
        '10.00',
      );
    });

    await t.test('12 pieces: 108.00, 108.00 and 102.00', async () => {
      const at = async (customer: string, day: string) =>
        p.shown(await p.line(await p.order(customer, day), bolt, '12'));
      const list = 'Price list “A”, from 10';
      assert.deepEqual(await at(plain, '2026-07-02'), ['9.00', '108.00', list]);
      assert.deepEqual(await at(special, '2026-06-30'), [
        '9.00',
        '108.00',
        list,
      ]);
      assert.deepEqual(await at(special, '2026-07-02'), [
        '8.50',
        '102.00',
        'Price list “B”, since 2026-07-01',
      ]);
    });

    await t.test('12 to 8 on an open line gives 80.00', async () => {
      const line = await p.line(await p.order(plain, '2026-07-02'), bolt, '12');
      await p.edit(line, { quantity: '8' });
      assert.deepEqual(await p.shown(line), [
        '10.00',
        '80.00',
        'Price list “A”',
      ]);
      // A form sends the price it showed along: nobody typed it.
      await p.edit(line, { quantity: '20', price: '10' });
      assert.deepEqual((await p.shown(line)).slice(0, 2), ['9.00', '180.00']);
    });

    await t.test('a typed 9.75 stays until it is emptied', async () => {
      const order = await p.order(plain, '2026-07-02');
      const line = await p.line(order, bolt, '12', { price: '9.75' });
      assert.deepEqual(await p.shown(line), [
        '9.75',
        '117.00',
        'Typed over: Price list “A”, from 10',
      ]);
      await p.edit(line, { quantity: '8' });
      assert.deepEqual(await p.shown(line), [
        '9.75',
        '78.00',
        'Typed over: Price list “A”',
      ]);
      await p.edit(line, { price: null });
      assert.deepEqual((await p.shown(line)).slice(0, 2), ['10.00', '80.00']);
    });

    await t.test('a later price changes no saved line', async () => {
      const line = await p.line(await p.order(plain, '2026-07-02'), bolt, '2');
      await w.edit('price_list_entry', listA.entries[0]!, { unit_price: '12' });
      await p.edit(line, { what: 'Looked at' });
      assert.equal((await p.shown(line))[0], '10.00');
      const next = await p.line(await p.order(plain, '2026-07-02'), bolt, '2');
      assert.equal((await p.shown(next))[0], '12.00');
      await w.edit('price_list_entry', listA.entries[0]!, { unit_price: '10' });
    });

    await t.test(
      'no list: the item’s own price; another currency: none',
      async () => {
        const nobody = await w.party('Nobody');
        assert.deepEqual(
          await p.shown(
            await p.line(await p.order(nobody, '2026-07-02'), bolt, '2'),
          ),
          ['11.00', '22.00', 'The item’s own price in CAD'],
        );
        const usd = await p.order(plain, '2026-07-02', 'USD');
        assert.deepEqual(await p.shown(await p.line(usd, bolt, '12')), [
          null,
          null,
          'No price in USD',
        ]);
        const undated = await p.order(plain, undefined);
        assert.deepEqual(await p.shown(await p.line(undated, bolt, '12')), [
          null,
          null,
          'No day yet, so no price',
        ]);
      },
    );

    await t.test('a repair shop: today, in its one currency', async () => {
      const job = await w.create(
        REPAIRS,
        { name: 'Pump' },
        { customer: plain },
      );
      assert.deepEqual(
        await p.shown(await p.line(job, bolt, '10', {}, PARTS), PARTS),
        ['9.00', '90.00', 'Price list “A”, from 10'],
      );
    });

    await t.test('supplier X 264.00, supplier Y 120.00', async () => {
      const [x, y] = [await w.party('X'), await w.party('Y')];
      await p.supplierPrice(bolt, x, '1', '2.5');
      await p.supplierPrice(bolt, x, '100', '2.2', {
        supplier_item_number: 'X-77',
        days_to_deliver: '5',
      });
      await p.supplierPrice(bolt, y, '1', '2.4');
      const buy = async (from: string, count: string, currency = 'CAD') =>
        p.shown(
          await p.line(
            await p.order(from, '2026-07-02', currency, BUYS),
            bolt,
            count,
            {},
            BUY_LINES,
          ),
          BUY_LINES,
        );
      assert.deepEqual(await buy(x, '120'), [
        '2.20',
        '264.00',
        'Price of this supplier, from 100, their number X-77, 5 days to deliver',
      ]);
      assert.deepEqual(await buy(y, '50'), [
        '2.40',
        '120.00',
        'Price of this supplier',
      ]);
      assert.deepEqual(await buy(x, '99'), [
        '2.50',
        '247.50',
        'Price of this supplier',
      ]);
      assert.deepEqual(await buy(x, '120', 'USD'), [
        null,
        null,
        'No price of this supplier in USD',
      ]);
    });

    await t.test(
      'two equal prices are refused in words, no amount told',
      async () => {
        const z = await w.party('Z');
        await p.supplierPrice(bolt, z, '1', '5.11');
        await p.supplierPrice(bolt, z, '1', '6.22');
        const order = await p.order(z, '2026-07-02', 'CAD', BUYS);
        const said = await w.tried(`${BUY_LINES}_create`, {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [field(`${BUY_LINES}_line_number`)]: '900',
            [field(`${BUY_LINES}_quantity`)]: '2',
          },
          relations: {
            [relation(`${BUY_LINES}_parent`)]: order,
            [relation(`${BUY_LINES}_item`)]: bolt,
          },
        });
        assert.match(JSON.stringify(said), /equally close/u);
        assert.doesNotMatch(JSON.stringify(said), /5\.11|6\.22/u);
      },
    );

    await t.test(
      'a check refuses the new price: the old one stays and says so',
      async () => {
        const [price, highest] = ['price', 'highest_price'].map((name) => ({
          schemaVersion: 'v6',
          kind: 'field',
          fieldId: field(`${PARTS}_${name}`),
          select: 'value',
        }));
        await w.ship([
          {
            name: 'The highest price of a part',
            draft: () => ({
              kind: 'addField',
              entity: entity(PARTS),
              field: { ...cad('Highest price'), required: false },
            }),
          },
          {
            name: 'No part above it',
            draft: () => ({
              kind: 'addValidation',
              rule: {
                kind: 'validationRule',
                schemaVersion: 'v6',
                ruleId: 'northstar.app:rule.custom_highest_price',
                targetId: entity(PARTS),
                boundOperationIds: ['create', 'update'].map(
                  (one) => `northstar.app:operation.${PARTS}_${one}`,
                ),
                trigger: {
                  kind: 'afterDefaultsOrChangedFields',
                  schemaVersion: 'v6',
                },
                absence: {
                  kind: 'validationThreeValued',
                  schemaVersion: 'v6',
                },
                effect: 'refuse',
                existingRecords: 'grandfather',
                message: 'The price is above the highest price.',
                fieldAnchors: [price!.fieldId],
                predicate: {
                  kind: 'comparison',
                  schemaVersion: 'v6',
                  operator: 'lessThanOrEqual',
                  left: price,
                  right: highest,
                },
              },
            }),
          },
        ]);
        const job = await w.create(
          REPAIRS,
          { name: 'Pump' },
          { customer: plain },
        );
        const part = await p.line(
          job,
          bolt,
          '12',
          { highest_price: '9.5' },
          PARTS,
        );
        // 8 at 10.00 is above the highest price; 8 at 9.00 are 72.00.
        await p.edit(part, { quantity: '8' }, PARTS);
        const [now, amount, note] = await p.shown(part, PARTS);
        assert.deepEqual([now, amount], ['9.00', '72.00']);
        assert.match(
          String(note),
          /Since then: Price list “A”, which makes 10\.00, 1\.00 more than here/u,
        );
      },
    );

    await t.test('the page of an order with 100 lines', async () => {
      const order = await p.order(plain, '2026-07-02');
      for (let at = 0; at < 100; at += 1) await p.line(order, bolt, '2');
      const started = performance.now();
      const page = await w.page(ORDERS, order);
      const took = performance.now() - started;
      assert.match(page, /20\.00/u);
      assert.ok(took < 10_000, `the page took ${took.toFixed(0)} ms`);
      console.log(
        `# the page of an order with 100 lines: ${took.toFixed(0)} ms`,
      );
    });
  }),
);
