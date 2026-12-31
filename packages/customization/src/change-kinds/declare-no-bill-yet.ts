import { z } from 'zod';
import {
  billLinksTo,
  boundNoBillYet,
  countedColumns,
  NO_BILL_YET_ENGINE,
  noBillYetRulesOf,
  papersWithParty,
  type NoBillYetRule,
} from '../../../canonical-model/src/no-bill-yet.js';
import { sourcesBeside } from '../../../canonical-model/src/engine-sources.js';
import { NO_BILL_YET_START } from '../../../canonical-model/src/no-bill-yet-work.js';
import {
  active,
  rows,
  target,
} from '../../../canonical-model/src/record-fact.js';
import { applyNoBillYet } from '../apply/declare-no-bill-yet.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** What can be looked at: the books, or one record type. */
export interface NoBillYetOffer {
  /** Absent: what stands in the books. */
  readonly entityId?: string;
  /** A list of another engine that says how much there was on a day. */
  readonly list?: string;
  readonly label: string;
  readonly days: readonly Choice[];
  readonly parties: readonly Choice[];
  readonly amounts: readonly Choice[];
  /** For finished work: how much of it, the stages, and what bills it. */
  readonly quantities: readonly Choice[];
  readonly stages: readonly Choice[];
  readonly bills: readonly Choice[];
  readonly billedQuantities: readonly Choice[];
  /** For a paper of a supplier that says its days. */
  readonly periods: readonly Choice[];
  /** For a list: its columns, and the records that say up to when it is paid. */
  readonly listDays: readonly Choice[];
  readonly listMuches: readonly Choice[];
  readonly paidDays: readonly Choice[];
  /** Rules it already has, by name. */
  readonly rules: readonly string[];
}

const whole = z.string().regex(/^[1-9]\d?$/u);
/** The persisted member, and the drafter input: a rule is known by its name;
 * naming one again changes it, `remove` takes it off. */
export const NoBillYetPatch = z.strictObject({
  kind: z.literal('declareNoBillYet'),
  label: z.string().trim().min(1).max(60),
  remove: z.literal('yes').optional(),
  entity: draftId.optional(),
  day: draftId.optional(),
  party: draftId.optional(),
  amountField: draftId.optional(),
  /** Finished work without a bill: how a bill names it, and what it comes to. */
  billed: draftId.optional(),
  stages: z.array(draftId).min(1).max(12).optional(),
  quantity: draftId.optional(),
  price: draftId.optional(),
  billedQuantity: draftId.optional(),
  /** A paper that says which days it is for. */
  firstDay: draftId.optional(),
  lastDay: draftId.optional(),
  /** A list that says how much there was on a day, such as clocked time. */
  list: draftId.optional(),
  listDay: draftId.optional(),
  listMuch: draftId.optional(),
  /** The day of a record type up to which it is paid. */
  paidDay: draftId.optional(),
  /** And the day on which that went into the books. */
  paidOn: draftId.optional(),
  months: whole.optional(),
  least: whole.optional(),
  stopAfter: whole.optional(),
  from: z
    .string()
    .regex(/^\d{1,14}(\.\d{1,4})?$/u)
    .optional(),
});

