/**
 * PRICE-LIST-ANY-1: what Customize offers, refuses and says where a line that
 * is there starts from a price, and what the release of it holds.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  compiledRoleReads,
  roleReadsProblem,
} from '../../packages/canonical-model/src/role-reads.js';
import { buyingOrdersDeclared } from '../../packages/canonical-model/src/buying-orders.js';
import {
  PRICED_START_OPERATION_READER,
  startingValues,
} from '../../packages/canonical-model/src/starting-value-schema.js';
import {
  mustBeFilled,
  rankedPriceSql,
  startingPriceOf,
} from '../../packages/postgres-provider/src/starting-prices.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { changedStoredComputations } from '../../packages/postgres-provider/src/derived-value-admission.js';
import {
  startingValueChangeSentences,
  startingValueOffers,
} from '../../packages/customization/src/starting-value-offers.js';
import {
  AMOUNT_WORKED_OUT,
  SUPPLIER_PRICED,
  withBuying,
} from '../helpers/buying-orders.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  entity,
  field,
  LINES,
  orderPrice,
  ORDERS,
  PRICE_SETUP,
  relation,
  SUPPLIER_PRICES,
  worksOut,
} from '../helpers/line-prices-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { changed } from '../helpers/part-for-record-designs.js';
import {
  hide,
  permission,
  technicianRole,
} from '../helpers/role-reads-fixture.js';

type Json = Record<string, unknown>;
const refused = (authored: Json, patch: unknown): string => {
  const applied = applyCustomizationPatches(
    authored,
    [preparePatchForRecording(CustomizationPatchSchema.parse(patch))],
    undefined,
    true,
  );
  assert.notEqual(applied.status, 'applied');
  return JSON.stringify(applied);
};
const orders = PRICE_SETUP.reduce<Json>(
  (design, step) => changed(design, step.draft()),
  firstPartyAuthored as unknown as Json,
);
const compile = (authored: Json) =>
  rentalApplication(authored as never, customPermissionBindings(authored));

test('the price of a line is offered with what it asks', () => {
  const offer = startingValueOffers(orders).find(
    ({ fieldId }) => fieldId === field(`${LINES}_price`),
  )!;
  const { prices } = offer;
  assert.deepEqual(
    prices?.sources.map(({ value }) => value),
    [
      `priceLists ${relation(`${LINES}_item`)}`,
      `supplierPrices ${relation(`${LINES}_item`)}`,
    ],
  );
  assert.deepEqual(prices.quantities, [
    { value: field(`${LINES}_quantity`), label: 'Quantity' },
  ]);
  assert.deepEqual(prices.parties, [
    { value: relation(`${ORDERS}_customer`), label: 'Customer of Orders' },
  ]);
  assert.deepEqual(prices.days, [
    { value: field(`${ORDERS}_order_date`), label: 'Order date of Orders' },
  ]);
  assert.equal(prices.lastPaid, false);
});

test('a line that is there starts from the price lists, and compiles', () => {
  const priced = changed(
    changed(orders, orderPrice),
    worksOut(LINES, 'quantity', { savedRecords: 'keep' }),
  );
  compile(priced);
  const [rule] = startingValues(
    priced.resolvedValues as never,
  ) as unknown as readonly Json[];
  assert.equal(rule!.fieldId, field(`${LINES}_price`));
  for (const name of ['price', 'amount'])
    assert.equal(
      (priced.fields as Json[]).find(
        (one) => one.fieldId === field(`${LINES}_${name}`),
      )!.presence,
      'optional',
      name,
    );
  assert.ok(
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(priced) as never),
    ).includes(PRICED_START_OPERATION_READER),
  );
});

test('what does not hold together is refused in words', () => {
  const say = (more: Json) => refused(orders, { ...orderPrice, ...more });
  assert.match(say({ quantityField: undefined }), /Choose the quantity/u);
  assert.match(say({ whose: undefined }), /whose price it is: the customer/u);
  assert.match(say({ day: undefined }), /which day counts/u);
  assert.match(say({ percent: '10' }), /taken as it is/u);
  assert.match(say({ lastPrice: 'yes' }), /belongs to what a supplier asks/u);
  assert.match(
    say({
      from: `supplierPrices ${relation(`${LINES}_item`)}`,
      lastPrice: 'yes',
    }),
    /count as on order/u,
  );
});

test('a field that keeps every place of a price is offered and made', () => {
  const offer = startingValueOffers(orders).find(
    ({ fieldId }) => fieldId === field(`${LINES}_price`),
  )!;
  assert.equal(offer.prices!.keepsPlaces, 2);
  const priced = changed(orders, { ...orderPrice, places: 'all' });
  const exact = field(`${LINES}_price_exact`);
  assert.equal(
    (startingValues(priced.resolvedValues as never) as unknown as Json[])[0]!
      .fieldId,
    exact,
  );
  // The typed price stays what it was, and the amount is made of the exact one.
  const amount = worksOut(LINES, 'quantity', { savedRecords: 'keep' });
  (amount.value.expression.right as { fieldId: string }).fieldId = exact;
  compile(changed(priced, amount));
});

const PRICE = field(`${LINES}_price`);
const EXACT = field(`${LINES}_price_exact`);
/** What tells the exact price: itself, both notes and the amount made of it. */
const TELLS = [
  EXACT,
  `${EXACT}_comes_from`,
  `${EXACT}_looked_up`,
  field(`${LINES}_amount`),
];
const exactPrice = { ...orderPrice, places: 'all' };
const exactAmount = () => {
  const amount = worksOut(LINES, 'quantity', { savedRecords: 'keep' });
  (amount.value.expression.right as { fieldId: string }).fieldId = EXACT;
  return amount;
};
/** Orders with technicians, who read the lines and write none. */
const withTechnicians = () => {
  const { kind, role } = technicianRole(
    orders,
    ['party', 'item', 'price_list', 'price_list_entry']
      .concat('price_list_assignment')
      .map((one) => permission(`${one}_read`)),
  );
  return changed(orders, {
    kind,
    role: {
      ...role,
      // Who writes a line has to see its price.
      applicationPermissions: role.applicationPermissions.filter(
        (id) => !id.startsWith(permission(LINES)) || id.endsWith('_read'),
      ),
    },
  });
};
/** What the technician does not see, in the release every door reads. */
const kept = (design: Json) =>
  (
    compiledRoleReads(
      normalizeApplicationPackage(structuredClone(design) as never),
    ) ?? []
  )
    .filter((one) => one.entityId === entity(LINES))
    .flatMap(({ hiddenFieldIds }) => hiddenFieldIds);
