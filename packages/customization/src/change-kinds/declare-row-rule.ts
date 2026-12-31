import { z } from 'zod';
import {
  conditionSchema,
  PLAIN_CONDITION_SCALARS,
} from '../../../canonical-model/src/condition.js';
import {
  engineCatalogue,
  engineSourceIndex,
  type EngineCatalogue,
  listable,
} from '../../../canonical-model/src/engine-sources.js';
import { active, rows } from '../../../canonical-model/src/record-fact.js';
import {
  archiveOf,
  createOf,
  ofOneCompany,
  ROW_RULE_AMOUNT,
  rowRulesIn,
  type RowRule,
} from '../../../canonical-model/src/row-rule.js';
import { applyRowRule, journalBinding } from '../apply/declare-row-rule.js';
import { takeWritten } from '../row-rule-parts.js';
import { fieldsWritten, saidOfWhole } from '../row-rule-learnt.js';
import { shortOf } from '../row-rule-words.js';
import { defineChangeKind } from './descriptor.js';
import { draftId, draftName } from './draft-ids.js';

const day = z.string().regex(/^(?:[1-9]|[12]\d|3[01])$/u);
const lines = z.string().max(4_000);
/** The persisted member (and the drafter input: the model emits it as is). */
export const RowRulePatch = z.strictObject({
  kind: z.literal('declareRowRule'),
  /** The rule that is changed; left out for a new one. */
  rule: draftId.optional(),
  /** Left out, with `rule`: it is taken off. */
  label: draftName.optional(),
  source: draftId.optional(),
  make: draftId.optional(),
  direction: z.enum(['out', 'in']).optional(),
  words: z.string().min(1).max(100).optional(),
  exactly: z.string().regex(ROW_RULE_AMOUNT).optional(),
  most: z.string().regex(ROW_RULE_AMOUNT).optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/u)
    .optional(),
  fromDay: day.optional(),
  toDay: day.optional(),
  when: conditionSchema(PLAIN_CONDITION_SCALARS).optional(),
  once: z.enum(['week', 'month']).optional(),
  alone: z.literal('yes').optional(),
  parts: lines.optional(),
  fields: lines.optional(),
  then: lines.optional(),
});

interface Named {
  readonly value: string;
  readonly label: string;
}
/** A rule that is there, or a new one, and what it can be for. */
export interface RowRuleOffer {
  readonly now: RowRule | null;
  /** The rule as the form shows it again. */
  readonly said: Readonly<Record<string, unknown>>;
  readonly sources: readonly Named[];
  readonly makes: readonly Named[];
}

export function rowRuleOffers(
  definition: Readonly<Record<string, unknown>>,
  _past?: unknown,
  catalogue: EngineCatalogue = engineCatalogue(definition),
): RowRuleOffer[] {
  const index = engineSourceIndex(definition, () => catalogue);
  const operations = rows(definition, 'operations');
  // Its own engines first, then the lists of records a company keeps itself.
  const sources = [
    ...listable(catalogue.sources).filter(
      ({ carries }) => carries !== undefined,
    ),
    ...index.names.flatMap(({ sourceId }) => {
      if (!/:source\.records_of_custom_/u.test(sourceId)) return [];
      const one = index.of(sourceId);
      return one?.carries ? [one] : [];
    }),
  ].map(({ sourceId, label }) => ({ value: sourceId, label }));
  const makes = rows(definition, 'entities').flatMap((one) => {
    const entityId = String(one.entityId);
    return active(one) &&
      createOf(operations, entityId) &&
      ofOneCompany(definition, entityId) &&
      (journalBinding(definition as never, entityId) !== null ||
        (/:entity\.custom_/u.test(entityId) && archiveOf(operations, entityId)))
      ? [{ value: entityId, label: String(one.label) }]
      : [];
  });
  if (!sources.length || !makes.length) return [];
  const said = (rule: RowRule): Readonly<Record<string, unknown>> => {
    const { make, amount } = rule;
    const binding = journalBinding(definition as never, make.entityId);
    const source = index.of(rule.sourceId);
    const { when, ...short } = shortOf(rule.when, source?.carries);
    return {
      label: rule.label,
      source: rule.sourceId,
      make: make.entityId,
      direction: rule.direction,
      ...(amount && {
        [amount.is === 'equal' ? 'exactly' : 'most']: amount.value,
      }),
      currency:
        amount?.currency ??
        make.lines?.parts.flatMap(({ take }) =>
          take.kind === 'amount' ? [take.currency] : [],
        )[0],
      ...short,
      ...(when && { when }),
      once: rule.once,
      alone: rule.alone && 'yes',
      ...(binding
        ? {
            parts: make.lines?.asks
              ? undefined
              : make.lines?.parts
                  .map(
                    ({ take, fields }) =>
                      `${fields.flatMap(({ fieldId, value }) => (fieldId === binding.roles.account && value.from === 'fixed' ? [value.value] : [])).join('')}${takeWritten(take)}`,
                  )
                  .join('\n'),
            // What it says of the whole entry, or a change would lose it.
            fields:
              source &&
              fieldsWritten(saidOfWhole(rule, binding, source), source.carries),
          }
        : {
            fields: fieldsWritten(make.fields, source?.carries),
            then: make.then.join('\n'),
          }),
    };
  };
  return [
    { now: null, said: {}, sources, makes },
    ...rowRulesIn(definition).map((now) => ({
      now,
      said: said(now),
      sources,
      makes,
    })),
  ];
}
const now = (name: string) => (offer: unknown) => {
  const value = (offer as RowRuleOffer).said[name];
  return typeof value === 'string' ? value : '';
};
const NOTHING = { value: '', label: 'Nothing said' };

