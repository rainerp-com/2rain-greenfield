// postgres-suite: postgres-654 (estimate 120 s)
/**
 * PARTS-1, slice 2: the engines that store rows by themselves, with the units away
 * and the filler "EA": a hold, a slip taken from stock, what comes back, the lines
 * of a count, and the slip beside each posting. What they leave empty is filled in,
 * also a box that a company put on these slips itself. An item that still says "kg"
 * is refused by name at each of them, and nothing is stored: else its 8 kg would
 * lie there as 8 pieces. On an order that an owner builds in Customize.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { baseAuthored } from '../helpers/change-history-fixture.js';
import {
  applyChain,
  ent,
  fld,
  hostChange,
  lineStockMember,
  op,
} from '../helpers/line-stock-fixture.js';
import {
  NS,
  prepareLineStockWorld,
  SLIP,
  SLIP_LINES,
} from '../helpers/line-stock-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { goLiveOn } from '../helpers/parts-away-doors-world.js';
import { fixed, kitePart, without } from '../helpers/parts-away-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const RETURN = ent('repair_order_lines_stock_return');
const RETURN_LINES = ent('repair_order_lines_stock_return_lines');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const PUT_IN = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;
const RESERVATION = `${NS}entity.reservation`;
const TRANSACTION = `${NS}entity.inventory_transaction`;
const TRANSACTION_LINE = `${NS}entity.inventory_transaction_line`;
const COUNT_LINE = `${NS}entity.stock_count_line`;
const TYPES = [
  RESERVATION,
  SLIP,
  SLIP_LINES,
  RETURN,
  RETURN_LINES,
  TRANSACTION,
  TRANSACTION_LINE,
  COUNT_LINE,
];
const move = (name: string) => op(`repair_order_action_${name}`);
/** The boxes that hold a unit, by what the engines read and write. */
const UNIT = {
  item: `${NS}field.item_base_unit`,
  line: `${NS}field.inventory_transaction_line_unit_id`,
  count: `${NS}field.stock_count_line_unit_id`,
  hold: `${NS}field.reservation_unit_id`,
  back: fld('repair_order_lines_stock_return_lines_unit'),
} as const;
const UNITS = kitePart('Units', {
  boxes: () =>
    Object.values(UNIT).map((fieldId) => ({ fieldId, fill: fixed('EA') })),
});
/** A box that the company itself put on the slips and returns. */
const packed = (entity: string) =>
  `${entity.replace(':entity.', ':field.')}_packed_by`;
const PACKING = kitePart('Packing', {
  boxes: () =>
    [SLIP, SLIP_LINES, RETURN, RETURN_LINES].map((entity) => ({
      fieldId: packed(entity),
      fill: fixed('Nobody said'),
    })),
});
const told = (name: string) =>
  `ModuleRuntimeInterpreterError: “${name}” belongs to “Units”, which this company does not have.`;

function releases() {
  const made = applyChain([
    hostChange(),
    lineStockMember(
      { noun: 'parts' },
      {
        partReturns: true,
        hold: {
          on: [move('parts_used')],
          releaseOn: [move('cancel'), move('invoice'), move('reopen')],
        },
      },
    ),
    ...[SLIP, SLIP_LINES, RETURN, RETURN_LINES].map((entity) => ({
      kind: 'addField',
      entity,
      field: { label: 'Packed by', type: 'text' },
    })),
  ]);
  assert.ok(made.status === 'applied', JSON.stringify(made));
  const design = { ...made.authored, package: baseAuthored().package };
  const bindings = customPermissionBindings(design);
  const whole = rentalApplication(design as never, bindings);
  const away = nextPlatformRelease(
    whole,
    without(design, UNITS, PACKING),
    bindings,
  );
  return { whole, away };
}

