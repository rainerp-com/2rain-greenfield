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
  // Its create form hides "Fill from file" in Customize; its edit form does not.
  {
    kind: 'addRecordType',
    label: 'Call note',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
];

type Applied = Parameters<typeof customization.currentLayout>[0];
export const NOTE_FORM = 'northstar.app:surface.custom_call_note_form';
export const layoutOf = (
  authored: unknown,
  surfaceId: string,
  mode: 'create' | 'edit' | 'detail',
) => {
  const def = authored as Applied;
  const target = customization.currentLayout(
    def,
    def.surfaces.find((surface) => surface.surfaceId === surfaceId)!,
    mode,
  );
  assert.ok(target, `${surfaceId} has no ${mode} layout`);
  return target;
};

const applied = (
  base: Record<string, unknown>,
  patches: readonly unknown[],
) => {
  const result = customization.applyCustomizationPatches(
    base,
    patches.map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result;
};

/** The owner's design; `extra` changes are made on top of what it shows. */
export function fillFormApplication(
  extra: (authored: unknown) => readonly unknown[] = (authored) => [
    customization.layoutCommand(layoutOf(authored, NOTE_FORM, 'create'), {
      action: 'hideFill',
    }),
  ],
) {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const first = applied(base, visitPatches);
  const result = applied(base, [...visitPatches, ...extra(first.authored)]);
  const authored = result.authored as Parameters<typeof rentalApplication>[0];
  return {
    authored,
    compiled: rentalApplication(authored, result.permissionBindings),
  };
}