const holds = (all: readonly string[], some: readonly string[]) =>
  some.filter((id) => all.includes(id));

test('the exact price is hidden with the price, whichever came first', () => {
  const first = changed(
    changed(changed(withTechnicians(), exactPrice), exactAmount()),
    hide(LINES, PRICE),
  );
  assert.deepEqual(holds(kept(first), [PRICE, ...TELLS]), [PRICE, ...TELLS]);
  compile(first);
  // What leaves by itself and would name it stops the hiding, as for the price.
  for (const part of [
    'documentTemplateRevisions',
    'documentEmails',
    'customerLinks',
    'workflows',
  ])
    assert.match(
      String(
        roleReadsProblem({
          ...first,
          [part]: [{ label: 'Slip', shows: { fieldId: EXACT } }],
        })?.rule,
      ),
      /“Price” cannot be hidden from “Technician”: .*“Price exact”/u,
      part,
    );
  assert.equal(roleReadsProblem(first), null);
  const then = changed(
    changed(changed(withTechnicians(), hide(LINES, PRICE)), exactPrice),
    exactAmount(),
  );
  assert.deepEqual(holds(kept(then), [PRICE, ...TELLS]), [PRICE, ...TELLS]);
  // Given back, both are seen again.
  const back = changed(first, hide(LINES));
  assert.deepEqual(holds(kept(back), [PRICE, ...TELLS]), []);
});

test('the exact price stays hidden with the price while its rule is off', () => {
  const live = changed(withTechnicians(), exactPrice);
  const off = changed(live, {
    kind: 'declareStartingValue',
    entity: entity(LINES),
    fieldId: EXACT,
    remove: 'yes',
  });
  const hidden = changed(off, hide(LINES, PRICE));
  const three = TELLS.slice(0, 3);
  assert.deepEqual(holds(kept(hidden), three), three);
  const again = changed(hidden, exactPrice);
  assert.deepEqual(holds(kept(again), three), three);
  compile(again);
});

