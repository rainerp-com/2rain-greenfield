/**
 * GOODS-ODD-1: on the lines of an arrival people say how many came, how many of
 * them are refused, who bears those, and the price. What the stock engine reads
 * from the line, its quantity and what one costs, becomes two formulas of the
 * line. All of it is ordinary design: five fields, three formulas and two rules.
 *
 * What one good piece costs, where the good ones bear the refused, is rounded UP
 * at 18 places. The arrival rounds quantity x cost to the cent; that product is
 * then never below price x arrived and less than a billionth of a cent above it,
 * so it always rounds to the same cent, also from exactly half a cent. Borne by
 * the supplier, price x good / good is the price itself.
 */
import {
  pricedArrivals,
  quantityEntriesOf,
  saysRefused,
  type PricedArrival,
} from '../../../canonical-model/src/worked-arrival.js';
import type { DerivedValueTerm } from '../derived-value.js';
import { addDerivedValue } from './derived-value.js';
import { addField } from './field.js';
import {
  isTenantId,
  type Json,
  list,
  localOf,
  namespaceOf,
  type Outcome,
  refusal,
  slug,
  version,
} from './shared.js';
import { addValidation } from './validation.js';

/** The names of what a person fills in; the approver reads them too. */
export const REFUSED_GOODS_FIELDS = {
  arrived: 'Arrived',
  refused: 'Refused',
  bearer: 'Refused goods are borne by',
  price: 'Price of one',
  paid: 'Paid for',
} as const;
/** What each is called where the line has a field of that name already: one that
 * counts what arrived is often called just that. */
const OTHERWISE: Readonly<Record<keyof typeof REFUSED_GOODS_FIELDS, string>> = {
  arrived: 'Arrived in all',
  refused: 'Refused of these',
  bearer: 'Who bears the refused goods',
  price: 'Price of one, as billed',
  paid: 'Paid for in all',
};
export const REFUSED_GOODS_BEARERS = {
  supplier: 'The supplier',
  good: 'The good ones',
} as const;
export const REFUSED_GOODS_SENTENCES = {
  notOffered:
    'Refused goods are said on the lines of an arrival you built whose goods come in at a price.',
  declared: 'The lines of {Type} already say what is refused.',
  measured:
    'The lines of {Type} are bought in one unit and kept in another. Refused goods cannot be said on such lines yet.',
  fill: 'Say how many arrived and what one of them costs.',
  bound:
    'Refused goods are fewer than what arrived, and say who bears them: the supplier, or the good ones. What is refused whole is not received at all.',
} as const;

/** Company-built arrivals at a price on whose lines this can still be said. */
export const refusedGoodsHosts = (authored: Readonly<Json>) =>
  pricedArrivals(authored).filter(
    (one) =>
      isTenantId(one.entityId) &&
      isTenantId(one.lineEntityId) &&
      !saysRefused(authored, one) &&
      !quantityEntriesOf(authored, one.lineEntityId),
  );

const node = { schemaVersion: version } as const;
const read = (fieldId: string) =>
  ({ ...node, kind: 'field', fieldId, select: 'value' }) as const;
const compare = (operator: string, left: object, right: object) => ({
  ...node,
  kind: 'comparison',
  operator,
  left,
  right,
});

function words(text: string, arrival: { readonly label: string }) {
  return text.replaceAll('{Type}', arrival.label);
}

export function applyRefusedGoods(
  authored: Json,
  entity: string,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_STOCK_COSTS_INVALID', sentence);
  const arrival = pricedArrivals(authored).find(
    (one) => one.entityId === entity,
  );
  if (!arrival || !isTenantId(entity) || !isTenantId(arrival.lineEntityId))
    return fail(`${REFUSED_GOODS_SENTENCES.notOffered} (${entity})`);
  if (saysRefused(authored, arrival))
    return fail(words(REFUSED_GOODS_SENTENCES.declared, arrival));
  if (quantityEntriesOf(authored, arrival.lineEntityId))
    return fail(words(REFUSED_GOODS_SENTENCES.measured, arrival));
  return declare(authored, arrival, fail);
}

