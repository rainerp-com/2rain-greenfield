/**
 * EXPLAIN-1: the change that says which entries are worth a look. One schema for
 * the form and the assistant. It names a source of the shared catalogue, or the
 * records of a list, and columns of it; it knows none of them itself.
 */
import { z } from 'zod';

import {
  engineCatalogue,
  engineSourceIndex,
  type EngineCatalogue,
  type EngineColumnDeclaration,
  type ProvidedSource,
} from '../../../canonical-model/src/engine-sources.js';
import {
  isOddAnswer,
  isOddFigure,
  ODD_KINDS,
  oddRulesOf,
  oddSourceProblem,
  rightTypes,
} from '../../../canonical-model/src/odd-rules.js';
import { withoutOddRules } from '../../../canonical-model/src/odd-source.js';
import { answersThereAre } from '../../../canonical-model/src/source-condition.js';
import { applyOddRule } from '../apply/declare-odd-rule.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

type Row = Record<string, unknown>;
interface Choice {
  readonly value: string;
  readonly label: string;
}
/** A source a rule can go over. What it has is worked out when it is asked. */
export interface OddRuleOffer {
  readonly source: string;
  readonly label: string;
  /** The rules it has already. */
  readonly rules: readonly Choice[];
}
/** The same with all that a rule can say of it, for a form or the assistant. */
export interface OddRuleOfferTold extends OddRuleOffer {
  /** Why no rule can go over it; nothing else is said then. */
  readonly why?: string;
  readonly days: readonly Choice[];
  readonly figures: readonly Choice[];
  readonly columns: readonly Choice[];
  /** An answer of a choice, as `column=answer`. */
  readonly answers: readonly Choice[];
  readonly right: readonly Choice[];
  readonly reasons: readonly Choice[];
}

const whole = z.string().regex(/^\d{1,3}$/u);
export const OddRulePatch = z.strictObject({
  kind: z.literal('declareOddRule'),
  source: draftId,
  /** A rule there is, to change it or take it off; without it a new one. */
  rule: draftId.optional(),
  label: z.string().trim().min(1).max(60).optional(),
  remove: z.literal('yes').optional(),
  how: z.enum(ODD_KINDS).optional(),
  day: draftId.optional(),
  figure: draftId.optional(),
  /** Only rows with these answers: `column=answer`, any of one column, and each
   * of several columns. */
  only: z.array(z.string().max(400)).max(40).optional(),
  months: whole.optional(),
  /** What rows are compared by: the answers that are the same, or the group. */
  by: z.array(draftId).max(6).optional(),
  days: whole.optional(),
  first: draftId.optional(),
  second: draftId.optional(),
  least: whole.optional(),
  must: z.enum(['above', 'below']).optional(),
  round: z.array(z.string().trim().max(120)).max(6).optional(),
  other: draftId.optional(),
  /** The text that holds the mark, on the type "it is right" is written on. */
  right: draftId.optional(),
  why: draftId.optional(),
});

const choices = (columns: readonly EngineColumnDeclaration[]): Choice[] =>
  columns.map(({ columnId, label }) => ({ value: columnId, label }));

const worked = new WeakMap<object, () => OddRuleOfferTold>();
/** All there is to say of one offer. */
export const oddRuleOfferTold = (offer: unknown): OddRuleOfferTold =>
  worked.get(offer as object)!();

