import { z } from 'zod';
import {
  addressSentences,
  ID_TEXTS_LEFT_OUT,
  LINKED_SHOWN_ANYWAY,
  leftOutOf,
  linesNaming,
  MAX_OUTSIDE_LINE_FIELDS,
  MAX_OUTSIDE_NARROWS,
  MAX_OUTSIDE_PARTS,
  MAX_OUTSIDE_STAGES,
  OUTSIDE_AUDIENCES,
  outsideLinesPart,
  outsideRecordParts,
  outsideTypes,
  outsideViewsOf,
  placeOf,
  TOTAL_COUNTS_ALL,
  totalsCountingAll,
  type OutsideAudience,
  type OutsideType,
} from '../../../canonical-model/src/outside-view.js';
import {
  narrowsBy,
  ordersBy,
  outsideComparing,
} from '../../../canonical-model/src/outside-seek.js';
import { applyOutsideView } from '../apply/declare-outside-view.js';
import { quoted } from '../outside-view-words.js';
import { defineChangeKind, type DesignPast } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** One record type for one audience: a new view, or one that stands. */
export interface OutsideViewOffer {
  readonly entity: string;
  readonly label: string;
  readonly audience: OutsideAudience;
  /** Its fields, its files fields for one picture, and fields of the records
   * its links name (`link>field`). */
  readonly fields: OutsideType['fields'];
  /** The fields of its lines, each with the name of its kind of lines. */
  readonly lines: OutsideType['fields'];
  readonly owners: OutsideType['owners'];
  readonly stages: OutsideType['stages'];
  readonly yes: OutsideType['yes'];
  /** Of its own fields, by which the records can be ordered, and by which
   * people outside can narrow them; `search`: some can be searched. */
  readonly orders: OutsideType['yes'];
  readonly narrows: OutsideType['yes'];
  readonly search: boolean;
  /** For the customer: which lines do not go out, by the link that is chosen. */
  readonly leftOut?: readonly string[];
  /** Not offered, for they once held what an item costs; and by what. */
  readonly once?: OutsideType['once'];
  readonly now?: {
    readonly view: string;
    readonly title: string;
    readonly fields: readonly string[];
    readonly lines: readonly string[];
    readonly stages: readonly string[];
    readonly ownBy?: string;
    readonly onlyWhen?: string;
    readonly orderBy?: string;
    readonly orderDown?: true;
    readonly narrowBy?: readonly string[];
    readonly search?: true;
    readonly basket?: true;
  };
}

/** A field, or `link>field` for a field of the record that a link names. */
const place = z.string().min(1).max(361).meta({ description: 'ID or ID>ID' });

/**
 * OUTSIDE-1. The persisted member, and the drafter's input as it is. It states
 * all of one view; `view` names one that stands, and no fields takes it off.
 */
export const OutsideViewPatch = z.strictObject({
  kind: z.literal('declareOutsideView'),
  entity: draftId,
  audience: z.enum(OUTSIDE_AUDIENCES),
  /** The view that is changed or taken off; left out for a new one. */
  view: draftId.optional(),
  /** What outsiders read over it; else the name of the record type. */
  title: z.string().trim().min(1).max(80).optional(),
  /** The link that says which customer a record belongs to. */
  ownBy: draftId.optional(),
  /** A yes-or-no field: only records that say yes are shown. */
  onlyWhen: draftId.optional(),
  fields: z.array(place).max(MAX_OUTSIDE_PARTS),
  /** Fields of one kind of its lines, shown where one record is opened. */
  lines: z.array(place).max(MAX_OUTSIDE_LINE_FIELDS).optional(),
  stages: z.array(draftId).max(MAX_OUTSIDE_STAGES).optional(),
  /** A shown field by which the records are ordered; the last first with
   * `orderDown`. */
  orderBy: draftId.optional(),
  orderDown: z.literal('yes').optional(),
  /** Shown choices and yes-or-no fields by which everyone may narrow it. */
  narrowBy: z.array(draftId).max(MAX_OUTSIDE_NARROWS).optional(),
  /** Everyone may search the texts it shows. */
  search: z.literal('yes').optional(),
  /** Everyone may keep its records in a basket. */
  basket: z.literal('yes').optional(),
});

