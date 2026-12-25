/**
 * ROLE-PUBLISH-SIGNED-1 review fix S1 / orchestrator ruling 2: the role
 * composer's preview of a changed role says "nobody loses anything" only for a
 * counted zero; a count that could not be read is said to be unavailable.
 * Expected reds: test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { roleTerms } from '../../apps/web/src/component-registry.js';
import type { StaffRoleTerms } from '../../apps/web/src/staff-role-screen.js';

const create = { permissionId: 'p.create', label: 'Create' };
const read = { permissionId: 'p.read', label: 'Read' };
const changed = (losses: StaffRoleTerms['losses']): StaffRoleTerms => ({
  roleKey: 'desk',
  label: 'Desk',
  permissions: [create],
  revises: { priorLabel: 'Desk', added: [], removed: [read] },
  ...(losses !== undefined && { losses }),
});
const render = (losses: StaffRoleTerms['losses']) =>
  roleTerms({ choices: [create, read], terms: changed(losses) });
const NOBODY = /Nobody who holds this role now loses anything/u;
const UNAVAILABLE =
  /The number of people who hold this role now is unavailable/u;

test('a changed role preview names the holders who lose something and never says nobody loses', () => {
  const html = render({
    people: 2,
    lost: [{ ...read, people: 2 }],
  });
  assert.doesNotMatch(
    html,
    NOBODY,
    'the preview said nobody loses anything while holders lose',
  );
  assert.match(html, /When this goes live, 2 people who hold this role lose/u);
});

test('a changed role preview says nobody loses anything only for a counted zero', () => {
  assert.match(render({ people: 0, lost: [] }), NOBODY);
  for (const uncounted of [null, undefined]) {
    const html = render(uncounted);
    assert.doesNotMatch(
      html,
      NOBODY,
      'the preview said nobody loses anything without a count',
    );
    assert.match(
      html,
      UNAVAILABLE,
      'the preview did not say the count is unavailable',
    );
  }
});

test('the preview does not tell a sole owner that somebody else must approve', () => {
  const html = render({ people: 0, lost: [] });
  assert.doesNotMatch(html, /Another person must approve it/u);
  assert.match(
    html,
    /by another person who may approve changes, or by you if you are the owner and nobody else can/u,
  );
});
