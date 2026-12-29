/**
 * BUY-ENOUGH-1 in Customize: which numbers say what is enough, what is refused,
 * what the approver reads, and that it goes away without a trace. The numbers
 * stand on fields a company added and on a record type no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enoughDeclared,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { needTypes } from '../../packages/canonical-model/src/buying-needs-types.js';
import {
  BESIDE_SOURCE,
  TO_ORDER,
  TO_ORDER_SOURCE,
} from '../../packages/canonical-model/src/buying-needs-source.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import * as customization from '../../packages/customization/src/index.js';
import { buyingOrdersSentences } from '../../packages/customization/src/apply/declare-buying-orders.js';
import { buyingOrdersKind } from '../../packages/customization/src/change-kinds/index.js';
import { BUYING, EXPECTED } from '../helpers/buying-orders.js';
import {
  beforeEnough,
  ENOUGH,
  itemField,
  TERM_LINKS,
  TERMS,
  WHOLE_PACK,
} from '../helpers/enough.js';
import { NEEDED_ON } from '../helpers/made-plan.js';
import {
  changed,
  entity,
  field,
  ORDER,
  type Json,
} from '../helpers/part-for-record-designs.js';

const plain = beforeEnough();
const ordering = { ...BUYING, expected: EXPECTED };
const refused = (patch: Json, authored = plain): string => {
  const applied = customization.applyCustomizationPatches(
    authored,
    [customization.CustomizationPatchSchema.parse(patch)],
    undefined,
    true,
  ) as unknown as { status: string; code: string; message: string };
  assert.equal(applied.status, 'refused');
  assert.equal(applied.code, 'CUSTOMIZE_BUYING_ORDERS_INVALID');
  return applied.message;
};

test('it is one part of "orders from the buying list", and goes without a trace', () => {
  const enough = changed(plain, ENOUGH);
  assert.deepEqual(enoughDeclared(normalizeApplicationPackage(enough)), {
    sizes: [
      {
        smallest: ENOUGH.supplierSmallest,
        pack: ENOUGH.supplierPack,
        item: TERM_LINKS.thing,
        supplier: TERM_LINKS.seller,
      },
      { pack: ENOUGH.pack },
    ],
    spare: { field: ENOUGH.spare },
    usedDays: 30,
    neededOn: NEEDED_ON,
  });
  assert.equal(enoughDeclared(plain), null);
  assert.deepEqual(changed(enough, ordering), plain);
  // Changed: another number of days, and nothing kept spare.
  const { spare, ...rest } = ENOUGH;
  assert.ok(spare);
  const now = enoughDeclared(changed(enough, { ...rest, usedDays: '90' }))!;
  assert.deepEqual([now.spare, now.usedDays], [undefined, 90]);
  assert.ok(needTypes(normalizeApplicationPackage(enough))?.orders.enough);
});

test('its lists have new columns only where a company said what is enough', () => {
  const columns = (design: Json, source: string) =>
    engineCatalogue(normalizeApplicationPackage(design))
      .sources.get(source)
      ?.columns.map(({ columnId }) => columnId);
  const enough = changed(plain, ENOUGH);
  assert.ok(columns(enough, TO_ORDER_SOURCE)!.includes(TO_ORDER.how));
  assert.ok(!columns(plain, TO_ORDER_SOURCE)!.includes(TO_ORDER.how));
  assert.ok(columns(enough, BESIDE_SOURCE));
  assert.equal(columns(plain, BESIDE_SOURCE), undefined);
  // What is used stands on the list of movements, a size on its own field.
  const { rests } = engineCatalogue(
    normalizeApplicationPackage(enough),
  ).sources.get(TO_ORDER_SOURCE)!.parts[0]!;
  assert.ok(
    rests.queryIds.some((id) => id.endsWith('inventory_movement_list')),
  );
  for (const id of [ENOUGH.pack, ENOUGH.spare, ENOUGH.supplierPack])
    assert.ok(rests.fieldIds.includes(id), id);
});

test('what it refuses, each in words', () => {
  assert.match(
    refused({ ...ENOUGH, pack: field(`${ORDER}_lines_requested`) }),
    /a listed number for the pack size: one you added to the item/u,
  );
  // A number of a supplier is none of the item, and the other way round.
  assert.match(
    refused({ ...ENOUGH, pack: ENOUGH.supplierPack }),
    /a listed number for the pack size/u,
  );
  assert.match(
    refused({ ...ENOUGH, supplierPack: itemField('sold_by') }),
    /of a supplier: one on a record type you built/u,
  );
  assert.match(
    refused({ ...ENOUGH, spare: ENOUGH.pack }),
    /each stand in a field of their own/u,
  );
  assert.match(
    refused({ ...ENOUGH, neededOn: EXPECTED }),
    /a date of the orders whose lines are promised/u,
  );
  const { spare, usedDays, ...sizes } = ENOUGH;
  assert.ok(spare && usedDays);
  assert.match(refused(sizes), /counts only beside a spare amount/u);
  for (const days of ['0', '731', '1.5', '-3'])
    assert.equal(
      customization.CustomizationPatchSchema.safeParse({
        ...ENOUGH,
        usedDays: days,
      }).success,
      false,
      days,
    );
  // A second link to an item: nobody guesses which one the number is about.
  const twice = changed(plain, {
    kind: 'addLink',
    entity: entity(TERMS),
    label: 'Instead of',
    target: entity('item'),
  });
  assert.match(refused(ENOUGH, twice), /links to one supplier and one item/u);
});

test('the approver reads what is counted and rounded, and that no permission is added', () => {
  const said = buyingOrdersSentences(plain, changed(plain, ENOUGH));
  assert.equal(said.length, 6);
  assert.match(
    said[3]!,
    /to the smallest order \(“At least” of Kiln terms\) and then to whole packs \(“Comes in” of Kiln terms, else “Sold by” of Item/u,
  );
  assert.match(said[3]!, /said, never refused/u);
  assert.match(said[4]!, /in the 30 whole days before today/u);
  assert.match(said[4]!, /keeps the spare amount “Always there”/u);
  assert.match(said[4]!, /“Needed on” of Client orders/u);
  assert.match(said[5]!, /No permission is added/u);
  const enough = changed(plain, ENOUGH);
  for (const key of ['permissions', 'operations'])
    assert.deepEqual(enough[key], plain[key]);
});

test('the form and the assistant propose the same change', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(plain) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const [offer] = customization.changeKindOffers(buyingOrdersKind, targets);
  const { kind, entity: type, ...choices } = ENOUGH;
  assert.ok(kind && type);
  const input = customization.changeKindFormInput(buyingOrdersKind, offer, {
    ...choices,
    smallest: '',
  });
  assert.deepEqual(input, ENOUGH);
  const [built] = customization.changeKindMembers(
    buyingOrdersKind,
    input,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareBuyingOrders'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'scripted',
    next() {
      const answer = answers.shift();
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [{ id: `c${String(answers.length)}`, ...answer }]
          : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Clay is sold in packs, keep some always there and order in time.',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('a company that wants a refusal makes a rule over the same number', () => {
  assert.ok(
    normalizeApplicationPackage(changed(changed(plain, ENOUGH), WHOLE_PACK)),
  );
});
