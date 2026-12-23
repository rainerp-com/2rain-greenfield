import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeApplicationPackage,
  type LayoutDefinition,
} from '../../packages/canonical-model/src/index.js';
import { popupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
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
      {
        label: 'Deposit',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
      { label: 'Weight', type: 'quantity', scale: 2, unit: 'kg' },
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

/** Notes the owner's own rule refuses, so a save comes back with its values. */
export const REFUSED_NOTES = 'Not these notes';
const v = 'v6';
const notesRule = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: `${local('rule')}_notes_allowed`,
    targetId: VISIT,
    boundOperationIds: [
      `${local('operation')}_create`,
      `${local('operation')}_update`,
    ],
    trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
    absence: { schemaVersion: v, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'Choose other notes.',
    fieldAnchors: [visitField('notes')],
    predicate: {
      schemaVersion: v,
      kind: 'not',
      term: {
        schemaVersion: v,
        kind: 'comparison',
        operator: 'equal',
        left: {
          schemaVersion: v,
          kind: 'field',
          fieldId: visitField('notes'),
          select: 'value',
        },
        right: {
          schemaVersion: v,
          kind: 'literal',
          scalar: { kind: 'text', value: REFUSED_NOTES },
        },
      },
    },
  },
};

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

/**
 * A record button that asks for the notes and a bank account, and fixes the
 * name itself: the person types two inputs, and a file may fill one of them.
 */
const notePopup = (authored: unknown) => {
  const model = normalizeApplicationPackage(
    authored as Parameters<typeof normalizeApplicationPackage>[0],
  ) as unknown as LayoutDefinition;
  const options = popupOptions(
    model,
    model.surfaces.find(
      (surface) => surface.surfaceId === local('surface') + '_detail',
    )!,
  );
  const option = options.find(
    (candidate) => candidate.target.kind === 'update',
  );
  assert.ok(option, 'the record page offers no update button');
  return popupCommand([option], {
    option: popupOptionId(option),
    label: 'Note from file',
    inputs: [
      { binding: visitField('notes'), source: 'entry' },
      { binding: visitField('bank_account'), source: 'entry' },
      { binding: visitField('name'), source: 'constant', value: 'Fixed name' },
    ],
  });
};

/** The owner's design; `extra` changes are made on top of what it shows. */
export function fillFormApplication(
  extra: (authored: unknown) => readonly unknown[] = (authored) => [
    customization.layoutCommand(layoutOf(authored, NOTE_FORM, 'create'), {
      action: 'hideFill',
    }),
    notePopup(authored),
    notesRule,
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
