/**
 * HIRE-CORRECT-1: the three-in-one company whose rental orders may change the
 * dates of their booking, with prices published: 25.00 an hour, 100.00 a day,
 * 400.00 a week, 1,000.00 a month and 25.00 for each delivery.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  draftSlotDates,
  slotDatesTargets,
} from '../../packages/customization/src/booking-slot-dates.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { slotPeriodRevision } from '../../packages/customization/src/booking-slot-period.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import type { UseCorrection } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, type AgentWorld } from '../agent/agent-world.js';
import { BookingOwnerLiveSchema } from '../../packages/canonical-model/src/booking-binding-schema.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { openingStock } from '../agent/arrange.js';
import { edgesRelease, edgesWorld, op } from './booking-edges-world.js';
import { composeThreeInOne, TYPES } from './three-in-one-setup.js';

export const RENTAL = TYPES.rental;
export const SLOT = `${NS}:slot.${RENTAL}_unit`;
export const WHEN = `${NS}:input.${RENTAL}_unit_change_dates_when`;
const DAY = 86_400_000;
/** A wall time some days from today, as a person types it. */
export const at = (days: number, time = '09:00') =>
  `${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)}T${time}`;
export const shown = (civil: string) => civil.replace('T', ' ');
export const typed = (start: string, end: string) => ({
  taskStage: 'prepare',
  [`${WHEN}:start`]: start,
  [`${WHEN}:end`]: end,
});
export const preparedId = (html: string) =>
  /name="preparedId" value="([^"]+)"/u.exec(html)?.[1] ?? '';

/** A second role by the order's same two dates: a spare for the hire. */
export function spareRole(authored: unknown): CustomizationPatch[] {
  const resources = bookableResourceTargets(authored as never);
  const slot = draftBookingSlot(
    resources,
    bookingOwnerTargets(authored as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: `${NS}:entity.${RENTAL}`,
        resourceEntityId: `${NS}:entity.${TYPES.unit}`,
        role: 'spare',
        roleLabel: 'Spare unit',
      },
    },
  );
  const period = {
    period: {
      start: `${NS}:field.${RENTAL}_starts_at`,
      end: `${NS}:field.${RENTAL}_ends_at`,
    },
  };
  return [
    slot,
    {
      kind: 'addBookingSlotTasks',
      slotId: slot.slotId,
      revision: slotPeriodRevision(slot.slotId, period),
      choices: period,
    },
  ] as CustomizationPatch[];
}

export function datesChange(
  authored: unknown,
  follow = true,
): CustomizationPatch {
  const targets = slotDatesTargets(authored);
  return draftSlotDates(targets, {
    action: 'allowDates',
    slotId: SLOT,
    ...(follow && targets[0]!.suggested),
  });
}

/** What was recorded of a hand-over or return can be put right. */
export const correctionsChange = (authored: unknown): CustomizationPatch =>
  draftSlotCorrections(slotCorrectionsTargets(authored), {
    action: 'allowCorrections',
    slotId: SLOT,
  });

/** A correction pressed where the unit is no stock, from the page's own read. */
export function corrector(world: AgentWorld, type: string, role: string) {
  const last = async (recordId: string) => {
    const queryId = `${NS}:query.${type}_bookings`;
    const page = await world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) => {
        const query = registeredSemanticQueryFromPinnedView(view, queryId)!;
        return world.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            recordId,
            usage: { live: true },
            ...(query.legalEntityScope && {
              [query.legalEntityScope.operand.parameterId]:
                query.legalEntityScope.cardinality === 'exactlyOne'
                  ? COMPANY
                  : [COMPANY],
            }),
          },
        });
      },
    );
    const answer = Object.values(page.records[0]!.values).find(
      (value) => !!value && typeof value === 'object' && 'bookings' in value,
    );
    return BookingOwnerLiveSchema.parse(answer).corrections![0]!;
  };
  const operation = `${type}_${role}_correct`;
  return {
    last,
    correct: async (
      recordId: string,
      what: UseCorrection,
      options: Parameters<typeof world.invoke>[2] = {},
    ) => {
      const now = await last(recordId);
      const moved = await world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          world.runtime.operationGateway.previewUnitStock(
            view,
            `${NS}:operation.${operation}`,
            recordId,
            now.bookingId,
            COMPANY,
            undefined,
            what,
          ),
      );
      return world.invoke(
        operation,
        {
          recordId,
          expectedRevision: (await world.read(type, recordId)).revision,
          arguments: {
            bookingId: now.bookingId,
            bookingRevision: now.revision,
            evidenceId: now.evidenceId,
            evidenceRevision: now.evidenceRevision,
            reason: 'It was recorded wrongly.',
            ...what,
            ...moved?.arguments,
          },
        },
        options,
      );
    },
  };
}

