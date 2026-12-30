/**
 * INVENTORY-FOR-CUSTOM-APPS-1: buy in one unit, keep stock in another, on
 * any owner-built receipt; and charge line stock to its record at cost from
 * the same draft path the AI drafter and the Customize form share.
 */
import { withoutLineNumbers } from '../helpers/without-line-numbers.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { exactUnitCost } from '../../packages/postgres-provider/src/exact-unit-quantity.js';
import { prepareQuantities } from '../../packages/postgres-provider/src/quantity-mutation.js';
import {
  invalidQuantityEntry,
  QUANTITY_PRICE_OPERATION_READER,
  type QuantityEntry,
} from '../../packages/canonical-model/src/quantity-entry.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { OPERATION_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  applyCustomizationPatches,
  DRAFTER_KINDS,
  compileInSandbox,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { catalogDefinition } from '../../packages/customization/src/document-generation-draft.js';
import {
  draftLinkedDocument,
  matchesLinkedDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import {
  draftLineStock,
  lineStockSentence,
  lineStockTargets,
} from '../../packages/customization/src/line-stock-draft.js';
import { hasStockCostInputs } from '../../packages/customization/src/line-stock.js';
import {
  ENTERED,
  enteredUnitsReceipt,
  patch,
  pricedReceiptFixture,
} from '../helpers/entered-units-fixture.js';
import {
  acknowledgement,
  applyChainWithArrivals,
  base,
  hostChange,
  serializeRelease,
  tip,
} from '../helpers/line-stock-fixture.js';

type Json = Record<string, unknown>;
const bounds = { enteredScale: 2, precision: 38, scale: 18 };

test('a price per entered unit converts to the cost of one stock unit exactly', () => {
  // A case of 24 at 24.00 is 1.00 each and keeps the 48.00 line value.
  assert.deepEqual(exactUnitCost('24.00', '2', '48', '24', '1', bounds), {
    baseCost: '1',
  });
  // A three-pack at 10.00: nine places keep 10.00; two places would lose a cent.
  assert.deepEqual(
    exactUnitCost('10.00', '1', '3', '3', '1', { ...bounds, scale: 9 }),
    { baseCost: '3.333333333' },
  );
  assert.deepEqual(
    exactUnitCost('10.00', '1', '3', '3', '1', {
      ...bounds,
      precision: 22,
      scale: 2,
    }),
    { refusal: 'UNIT_COST_NOT_EXACT' },
  );
  // Half-even on the stored scale: 0.125 -> 0.12 and 0.375 -> 0.38.
  assert.deepEqual(
    exactUnitCost('1.00', '8', '8', '1', '1', { ...bounds, scale: 18 }),
    { baseCost: '1' },
  );
  assert.deepEqual(
    exactUnitCost('0.25', '1', '2', '2', '1', {
      enteredScale: 3,
      precision: 22,
      scale: 2,
    }),
    { refusal: 'UNIT_COST_NOT_EXACT' },
    '0.125 rounds to 0.12 and 2 x 0.12 is not 0.250',
  );
  assert.deepEqual(
    exactUnitCost('0.75', '1', '2', '2', '1', {
      enteredScale: 1,
      precision: 22,
      scale: 2,
    }),
    { refusal: 'UNIT_COST_NOT_EXACT' },
    'an entered price finer than its own field is refused',
  );
  assert.deepEqual(
    exactUnitCost('0.7', '1', '2', '2', '1', {
      enteredScale: 1,
      precision: 22,
      scale: 2,
    }),
    { baseCost: '0.35' },
  );
  // A reverse rule (12 each make 1 dozen entered as 1/12): 1 each at 0.50
  // when the entered unit is smaller than the stock unit.
  assert.deepEqual(exactUnitCost('0.50', '12', '1', '1', '12', bounds), {
    baseCost: '6',
  });
  assert.deepEqual(
    exactUnitCost('1.00', '1', '24', '24', '1', { ...bounds, precision: 1 }),
    { refusal: 'UNIT_QUANTITY_OUT_OF_RANGE' },
  );
  // A whole-number entered price beside a two-place stock cost: 3 x 3.33 is
  // 9.99, not 10, even though both round to 10 at the entered price's places.
  assert.deepEqual(
    exactUnitCost('10', '1', '3', '3', '1', {
      enteredScale: 0,
      precision: 22,
      scale: 2,
    }),
    { refusal: 'UNIT_COST_NOT_EXACT' },
    'a coarse entered price field hid a lost cent of the stock cost',
  );
  // A three-place currency with a two-place entered price: 3 x 0.333 is
  // 0.999, not 1.000.
  assert.deepEqual(
    exactUnitCost('1.00', '1', '3', '3', '1', {
      enteredScale: 2,
      precision: 23,
      scale: 3,
    }),
    { refusal: 'UNIT_COST_NOT_EXACT' },
    'a two-place entered price hid a lost mill of a three-place cost',
  );
  assert.deepEqual(
    exactUnitCost('24', '2', '48', '24', '1', {
      enteredScale: 0,
      precision: 22,
      scale: 2,
    }),
    { baseCost: '1' },
  );
});

test('an ordinary case price keeps its value through an 18-place cost per stock unit', () => {
  const form = { enteredScale: 4, precision: 38, scale: 18 };
  // One case of 12 at 10.00: rounded once to 0.833333333333333333; 12 x that
  // is 9.999999999999999996, which the receipt's one rounding books as 10.00.
  assert.deepEqual(exactUnitCost('10.00', '1', '12', '12', '1', form), {
    baseCost: '0.833333333333333333',
  });
  assert.deepEqual(exactUnitCost('10.00', '1', '3', '3', '1', form), {
    baseCost: '3.333333333333333333',
  });
  // A three-pack at 10.15: the nearest cost (...333) gives 10.149999...,
  // which half-up rounds to 10.1 at one place while 10.15 rounds to 10.2.
  // The other neighbour (...334) rounds like 10.15 at every place.
  assert.deepEqual(exactUnitCost('10.15', '1', '3', '3', '1', form), {
    baseCost: '3.383333333333333334',
  });
  // A stock cost of two places still refuses a price that does not divide.
  assert.deepEqual(
    exactUnitCost('10.00', '1', '12', '12', '1', {
      ...form,
      precision: 22,
      scale: 2,
    }),
    { refusal: 'UNIT_COST_NOT_EXACT' },
  );
});

test("the Builder form drafts the entered price at a currency's places beside an 18-place stock cost", () => {
  const { receipt } = pricedReceiptFixture(undefined, { enteredUnits: true });
  assert.ok(receipt.kind === 'changeSet');
  const table = receipt.patches.find((p) => p.kind === 'addLineTable');
  assert.ok(table?.kind === 'addLineTable');
  const scale = (label: string) => {
    const found = table.fields.find((f) => f.label === label) as
      { precision?: number; scale?: number } | undefined;
    assert.ok(found?.scale !== undefined && found.precision !== undefined);
    return { precision: found.precision, scale: found.scale };
  };
  const entered = scale('Entered unit cost');
  const stock = scale('Unit cost');
  assert.deepEqual(entered, { precision: 24, scale: 4 });
  assert.deepEqual(stock, { precision: 38, scale: 18 });
  assert.deepEqual(
    exactUnitCost('10.00', '1', '12', '12', '1', {
      enteredScale: entered.scale,
      ...stock,
    }),
    { baseCost: '0.833333333333333333' },
    'the form-drafted receipt refused one case of 12 at 10.00',
  );
});

test('a new item without a new price is refused before anything is read', async () => {
  const { setup, receipt } = pricedReceiptFixture(undefined, {
    enteredUnits: true,
  });
  const applied = applyCustomizationPatches(setup, [receipt], undefined, true);
  assert.ok(applied.status === 'applied');
  const [b] = (applied.authored as { quantityEntries: QuantityEntry[] })
    .quantityEntries;
  assert.ok(b?.owner && b.price);
  // A store whose item link is a stored field, so an update can carry it.
  const itemField = 'northstar.app:field.line_item';
  const storage = {
    entities: [],
    relations: [
      {
        sourceEntityId: b.entityId,
        relationId: b.owner.relationId,
        relationColumn: { origin: 'field', physicalName: 'line_item' },
      },
    ],
  };
  const entity = {
    entityId: b.entityId,
    columns: [{ canonicalFieldId: itemField, physicalName: 'line_item' }],
  };
  const prior = {
    [itemField]: 'item-a',
    [b.fieldId]: '5',
    [b.baseCodeId]: 'EA',
    [b.price.enteredFieldId]: '4',
    [b.price.fieldId]: '4',
  };
  const attempt = (patch: Record<string, string>) =>
    prepareQuantities(
      {
        client: null as never,
        storage: storage as never,
        entity: entity as never,
        recordId: 'line',
        relations: {},
        company: 'company',
        patch,
        prior,
        restore: false,
        // Past the item check, the first catalogue read is refused.
        grant: Object.assign(async () => false, {
          mayTouchLine: async () => false,
          isTheirs: async () => false,
        }),
        refuse: (code: string) => Object.assign(new Error(code), { code }),
      },
      [b],
      () => ({ precision: 29, scale: 9 }),
    ).then(
      () => 'stored',
      (e: Error & { code?: string }) => e.message,
    );
  assert.equal(
    await attempt({ [itemField]: 'item-b', [b.fieldId]: '5' }),
    'UNIT_ENTRY_GROUP_INVALID',
    "the old item's price was reread for the new item",
  );
  for (const allowed of [
    { [itemField]: 'item-b', [b.fieldId]: '5', [b.price.enteredFieldId]: '6' },
    { [itemField]: 'item-a', [b.fieldId]: '5' },
  ])
    assert.equal(
      await attempt(allowed),
      'UNIT_CONVERSION_UNAVAILABLE',
      'a priced or unchanged item was refused at the item check',
    );
});

function receiptWithEntry(
  options: Parameters<typeof enteredUnitsReceipt>[1] = {},
) {
  const { setup, receipt } = pricedReceiptFixture();
  const applied = applyCustomizationPatches(
    setup,
    [enteredUnitsReceipt(receipt, options)],
    undefined,
    true,
  );
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return { setup, receipt, authored: (applied as { authored: Json }).authored };
}

test('Customize declares an entered unit on a priced receipt that the existing checks accept', () => {
  const { authored } = receiptWithEntry();
  const entry = (authored.quantityEntries as QuantityEntry[])[0]!;
  assert.equal(entry.entityId, ENTERED.line);
  assert.equal(entry.fieldId, ENTERED.stockQuantity);
  assert.equal(entry.baseCodeId, ENTERED.stockUnit);
  assert.deepEqual(entry.price, {
    enteredFieldId: ENTERED.unitCost,
    fieldId: ENTERED.stockCost,
  });
  assert.equal(entry.owner?.baseCodeId, 'northstar.app:field.item_base_unit');
  const revision = catalogDefinition(authored);
  assert.equal(invalidQuantityEntry(revision), undefined);
  assert.ok(
    postingOperationReaderFloors(withoutLineNumbers(revision)).includes(
      QUANTITY_PRICE_OPERATION_READER,
    ),
    'an older runtime would post the entered price as the stock cost',
  );
  assert.ok(
    Object.values(OPERATION_READER_RUNGS).includes(
      QUANTITY_PRICE_OPERATION_READER,
    ),
  );
  const op = (authored.operations as Json[]).find(
    (o) => (o.documentPosting as Json | undefined)?.effect === 'receive',
  )!;
  const roles = (op.documentPosting as { roles: Json }).roles;
  assert.equal(roles.quantity, ENTERED.stockQuantity);
  assert.equal(roles.unitCost, ENTERED.stockCost);
  assert.ok(!('enteredUnits' in roles), 'the clerk inputs reached the engine');
});

/** Refused by the declaration check, or earlier by normalization. */
function refused(authored: Json): boolean {
  try {
    return invalidQuantityEntry(catalogDefinition(authored)) !== undefined;
  } catch (error) {
    if ((error as Error).name === 'CanonicalModelError') return true;
    throw error;
  }
}

test('the stock engine may read only the converted figures of a measured line', () => {
  const { authored } = receiptWithEntry();
  const swap = (key: string, value: string) => {
    const changed = structuredClone(authored);
    const op = (changed.operations as Json[]).find(
      (o) => (o.documentPosting as Json | undefined)?.effect === 'receive',
    )!;
    ((op.documentPosting as Json).roles as Json)[key] = value;
    return refused(changed);
  };
  // Posting the entered quantity, its code or the price per entered unit.
  assert.ok(swap('quantity', ENTERED.quantity));
  assert.ok(swap('unit', ENTERED.unit));
  assert.ok(swap('unitCost', ENTERED.unitCost));
  // A priced receipt whose entry has no price basis.
  const unpriced = structuredClone(authored);
  delete (unpriced.quantityEntries as Json[])[0]!.price;
  assert.ok(refused(unpriced));
  // A conversion owned by something other than the item.
  const owner = structuredClone(authored);
  ((owner.quantityEntries as Json[])[0]!.owner as Json).baseCodeId =
    'northstar.app:field.item_name';
  assert.ok(refused(owner));
});

test('a posting that names any clerk-entered figure is refused even outside the roles it binds', () => {
  const { authored } = receiptWithEntry();
  const accepted = catalogDefinition(authored);
  assert.equal(invalidQuantityEntry(accepted), undefined);
  for (const id of [ENTERED.quantity, ENTERED.unit, ENTERED.unitCost]) {
    const revision = structuredClone(accepted) as unknown as {
      operations: { documentPosting?: Json }[];
    };
    const block = revision.operations.find(
      (o) => o.documentPosting?.effect === 'receive',
    )!.documentPosting!;
    block.options = { ...(block.options as Json), extra: id };
    assert.notEqual(
      invalidQuantityEntry(revision as never),
      undefined,
      'the stock posting could read a clerk-entered figure: ' + id,
    );
  }
  // Only a receipt reads a measured line; lines that take stock go by slip.
  const issued = structuredClone(accepted) as unknown as {
    operations: { documentPosting?: Json }[];
  };
  issued.operations.find(
    (o) => o.documentPosting?.effect === 'receive',
  )!.documentPosting!.effect = 'issue';
  assert.notEqual(invalidQuantityEntry(issued as never), undefined);
});

test('Customize reuses the shared Unit lists only in the shape it created', () => {
  const { authored } = receiptWithEntry();
  const shipment = () =>
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Shipment',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Shipped',
        reference: { target: 'northstar.app:entity.item', label: 'Product' },
        stock: true,
        enteredUnits: true,
      },
    );
  const reused = applyCustomizationPatches(
    authored,
    [patch(shipment())],
    undefined,
    true,
  );
  assert.equal(reused.status, 'applied', JSON.stringify(reused));
  const lists = (reused as { authored: Json }).authored.entities as Json[];
  assert.equal(
    lists.filter((e) => e.label === 'Unit conversion').length,
    1,
    'a second conversion list was created',
  );
  const reshaped = structuredClone(authored);
  const code = (reshaped.fields as Json[]).find(
    (f) => f.fieldId === 'northstar.app:field.custom_unit_code',
  )!;
  delete code.businessKey;
  const refused = applyCustomizationPatches(
    reshaped,
    [patch(shipment())],
    undefined,
    true,
  );
  assert.equal(refused.status, 'refused');
  assert.match(JSON.stringify(refused), /Keep the Unit and Unit conversion/u);
});

