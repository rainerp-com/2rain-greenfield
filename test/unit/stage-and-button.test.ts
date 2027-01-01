/**
 * COPY-LEFT-1: one change set may add a stage to a live record type and, after
 * it, a button that makes a record of the same type. Whoever reads the live
 * design as it runs (the forms, the drafter, a ready part) finds the field the
 * stage is kept in there already; with one more stage it is made anew.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalAuthoredProjection,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  CustomizationPatchSchema,
  applyCustomizationPatches,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const KITE = `${NS}entity.custom_kite`;
const TAG = `${NS}entity.custom_kite_tag`;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const apply = (on: object, ...members: object[]) => {
  const outcome = applyCustomizationPatches(
    on as never,
    members.map((one) =>
      preparePatchForRecording(CustomizationPatchSchema.parse(one)),
    ),
  );
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return (outcome as Extract<typeof outcome, { status: 'applied' }>).authored;
};
const live = canonicalAuthoredProjection(
  normalizeApplicationPackage(
    apply(
      base,
      type('Kite'),
      type('Kite tag'),
      {
        kind: 'addLink',
        entity: TAG,
        label: 'Kite',
        target: KITE,
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: KITE,
        initial: 'Folded',
        states: [{ label: 'Folded' }, { label: 'Flying' }],
        transitions: [{ label: 'Launch', from: 'Folded', to: 'Flying' }],
      },
    ) as never,
  ),
) as unknown as Row;

const set = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'extendLifecycle',
      entity: KITE,
      states: [{ label: 'Torn' }],
      transitions: [{ label: 'Tear', from: 'Flying', to: 'Torn' }],
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make the tag',
      source: KITE,
      gate: { states: [`${NS}state.custom_kite_torn`] },
      target: {
        kind: 'create',
        entity: TAG,
        backLink: `${NS}relation.custom_kite_tag_kite`,
        header: [
          {
            from: `${NS}field.custom_kite_name`,
            to: `${NS}field.custom_kite_tag_name`,
          },
        ],
        repeat: 'once',
      },
    },
  ],
};

test('a stage and a button that makes a record go into one change of a live type', () => {
  const after = normalizeApplicationPackage(
    apply(live, set) as never,
  ) as unknown as Row;
  const stage = (after.fields as Row[]).find(
    ({ fieldId }) => fieldId === `${NS}derived_state_field.machine.custom_kite`,
  );
  assert.deepEqual(
    ((stage!.fieldType as Row).options as Row[]).map(({ label }) => label),
    ['Folded', 'Flying', 'Torn'],
  );
  assert.ok(
    (after.documentGenerations as Row[]).some(
      ({ label }) => label === 'Make the tag',
    ),
  );
});
