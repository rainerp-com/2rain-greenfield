/**
 * SAY-1: goods of a made-up trade that are asked for, come in, and are billed.
 * The product's own drafters write the parts, so that the bill is one that is
 * compared with its order and its arrival; no code names these types.
 */
import assert from 'node:assert/strict';

import { comparisonOfKey } from '../../packages/canonical-model/src/receipt-comparison.js';
import {
  draftLinkedDocument,
  draftReceiptPayable,
  staffChargeTargets,
  staffLineReferenceTargets,
} from '../../packages/customization/src/linked-document-draft.js';
import { draftGoodsBack } from '../../packages/customization/src/supplier-return-draft.js';
import { hireBase, type Row } from './company-rule-fixture.js';
import { designOf, entity, id, link, type } from './config-made-up.js';

/** `back`: goods can be sent back to the seller, and come in again. */
export function goodsBillsDesign(back = false): Row {
  let design = hireBase();
  const add = (drafted: unknown) => {
    assert.ok(drafted);
    const one = drafted as Row;
    design = designOf((one.patches as Row[] | undefined) ?? [one], design);
  };
  const place = id('entity.location');
  const reference = { target: id('entity.item'), label: 'Ware' };
  add(type('Oil seller'));
  const orders = structuredClone(
    draftLinkedDocument(design, place, 'Oil orders', 'exactDecimal', {
      ...{ linesLabel: 'Lines', valueLabel: 'Asked', reference },
      columns: [
        { label: 'Unit', format: 'shortCode' },
        { label: 'Unit price', format: 'exactDecimal' },
      ],
      stock: 'supply',
    }),
  ) as unknown as { patches: Row[] };
  (orders.patches[0]!.fields as Row[]).push({
    ...{ label: 'Currency', type: 'currency', required: true },
  });
  add(orders);
  add(link('oil_orders', 'Seller', 'oil_seller', true));
  add(
    draftLinkedDocument(design, place, 'Oil arrivals', 'exactDecimal', {
      ...{ linesLabel: 'Lines', valueLabel: 'Arrived', reference, columns: [] },
      headerReference: { target: entity('oil_orders'), label: 'Order' },
      stock: 'receiveAgainstSupplyWithCost',
    }),
  );
  const [pick] = staffChargeTargets(design, staffLineReferenceTargets(design));
  const comparison = comparisonOfKey(pick!.comparisons[0]!.target)!;
  add(
    draftReceiptPayable(design, 'Oil bills', {
      ...{ target: pick!.target, account: entity('oil_seller') },
      ...{ product: reference.target, prefix: 'OB', comparison },
    }),
  );
  if (back)
    add(
      draftGoodsBack(design, entity('oil_arrivals'), {
        ...{ label: 'Oil returned', againLabel: 'Oil again' },
      }),
    );
  return design;
}
