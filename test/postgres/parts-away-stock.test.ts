// postgres-suite: postgres-914 (estimate 120 s)
/**
 * PARTS-1, slice 2: the engines that store rows by themselves, with the units away
 * and the filler "EA": a hold, a slip taken from stock, what comes back, the lines
 * of a count, and the slip beside each posting. What they leave empty is filled in,
 * also a box that a company put on these slips itself. A rope that was kept in "kg"
 * before is refused by name at each of them, and nothing is stored: else its 8 kg
 * would lie there as 8 pieces. (To put the units away while it is kept so is refused
 * too, by another slice; here the wall stands alone.) On an order that an owner
 * builds in Customize.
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
import {
  followChange,
  withoutFollowing,
} from '../helpers/lines-follow-designs.js';
import { linesFollowWorld, refusal } from '../helpers/lines-follow-world.js';
import { changed, JOB } from '../helpers/part-for-record-designs.js';
import { goLiveOverOlder } from '../helpers/parts-away-doors-world.js';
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
const LOCATION = {
  [`${NS}field.location_code`]: 'SHED-1',
  [`${NS}field.location_name`]: 'Shed',
};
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
const told = (box: string) =>
  new RegExp(
    `“${box}” belongs to “Units”, which this company does not have\\.`,
    'u',
  );

/** Whole, and then with both parts away. */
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
  return {
    whole,
    away: nextPlatformRelease(
      whole,
      without(design, UNITS, PACKING) as never,
      bindings,
    ),
  };
}

