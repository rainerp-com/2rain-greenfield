import { z } from 'zod';
import {
  besideFields,
  besideLinks,
  MAX_NEW_BESIDE_NAMES,
  newBesideOf,
  type BesideChoice,
  type BesideLink,
  type NewBeside,
} from '../../../canonical-model/src/new-beside.js';
import { applyNewBeside } from '../apply/declare-new-beside.js';
import { linkNames } from '../starting-value-offers.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

const PLACES = ['everywhere', 'chosen', 'nowhere'] as const;
type Places = (typeof PLACES)[number];

/** A record type that other forms link to, and what may be said of it. */
export interface NewBesideOffer {
  readonly entityId: string;
  readonly label: string;
  /** What its form asks anyway. */
  readonly required: readonly string[];
  /** What it may ask beside that. */
  readonly fields: readonly BesideChoice[];
  readonly links: readonly BesideChoice[];
  readonly now: { readonly where: Places } & Pick<NewBeside, 'asks' | 'at'>;
}

const names = z.array(draftId).max(MAX_NEW_BESIDE_NAMES);
/** The persisted member (and the drafter input: the model emits it as is). It
 * says the whole of it for one type. */
export const NewBesidePatch = z.strictObject({
  kind: z.literal('declareNewBeside'),
  entity: draftId,
  where: z.enum(PLACES),
  /** Fields its small form asks beside the required ones. */
  asks: names.optional(),
  /** With `chosen`: the links it is offered at. */
  at: names.optional(),
});

type Row = Record<string, unknown>;
const live = (def: Readonly<Row>) =>
  ((def.entities ?? []) as readonly Row[]).filter(
    ({ lifecycle }) => lifecycle !== 'retired',
  );

/** What a person calls a link: the form it stands on, and its name there. */
function besideLinkNames(def: Readonly<Row>) {
  const linkName = linkNames(def);
  const types = new Map(
    live(def).map((one) => [String(one.entityId), String(one.label)]),
  );
  const fields = new Map(
    ((def.fields ?? []) as readonly Row[]).map((one) => [
      String(one.fieldId),
      String(one.label ?? one.fieldId),
    ]),
  );
  return ({ id, from, label }: BesideLink) =>
    `${types.get(from) ?? from}: ${fields.get(id) ?? label ?? linkName(id)}`;
}

export function newBesideOffers(definition: Readonly<Row>): NewBesideOffer[] {
  const said = new Map(
    newBesideOf(definition).map((one) => [one.entityId, one]),
  );
  const nameOf = besideLinkNames(definition);
  return live(definition)
    .flatMap((entity): NewBesideOffer[] => {
      const entityId = String(entity.entityId);
      const now = said.get(entityId);
      const fields = besideFields(definition, entityId) ?? [];
      const links = fields.length ? besideLinks(definition, entityId) : [];
      if (!links.length && !now) return [];
      return [
        {
          entityId,
          label: String(entity.label),
          required: fields.flatMap(({ required, label }) =>
            required ? [label] : [],
          ),
          fields: fields.flatMap(({ required, id, label }) =>
            required ? [] : [{ id, label }],
          ),
          links: links
            .map((link) => ({ id: link.id, label: nameOf(link) }))
            .sort((a, b) => a.label.localeCompare(b.label)),
          now: {
            where: now ? (now.at ? 'chosen' : 'everywhere') : 'nowhere',
            asks: now?.asks ?? [],
            ...(now?.at && { at: now.at }),
          },
        },
      ];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** What the approver reads for each type that can be added, or no longer. */
export function newBesideSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const [before, after] = [newBesideOf(from), newBesideOf(to)];
  const label = (id: string) =>
    String(
      [...live(to), ...live(from)].find((one) => one.entityId === id)?.label ??
        id,
    );
  const nameOf = besideLinkNames(to);
  const list = (all: readonly string[]) => all.map((x) => `“${x}”`).join(', ');
  return [
    ...after
      .filter((now) => {
        const was = before.find(({ entityId }) => entityId === now.entityId);
        return JSON.stringify(was) !== JSON.stringify(now);
      })
      .map(({ entityId, asks, at }) => {
        const fields = besideFields(to, entityId) ?? [];
        const links = besideLinks(to, entityId);
        const where = at
          ? `at ${list(links.flatMap((one) => (at.includes(one.id) ? [nameOf(one)] : [])))}`
          : 'at every link that leads to one, also one that is made later';
        const asked = fields.flatMap((one) =>
          one.required || asks.includes(one.id) ? [one.label] : [],
        );
        return `People who may add “${label(entityId)}” can do so from other forms, ${where}. The small form asks for ${list(asked)}; the rest is filled in on its own page. It is the form of the type itself, so its rules, numbers and starting values hold. The new record is saved at once as a record of its own, also when the other form is given up. Nobody gets a right by this.`;
      }),
    ...before
      .filter((was) => !after.some(({ entityId }) => entityId === was.entityId))
      .map(
        ({ entityId }) =>
          `“${label(entityId)}” can no longer be added from other forms. Records that were made there stay.`,
      ),
  ];
}

const of = (offer: unknown) => offer as NewBesideOffer;
const choices = (all: readonly BesideChoice[]) =>
  all.map(({ id, label }) => ({ value: id, label }));

/** NEW-BESIDE-1 descriptor: one schema for the form and the drafter. */
export const newBesideKind = defineChangeKind({
  kind: 'declareNewBeside',
  upgrade: true,
  takenOff: { holds: 'nothing' },
  refusal: {
    code: 'CUSTOMIZE_NEW_BESIDE_INVALID',
    repairable: true,
    rules: [
      'declareNewBeside names a listed record type. where is everywhere, chosen (then at names one or more of its listed links) or nowhere (then neither asks nor at). asks names listed fields. It states the whole and is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'newBesideOffers', offers: newBesideOffers },
  apply: applyNewBeside,
  drafter: {
    input: NewBesidePatch,
    guidance:
      'Lets people add a missing record from the form that links to it ("add a new customer while writing an order"). asks: fields asked beside the required ones. Gives no right and changes no record.',
    examples: [
      {
        kind: 'declareNewBeside',
        entity: 'northstar.app:entity.custom_example',
        where: 'everywhere',
        asks: [],
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label ? `Add from other forms: “${label}”` : 'Add from other forms',
    fields: [
      {
        name: 'where',
        label:
          'Who may add one can do so from a form that links to it, with “+ New”',
        control: 'select',
        required: true,
        options: () => [
          { value: 'everywhere', label: 'At every link, also later ones' },
          { value: 'chosen', label: 'Only at the links ticked below' },
          { value: 'nowhere', label: 'No, only on its own page' },
        ],
        now: (offer) => {
          const { where: now } = of(offer).now;
          return now === 'nowhere' ? 'everywhere' : now;
        },
      },
      {
        name: 'asks',
        label: 'The small form also asks for (what is required it asks anyway)',
        control: 'checkboxes',
        options: (offer) => choices(of(offer).fields),
        chosen: (offer) => of(offer).now.asks,
        shown: (offer) => of(offer).fields.length > 0,
      },
      {
        name: 'at',
        label: 'The links, where it is not at every one',
        control: 'checkboxes',
        when: { field: 'where', value: 'chosen' },
        options: (offer) => choices(of(offer).links),
        chosen: (offer) => of(offer).now.at ?? [],
      },
    ],
    offerInput: (offer) => ({ entity: of(offer).entityId }),
    offerLabel: (offer) =>
      `${of(offer).label}${{ everywhere: ' (at every link now)', chosen: ' (at some links now)', nowhere: '' }[of(offer).now.where]}`,
    listed: true,
  },
});
