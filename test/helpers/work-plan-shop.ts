/**
 * SHOP-PLAN-1: two small shops made only of Customize members. A workshop
 * (Job on a Station) and a repair desk (Repair on a Technician) name their
 * records, fields and stages differently and use the same change.
 */
import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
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

export type Row = Record<string, unknown>;
export const NS = 'northstar.app';
export const id = (kind: string, local: string) =>
  `${NS}:${kind}.custom_${local}`;
export function applied(base: Row, chain: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(
    result.status,
    'applied',
    result.status === 'applied' ? '' : JSON.stringify(result).slice(0, 900),
  );
  return (result as { authored: Row }).authored;
}
export interface Shop {
  readonly work: string;
  readonly resource: string;
  /** Labels of the stages, by what they mean; `none` is outside the plan. */
  readonly stages: Record<
    'quoted' | 'agreed' | 'started' | 'done' | 'none',
    string
  >;
}
export const WORKSHOP: Shop = {
  work: 'Job',
  resource: 'Station',
  stages: {
    quoted: 'Quote',
    agreed: 'Ordered',
    started: 'In progress',
    done: 'Finished',
    none: 'Cancelled',
  },
};
export const REPAIR: Shop = {
  work: 'Repair',
  resource: 'Technician',
  stages: {
    quoted: 'Estimate',
    agreed: 'Approved',
    started: 'On the bench',
    done: 'Ready',
    none: 'Declined',
  },
};
export const local = (label: string) =>
  label.toLowerCase().replaceAll(' ', '_');
export const stateOf = (shop: Shop, label: string) =>
  `${NS}:state.custom_${local(shop.work)}_${local(label)}`;

/** Everything before the plan: types, links, stages, working hours, clock. */
export function shopChain(
  base: Row,
  shop: Shop,
  options: {
    readonly clock?: boolean;
    readonly plan?: boolean;
    /** The resource may be booked past what it can do, by its own action. */
    readonly overbook?: true;
    /** PLAN-DATES-1: a second link to its own type, "Starts with". */
    readonly together?: true;
  } = {},
): CustomizationPatch[] {
  const work = local(shop.work);
  const resource = local(shop.resource);
  const { quoted, agreed, started, done, none } = shop.stages;
  const chain = [
    {
      kind: 'addRecordType',
      label: shop.resource,
      companyOwnership: 'tenantShared',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Hours a day', type: 'decimal', scale: 2 },
        { label: 'Places', type: 'number' },
        {
          label: 'Status',
          type: 'choice',
          required: true,
          options: ['Ready', 'Down'],
        },
      ],
    },
    {
      kind: 'addRecordType',
      label: shop.resource + ' day off',
      companyOwnership: 'tenantShared',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'From', type: 'date' },
        { label: 'To', type: 'date' },
      ],
    },
    {
      kind: 'addLink',
      label: shop.resource,
      entity: id('entity', resource + '_day_off'),
      target: id('entity', resource),
    },
    {
      kind: 'addRecordType',
      label: shop.work,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Hours needed', type: 'decimal', scale: 2 },
        { label: 'Not before', type: 'date' },
        { label: 'Fixed date', type: 'date' },
        { label: 'Due', type: 'date' },
        { label: 'Priority', type: 'number' },
        { label: 'Ordered on', type: 'date' },
      ],
    },
    {
      kind: 'addLink',
      label: shop.resource,
      entity: id('entity', work),
      target: id('entity', resource),
    },
    {
      kind: 'addLink',
      label: 'Waits for',
      entity: id('entity', work),
      target: id('entity', work),
    },
    ...(options.together
      ? [
          {
            kind: 'addLink',
            label: 'Starts with',
            entity: id('entity', work),
            target: id('entity', work),
          },
        ]
      : []),
    {
      kind: 'declareLifecycle',
      entity: id('entity', work),
      initial: quoted,
      states: [quoted, agreed, started, done, none].map((label) => ({ label })),
      transitions: [
        { label: 'Accept', from: quoted, to: agreed },
        { label: 'Start', from: agreed, to: started },
        { label: 'Finish', from: started, to: done },
        { label: 'Give up', from: agreed, to: none },
      ],
    },
  ] as unknown as CustomizationPatch[];
  const typed = applied(base, chain);
  const bookable = draftBookableResource(
    bookableResourceTargets(typed as never),
    {
      kind: 'declareBookableResource',
      bookableResource: {
        action: 'declare',
        entityId: id('entity', resource),
      },
    },
  );
  const ready = applied(base, [...chain, bookable]);
  chain.push(
    bookable,
    draftBookingSlot(
      bookableResourceTargets(ready as never),
      bookingOwnerTargets(ready as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: id('entity', work),
          resourceEntityId: id('entity', resource),
          role: resource,
          roleLabel: shop.resource,
        },
      },
      [],
    ),
  );
  if (options.clock) {
    // The clock and the business's time rules go live together.
    chain.push({
      kind: 'changeSet',
      patches: [
        ...draftTimeEntries(
          applied(base, chain) as never,
          { entityId: id('entity', work) },
          chain,
        ),
      ],
    } as unknown as CustomizationPatch);
  }
  if (options.plan === false) return chain;
  const offers = customizationTargets(
    applied(base, chain) as never,
  ).bookingRules!;
  const block = offers.blocks.find(
    (b) => b.resourceEntity === id('entity', resource),
  )!;
  const off = block.timeOffSources.find(
    (t) => t.entityId === id('entity', resource + '_day_off'),
  )!;
  const status = block.fields.find((f) => f.label === 'Status')!;
  chain.push(
    draftResourceBlock(offers, {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: id('entity', resource),
        fieldId: status.fieldId,
        values: [status.values.find((v) => v.label === 'Down')!.valueId],
        plan: {
          calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '16:00' },
          timeOff: {
            entityId: off.entityId,
            relationId: off.relationId,
            fromFieldId: off.dates.find((d) => d.label === 'From')!.fieldId,
            toFieldId: off.dates.find((d) => d.label === 'To')!.fieldId,
          },
          capacityFieldId: block.capacityFields.find(
            (f) => f.label === 'Places',
          )!.fieldId,
          ...(options.overbook ? { overbook: true as const } : {}),
        },
      },
    }),
  );
  return chain;
}