function declare(
  authored: Json,
  { lineEntityId: line, quantity, unitCost }: PricedArrival,
  fail: (sentence: string) => Outcome,
): Outcome | null {
  const own = localOf(line);
  const id = (kind: string, name: string) =>
    `${namespaceOf(authored)}:${kind}.${own}_${name}`;
  const places = (fieldId: string) => {
    const found = list(authored, 'fields').find((f) => f.fieldId === fieldId);
    return Number((found?.fieldType as Json | undefined)?.scale ?? 0);
  };
  const counted = places(quantity);
  const kept = places(unitCost);
  const taken = new Set(
    list(authored, 'fields').flatMap((f) =>
      String(f.fieldId).startsWith(id('field', ''))
        ? [f.fieldId, id('field', slug(String(f.label)))]
        : [],
    ),
  );
  const called = Object.fromEntries(
    Object.entries(REFUSED_GOODS_FIELDS).map(([name, label]) => [
      name,
      taken.has(id('field', slug(label)))
        ? OTHERWISE[name as keyof typeof OTHERWISE]
        : label,
    ]),
  ) as Readonly<Record<keyof typeof REFUSED_GOODS_FIELDS, string>>;
  const at = (name: keyof typeof called) => id('field', slug(called[name]));
  const F = {
    arrived: at('arrived'),
    refused: at('refused'),
    bearer: at('bearer'),
    price: at('price'),
    paid: at('paid'),
  };
  const bornByGood = id(
    'option',
    `${slug(called.bearer)}_${slug(REFUSED_GOODS_BEARERS.good)}`,
  );
  // A coarse cost would lose cents of what the good ones bear.
  if (kept < 9) return fail(REFUSED_GOODS_SENTENCES.notOffered);
  for (const field of [
    { label: called.arrived, type: 'decimal', scale: counted },
    { label: called.refused, type: 'decimal', scale: counted },
    {
      label: called.bearer,
      type: 'choice',
      options: Object.values(REFUSED_GOODS_BEARERS),
    },
    { label: called.price, type: 'decimal', scale: 6 },
    { label: called.paid, type: 'decimal', scale: counted },
  ]) {
    const refused = addField(
      authored,
      { kind: 'addField', entity: line, field } as never,
      [],
    );
    if (refused) return refused;
  }
  // What was asked of the two is asked of what a person types instead.
  authored.formulaRules = (
    (authored.formulaRules ?? []) as readonly Json[]
  ).map(
    (rule) =>
      JSON.parse(
        JSON.stringify(rule)
          .replaceAll(JSON.stringify(quantity), JSON.stringify(F.arrived))
          .replaceAll(JSON.stringify(unitCost), JSON.stringify(F.price)),
      ) as Json,
  );
  const term = (fieldId: string): DerivedValueTerm => ({
    kind: 'field',
    fieldId,
  });
  const nought: DerivedValueTerm = { kind: 'decimalLiteral', value: '0' };
  const refusedOrNone: DerivedValueTerm = {
    kind: 'conditional',
    when: {
      kind: 'compare',
      operator: 'greaterThan',
      left: term(F.refused),
      right: nought,
    },
    then: term(F.refused),
    else: nought,
    emptyIs: 'no',
  };
  const good: DerivedValueTerm = {
    kind: 'arithmetic',
    operator: 'subtract',
    left: term(F.arrived),
    right: refusedOrNone,
  };
  for (const [fieldId, expression] of [
    [quantity, good],
    // How many the supplier is paid for.
    [
      F.paid,
      {
        kind: 'conditional',
        when: {
          kind: 'compare',
          operator: 'equal',
          left: { kind: 'field', fieldId: F.bearer, as: 'choice' },
          right: { kind: 'textLiteral', value: bornByGood },
        },
        then: term(F.arrived),
        else: term(quantity),
        emptyIs: 'no',
      },
    ],
    // What they cost together, on each of the good ones.
    [
      unitCost,
      {
        kind: 'round',
        rounding: 'awayFromZero',
        scale: kept,
        operand: {
          kind: 'arithmetic',
          operator: 'divide',
          left: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: term(F.price),
            right: term(F.paid),
          },
          right: term(quantity),
        },
      },
    ],
  ] as const) {
    const refused = addDerivedValue(authored, {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: line,
      value: {
        kind: 'derived',
        fieldId,
        expression: expression as DerivedValueTerm,
        savedRecords: 'keep',
      },
    });
    if (refused) return refused;
  }
  const zero = {
    ...node,
    kind: 'literal',
    scalar: {
      kind: 'decimal',
      precision: 29,
      scale: counted,
      currency: null,
      unit: null,
      value: '0',
    },
  };
  const filled = (fieldId: string) => ({
    ...node,
    kind: 'required',
    operand: read(fieldId),
  });
  const saves = ['create', 'update'].map((act) => id('operation', act));
  for (const [name, message, anchors, predicate] of [
    [
      'arrived_filled',
      REFUSED_GOODS_SENTENCES.fill,
      [F.arrived, F.price],
      { ...node, kind: 'all', terms: [filled(F.arrived), filled(F.price)] },
    ],
    [
      'refused_bound',
      REFUSED_GOODS_SENTENCES.bound,
      [F.refused, F.bearer],
      {
        ...node,
        kind: 'any',
        terms: [
          { ...node, kind: 'not', term: filled(F.refused) },
          compare('equal', read(F.refused), zero),
          {
            ...node,
            kind: 'all',
            terms: [
              filled(F.bearer),
              compare('greaterThan', read(F.refused), zero),
              compare('lessThan', read(F.refused), read(F.arrived)),
            ],
          },
        ],
      },
    ],
  ] as const) {
    const refused = addValidation(authored, {
      kind: 'addValidation',
      whenThen: true,
      rule: {
        kind: 'validationRule',
        schemaVersion: version,
        ruleId: id('rule', name),
        targetId: line,
        boundOperationIds: saves,
        trigger: {
          kind: 'afterDefaultsOrChangedFields',
          schemaVersion: version,
        },
        absence: { kind: 'validationThreeValued', schemaVersion: version },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message,
        fieldAnchors: [...anchors],
        predicate,
      },
    } as never);
    if (refused) return refused;
  }
  return null;
}