test('Customize refuses an entered unit whose stock figures a clerk could type', () => {
  const { setup, receipt } = pricedReceiptFixture();
  const changed = structuredClone(enteredUnitsReceipt(receipt)) as unknown as {
    patches: Json[];
  };
  const table = changed.patches.find((p) => p.kind === 'addLineTable')!;
  for (const f of table.fields as Json[])
    if (f.label === 'Unit cost') f.required = true;
  const refused = applyCustomizationPatches(
    setup,
    [patch(changed)],
    undefined,
    true,
  );
  assert.equal(refused.status, 'refused');
  // A priced receipt without an entered price basis does not parse.
  const lifecycle = structuredClone(
    enteredUnitsReceipt(receipt),
  ) as unknown as { patches: Json[] };
  const step = lifecycle.patches.find(
    (p) => p.kind === 'declareLifecycle' && p.receiveStock,
  )!;
  delete ((step.receiveStock as Json).enteredUnits as Json).unitCost;
  assert.throws(() => patch(lifecycle));
});

test('the compiled approval names what the clerk enters and what the conversion writes', async () => {
  const { source, receipt } = pricedReceiptFixture();
  const compiled = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: [source, enteredUnitsReceipt(receipt)],
    tip: serializeRelease(tip()),
  });
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
  const text = (
    compiled as unknown as { steps: { rendered: { text: string } }[] }
  ).steps.at(-1)!.rendered.text;
  assert.match(
    text,
    /Each Entries line is entered as “Entered quantity” in “Entered unit” at “Entered unit cost” per that unit\. On save the matching Unit conversion writes “Arrived” in “Unit”, the item's own stock unit, and “Unit cost” per stock unit\./u,
  );
  assert.match(
    text,
    /or a cost that would change the line value is refused; kept at fewer places \(two, say\), “Unit cost” refuses any price that does not divide evenly by the conversion\./u,
  );
  assert.match(text, /New record type "Unit conversion"/u);
  assert.match(
    text,
    /Units are kept in the Unit list and conversions in the Unit conversion list; changing the unit needs a new price per that unit, and changing the item needs a new price\./u,
  );
});