type Row = Readonly<Record<string, unknown>>;
export function noBillYetOffers(definition: Row): NoBillYetOffer[] {
  const rules = noBillYetRulesOf(definition);
  const start: Omit<NoBillYetRule, 'records'> = {
    id: 'x:no_bill_yet.offer',
    label: 'offer',
    ...NO_BILL_YET_START,
    from: '0',
  };
  const fits = (records: NoBillYetRule['records']) =>
    typeof boundNoBillYet(definition, {
      ...start,
      ...(records && { records }),
    }) !== 'string';
  const named = (entityId: string | undefined) =>
    rules
      .filter(
        ({ records, period }) => (records ?? period)?.entityId === entityId,
      )
      .map(({ label }) => label);
  const offers: NoBillYetOffer[] = fits(undefined)
    ? [
        {
          label:
            'What stands in the books, by customer or supplier and account',
          days: [],
          parties: [],
          amounts: [],
          quantities: [],
          stages: [],
          bills: [],
          billedQuantities: [],
          periods: [],
          ...NO_LIST,
          rules: rules
            .filter(
              ({ records, period, counted }) => !(records ?? period ?? counted),
            )
            .map((rule) => rule.label),
        },
      ]
    : [];
  const byType = new Map<string, Row[]>();
  for (const field of rows(definition, 'fields'))
    if (active(field)) {
      const id = target(field.entity);
      byType.set(id, [...(byType.get(id) ?? []), field]);
    }
  const types: NoBillYetOffer[] = [];
  const suppliers = new Set(
    papersWithParty(definition).flatMap(({ entityId, side, credit }) =>
      side === 'cost' && !credit ? [entityId] : [],
    ),
  );
  for (const entity of rows(definition, 'entities')) {
    const entityId = String(entity.entityId);
    if (!active(entity)) continue;
    const fields = byType.get(entityId) ?? [];
    const chosen = (all: readonly Row[], id: string): Choice[] =>
      all.map((one) => ({ value: String(one[id]), label: String(one.label) }));
    const kind = (field: Row) =>
      (field.fieldType as { kind?: unknown } | undefined)?.kind;
    const days = fields.filter(
      (field) =>
        (kind(field) === 'dateFieldType' ||
          kind(field) === 'dateTimeFieldType') &&
        fits({ entityId, dayFieldId: String(field.fieldId) }),
    );
    const dayFieldId = days[0] && String(days[0].fieldId);
    if (dayFieldId === undefined) continue;
    types.push({
      entityId,
      label: String(entity.label),
      days: chosen(days, 'fieldId'),
      parties: chosen(
        rows(definition, 'relations').filter(
          (link) =>
            active(link) &&
            target(link.sourceEntity) === entityId &&
            link.ownership !== 'parentScopedChild' &&
            fits({
              entityId,
              dayFieldId,
              partyRelationId: String(link.relationId),
            }),
        ),
        'relationId',
      ),
      amounts: chosen(
        fields.filter(
          (field) =>
            kind(field) === 'exactDecimalFieldType' &&
            fits({
              entityId,
              dayFieldId,
              amountFieldId: String(field.fieldId),
            }),
        ),
        'fieldId',
      ),
      ...workOffers(definition, entityId, chosen, (id) => byType.get(id) ?? []),
      periods: suppliers.has(entityId)
        ? chosen(
            days.filter((field) => kind(field) === 'dateFieldType'),
            'fieldId',
          )
        : [],
      ...NO_LIST,
      rules: named(entityId),
    });
  }
  const paidDays = types.flatMap(({ label: type, days }) =>
    days.map(({ value, label: day }) => ({ value, label: `${type}: ${day}` })),
  );
  // Without the books nothing can be drafted for it.
  const lists = offers.length
    ? sourcesBeside(definition, NO_BILL_YET_ENGINE).flatMap(
        (source): NoBillYetOffer[] => {
          const { days, quantities } = countedColumns(source);
          const named = (all: typeof days) =>
            all.map((one) => ({ value: one.columnId, label: one.label }));
          return days.length && quantities.length
            ? [
                {
                  list: source.sourceId,
                  label: `How much “${source.label}” says`,
                  days: [],
                  parties: [],
                  amounts: [],
                  quantities: [],
                  stages: [],
                  bills: [],
                  billedQuantities: [],
                  periods: [],
                  listDays: named(days),
                  listMuches: named(quantities),
                  paidDays,
                  rules: rules
                    .filter(
                      ({ counted }) => counted?.sourceId === source.sourceId,
                    )
                    .map((rule) => rule.label),
                },
              ]
            : [];
        },
      )
    : [];
  return [
    ...offers,
    ...lists,
    ...types.sort((a, b) =>
      a.label < b.label ? -1 : a.label > b.label ? 1 : 0,
    ),
  ];
}

const NO_LIST = { listDays: [], listMuches: [], paidDays: [] } as const;
const MEASURES = ['quantityFieldType', 'exactDecimalFieldType'];
/** What finished work of a type can go by; nothing where no bill names it. */
function workOffers(
  definition: Row,
  entityId: string,
  chosen: (all: readonly Row[], id: string) => Choice[],
  fieldsOf: (entityId: string) => readonly Row[],
): Pick<
  NoBillYetOffer,
  'quantities' | 'stages' | 'bills' | 'billedQuantities'
> {
  const links = billLinksTo(definition, entityId);
  const measures = (id: string) =>
    chosen(
      fieldsOf(id).filter((field) =>
        MEASURES.includes(
          String((field.fieldType as { kind?: unknown } | undefined)?.kind),
        ),
      ),
      'fieldId',
    );
  if (!links.length)
    return { quantities: [], stages: [], bills: [], billedQuantities: [] };
  const type = (id: string) => label(definition, 'entities', 'entityId', id);
  return {
    quantities: measures(entityId),
    stages: rows(definition, 'stateMachines')
      .filter((one) => active(one) && target(one.entity) === entityId)
      .flatMap((one) => chosen(rows(one, 'states'), 'stateId')),
    bills: links.map((link) => ({
      value: String(link.relationId),
      label: `${type(target(link.sourceEntity))}: ${String(link.label ?? 'its link')}`,
    })),
    billedQuantities: links.flatMap((link) =>
      measures(target(link.sourceEntity)),
    ),
  };
}
const label = (def: Row, key: string, id: string, of: string) =>
  String(
    rows(def, key).find((one) => one[id] === of)?.label ?? 'something gone',
  );
