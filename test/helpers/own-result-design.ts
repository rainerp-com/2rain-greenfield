import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { NS, SHOP } from './result-marks-design.js';
import { reportStep } from './report-opens-design.js';

/** ONE-SHOP-ROLE-1: a list of shops whose link “Manager” names a person. */
export const PARTY = `${NS}entity.party`;
export const SHOP_MANAGER = `${NS}relation.custom_shop_manager`;

/** The two changes the owner makes in Customize, over any design with shops. */
export function withManagers(authored: Record<string, unknown>) {
  const applied = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse({
      kind: 'addLink',
      entity: SHOP,
      label: 'Manager',
      target: PARTY,
    }),
    CustomizationPatchSchema.parse({
      kind: 'declareResultMark',
      entity: SHOP,
      sources: [],
      person: SHOP_MANAGER,
    }),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored;
}

/** REPORT-OPENS-1: the fee notes of each shop, as the owner's form makes it. */
export const FEES_BY_SHOP = 'Fees by shop';
export function withFeesByShop(authored: Record<string, unknown>) {
  const applied = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse(
      reportStep({
        name: FEES_BY_SHOP,
        on: 'custom_fee_note',
        groups: ['Shop (linked record)'],
        sums: ['Sum Total'],
      }).draft(authored as never),
    ),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored;
}
