import { z } from 'zod';
import {
  erasingAfterLabel,
  erasingChoices,
  erasingDates,
  erasingPartKey,
  erasingsOf,
  erasingStagesOf,
  erasingTypes,
  MAX_ERASING_PARTS,
  type Erasing,
} from '../../../canonical-model/src/erasing.js';
import { applyErasing } from '../apply/declare-erasing.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** A record type: a new rule for it, or one that stands. */
export interface ErasingOffer {
  readonly entityId: string;
  readonly label: string;
  readonly parts: readonly Choice[];
  readonly files: readonly Choice[];
  readonly after: readonly Choice[];
  /** None: the type has no stages. */
  readonly stages: readonly Choice[];
  readonly now?: {
    readonly rule: string;
    readonly title: string;
    readonly parts: readonly string[];
    readonly noProof: readonly string[];
    readonly after: string;
    readonly days: string;
    readonly atLeast: string;
    readonly stages: readonly string[];
  };
}
export const EVERY_STAGE = 'every';

const days = z.string().regex(/^[1-9]\d{0,4}$/u);
/**
 * OUTSIDE-1, E. The persisted member, and the drafter's input as it is: all of
 * one rule. `rule` names one that stands; without parts it is taken off.
 */
export const ErasingPatch = z.strictObject({
  kind: z.literal('declareErasing'),
  entity: draftId,
  /** The rule that is changed or taken off; left out for a new one. */
  rule: draftId.optional(),
  title: z.string().trim().min(1).max(80).optional(),
  /** What goes, each a listed value. */
  parts: z.array(z.string().min(1).max(400)).max(MAX_ERASING_PARTS),
  /** Of the files among them: those that are no proof for the books. */
  noProof: z
    .array(z.string().min(1).max(400))
    .max(MAX_ERASING_PARTS)
    .optional(),
  /** The days count from this, a listed value. */
  after: z.string().min(1).max(400).optional(),
  days: days.optional(),
  atLeast: days.optional(),
  /** Listed stages, or "every". */
  stages: z.array(z.string().min(1).max(400)).max(64).optional(),
});

const afterWord = ({ after }: Pick<Erasing, 'after'>) =>
  after.kind === 'stage'
    ? `stage ${after.stateId}`
    : after.kind === 'date'
      ? `date ${after.fieldId}`
      : after.kind;

export function erasingOffers(
  definition: Readonly<Record<string, unknown>>,
): ErasingOffer[] {
  return erasingTypes(definition).flatMap(({ id: entityId, label }) => {
    const stages = erasingStagesOf(definition, entityId);
    const parts = erasingChoices(definition, entityId);
    const said = (after: Erasing['after']) =>
      `After ${erasingAfterLabel(definition, { entityId, after } as Erasing)}`;
    const base = {
      entityId,
      label,
      parts: parts.map(({ value, label: name }) => ({ value, label: name })),
      files: parts
        .filter(({ part }) => part.kind === 'files')
        .map(({ value, label: name }) => ({ value, label: name })),
      after: (
        [
          { kind: 'made' },
          { kind: 'changed' },
          ...(stages?.states ?? []).map(({ id }) => ({
            kind: 'stage' as const,
            stateId: id,
          })),
          ...erasingDates(definition, entityId).map(({ id }) => ({
            kind: 'date' as const,
            fieldId: id,
          })),
        ] satisfies Erasing['after'][]
      ).map((after) => ({ value: afterWord({ after }), label: said(after) })),
      stages: stages
        ? [
            { value: EVERY_STAGE, label: 'In every stage' },
            ...stages.states.map(({ id, label: name }) => ({
              value: id,
              label: name,
            })),
          ]
        : [],
    };
    return [
      base,
      ...erasingsOf(definition)
        .filter((one) => one.entityId === entityId)
        .map((one) => ({
          ...base,
          now: {
            rule: one.erasingId,
            title: one.title,
            parts: one.parts.map(erasingPartKey),
            noProof: one.parts
              .filter((part) => part.kind === 'files' && part.noProof)
              .map(erasingPartKey),
            after: afterWord(one),
            days: String(one.days),
            atLeast: one.atLeast === undefined ? '' : String(one.atLeast),
            stages:
              one.stages?.kind === 'named'
                ? one.stages.stateIds
                : one.stages
                  ? [EVERY_STAGE]
                  : [],
          },
        })),
    ];
  });
}