const PRESSED =
  'The list “Expected and not here” shows it to whoever may read all of that. One press drafts a journal that takes itself back; a person posts it. Nothing is posted by itself, and no permission is added.';
/** What the approver reads for each rule that comes, changes or goes. */
export function noBillYetSentences(from: Row, to: Row): string[] {
  const before = noBillYetRulesOf(from);
  const after = noBillYetRulesOf(to);
  return [
    ...after
      .filter(
        (rule) =>
          JSON.stringify(rule) !==
          JSON.stringify(before.find(({ id }) => id === rule.id)),
      )
      .map((rule) => {
        const { records, period, counted } = rule;
        if (counted)
          return `“${rule.label}” says what is owed for “${sourcesBeside(to, NO_BILL_YET_ENGINE).find(({ sourceId }) => sourceId === counted.sourceId)?.label ?? 'a list'}” that is not paid yet: how much there was after the day up to which it is paid${counted.paid ? `, by “${label(to, 'fields', 'fieldId', counted.paid.dayFieldId)}” of a “${label(to, 'entities', 'entityId', counted.paid.entityId)}” or as a person says` : ', as a person says'}, at one average that a person of the company says. It shows how much in all and names nobody. ${PRESSED}`;
        if (records?.done)
          return `“${rule.label}” says which finished work has no bill yet. It looks at a “${label(to, 'entities', 'entityId', records.entityId)}” that has “${label(to, 'fields', 'fieldId', records.dayFieldId)}”, less what bills that name it say. What names an item of stock is left out: goods count when they are received. ${PRESSED}`;
        if (period)
          return `“${rule.label}” says which part of a “${label(to, 'entities', 'entityId', period.entityId)}” belongs to the months before it, by its days from “${label(to, 'fields', 'fieldId', period.fromFieldId)}” to “${label(to, 'fields', 'fieldId', period.toFieldId)}”. ${PRESSED}`;
        const what = records
          ? `a “${label(to, 'entities', 'entityId', records.entityId)}” by “${label(to, 'fields', 'fieldId', records.dayFieldId)}”${records.partyRelationId ? `, for each “${label(to, 'relations', 'relationId', records.partyRelationId)}” apart` : ''}`
          : 'the papers in the books, for each customer or supplier and account apart';
        return `“${rule.label}” says what is expected and not here. It looks at ${what}. One is expected when it came in at least ${String(rule.least)} of the last ${String(rule.months)} months${Number(rule.from) > 0 ? ` and comes to ${rule.from} or more` : ''}, and no longer after ${String(rule.stopAfter)} without it. The list “Expected and not here” shows it to whoever may read all of that. ${records ? 'Nothing is drafted for it.' : 'One press drafts a journal that takes itself back; a person posts it.'} Nothing is posted by itself, and no permission is added.`;
      }),
    ...before
      .filter((rule) => !after.some(({ id }) => id === rule.id))
      .map(
        (rule) =>
          `“${rule.label}” is no longer expected. Drafts and entries that were made stay, and so does what was said of it: it counts again when the same name is added again.`,
      ),
  ];
}

const pick =
  (
    key:
      | 'days'
      | 'parties'
      | 'amounts'
      | 'quantities'
      | 'stages'
      | 'bills'
      | 'billedQuantities'
      | 'periods'
      | 'listDays'
      | 'listMuches'
      | 'paidDays',
  ) =>
  (offer: unknown) =>
    (offer as NoBillYetOffer)[key];

