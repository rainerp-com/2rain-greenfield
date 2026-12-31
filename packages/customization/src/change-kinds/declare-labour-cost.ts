import { z } from 'zod';
import {
  MOST_RATE_ASKS,
  rateAskKey,
  rateAsksOf,
} from '../../../canonical-model/src/rate-asks.js';
import {
  applyLabourCost,
  hasLabourCost,
  labourCostHosts,
  labourCostPeople,
  labourCostWork,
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
  /** MADE-COST-1: what a rate may be for, beside a person: the fields and links
   * of the type, and (`link/field`) those of a record it links to. */
  readonly work: readonly { readonly id: string; readonly label: string }[];
  /** Which of them are chosen now; absent while only a person has a rate. */
  readonly by?: readonly string[];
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
  /** MADE-COST-1: a rate may also be for work, with or without a person. */
  forWork: z.literal('yes').optional(),
  /** What it may then say of the hour, from the listed `work`: an ID, or two
   * joined by a slash for a field one link away. */
  by: z.array(z.string().min(1).max(361)).max(MOST_RATE_ASKS).optional(),
});

export function labourCostOffers(
  definition: Readonly<Record<string, unknown>>,
): LabourCostOffer[] {
  const people = labourCostPeople(definition)
    .map((e) => ({ entityId: String(e.entityId), label: String(e.label) }))
    .sort((left, right) => left.label.localeCompare(right.label));
  return labourCostHosts(definition)
    .map((entity) => {
      const by = rateAsksOf(definition, String(entity.entityId));
      return {
        entityId: String(entity.entityId),
        label: String(entity.label),
        declared: hasLabourCost(definition, String(entity.entityId)),
        people,
        work: labourCostWork(definition, String(entity.entityId)).map(
          ({ id, label }) => ({ id, label }),
        ),
        ...(by && { by: by.map(rateAskKey) }),
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const labourCostKind = defineChangeKind({
  kind: 'declareLabourCost',
  upgrade: true,
  takenOff: { holds: ['right', 'money'] },
  refusal: {
    code: 'CUSTOMIZE_LABOUR_COST_INVALID',
    repairable: false,
    rules: [
      'Choose a record type you built that records time (Time entries) and is a cost object, and the record type its people are (the worker each sign-in is linked to). It is refused when the record type is not listed, has pay rates already and nothing about them changes, its page already shows the most actions, or the person record type is not listed. `by` takes at most 3 of its listed `work`, and stands only beside forWork "yes".',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'labourCostOffers', offers: labourCostOffers },
  apply: (authored, patch) => applyLabourCost(authored, patch),
  drafter: {
    input: LabourCostPatch,
    guidance:
      'Use declareLabourCost when an owner wants clocked time on a record type valued at pay rates (labour cost on a job, an order or a project). It adds "Add a pay rate" to the record page (person, from date, rate per hour, currency) and two permissions given by name only: "See <Type> pay rates" and "Add <Type> pay rates". No role with all permissions receives them; the owner holds them and a role holds them only when it names them. Rates are dated lines: a new rate never changes time before its date. The record\'s Profit and loss then shows Labour (not posted) and Margin after labour only to people who may see the rate of every time entry on it; the posted margin is unchanged. A holder of the see permission also gets a Pay rates list on the record page (person, from date, rate, who added it, which is in force). `worker` is always the record type sign-ins are linked to, as listed. It posts nothing to the ledger and runs no payroll. forWork "yes" when a rate is for work and not only for a person ("welding costs 40, helping 25", "an hour here costs 55 whoever does it"): the person may then be left out, and `by` lists up to 3 of the listed `work` a rate can name, a field of the type, a record it links to, or a field of that record (copy the listed ID whole, also one with a slash). For each hour the rate that names most of it counts, then the one that names the person, then the latest; a rate as close as one that is there is refused when it is added. A type that has pay rates already is listed too: the change then states what its rates may name from now on; rates written before stay.',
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
      {
        name: 'forWork',
        label:
          'A rate may also be for work, whoever does it. Without this every rate names a person.',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes' }],
        now: (offer) => ((offer as LabourCostOffer).by ? 'yes' : ''),
      },
      {
        name: 'by',
        label: `What such a rate may name, at most ${String(MOST_RATE_ASKS)}. For each hour the rate that names most of it counts.`,
        control: 'checkboxes',
        options: (offer) =>
          (offer as LabourCostOffer).work.map(({ id, label }) => ({
            value: id,
            label,
          })),
        chosen: (offer) => (offer as LabourCostOffer).by ?? [],
        shown: (offer) => (offer as LabourCostOffer).work.length > 0,
      },
    ],
    offerInput: (offer) => ({ entity: (offer as LabourCostOffer).entityId }),
    offerLabel: (offer) => {
      const { label, declared } = offer as LabourCostOffer;
      return declared ? `${label} (what its rates may name)` : label;
    },
  },
});
