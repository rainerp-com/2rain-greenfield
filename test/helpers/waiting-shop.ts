/**
 * SHOP-PLAN-3: two trades whose work waits for several others, for time to
 * pass and for a place to stand, made only of Customize members on top of
 * `several-shop.ts`. A workshop (a Job on a Station, then on a Rack) and a
 * bakery (a Batch in an Oven, then on a Trolley). No code names either.
 */
import type {
  CustomizationPatch,
  WorkPlanRevision,
} from '../../packages/customization/src/index.js';
import { patch } from './line-host-fixture.js';
import { severalChain, severalPlan, type SeveralShop } from './several-shop.js';
import {
  applied,
  id,
  local,
  planInput,
  stateOf,
  WORKSHOP,
  type Row,
  type Shop,
} from './work-plan-shop.js';

export const BAKERY: Shop = {
  work: 'Batch',
  resource: 'Oven',
  stages: {
    quoted: 'Asked for',
    agreed: 'To bake',
    started: 'Baking',
    done: 'Baked',
    none: 'Thrown away',
  },
};
const trade = (shop: Shop, second: string): SeveralShop => ({
  shop,
  second,
  says: { label: 'Clean', type: 'yesNo' },
  from: '08:00',
  to: '16:00',
  capacity: true,
  links: [second],
  fields: [
    { label: 'Hours after it', type: 'decimal', scale: 2 },
    { label: 'Next within', type: 'decimal', scale: 2 },
    { label: 'Hours it stands', type: 'decimal', scale: 2 },
    { label: 'Places it takes', type: 'number' },
    { label: 'Hours it stays', type: 'decimal', scale: 2 },
  ],
  choices: {},
});
export const PAINTED = trade(WORKSHOP, 'Rack');
/** A trolley may be booked at any hour of a working day. */
export const BAKED: SeveralShop = {
  ...trade(BAKERY, 'Trolley'),
  from: '00:00',
  to: '24:00',
};

export const field = (shop: Shop, name: string) =>
  id('field', `${local(shop.work)}_${name}`);
export const link = (shop: Shop, name: string) =>
  id('relation', `${local(shop.work)}_${name}`);

/** The two ways to wait for several: a list on the work, and a link of what
 * goes into it, read from the other side. */
export const severalWaits = ({ shop }: SeveralShop): Row => ({
  afterRowsRelationId: link(shop, 'lines_piece'),
  intoRelationId: link(shop, 'goes_into'),
});

/** Hours that must pass after it, and within which what follows must start. */
export const timePasses = ({ shop }: SeveralShop): Row => ({
  passHoursFieldId: field(shop, 'hours_after_it'),
  passWithinFieldId: field(shop, 'next_within'),
  passSinceFieldId: field(shop, 'dry_from'),
});

/** A place it stands in afterwards, one of the clean ones where none is chosen;
 * and hours for which it stays in the machine itself. */
export const placeAfter = ({ shop, second }: SeveralShop): Row => ({
  standsHow: 'also',
  standsHoursFieldId: field(shop, 'hours_it_stays'),
  also: [
    {
      relationId: link(shop, local(second)),
      anyOf: id('field', `${local(second)}_clean`),
      standsHow: 'only',
      standsHoursFieldId: field(shop, 'hours_it_stands'),
      standsPlacesFieldId: field(shop, 'places_it_takes'),
    },
  ],
});

/** All but the plan: the shop, its list “Pieces” and its link “Goes into”. */
export function waitingChain(
  base: Row,
  one: SeveralShop,
): CustomizationPatch[] {
  const work = id('entity', local(one.shop.work));
  return [
    ...severalChain(base, one),
    ...[
      // A second stage that means done, behind the first.
      {
        kind: 'extendLifecycle',
        entity: work,
        states: [{ label: 'Invoiced' }],
        transitions: [
          { label: 'Invoice', from: one.shop.stages.done, to: 'Invoiced' },
        ],
      },
      { kind: 'addLink', label: 'Goes into', entity: work, target: work },
      {
        kind: 'addLineTable',
        entity: work,
        label: 'Pieces',
        fields: [{ label: 'Note', type: 'text' }],
      },
      // With a list a record is edited in its first stage only; here in others.
      {
        kind: 'extendLifecycle',
        entity: work,
        states: [],
        transitions: [],
        editableIn: [
          one.shop.stages.agreed,
          one.shop.stages.started,
          one.shop.stages.done,
        ],
      },
      {
        kind: 'addLink',
        label: 'Piece',
        entity: work + '_lines',
        target: work,
      },
      {
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: work },
        fieldId: field(one.shop, 'dry_from'),
        label: 'Dry from',
        required: false,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
      },
    ].map((value) => patch(value)),
  ];
}
export function waitingShop(
  base: Row,
  one: SeveralShop,
  choices: Row,
): { chain: CustomizationPatch[]; revision: WorkPlanRevision; authored: Row } {
  const chain = waitingChain(base, one);
  const { stages } = planInput(one.shop);
  const revision = severalPlan(base, chain, one, {
    stages: {
      ...stages,
      done: [...stages.done, stateOf(one.shop, 'Invoiced')],
    },
    ...choices,
  });
  const all = [...chain, revision as unknown as CustomizationPatch];
  return { chain: all, revision, authored: applied(base, all) };
}