export async function correctWorld(
  name: string,
  more: (authored: unknown) => readonly CustomizationPatch[] = (authored) => [
    datesChange(authored),
    ...spareRole(authored),
  ],
) {
  const company = composeThreeInOne();
  const w = await edgesWorld(
    name,
    edgesRelease(more(company.authored), undefined, undefined, company),
  );
  const { world } = w;
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  admin.on('error', () => undefined);
  const revision = async (rental: string) =>
    (await world.read(RENTAL, rental)).revision;
  /** Publishes both price lists, from one order made for it. */
  const publishPrices = async () => {
    const make = await w.setting('PRICES');
    const { recordId } = await make.rental('Prices', at(1), at(2));
    for (const plan of company.authored.billingPlans as unknown as {
      readonly id: string;
      readonly bindings: {
        readonly termsFieldId: string;
        readonly publishOperationId: string;
      };
    }[]) {
      await world.invoke(`${RENTAL}_update`, {
        recordId,
        expectedRevision: await revision(recordId),
        patch: {
          [plan.bindings.termsFieldId]: JSON.stringify({
            schemaVersion: 'northstar.billing-rate-table/v1',
            version: `prices ${plan.id}`,
            currency: 'CAD',
            selector: { kind: 'base' },
            planDigest: compileRatePlan(plan as never).digest,
            effectiveFrom: '2020-01-01T00:00:00.000Z',
            values: plan.id.startsWith('Time')
              ? {
                  hour: '25.00',
                  day: '100.00',
                  week: '400.00',
                  month: '1000.00',
                }
              : { price: '25.00' },
          }),
        },
      });
      await world.invoke(plan.bindings.publishOperationId.split('.').at(-1)!, {
        recordId,
        expectedRevision: await revision(recordId),
      });
    }
  };
  /** The latest booking of an order, as it is stored. */
  const booking = async (rental: string) =>
    (
      await admin.query<{
        id: string;
        state: string;
        revision: number;
        start: Date;
        end: Date;
      }>(
        `SELECT f.booking_id::text AS id,f.state,f.revision,lower(f.agreed_interval) AS start,upper(f.agreed_interval) AS "end"
           FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
          WHERE o.record_id=$1 AND f.slot_id='${SLOT}' ORDER BY f.state='cancelled',upper(f.agreed_interval) DESC LIMIT 1`,
        [rental],
      )
    ).rows[0]!;
  /** The two dates the order itself says, as wall times. */
  const dates = async (rental: string) => {
    const { values } = await world.read(RENTAL, rental);
    return ['starts_at', 'ends_at'].map((name) =>
      (
        values[`${NS}:field.${RENTAL}_${name}`] as { civil: string }
      ).civil.slice(0, 16),
    );
  };
  const wall = async (instant: Date) =>
    (
      await admin.query<{ civil: string }>(
        `SELECT to_char($1::timestamptz AT TIME ZONE time_zone,'YYYY-MM-DD"T"HH24:MI') AS civil FROM platform.inventory_tenant_calendars`,
        [instant],
      )
    ).rows[0]!.civil;
  const booked = async (rental: string) => {
    const b = await booking(rental);
    return [await wall(b.start), await wall(b.end)];
  };
  const press = async (
    rental: string,
    verb: string,
    args: Readonly<Record<string, ImmutableJsonValue>>,
    options: Parameters<typeof world.invoke>[2] = {},
  ) =>
    (
      await world.invoke(
        `${RENTAL}_unit_${verb}`,
        {
          recordId: rental,
          expectedRevision: await revision(rental),
          arguments: { ...args },
        },
        options,
      )
    ).capabilityResult as unknown as {
      bookingId: string;
      revision: number;
      state: string;
    };
  /** What is recorded of the last use of an order's booking. */
  const recorded = async (rental: string) => {
    const { id } = await booking(rental);
    const { rows } = await admin.query<{
      id: string;
      revision: number;
      from: Date;
      until: Date | null;
    }>(
      `SELECT * FROM (SELECT DISTINCT ON (evidence_id) evidence_id::text AS id,revision,effective_start AS "from",effective_end AS until,voided
          FROM platform.booking_use_revisions WHERE booking_id=$1 AND evidence_kind='use' ORDER BY evidence_id,revision DESC) u
        WHERE NOT voided ORDER BY "from"`,
      [id],
    );
    return rows;
  };
  /** The manager's page read of what a correction moves in stock. */
  const reviewCorrection = async (rental: string, what: UseCorrection) => {
    const { id } = await booking(rental);
    return world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        world.runtime.operationGateway.previewUnitStock(
          view,
          op(`${RENTAL}_unit_correct`),
          rental,
          id,
          COMPANY,
          undefined,
          what,
        ),
    );
  };
  /** One confirmed correction of the last use, reviewed first. */
  const correct = async (
    rental: string,
    what: UseCorrection,
    o: {
      readonly key?: string;
      readonly arguments?: Readonly<Record<string, ImmutableJsonValue>>;
      readonly unreviewed?: true;
    } = {},
  ) => {
    const [b, uses] = [await booking(rental), await recorded(rental)];
    const last = uses.at(-1)!;
    const reviewed = o.unreviewed ? null : await reviewCorrection(rental, what);
    return press(
      rental,
      'correct',
      {
        bookingId: b.id,
        bookingRevision: b.revision,
        evidenceId: last.id,
        evidenceRevision: last.revision,
        reason: 'It was recorded wrongly.',
        ...what,
        ...reviewed?.arguments,
        ...o.arguments,
      },
      o.key ? { idempotencyKey: o.key } : {},
    );
  };
  /** Hand over or Return, reviewed first, now or at a stated moment. */
  const moveUnit = async (
    rental: string,
    verb: 'start' | 'return',
    effectiveAt?: string,
  ) => {
    const b = await booking(rental);
    const reviewed = await world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        world.runtime.operationGateway.previewUnitStock(
          view,
          op(`${RENTAL}_unit_${verb}`),
          rental,
          b.id,
          COMPANY,
        ),
    );
    return press(rental, verb, {
      bookingId: b.id,
      bookingRevision: b.revision,
      reason: effectiveAt ? 'Written down late.' : null,
      ...(effectiveAt && { effectiveAt }),
      ...reviewed?.arguments,
    });
  };
  /** How many of an item stock counts at a place, at each of some moments. */
  const countedAt = async (
    item: string,
    place: string,
    moments: readonly string[],
  ) =>
    Promise.all(
      moments.map(async (moment) =>
        Number(
          (
            await admin.query<{ n: string }>(
              `SELECT coalesce(sum(quantity_delta),0)::text AS n FROM platform.inventory_movement_facts
                WHERE item_id=$1 AND location_id=$2 AND effective_at<=$3`,
              [item, place, moment],
            )
          ).rows[0]!.n,
        ),
      ),
    );
  /** The table that stores a record type. */
  const tableOf = async (type: string) => {
    const { rows } = await admin.query<{ name: string }>(
      `SELECT ent->>'physicalTableName' AS name FROM platform.active_release_pointers p,
          jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)->'entities') ent
        WHERE ent->>'entityId'=$1 LIMIT 1`,
      [`${NS}:entity.${type}`],
    );
    return `north_star_module.${pg.escapeIdentifier(rows[0]!.name)}`;
  };
  return {
    ...w,
    admin,
    tableOf,
    publishPrices,
    booking,
    booked,
    dates,
    press,
    recorded,
    reviewCorrection,
    correct,
    moveUnit,
    countedAt,
    revision,
    wall,
    op,
    /** One of an item taken out of a place by hand, as of a moment. */
    takenAway: async (item: string, place: string, effectiveAt: string) => {
      const id = randomUUID();
      const document = await world.create(
        'inventory_transaction',
        {
          actor_id: 'agent-arrange',
          recorded_at: new Date().toISOString(),
          source_id: id,
          source_type: 'inventoryTransaction',
          state: `${NS}:option.inventory_transaction_state_draft`,
          effective_at: effectiveAt,
          reason_code: 'USED',
          reason_narrative: 'Used up',
          type: `${NS}:option.inventory_transaction_type_adjustment`,
        },
        {},
        id,
      );
      await world.create(
        'inventory_transaction_line',
        {
          from_location_id: place,
          to_location_id: null,
          item_id: item,
          line_number: '1',
          quantity: '-1',
          unit_id: 'EA',
        },
        { transaction: document.recordId },
      );
      await world.invoke('inventory_transaction_post', {
        recordId: document.recordId,
        expectedRevision: document.revision,
      });
    },
    /** One unit that is in stock where it is kept. */
    stocked: async (
      make: Awaited<ReturnType<typeof w.setting>>,
      unit: string,
      since?: string,
    ) => {
      await openingStock(world, make.item, make.kept, '1', since);
      return (await make.unit(unit)).recordId;
    },
    company: COMPANY,
    close: async () => {
      await admin.end();
      await world.close();
    },
  };
}
