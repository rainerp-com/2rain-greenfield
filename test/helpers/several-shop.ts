/**
 * SHOP-PLAN-2: two shops whose work needs several machines and people at once,
 * made only of Customize members on top of `work-plan-shop.ts`. A fabrication
 * shop (a Job on a Station, with two who can weld and a helper) and a repair
 * shop (a Repair by a Technician in one of its bays).
 */
import {
  CustomizationPatchSchema,
  bookableResourceTargets,
  bookingOwnerTargets,
  customizationTargets,
  draftBookableResource,
  draftBookingSlot,
  draftResourceBlock,
  draftTimeEntries,
  draftWorkPlan,
  workPlanOffers,
  type CustomizationPatch,
  type WorkPlanRevision,
} from '../../packages/customization/src/index.js';
import {
  applied,
  id,
  local,
  planInput,
  REPAIR,
  shopChain,
  WORKSHOP,
  type Row,
  type Shop,
} from './work-plan-shop.js';

export interface SeveralShop {
  readonly shop: Shop;
  /** The second kind of machine or person, and what it says of itself. */
  readonly second: string;
  readonly says: Row;
  readonly from: string;
  readonly to: string;
  /** Links from the work to it. */
  readonly links: readonly string[];
  readonly fields: readonly Row[];
  /** The choices of the plan, beside those of `planInput`. */
  readonly choices: Row;
  /** "Places" on the second kind says how many it holds at once. */
  readonly capacity?: true;
}
const field = (type: string, name: string) => id('field', `${type}_${name}`);
export const FABRICATION: SeveralShop = {
  shop: WORKSHOP,
  second: 'Person',
  says: { label: 'Can weld', type: 'yesNo' },
  from: '08:00',
  to: '14:00',
  links: ['Welder one', 'Welder two', 'Helper'],
  fields: [
    { label: 'Welder hours', type: 'decimal', scale: 2 },
    { label: 'Helper hours', type: 'decimal', scale: 2 },
    { label: 'In one go', type: 'yesNo' },
    { label: 'Planned start', type: 'date' },
    { label: 'Planned end', type: 'date' },
  ],
  choices: {
    also: [
      ...['one', 'two'].map((n) => ({
        relationId: id('relation', `job_welder_${n}`),
        hoursFieldId: field('job', 'welder_hours'),
        anyOf: field('person', 'can_weld'),
      })),
      {
        relationId: id('relation', 'job_helper'),
        hoursFieldId: field('job', 'helper_hours'),
      },
    ],
    whole: field('job', 'in_one_go'),
    startFieldId: field('job', 'planned_start'),
    endFieldId: field('job', 'planned_end'),
  },
};
export const BAYS: SeveralShop = {
  shop: REPAIR,
  second: 'Bay',
  says: { label: 'Kind', type: 'choice', options: ['Lift', 'Floor'] },
  from: '08:00',
  to: '16:00',
  links: ['Bay'],
  fields: [
    { label: 'Bay hours', type: 'decimal', scale: 2 },
    { label: 'Planned start', type: 'date' },
  ],
  choices: {
    also: [
      {
        relationId: id('relation', 'repair_bay'),
        hoursFieldId: field('repair', 'bay_hours'),
        anyOf: id('option', 'bay_kind_lift'),
      },
    ],
    whole: 'all',
    startFieldId: field('repair', 'planned_start'),
  },
};

/** The repair shop whose plan writes the end too, by which `pickups` go. */
export const BAYS_WITH_END: SeveralShop = {
  ...BAYS,
  fields: [...BAYS.fields, { label: 'Planned end', type: 'date' }],
  choices: { ...BAYS.choices, endFieldId: field('repair', 'planned_end') },
};