/** The same on every machine, whatever its language. */
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function outsideViewOffers(
  definition: Readonly<Record<string, unknown>>,
  past?: DesignPast,
): OutsideViewOffer[] {
  const views = outsideViewsOf(definition);
  const comparing = outsideComparing(definition);
  return outsideTypes(definition, past?.costs)
    .flatMap((type) =>
      OUTSIDE_AUDIENCES.filter(
        (audience) => audience === 'everyone' || type.owners.length > 0,
      ).flatMap((audience): OutsideViewOffer[] => {
        const once = [
          ...type.once,
          ...type.lines.flatMap((table) =>
            table.once.map((one) => ({
              ...one,
              label: `${table.label}: ${one.label}`,
            })),
          ),
        ];
        const leftOut =
          audience === 'customer'
            ? type.lines.flatMap((table) =>
                type.owners.flatMap((owner) => {
                  const by = linesNaming(
                    definition,
                    table.relationId,
                    owner.typeId,
                  );
                  const totals = totalsCountingAll(
                    definition,
                    table.relationId,
                    by,
                    type.fields.map(({ id }) => id),
                  );
                  return by
                    ? [
                        `When “${owner.label}” says whose a record is, of the lines “${table.label}”: ${leftOutOf(by)}`,
                        ...(totals.length > 0
                          ? [
                              `When ${quoted(type.fields.filter(({ id }) => totals.includes(id)))} is shown beside them: ${TOTAL_COUNTS_ALL}`,
                            ]
                          : []),
                      ]
                    : [];
                }),
              )
            : [];
        const offer = {
          entity: type.entityId,
          label: type.label,
          audience,
          fields: [
            ...type.fields,
            ...type.pictures.map(({ id, label }) => ({
              id,
              label: `Picture “${label}”`,
            })),
            ...type.linked,
          ],
          lines: type.lines.flatMap((table) =>
            [...table.fields, ...table.linked].map(
              ({ id, label, amount, address }) => ({
                id,
                label: `${table.label}: ${label}`,
                ...(amount && { amount }),
                ...(address && { address }),
              }),
            ),
          ),
          owners: audience === 'customer' ? type.owners : [],
          stages: type.stages,
          yes: type.yes,
          orders: type.fields.filter(({ id }) => ordersBy(comparing(id))),
          narrows:
            audience === 'everyone'
              ? type.fields.filter(({ id }) => narrowsBy(comparing(id)))
              : [],
          search:
            audience === 'everyone' &&
            type.fields.some(({ id }) => comparing(id)?.as === 'text'),
          ...(leftOut.length && { leftOut }),
          ...(once.length && { once }),
        };
        return [
          offer,
          ...views
            .filter(
              (one) =>
                one.entityId === type.entityId &&
                one.audience.kind === audience,
            )
            .map((one) => ({
              ...offer,
              now: {
                view: one.viewId,
                title: one.title,
                fields: outsideRecordParts(one).map(placeOf),
                lines: outsideLinesPart(one)?.parts.map(placeOf) ?? [],
                stages: one.stateIds ?? [],
                ...(one.audience.kind === 'customer' && {
                  ownBy: one.audience.relationId,
                }),
                ...(one.only && { onlyWhen: one.only.fieldId }),
                ...(one.order && { orderBy: one.order.fieldId }),
                ...(one.order?.direction === 'descending' && {
                  orderDown: true as const,
                }),
                ...(one.narrowBy && { narrowBy: one.narrowBy }),
                ...(one.search && { search: one.search }),
                ...(one.basket && { basket: one.basket }),
              },
            })),
        ];
      }),
    )
    .sort(
      (a, b) =>
        order(a.label, b.label) ||
        order(b.audience, a.audience) ||
        order(a.now?.title ?? '', b.now?.title ?? ''),
    );
}

const offered =
  (
    key:
      'fields' | 'lines' | 'narrows' | 'orders' | 'owners' | 'stages' | 'yes',
  ) =>
  (offer: unknown) =>
    (offer as OutsideViewOffer)[key].map(({ id, label }) => ({
      value: id,
      label,
    }));
const now = (offer: unknown) => (offer as OutsideViewOffer).now;
const byWhat = (all: NonNullable<OutsideViewOffer['once']>) =>
  all.map(({ label, by }) => `“${label}” (by ${by})`).join(', ');
/** What is not offered for its past, first what goes out all the same; the
 * amounts that go out now, and those that can be chosen beside them; which
 * lines do not go out to a customer; and which text of a chosen field, of a line or of a linked record stays in. */
