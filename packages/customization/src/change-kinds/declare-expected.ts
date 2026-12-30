import { z } from 'zod';
import {
  boundExpected,
  expectedRulesOf,
  type ExpectedRule,
} from '../../../canonical-model/src/expected.js';
import { EXPECTED_START } from '../../../canonical-model/src/expected-work.js';
import {
  active,
  rows,
  target,
} from '../../../canonical-model/src/record-fact.js';
import { applyExpected } from '../apply/declare-expected.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** What can be looked at: the books, or one record type. */
export interface ExpectedOffer {
  /** Absent: what stands in the books. */
  readonly entityId?: string;
  readonly label: string;
  readonly days: readonly Choice[];
  readonly parties: readonly Choice[];
  readonly amounts: readonly Choice[];
  /** Rules it already has, by name. */
  readonly rules: readonly string[];
}

const whole = z.string().regex(/^[1-9]\d?$/u);
/** The persisted member, and the drafter input: a rule is known by its name;
 * naming one again changes it, `remove` takes it off. */
export const ExpectedPatch = z.strictObject({
  kind: z.literal('declareExpected'),
  label: z.string().trim().min(1).max(60),
  remove: z.literal('yes').optional(),
  entity: draftId.optional(),
  day: draftId.optional(),
  party: draftId.optional(),
  amount: draftId.optional(),
  months: whole.optional(),
  least: whole.optional(),
  stopAfter: whole.optional(),
  from: z
    .string()
    .regex(/^\d{1,14}(\.\d{1,4})?$/u)
    .optional(),
});

type Row = Readonly<Record<string, unknown>>;
export function expectedOffers(definition: Row): ExpectedOffer[] {
  const rules = expectedRulesOf(definition);
  const start: Omit<ExpectedRule, 'records'> = {
    id: 'x:expected.offer',
    label: 'offer',
    ...EXPECTED_START,
    from: '0',
  };
  const fits = (records: ExpectedRule['records']) =>
    typeof boundExpected(definition, {
      ...start,
      ...(records && { records }),
    }) !== 'string';
  const named = (entityId: string | undefined) =>
    rules
      .filter(({ records }) => records?.entityId === entityId)
      .map(({ label }) => label);
  const offers: ExpectedOffer[] = fits(undefined)
    ? [
        {
          label:
            'What stands in the books, by customer or supplier and account',
          days: [],
          parties: [],
          amounts: [],
          rules: named(undefined),
        },
      ]
    : [];
  const byType = new Map<string, Row[]>();
  for (const field of rows(definition, 'fields'))
    if (active(field)) {
      const id = target(field.entity);
      byType.set(id, [...(byType.get(id) ?? []), field]);
    }
  const types: ExpectedOffer[] = [];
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
      rules: named(entityId),
    });
  }
  return [
    ...offers,
    ...types.sort((a, b) =>
      a.label < b.label ? -1 : a.label > b.label ? 1 : 0,
    ),
  ];
}

const label = (def: Row, key: string, id: string, of: string) =>
  String(
    rows(def, key).find((one) => one[id] === of)?.label ?? 'something gone',
  );
/** What the approver reads for each rule that comes, changes or goes. */
export function expectedSentences(from: Row, to: Row): string[] {
  const before = expectedRulesOf(from);
  const after = expectedRulesOf(to);
  return [
    ...after
      .filter(
        (rule) =>
          JSON.stringify(rule) !==
          JSON.stringify(before.find(({ id }) => id === rule.id)),
      )
      .map((rule) => {
        const { records } = rule;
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

const pick = (key: 'days' | 'parties' | 'amounts') => (offer: unknown) =>
  (offer as ExpectedOffer)[key];

/** ACCRUE-1 descriptor: one schema for the form and the drafter. */
export const expectedKind = defineChangeKind({
  kind: 'declareExpected',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_EXPECTED_INVALID',
    repairable: true,
    rules: [
      'declareExpected without entity looks at the books, and only one rule may; with entity it needs one of its listed dates (day), and may name a listed link (party) and amount. least and stopAfter are not above months. A name that stands keeps its entity and party.',
    ],
  },
  replayEntity: (patch) => patch.entity ?? patch.label,
  targets: { key: 'expectedOffers', offers: expectedOffers },
  apply: applyExpected,
  drafter: {
    input: ExpectedPatch,
    guidance:
      'Use declareExpected when an owner wants to see what comes every month and did not come this time: a bill, an invoice, a report. Leave out entity for what stands in the books by supplier or customer and account; name a listed entity with its day for any other record type, with party to keep each customer or supplier apart and amount for its money. months, least, stopAfter and from are what counts as regular; leave them out for 6, 5, 2 and 0. Publishing it posts nothing. To see it, save the list “Expected and not here”. remove yes takes one off by its name.',
    examples: [
      {
        kind: 'declareExpected',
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
        name: 'amount',
        label: 'Its amount',
        control: 'select',
        options: pick('amounts'),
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
      const { entityId } = offer as ExpectedOffer;
      return entityId === undefined ? {} : { entity: entityId };
    },
    offerLabel: (offer) => {
      const { label: name, rules } = offer as ExpectedOffer;
      return `${name}${rules.length ? ` (now: ${rules.join(', ')})` : ''}`;
    },
  },
});
