/**
 * DEMAND-1: the declaration "this record type holds what is likely to come", on
 * types no code names: its refusals, its sentences, the lists and the button it
 * brings, and the form and the drafter.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  engineCatalogue,
  expectedNumbersOf,
  normalizeApplicationPackage,
  plannedNumbersOf,
  tickedTypes,
} from '../../packages/canonical-model/src/index.js';
import { expectedSourceIds } from '../../packages/canonical-model/src/expected-source.js';
import {
  MADE_PLAN_SOURCE,
  TO_ORDER_SOURCE,
} from '../../packages/canonical-model/src/buying-needs-source.js';
import * as customization from '../../packages/customization/src/index.js';
import { expectedNeedSentences } from '../../packages/customization/src/apply/declare-expected-need.js';
import { expectedNeedKind } from '../../packages/customization/src/change-kinds/index.js';
import { expectedNeedOffers } from '../../packages/customization/src/change-kinds/declare-expected-need.js';
import {
  beforeExpected,
  DREAM,
  DREAM_LISTS,
  DREAMS,
  EXPECTED,
  FIRINGS,
  FIRING_THING,
  NEEDED_ON,
  OUTLOOK,
  OUTLOOK_THING,
  outlook,
  SALE,
  TRYING,
} from '../helpers/expected.js';
import {
  changed,
  entity,
  JOB,
  ns,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';

const plain = beforeExpected();
const expecting = changed(plain, EXPECTED);
const refused = (authored: Json, patch: unknown): string => {
  const applied = customization.applyCustomizationPatches(
    authored,
    [customization.CustomizationPatchSchema.parse(patch)],
    undefined,
    true,
  ) as unknown as { status: string; code: string; message: string };
  assert.equal(
    applied.status,
    'refused',
    JSON.stringify(applied).slice(0, 300),
  );
  assert.equal(applied.code, 'CUSTOMIZE_EXPECTED_NEED_INVALID');
  return applied.message;
};

test('one key on the list of the numbers, and nothing without it', () => {
  assert.deepEqual(expectedNumbersOf(plain), []);
  const [one] = expectedNumbersOf(normalizeApplicationPackage(expecting));
  assert.equal(one!.entityId, entity(OUTLOOK));
  assert.equal(one!.pastEntityId, entity(FIRINGS));
  assert.deepEqual(one!.eats, [
    { entity: entity(SALE), not: EXPECTED.eatsNot },
  ]);
  assert.equal(plannedNumbersOf(expecting)!.entityId, entity(OUTLOOK));
  assert.deepEqual(
    changed(expecting, {
      kind: EXPECTED.kind,
      entity: EXPECTED.entity,
      expecting: 'no',
    }),
    plain,
  );
});

test('what it refuses, each in words', () => {
  const with_ = (more: Json) => refused(plain, { ...EXPECTED, ...more });
  assert.match(
    with_({ entity: entity('item') }),
    /Choose a record type you built/u,
  );
  assert.match(with_({ thing: FIRING_THING }), /to the thing it is about/u);
  assert.match(
    with_({ day: outlook('maybe') }),
    /the day an expected number begins/u,
  );
  // Two a year are 0.17 a month: a field for whole numbers holds none of that.
  assert.match(with_({ likely: outlook('pieces') }), /for what is likely/u);
  assert.match(with_({ madeBy: outlook('name') }), /none of them in the name/u);
  assert.match(with_({ low: outlook('maybe') }), /a field of its own/u);
  assert.match(
    with_({ ahead: '60'.replace('60', '52'), every: 'month' }),
    /from 1 to 12/u,
  );
  assert.match(
    with_({ past: relation(`${OUTLOOK}_what`) }),
    /Choose a listed record type for the past/u,
  );
  assert.match(with_({ pastDay: NEEDED_ON }), /for the day it counts on/u);
  assert.match(
    refused(plain, { ...EXPECTED, eats: undefined, eatsNot: undefined }),
    /Say which orders the numbers stand for: Client orders/u,
  );
  // What a record takes that makes something is no order of a customer.
  assert.match(
    with_({ eats: [entity(JOB)] }),
    /Records that make something are none/u,
  );
  assert.match(
    with_({ eatsNot: [`${ns}state.${JOB}_draft`] }),
    /stages of the orders the numbers stand for/u,
  );
  assert.match(
    refused(expecting, { ...EXPECTED, every: 'month', ahead: '12' }),
    /for a week each.*make another record type/u,
  );
  assert.match(refused(expecting, EXPECTED), /in this way already/u);
  assert.match(
    refused(plain, {
      kind: EXPECTED.kind,
      entity: EXPECTED.entity,
      expecting: 'no',
    }),
    /nothing to take off/u,
  );
});

test('where the past is an order that eats, it goes by the plan’s own day', () => {
  const orders = {
    ...EXPECTED,
    past: relation(`${SALE}_lines_product`),
    pastAmount: `${ns}field.${SALE}_lines_sold`,
    pastNot: EXPECTED.eatsNot,
  };
  const designed = changed(plain, { ...orders, pastDay: NEEDED_ON });
  assert.equal(expectedNumbersOf(designed)[0]!.pastParentId, entity(SALE));
  const other = changed(plain, {
    kind: 'addField',
    entity: entity(SALE),
    field: { label: 'Written on', type: 'date' },
  });
  assert.match(
    refused(other, {
      ...orders,
      pastDay: `${ns}field.${SALE}_written_on`,
    }),
    /it goes by the day the plan itself uses/u,
  );
});

test('who approves reads what counts, what the lists rest on and who loses them', () => {
  const words = expectedNeedSentences(plain, expecting).join('\n');
  assert.match(
    words,
    /the larger of expected and really ordered counts, never both/u,
  );
  assert.match(words, /whole lines of “Client orders” by “Needed on”/u);
  assert.match(
    words,
    /Both lists then rest on “Kiln outlook” and on “Client orders” as well: whoever may not read all of these loses them/u,
  );
  assert.match(
    words,
    /Whoever may see “Kiln outlook” sees what the past adds up to/u,
  );
  assert.match(words, /No permission is added/u);
  // What stands there already, and which orders use up nothing.
  assert.match(
    words,
    /Records that stand in “Kiln outlook” already count from now on, each as the number of the one week its day lies in, or of every one up to its last day/u,
  );
  assert.match(
    words,
    /nor do those in the stage “Draft” of “Client orders”, “Cancelled” of “Client orders”; all others do/u,
  );
  assert.match(
    expectedNeedSentences(expecting, plain).join('\n'),
    /Its records stay, and no plan counts them/u,
  );
  assert.deepEqual(expectedNeedSentences(expecting, expecting), []);
});

test('the lists, their rights and the button', () => {
  const catalogue = engineCatalogue(expecting);
  assert.deepEqual(catalogue.problems, []);
  const ids = expectedSourceIds(entity(OUTLOOK));
  const { rests } = catalogue.sources.get(ids.things)!.parts[0]!;
  // All of the past and all of the numbers, or nothing.
  assert.ok(rests.wholeQueryIds, 'a part of the past is told as the whole');
  for (const type of [OUTLOOK, FIRINGS])
    assert.ok(rests.wholeQueryIds!.includes(`${ns}query.${type}_list`), type);
  assert.ok(rests.fieldIds.includes(EXPECTED.pastAmount));
  for (const source of [TO_ORDER_SOURCE, MADE_PLAN_SOURCE]) {
    const whole = (def: unknown) =>
      engineCatalogue(def).sources.get(source)!.parts[0]!.rests;
    assert.ok(
      whole(expecting).wholeQueryIds!.includes(`${ns}query.${OUTLOOK}_list`),
      'the plan counts the numbers and does not say it rests on them',
    );
    assert.ok(whole(expecting).fieldIds.includes(EXPECTED.likely));
    // Nor is the sum told to who may not see how many, or when.
    for (const id of [`${ns}field.${SALE}_lines_sold`, NEEDED_ON]) {
      assert.ok(whole(expecting).fieldIds.includes(id), id);
      assert.ok(!whole(plain).fieldIds.includes(id), id);
    }
    // The plan reads no past; without the change it rests on what it did.
    assert.ok(
      !whole(expecting).queryIds.includes(`${ns}query.${FIRINGS}_list`),
    );
    assert.ok(!whole(plain).queryIds.includes(`${ns}query.${OUTLOOK}_list`));
  }
  const act = (def: unknown) =>
    tickedTypes(def)
      .get(entity('item'))
      ?.entries.find(({ kind }) => kind === 'keepExpected');
  assert.equal(act(plain), undefined);
  assert.equal(act(expecting)!.operationId, `${ns}operation.${OUTLOOK}_create`);
});

test('numbers that are only tried stay apart, whatever is done to the design', () => {
  const dreams = changed(plain, DREAM_LISTS);
  const trying = changed(dreams, TRYING);
  assert.equal(expectedNumbersOf(trying)[0]!.planEntityId, entity(DREAMS));
  assert.match(
    expectedNeedSentences(dreams, trying).join('\n'),
    /only tried in that plan.*counts nowhere once that plan is archived/u,
  );
  // Set up without naming the link, they would be ordered in earnest.
  assert.match(refused(trying, EXPECTED), /Name it again: without it/u);
  // Nor after it was taken off in between.
  const off = changed(trying, {
    kind: EXPECTED.kind,
    entity: EXPECTED.entity,
    expecting: 'no',
  });
  assert.deepEqual(expectedNumbersOf(off), []);
  assert.match(refused(off, EXPECTED), /Name it again: without it/u);
  assert.deepEqual(changed(off, TRYING), trying);
  // The link is set when a number is made, and nobody can let it change later.
  const later = (design: Json) =>
    customization.applyCustomizationPatches(
      design,
      [
        customization.CustomizationPatchSchema.parse({
          kind: 'declareLinkLater',
          entity: entity(OUTLOOK),
          links: [DREAM],
          change: 'yes',
        }),
      ],
      undefined,
      true,
    ) as unknown as { status: string };
  assert.equal(later(trying).status, 'refused');
  assert.match(
    refused(plain, { ...EXPECTED, triedIn: OUTLOOK_THING }),
    /for the plan a number is only tried in/u,
  );
});

test('the form and the drafter ask for the same', () => {
  const [offer] = expectedNeedOffers(plain);
  assert.equal(offer!.label, 'Kiln outlook');
  assert.deepEqual(
    offer!.orders.map(({ label }) => label),
    ['Client orders'],
  );
  assert.ok(
    !offer!.pastAmounts.some(({ label }) => /Line number/u.test(label)),
  );
  assert.ok(expectedNeedKind.drafter.input.safeParse(EXPECTED).success);
  const { kind: _kind, entity: _entity, ...asked } = EXPECTED;
  void [_kind, _entity];
  const names = expectedNeedKind.builder.fields!.map(({ name }) => name);
  for (const name of Object.keys(asked)) assert.ok(names.includes(name), name);
});
