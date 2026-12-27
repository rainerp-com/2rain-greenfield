// postgres-suite: postgres-772 (estimate 200 s)
/**
 * BATCH-279, money: the price of a line that comes from the price lists
 * (PRICE-LIST-ANY-1), where the line goes to another record (LINES-MOVE-1) and
 * where its item is chosen later (LINES-FOLLOW-1).
 *
 * 12 at 8.50 are 102.00. The list says 8.00 since; the same line on another
 * sale of the same customer still costs 102.00. A line in words gets the price
 * of the item that is chosen for it, 4 at 8.00; a price somebody typed stays.
 *
 * Sales are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { moverOf, moving } from '../helpers/batch-279-lines.js';
import { SALE, withFollowing } from '../helpers/lines-follow-designs.js';
import { linesFollowWorld } from '../helpers/lines-follow-world.js';
import {
  changed,
  entity,
  field,
  ns,
  relation,
} from '../helpers/part-for-record-designs.js';

const LINE = `${SALE}_lines`;
const authored = [
  {
    kind: 'declareStartingValue',
    entity: entity(LINE),
    fieldId: field(`${LINE}_price`),
    from: `priceLists ${relation(`${LINE}_product`)}`,
    quantityField: field(`${LINE}_needed`),
    whose: relation(`${SALE}_customer`),
    day: 'today',
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(LINE),
    value: {
      kind: 'derived',
      fieldId: field(`${LINE}_charge`),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: field(`${LINE}_needed`) },
        right: { kind: 'field', fieldId: field(`${LINE}_price`) },
      },
    },
  },
].reduce(
  changed,
  moving(withFollowing({ billed: true, itemLater: true }), SALE),
);

test(
  'BATCH-279: what a line costs, on another record and with an item chosen later',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'batch-279-line-prices',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          authored,
          'batch-279-line-prices',
          connection,
          pool,
        );
        try {
          const r = w.of(SALE);
          const { move } = moverOf(w, authored, SALE);
          const [seal, gasket] = [await w.item('SEAL'), await w.item('GASKET')];
          /** What all companies share names none. */
          const shared = async (
            type: string,
            values: Record<string, string>,
            links: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const made = await w.world.invoke(`${type}_create`, {
              recordId,
              values: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [
                  field(`${type}_${k}`),
                  v,
                ]),
              ),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  relation(`${type}_${k}`),
                  v,
                ]),
              ),
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return recordId;
          };
          const list = await shared('price_list', {
            code: 'A',
            name: 'Customer A',
            currency: 'CAD',
            priority: '10',
            status: `${ns}option.price_list_status_active`,
          });
          await shared(
            'price_list_assignment',
            { party_id: w.customer },
            { price_list: list },
          );
          const entry = (item: string, price: string) =>
            shared(
              'price_list_entry',
              { item_id: item, minimum_quantity: '1', unit_price: price },
              { price_list: list },
            );
          const sealPrice = await entry(seal, '8.5');
          await entry(gasket, '8');
          const sale = async (name: string) =>
            (await r.start(name, [], w.main, '0')).recordId;
          const add = async (
            record: string,
            values: Record<string, string>,
            item?: string,
          ) =>
            (
              await w.world.create(
                LINE,
                { line_number: '1', description: 'Part', ...values },
                { parent: record, ...(item && { product: item }) },
              )
            ).recordId;
          const costs = async (line: string) => {
            const { values } = await w.world.read(LINE, line);
            return ['price', 'charge'].map((name) => {
              const value = values[field(`${LINE}_${name}`)] as string | null;
              return value == null ? null : Number(value).toFixed(2);
            });
          };

          await t.test(
            'the list says less today: a line that goes to another sale costs what it did, 102.00',
            async () => {
              const [from, to] = [await sale('S-1'), await sale('S-2')];
              const line = await add(from, { needed: '12' }, seal);
              assert.deepEqual(await costs(line), ['8.50', '102.00']);
              const { revision } = await w.world.read(
                'price_list_entry',
                sealPrice,
              );
              const changed = await w.world.invoke('price_list_entry_update', {
                recordId: sealPrice,
                expectedRevision: revision,
                patch: { [field('price_list_entry_unit_price')]: '8' },
              });
              assert.equal(changed.outcome, 'succeeded');
              assert.equal(
                await move(from, { lines: [line], into: to }),
                'Moved: 1 line to S-2.',
              );
              assert.deepEqual(
                await costs(line),
                ['8.50', '102.00'],
                'the move fetched a new price',
              );
              assert.equal(
                await move(to, { lines: [], into: 'back' }),
                'Moved: 1 line to S-1.',
              );
              assert.deepEqual(await costs(line), ['8.50', '102.00']);
              // A new line is asked for today.
              assert.deepEqual(
                await costs(
                  await add(to, { needed: '12', line_number: '2' }, seal),
                ),
                ['8.00', '96.00'],
              );
            },
          );
          await t.test(
            'an item chosen later brings its price; a typed price stays',
            async () => {
              const record = await sale('S-3');
              const words = await add(record, { needed: '4' });
              assert.deepEqual(await costs(words), [null, null]);
              w.succeeded(await r.choose(words, gasket));
              assert.deepEqual(
                await costs(words),
                ['8.00', '32.00'],
                'the chosen item brought no price',
              );
              const typed = await add(record, {
                needed: '4',
                price: '10',
                line_number: '2',
              });
              assert.deepEqual(await costs(typed), ['10.00', '40.00']);
              w.succeeded(await r.choose(typed, gasket));
              assert.deepEqual(
                await costs(typed),
                ['10.00', '40.00'],
                'a typed price was replaced',
              );
              // And another item after that: the untyped one is asked again.
              const other = await w.item('RING');
              await entry(other, '3');
              w.succeeded(await r.choose(words, other));
              assert.deepEqual(await costs(words), ['3.00', '12.00']);
              w.succeeded(await r.choose(typed, other));
              assert.deepEqual(await costs(typed), ['10.00', '40.00']);
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