function told(
  offer: OddRuleOffer,
  definition: Readonly<Row>,
  source: ProvidedSource | undefined,
): OddRuleOfferTold {
  const why = source
    ? oddSourceProblem(source)
    : `“${offer.label}” is not offered any more.`;
  const nothing = {
    days: [],
    figures: [],
    columns: [],
    answers: [],
    right: [],
    reasons: [],
  };
  if (!source || why !== null) return { ...offer, ...nothing, why: why! };
  const types = rightTypes(definition);
  return {
    ...offer,
    days: choices(source.columns.filter(({ value }) => value.kind === 'date')),
    figures: choices(source.columns.filter(isOddFigure)),
    columns: choices(source.columns.filter(isOddAnswer)),
    answers: source.columns.flatMap((column) =>
      column.known === 'shown'
        ? []
        : (answersThereAre(column) ?? []).map(({ optionId, label }) => ({
            value: `${column.columnId}=${optionId}`,
            label: `${column.label}: ${label}`,
          })),
    ),
    right: types.map(({ markFieldId, markLabel, label }) => ({
      value: markFieldId,
      label: `${label}, its mark in “${markLabel}”`,
    })),
    reasons: types.flatMap(({ label, texts }) =>
      texts.map(({ fieldId, label: text }) => ({
        value: fieldId,
        label: `${label}: ${text}`,
      })),
    ),
  };
}