/** BANK-RULES-1 descriptor: one schema for the form and the drafter. */
export const rowRuleKind = defineChangeKind({
  kind: 'declareRowRule',
  upgrade: true,
  takenOff: { holds: ['check', 'money'] },
  refusal: {
    code: 'CUSTOMIZE_ROW_RULE_INVALID',
    repairable: true,
    rules: [
      'declareRowRule takes source and make from rowRuleOffers, and a label no other rule has. With rule it changes that one; with rule and no label it is taken off. exactly or most, never both, needs currency and direction, and an amount in parts needs currency. alone needs direction, exactly or most, and words, days or when, and a rule that is live already: with rule, in a change of its own. parts has one account on each line, and exactly one of them takes what is left.',
    ],
  },
  // A replay that is refused names the rule the destination does not take.
  replayBlockingId: { expected: (patch) => patch },
  targets: { key: 'rowRuleOffers', offers: rowRuleOffers },
  apply: applyRowRule,
  drafter: {
    input: RowRulePatch,
    guidance:
      'What is made of a row of a list, such as a line of a bank statement. direction: out or in. words: words that stand in the text. exactly or most: the amount, or the most it may be. fromDay and toDay: days of its month, "first week" is 1 to 7. once: "month" where it comes once a month. alone "yes" only for a rule that is there already (rule), and only when the person asked for it to go by itself. parts, one account on each line: "6050" alone takes all or what is left, "5400 80%" a share, "6100 12.50" an amount, "5900 6% a year of 2500" a month of interest on what account 2500 owes. Without words, an amount and parts it is only offered to a person at a row, who says the parts. For a record type of the company: fields, one on each line, "Field = Column" or "Field = "words"", and then, the names of its actions. Examples: "book the rent", "fuel is 80 % shop, 20 % van", "split the loan payment". Never guess an account number or a percent: ask.',
    examples: [
      {
        kind: 'declareRowRule',
        label: 'Rent',
        source: 'northstar.bank:source.lines',
        make: 'northstar.app:entity.custom_entry_draft',
        direction: 'out',
        words: 'RENT',
        exactly: '850.00',
        currency: 'CAD',
        fromDay: '1',
        toDay: '7',
        once: 'month',
        parts: '6050',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `Rule for rows: ${label}`,
    fields: [
      {
        name: 'label',
        label: 'What the rule is called (empty: take it off)',
        control: 'text',
        maxLength: 80,
        now: now('label'),
      },
      {
        name: 'source',
        label: 'For the rows of',
        control: 'select',
        options: (offer) => (offer as RowRuleOffer).sources,
        now: now('source'),
      },
      {
        name: 'direction',
        label: 'Money',
        control: 'select',
        options: () => [
          NOTHING,
          { value: 'out', label: 'Goes out' },
          { value: 'in', label: 'Comes in' },
        ],
        now: now('direction'),
      },
      {
        name: 'words',
        label: 'These words stand in its text',
        control: 'text',
        maxLength: 100,
        now: now('words'),
      },
      {
        name: 'exactly',
        label: 'The amount is exactly',
        control: 'text',
        maxLength: 22,
        now: now('exactly'),
      },
      {
        name: 'most',
        label: 'Or the amount is at most',
        control: 'text',
        maxLength: 22,
        now: now('most'),
      },
      {
        name: 'currency',
        label: 'In the currency, such as CAD',
        control: 'text',
        maxLength: 3,
        now: now('currency'),
      },
      {
        name: 'fromDay',
        label: 'From this day of its month (1 to 31)',
        control: 'text',
        maxLength: 2,
        now: now('fromDay'),
      },
      {
        name: 'toDay',
        label: 'To this day of its month (31: the last)',
        control: 'text',
        maxLength: 2,
        now: now('toDay'),
      },
      {
        name: 'make',
        label: 'It makes',
        control: 'select',
        options: (offer) => (offer as RowRuleOffer).makes,
        now: now('make'),
      },
      {
        name: 'parts',
        label:
          'It goes to these accounts, one on each line: 6050, or 5400 80% and then 5410 (empty: a person says it at the row)',
        control: 'textarea',
        maxLength: 4_000,
        now: now('parts'),
      },
      {
        name: 'fields',
        label:
          'For another record its fields, one on each line, such as Place = Words, or Kind = "Visit"; for an entry only what the whole of it says beside its accounts',
        control: 'textarea',
        maxLength: 4_000,
        now: now('fields'),
      },
      {
        name: 'then',
        label: 'And its actions that follow, one on each line',
        control: 'textarea',
        maxLength: 4_000,
        now: now('then'),
      },
      {
        name: 'once',
        label: 'It comes once in a',
        control: 'select',
        options: () => [
          NOTHING,
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
        ],
        now: now('once'),
      },
      {
        name: 'alone',
        label: 'Who books it',
        control: 'select',
        options: () => [
          { value: '', label: 'A person is always asked' },
          {
            value: 'yes',
            label:
              'By itself, when nothing else is possible (for a rule that is there already; nothing starts it before the owner opened it)',
          },
        ],
        now: now('alone'),
      },
    ],
    offerInput: (offer) => {
      const { now: rule, said } = offer as RowRuleOffer;
      return rule
        ? { rule: rule.ruleId, ...(said.when ? { when: said.when } : {}) }
        : {};
    },
    offerLabel: (offer) =>
      (offer as RowRuleOffer).now?.label ?? 'A new rule for rows',
    listed: true,
  },
});
