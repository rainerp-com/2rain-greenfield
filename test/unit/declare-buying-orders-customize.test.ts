/**
 * BUY-FROM-LIST-1: the declaration "the Buying worklist orders into this", its
 * refusals, its sentences, the form and the drafter, and what is proposed.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { goneWords, noPriceWords } from '../../apps/web/src/order-from-list.js';
import {
  buyingOrdersOf,
  inOwnUnit,
  itemFlowsOf,
  normalizeApplicationPackage,
  orderLineAmount,
  proposedQuantity,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { buyingOrdersSentences } from '../../packages/customization/src/apply/declare-buying-orders.js';
import { buyingOrdersKind } from '../../packages/customization/src/change-kinds/index.js';
import { BUILD_CASES, dueDraftProblem } from '../agent/build-eval-cases.js';
import {
  BUYING,
  EXPECTED,
  EXPECTED_FIELD,
  withBuying,
  withoutBuying,
} from '../helpers/buying-orders.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  ARRIVAL,
  changed,
  entity,
  field,
  ORDER,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';

const plain = withoutBuying();
const ordering = withBuying();
const listOf = (authored: Json) =>
  (authored.surfaces as Json[]).find((s) =>
    String(s.surfaceId).endsWith(':surface.item_buying_list'),
  )!.list as Json;
const refused = (authored: Json, patch: Json): string => {
  const applied = customization.applyCustomizationPatches(
    authored,
    [customization.CustomizationPatchSchema.parse(patch)],
    undefined,
    true,
  );
  assert.equal(
    applied.status,
    'refused',
    JSON.stringify(applied).slice(0, 200),
  );
  const { code, message } = applied as unknown as {
    code: string;
    message: string;
  };
  assert.equal(code, 'CUSTOMIZE_BUYING_ORDERS_INVALID');
  return message;
};

test('what is proposed: up to the minimum, less what will be there and what is ordered', () => {
  // The brief's own numbers: minimum 10, on hand 3, on order 4.
  const at = (projected: string, drafted = '0', upTo: string | null = null) =>
    proposedQuantity({ minimum: '10', upTo, projected, drafted });
  assert.equal(at('7'), '3');
  assert.equal(at('3'), '7', 'without the open order');
  assert.equal(at('7', '3'), '0', 'a draft for the 3 stands already');
  assert.equal(at('7', '5'), '0', 'never below zero');
  assert.equal(at('7', '0', '25'), '18', 'up to its level');
  assert.equal(at('7', '0', '8'), '3', 'a level under the minimum');
  assert.equal(at('-4'), '14', 'more is promised than there is');
  const short = { minimum: null, upTo: null, drafted: '0' };
  assert.equal(proposedQuantity({ ...short, projected: '-4' }), '4');
  assert.equal(proposedQuantity({ ...short, projected: '2' }), '0');
  // A company's percentage of a level can have more places than a quantity.
  assert.equal(
    proposedQuantity({ ...short, minimum: '3.3333333333', projected: '0' }),
    '3.333333334',
  );
  assert.equal(
    proposedQuantity({
      minimum: '10.000000000000000000',
      upTo: null,
      projected: '7.000000000000000000',
      drafted: '0',
    }),
    '3',
  );
});

test('a quantity in another unit is counted exactly, or not at all', () => {
  assert.equal(inOwnUnit('1', { times: '12', per: '1' }), '12');
  assert.equal(inOwnUnit('0.5', { times: '12', per: '1' }), '6');
  assert.equal(inOwnUnit('10', { times: '1', per: '4' }), '2.5');
  assert.equal(
    inOwnUnit('7', { times: '1', per: '12' }),
    null,
    'never rounded',
  );
});

test('what the page says of an item that is gone, and of a price that is not there', () => {
  assert.match(goneWords(false), /not short any more/u);
  // Behind the rows it looks at, the page does not know whether it is short.
  assert.doesNotMatch(goneWords(true), /not short any more/u);
  assert.match(goneWords(true), /may still have to be ordered/u);
  const known = {
    supplierId: 'a',
    last: null,
    currency: null,
    placeId: null,
  } as const;
  assert.equal(noPriceWords(undefined), 'No price from this supplier yet');
  for (const noPrice of ['otherUnit', 'notShown'] as const)
    assert.doesNotMatch(noPriceWords({ ...known, noPrice }), /yet/u);
});

test('the amount is quantity times price, rounded once to cents, half to even', () => {
  assert.equal(orderLineAmount('3', '2.5'), '7.50');
  assert.equal(orderLineAmount('3', '0.335'), '1.00');
  assert.equal(orderLineAmount('1', '0.125'), '0.12');
  assert.equal(orderLineAmount('1', '0.135'), '0.14');
  // PRICE-LIST-ANY-1: as a line that works its amount out itself rounds it.
  assert.equal(orderLineAmount('1', '0.125', true), '0.13');
  assert.equal(orderLineAmount('120', '2.2', true), '264.00');
  assert.equal(orderLineAmount('0.333333333', '1.000000000000000001'), '0.33');
});

test('one key on the Buying worklist, and nothing without it', () => {
  assert.equal(buyingOrdersOf(plain), null);
  assert.equal('ordersInto' in listOf(plain), false);
  const into = buyingOrdersOf(normalizeApplicationPackage(ordering))!;
  assert.equal(into.flow.direction, 'supply');
  assert.deepEqual(listOf(ordering).ordersInto, {
    figure: itemFlowsOf(plain)[0]!.figureId,
    supplier: BUYING.supplier,
    place: relation(`${ORDER}_location`),
    name: field(`${ORDER}_name`),
    currency: field(`${ORDER}_currency`),
    expected: EXPECTED,
    lineNumber: field(`${ORDER}_lines_line_number`),
    description: field(`${ORDER}_lines_description`),
    unit: field(`${ORDER}_lines_unit`),
    price: BUYING.price,
    amount: BUYING.lineAmount,
  });
  // Nothing else moves, and it goes away without a trace.
  const { ordersInto, ...rest } = listOf(ordering);
  assert.ok(ordersInto);
  const dated = changed(plain, EXPECTED_FIELD);
  assert.deepEqual(rest, listOf(dated));
  const off = changed(ordering, {
    kind: BUYING.kind,
    entity: BUYING.entity,
    ordering: 'no',
  });
  assert.deepEqual(off, dated);
});

test('what it refuses, each in words', () => {
  assert.match(
    refused(firstPartyAuthored as Json, BUYING),
    /whose lines count as on order/u,
  );
  assert.match(
    refused(plain, { ...BUYING, entity: entity(ARRIVAL) }),
    /whose lines count as on order/u,
  );
  assert.match(
    refused(plain, {
      ...BUYING,
      entity: 'northstar.app:entity.purchase_order',
    }),
    /Choose a record type you built/u,
  );
  assert.match(
    refused(plain, { ...BUYING, supplier: relation(`${ORDER}_location`) }),
    /names its supplier/u,
  );
  const { supplier, ...nobody } = BUYING;
  assert.ok(supplier);
  assert.match(refused(plain, nobody), /names its supplier/u);
  assert.match(
    refused(plain, { ...BUYING, price: field(`${ORDER}_lines_requested`) }),
    /for the price of one/u,
  );
  assert.match(
    refused(plain, { ...BUYING, lineAmount: BUYING.price }),
    /two decimal places/u,
  );
  assert.match(
    refused(plain, { ...BUYING, price: BUYING.lineAmount }),
    /Choose a price of its own/u,
  );
  const { price, lineAmount, ...unpriced } = BUYING;
  assert.ok(price && lineAmount);
  assert.match(
    refused(plain, unpriced),
    /“Unit rate”, “Amount” must be filled in and nothing on the list gives it/u,
  );
  assert.match(
    refused(plain, { ...BUYING, ordering: 'no' }),
    /nothing to take off/u,
  );
  assert.match(
    refused(ordering, { ...BUYING, expected: EXPECTED }),
    /in this way already/u,
  );
  // Two kinds of order would each not see the other's drafts.
  const label = 'Other orders';
  const second = changed(
    ordering,
    customization.draftLinkedDocument(
      ordering,
      entity('location'),
      label,
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        headerReference: { label: 'Supplier', target: entity('party') },
        reference: { label: 'Product', target: entity('item') },
        stock: 'supply',
      },
    ),
  );
  assert.match(
    refused(second, {
      kind: BUYING.kind,
      entity: entity('custom_other_orders'),
      ordering: 'fromList',
      supplier: relation('custom_other_orders_supplier'),
    }),
    /orders into Orders already\. Take that off first/u,
  );
});

test('the approver reads what it does, and that it adds no permission', () => {
  const said = buyingOrdersSentences(plain, ordering);
  assert.equal(said.length, 4);
  assert.match(
    said[0]!,
    /one draft “Orders” for each supplier.*nothing is sent/u,
  );
  assert.match(
    said[2]!,
    /“Unit rate” starts with the price of the last “Orders”/u,
  );
  assert.match(said[3]!, /No permission is added/u);
  assert.deepEqual(buyingOrdersSentences(ordering, ordering), []);
  assert.deepEqual(buyingOrdersSentences(ordering, plain), [
    'The Buying worklist no longer makes a “Orders”. What was made stays.',
  ]);
  for (const key of ['permissions', 'operations'])
    assert.deepEqual(ordering[key], changed(plain, EXPECTED_FIELD)[key]);
});

test('the form and the drafter propose the same change', async () => {
  const definition = normalizeApplicationPackage(plain);
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(buyingOrdersKind, targets);
  assert.deepEqual(
    offers.map((o) => (o as { label: string }).label),
    ['Orders'],
  );
  const { kind, entity: type, ...choices } = BUYING;
  assert.ok(kind && type);
  const input = customization.changeKindFormInput(buyingOrdersKind, offers[0], {
    ...choices,
    expected: '',
  });
  assert.deepEqual(input, BUYING);
  const [built] = customization.changeKindMembers(
    buyingOrdersKind,
    input,
    targets,
  );
  const scored = BUILD_CASES.find((c) => c.id === 'BL01')!;
  let step = 0;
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
      const answer = answers[step++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(step)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    scored.request,
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
  assert.ok(scored.expect.outcome === 'buyingOrders');
  assert.equal(dueDraftProblem(scored.expect, result.patch), null);
});
