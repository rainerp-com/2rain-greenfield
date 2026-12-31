import { z } from 'zod';
import {
  MAX_FORM_FIELDS,
  MAX_FORM_LINE_FIELDS,
  MAX_FORM_VIEWS,
  MAX_FORM_WORDS,
  outsideFormsOf,
  outsideFormTypes,
  type OutsideFormChoice,
} from '../../../canonical-model/src/outside-form.js';
import { applyOutsideForm } from '../apply/declare-outside-form.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** One record type a form can make: a new form, or one that stands. */
export interface OutsideFormOffer {
  readonly entity: string;
  readonly label: string;
  readonly fields: readonly OutsideFormChoice[];
  /** The fields of its lines, each with the name of its kind of lines. */
  readonly lines: readonly OutsideFormChoice[];
  /** What a line is chosen from: `link>view`. */
  readonly from: readonly OutsideFormChoice[];
  readonly many: readonly OutsideFormChoice[];
  /** Each kind of lines by its link: one of them must be there. */
  readonly tables: readonly OutsideFormChoice[];
  readonly dates: readonly OutsideFormChoice[];
  readonly steps: readonly OutsideFormChoice[];
  readonly amounts: readonly OutsideFormChoice[];
  readonly moments: readonly OutsideFormChoice[];
  readonly now?: Readonly<
    Record<'fields' | 'lines' | 'from' | 'must', readonly string[]> &
      Record<
        | 'form'
        | 'title'
        | 'intro'
        | 'many'
        | 'dateFrom'
        | 'dateUntil'
        | 'step'
        | 'saidIn'
        | 'saidAt'
        | 'days'
        | 'after',
        string
      >
  >;
}

/** The link of a line, and the view it is chosen from. */
const from = z.string().min(1).max(361).meta({ description: 'ID>ID' });
const words = z.string().trim().min(1).max(MAX_FORM_WORDS);

/**
 * OUTSIDE-1-C6. The persisted member, and the drafter's input as it is. It
 * states all of one form; `form` names one that stands, and without fields,
 * lines and views it is taken off.
 */
export const OutsideFormPatch = z.strictObject({
  kind: z.literal('declareOutsideForm'),
  /** What is made when it is sent. */
  entity: draftId,
  /** The form that is changed or taken off; left out for a new one. */
  form: draftId.optional(),
  /** What people read over it; else the name of the record type. */
  title: z.string().trim().min(1).max(80).optional(),
  intro: words.optional(),
  fields: z.array(draftId).max(MAX_FORM_FIELDS),
  /** Fields of one kind of its lines. */
  lines: z.array(draftId).max(MAX_FORM_LINE_FIELDS).optional(),
  from: z.array(from).max(MAX_FORM_VIEWS).optional(),
  /** The number of a line that says how many. */
  many: draftId.optional(),
  /** Of the chosen fields those that must be filled in; the link of its lines:
   * at least one line. */
  must: z
    .array(draftId)
    .max(MAX_FORM_FIELDS + MAX_FORM_LINE_FIELDS + 1)
    .optional(),
  /** An action from the first stage: what it asks is asked here too. */
  step: draftId.optional(),
  dateFrom: draftId.optional(),
  dateUntil: draftId.optional(),
  /** Where the price that was said, and when, is kept. */
  saidIn: draftId.optional(),
  saidAt: draftId.optional(),
  /** How many days it is kept. */
  days: z
    .string()
    .regex(/^[1-9]\d{0,3}$/u)
    .optional(),
  /** What stands there once it was sent. */
  after: words.optional(),
});

