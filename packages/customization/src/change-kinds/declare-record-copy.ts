import { z } from 'zod';
import {
  bindRecordCopies,
  COPY_STARTS,
  everyCopyChoice,
  MAX_COPIED_PARTS,
  RECORD_COPY_NAME,
  recordCopiesOf,
  type CopyChoices,
  type CopyStarts,
  type RecordCopy,
} from '../../../canonical-model/src/record-copy.js';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import { applyRecordCopy } from '../apply/declare-record-copy.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** A record type that can be copied: one new copy, one that is there and may be
 * changed, or that one to take off. */
export interface RecordCopyOffer {
  readonly entityId: string;
  readonly label: string;
  readonly now?: RecordCopy;
  readonly off?: true;
  readonly parts: readonly (Choice & {
    /** The form cannot be saved without it, and nothing fills it in. */
    readonly needed?: true;
  })[];
  readonly back: readonly Choice[];
  readonly links: readonly Choice[];
  readonly texts: readonly Choice[];
}

/** The persisted member. */
export const RecordCopyPatch = z.strictObject({
  kind: z.literal('declareRecordCopy'),
  entity: draftId,
  /** The copy that is changed or taken off; a new one has none. */
  copy: draftId.optional(),
  off: z.literal(true).optional(),
  name: z.string().trim().min(1).max(RECORD_COPY_NAME).optional(),
  along: z.array(draftId).max(MAX_COPIED_PARTS).optional(),
  starts: z.enum(COPY_STARTS).optional(),
  backLink: draftId.optional(),
  asksLink: draftId.optional(),
  asksField: draftId.optional(),
  /** Written when the change is drafted, never by its author: the button it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});

type Row = Record<string, unknown>;

const offered = (offer: unknown) => offer as RecordCopyOffer;

const offerOf = ({
  entityId,
  label,
  kinds,
}: CopyChoices & { readonly entityId: string }): RecordCopyOffer => {
  const own = kinds[0]!.parts;
  const named = ({ id, label: name }: { id: string; label: string }) => ({
    value: id,
    label: name,
  });
  return {
    entityId,
    label,
    parts: kinds.flatMap((kind) =>
      kind.parts
        .filter(({ never }) => !never)
        .map((part) => ({
          value: part.id,
          label:
            kind.relationId === null
              ? part.label
              : `${kind.label}: ${part.label}`,
          ...(part.required && !part.starts && { needed: true as const }),
        })),
    ),
    back: own
      .filter((part) => part.linkTo === entityId && !part.never)
      .map(named),
    links: own
      .filter((part) => part.linkTo !== undefined && !part.never)
      .map(named),
    texts: own
      .filter((part) => part.text && part.never !== 'system')
      .map(named),
  };
};

export function recordCopyOffers(
  definition: Readonly<Record<string, unknown>>,
): RecordCopyOffer[] {
  const copies = recordCopiesOf(definition);
  return everyCopyChoice(definition)
    .map(offerOf)
    .sort((left, right) => left.label.localeCompare(right.label))
    .flatMap((offer) => {
      if (!offer.parts.length) return [];
      const own = copies.filter((one) => one.entityId === offer.entityId);
      return [
        offer,
        ...own.flatMap((now) => [
          { ...offer, now },
          { ...offer, now, off: true as const },
        ]),
      ];
    });
}

const STARTS: Readonly<Record<CopyStarts, string>> = {
  asTheyWere: 'As they were on the first one',
  asToday: 'As they are today',
};

const labelOf = (def: Readonly<Row>, id: string) =>
  String(
    ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
      ?.label ?? id,
  );
const quoted = (names: readonly string[]) =>
  names.map((name) => `“${name}”`).join(', ');

/** What the approver reads for each copy that comes, changes or goes. */
export function recordCopySentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const before = new Map(recordCopiesOf(from).map((one) => [one.id, one]));
  const after = recordCopiesOf(to);
  const plain = (one: RecordCopy | undefined) =>
    one && JSON.stringify({ ...one, along: [...one.along].sort() });
  const changed = after.filter(
    (one) => plain(before.get(one.id)) !== plain(one),
  );
  const bound = changed.length
    ? bindRecordCopies({ ...to, recordCopies: changed })
    : [];
  return [
    ...bound.map((one) => {
      const type = labelOf(to, one.entityId);
      const name = (id: string) => one.labels[id] ?? id;
      const along = one.kinds.map(({ relationId, label, fields, links }) => {
        const names = quoted(
          [...fields, ...links.map((link) => link.relationId)].map(name),
        );
        return relationId === null
          ? names || 'nothing of the record itself'
          : `of each of its lines “${label}”: ${names}`;
      });
      return [
        `“${one.label}” makes a new “${type}” from one that is there, with its lines, in one press, after the person has read it. Along go ${along.join('; ')}.`,
        one.anew.length ? `These start anew: ${quoted(one.anew)}.` : '',
        one.without.length
          ? `Lines that stay behind: ${quoted(one.without)}.`
          : '',
        one.starts === 'asToday'
          ? 'Prices and other values your setup fills in are asked anew, and what differs is shown first.'
          : 'Prices and other values stay as they were, and what your setup says today is shown beside them.',
        one.backLink
          ? `“${name(one.backLink)}” names the one it was made from.`
          : '',
        one.asksLink || one.asksField
          ? `The person may say ${quoted([one.asksLink, one.asksField].flatMap((id) => (id ? [name(id)] : [])))}.`
          : '',
        `Whoever may add a “${type}” may do it, and copies only what they may see. Nothing is posted, signed, paid or sent, and the first one is not changed.`,
      ]
        .filter(Boolean)
        .join(' ');
    }),
    ...[...before.values()]
      .filter((one) => !after.some(({ id }) => id === one.id))
      .map(
        (one) =>
          `“${labelOf(from, one.entityId)}” no longer has the copy “${one.label}”. Records that were made with it stay.`,
      ),
  ];
}

const choose = (choices: readonly Choice[]) =>
  choices.map(({ value, label }) => ({ value, label }));
const isSet = (offer: unknown) => !offered(offer).off;

/** COPY-RECORD-1 descriptor: one schema for the form and the drafter. */
export const recordCopyKind = defineChangeKind({
  kind: 'declareRecordCopy',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_RECORD_COPY_INVALID',
    repairable: true,
    rules: [
      'declareRecordCopy names a listed record type. A new copy has name, along (listed parts) and starts, and no copy; copy names a listed one to change, with all of it again, or to take off with off true alone. Parts marked needed go along, or are asksField or asksLink. backLink is a listed back link, and neither goes along nor is asked for. Two copies of one type need two names.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'recordCopyOffers', offers: recordCopyOffers },
  brings: ({ entity, off }) =>
    off ? null : { entityId: entity, acts: [{ action: 'copyRecord' }] },
  apply: (authored, patch) => applyRecordCopy(authored, patch),
  drafter: {
    input: RecordCopyPatch.omit({ buttons: true }),
    guidance:
      'Let people make a new record from one that is there, with its lines, in one press: the next version of a list, a quote again for another customer, last year’s plan. along: which fields and links of the record and of its lines go along; a kind of lines with none of them stays behind. starts asToday when prices must be of today, asTheyWere when they must stay. backLink: the link that names the first one; if the type has no link to itself, add one first (addLink). asksLink: the link the person fills in, such as the customer. asksField: a text they fill in, such as the name. Numbers, stages, days and unique codes are not listed: they start anew. It changes no record and gives no permission. You cannot make the copy yourself; tell the person where to press.',
    examples: [
      {
        kind: 'declareRecordCopy',
        entity: 'northstar.app:entity.custom_example',
        name: 'New version',
        along: [
          'northstar.app:field.custom_example_name',
          'northstar.app:field.custom_example_lines_quantity',
        ],
        starts: 'asToday',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => (label ? `Make a copy: “${label}”` : 'Make a copy'),
    fields: [
      {
        name: 'name',
        label: 'What this copy is called',
        control: 'text',
        required: true,
        maxLength: RECORD_COPY_NAME,
        now: (offer) => offered(offer).now?.label ?? '',
        shown: isSet,
      },
      {
        name: 'along',
        label: 'What goes along',
        control: 'checkboxes',
        shown: isSet,
        options: (offer) =>
          offered(offer).parts.map(({ value, label, needed }) => ({
            value,
            label: needed ? `${label} (needed)` : label,
          })),
        chosen: (offer) =>
          offered(offer).now?.along ??
          offered(offer).parts.map(({ value }) => value),
      },
      {
        name: 'starts',
        label: 'Prices and other values your setup fills in',
        control: 'select',
        required: true,
        options: () =>
          COPY_STARTS.map((value) => ({ value, label: STARTS[value] })),
        now: (offer) => offered(offer).now?.starts ?? '',
        shown: isSet,
      },
      {
        name: 'backLink',
        label: 'The new one names the first one in (optional)',
        control: 'select',
        shown: isSet,
        options: (offer) => choose(offered(offer).back),
        now: (offer) => offered(offer).now?.backLink ?? '',
      },
      {
        name: 'asksLink',
        label: 'Ask for this link (optional)',
        control: 'select',
        shown: isSet,
        options: (offer) => choose(offered(offer).links),
        now: (offer) => offered(offer).now?.asksLink ?? '',
      },
      {
        name: 'asksField',
        label: 'Ask for this text (optional)',
        control: 'select',
        shown: isSet,
        options: (offer) => choose(offered(offer).texts),
        now: (offer) => offered(offer).now?.asksField ?? '',
      },
    ],
    offerInput: (offer) => ({
      entity: offered(offer).entityId,
      ...(offered(offer).now && { copy: offered(offer).now!.id }),
      ...(offered(offer).off && { off: true }),
    }),
    offerLabel: (offer) => {
      const { label, now, off } = offered(offer);
      return !now
        ? `${label}: a new copy`
        : `${label}: ${off ? 'take off' : 'change'} “${now.label}”`;
    },
    listed: true,
  },
});
