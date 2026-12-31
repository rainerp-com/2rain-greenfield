/**
 * BILL-PRICE-1 in Customize: "a bill at another price than the goods came in
 * at" is one more choice of `declareStockCosts`, offered only on a bill that is
 * compared with arrivals, also when that bill adds its costs to stock already.
 * The compiler refuses it anywhere else, the approver reads what it does, and a
 * design without it has no byte of it. And the words a person reads.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BILL_PRICE_OPERATION_READER,
  billPriceSentence,
  postingOperationReaderFloors,
  normalizeApplicationPackage,
  STOCK_COST_OPERATION_READER,
  stockCostDeclarationProblem,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { stockCostsKind } from '../../packages/customization/src/change-kinds/index.js';
import { priceDifferenceSentence } from '../../packages/postgres-provider/src/bill-price-words.js';
import { backMinor } from '../../packages/postgres-provider/src/document-stock-back-cost.js';
import {
  chooseReturnLines,
  SEND_BACK_WORDS,
} from '../../packages/postgres-provider/src/document-stock-part-return.js';
import { fraction } from '../../packages/postgres-provider/src/inventory-valuation.js';
import {
  BILLS,
  billPriceDesign,
  withJobs,
} from '../helpers/bill-price-design.js';

type Json = Record<string, unknown>;
const rows = (a: Json, key: string) => (a[key] ?? []) as Json[];
const costs = { kind: 'declareStockCosts', entity: BILLS };
const priced = { ...costs, billPrice: true };
const apply = (base: Json, patch: unknown) => {
  const parsed = customization.parseCustomizationPatch(patch);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return customization.applyCustomizationPatches(base, [
    (parsed as { patch: customization.CustomizationPatch }).patch,
  ]);
};
const said = (result: ReturnType<typeof apply>) => {
  assert.equal(result.status, 'refused');
  return (result as unknown as { message: string }).message;
};
const bindings = (a: Json) =>
  rows(a, 'operations').flatMap((op) => (op.stockCost ? [op.stockCost] : []));
const base = withJobs();
const plain = billPriceDesign(false);
const chosen = billPriceDesign();

test('the choice is one key on Add, now or later, and never twice', () => {
  assert.deepEqual(bindings(chosen), [
    {
      bindingVersion: 'stockCost/v1',
      act: 'add',
      entityId: BILLS,
      billPrice: 'followsGoods',
    },
    { bindingVersion: 'stockCost/v1', act: 'undo', entityId: BILLS },
  ]);
  const later = apply(plain, priced);
  assert.equal(later.status, 'applied');
  assert.deepEqual((later as { authored: Json }).authored, chosen);
  assert.match(said(apply(chosen, priced)), /already follows the goods/u);
  assert.match(said(apply(chosen, costs)), /already adds its costs to stock/u);
});

test('without it a design says nothing new and asks for no newer reader', () => {
  assert.doesNotMatch(JSON.stringify(plain), /billPrice/u);
  const readers = (a: Json) => postingOperationReaderFloors(a as never);
  assert.ok(readers(plain).includes(STOCK_COST_OPERATION_READER));
  assert.ok(!readers(plain).includes(BILL_PRICE_OPERATION_READER));
  assert.ok(readers(chosen).includes(BILL_PRICE_OPERATION_READER));
});

test('only a bill compared with arrivals takes it: Customize and the compiler', () => {
  const other = customization.draftSupplierSettlement(base, 'Other bill', {
    target: 'northstar.app:entity.party',
    prefix: 'OB',
    paymentLabel: 'Money out',
    paymentPrefix: 'MO',
    applicationLabel: 'Pay a bill',
  });
  const withOther = (apply(base, other) as { authored: Json }).authored;
  const entity = 'northstar.app:entity.custom_other_bill';
  assert.match(
    said(apply(withOther, { ...priced, entity })),
    /only on a supplier bill whose lines are compared with what arrived\. Other bill is not one\./u,
  );
  const problem = (change: (add: Json, undo: Json) => void) => {
    const pkg = structuredClone(
      normalizeApplicationPackage(structuredClone(chosen) as never),
    ) as unknown as Json;
    const [add, undo] = bindings(pkg) as [Json, Json];
    change(add, undo);
    return stockCostDeclarationProblem(pkg as never);
  };
  assert.equal(
    problem(() => undefined),
    null,
  );
  assert.match(
    problem((add, undo) => {
      undo.billPrice = add.billPrice;
    })!.rule,
    /only on “Add”/u,
  );
  const unmatched = structuredClone(
    normalizeApplicationPackage(structuredClone(chosen) as never),
  ) as unknown as Json;
  for (const rule of rows(unmatched, 'openItemPostings'))
    delete rule.receiptComparison;
  assert.match(
    stockCostDeclarationProblem(unmatched as never)!.rule,
    /compared with what arrived/u,
  );
});

test('the form offers both ways on such a bill, and the drafter writes the same member', () => {
  // What the choice says of an arrival is GOODS-ODD-1's, with its own test.
  const offers = (a: Json) =>
    customization
      .changeKindOffers(
        stockCostsKind,
        customization.customizationTargets(
          normalizeApplicationPackage(structuredClone(a) as never) as never,
        ),
      )
      .filter((offer) => !(offer as { refused?: true }).refused);
  assert.deepEqual(offers(chosen), []);
  const label = (offer: unknown) => stockCostsKind.builder.offerLabel!(offer);
  assert.deepEqual(offers(base).map(label), [
    'Supplier bills',
    'Supplier bills, also at another price than the goods came in at: the difference follows the goods',
  ]);
  const [only] = offers(plain);
  assert.deepEqual(
    customization.changeKindFormInput(stockCostsKind, only, {}),
    priced,
  );
  assert.deepEqual(stockCostsKind.drafter.input.parse(priced), priced);
});

test('the approver reads what such a bill does, also when it is added later', () => {
  const say = (from: Json, to: Json) =>
    customization.renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(structuredClone(from)) as never,
      to: normalizeApplicationPackage(structuredClone(to)) as never,
      storage: [],
    }).text;
  const sentence =
    /A Supplier bills may say another price than its goods came in at.*goes to cost of sales, on the record they were taken for\..*Only a person who holds the right “Add Supplier bills costs to stock”.*for anybody else it stays refused\./u;
  assert.match(say(base, chosen), sentence);
  assert.match(say(plain, chosen), sentence);
  assert.doesNotMatch(say(plain, chosen), /can move an amount an issued/u);
  assert.doesNotMatch(say(base, plain), /another price/u);
});

test('every refusal has its sentence, and none names a cost', () => {
  for (const code of [
    'notBooked',
    'goodsBack',
    'noCostOfSales',
    'recordUnavailable',
    'stockLeftSince',
    'mergedSince',
    'voidLeavesLess',
    'beforeGoods: 2026-12-01 2026-12-03',
    'belowZero: 2026-12-01',
    'beforeBill: 2026-12-05 Supplier bills SB-1',
    'beforeVoid: 2026-12-05 Supplier bills SB-1',
  ]) {
    const words = billPriceSentence('billPrice.' + code);
    assert.ok(words, code);
    assert.doesNotMatch(words, /undefined|CAD|\d\.\d\d/u);
  }
  assert.equal(billPriceSentence('billPrice.unknown'), null);
  assert.equal(billPriceSentence('stockCost.taxed'), null);
});

test('a line says both prices, the difference and where it goes', () => {
  const line = {
    item: 'i',
    quantity: '10.000000000',
    unit: 'EA',
    receivedPrice: '12.000000',
    billPrice: '13',
    amount: '1000',
    stocked: '750',
    gone: [
      { entity: 'e', record: 'a', amount: '200' },
      { entity: null, record: null, amount: '50' },
    ],
  };
  const say = (more: object = {}) =>
    priceDifferenceSentence(
      { ...line, ...more },
      'Pump',
      'CAD',
      2,
      () => 'Job 7',
    );
  assert.equal(
    say(),
    'Pump: 10 EA, received at CAD 12.00 each, billed at CAD 13.00. The difference is CAD 10.00 more: CAD 7.50 goes to the goods still in stock, CAD 2.50 goes to cost of sales, for goods already gone (CAD 2.00 on Job 7).',
  );
  assert.equal(
    say({ billPrice: '11.5', amount: '-500', stocked: '-500', gone: [] }),
    'Pump: 10 EA, received at CAD 12.00 each, billed at CAD 11.50. The difference is CAD 5.00 less: CAD 5.00 comes off the goods still in stock.',
  );
});

test('of an arrival billed in part what is not billed goes back first', () => {
  const line = (partBilled?: true) => ({
    id: 'line',
    quantity: '10',
    returned: '6',
    own: null,
    position: partBilled ? { partBilled } : {},
  });
  const typed = (quantity: string) => [
    { id: 'own', revision: '1', line: 'line', quantity },
  ];
  assert.throws(
    () => chooseReturnLines([line(true)], typed('7'), SEND_BACK_WORDS),
    /Only 4 of this line are not billed yet, and what is not billed goes back first\. Send back 4 on this return, and the rest of the 7, which is billed, on another return after it\./u,
  );
  assert.throws(
    () => chooseReturnLines([line()], typed('7'), SEND_BACK_WORDS),
    /Only 4 of this line can still be sent back, not 7\./u,
  );
  assert.equal(
    chooseReturnLines([line(true)], typed('4'), SEND_BACK_WORDS).rows[0]!
      .quantity,
    '4',
  );
  // 4 of 10 at 12.00 not billed: 48.00; 4 of 10 billed at 13.00: 52.00.
  const position = { goneUnits: '0', goneMinor: '0' };
  assert.equal(
    backMinor(
      {
        ...position,
        billed: false,
        units: '4',
        minor: '4800',
        unitMinorN: '1200',
        unitMinorD: '1',
      },
      fraction(4n),
    ),
    4800n,
  );
  assert.equal(
    backMinor(
      { ...position, billed: true, units: '10', minor: '13000' },
      fraction(4n),
    ),
    5200n,
  );
});