export function outsideFormOffers(
  definition: Readonly<Record<string, unknown>>,
): OutsideFormOffer[] {
  const forms = outsideFormsOf(definition);
  const plain = (all: readonly OutsideFormChoice[]) =>
    all.map(({ id, label }) => ({ id, label }));
  return outsideFormTypes(definition)
    .flatMap((type): OutsideFormOffer[] => {
      const named = <T extends OutsideFormChoice>(
        of: (table: (typeof type.lines)[number]) => readonly T[],
      ) =>
        type.lines.flatMap((table) =>
          of(table).map(({ id, label }) => ({
            id,
            label: `${table.label}: ${label}`,
          })),
        );
      const offer: OutsideFormOffer = {
        entity: type.entityId,
        label: type.label,
        fields: type.fields.map(({ id, label, box }) => ({
          id,
          label: box === 'file' ? `Files “${label}”` : label,
        })),
        lines: named(({ fields }) => fields),
        from: named(({ chosen }) => chosen),
        many: named(({ many }) => many),
        tables: type.lines.map(({ relationId, label }) => ({
          id: relationId,
          label: `At least one line of “${label}”`,
        })),
        dates: plain(
          type.fields.filter(({ box }) => box === 'date' || box === 'moment'),
        ),
        steps: plain(type.steps),
        amounts: plain(type.amounts),
        moments: plain(type.moments),
      };
      return [
        offer,
        ...forms
          .filter(({ entityId }) => entityId === type.entityId)
          .map((form) => {
            const { fields, lines } = form;
            const all = [...fields, ...(lines?.fields ?? [])];
            return {
              ...offer,
              now: {
                form: form.formId,
                title: form.title,
                intro: form.intro ?? '',
                fields: fields.map(({ fieldId }) => fieldId),
                lines: lines?.fields.map(({ fieldId }) => fieldId) ?? [],
                from:
                  lines?.chosen?.viewIds.map(
                    (viewId) => `${lines.chosen!.relationId}>${viewId}`,
                  ) ?? [],
                many: lines?.manyField ?? '',
                must: [
                  ...all.flatMap(({ fieldId, must }) =>
                    must ? [fieldId] : [],
                  ),
                  ...(lines?.must ? [lines.relationId] : []),
                ],
                dateFrom: form.dates?.from ?? '',
                dateUntil: form.dates?.until ?? '',
                step: form.step ?? '',
                saidIn: form.said?.amountField ?? '',
                saidAt: form.said?.atField ?? '',
                days: String(form.keepDays),
                after: form.after,
              },
            };
          }),
      ];
    })
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

type Lists = Exclude<keyof OutsideFormOffer, 'entity' | 'label' | 'now'>;
const offered =
  (...keys: readonly Lists[]) =>
  (offer: unknown) =>
    keys.flatMap((key) =>
      (offer as OutsideFormOffer)[key].map(({ id, label }) => ({
        value: id,
        label,
      })),
    );
type Now = NonNullable<OutsideFormOffer['now']>;
const now = (offer: unknown) => (offer as OutsideFormOffer).now;
const stands =
  (key: Exclude<keyof Now, 'fields' | 'lines' | 'from' | 'must'>) =>
  (offer: unknown) =>
    now(offer)?.[key] ?? '';
const chosen =
  (key: 'fields' | 'lines' | 'from' | 'must') => (offer: unknown) =>
    now(offer)?.[key] ?? [];
const has = (key: Lists) => (offer: unknown) =>
  (offer as OutsideFormOffer)[key].length > 0;

/** What a company reads before it chooses. */
export const NOT_OFFERED =
  'Not listed: amounts, numbers with decimals, what the application fills in, and every field an action, an approval or a rule looks at, for a person of the company answers those. What the action below asks for is listed when somebody outside can bring it.';

export const outsideFormKind = defineChangeKind({
  kind: 'declareOutsideForm',
  upgrade: true,
  takenOff: { holds: ['right'] },
  replayEntity: (patch) => patch.entity,
  refusal: {
    code: 'CUSTOMIZE_OUTSIDE_FORM_INVALID',
    repairable: true,
    rules: [
      'declareOutsideForm names a listed record type and states one whole form: listed fields in order, each once; lines, listed fields of one kind of its lines; from, listed link>view values of that same kind of lines, all by one link; many, a listed number of that line. form names one that stands; left out it is a new one; form without fields, lines and from takes it off. must names chosen fields, or the listed link of the lines for at least one line. step is a listed action a new record can take: what it asks is asked on the form. dateFrom and dateUntil go together, two chosen fields; saidIn and saidAt go together, never chosen fields. A field that an action, a button, an approval or a rule of another record looks at is refused, but for what the named step itself asks and a stranger can say or bring; so is every amount. A field that every record must have, has to be on the form. It is refused when it changes nothing. What stands on a form cannot be taken away, and nothing new can look at it: take it off the form first.',
    ],
  },
  targets: { key: 'outsideFormOffers', offers: outsideFormOffers },
  apply: applyOutsideForm,
  drafter: {
    input: OutsideFormPatch,
    guidance:
      'Use declareOutsideForm for what outsiders may send. The owner says it of a site: "people can ask for a machine for some days", "a form to ask for a visit", "a basket and a checkout". What is sent is one new record of the named type in its first stage; nothing is booked, billed or promised, and a person of the company takes it further. Choose a type the company keeps for such requests; when there is none, add one first in the same change, with its lines if people choose things. Things are chosen from a view of “Show outside” for everyone, by the link of the line to them: when that view is not listed, propose declareOutsideView first. Ask as little as the owner names: a name, how to reach them, the days, what they want. When an action of the type already asks for things, name it in step rather than listing them again. dateFrom and dateUntil are the two days of a hire or a visit. days is how long it is kept when nothing comes of it, 180 unless the owner says otherwise. after is what people read once it was sent: that it was received and that it is no booking yet. A form stands on no page by itself: place it with declareOutsidePage after this is approved. To change one, name it in form and state everything it should have. It opens no site and nobody outside sees it: say so.',
    examples: [
      {
        kind: 'declareOutsideForm',
        entity: 'northstar.app:entity.custom_example',
        title: 'Ask for a visit',
        fields: [
          'northstar.app:field.custom_example_name',
          'northstar.app:field.custom_example_phone',
        ],
        must: ['northstar.app:field.custom_example_name'],
        days: '180',
        after: 'We received it. This is not a booking yet: we call you.',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Ask outside: “${label}”` : 'Ask outside the company',
    fields: [
      {
        name: 'title',
        label: 'Name people read (empty: the name of the record type)',
        control: 'text',
        maxLength: 80,
        now: stands('title'),
      },
      {
        name: 'intro',
        label: 'Words above it',
        control: 'textarea',
        maxLength: MAX_FORM_WORDS,
        now: stands('intro'),
      },
      {
        name: 'step',
        label:
          'Ask what this action asks (a person of yours still does it later)',
        control: 'select',
        options: offered('steps'),
        now: stands('step'),
        shown: has('steps'),
      },
      {
        name: 'fields',
        label: 'Filled in, in this order',
        control: 'ordered',
        places: MAX_FORM_FIELDS,
        options: offered('fields'),
        chosen: chosen('fields'),
      },
      {
        name: 'from',
        label: 'A line is chosen from',
        control: 'checkboxes',
        options: offered('from'),
        chosen: chosen('from'),
        shown: has('from'),
      },
      {
        name: 'many',
        label: 'How many, on each line',
        control: 'select',
        options: offered('many'),
        now: stands('many'),
        shown: has('many'),
      },
      {
        name: 'lines',
        label: 'Filled in on each line (one kind of lines)',
        control: 'ordered',
        places: MAX_FORM_LINE_FIELDS,
        options: offered('lines'),
        chosen: chosen('lines'),
        shown: has('lines'),
      },
      {
        name: 'must',
        label: 'Nothing is sent without',
        control: 'checkboxes',
        options: offered('fields', 'lines', 'tables'),
        chosen: chosen('must'),
      },
      {
        name: 'dateFrom',
        label: 'The day it begins',
        control: 'select',
        options: offered('dates'),
        now: stands('dateFrom'),
        shown: has('dates'),
      },
      {
        name: 'dateUntil',
        label: 'The day it ends',
        control: 'select',
        options: offered('dates'),
        now: stands('dateUntil'),
        shown: has('dates'),
      },
      {
        name: 'saidIn',
        label: 'Keep the price they were told in',
        control: 'select',
        options: offered('amounts'),
        now: stands('saidIn'),
        shown: has('amounts'),
      },
      {
        name: 'saidAt',
        label: 'And when they were told in',
        control: 'select',
        options: offered('moments'),
        now: stands('saidAt'),
        shown: has('amounts'),
      },
      {
        name: 'days',
        label: 'Days it is kept when nothing comes of it (empty: 180)',
        control: 'text',
        maxLength: 4,
        now: stands('days'),
      },
      {
        name: 'after',
        label: 'What they read when it was sent',
        control: 'textarea',
        maxLength: MAX_FORM_WORDS,
        now: stands('after'),
      },
    ],
    offerInput: (offer) => {
      const { entity } = offer as OutsideFormOffer;
      const form = now(offer)?.form;
      return { entity, ...(form && { form }) };
    },
    offerLabel: (offer) => {
      const { label } = offer as OutsideFormOffer;
      const title = now(offer)?.title;
      return title ? `${label}: change “${title}”` : `${label}: new`;
    },
    offerNote: () => NOT_OFFERED,
    seeHref: (offer) => {
      const id = now(offer)?.form;
      return id && `/?${new URLSearchParams({ outside: id }).toString()}`;
    },
    listed: true,
  },
});
