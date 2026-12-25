/**
 * MARKUP-1: a price made of a cost on the line itself, by a percentage or the
 * owner's table, as Customize, the compiler and the exact arithmetic see it.
 * On PostgreSQL: test/postgres/mark-up.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { hiddenWith } from '../../packages/canonical-model/src/role-reads.js';
import {
  MARKED_UP_OPERATION_READER,
  startingValueCopies,
  startingValues,
  type CompiledStartingValue,
} from '../../packages/canonical-model/src/starting-value-schema.js';
import {
  keepSince,
  notTypedOver,
  sinceThen,
  startingValueOf,
  typedOver,
} from '../../packages/canonical-model/src/starting-value.js';
import * as customization from '../../packages/customization/src/index.js';
import { startingValueChangeSentences } from '../../packages/customization/src/starting-value-offers.js';
import {
  banded,
  beside,
  COSTS,
  delivery,
  field,
  MARK_UP_RULES,
  MARK_UP_TYPES,
  orderedCost,
  plus25,
  TABLE,
  travel,
} from '../helpers/mark-up-fixture.js';
import { hide, technicianRole } from '../helpers/role-reads-fixture.js';
import {
  changeSet,
  hourlyRule,
  sellingRule,
  startingPatches,
} from '../helpers/starting-values-fixture.js';

type Json = Record<string, unknown>;
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const applied = (from: Json, ...changes: unknown[]) => {
  const outcome = customization.applyCustomizationPatches(
    from,
    changes.map(parse),
  );
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return (outcome as { authored: Json }).authored;
};
const types = applied(shipped, ...MARK_UP_TYPES.map((one) => one.draft()));
const base = applied(types, MARK_UP_RULES[0]!.draft());
const refused = (...changes: unknown[]) => {
  const outcome = customization.applyCustomizationPatches(
    base,
    changes.map(parse),
  );
  assert.equal(outcome.status, 'refused');
  return (outcome as { message: string }).message;
};
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never);
const rung = (source: Json) =>
  Math.max(0, ...postingOperationReaderFloors(normal(source)));
const bound = (source: Json) => {
  const outcome = bindLineTotals(normal(source));
  assert.equal(outcome.status, 'bound', JSON.stringify(outcome));
  return startingValues(
    (
      outcome as unknown as {
        binding: {
          resolved: ReadonlyMap<string, readonly CompiledStartingValue[]>;
        };
      }
    ).binding.resolved.get(`northstar.app:entity.${COSTS}`),
  );
};

const rule = (percent: string) =>
  ({
    kind: 'start',
    fieldId: 'f',
    sourceFieldId: 's',
    percent,
    basisFieldId: 'b',
    referenceValueFieldId: 'k',
    names: { source: 'Cost' },
    decimal: { precision: 20, scale: 2 },
  }) as CompiledStartingValue;

test('so many percent on top of a cost, or off it, rounded once to the cent', () => {
  assert.deepEqual(startingValueOf(rule('25'), { source: '120.00' }), {
    value: '150',
    basis: 'Cost 120.00 plus 25 %',
  });
  for (const [percent, cost, sells] of [
    ['30', '31.20', '40.56'],
    ['30', '22', '28.6'],
    ['20', '120', '144'],
    ['20', '135', '162'],
    ['12.5', '0.99', '1.11'],
    ['-10', '120', '108'],
    ['25', '0', '0'],
  ])
    assert.equal(
      startingValueOf(rule(percent!), { source: cost! }).value,
      sells,
      `${cost!} and ${percent!} %`,
    );
  assert.equal(
    startingValueOf(rule('-10'), { source: '120' }).basis,
    'Cost 120.00 less 10 %',
  );
  assert.deepEqual(startingValueOf(rule('25'), { source: null }), {
    value: null,
    basis: 'Nothing in “Cost”',
  });
});

test('what the price would be now is said beside it, once', () => {
  const now = startingValueOf(rule('25'), { source: '135' });
  const said = sinceThen('Cost 120.00 plus 25 %', now, '150');
  assert.equal(
    said,
    'Cost 120.00 plus 25 %. Since then: Cost 135.00 plus 25 %, which makes 168.75, 18.75 more than here. Empty this field and save to take that',
  );
  assert.equal(notTypedOver(said), 'Cost 120.00 plus 25 %');
  assert.equal(
    notTypedOver(sinceThen(typedOver({ value: '1', basis: 'x' }), now, '1')),
    'x',
  );
  assert.match(
    sinceThen('Cost 135.00 plus 20 %', { value: '132', basis: 'b' }, '144')!,
    /which makes 132\.00, 12\.00 less than here/u,
  );
  assert.equal(
    sinceThen('a', { value: null, basis: 'Nothing in “Cost”' }, '1'),
    'a. Since then: Nothing in “Cost”',
  );
  assert.equal(keepSince('Cost 120.00 plus 25 %', said), said);
  assert.equal(keepSince('Cost', 'Cost'), 'Cost');
});

test('the binder: the ordered cost comes first, currencies are compared, one field needs none', () => {
  const rules = bound(
    applied(base, ...MARK_UP_RULES.slice(1).map((one) => one.draft())),
  );
  assert.equal(rules[0]!.fieldId, orderedCost.fieldId);
  assert.deepEqual(rules[0]!.currencies, {
    own: {
      via: [`northstar.app:relation.${COSTS}_parent`],
      fieldId: field('custom_repairs_currency'),
    },
    source: {
      via: [
        `northstar.app:relation.${COSTS}_ordered_as`,
        'northstar.app:relation.custom_work_orders_lines_parent',
      ],
      fieldId: field('custom_work_orders_currency'),
    },
  });
  const by = (fieldId: string) => rules.find((one) => one.fieldId === fieldId)!;
  assert.equal(by(plus25.fieldId).relationId, undefined);
  assert.equal(by(plus25.fieldId).percent, '25');
  assert.equal(by(plus25.fieldId).currencies, undefined);
  assert.deepEqual(by(banded.fieldId).currencies?.bands, { code: 'CAD' });
  assert.equal(by(travel.fieldId).names.source, 'Worked out');
  assert.deepEqual(by(travel.fieldId).currencies?.source, { code: 'CAD' });
});

test('only the new forms ask for a newer runtime', () => {
  const old = applied(shipped, changeSet(startingPatches()));
  assert.ok(
    rung(applied(old, hourlyRule, sellingRule)) < MARKED_UP_OPERATION_READER,
  );
  for (const one of [plus25, orderedCost])
    assert.ok(rung(applied(base, one)) >= MARKED_UP_OPERATION_READER);
  assert.ok(
    rung(applied(old, { ...sellingRule, markUp: undefined, percent: '25' })) >=
      MARKED_UP_OPERATION_READER,
  );
});

test('what cannot hold is refused in words', () => {
  const { percent: _, ...bare } = plus25 as Json;
  for (const [change, why] of [
    [bare, /the same as Cost\. Choose a percentage or a mark-up table/u],
    [
      { ...plus25, markUp: TABLE },
      /a percentage or a mark-up table, not both/u,
    ],
    [{ ...plus25, percent: '0' }, /a percentage that is not 0/u],
    [{ ...plus25, percent: '-100' }, /takes off less than everything/u],
    [
      { ...plus25, from: beside(COSTS, 'price') },
      /starts from another field of this record/u,
    ],
    [
      { ...plus25, otherwiseAmount: '95' },
      /not known in which currency the amount for “where there is none”/u,
    ],
    [
      { ...plus25, otherwise: beside(COSTS, 'cost') },
      /field of a linked record/u,
    ],
  ] as const)
    assert.match(refused(change), why);
  // A price made of a price made of a cost, and one that goes round.
  assert.match(
    refused(plus25, { ...banded, from: beside(COSTS, 'price') }),
    /Price starts from another field of this record itself/u,
  );
  const round = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: travel.entity,
    value: {
      kind: 'derived',
      fieldId: field(`${COSTS}_cost`),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: field(`${COSTS}_price`) },
        right: { kind: 'field', fieldId: field(`${COSTS}_distance`) },
      },
    },
  };
  assert.match(refused(round, plus25), /worked out from Price/u);
});

test('hiding the cost hides the price and the note; a mark-up may be shown over it', () => {
  const design = normal(applied(base, plus25));
  const cost = field(`${COSTS}_cost`);
  const hidden = hiddenWith(design, [cost]);
  for (const id of [
    plus25.fieldId,
    `${plus25.fieldId}_looked_up`,
    `${plus25.fieldId}_comes_from`,
  ])
    assert.ok(hidden.has(id), id);
  const shown = hiddenWith(design, [cost], [plus25.fieldId]);
  assert.ok(!shown.has(plus25.fieldId));
  assert.ok(shown.has(`${plus25.fieldId}_comes_from`));
  // The tick is drafted for a percentage as for a table.
  const role = parse(technicianRole(base));
  const ticked = applied(applied(applied(base, plus25), role), {
    ...hide(COSTS, cost),
    shownPrices: [plus25.fieldId],
  });
  assert.match(
    JSON.stringify(ticked.roleReads),
    /"shownFieldIds":\["[^"]*_price"\]/u,
  );
  // A percentage is a mark-up: the price is never the cost as it is.
  assert.deepEqual(startingValueCopies(rule('25')), []);
});

test('the form offers an amount beside it, and the approver reads what happens', () => {
  const offers =
    customization.customizationTargets(normal(base) as never)
      .startingValueOffers ?? [];
  const price = offers.find((one) => one.fieldId === plus25.fieldId)!;
  const from = price.sources.map(({ value }) => value);
  assert.ok(from.includes(plus25.from));
  assert.ok(!from.includes(beside(COSTS, 'price')));
  assert.equal(price.currencyNamed, true);
  assert.deepEqual(
    price.markUps.map(({ value }) => value),
    [TABLE],
  );
  assert.ok(offers.some((one) => one.fieldId === delivery.fieldId));
  const text = startingValueChangeSentences(
    normal(base) as unknown as Json,
    normal(applied(base, plus25, orderedCost)) as unknown as Json,
  ).join('\n');
  assert.match(text, /“Price” on Other costs starts as “Cost” plus 25 %\./u);
  assert.match(
    text,
    /A later change of “Cost” does not change it on a saved record\. .* a person who empties “Price” and saves takes that\./u,
  );
  assert.match(text, /Nothing is converted: .* stays empty and says so/u);
});
