import assert from 'node:assert/strict';
import { resultMarkSources } from '../../packages/customization/src/apply/declare-result-mark.js';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { finishDesign } from './finish-designs.js';
import { OUTSIDE } from './part-for-record-bills.js';
import {
  changed,
  entity,
  JOB,
  relation,
  type Json,
} from './part-for-record-designs.js';

/**
 * SHOP-RESULT-2: the business of MAKE-STOCK-1 (parts taken for a job at cost, a
 * bill for work outside, later costs, finished goods, counts), whose owner keeps
 * its costs apart. A shop is only an example: a repair business has two shops,
 * a hire company its depots.
 */
export const SHOP = entity('custom_shop');
export const shopLink = (paper: string) =>
  relation(`${paper.startsWith('custom_') ? paper : `custom_${paper}`}_shop`);
export const PLACE_SHOP = shopLink('location');
export const JOB_SHOP = shopLink(JOB);
export const BILL_SHOP = shopLink(OUTSIDE);

/** What was taken for a job can come back in parts. */
function partsBack(design: Json): Json {
  const change = draftRecordAdditions(design, entity(JOB), {
    partReturns: true,
  });
  assert.ok(change, 'returns in parts are not offered');
  return changed(design, change);
}

/** `plain` leaves the kind out: the same lists and links, and nothing else.
 * `also` names more record types that get a link to the shop and give it. */
export function goodsMarksDesign(
  plain = false,
  base = partsBack(finishDesign()),
  also: readonly string[] = [],
): Json {
  const linked = [
    {
      kind: 'addRecordType',
      label: 'Shop',
      companyOwnership: 'tenantShared',
      fields: [{ type: 'text', label: 'Name' }],
    },
    ...[
      entity('location'),
      entity(JOB),
      entity(OUTSIDE),
      ...also.map(entity),
    ].map((from) => ({
      kind: 'addLink',
      entity: from,
      label: 'Shop',
      target: SHOP,
    })),
  ].reduce<Json>((design, patch) => changed(design, patch), base);
  if (plain) return linked;
  const sources = resultMarkSources(linked).filter((s) => s.list === SHOP);
  assert.deepEqual(
    [...new Set(sources.map((s) => s.id))].sort(),
    [BILL_SHOP, JOB_SHOP, PLACE_SHOP, ...also.map(shopLink)].sort(),
  );
  return changed(linked, {
    kind: 'declareResultMark',
    entity: SHOP,
    name: 'Shop',
    sources: [...new Set(sources.map((s) => s.id))],
  });
}
