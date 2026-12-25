import { z } from 'zod';
import {
  applyCostPlan,
  costPlanHosts,
  type CostPlanHost,
} from '../apply/declare-cost-plan.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type whose planned cost can be kept when it is opened. */
export type CostPlanOffer = CostPlanHost;

/** The persisted member, and the drafter input (the model emits it as is). */
export const CostPlanPatch = z.strictObject({
  kind: z.literal('declareCostPlan'),
  entity: draftId,
  keeping: z.enum(['whenOpened', 'no']),
  stage: draftId.optional(),
});

export const costPlanOffers = (
  definition: Readonly<Record<string, unknown>>,
): CostPlanOffer[] =>
  costPlanHosts(definition)
    .filter((h) => h.stages.length > 0)
    .sort((left, right) => left.label.localeCompare(right.label));

/** MADE-PLAN-1 descriptor: one schema for the form and the drafter. */
export const costPlanKind = defineChangeKind({
  kind: 'declareCostPlan',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_COST_PLAN_INVALID',
    repairable: false,
    rules: [
      'Choose a listed record type: one you built whose lines take stock and put its cost on the record. Name one of its listed stages, never the one a new record starts in. It is refused when nothing would change.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'costPlanOffers', offers: costPlanOffers },
  apply: applyCostPlan,
  drafter: {
    input: CostPlanPatch,
    guidance:
      'Use declareCostPlan when an owner wants to compare what a job, a work order or another record that takes parts from stock was planned to cost with what it did cost. keeping whenOpened with stage, the listed stage in which the record counts as opened, keeps what its lines need and what each part costs at that moment; the record page then shows planned, actual and the difference, only to people who may see what items cost. keeping no takes it off. It does not count hours or overhead, posts nothing and adds no permission.',
    examples: [
      {
        kind: 'declareCostPlan',
        entity: 'northstar.app:entity.custom_example',
        keeping: 'whenOpened',
        stage: 'northstar.app:state.custom_example_open',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `Planned cost of “${label}”`,
    fields: [
      {
        name: 'keeping',
        label: 'Planned and actual cost',
        control: 'select',
        required: true,
        options: (offer) => [
          {
            value: 'whenOpened',
            label: 'Keep the planned cost when it is opened',
          },
          ...((offer as CostPlanOffer).opened === null
            ? []
            : [{ value: 'no', label: 'No longer keep it' }]),
        ],
      },
      {
        name: 'stage',
        label: 'It is opened when it moves to',
        control: 'select',
        options: (offer) => (offer as CostPlanOffer).stages,
      },
    ],
    offerInput: (offer) => ({ entity: (offer as CostPlanOffer).entityId }),
    offerLabel: (offer) => {
      const { label, opened } = offer as CostPlanOffer;
      return `${label}${opened === null ? '' : ' (kept now)'}`;
    },
    listed: true,
  },
});
