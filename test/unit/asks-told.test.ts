/** READ-CHANGE-ACT, no database, THE SECOND MUST: red at 61cdb811b1. Whoever approves
 * it reads that everybody who may do the action writes the field from today, without
 * the right to edit the record and over what is there (pressed in `rights.test.ts`). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeApplicationPackage } from '@north-star/canonical-model';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
const N = 'northstar.app',
  E = `${N}:entity.custom_kite`,
  NOTE = `${N}:field.custom_kite_note`;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
const made = (...changes: unknown[]) => {
  const done = applyCustomizationPatches(
    base,
    changes.map((c) => {
      const p = parseCustomizationPatch(c);
      assert.ok(p.status === 'parsed', JSON.stringify(p));
      return p.patch;
    }),
  );
  assert.ok(done.status === 'applied', JSON.stringify(done));
  return normalizeApplicationPackage(done.authored as never);
};
const first = [
  {
    kind: 'addRecordType',
    label: 'Kite',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Note', type: 'text' },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: E,
    initial: 'Down',
    states: [{ label: 'Down' }, { label: 'Up' }],
    transitions: [{ label: 'Fly', from: 'Down', to: 'Up' }],
  },
];
test('the approver is told who writes the field from today', () => {
  const said = renderReleaseDiff({
    diff: { changes: [] } as never,
    storage: [],
    from: made(...first) as never,
    to: made(...first, {
      kind: 'extendLifecycle',
      entity: E,
      states: [],
      transitions: [],
      asking: [{ action: 'Fly', asks: [NOTE] }],
    }) as never,
  }).text;
  assert.match(said, /asks for “Note”/u, said.slice(0, 600));
  console.log('#', said.slice(0, 900));
  assert.match(said, /right to edit|may edit/u);
});