const offerNote = (offer: unknown): string => {
  const {
    audience,
    fields,
    lines,
    now,
    once = [],
    leftOut = [],
  } = offer as OutsideViewOffer;
  const amounts = [...fields, ...lines].filter(({ amount }) => amount);
  const chosen = new Set([...(now?.fields ?? []), ...(now?.lines ?? [])]);
  const [open, others] = [true, false].map((is) =>
    [...fields, ...lines].filter(
      ({ id, address }) => address && chosen.has(id) === is,
    ),
  );
  const [out, more] = [true, false].map((is) =>
    amounts.filter(({ id }) => chosen.has(id) === is),
  );
  const [standing, kept] = [true, false].map((is) =>
    once.filter(({ id }) => chosen.has(id) === is),
  );
  return [
    standing!.length &&
      `This view shows what once held what an item costs, or a value made of it: ${byWhat(standing!)}. It is left out below: save this form to take it off.`,
    kept!.length &&
      `Not offered, for records may still hold what an item costs, or a value made of it: ${byWhat(kept!)}. Make a new field for what you want to show.`,
    out!.length &&
      `Amounts that go out: ${quoted(out!)}. Check that none of them is a cost.`,
    more!.length &&
      `Amounts you can choose: ${quoted(more!)}. What you choose goes out: choose none that is a cost.`,
    ...addressSentences(open!, audience),
    others!.length &&
      `Addresses you can choose: ${quoted(others!)}. An address can be somebody’s home, and ${audience === 'everyone' ? 'everybody who opens the page' : 'the customer'} can read the one you choose.`,
    audience === 'everyone' &&
      [...fields, ...lines].some(({ id }) => id.includes('>')) &&
      LINKED_SHOWN_ANYWAY,
    ...leftOut,
    ID_TEXTS_LEFT_OUT,
  ]
    .filter(Boolean)
    .join(' ');
};