test(
  'an engine fills in what is away, and refuses another unit by name',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'parts-away-stock',
      async ({ connection, pool }) => {
        const { whole, away } = releases();
        const w = await prepareLineStockWorld(connection, pool, 'order-entry', {
          release: whole,
        });
        try {
          const seen = new Set<string>();
          /** The live records of a type since it was asked last. */
          const made = async (
            entity: string,
            columns: Record<string, string>,
          ) => {
            const { rows } = await pool.query<Record<string, string | null>>(
              `SELECT record_id::text AS id${Object.entries(columns)
                .map(
                  ([name, field]) => `, ${w.column(entity, field)} AS ${name}`,
                )
                .join('')} FROM ${w.table(entity)} WHERE archived_at IS NULL`,
            );
            return rows.flatMap(({ id, ...rest }) => {
              if (seen.has(id!)) return [];
              seen.add(id!);
              return [rest];
            });
          };
          const many = async () =>
            Object.fromEntries(
              await Promise.all(
                TYPES.map(async (entity) => [
                  entity,
                  (
                    await pool.query<{ n: number }>(
                      `SELECT count(*)::int AS n FROM ${w.table(entity)}`,
                    )
                  ).rows[0]!.n,
                ]),
              ),
            ) as Record<string, number>;
          /** Refused by name, and not one row is stored. */
          const refused = async (box: string, act: () => Promise<unknown>) => {
            const before = await many();
            const said = await act().then(
              (done) => `not refused: ${JSON.stringify(done)}`,
              (error: Error) => `${error.name}: ${error.message}`,
            );
            assert.match(said, told(box));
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

          const shed = await w.master('location', LOCATION);
          const kit = await w.stockItem('KIT-1', '20');
          await w.stockItem('KIT-2', '5', 'EA', shed);
          const order = await w.order('RO-1', [
            { description: 'Kits', qty: '5', item: kit },
          ]);

          // There: a rope is kept in kg. One slip waits and one was taken.
          const rope = await w.stockItem('ROPE-1', '20', 'kg');
          const ropes = async (name: string, qty: string) => {
            const { recordId } = await w.order(name, [
              { description: 'Rope', qty, item: rope },
            ]);
            return recordId;
          };
          const held = await ropes('RO-2', '2');
          const idle = await ropes('RO-3', '3');
          w.succeeded(await w.take(idle));
          const slip = await ready(idle);
          const gone = await ropes('RO-4', '4');
          w.succeeded(await w.take(gone));
          const taken = await ready(gone);
          w.succeeded(await w.post(await w.review(taken)));
          assert.equal(await w.onHand(rope), 16);
          assert.deepEqual(
            new Set(
              (await made(TRANSACTION_LINE, { unit: UNIT.line })).map(
                ({ unit }) => unit,
              ),
            ).has('kg'),
            true,
          );

          await goLiveOverOlder(pool)(away);
          for (const entity of TYPES) await made(entity, {});

          await t.test('a hold', async () => {
            w.succeeded(await press(order.recordId, 'parts_used'));
            assert.deepEqual(await made(RESERVATION, { unit: UNIT.hold }), [
              { unit: 'EA' },
            ]);
          });

          await t.test(
            'a slip and its lines, and the slip beside the posting',
            async () => {
              w.succeeded(await w.take(order.recordId));
              for (const entity of [SLIP, SLIP_LINES])
                assert.deepEqual(
                  await made(entity, { packed: packed(entity) }),
                  [{ packed: 'Nobody said' }],
                );
              w.succeeded(
                await w.post(await w.review(await ready(order.recordId))),
              );
              assert.equal(await w.onHand(kit), 15);
              assert.deepEqual(
                await made(TRANSACTION_LINE, { unit: UNIT.line }),
                [{ unit: 'EA' }],
              );
            },
          );

          const used = (await w.slips(order.recordId))[0]!.id;
          await t.test('a return and its lines', async () => {
            w.succeeded(await putBack(used, '2'));
            assert.deepEqual(await made(RETURN, { packed: packed(RETURN) }), [
              { packed: 'Nobody said' },
            ]);
            assert.deepEqual(
              await made(RETURN_LINES, {
                packed: packed(RETURN_LINES),
                unit: UNIT.back,
              }),
              [{ packed: 'Nobody said', unit: 'EA' }],
            );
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
            w.succeeded(await count(shed));
            assert.deepEqual(await made(COUNT_LINE, { unit: UNIT.count }), [
              { unit: 'EA' },
            ]);
          });

          await t.test(
            '“kg”: no hold, and the order stays where it was',
            async () => {
              await refused('Base unit', () => press(held, 'parts_used'));
              const state = await w.world.read('custom_repair_order', held);
              assert.match(JSON.stringify(state), /repair_order_open/u);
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
                w.post(await w.review(slip)),
              );
              assert.equal(await w.onHand(rope), before);
            },
          );
          await t.test('“kg”: no return', async () => {
            await refused('Unit', () => putBack(taken, '1'));
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'a hold keeps its quantity and release reason when their part is away',
  { timeout: 600_000 },
  async () => {
    const design = changed(
      withoutFollowing(),
      followChange(JOB, { held: true, putBack: false, help: false }),
    );
    const away = without(
      design,
      kitePart('Bundles', {
        boxes: () => [
          { fieldId: `${NS}field.reservation_quantity`, fill: fixed('8') },
          { fieldId: `${NS}field.reservation_reason` },
        ],
      }),
    );
    await withEphemeralPostgres(
      'parts-away-hold',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          away,
          'parts-away-hold',
          connection,
          pool,
        );
        try {
          const job = w.of(JOB);
          const item = await w.item('BUNDLE');
          await w.shelve(item, '10');
          const order = await job.open('Hose', [[item, '8']]);
          const line = order.lines[0]!;
          const unchanged = async () => {
            assert.equal(await job.needs(line), 8);
            assert.equal(await w.heldFor(line), 8);
            assert.deepEqual(await w.shelf(item), {
              here: 10,
              held: 8,
              free: 2,
            });
          };
          await unchanged();
          assert.match(
            await refusal(job.need(line, '3')),
            /“Quantity” belongs to “Bundles”/u,
            'an edit lowered the hidden quantity of a hold',
          );
          await unchanged();
          assert.match(
            await refusal(job.remove(line)),
            /“Release reason” belongs to “Bundles”/u,
            'a release changed the hidden reason of a hold',
          );
          await unchanged();
          // An edit which changes no hold is still possible.
          w.succeeded(await job.save(line, { description: 'Long hose' }));
          await unchanged();
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'a hold cannot enter an absent state when its order line goes',
  { timeout: 600_000 },
  async () => {
    const design = changed(
      withoutFollowing(),
      followChange(JOB, { held: true, putBack: false, help: false }),
    );
    const away = without(
      design,
      kitePart('Releases', {
        choices: () => [
          {
            fieldId: `${NS}field.reservation_state`,
            optionId: `${NS}option.reservation_state_released`,
          },
        ],
      }),
    );
    await withEphemeralPostgres(
      'parts-away-release',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          away,
          'parts-away-release',
          connection,
          pool,
        );
        try {
          const job = w.of(JOB);
          const item = await w.item('RELEASE');
          await w.shelve(item, '10');
          const order = await job.open('Hose', [[item, '8']]);
          const line = order.lines[0]!;
          assert.equal(await w.heldFor(line), 8);
          assert.match(
            await refusal(job.remove(line)),
            /“released” belongs to “Releases”/u,
            'a hold entered an absent state',
          );
          assert.equal(await job.needs(line), 8);
          assert.equal(await w.heldFor(line), 8);
          assert.deepEqual(await w.shelf(item), { here: 10, held: 8, free: 2 });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
