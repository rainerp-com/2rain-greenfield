import { z } from 'zod';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import type { GatheredLine } from '../../../canonical-model/src/gathered-cost.js';
import {
  applyCostLines,
  costLineHosts,
  HOURS_LABEL,
} from '../apply/declare-cost-lines.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly id: string;
  readonly label: string;
}
/** A record type whose goods go into stock at what they cost. */
export interface CostLinesOffer {
  readonly entityId: string;
  readonly label: string;
  /** People clock on it and a cost rate may be for work. */
  readonly hours: boolean;
  readonly numbers: readonly Choice[];
  readonly now: readonly GatheredLine[];
}

const name = z.string().trim().min(1).max(60);
const PERCENT_OF = ['parts', 'hours', 'perHour'] as const;
export const CostLinesPatch = z.strictObject({
  kind: z.literal('declareCostLines'),
  entity: draftId,
  hours: z.literal('yes').optional(),
  /** What the company calls those hours; without it, "Hours". */
  hoursLabel: name.optional(),
  /** What an amount for each hour is called, for example overhead. */
  perHour: name.optional(),
  percent: name.optional(),
  percentOf: z.array(z.enum(PERCENT_OF)).max(3).optional(),
  fields: z.array(draftId).max(5).optional(),
  /** Written when the change is drafted, never by its author: the buttons it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
type CostLinesPatch = z.infer<typeof CostLinesPatch>;

export const costLinesOffers = (
  definition: Readonly<Record<string, unknown>>,
): CostLinesOffer[] => costLineHosts(definition);

const of = (offer: unknown) => offer as CostLinesOffer;
const lineOf = (offer: unknown, kind: GatheredLine['kind']) =>
  of(offer).now.find((one) => one.kind === kind);

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const costLinesKind = defineChangeKind({
  kind: 'declareCostLines',
  upgrade: true,
  takenOff: { holds: ['money'] },
  refusal: {
    code: 'CUSTOMIZE_COST_LINES_INVALID',
    repairable: true,
    rules: [
      'declareCostLines names a listed record type and states every cost beside parts and bills that goes into what it makes; what is left out is taken off, and it is refused when it changes nothing or names none. hours and perHour only where the type is listed with hours true. hoursLabel only with hours. percent and percentOf stand together. fields takes the listed numbers.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'costLinesOffers', offers: costLinesOffers },
  brings: (patch: CostLinesPatch) => ({
    entityId: patch.entity,
    acts: [
      { action: 'chooseCosts' as const },
      { action: 'costsWait' as const },
      { action: 'costsBack' as const },
    ],
  }),
  apply: applyCostLines,
  drafter: {
    input: CostLinesPatch.omit({ buttons: true }),
    guidance:
      'Use declareCostLines when what a record type makes should cost more than its parts and bills. They say: "our own hours belong in the cost of what we build", "add 15 an hour for the shop", "add 10 % for small material", "add the amount in this field". hours "yes" takes the hours clocked on the record at the cost rate of their work; rates that name a person never go into the books, so rates for work must be allowed first (declareLabourCost with forWork). hoursLabel is what the company calls those hours, when it has its own word for them. perHour is the name of an amount for each of those hours, percent the name of a percentage and percentOf what it is taken of. fields are numbers of the record, which a formula or a calculation of the company may fill. It names no account and no amount: on a record’s page somebody who sets the company’s stock accounts then chooses, from a day on, which line this company uses, the account each one leaves, how much an hour or how many percent, and an account the cost waits on while something is being made. Until then nothing changes. It gives nobody a right and posts nothing.',
    examples: [
      {
        kind: 'declareCostLines',
        entity: 'northstar.app:entity.custom_example',
        hours: 'yes',
        perHour: 'Overhead',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label
        ? `What goes into the cost of “${label}”`
        : 'What goes into its cost',
    fields: [
      {
        name: 'hours',
        label:
          'The hours clocked on it, at the cost rate of their work. A rate that names a person never goes into the books.',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes' }],
        now: (offer) => (lineOf(offer, 'hours') ? 'yes' : ''),
        shown: (offer) => of(offer).hours,
      },
      {
        name: 'hoursLabel',
        label:
          'What do you call those hours, for example Shop time? Left empty: Hours.',
        control: 'text',
        maxLength: 60,
        now: (offer) => {
          const label = lineOf(offer, 'hours')?.label ?? '';
          return label === HOURS_LABEL ? '' : label;
        },
        shown: (offer) => of(offer).hours,
      },
      {
        name: 'perHour',
        label:
          'So much for each of those hours. What do you call it, for example Overhead? Each company says how much.',
        control: 'text',
        maxLength: 60,
        now: (offer) => lineOf(offer, 'perHour')?.label ?? '',
        shown: (offer) => of(offer).hours,
      },
      {
        name: 'percent',
        label:
          'A percentage. What do you call it, for example Small material? Each company says how much.',
        control: 'text',
        maxLength: 60,
        now: (offer) => lineOf(offer, 'percent')?.label ?? '',
      },
      {
        name: 'percentOf',
        label: 'A percentage of',
        control: 'checkboxes',
        options: (offer) => [
          { value: 'parts', label: 'Parts and bills' },
          ...(of(offer).hours
            ? [
                { value: 'hours', label: 'Hours' },
                { value: 'perHour', label: 'The amount for each hour' },
              ]
            : []),
        ],
        chosen: (offer) => {
          const now = lineOf(offer, 'percent');
          return now?.kind === 'percent'
            ? now.of.map((id) =>
                id === 'parts'
                  ? 'parts'
                  : id.endsWith('_per_hour')
                    ? 'perHour'
                    : 'hours',
              )
            : [];
        },
      },
      {
        name: 'fields',
        label:
          'Amounts of the record itself, typed or worked out by a formula or a calculation of yours',
        control: 'checkboxes',
        options: (offer) =>
          of(offer).numbers.map(({ id, label }) => ({ value: id, label })),
        chosen: (offer) =>
          of(offer).now.flatMap((one) =>
            one.kind === 'field' ? [one.fieldId] : [],
          ),
        shown: (offer) => of(offer).numbers.length > 0,
      },
    ],
    offerInput: (offer) => ({ entity: of(offer).entityId }),
    offerLabel: (offer) => {
      const { label, now } = of(offer);
      return now.length ? `${label} (more than parts and bills now)` : label;
    },
    listed: true,
  },
});