export const outsideViewKind = defineChangeKind({
  kind: 'declareOutsideView',
  upgrade: true,
  takenOff: { holds: ['right'] },
  replayEntity: (patch) => patch.entity,
  refusal: {
    code: 'CUSTOMIZE_OUTSIDE_VIEW_INVALID',
    repairable: true,
    rules: [
      'declareOutsideView names a listed record type, an audience, and listed fields, each once, at most sixteen, in the order they are shown. It states the whole view: view names one that stands, left out it is a new one, and view with no fields takes it off. A type with stages needs the stages in which it is shown. Audience everyone needs stages or onlyWhen, a listed yes-or-no field, so that never every record is shown; when the type has neither, add a yes-or-no field first in the same change. Audience customer needs ownBy, the listed link that says whose record it is, and all such views belong to the same kind of record; audience everyone takes no ownBy. A files field is listed only when it keeps one file and takes pictures; a field stands beside it. orderBy is one of the shown fields that is a text, number, amount, day or time, orderDown yes puts the last first; for everyone narrowBy names shown choices or yes-or-no fields, at most four, search yes needs a shown text, and basket yes lets people keep its records. lines are listed fields of one kind of its lines, at most eight, in order, beside a field. A field of the record that a link names is written link>field, one link away, among fields or lines; never an amount. Any other file, an item’s standard cost, what tells or once held it and the number of another record are not offered. It is refused when it changes nothing. A field, a stage or a link that is shown outside cannot be taken away: take it off here first.',
    ],
  },
  targets: { key: 'outsideViewOffers', offers: outsideViewOffers },
  apply: applyOutsideView,
  drafter: {
    input: OutsideViewPatch,
    guidance:
      'Use declareOutsideView for what outsiders see on a site or portal. The owner says it of a record type: "show our machines with name and day price to everyone", "customers can see their own orders, number, date and status". audience everyone is for anybody without a sign-in; audience customer is for the customer a record belongs to, and ownBy is then the listed link to that customer. Choose only the fields they name or plainly need, never a cost, a note, an internal remark, a name of staff or an address unless they ask for it. An address can be somebody’s home: when a chosen field is one, name it and say who can read it, everybody who opens the page or the customer. When a picture is listed and the view is a catalogue, put it first. When they want what was ordered, or each position, choose it in lines; it is shown where one record is opened. When a record or a line names its item, place or person by a link, write link>field with the name field of that record, for example the item of a line. For a type with stages choose the stages they mean, and leave out drafts and cancelled ones unless they ask. For everyone, onlyWhen is the yes-or-no field that says which records are shown, for example "Show on the site". When the list can be long, order it by what people look for and offer search and narrowBy. basket yes is for when people pick several to ask about. title is what outsiders read over it; leave it out for the name of the type. To change a view that stands, name it in view and state everything it should show, also what it shows now; with no fields it is taken off. When a chosen field is an amount, name each and ask the owner to check that none of them is a cost: only what tells or once held an item’s standard cost is kept out by itself. It only records the choice: no site opens, nobody gets a right and nothing is sent. Say so.',
    examples: [
      {
        kind: 'declareOutsideView',
        entity: 'northstar.app:entity.custom_example',
        audience: 'everyone',
        title: 'What we rent',
        onlyWhen: 'northstar.app:field.custom_example_show_on_the_site',
        fields: ['northstar.app:field.custom_example_name'],
      },
      {
        kind: 'declareOutsideView',
        entity: 'northstar.app:entity.custom_example',
        audience: 'customer',
        ownBy: 'northstar.app:relation.custom_example_customer',
        title: 'Your orders',
        fields: ['northstar.app:field.custom_example_name'],
        lines: ['northstar.app:field.custom_example_lines_what'],
        stages: ['northstar.app:state.custom_example_open'],
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Show outside: “${label}”` : 'Show outside the company',
    fields: [
      {
        name: 'title',
        label: 'Name outsiders read (empty: the name of the record type)',
        control: 'text',
        maxLength: 80,
        now: (offer) => now(offer)?.title ?? '',
      },
      {
        name: 'ownBy',
        label: 'The link that says whose record it is',
        control: 'select',
        options: offered('owners'),
        now: (offer) => now(offer)?.ownBy ?? '',
      },
      {
        name: 'fields',
        label: 'Shown, in this order',
        control: 'ordered',
        places: MAX_OUTSIDE_PARTS,
        options: offered('fields'),
        chosen: (offer) => now(offer)?.fields ?? [],
      },
      {
        name: 'lines',
        label: 'Of its lines, when one record is opened (one kind of lines)',
        control: 'ordered',
        places: MAX_OUTSIDE_LINE_FIELDS,
        options: offered('lines'),
        chosen: (offer) => now(offer)?.lines ?? [],
      },
      {
        name: 'stages',
        label: 'Only in these stages',
        control: 'checkboxes',
        options: offered('stages'),
        chosen: (offer) => now(offer)?.stages ?? [],
      },
      {
        name: 'onlyWhen',
        label: 'Only records that say yes in',
        control: 'select',
        options: offered('yes'),
        now: (offer) => now(offer)?.onlyWhen ?? '',
      },
      {
        name: 'orderBy',
        label: 'In the order of (a field that is shown)',
        control: 'select',
        options: offered('orders'),
        now: (offer) => now(offer)?.orderBy ?? '',
      },
      {
        name: 'orderDown',
        label: 'The last first, as Z before A or the newest first',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes' }],
        now: (offer) => (now(offer)?.orderDown ? 'yes' : ''),
      },
      {
        name: 'narrowBy',
        label: 'People may choose by (fields that are shown)',
        control: 'checkboxes',
        options: offered('narrows'),
        chosen: (offer) => now(offer)?.narrowBy ?? [],
        shown: (offer) => (offer as OutsideViewOffer).narrows.length > 0,
      },
      {
        name: 'search',
        label: 'People may search the texts that are shown',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes' }],
        now: (offer) => (now(offer)?.search ? 'yes' : ''),
        shown: (offer) => (offer as OutsideViewOffer).search,
      },
      {
        name: 'basket',
        label: 'People may keep these in a basket',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes' }],
        now: (offer) => (now(offer)?.basket ? 'yes' : ''),
        shown: (offer) => (offer as OutsideViewOffer).audience === 'everyone',
      },
    ],
    offerInput: (offer) => {
      const { entity, audience } = offer as OutsideViewOffer;
      const view = now(offer)?.view;
      return { entity, audience, ...(view && { view }) };
    },
    offerLabel: (offer) => {
      const { label, audience } = offer as OutsideViewOffer;
      const who =
        audience === 'everyone' ? 'to everyone' : 'to the customer it is of';
      const title = now(offer)?.title;
      return title
        ? `${label}, ${who}: change “${title}”`
        : `${label}, ${who}: new`;
    },
    offerNote,
    seeHref: (offer) => {
      const id = now(offer)?.view;
      return id && `/?${new URLSearchParams({ outside: id }).toString()}`;
    },
    listed: true,
  },
});