test('both drafters offer job costing on line stock only where cost reads exist', () => {
  const host = hostChange({});
  const applied = applyChainWithArrivals([host]);
  assert.equal(applied.status, 'applied');
  const authored = (applied as { authored: Json }).authored;
  // The company's own purchases and deliveries stand beside it.
  const offered = lineStockTargets(authored).filter(
    ({ recordType }) => !/purchases|deliveries/u.test(recordType),
  );
  assert.equal(offered.length, 1);
  const target = offered[0]!;
  const choice = {
    kind: 'declareLineStock',
    lineTable: target.lines,
    item: target.items[0]!.id,
    quantity: target.quantities[0]!.id,
    location: { on: target.locations[0]!.on, link: target.locations[0]!.id },
  };
  assert.equal(draftLineStock(offered, choice).costing, 'quantityOnly');
  if (hasStockCostInputs(authored)) {
    assert.deepEqual(target.costings, ['quantityOnly', 'withCost']);
    const member = draftLineStock(offered, { ...choice, costing: 'withCost' });
    assert.equal(member.costing, 'withCost');
    const declared = applyChainWithArrivals([host, member]);
    assert.equal(declared.status, 'applied', JSON.stringify(declared));
    const issue = (
      (declared as { authored: Json }).authored.operations as Json[]
    ).find((o) => (o.documentPosting as Json | undefined)?.effect === 'issue')!;
    assert.equal((issue.documentPosting as Json).costing, 'movingAverage');
    assert.match(
      lineStockSentence(target, 'withCost'),
      /charged to its .* at moving average cost/u,
    );
  } else {
    assert.deepEqual(target.costings, ['quantityOnly']);
  }
  const bare = offered.map((t) => ({
    ...t,
    costings: ['quantityOnly' as const],
  }));
  assert.throws(
    () => draftLineStock(bare, { ...choice, costing: 'withCost' }),
    /quantity only/u,
  );
});

