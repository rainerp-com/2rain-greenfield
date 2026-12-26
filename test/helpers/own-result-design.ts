import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { NS, SHOP } from './result-marks-design.js';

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