/** All but the plan itself. */
export function severalChain(
  base: Row,
  trade: SeveralShop,
  options: { readonly clock?: boolean } = {},
): CustomizationPatch[] {
  const work = id('entity', local(trade.shop.work));
  const second = local(trade.second);
  const chain = [
    ...shopChain(base, trade.shop),
    ...[
      {
        kind: 'addRecordType',
        label: trade.second,
        companyOwnership: 'tenantShared',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Places', type: 'number' },
          {
            label: 'Status',
            type: 'choice',
            required: true,
            options: ['Ready', 'Away'],
          },
          trade.says,
        ],
      },
      {
        kind: 'addRecordType',
        label: trade.second + ' day off',
        companyOwnership: 'tenantShared',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'From', type: 'date' },
          { label: 'To', type: 'date' },
        ],
      },
      {
        kind: 'addLink',
        label: trade.second,
        entity: id('entity', second + '_day_off'),
        target: id('entity', second),
      },
      ...trade.links.map((label) => ({
        kind: 'addLink',
        label,
        entity: work,
        target: id('entity', second),
      })),
      ...trade.fields.map((one) => ({
        kind: 'addField',
        entity: work,
        field: one,
      })),
    ],
  ] as unknown as CustomizationPatch[];
  chain.push(
    draftBookableResource(
      bookableResourceTargets(applied(base, chain) as never),
      {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: id('entity', second) },
      },
    ),
  );
  const ready = applied(base, chain);
  chain.push(
    draftBookingSlot(
      bookableResourceTargets(ready as never),
      bookingOwnerTargets(ready as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: work,
          resourceEntityId: id('entity', second),
          role: second,
          roleLabel: trade.second,
        },
      },
      [],
    ),
  );
  const offers = customizationTargets(
    applied(base, chain) as never,
  ).bookingRules!;
  const block = offers.blocks.find(
    (b) => b.resourceEntity === id('entity', second),
  )!;
  const off = block.timeOffSources.find(
    (t) => t.entityId === id('entity', second + '_day_off'),
  )!;
  const status = block.fields.find((f) => f.label === 'Status')!;
  chain.push(
    draftResourceBlock(offers, {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: id('entity', second),
        fieldId: status.fieldId,
        values: [status.values.find((v) => v.label === 'Away')!.valueId],
        plan: {
          calendar: { days: [1, 2, 3, 4, 5], from: trade.from, to: trade.to },
          ...(trade.capacity && {
            capacityFieldId: block.capacityFields.find(
              (f) => f.label === 'Places',
            )!.fieldId,
          }),
          timeOff: {
            entityId: off.entityId,
            relationId: off.relationId,
            fromFieldId: off.dates.find((d) => d.label === 'From')!.fieldId,
            toFieldId: off.dates.find((d) => d.label === 'To')!.fieldId,
          },
        },
      },
    }),
  );
  // Its clock comes last: with it, booking has two rights to choose from.
  if (options.clock)
    chain.push({
      kind: 'changeSet',
      patches: [
        ...draftTimeEntries(
          applied(base, chain) as never,
          { entityId: work },
          chain,
        ),
      ],
    } as unknown as CustomizationPatch);
  return chain;
}
export function severalPlan(
  base: Row,
  chain: readonly CustomizationPatch[],
  trade: SeveralShop,
  more: Row = {},
): WorkPlanRevision {
  return draftWorkPlan(workPlanOffers(applied(base, chain)), {
    ...planInput(trade.shop),
    ...trade.choices,
    ...more,
  } as never);
}
export function severalShop(
  base: Row,
  trade: SeveralShop,
  options: { readonly clock?: boolean } = {},
): { chain: CustomizationPatch[]; revision: WorkPlanRevision; authored: Row } {
  const chain = severalChain(base, trade, options);
  const revision = severalPlan(base, chain, trade);
  const all = [...chain, revision as unknown as CustomizationPatch];
  return { chain: all, revision, authored: applied(base, all) };
}

/** A handover that follows the planned day of each approved repair. */
export const handovers = (): Row[] => [
  {
    kind: 'addRecordType',
    label: 'Handover',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Day', type: 'date' },
    ],
  },
  {
    kind: 'addLink',
    label: 'Repair',
    entity: id('entity', 'handover'),
    target: id('entity', 'repair'),
  },
  {
    kind: 'declareLifecycle',
    entity: id('entity', 'handover'),
    initial: 'Planned',
    states: [
      { label: 'Planned' },
      { label: 'Handed over', role: 'success' },
      { label: 'Not needed' },
    ],
    transitions: [
      { label: 'Hand over', from: 'Planned', to: 'Handed over' },
      { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
    ],
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Plan handover',
    source: id('entity', 'repair'),
    target: {
      kind: 'create',
      entity: id('entity', 'handover'),
      backLink: id('relation', 'handover_repair'),
      header: [
        { from: field('repair', 'name'), to: field('handover', 'name') },
        {
          from: field('repair', 'planned_start'),
          to: field('handover', 'day'),
        },
      ],
      repeat: 'once',
    },
  },
  {
    kind: 'declareFollower',
    entity: id('entity', 'repair'),
    madeBy: id('operation', 'repair_handover_generate'),
    dateFrom: field('repair', 'planned_start'),
    dateTo: field('handover', 'day'),
    stages: [id('state', 'repair_approved')],
    callOff: [id('operation', 'handover_action_call_off')],
  },
];

/** A second record that follows a repair, by its planned end. By its Day goes a
 * fee: 15.00 for each day after it was free to fetch. */