/** Every choice of the plan, as the form or the drafter submits them. */
export function planInput(shop: Shop, label = shop.work + ' plan') {
  const work = local(shop.work);
  const resource = local(shop.resource);
  const field = (name: string) => id('field', `${work}_${name}`);
  const { quoted, agreed, started, done } = shop.stages;
  return {
    kind: 'addWorkPlan' as const,
    label,
    entity: id('entity', work),
    relationId: id('relation', `${work}_${resource}`),
    neededFieldId: field('hours_needed'),
    afterRelationId: id('relation', `${work}_waits_for`),
    earliestFieldId: field('not_before'),
    fixedFieldId: field('fixed_date'),
    dueFieldId: field('due'),
    priorityFieldId: field('priority'),
    sinceFieldId: field('ordered_on'),
    resourceHoursFieldId: id('field', `${resource}_hours_a_day`),
    stages: {
      quoted: [stateOf(shop, quoted)],
      agreed: [stateOf(shop, agreed)],
      started: [stateOf(shop, started)],
      done: [stateOf(shop, done)],
    },
  };
}
export function shopWithPlan(
  base: Row,
  shop: Shop,
  options: {
    readonly clock?: boolean;
    readonly overbook?: true;
    readonly together?: true;
  } = {},
): { chain: CustomizationPatch[]; revision: WorkPlanRevision; authored: Row } {
  const chain = shopChain(base, shop, options);
  const revision = draftWorkPlan(workPlanOffers(applied(base, chain)), {
    ...planInput(shop),
    ...(options.together && {
      withRelationId: id('relation', `${local(shop.work)}_starts_with`),
    }),
  });
  const all = [...chain, revision as unknown as CustomizationPatch];
  return { chain: all, revision, authored: applied(base, all) };
}

/** A second kind of work on the same resource, with its own role and plan. */
export function withSecondWork(
  base: Row,
  chain: readonly CustomizationPatch[],
  shop: Shop,
  second: Shop,
): { chain: CustomizationPatch[]; revision: WorkPlanRevision; authored: Row } {
  const work = local(second.work);
  const resource = local(shop.resource);
  // The same members a shop of its own would make, on the shop's resource.
  const members = shopChain(
    base,
    { ...second, resource: shop.resource },
    {
      plan: false,
    },
  ).filter((member) => {
    const m = member as unknown as Row;
    return (
      m.kind !== 'declareBookableResource' &&
      m.kind !== 'declareBookingSlot' &&
      (m.label === second.work || m.entity === id('entity', work))
    );
  });
  const typed = [...chain, ...members];
  const now = applied(base, typed) as never;
  typed.push(
    draftBookingSlot(
      bookableResourceTargets(now),
      bookingOwnerTargets(now),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: id('entity', work),
          resourceEntityId: id('entity', resource),
          role: resource,
          roleLabel: shop.resource,
        },
      },
      [],
    ),
  );
  const revision = draftWorkPlan(
    workPlanOffers(applied(base, typed)),
    planInput({ ...second, resource: shop.resource }),
  );
  const all = [...typed, revision as unknown as CustomizationPatch];
  return { chain: all, revision, authored: applied(base, all) };
}