/** ACCRUE-1 descriptor: one schema for the form and the drafter. */
export const noBillYetKind = defineChangeKind({
  kind: 'declareNoBillYet',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_NO_BILL_YET_INVALID',
    repairable: true,
    rules: [
      'declareNoBillYet without entity looks at the books, and only one rule may; with entity it needs one of its listed dates (day), and may name a listed link (party) and amountField. least and stopAfter are not above months. Finished work without a bill needs entity, day, party, billed and either amountField or quantity with price. A paper that says its days needs only entity, firstDay and lastDay. What is counted needs only list, listDay and listMuch, and may name paidDay with paidOn, two dates of one record type. A name that stands keeps what it looks at.',
    ],
  },
  replayEntity: (patch) => patch.entity ?? patch.label,
  targets: { key: 'noBillYetOffers', offers: noBillYetOffers },
  apply: applyNoBillYet,
  drafter: {
    input: NoBillYetPatch,
    guidance:
      'Use declareNoBillYet when what comes every month did not come. It shows a bill, an invoice or a report that is missing, finished work without a bill, and hours not paid yet. Leave out entity for what stands in the books by supplier or customer and account; name a listed entity with its day for any other record type, with party to keep each customer or supplier apart and amountField for its money. months, least, stopAfter and from are what counts as regular; leave them out for 6, 5, 2 and 0. Publishing it posts nothing. For finished work whose bill has not come name the type of the work with its day, party (the supplier), amountField or quantity with price, and billed (the link of a bill or its lines to it); stages narrows it. For a bill that says which days it is for name its type with firstDay and lastDay. For hours worked and not paid yet name a listed list with listDay and listMuch, and paidDay with paidOn where records say up to when it is paid and since when that is booked; people say the average themselves. To see it, save the list “Expected and not here”. remove yes takes one off by its name.',
    examples: [
      {
        kind: 'declareNoBillYet',
        label: 'Monthly bills',
        months: '6',
        least: '5',
      },
    ],
  },
  builder: {
    listed: true,
    reviewLabel: () => 'Expected and not here',
    fields: [
      {
        name: 'label',
        label: 'What it is called, for example Monthly bills',
        control: 'text',
        required: true,
        maxLength: 60,
      },
      {
        name: 'day',
        label: 'It came on this date',
        control: 'select',
        options: pick('days'),
      },
      {
        name: 'party',
        label: 'Each one apart for its',
        control: 'select',
        options: pick('parties'),
      },
      {
        name: 'amountField',
        label: 'Its amount',
        control: 'select',
        options: pick('amounts'),
      },
      {
        name: 'billed',
        label: 'Finished work: a bill names it by',
        control: 'select',
        options: pick('bills'),
      },
      {
        name: 'stages',
        label:
          'Finished work: it counts when it is (none: once it has its date)',
        control: 'checkboxes',
        options: pick('stages'),
      },
      {
        name: 'quantity',
        label: 'Finished work: how much of it',
        control: 'select',
        options: pick('quantities'),
      },
      {
        name: 'price',
        label: 'Finished work: the price of one',
        control: 'select',
        options: pick('amounts'),
      },
      {
        name: 'billedQuantity',
        label: 'Finished work: how much of it a bill says',
        control: 'select',
        options: pick('billedQuantities'),
      },
      {
        name: 'firstDay',
        label: 'A bill that says its days: the first day',
        control: 'select',
        options: pick('periods'),
      },
      {
        name: 'lastDay',
        label: 'A bill that says its days: the last day',
        control: 'select',
        options: pick('periods'),
      },
      {
        name: 'listDay',
        label: 'What is counted: its day',
        control: 'select',
        options: pick('listDays'),
      },
      {
        name: 'listMuch',
        label: 'What is counted: how much',
        control: 'select',
        options: pick('listMuches'),
      },
      {
        name: 'paidDay',
        label: 'What is counted: it is paid up to the latest',
        control: 'select',
        options: pick('paidDays'),
      },
      {
        name: 'paidOn',
        label: 'What is counted: that is in the books since',
        control: 'select',
        options: pick('paidDays'),
      },
      {
        name: 'months',
        label: 'Look back this many months (empty: 6)',
        control: 'text',
        maxLength: 2,
      },
      {
        name: 'least',
        label: 'It came in at least this many of them (empty: 5)',
        control: 'text',
        maxLength: 2,
      },
      {
        name: 'stopAfter',
        label: 'No longer expected after this many without it (empty: 2)',
        control: 'text',
        maxLength: 2,
      },
      {
        name: 'from',
        label: 'Only from this amount on (empty: any)',
        control: 'text',
        maxLength: 19,
      },
      {
        name: 'remove',
        label: 'Take the one with this name off instead',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, take it off' }],
      },
    ],
    offerInput: (offer) => {
      const { entityId, list } = offer as NoBillYetOffer;
      return {
        ...(entityId !== undefined && { entity: entityId }),
        ...(list !== undefined && { list }),
      };
    },
    offerLabel: (offer) => {
      const { label: name, rules } = offer as NoBillYetOffer;
      return `${name}${rules.length ? ` (now: ${rules.join(', ')})` : ''}`;
    },
  },
});
