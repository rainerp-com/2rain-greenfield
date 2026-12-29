/**
 * BUTTON-ACTS-2: a change brings buttons that its form knows nothing of. Whoever
 * opens a saved change in the form that wrote it reads it without them, whatever
 * kind brought them; and a page has the one script only where it has a form.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SURFACE_CLIENT_SCRIPT,
  withPageScript,
} from '../../apps/web/src/surface-client.js';
import { bringsButtons } from '../../packages/customization/src/brings-buttons.js';
import { CHANGE_KINDS } from '../../packages/customization/src/index.js';
import { savedForm } from '../../packages/postgres-provider/src/staff-field-preview.js';

test('a saved change is read as its form wrote it, without the buttons it brought', () => {
  const kinds = [
    // Kinds older than descriptors say it in `brings-buttons.ts`.
    'declareLineFill',
    'declareCustomerLink',
    'declareOpenItem',
    'addBookingSlotTasks',
    ...CHANGE_KINDS.map(({ kind }) => kind as string),
  ].filter((kind) => bringsButtons(kind));
  assert.ok(kinds.length > 6, kinds.join(', '));
  for (const kind of kinds) {
    const written = { kind, label: 'As it was written' };
    const saved = { ...written, buttons: [{ label: { text: 'Brought' } }] };
    const read = (change: object) =>
      savedForm(Buffer.from(JSON.stringify(change)));
    assert.deepEqual(read(saved), written, kind);
    const set = (member: object) => ({
      kind: 'changeSet',
      patches: [{ kind: 'addRecordType', label: 'Another' }, member],
    });
    assert.deepEqual(read(set(saved)), set(written), `${kind} in a set`);
  }
});

test('a page has the one script where a form stands on it, and a paper has none', () => {
  const page = (main: string) =>
    `<!doctype html><html><body><main>${main}</main></body></html>`;
  const form = page('<form method="post"><button>Yes</button></form>');
  const scripted = withPageScript(form);
  assert.ok(scripted.includes(`<script>${SURFACE_CLIENT_SCRIPT}</script>`));
  assert.equal(withPageScript(scripted), scripted);
  for (const nothing of [
    page('<h1>Statement</h1><p>Print a form of this.</p>'),
    page('<h1>Your app is not available</h1><a href="/">Try again</a>'),
    // The switch of persons above every page of a demo.
    page('<h1>Statement</h1>').replace(
      '<main>',
      '<aside><form method="post"></form></aside><main>',
    ),
  ])
    assert.equal(withPageScript(nothing), nothing);
});
