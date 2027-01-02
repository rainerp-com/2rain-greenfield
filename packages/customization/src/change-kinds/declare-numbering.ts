import { z } from 'zod';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import { applyNumbering } from '../apply/declare-numbering.js';
import {
  numberedBy,
  numberingOffers,
  type NumberingOffer,
} from '../own-numbering.js';
import { defineChangeKind } from './descriptor.js';
import { draftId, draftName } from './draft-ids.js';

export type { NumberingOffer } from '../own-numbering.js';

/**
 * NUMBER-OWN-1. The persisted member; the drafter input is all of it but the
 * count. The first number is written as it is shown: its zeros say how
 * many digits a number has.
 */
export const NumberingPatch = z.strictObject({
  kind: z.literal('declareNumbering'),
  entity: draftId,
  /** A text field the type has; or `label`, a new field; neither: "Number". */
  numberField: draftId.optional(),
  label: draftName.optional(),
  prefix: z
    .string()
    .regex(/^[A-Z][A-Z0-9]{0,7}$/u, 'Use 1 to 8 capital letters or digits.')
    .refine((prefix) => prefix !== 'V', 'V is used by the platform itself.')
    .optional(),
  start: z
    .string()
    .regex(/^\d{1,9}$/u)
    .optional(),
  /** SMALL-GAPS-275: listed actions that give the number; none, the first
   * save does. */
  onMoves: z.array(draftId).max(8).optional(),
  /** Records that are there already and have no number. */
  earlier: z.enum(['keep', 'inOrder']).optional(),
  /** The number becomes what a record is called by. */
  name: z.literal('yes').optional(),
  remove: z.literal('yes').optional(),
  /** Written when the change is drafted, never by its author: how many values
   * stand in the field in another form, for whoever approves it. */
  notCounted: z.int().min(1).optional(),
  /** Written when the change is drafted, never by its author: the buttons it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
const NumberingDraft = NumberingPatch.omit({
  notCounted: true,
  buttons: true,
});

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const numberingKind = defineChangeKind({
  kind: 'declareNumbering',
  upgrade: true,
  takenOff: {
    holds: ['check'],
    fills: ({ numberField }) => (numberField ? [numberField] : []),
    // The numbers that were given stay on the records, in their own field.
    ends: (patch, design) => {
      const field = patch.remove ? undefined : numberedBy(patch, design);
      return field
        ? {
            kind: 'declareNumbering',
            entity: patch.entity,
            numberField: field,
            remove: 'yes',
          }
        : null;
    },
  },
  refusal: {
    code: 'CUSTOMIZE_NUMBERING_INVALID',
    repairable: true,
    rules: [
      'declareNumbering names a listed record type you built: not lines, not a type that gets its number when it is issued, not a slip the platform makes. Give prefix (capital letters or digits, first a letter, not V alone) and start (1 or higher, written with its zeros). The number stands in one listed text field that nothing else fills, or in a new field with a label the type does not use yet, never both. One type has one number at its first save and one given by actions (onMoves, listed actions), with other letters; naming one again changes prefix, start and the actions only. onMoves goes without name and with earlier left out or "keep". name "yes" on a new field needs earlier "inOrder". remove "yes" is refused when the type is not numbered. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'numberingOffers', offers: numberingOffers },
  brings: (patch) => ({
    entityId: patch.entity,
    acts: [{ action: 'giveNumbers' }],
  }),
  apply: applyNumbering,
  drafter: {
    input: NumberingDraft,
    guidance:
      'Use declareNumbering when records of a type the owner built should number themselves ("jobs get J-0101, J-0102", "number the agreements"). prefix is the letters before the dash, start the first number as it is shown: "0101" gives J-0101. A record gets its number once, at its first save; nobody types or changes it. Each company counts on its own. numberField: a listed text field people typed the number in until now; its typed numbers stay. Otherwise leave numberField out and give label for a new field, for example "Job number". earlier says what records from before may get: "inOrder" adds a press “Give numbers” to their list, which gives those without a number one each, the oldest first, after the highest there is; "keep" leaves them without. The first number must be above every number with those letters that is there already. Ask the owner if they did not say and records may exist. name "yes" calls the records by the number on pages, in lists and in links. remove "yes" alone takes numbering off and keeps every number. It cannot number lines, invoices or payments, put a year or a place in the number. onMoves with the IDs of listed actions of that type gives a second number ("the contract gets C-0001 when it is agreed"): each time one of them is made the record gets the next number, going back keeps it. With two numbers, remove needs numberField. Publishing adds no permissions.',
    examples: [
      {
        kind: 'declareNumbering',
        entity: 'northstar.app:entity.custom_example',
        label: 'Example number',
        prefix: 'EX',
        start: '0101',
        earlier: 'inOrder',
        name: 'yes',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `Number by itself “${label}”`,
    fields: [
      {
        name: 'prefix',
        label: 'Letters before the number, for example J',
        control: 'text',
        maxLength: 8,
      },
      {
        name: 'start',
        label: 'First number, with its zeros, for example 0101 for J-0101',
        control: 'text',
        maxLength: 9,
      },
      {
        name: 'numberField',
        label:
          'The field it stands in (people typed it until now; what they typed stays)',
        control: 'select',
        options: (offer) => (offer as NumberingOffer).fields,
      },
      {
        name: 'label',
        label: 'or a new field with this name, for example Job number',
        control: 'text',
        maxLength: 80,
      },
      {
        name: 'onMoves',
        label:
          'Give it when one of these actions is made, each time (none ticked: once, when the record is first saved). A record can have one number of each kind.',
        control: 'checkboxes',
        options: (offer) => (offer as NumberingOffer).moves ?? [],
      },
      {
        name: 'earlier',
        label: 'Records that are there already and have no number',
        control: 'select',
        options: () => [
          { value: 'keep', label: 'Stay without one' },
          {
            value: 'inOrder',
            label: 'Get one by a press on their list, oldest first',
          },
        ],
      },
      {
        name: 'name',
        label: 'Call the records by their number',
        control: 'select',
        options: () => [
          { value: 'yes', label: 'Yes, on pages, in lists and in links' },
        ],
      },
      {
        name: 'remove',
        label: 'Stop numbering instead (every number given stays)',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, stop' }],
      },
    ],
    offerInput: (offer) => ({ entity: (offer as NumberingOffer).entityId }),
    offerLabel: (offer) => {
      const { label, now } = offer as NumberingOffer;
      return now ? `${label} (now: ${now})` : label;
    },
    listed: true,
  },
});
