import { z } from 'zod';
import {
  applyLabourCost,
  hasLabourCost,
  labourCostHosts,
  labourCostPeople,
} from '../apply/declare-labour-cost.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type that records time and is a cost object, and who can be its people. */
export interface LabourCostOffer {
  readonly entityId: string;
  readonly label: string;
  /** True when it already has pay rates. */
  readonly declared: boolean;
  readonly people: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
}

/**
 * LABOUR-COST-2. The persisted member, and the drafter input (the model
 * emits it as is): `entity` is the record type with clocked time, `worker`
 * the record type its people are (the worker a sign-in is linked to).
 */
export const LabourCostPatch = z.strictObject({
  kind: z.literal('declareLabourCost'),
  entity: draftId,
  worker: draftId,
});

export function labourCostOffers(
  definition: Readonly<Record<string, unknown>>,
): LabourCostOffer[] {
  const people = labourCostPeople(definition)
    .map((e) => ({ entityId: String(e.entityId), label: String(e.label) }))
    .sort((left, right) => left.label.localeCompare(right.label));
  return labourCostHosts(definition)
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
      declared: hasLabourCost(definition, String(entity.entityId)),
      people,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const labourCostKind = defineChangeKind({
  kind: 'declareLabourCost',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_LABOUR_COST_INVALID',
    repairable: false,
    rules: [
      'Choose a record type you built that records time (Time entries) and is a cost object, and the record type its people are (the worker each sign-in is linked to). It is refused when the record type is not listed, already has pay rates, its page already shows the most actions, or the person record type is not listed.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'labourCostOffers', offers: labourCostOffers },
  apply: (authored, patch, context) =>
    applyLabourCost(authored, patch, context.previous),
  drafter: {
    input: LabourCostPatch,
    guidance:
      'Use declareLabourCost when an owner wants clocked time on a record type valued at pay rates (labour cost on a job, an order or a project). It adds "Add a pay rate" to the record page (person, from date, rate per hour, currency) and two permissions given by name only: "See <Type> pay rates" and "Add <Type> pay rates". No role with all permissions receives them; the owner holds them and a role holds them only when it names them. Rates are dated lines: a new rate never changes time before its date. The record\'s Profit and loss then shows Labour (not posted) and Margin after labour only to people who may see the rate of every time entry on it; the posted margin is unchanged. A holder of the see permission also gets a Pay rates list on the record page (person, from date, rate, who added it, which is in force). `worker` is always the record type sign-ins are linked to, as listed. It posts nothing to the ledger and runs no payroll.',
    examples: [
      {
        kind: 'declareLabourCost',
        entity: 'northstar.app:entity.custom_example',
        worker: 'northstar.app:entity.party',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `Pay rates and labour cost on “${label}”`,
    fields: [
      {
        name: 'worker',
        label: 'People are (the record type sign-ins are linked to)',
        control: 'select',
        required: true,
        options: (offer) =>
          (offer as LabourCostOffer).people.map((p) => ({
            value: p.entityId,
            label: p.label,
          })),
      },
    ],
    offerInput: (offer) => ({ entity: (offer as LabourCostOffer).entityId }),
    offerLabel: (offer) => (offer as LabourCostOffer).label,
  },
});
