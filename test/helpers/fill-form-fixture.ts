import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as customization from '../../packages/customization/src/index.js';
import { rentalApplication } from './line-totals-fixture.js';

/**
 * FILL-FROM-FILE-2: one owner-built record type, made only with Customize
 * changes, with every field kind its form can be filled with, a long list of
 * choices, and a bank field that must never be filled.
 */
const local = (kind: string) => `northstar.app:${kind}.custom_site_visit`;
export const VISIT = local('entity');
export const visitField = (name: string) => `${local('field')}_${name}`;

export const visitPatches = [
  {
    kind: 'addRecordType',
    label: 'Site visit',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Visit date', type: 'date' },
      { label: 'Fee', type: 'decimal', scale: 2 },
      { label: 'Notes', type: 'text' },
      { label: 'Bank account', type: 'text' },
      {
        label: 'Kind',
        type: 'choice',
        options: ['Survey', 'Repair', 'Delivery', 'Pickup', 'Audit', 'Demo'],
      },
    ],
  },
];

export function fillFormApplication(extra: readonly unknown[] = []) {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const result = customization.applyCustomizationPatches(
    base,
    [...visitPatches, ...extra].map((patch) =>
      customization.CustomizationPatchSchema.parse(patch),
    ),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Parameters<typeof rentalApplication>[0];
  return {
    authored,
    compiled: rentalApplication(authored, result.permissionBindings),
  };
}
