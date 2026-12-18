/**
 * STOCK-DIMENSIONS-1: sell by the case, stock by the each, on the lines of
 * any record type an owner builds. The lines take stock through the shared
 * "Lines take stock" member; the person enters a quantity in any unit and the
 * existing exact conversion writes the item's own stock quantity and unit,
 * which is all the slip ever copies. A work order is a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  invalidQuantityEntry,
  type QuantityEntry,
} from '../../packages/canonical-model/src/quantity-entry.js';
import { catalogDefinition } from '../../packages/customization/src/document-generation-draft.js';
import {
  compileInSandbox,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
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
import { sellingUnitHost, sellingUnitMember } from '../helpers/stock-dimensions-fixture.js';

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
  assert.equal(entry.price, undefined, 'an issue is never priced per entered unit');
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
