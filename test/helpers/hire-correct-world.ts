/**
 * HIRE-CORRECT-1: the three-in-one company whose rental orders may change the
 * dates of their booking, with prices published: 25.00 an hour, 100.00 a day,
 * 400.00 a week, 1,000.00 a month and 25.00 for each delivery.
 */
import pg from 'pg';

import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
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
import { COMPANY, NS } from '../agent/agent-world.js';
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
    revision,
    wall,
    op,
    /** One unit that is in stock where it is kept. */
    stocked: async (
      make: Awaited<ReturnType<typeof w.setting>>,
      unit: string,
    ) => {
      await openingStock(world, make.item, make.kept, '1');
      return (await make.unit(unit)).recordId;
    },
    company: COMPANY,
    close: async () => {
      await admin.end();
      await world.close();
    },
  };
}