export const pickups = (): Row[] => {
  const of = (name: string) => field('pickup', name);
  const day = (name: string) => ({ kind: 'field', fieldId: of(name) });
  const value = (name: string, expression: Row) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: id('entity', 'pickup'),
    value: { kind: 'derived', fieldId: of(name), expression },
  });
  return [
    {
      kind: 'addRecordType',
      label: 'Pickup',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Free until', type: 'date' },
        { label: 'Day', type: 'date' },
        { label: 'Days', type: 'decimal', scale: 0 },
        { label: 'Fee', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      label: 'Repair',
      entity: id('entity', 'pickup'),
      target: id('entity', 'repair'),
    },
    value('days', {
      kind: 'duration',
      unit: 'days',
      from: day('free_until'),
      to: day('day'),
      scale: 0,
      rounding: 'ceiling',
    }),
    value('fee', {
      kind: 'arithmetic',
      operator: 'multiply',
      left: day('days'),
      right: { kind: 'decimalLiteral', value: '15' },
    }),
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Plan pickup',
      source: id('entity', 'repair'),
      target: {
        kind: 'create',
        entity: id('entity', 'pickup'),
        backLink: id('relation', 'pickup_repair'),
        header: [
          { from: field('repair', 'name'), to: of('name') },
          { from: field('repair', 'not_before'), to: of('free_until') },
          { from: field('repair', 'planned_end'), to: of('day') },
        ],
        repeat: 'once',
      },
    },
    {
      kind: 'declareFollower',
      entity: id('entity', 'repair'),
      madeBy: id('operation', 'repair_pickup_generate'),
      dateFrom: field('repair', 'planned_end'),
      dateTo: of('day'),
      stages: [id('state', 'repair_approved')],
    },
  ];
};

/** A second kind of work of the fabrication shop, on its people alone: a Visit
 * with a plan of its own, which never names a machine. It has stops of its own,
 * so it is edited only before it is ordered, and its amount goes by its planned
 * end: 90.00 for each day from its "not before" day. */
export function withVisits(
  base: Row,
  chain: readonly CustomizationPatch[],
): { chain: CustomizationPatch[]; revision: WorkPlanRevision } {
  const visit: Shop = { ...WORKSHOP, work: 'Visit', resource: 'Person' };
  const members = shopChain(base, visit, { plan: false }).filter((member) => {
    const m = member as unknown as Row;
    return (
      m.kind !== 'declareBookableResource' &&
      m.kind !== 'declareBookingSlot' &&
      (m.label === 'Visit' || m.entity === id('entity', 'visit'))
    );
  });
  const of = (name: string) => field('visit', name);
  const added = [
    { label: 'Planned start', type: 'date' },
    { label: 'Planned end', type: 'date' },
    { label: 'Days', type: 'decimal', scale: 0 },
    { label: 'Amount', type: 'decimal', scale: 2 },
  ].map((one) => ({
    kind: 'addField',
    entity: id('entity', 'visit'),
    field: one,
  }));
  const typed = [
    ...chain,
    ...members,
    ...[
      ...added,
      {
        kind: 'addLineTable',
        entity: id('entity', 'visit'),
        label: 'Stops',
        fields: [{ label: 'Street', type: 'text', required: true }],
      },
    ].map((one) => CustomizationPatchSchema.parse(one)),
  ];
  const now = applied(base, typed) as never;
  typed.push(
    draftBookingSlot(
      bookableResourceTargets(now),
      bookingOwnerTargets(now),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: id('entity', 'visit'),
          resourceEntityId: id('entity', 'person'),
          role: 'person',
          roleLabel: 'Person',
        },
      },
      [],
    ),
  );
  const revision = draftWorkPlan(workPlanOffers(applied(base, typed)), {
    ...planInput(visit),
    resourceHoursFieldId: '',
    anyOf: field('person', 'can_weld'),
    startFieldId: of('planned_start'),
    endFieldId: of('planned_end'),
  });
  // Added after the plan: from now on the end decides an amount.
  const amount = [
    {
      fieldId: of('days'),
      expression: {
        kind: 'duration',
        unit: 'days',
        from: { kind: 'field', fieldId: of('not_before') },
        to: { kind: 'field', fieldId: of('planned_end') },
        scale: 0,
        rounding: 'ceiling',
      },
    },
    {
      fieldId: of('amount'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: of('days') },
        right: { kind: 'decimalLiteral', value: '90' },
      },
    },
  ].map((value) =>
    CustomizationPatchSchema.parse({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: id('entity', 'visit'),
      value: { kind: 'derived', ...value },
    }),
  );
  return {
    chain: [...typed, revision as unknown as CustomizationPatch, ...amount],
    revision,
  };
}
