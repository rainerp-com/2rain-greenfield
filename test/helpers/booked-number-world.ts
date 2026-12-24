import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import {
  applyCustomizationPatches,
  customizationTargets,
  draftResourceEligibility,
  draftStockedBooking,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { SHIP_TO } from '../agent/arrange.js';
import { firstPartyAuthored } from './customization-fixture.js';
import { MANAGER, NS, prepareLineStockWorld } from './line-stock-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { ledger } from './tracked-documents.js';
import { trackedStockWorld } from './tracked-stock-world.js';

type Values = Record<string, ImmutableJsonValue>;
/** Wall time in the company's calendar, `hours` from now, as a person types it. */
export const wallTime = (hours: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(Date.now() + hours * 3_600_000))
    .replace(' ', 'T');

/** "Which work may use it": a Tool suits the Visit that has its name. Advice
 * only, so any Visit may still book any Tool. */
function toolSuitsVisit(booking: CustomizationPatch): CustomizationPatch {
  const booked = applyCustomizationPatches(firstPartyAuthored, [booking]);
  assert.equal(booked.status, 'applied');
  const offers = customizationTargets(booked.authored as never).bookingRules!;
  return draftResourceEligibility(offers, {
    kind: 'declareResourceEligibility',
    eligibility: {
      action: 'declare',
      holdOperationId: `${NS}operation.custom_visit_tool_hold`,
      condition: {
        source: 'candidate',
        required: false,
        fieldId: `${NS}field.custom_tool_name`,
        workFields: [`${NS}field.custom_visit_name`],
      },
    },
  });
}

/**
 * BOOKED-NUMBER-1: one company that follows lots and serials, whose Visits book
 * Tools that are also stock, whose repair orders take stock on their lines, and
 * whose own purchase and sales pages are pressed over HTTP.
 */
export async function withBookedNumbers(
  slug: string,
  work: (w: Awaited<ReturnType<typeof bookedNumberWorld>>) => Promise<void>,
  {
    rule = false,
    member,
  }: {
    readonly rule?: boolean;
    /** COUNT-BOOKS-1: more keys on the parts a repair order takes. */
    readonly member?: Record<string, unknown>;
  } = {},
) {
  await withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const booking = draftStockedBooking(firstPartyAuthored, 'Visit', {
        record: 'Tool',
        itemLink: 'Stock item',
        homeLink: 'Kept at',
        outLink: 'Out at',
        exchange: true,
      });
      assert.ok(booking);
      const line = await prepareLineStockWorld(connection, pool, slug, {
        before: rule ? [booking, toolSuitsVisit(booking)] : [booking],
        ...(member && { member }),
      });
      try {
        await work(await bookedNumberWorld(line, pool));
      } finally {
        await line.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function bookedNumberWorld(
  line: Awaited<ReturnType<typeof prepareLineStockWorld>>,
  pool: Pool,
) {
  const { world, succeeded } = line;
  const place = (await world.read('location', line.van)).values;
  const location = async (code: string) => {
    const recordId = randomUUID();
    succeeded(
      await world.invoke('location_create', {
        recordId,
        values: {
          ...(Object.fromEntries(
            Object.entries(place).filter(([, value]) => value !== null),
          ) as Values),
          [`${NS}field.location_code`]: code,
          [`${NS}field.location_name`]: code,
        },
        relations: {},
      }),
    );
    return recordId;
  };
  const [yard, out] = [await location('YARD'), await location('OUT')];
  const party = randomUUID();
  succeeded(
    await world.invoke('party_create', {
      recordId: party,
      values: {
        [`${NS}field.party_name`]: 'Harbour',
        [`${NS}field.party_number`]: 'C-1',
      },
      relations: {},
    }),
  );
  for (const role of ['customer', 'supplier'])
    succeeded(
      await world.invoke('party_role_create', {
        recordId: randomUUID(),
        values: {
          [`${NS}field.party_role_kind`]: `${NS}option.${role}`,
          [`${NS}field.party_role_status`]: `${NS}option.active`,
        },
        relations: { [`${NS}relation.party_role_party`]: party },
      }),
    );

  /** The same doors `trackedStockWorld` presses in the order entry company. */
  const pages = await trackedStockWorld({
    app: line.app,
    pool,
    scope: COMPANY,
    location: yard,
    customer: party,
    invoke: (
      local: string,
      input: Values,
      idempotencyKey: string = randomUUID(),
      actor: 'buyer' | 'manager' = 'manager',
    ) => world.invoke(local, input, { idempotencyKey, actor }),
    create: async (
      local: string,
      values: Values,
      relations: Record<string, string> = {},
      scoped = true,
      recordId: string = randomUUID(),
    ) =>
      scoped
        ? world.create(local, values, relations, recordId)
        : succeeded(
            await world.invoke(`${local}_create`, {
              recordId,
              values: Object.fromEntries(
                Object.entries(values).map(([name, value]) => [
                  `${NS}field.${local}_${name}`,
                  value,
                ]),
              ),
              relations: {},
            }),
          ),
  } as never);

  const tool = async (name: string, item: string, at: string = yard) => {
    const recordId = randomUUID();
    succeeded(
      await world.invoke('custom_tool_create', {
        recordId,
        legalEntityId: COMPANY,
        values: { [`${NS}field.custom_tool_name`]: name },
        relations: {
          [`${NS}relation.custom_tool_stock_item`]: item,
          [`${NS}relation.custom_tool_kept_at`]: at,
          [`${NS}relation.custom_tool_out_at`]: out,
        },
      }),
    );
    return recordId;
  };
  const rename = async (unit: string, name: string) =>
    succeeded(
      await world.invoke('custom_tool_update', {
        recordId: unit,
        expectedRevision: (await world.read('custom_tool', unit)).revision,
        patch: { [`${NS}field.custom_tool_name`]: name },
      }),
    );

  /** A Visit called `name` whose booking of `unit` is confirmed. */
  const book = async (
    unit: string,
    name = 'Visit',
    interval: Values = { kind: 'now', end: wallTime(5) },
    confirm = true,
  ) => {
    const visit = randomUUID();
    succeeded(
      await world.invoke('custom_visit_create', {
        recordId: visit,
        legalEntityId: COMPANY,
        values: { [`${NS}field.custom_visit_name`]: name },
        relations: {},
      }),
    );
    let revision = 0;
    let bookingId = '';
    const press = async (verb: string, args: Values) => {
      const booked = bookingId
        ? { bookingId, bookingRevision: revision, ...args }
        : args;
      const stock = ['start', 'return', 'exchange'].includes(verb)
        ? await line.app.runtime.entry.run(MANAGER, (view) =>
            line.app.runtime.operationGateway.previewUnitStock(
              view,
              `${NS}operation.custom_visit_tool_${verb}`,
              visit,
              bookingId,
              COMPANY,
              args.replacementResourceId as string | undefined,
            ),
          )
        : null;
      const done = (
        await world.invoke(`custom_visit_tool_${verb}`, {
          recordId: visit,
          expectedRevision: (await world.read('custom_visit', visit)).revision,
          arguments: { ...booked, ...stock?.arguments },
        } as Values)
      ).capabilityResult as unknown as { bookingId: string; revision: number };
      ({ bookingId, revision } = done);
    };
    await press('hold', { resourceId: unit, quantity: '1', interval });
    if (confirm) await press('confirm', {});
    return {
      visit,
      handOver: () => press('start', { reason: null }),
      giveBack: () => press('return', { reason: null }),
      /** UNIT-EXCHANGE-1: another unit for the one that is out. */
      exchange: (other: string) =>
        press('exchange', { replacementResourceId: other, reason: null }),
      cancel: () => press('cancel', { reason: 'released' }),
      move: (days: Values) => press('change_interval', { interval: days }),
    };
  };

  /** One stock document of the supplied adjustment or transfer, one line. */
  const move = async (
    kind: 'adjustment' | 'transfer',
    item: string,
    number: string | null,
    quantity: string,
    from: string | null,
    to: string | null,
  ) => {
    const recordId = randomUUID();
    const at = new Date().toISOString();
    await world.create(
      'inventory_transaction',
      {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'MOVE',
        reason_narrative: 'Moved',
        source_id: recordId,
        source_type: 'inventoryTransaction',
        state: `${NS}option.inventory_transaction_state_draft`,
        type: `${NS}option.inventory_transaction_type_${kind}`,
      },
      {},
      recordId,
    );
    await world.create(
      'inventory_transaction_line',
      {
        item_id: item,
        ...(from && { from_location_id: from }),
        ...(to && { to_location_id: to }),
        line_number: '1',
        quantity,
        unit_id: 'EA',
        ...(number !== null && { tracking_number: number }),
      },
      { transaction: recordId },
    );
    return () =>
      world.invoke('inventory_transaction_post', {
        recordId,
        expectedRevision: 1,
      });
  };

  /** One adjustment that takes one of each number from the yard. */
  const slip = async (item: string, numbers: readonly string[]) => {
    const recordId = randomUUID();
    const at = new Date().toISOString();
    await world.create(
      'inventory_transaction',
      {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'MOVE',
        reason_narrative: 'Moved',
        source_id: recordId,
        source_type: 'inventoryTransaction',
        state: `${NS}option.inventory_transaction_state_draft`,
        type: `${NS}option.inventory_transaction_type_adjustment`,
      },
      {},
      recordId,
    );
    for (const [index, number] of numbers.entries())
      await world.create(
        'inventory_transaction_line',
        {
          item_id: item,
          from_location_id: yard,
          line_number: String(index + 1),
          quantity: '-1',
          unit_id: 'EA',
          tracking_number: number,
        },
        { transaction: recordId },
      );
    return () =>
      world.invoke('inventory_transaction_post', {
        recordId,
        expectedRevision: 1,
      });
  };

  /** An order line's hold, made and reserved. */
  const reserve = async (
    item: string,
    number: string,
    quantity = '1',
    at: string = yard,
  ) => {
    const sale = await pages.sell([[item, quantity]]);
    const { recordId } = await world.create(
      'reservation',
      {
        item_id: item,
        location_id: at,
        number: `RSV-${randomUUID().slice(0, 8)}`,
        quantity,
        reason: 'Arranged',
        state: `${NS}option.reservation_state_draft`,
        tracking_number: number,
        unit_id: 'EA',
      },
      { order_line: sale.lines[0]! },
    );
    const press = async (verb: string) =>
      succeeded(
        await world.invoke(`reservation_${verb}`, {
          recordId,
          expectedRevision: (await world.read('reservation', recordId))
            .revision,
        }),
      );
    await press('reserve');
    return { recordId, sale, letGo: () => press('release') };
  };

  /** A shipment of one order line, posted without the page's own look. */
  const ship = async (
    sale: { orderId: string; lines: readonly string[] },
    reservation: string,
    item: string,
    number: string,
    quantity = '1',
    at: string = yard,
  ) => {
    const header = await world.create(
      'shipment',
      {
        state: `${NS}option.shipment_state_draft`,
        kind: `${NS}option.shipment_kind_initial`,
        effective_at: new Date().toISOString(),
        location_id: at,
        ...SHIP_TO,
        external_reference: null,
        reason_code: 'SHIP',
        reason_narrative: 'Arranged',
        carrier: 'Northline Freight',
        shipping_reference_kind: `${NS}option.shipment_shipping_reference_kind_tracking`,
        shipping_reference: `TRK-${randomUUID().slice(0, 8)}`,
      },
      { order: sale.orderId },
    );
    await world.create(
      'shipment_line',
      {
        line_number: '1',
        item_id: item,
        quantity,
        unit_id: 'EA',
        reversal_of_movement_id: null,
        tracking_number: number,
      },
      {
        shipment: header.recordId,
        order_line: sale.lines[0]!,
        reservation,
      },
    );
    return () =>
      world.invoke('shipment_post', {
        recordId: header.recordId,
        expectedRevision: header.revision,
      });
  };

  return {
    line,
    world,
    pool,
    pages,
    yard,
    out,
    location,
    tool,
    rename,
    book,
    move,
    slip,
    reserve,
    ship,
    held: (item: string, home: string = yard) => ledger(pool, item, home),
  };
}
export type BookedNumberWorld = Awaited<ReturnType<typeof bookedNumberWorld>>;

/** Refused because a booking keeps this very number, in these words. */
export const keptBy =
  (number: string, words: RegExp, details: Record<string, string> = {}) =>
  (error: unknown) => {
    const e = error as {
      code?: string;
      message: string;
      details?: Record<string, string>;
    };
    assert.equal(e.code, 'INVENTORY_STOCK_BOOKED', String(error));
    assert.equal(
      e.details?.trackingNumber,
      number,
      'the number itself is judged: ' + e.message,
    );
    assert.match(e.message, words);
    for (const [key, value] of Object.entries(details))
      assert.equal(e.details?.[key], value, key);
    return true;
  };