const now = (offer: unknown) => (offer as ErasingOffer).now;

export const erasingKind = defineChangeKind({
  kind: 'declareErasing',
  upgrade: true,
  // What nobody may keep longer goes by it.
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_ERASING_INVALID',
    repairable: true,
    rules: [
      'declareErasing states a whole rule: its title, what goes (parts, listed values), after what the days count (after, one listed value), days, and for a type with stages the listed stages or "every". noProof lists files among the parts that are no proof for the books. atLeast is a time the company must keep the record. rule names one that stands; left out it is a new one; rule without parts takes it off. Amounts, quantities, numbers, stages and links are never offered. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'erasingOffers', offers: erasingOffers },
  apply: applyErasing,
  drafter: {
    input: ErasingPatch,
    guidance:
      'Use declareErasing when words or files of a record should go after a time. That is "forget requests nobody answered after 180 days" or "delete the photo of the identity paper after 30 days". Name only what the person named. Ask in which stages when they did not say; never choose "every" for them. Files that a bill may rest on get noProof only when the person says that they are no proof for the books. Give no legal advice on how long something must be kept. Say that nothing is erased by this change: an owner signs the rule on its own page, and this version only lists what would go.',
    examples: [
      {
        kind: 'declareErasing',
        entity: 'northstar.app:entity.custom_example',
        title: 'Old requests',
        parts: ['field northstar.app:field.custom_example_phone'],
        after: 'changed',
        days: '180',
        stages: ['northstar.app:state.custom_example_declined'],
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `How long it is kept: “${label}”`,
    fields: [
      {
        name: 'title',
        label: 'Name of the rule',
        control: 'text',
        maxLength: 80,
        now: (offer) => now(offer)?.title ?? '',
      },
      {
        name: 'parts',
        label: 'What goes (nothing ticked takes the rule off)',
        control: 'checkboxes',
        options: (offer) => (offer as ErasingOffer).parts,
        chosen: (offer) => now(offer)?.parts ?? [],
      },
      {
        name: 'noProof',
        label:
          'Not a proof for the books: goes also after a bill was issued. Without this tick it stays for good once a bill was issued',
        control: 'checkboxes',
        options: (offer) => (offer as ErasingOffer).files,
        chosen: (offer) => now(offer)?.noProof ?? [],
        shown: (offer) => (offer as ErasingOffer).files.length > 0,
      },
      {
        name: 'after',
        label: 'The days count',
        control: 'select',
        options: (offer) => (offer as ErasingOffer).after,
        chosen: (offer) => {
          const word = now(offer)?.after;
          return word === undefined ? [] : [word];
        },
      },
      {
        name: 'days',
        label: 'How many days after that',
        control: 'text',
        maxLength: 5,
        now: (offer) => now(offer)?.days ?? '',
      },
      {
        name: 'atLeast',
        label:
          'Keep the record at least so many days after its last change (empty: no such time). How long the law asks, ask your own adviser',
        control: 'text',
        maxLength: 5,
        now: (offer) => now(offer)?.atLeast ?? '',
      },
      {
        name: 'stages',
        label: 'Only in these stages, or in every stage',
        control: 'checkboxes',
        options: (offer) => (offer as ErasingOffer).stages,
        chosen: (offer) => now(offer)?.stages ?? [],
        shown: (offer) => (offer as ErasingOffer).stages.length > 0,
      },
    ],
    offerInput: (offer) => {
      const rule = now(offer)?.rule;
      return {
        entity: (offer as ErasingOffer).entityId,
        ...(rule && { rule }),
      };
    },
    offerLabel: (offer) => {
      const { label } = offer as ErasingOffer;
      const title = now(offer)?.title;
      return title ? `${label}, “${title}”: change` : `${label}: new rule`;
    },
    seeHref: (offer) => {
      const id = now(offer)?.rule;
      return id && `/?${new URLSearchParams({ kept: id }).toString()}`;
    },
    listed: true,
  },
});