export function oddRuleOffers(
  definition: Readonly<Row>,
  _past?: unknown,
  catalogue: EngineCatalogue = engineCatalogue(definition),
): OddRuleOffer[] {
  const index = engineSourceIndex(definition, () => catalogue);
  const rules = oddRulesOf(definition);
  return index.names
    .filter(({ sourceId }) => !sourceId.startsWith('northstar.odd:'))
    .map(({ sourceId, label }) => {
      const offer: OddRuleOffer = {
        source: sourceId,
        label,
        rules: rules
          .filter((rule) => rule.sourceId === sourceId)
          .map((rule) => ({ value: rule.id, label: rule.label })),
      };
      let known: OddRuleOfferTold | undefined;
      worked.set(
        offer,
        () =>
          (known ??= told(
            offer,
            definition,
            withoutOddRules(() => index.of(sourceId)),
          )),
      );
      return offer;
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

const HOW: Readonly<Record<(typeof ODD_KINDS)[number], string>> = {
  twice: 'the same twice',
  together: 'two answers that never stood together before',
  side: 'on the wrong side of zero',
  round: 'a round sum',
  month: 'two of its days lie in two months',
};
const possible = (offer: unknown) => oddRuleOfferTold(offer).why === undefined;
const NOW = { rule: 'Nothing chosen: a new rule' };

export const oddRuleKind = defineChangeKind({
  kind: 'declareOddRule',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_ODD_RULE_INVALID',
    repairable: true,
    rules: [
      'declareOddRule names a listed source and columns of it: day is one of its days, figure an amount or a quantity. how says the kind and what else it needs: twice needs by and days; together needs first, second and least; side needs must, or by and least; round needs round, each as "CAD 100 from 500"; month needs other, another day. A new rule needs a label no other rule has. Naming rule changes the whole of that rule, or takes it off with remove "yes". right is a listed text on a record type that belongs to one company. A source listed with why takes no rule, and no more than 20 rules stand in one design.',
    ],
  },
  replayEntity: (patch) => patch.source,
  targets: { key: 'oddRuleOffers', offers: oddRuleOffers },
  apply: (authored, patch) => applyOddRule(authored, patch),
  drafter: {
    input: OddRulePatch,
    guidance:
      'Find entries worth a look: the same twice, an unusual account. One rule for each; the list "Odd entries" (draft it with saveListView over its source once a rule stands) shows what they find. twice: rows alike in the columns of by, with the same figure, at most days after each other (0 = the same day; more finds weekly and monthly things too). together: first and second never stood together before, though first stood with others at least `least` times. side: on the other side of zero than all before it with the same by, or than must says. round: multiples of a step, at least so large, for each currency or unit. month: day and other lie in two months. months (1 to 24) is how far back a row is compared. only keeps to rows with these answers, copied from answers. right, when the person wants to say "it is right": the text for the mark on a record type of the company, with nothing else that must be filled in. A rule changes, posts and refuses nothing.',
    examples: [
      {
        kind: 'declareOddRule',
        source: 'northstar.app:source.records_of_custom_example_list',
        label: 'The same twice',
        how: 'twice',
        day: 'northstar.app:field.custom_example_day',
        figure: 'northstar.app:field.custom_example_amount',
        by: ['northstar.app:field.custom_example_name'],
        days: '0',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Worth a look: “${label}”` : 'Worth a look',
    fields: [
      {
        name: 'rule',
        label: `Change this rule (${NOW.rule.toLowerCase()})`,
        control: 'select',
        options: (offer) => (offer as OddRuleOffer).rules,
      },
      {
        name: 'remove',
        label: 'Take that rule off',
        control: 'select',
        options: (offer) =>
          (offer as OddRuleOffer).rules.length
            ? [{ value: 'yes', label: 'Yes' }]
            : [],
      },
      {
        name: 'label',
        label: 'Its name, for example The same twice',
        control: 'text',
        maxLength: 60,
      },
      {
        name: 'how',
        label: 'A row is worth a look when it is',
        control: 'select',
        options: () => ODD_KINDS.map((value) => ({ value, label: HOW[value] })),
        shown: possible,
      },
      {
        name: 'figure',
        label: 'The amount or quantity (a row of 0 is never worth a look)',
        control: 'select',
        options: (offer) => oddRuleOfferTold(offer).figures,
      },
      {
        name: 'day',
        label:
          'The day of a row (only rows of the days somebody looks at are judged)',
        control: 'select',
        options: (offer) => oddRuleOfferTold(offer).days,
      },
      {
        name: 'only',
        label:
          'Only rows with these answers (nothing ticked: every row; several of one column: any of them)',
        control: 'checkboxes',
        options: (offer) => oddRuleOfferTold(offer).answers,
      },
      {
        name: 'by',
        label:
          'The same twice: alike in these. Wrong side: compared with the others alike in these',
        control: 'checkboxes',
        options: (offer) => oddRuleOfferTold(offer).columns,
      },
      {
        name: 'days',
        label:
          'The same twice: at most so many days after each other (0: on the same day)',
        control: 'text',
        maxLength: 2,
      },
      {
        name: 'first',
        label: 'Never together: this one',
        control: 'select',
        options: (offer) => oddRuleOfferTold(offer).columns,
      },
      {
        name: 'second',
        label: 'Never together: with this one',
        control: 'select',
        options: (offer) => oddRuleOfferTold(offer).columns,
      },
      {
        name: 'least',
        label:
          'Never together, wrong side: after at least so many others before it',
        control: 'text',
        maxLength: 3,
      },
      {
        name: 'must',
        label: 'Wrong side: every row has to stand',
        control: 'select',
        options: () => [
          { value: 'above', label: 'above zero' },
          { value: 'below', label: 'below zero' },
        ],
      },
      {
        name: 'round',
        label:
          'Round sums, one for each currency or unit, for example CAD 100 from 500 (100 from 500, where there is one unit only)',
        control: 'texts',
        places: 3,
        maxLength: 120,
      },
      {
        name: 'other',
        label: 'Two months: the other day',
        control: 'select',
        options: (offer) => oddRuleOfferTold(offer).days,
      },
      {
        name: 'months',
        label: 'Compare with how many months before (1 to 24; empty: 12)',
        control: 'text',
        maxLength: 2,
      },
      {
        name: 'right',
        label:
          'Where “It is right” is written down (nothing chosen: nobody can say it)',
        control: 'select',
        options: (offer) => oddRuleOfferTold(offer).right,
      },
      {
        name: 'why',
        label: 'and the reason in',
        control: 'select',
        options: (offer) => oddRuleOfferTold(offer).reasons,
      },
    ],
    offerInput: (offer) => ({ source: (offer as OddRuleOffer).source }),
    offerLabel: (offer) => {
      const { label, rules } = offer as OddRuleOffer;
      return `${label}${rules.length ? ` (now: ${rules.map((one) => one.label).join(', ')})` : ''}`;
    },
    offerNote: (offer) => oddRuleOfferTold(offer).why ?? null,
    listed: true,
  },
});
