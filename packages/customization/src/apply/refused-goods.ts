/**
 * GOODS-ODD-1: on the lines of an arrival people say how many came, how many of
 * them are refused and not paid, how many refused ones the good ones bear, and
 * the price. What the stock engine reads from the line, its quantity and what
 * one costs, becomes two formulas of the line. All of it is ordinary design: four fields, two formulas and two rules.
 *
 * What one good piece costs, where the good ones bear the refused, is rounded UP
 * at 18 places. The arrival rounds quantity x cost to the cent; that product is
 * then never below price x arrived and less than a billionth of a cent above it,
 * so it always rounds to the same cent, also from exactly half a cent. Where
 * they bear none, it is the price itself.
 *
 * Nothing but the two that were typed until now is worked out: a new field that
 * is worked out could not come to a business that has arrivals already.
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
  notPaid: 'Refused, not paid',
  borne: 'Refused, borne by the good ones',
  price: 'Price of one',
} as const;
/** What each is called where the line has a field of that name already: one that
 * counts what arrived is often called just that. */
const OTHERWISE: Readonly<Record<keyof typeof REFUSED_GOODS_FIELDS, string>> = {
  arrived: 'Arrived in all',
  notPaid: 'Refused of these, not paid',
  borne: 'Refused of these, borne by the good ones',
  price: 'Price of one, as billed',
};
export const REFUSED_GOODS_SENTENCES = {
  notOffered:
    'Refused goods are said on the lines of an arrival you built whose goods come in at a price.',
  declared: 'The lines of {Type} already say what is refused.',
  measured:
    'The lines of {Type} are bought in one unit and kept in another. Refused goods cannot be said on such lines yet.',
  fill: 'Say how many arrived and what one of them costs.',
  bound:
    'Refused goods are fewer than what arrived, those that are not paid and those the good ones bear together. What is refused whole is not received at all.',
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
    notPaid: at('notPaid'),
    borne: at('borne'),
    price: at('price'),
  };
  // A coarse cost would lose cents of what the good ones bear.
  if (kept < 9) return fail(REFUSED_GOODS_SENTENCES.notOffered);
  for (const field of [
    { label: called.arrived, type: 'decimal', scale: counted },
    { label: called.notPaid, type: 'decimal', scale: counted },
    { label: called.borne, type: 'decimal', scale: counted },
    { label: called.price, type: 'decimal', scale: 6 },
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
  // A sum passes over what is empty.
  const sum = (...args: DerivedValueTerm[]): DerivedValueTerm => ({
    kind: 'call',
    name: 'total',
    args,
  });
  for (const [fieldId, expression] of [
    [
      quantity,
      {
        kind: 'arithmetic',
        operator: 'subtract',
        left: term(F.arrived),
        right: sum(term(F.notPaid), term(F.borne), nought),
      },
    ],
    // What is paid, the good ones and those they bear, on each of the good ones.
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
            right: sum(term(quantity), term(F.borne)),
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
  // More came than is refused, and neither number is below nothing.
  const within = {
    kind: 'test',
    when: {
      kind: 'all',
      terms: [
        ...[F.notPaid, F.borne].map((fieldId) => ({
          kind: 'compare',
          operator: 'greaterThanOrEqual',
          left: sum(nought, term(fieldId)),
          right: nought,
        })),
        {
          kind: 'compare',
          operator: 'lessThan',
          left: sum(nought, term(F.notPaid), term(F.borne)),
          right: term(F.arrived),
        },
      ],
    },
  } as const;
  const example = (arrived: string, notPaid: string, borne: string) => ({
    [F.arrived]: arrived,
    [F.notPaid]: notPaid,
    [F.borne]: borne,
  });
  const filled = (fieldId: string) => ({
    ...node,
    kind: 'required',
    operand: read(fieldId),
  });
  const saves = ['create', 'update'].map((act) => id('operation', act));
  for (const [name, message, anchors, predicate, examples] of [
    [
      'arrived_filled',
      REFUSED_GOODS_SENTENCES.fill,
      [F.arrived, F.price],
      { ...node, kind: 'all', terms: [filled(F.arrived), filled(F.price)] },
      undefined,
    ],
    [
      'refused_bound',
      REFUSED_GOODS_SENTENCES.bound,
      [F.notPaid, F.borne],
      {
        ...node,
        kind: 'comparison',
        operator: 'equal',
        left: { ...node, kind: 'worked', expression: within },
        right: {
          ...node,
          kind: 'literal',
          scalar: { kind: 'boolean', value: true },
        },
      },
      {
        passes: example('10', '1', '1'),
        refused: example('10', '5', '5'),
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
        ...(examples && { examples }),
      },
    } as never);
    if (refused) return refused;
  }
  return null;
}