test('the Builder form drafts entered units on a receipt and on lines that take stock', async () => {
  const authored = base();
  const location = 'northstar.app:entity.location';
  const reference = { target: 'northstar.app:entity.item', label: 'Product' };
  const take = draftLinkedDocument(
    authored,
    location,
    'Shipment',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Shipped',
      reference,
      stock: true,
      enteredUnits: true,
    },
  );
  assert.ok(take, 'entered units on taking lines were not drafted');
  const recorded = preparePatchForRecording(patch(take));
  assert.ok(recorded.kind === 'changeSet');
  const member = recorded.patches.at(-1) as Json;
  assert.equal(member.kind, 'declareLineStock');
  assert.deepEqual(member.enteredUnits, {
    quantity: 'northstar.app:field.custom_shipment_lines_entered_quantity',
    unit: 'northstar.app:field.custom_shipment_lines_entered_unit',
  });
  assert.equal(member.unit, 'northstar.app:field.custom_shipment_lines_unit');
  assert.ok(matchesLinkedDocument(authored, recorded), 'did not replay');
  const compiled = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: authored,
    chain: [recorded],
    tip: serializeRelease(tip()),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 2000),
  );
});

test('the Builder form drafts the same priced receipt in any unit and it replays', async () => {
  const { setup, source, receipt } = pricedReceiptFixture(undefined, {
    enteredUnits: true,
  });
  assert.ok(receipt.kind === 'changeSet');
  const step = receipt.patches.find(
    (p) => p.kind === 'declareLifecycle' && p.receiveStock,
  ) as Json;
  assert.deepEqual((step.receiveStock as Json).enteredUnits, {
    quantity: ENTERED.quantity,
    unit: ENTERED.unit,
    unitCost: ENTERED.unitCost,
  });
  assert.ok(matchesLinkedDocument(setup, receipt), 'did not replay');
  const applied = applyCustomizationPatches(setup, [receipt], undefined, true);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const compiled = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: [source, receipt],
    tip: serializeRelease(tip()),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 2000),
  );
});

test('the drafter is told of both entered units and cancelling moves on declareLifecycle', () => {
  const { guidance } = DRAFTER_KINDS.declareLifecycle;
  assert.match(guidance, /enteredUnits lets each line be entered in any unit/u);
  assert.match(
    guidance,
    /receiveStock\.unit and unitCost must then be optional fields/u,
  );
  assert.match(guidance, /cancels:true/u);
});
