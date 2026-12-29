/**
 * OUTSIDE-1: orders whose lines are let, with goods beside them; for the price
 * of their time. Orders and hoses are a test case only (rule 17).
 */
import { pricePlan } from '../../packages/customization/src/index.js';
import {
  ZONE,
  entity,
  field,
  relation,
  when,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import { ORDER, type severalUnits } from './several-units.js';
import { set, type Step } from './three-in-one-setup.js';

export const GOODS = `${ORDER}_goods`;
export const FROM = '2027-06-01T09:00';
export const THREE = '2027-06-04T09:00';
const UNTIL = '2027-06-06T09:00';

export const goods: Step = {
  name: 'Goods of the order, without a price by time',
  draft: () =>
    set([
      {
        kind: 'addLineTable',
        entity: entity(ORDER),
        label: 'Goods',
        fields: [{ label: 'What', type: 'text', required: true }],
      },
      ...(['Starts at', 'Ends at'] as const).map((label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity(GOODS) },
        fieldId: field(`${GOODS}_${label.toLowerCase().replace(' ', '_')}`),
        label,
        required: false,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
      })),
      {
        kind: 'addField',
        entity: entity(ORDER),
        field: { label: 'Fee currency', type: 'currency', required: true },
      },
    ]),
};

/** A price of an order or of its goods that no bill drafts, so that it may be
 * in another currency than the bill. */
export const priceBeside = (
  type: typeof ORDER | typeof GOODS,
  name: string,
  currency: 'CAD' | 'USD',
  /** What the binding is called, where the type has another. */
  binding?: string,
): Step => {
  const [start, end] =
    type === ORDER ? ['from', 'until'] : ['starts_at', 'ends_at'];
  return {
    name,
    draft: () =>
      set([
        {
          kind: 'addRatePlanVersion',
          schemaVersion: 'v6',
          ratePlan: JSON.parse(
            JSON.stringify(
              pricePlan({ name, unit: 'atStart', schedule: 'end', currency }),
            ),
          ) as Json,
        },
        {
          kind: 'bindRatePlan',
          schemaVersion: 'v6',
          ...(binding && { binding }),
          plan: { id: name, version: '1' },
          billedType: entity(type),
          source: { kind: 'agreedInterval' },
          ...(type === GOODS && {
            within: {
              record: entity(ORDER),
              relation: relation(`${GOODS}_parent`),
            },
          }),
          roles: {
            customer: relation(`${ORDER}_customer`),
            currency: field(
              `${ORDER}_${currency === 'USD' ? 'fee_currency' : 'currency'}`,
            ),
            zone: ZONE,
            start: field(`${type}_${start}`),
            end: field(`${type}_${end}`),
          },
        },
      ]),
  };
};

export const ordersOf =
  (w: ProofWorld, s: Awaited<ReturnType<typeof severalUnits>>) =>
  async (name: string) => {
    const one = await s.order(await w.party(name), name, {
      fee_currency: 'USD',
    });
    await w.edit(ORDER, one.id, { from: when(FROM), until: when(UNTIL) });
    return one;
  };
export const hoseOf = (w: ProofWorld, parent: string) =>
  w.create(
    GOODS,
    {
      line_number: '1',
      what: 'Hose',
      starts_at: when(FROM),
      ends_at: when(THREE),
    },
    { parent },
  );
