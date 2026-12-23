/**
 * STOCK-DIMENSIONS-1: sell by the case, stock by the each, on the lines of
 * any record type an owner builds. The lines take stock through the shared
 * "Lines take stock" member; the person enters a quantity in any unit and the
 * existing exact conversion writes the item's own stock quantity and unit,
 * which is all the slip ever copies. A work order is a test case only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  invalidQuantityEntry,
  type QuantityEntry,
} from '../../packages/canonical-model/src/quantity-entry.js';
import { catalogDefinition } from '../../packages/customization/src/document-generation-draft.js';
import {
  draftLineStock,
  lineStockSentence,
  lineStockTargets,
} from '../../packages/customization/src/line-stock-draft.js';
import {
  applyCustomizationPatches,
  compileInSandbox,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { draftLinkedDocument } from '../../packages/customization/src/linked-document-draft.js';
import * as entered from '../helpers/entered-units-fixture.js';
import {
  acknowledgement,
  applyChain,
  base,
  ent,
  fld,
  parse,
  serializeRelease,
  tip,
} from '../helpers/line-stock-fixture.js';
import {
  sellingUnitHost,
  sellingUnitMember,
} from '../helpers/stock-dimensions-fixture.js';

type Json = Record<string, unknown>;

test('lines that take stock accept a quantity in any unit and the existing checks admit it', () => {
  const applied = applyChain([sellingUnitHost(), sellingUnitMember()]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const authored = (applied as { authored: Json }).authored;
  const entry = (authored.quantityEntries as QuantityEntry[]).find(
    (e) => e.entityId === ent('work_order_lines'),
  );
  assert.ok(entry);
  assert.equal(entry.fieldId, fld('work_order_lines_qty'));
  assert.equal(entry.baseCodeId, fld('work_order_lines_stock_unit'));
  assert.equal(entry.enteredFieldId, fld('work_order_lines_entered_qty'));
  assert.equal(
    entry.price,
    undefined,
    'an issue is never priced per entered unit',
  );
  assert.equal(invalidQuantityEntry(catalogDefinition(authored)), undefined);
});

test('the record whose lines take stock in any unit compiles, and the approval says so', async () => {
  const compiled = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: [sellingUnitHost(), sellingUnitMember()]
      .map(parse)
      .map((p) => preparePatchForRecording(p)),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 3000),
  );
  const text = (
    compiled as unknown as { steps: { rendered: { text: string } }[] }
  ).steps.at(-1)!.rendered.text;
  assert.match(
    text,
    /Each Lines line is entered as “Entered qty” in “Entered unit”\. On save the matching Unit conversion writes “Qty” in “Stock unit”, the item's own stock unit\./u,
  );
});

test('a take-stock binding that reads the entered quantity or unit instead of the converted ones is refused', () => {
  const applied = applyChain([sellingUnitHost(), sellingUnitMember()]);
  assert.equal(applied.status, 'applied');
  const authored = (applied as { authored: Json }).authored;
  const entry = (authored.quantityEntries as QuantityEntry[])[0]!;
  const draft = (authored.operations as Json[]).find((o) => o.lineStock)!;
  const host = (draft.lineStock as { host: Json }).host;
  for (const [role, swapped] of [
    ['quantity', entry.enteredFieldId],
    ['unit', entry.enteredCodeId],
  ] as const) {
    const copy = structuredClone(authored);
    const h = (
      (copy.operations as Json[]).find((o) => o.lineStock)!.lineStock as {
        host: Json;
      }
    ).host;
    h[role] = swapped;
    assert.notEqual(
      invalidQuantityEntry(catalogDefinition(copy)),
      undefined,
      `two cases would leave stock as two each (${role})`,
    );
  }
  assert.equal(host.quantity, entry.fieldId);
});

test('the Customize form and the AI drafter offer the entered unit from one catalog and draft the same member', () => {
  const applied = applyChain([sellingUnitHost()]);
  assert.equal(applied.status, 'applied');
  const authored = (applied as { authored: Json }).authored;
  const target = lineStockTargets(authored).find(
    (t) => t.recordType === ent('work_order'),
  );
  assert.ok(target, 'the work order lines are not offered');
  assert.deepEqual(
    target.enteredQuantities.map((c) => c.label),
    ['Entered qty'],
  );
  assert.ok(target.enteredUnits.some((c) => c.label === 'Entered unit'));
  const choice = {
    kind: 'declareLineStock',
    lineTable: target.lines,
    item: target.items[0]!.id,
    quantity: fld('work_order_lines_qty'),
    unit: fld('work_order_lines_stock_unit'),
    location: { on: 'header', link: target.locations[0]!.id },
    enteredUnits: {
      quantity: fld('work_order_lines_entered_qty'),
      unit: fld('work_order_lines_entered_unit'),
    },
  };
  const drafted = draftLineStock([target], choice);
  const { kind: _kind, ...expected } = sellingUnitMember();
  void _kind;
  assert.deepEqual(
    { ...drafted, kind: 'declareLineStock' },
    { kind: 'declareLineStock', ...expected },
  );
  // The AI drafter dispatches declareLineStock to the same function.
  assert.match(
    lineStockSentence(target, 'quantityOnly', false, true),
    /another unit/u,
  );
  assert.throws(
    () => draftLineStock([target], { ...choice, unit: undefined }),
    /To enter another unit/u,
  );
  assert.throws(
    () =>
      draftLineStock([target], {
        ...choice,
        enteredUnits: {
          ...choice.enteredUnits,
          quantity: fld('work_order_lines_qty'),
        },
      }),
    /To enter another unit/u,
  );
});

test('apply refuses an entered unit whose stock quantity a person could leave out or type', () => {
  for (const overrides of [
    { unit: undefined },
    {
      enteredUnits: {
        quantity: fld('work_order_lines_qty'),
        unit: fld('work_order_lines_entered_unit'),
      },
    },
  ]) {
    const result = (() => {
      try {
        return applyChain([
          sellingUnitHost(),
          sellingUnitMember('Work order', overrides),
        ]);
      } catch (error) {
        return { status: 'unparsed', message: String(error) };
      }
    })();
    assert.notEqual(result.status, 'applied', JSON.stringify(overrides));
  }
});

test('merge lane (LOT-SERIAL-1 base): the Builder checkbox and the Customize form draft the identical entered-units member', () => {
  const authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const builder = draftLinkedDocument(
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
  ) as { patches: Json[] };
  const member = builder.patches.find(
    (c) => c.kind === 'declareLineStock',
  ) as Json;
  assert.ok(member, 'the Builder drafts line stock');
  // The record and its lines without the stock member, then the form's draft.
  const host = applyCustomizationPatches(
    authored,
    [
      preparePatchForRecording(
        entered.patch({
          ...builder,
          patches: builder.patches.filter((c) => c.kind !== 'declareLineStock'),
        }),
      ),
    ],
    undefined,
    true,
  );
  assert.equal(host.status, 'applied', JSON.stringify(host));
  const target = lineStockTargets((host as { authored: Json }).authored).find(
    (t) => t.recordType === member.recordType,
  );
  assert.ok(target, 'the form offers the Builder-made lines');
  const drafted = draftLineStock([target], {
    kind: 'declareLineStock',
    lineTable: target.lines,
    item: member.item,
    quantity: member.quantity,
    unit: member.unit,
    location: member.location,
    enteredUnits: member.enteredUnits,
  }) as Json;
  for (const key of [
    'recordType',
    'lines',
    'item',
    'quantity',
    'unit',
    'enteredUnits',
    'location',
  ])
    assert.deepEqual(drafted[key], member[key], key);
});