test('the approver reads what an amount made of the old price does', () => {
  const amount = worksOut(LINES, 'quantity', { savedRecords: 'keep' });
  const before = changed(orders, amount);
  const words = startingValueChangeSentences(
    before,
    changed(before, exactPrice),
  ).join('\n');
  assert.match(
    words,
    /“Amount” is still made of “Price”: .*stays empty until its formula uses “Price exact”/u,
  );
  assert.doesNotMatch(
    startingValueChangeSentences(orders, changed(orders, exactPrice)).join(),
    /still made of/u,
  );
});

test('where the price is off a page, the exact one and its notes are too', () => {
  const kept = changed(withTechnicians(), hide(LINES, PRICE));
  // The owner took the price out of the table on the page of an order.
  type Table = { columns: { field?: string }[] };
  const table = (design: Json) =>
    (
      (design.surfaces as Json[]).find(
        (one) => one.surfaceId === `northstar.app:surface.${ORDERS}_detail`,
      )!.composition as { children: Table[] }
    ).children[0]!;
  const before = table(kept).columns.length;
  table(kept).columns = table(kept).columns.filter(
    (column) => column.field !== PRICE,
  );
  assert.equal(table(kept).columns.length, before - 1);

  const priced = changed(kept, exactPrice);
  assert.deepEqual(
    table(priced).columns.filter(({ field: id }) => TELLS.includes(id!)),
    table(kept).columns.filter(({ field: id }) => TELLS.includes(id!)),
  );
  // It stands in one place: beside the price, in the form of an order's lines.
  const places = (priced.surfaces as Json[]).filter((one) =>
    JSON.stringify(one).includes(`"${EXACT}`),
  );
  assert.deepEqual(
    places.map((one) => one.surfaceId),
    [`northstar.app:surface.${ORDERS}_form`],
  );
  compile(priced);
  const words = startingValueChangeSentences(kept, priced).join('\n');
  assert.match(
    words,
    /“Price exact” is hidden from every role from which “Price” is hidden, now or later \(“Technician”\)/u,
  );
  assert.match(
    words,
    /“Price” had to be filled in until now; it may be empty/u,
  );
  assert.equal(
    (priced.fields as Json[]).find((one) => one.fieldId === PRICE)!.presence,
    'optional',
  );
});

test('a price has more places than its field: empty and said, never rounded', () => {
  const rule = {
    names: { source: 'Price lists' },
    decimal: { precision: 18, scale: 2 },
  } as never;
  const at = (value: string) => startingPriceOf(rule, { value, basis: 'A' });
  assert.deepEqual(at('9.500000'), { value: '9.5', basis: 'A' });
  assert.equal(at('0.125').value, null);
  assert.match(String(at('0.125').basis), /0\.125, more decimal places/u);
});

test('a refusal over a price tells neither the figure nor its list', () => {
  const rule = {
    names: { source: 'Price lists' },
    decimal: { precision: 18, scale: 2 },
  } as never;
  const refused = mustBeFilled(
    startingPriceOf(rule, { value: '0.125', basis: 'Price list “W”' }),
  );
  assert.doesNotMatch(
    refused,
    /0\.125|“W”/u,
    'a refusal tells a price that may be hidden',
  );
  assert.equal(
    refused,
    'The price has more decimal places than this field keeps, and this field must be filled. Type the value yourself.',
  );
  assert.equal(
    mustBeFilled({ basis: 'No price in CAD' }),
    'No price in CAD, and this field must be filled. Type the value yourself.',
  );
});

test('what every company shares starts from no price', () => {
  const shared = PRICE_SETUP.reduce<Json>(
    (design, step) =>
      changed(
        design,
        JSON.parse(
          JSON.stringify(step.draft()).replaceAll(
            'entityOwned',
            'tenantShared',
          ),
        ),
      ),
    firstPartyAuthored as unknown as Json,
  );
  assert.match(refused(shared, orderPrice), /shared by all companies/u);
});

test('the approver reads what a price does, and only what can be done today', () => {
  const words = startingValueChangeSentences(
    orders,
    changed(orders, orderPrice),
  ).join('\n');
  for (const said of [
    /closest price in the price lists/u,
    /one without a price stays without it/u,
    /asked again when the quantity is changed/u,
    /never rounded: “Price” keeps 2 decimal places/u,
    /Nothing is converted/u,
  ])
    assert.match(words, said);
  assert.doesNotMatch(words, /or the customer is changed/u);
});

