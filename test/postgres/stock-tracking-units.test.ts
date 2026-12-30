// postgres-suite: postgres-322 (estimate 353 s)
/**
 * LOT-SERIAL-2: a booked record leaves and comes back under its own number,
 * and part of an owner-built slip comes back under the number it left with.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  draftBookedRecord,
  draftStockedBooking,
} from '../../packages/customization/src/index.js';
import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { salesOrder } from '../agent/arrange.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import {
  comesIn,
  itemsOf,
  ledger,
  refused,
} from '../helpers/tracked-documents.js';

test(
  'LOT-SERIAL-2 units: a booked unit moves under its own number',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'stock-tracking-units',
      async ({ connection, pool }) => {
        const booking = draftStockedBooking(firstPartyAuthored, 'Visit', {
          record: 'Tool',
          itemLink: 'Stock item',
          homeLink: 'Kept at',
          outLink: 'Out at',
          // UNIT-EXCHANGE-1: see the exchange below.
          exchange: true,
        });
        assert.ok(booking);
        // BATCH-258: the same stock, drawn by "New record with a booked period".
        const hires = draftBookedRecord(firstPartyAuthored, {
          label: 'Hire',
          customer: { target: `${NS}entity.party`, label: 'Customer' },
          booked: { newLabel: 'Lift' },
          stock: {
            itemLink: 'Stock item',
            homeLink: 'Kept at',
            outLink: 'Out at',
          },
        });
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'stock-tracking-units',
          { before: [booking, hires], lineStock: false },
        );
        try {
          const scope = {
            tenantId: w.app.runtime.identity.tenantId,
            environmentId: w.app.runtime.identity.environmentId,
          };
          await switchStockTracking(
            pool,
            scope,
            await seatStaffAccount(pool, scope, 'staff-owner'),
            COMPANY,
          );
          const drill = await itemsOf(w)('unit', 'DRILL');
          await comesIn(w.world, drill, w.van, [
            ['D-1', '1'],
            ['D-2', '1'],
            ['D-3', '1'],
          ]);
          const held = (id: string) => ledger(pool, id, w.van);
          await t.test(
            'LOT-SERIAL-2 units booking: the unit leaves and returns under its own number',
            async () => {
              const tool = async (name: string, type = 'tool') => {
                const recordId = randomUUID();
                w.succeeded(
                  await w.world.invoke(`custom_${type}_create`, {
                    recordId,
                    legalEntityId: COMPANY,
                    values: { [`${NS}field.custom_${type}_name`]: name },
                    relations: {
                      [`${NS}relation.custom_${type}_stock_item`]: drill,
                      [`${NS}relation.custom_${type}_kept_at`]: w.van,
                      [`${NS}relation.custom_${type}_out_at`]: out,
                    },
                  }),
                );
                return recordId;
              };
              const place = (await w.world.read('location', w.van)).values;
              const out = randomUUID();
              w.succeeded(
                await w.world.invoke('location_create', {
                  recordId: out,
                  values: {
                    ...(Object.fromEntries(
                      Object.entries(place).filter(([, v]) => v !== null),
                    ) as Record<string, ImmutableJsonValue>),
                    [`${NS}field.location_code`]: 'OUT-1',
                    [`${NS}field.location_name`]: 'Out',
                  },
                  relations: {},
                }),
              );
              const wall = (hours: number) =>
                new Intl.DateTimeFormat('sv-SE', {
                  timeZone: 'America/Edmonton',
                  dateStyle: 'short',
                  timeStyle: 'short',
                })
                  .format(new Date(Date.now() + hours * 3_600_000))
                  .replace(' ', 'T');
              const book = async (unit: string, hiredBy?: string) => {
                const [host, role] = hiredBy
                  ? ['custom_hire', 'lift']
                  : ['custom_visit', 'tool'];
                const field = (name: string) => `${NS}field.${host}_${name}`;
                const at = (hours: number) => ({
                  schemaVersion: DATE_TIME_VALUE_VERSION,
                  civil: wall(hours),
                });
                const visit = randomUUID();
                w.succeeded(
                  await w.world.invoke(`${host}_create`, {
                    recordId: visit,
                    legalEntityId: COMPANY,
                    values: {
                      [field('name')]: 'Visit',
                      ...(hiredBy && {
                        [field('currency')]: 'CAD',
                        [field('starts_at')]: at(0),
                        [field('ends_at')]: at(5),
                      }),
                    },
                    relations: hiredBy
                      ? { [`${NS}relation.${host}_customer`]: hiredBy }
                      : {},
                  } as Record<string, ImmutableJsonValue>),
                );
                const press = async (
                  verb: 'hold' | 'confirm' | 'start' | 'return' | 'exchange',
                  args: Record<string, ImmutableJsonValue>,
                ) => {
                  const stock =
                    verb === 'start' || verb === 'return' || verb === 'exchange'
                      ? await w.app.runtime.entry.run(MANAGER, (view) =>
                          w.app.runtime.operationGateway.previewUnitStock(
                            view,
                            `${NS}operation.${host}_${role}_${verb}`,
                            visit,
                            String(args.bookingId),
                            COMPANY,
                            args.replacementResourceId as string | undefined,
                          ),
                        )
                      : null;
                  return (
                    await w.world.invoke(`${host}_${role}_${verb}`, {
                      recordId: visit,
                      expectedRevision: (await w.world.read(host!, visit))
                        .revision,
                      arguments: { ...args, ...stock?.arguments },
                    } as Record<string, ImmutableJsonValue>)
                  ).capabilityResult as unknown as {
                    bookingId: string;
                    revision: number;
                  };
                };
                const hold = await press('hold', {
                  resourceId: unit,
                  quantity: '1',
                  interval: {
                    kind: 'now',
                    end: wall(5),
                  },
                });
                const { bookingId } = hold;
                const confirmed = await press('confirm', {
                  bookingId,
                  bookingRevision: hold.revision,
                });
                return {
                  start: () =>
                    press('start', {
                      bookingId,
                      bookingRevision: confirmed.revision,
                      reason: null,
                    }),
                  exchange: (bookingRevision: number, other: string) =>
                    press('exchange', {
                      bookingId,
                      bookingRevision,
                      replacementResourceId: other,
                      reason: null,
                    }),
                  back: (bookingRevision: number) =>
                    press('return', {
                      bookingId,
                      bookingRevision,
                      reason: null,
                    }),
                };
              };
              const two = await tool('d-2');
              const visit = await book(two);
              const gone = await visit.start();
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2@out': '1',
                'D-3': '1',
              });
              await visit.back(gone.revision);
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2': '1',
                'D-3': '1',
              });
              // Renamed while it is out: it comes back as what left.
              const renamed = await tool('d-3');
              // UNIT-EXCHANGE-1: each of the two moves under its own number.
              const changed = await book(two);
              const taken = await changed.start();
              const { revision: now } = await changed.exchange(
                taken.revision,
                renamed,
              );
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2': '1',
                'D-3@out': '1',
              });
              await changed.back(now);
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2': '1',
                'D-3': '1',
              });
              const trip = await book(renamed);
              const away = await trip.start();
              const { revision } = await w.world.read('custom_tool', renamed);
              w.succeeded(
                await w.world.invoke('custom_tool_update', {
                  recordId: renamed,
                  expectedRevision: revision,
                  patch: { [`${NS}field.custom_tool_name`]: 'D-1' },
                } as Record<string, ImmutableJsonValue>),
              );
              await trip.back(away.revision);
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2': '1',
                'D-3': '1',
              });
              // Its number is not one of this item's: nothing leaves.
              const stranger = await book(await tool('D-77'));
              assert.match(
                await refused(stranger.start()),
                /INVENTORY_STOCK_NEGATIVE/u,
              );
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2': '1',
                'D-3': '1',
              });
              // BATCH-257: one order holds D-1 and another D-2. D-2's Hand
              // over names the order that holds D-2, not every order that
              // holds one of these drills.
              const customer = randomUUID();
              w.succeeded(
                await w.world.invoke('party_create', {
                  recordId: customer,
                  values: {
                    [`${NS}field.party_name`]: 'Harbour',
                    [`${NS}field.party_number`]: 'C-1',
                  },
                  relations: {},
                } as Record<string, ImmutableJsonValue>),
              );
              w.succeeded(
                await w.world.invoke('party_role_create', {
                  recordId: randomUUID(),
                  values: {
                    [`${NS}field.party_role_kind`]: `${NS}option.customer`,
                    [`${NS}field.party_role_status`]: `${NS}option.active`,
                  },
                  relations: { [`${NS}relation.party_role_party`]: customer },
                } as Record<string, ImmutableJsonValue>),
              );
              const reserve = async (number: string) => {
                const sale = await salesOrder(w.world as never, customer, [
                  { item: drill, quantity: '1', price: '25.00' },
                ]);
                const { recordId } = await w.world.create(
                  'reservation',
                  {
                    item_id: drill,
                    location_id: w.van,
                    number: `RSV-${number}`,
                    quantity: '1',
                    reason: 'Arranged',
                    state: `${NS}option.reservation_state_draft`,
                    tracking_number: number,
                    unit_id: 'EA',
                  },
                  { order_line: sale.lines[0]! },
                );
                const press = async (verb: string) =>
                  w.succeeded(
                    await w.world.invoke(`reservation_${verb}`, {
                      recordId,
                      expectedRevision: (
                        await w.world.read('reservation', recordId)
                      ).revision,
                    }),
                  );
                await press('reserve');
                return { order: sale.number, letGo: () => press('release') };
              };
              const [first, second] = [
                await reserve('D-1'),
                await reserve('D-2'),
              ];
              const wanted = await book(await tool('ｄ-2'));
              const said = await refused(wanted.start());
              assert.match(said, /^INVENTORY_UNIT_RESERVED/u);
              assert.ok(
                said.includes(
                  `its stock there is reserved for sales order ${second.order}. Nothing was moved.`,
                ),
                'Hand over names an order that reserved another number: ' +
                  said,
              );
              assert.ok(!said.includes(first.order));
              await second.letGo();
              await wanted.start();
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2@out': '1',
                'D-3': '1',
              });
              // BATCH-258 (BOOKED-STAGES-1): the other form draws the unit's
              // Name as its number too; a Name that is no number moves nothing.
              const hired = await book(await tool('D-3', 'lift'), customer);
              const gone3 = await hired.start();
              const during = await held(drill);
              assert.equal(during['D-3@out'], '1', JSON.stringify(during));
              await hired.back(gone3.revision);
              assert.equal((await held(drill))['D-3'], '1');
              const unnamed = await book(
                await tool('Blue lift', 'lift'),
                customer,
              );
              assert.match(
                await refused(unnamed.start()),
                /INVENTORY_STOCK_NEGATIVE/u,
              );
              assert.equal((await held(drill))['D-3'], '1');
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'LOT-SERIAL-2 units part: part of a slip comes back under the number of the line it names',
  { timeout: 600_000 },
  async () =>
    withStockDocuments('partNumbered', async (w) => {
      const scope = { tenantId: w.scope.t, environmentId: w.scope.e };
      await switchStockTracking(
        w.pool,
        scope,
        await seatStaffAccount(w.pool, scope, 'staff-owner'),
        COMPANY,
      );
      const seeded = (await w.world.read('item', w.item)).values;
      const paint = randomUUID();
      const created = await w.world.invoke('item_create', {
        recordId: paint,
        values: {
          ...(Object.fromEntries(
            Object.entries(seeded).filter(
              ([key, value]) =>
                value !== null && !key.startsWith(`${NS}derived_`),
            ),
          ) as Record<string, ImmutableJsonValue>),
          [w.field('item_sku')]: 'PAINT-P',
          [w.field('item_tracking')]: `${NS}option.item_tracking_batch`,
        },
        relations: {},
      });
      assert.equal(created.outcome, 'succeeded');
      await comesIn(w.world, paint, w.location, [
        ['P-1', '10'],
        ['P-2', '10'],
      ]);
      const slip = await w.draft(
        '7',
        { quantity: '4', cost: w.cost },
        false,
        paint,
        w.cost,
        ['P-1', 'P-2'],
      );
      assert.equal(
        (await w.post(await w.review(slip.id))).outcome,
        'succeeded',
      );
      const held = () => ledger(w.pool, paint, w.location);
      assert.deepEqual(await held(), { 'P-1': '3', 'P-2': '6' });
      const returnOp: string = w.f.fullReturn!.operation.operationId;
      const back = await w.createReturn(slip.id, new Date().toISOString(), [
        { line: slip.rows[1]!.id, quantity: '3' },
      ]);
      const review = await w.review(back, returnOp);
      assert.deepEqual(
        review.review.rows.map((r) => r.includes('P-2')),
        [true],
      );
      assert.equal(
        (await w.post(review, randomUUID(), review.grant, returnOp)).outcome,
        'succeeded',
      );
      assert.deepEqual(await held(), { 'P-1': '3', 'P-2': '9' });
    }),
);