test(
  'an engine fills in what is away, and refuses another unit by name',
  { timeout: 600_000 },
  async (t) => {
    const { whole, away } = releases();
    await withEphemeralPostgres(
      'parts-away-stock',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'parts-away-stock',
          { release: whole },
        );
        try {
          const all = async <T extends object>(
            entity: string,
            columns: Record<string, string>,
          ) =>
            (
              await pool.query<T>(
                `SELECT ${Object.entries(columns)
                  .map(
                    ([name, field]) => `${w.column(entity, field)} AS ${name}`,
                  )
                  .join(
                    ', ',
                  )} FROM ${w.table(entity)} WHERE archived_at IS NULL`,
              )
            ).rows;
          const many = async () =>
            Object.fromEntries(
              await Promise.all(
                TYPES.map(async (entity) => [
                  entity,
                  (
                    await pool.query<{ n: number }>(
                      `SELECT count(*)::int AS n FROM ${w.table(entity)} WHERE archived_at IS NULL`,
                    )
                  ).rows[0]!.n,
                ]),
              ),
            ) as Record<string, number>;
          /** Refused by name, and not one row is stored. */
          const refused = async (name: string, act: () => Promise<unknown>) => {
            const before = await many();
            const said = await act().then(
              (done) => `not refused: ${JSON.stringify(done)}`,
              (error: Error) => `${error.name}: ${error.message}`,
            );
            assert.equal(said, told(name));
            assert.deepEqual(await many(), before);
          };
          const press = async (recordId: string, name: string) => {
            const order = await w.world.read('custom_repair_order', recordId);
            return w.world.invoke(`custom_repair_order_action_${name}`, {
              recordId,
              expectedRevision: order.revision,
            });
          };
          const ready = async (recordId: string) =>
            (await w.slips(recordId)).find((one) =>
              one.state.endsWith('_ready'),
            )!.id;
          const putBack = async (slipId: string, quantity: string) => {
            const { rows } = await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${w.table(SLIP_LINES)}
                WHERE ${w.relation(`${NS}relation.custom_repair_order_lines_stock_slip_lines_parent`)} = $1`,
              [slipId],
            );
            return w.world.invoke(PUT_BACK, {
              recordId: slipId,
              quantities: rows.map(({ id }) => ({ lineId: id, quantity })),
              sendAgain: true,
            } as never);
          };

          // A rope that is kept in kg, from when the units were there: one order has
          // a slip that waits, another has taken some already. (Putting the units
          // away is refused then, which is slice 3; the engines refuse it too.)
          const rope = await w.stockItem('ROPE-1', '20', 'kg');
          const ropeOrder = (name: string) =>
            w.order(name, [{ description: 'Rope', qty: '2', item: rope }]);
          const [idle, had, held] = [
            await ropeOrder('RO-2'),
            await ropeOrder('RO-4'),
            await ropeOrder('RO-3'),
          ];
          for (const one of [idle, had])
            w.succeeded(await w.take(one.recordId));
          const waits = await ready(idle.recordId);
          const went = await ready(had.recordId);
          w.succeeded(await w.post(await w.review(went)));

          await goLiveOn(pool, 'parts-away-stock')(away);
          const kit = await w.stockItem('KIT-1', '20');
          const order = await w.order('RO-1', [
            { description: 'Kits', qty: '5', item: kit },
          ]);
          const packers = async (entity: string) =>
            (
              await all<{ packed: string | null }>(entity, {
                packed: packed(entity),
              })
            ).flatMap((one) => one.packed ?? []);

          await t.test('a hold', async () => {
            w.succeeded(await press(order.recordId, 'parts_used'));
            assert.deepEqual(await all(RESERVATION, { unit: UNIT.hold }), [
              { unit: 'EA' },
            ]);
          });

          await t.test(
            'a slip and its lines, and the slip beside the posting',
            async () => {
              const before = (await many())[TRANSACTION_LINE]!;
              w.succeeded(await w.take(order.recordId));
              // The slips of before have nothing in that box, this one has.
              for (const entity of [SLIP, SLIP_LINES])
                assert.deepEqual(await packers(entity), ['Nobody said']);
              w.succeeded(
                await w.post(await w.review(await ready(order.recordId))),
              );
              assert.equal(await w.onHand(kit), 15);
              const lines = await all<{ unit: string }>(TRANSACTION_LINE, {
                unit: UNIT.line,
              });
              assert.equal(lines.length, before + 1);
              // What the rope came and went by, before; all the others are in EA.
              assert.equal(lines.filter(({ unit }) => unit === 'kg').length, 2);
              assert.equal(
                lines.filter(({ unit }) => unit === 'EA').length,
                lines.length - 2,
              );
            },
          );

          await t.test('a return and its lines', async () => {
            const taken = (await w.slips(order.recordId))[0]!.id;
            w.succeeded(await putBack(taken, '2'));
            for (const entity of [RETURN, RETURN_LINES])
              assert.deepEqual(await packers(entity), ['Nobody said']);
            assert.deepEqual(await all(RETURN_LINES, { unit: UNIT.back }), [
              { unit: 'EA' },
            ]);
            const { rows } = await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${w.table(RETURN)} WHERE archived_at IS NULL`,
            );
            w.succeeded(
              await w.post(await w.review(rows[0]!.id, PUT_IN), PUT_IN),
            );
            assert.equal(await w.onHand(kit), 17);
          });

          const count = async (place: string) => {
            const recordId = randomUUID();
            const { revision } = await w.world.create(
              'stock_count',
              {
                kind: `${NS}option.stock_count_kind_initial`,
                state: `${NS}option.stock_count_state_draft`,
                location_id: place,
                counted_at: new Date().toISOString(),
              } as never,
              {},
              recordId,
            );
            return w.world.invoke('stock_count_start', {
              recordId,
              expectedRevision: revision,
            });
          };
          await t.test('the lines of a count', async () => {
            const annex = randomUUID();
            w.succeeded(
              await w.world.invoke('location_create', {
                recordId: annex,
                values: {
                  [`${NS}field.location_code`]: 'ANNEX',
                  [`${NS}field.location_name`]: 'Annex',
                  [`${NS}field.location_type`]: `${NS}option.warehouse`,
                },
                relations: {},
              }),
            );
            const at = new Date().toISOString();
            const moved = randomUUID();
            await w.world.create(
              'inventory_transaction',
              {
                actor_id: 'fixture',
                effective_at: at,
                recorded_at: at,
                reason_code: 'SETUP',
                reason_narrative: 'Kits in the annex',
                source_id: moved,
                source_type: 'inventoryTransaction',
                state: `${NS}option.inventory_transaction_state_draft`,
                type: `${NS}option.inventory_transaction_type_adjustment`,
              },
              {},
              moved,
            );
            // Nobody says a unit.
            await w.world.create(
              'inventory_transaction_line',
              {
                item_id: kit,
                to_location_id: annex,
                line_number: '1',
                quantity: '4',
              },
              { transaction: moved },
            );
            w.succeeded(
              await w.world.invoke('inventory_transaction_post', {
                recordId: moved,
                expectedRevision: 1,
              }),
            );
            w.succeeded(await count(annex));
            assert.deepEqual(await all(COUNT_LINE, { unit: UNIT.count }), [
              { unit: 'EA' },
            ]);
          });

          await t.test(
            '“kg”: no hold, and the order stays where it was',
            async () => {
              await refused('Base unit', () =>
                press(held.recordId, 'parts_used'),
              );
              assert.match(
                JSON.stringify(
                  await w.world.read('custom_repair_order', held.recordId),
                ),
                /repair_order_open/u,
              );
            },
          );
          await t.test('“kg”: no count', () =>
            refused('Unit id', () => count(w.van)),
          );
          await t.test(
            '“kg”: no slip beside a posting, and no goods move',
            async () => {
              const before = await w.onHand(rope);
              await refused('Unit id', async () =>
                w.post(await w.review(waits)),
              );
              assert.equal(await w.onHand(rope), before);
            },
          );
          await t.test('“kg”: no return', () =>
            refused('Unit', () => putBack(went, '1')),
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