test('the currency of a priced record is fixed with the rule', () => {
  const fixed = (design: Json) =>
    ((design.createOnlyFields ?? []) as Json[]).filter(
      (one) => one.fieldId === field(`${ORDERS}_currency`),
    );
  assert.deepEqual(fixed(orders), []);
  const priced = changed(orders, orderPrice);
  assert.equal(fixed(priced)[0]!.keepsSaved, true);
  // A currency that may be left empty names none.
  const loose = structuredClone(orders);
  (loose.fields as Json[]).find(
    (one) => one.fieldId === field(`${ORDERS}_currency`),
  )!.presence = 'optional';
  assert.match(refused(loose, orderPrice), /must be filled in/u);
});

test('a typed amount is worked out over saved records only where it says so', () => {
  const entries = (more: Json) =>
    changedStoredComputations(
      orders,
      changed(orders, worksOut(LINES, 'quantity', more)),
    );
  assert.deepEqual(entries({}), [entity(LINES)]);
  assert.deepEqual(entries({ savedRecords: 'keep' }), []);
  const marked = changed(
    orders,
    worksOut(LINES, 'quantity', { savedRecords: 'keep' }),
  );
  // It may end again; another formula, which leaves worked-out amounts of the
  // old one, may not go live over them.
  assert.deepEqual(changedStoredComputations(marked, orders), []);
  const other = structuredClone(marked);
  (other.derivedDecimals as Json[]).find(
    (one) => one.fieldId === field(`${LINES}_amount`),
  )!.expression = { kind: 'field', fieldId: field(`${LINES}_price`) };
  assert.deepEqual(changedStoredComputations(marked, other), [entity(LINES)]);
});

test('supplier prices: one record type, made with the first rule', () => {
  const buying = withBuying();
  assert.ok(buyingOrdersDeclared(buying)?.amount);
  const priced = changed(changed(buying, SUPPLIER_PRICED), AMOUNT_WORKED_OUT);
  assert.ok(
    (priced.entities as Json[]).some(
      (one) => one.entityId === entity(SUPPLIER_PRICES),
    ),
  );
  // The line works its amount out: the buying list no longer writes it.
  assert.equal(buyingOrdersDeclared(priced)?.amount, undefined);
  compile(priced);
});

const role = (reads: readonly string[]) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'clerk',
    label: 'Clerk',
    applicationPermissions: reads.map(
      (local) => `northstar.app:permission.${local}`,
    ),
  },
});

test('a role that reads the line and not the lists stops the rule', () => {
  const lines = [`${LINES}_read`, `${ORDERS}_read`, 'party_read', 'item_read'];
  assert.match(
    refused(changed(orders, role(lines)), orderPrice),
    /must be able to see/u,
  );
  const lists = ['price_list', 'price_list_entry', 'price_list_assignment'];
  changed(
    changed(orders, role([...lines, ...lists.map((one) => `${one}_read`)])),
    orderPrice,
  );
});

test('who sees only their own orders is told no last price of others', () => {
  const design = structuredClone(withBuying());
  design.roleReads = [
    {
      schemaVersion: 'v6',
      roleKey: 'admin',
      entityId: entity(ORDERS),
      ownRelationId: relation(`${ORDERS}_supplier`),
    },
  ];
  assert.match(refused(design, SUPPLIER_PRICED), /tell it somebody else’s/u);
});

test('the closest price is one text, with and without a list', () => {
  const at = {
    live: () => 'TRUE',
    column: (_: unknown, id: string) => id,
    table: () => 'x',
    key: () => 'id',
    link: (id: string) => id,
  } as never;
  const rows = { optimisticRevision: { column: 'rev' } } as never;
  const sql = rankedPriceSql({
    sql: at,
    rows,
    valueFieldId: 'price',
    minimumFieldId: 'minimum',
    isItem: 'TRUE',
    quantity: '5',
    dated: { asOf: 'today', range: { fromFieldId: 'f', toFieldId: 't' } },
  });
  assert.match(sql, /ORDER BY r\.minimum DESC, r\.f DESC NULLS LAST/u);
  assert.doesNotMatch(sql, / t\./u);
});
