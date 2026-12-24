import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftRecordAdditions,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { stockCostsIds } from '../../packages/customization/src/apply/declare-stock-costs.js';
import { finishedGoodsIds } from '../../packages/customization/src/finished-goods-draft.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { NS } from '../agent/agent-world.js';

type Row = Record<string, unknown>;
const entity = (local: string) => `${NS}:entity.${local}`;
const ORDER = entity('custom_work_order');
export const MAKER_BILL = 'custom_maker_bill';
export const MADE = 'custom_finished_goods';
export const UNMADE = 'custom_finish_undone';
export const MADE_IDS = finishedGoodsIds(NS, {
  label: 'Finished goods',
  undoLabel: 'Finish undone',
  item: '',
  quantity: '',
  addCost: stockCostsIds(entity(MAKER_BILL), 'add').operationId,
});

/**
 * MAKE-STOCK-1 on the release of `mirror-undo-world.ts`: a work order that
 * makes a unit, and a supplier's bill whose cost can be put on it later.
 */
export function madeUnits(before: Row): Row {
  const changed = (base: Row, change: unknown): Row => {
    const result = applyCustomizationPatches(
      base as never,
      [preparePatchForRecording(CustomizationPatchSchema.parse(change))],
      undefined,
      true,
    );
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result).slice(0, 900),
    );
    const { authored } = result as unknown as { authored: Row };
    return { ...authored, package: base.package };
  };
  const bill = openDocument(
    entity(MAKER_BILL),
    'Maker bill',
    entity('party'),
    'MB',
    'debit',
    'payable',
  );
  const billed = changed(before, { kind: 'changeSet', patches: bill });
  const costed = changed(billed, {
    kind: 'declareStockCosts',
    entity: entity(MAKER_BILL),
  });
  const change = draftRecordAdditions(costed, ORDER, {
    finishedGoods: { label: 'Finished goods', undoLabel: 'Finish undone' },
  });
  assert.ok(change, 'finished goods are not offered');
  return changed(costed, change);
}
