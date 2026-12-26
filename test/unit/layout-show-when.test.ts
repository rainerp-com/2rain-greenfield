/**
 * SCREENS-UPGRADE-1: a form field that shows only for some answers of another:
 * one more edit of the existing layout change, offered alike by the screen and
 * the drafter. It arranges a form; it never becomes a check.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LAYOUT_SHOW_WHEN_SURFACE_READER,
  layoutDigest,
} from '../../packages/canonical-model/src/index.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { DRAFTER_SELECTION_SCHEMAS } from '../../packages/customization/src/ai-draft-kinds.js';
import { layoutBindingsProblem } from '../../packages/postgres-provider/src/layout-admission.js';
import {
  fillFormApplication,
  layoutOf,
  visitField,
} from '../helpers/fill-form-fixture.js';

const FORM = 'northstar.app:surface.custom_site_visit_form';
const KIND = visitField('kind');
const NOTES = visitField('notes');
const plain = fillFormApplication(() => []);
const target = () => layoutOf(plain.authored, FORM, 'create');
const answer = (label: string) =>
  target()
    .answers!.find((one) => one.field === KIND)!
    .values.find((value) => value.label === label)!.value;
const wait = (member: string, on: string | undefined, ...values: string[]) => ({
  action: 'showWhen',
  member,
  on,
  values,
});
const waiting = fillFormApplication((authored) => [
  layoutCommand(
    layoutOf(authored, FORM, 'create'),
    wait(NOTES, KIND, answer('Repair'), answer('Audit')),
  ),
]);

test('the form keeps the choice, and showing it always gives the same layout back', () => {
  const now = layoutOf(waiting.authored, FORM, 'create');
  assert.deepEqual(now.body.showWhen, [
    { field: NOTES, on: KIND, values: [answer('Repair'), answer('Audit')] },
  ]);
  const always = layoutCommand(now, wait(NOTES, undefined));
  assert.equal(always.resultLayoutDigest, layoutDigest(target().body));
  assert.throws(
    () => layoutCommand(target(), wait(NOTES, undefined)),
    /always shows already/u,
  );
});

test('what would hide something needed is refused by name', () => {
  const refused = (...command: Parameters<typeof wait>) => {
    let said = '';
    try {
      fillFormApplication((authored) => [
        layoutCommand(layoutOf(authored, FORM, 'create'), wait(...command)),
      ]);
    } catch (error) {
      said = String((error as Error).message);
    }
    return said;
  };
  assert.match(
    refused(visitField('name'), KIND, answer('Repair')),
    /must be filled in/u,
  );
  assert.match(refused(NOTES, visitField('fee'), '1'), /no list of choices/u);
  assert.match(refused(KIND, KIND, answer('Repair')), /only sometimes/u);
  assert.match(refused(NOTES, KIND, 'nowhere'), /listed answer/u);
  assert.throws(
    () => layoutCommand(target(), wait(NOTES, KIND)),
    /at least one answer/u,
  );
  // A record page has nothing to answer.
  const page = layoutOf(
    plain.authored,
    FORM.replace(/_form$/u, '_detail'),
    'detail',
  );
  assert.equal(page.answers, undefined);
});

test('an older reader refuses the layout instead of showing every field', () => {
  const surfaces = (waiting.authored as { surfaces: readonly unknown[] })
    .surfaces;
  const problem = (floor: number) =>
    layoutBindingsProblem({ surfaces }, floor, {}, {});
  assert.match(
    problem(LAYOUT_SHOW_WHEN_SURFACE_READER - 1) ?? '',
    /reader floor/u,
  );
  assert.doesNotMatch(
    problem(LAYOUT_SHOW_WHEN_SURFACE_READER) ?? '',
    /reader floor/u,
  );
});

test('the drafter may ask for exactly what the screen offers', () => {
  assert.ok(
    DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
      kind: 'addLayoutRevision',
      surface: FORM,
      mode: 'create',
      layoutEdit: wait(NOTES, KIND, answer('Repair')),
    }).success,
  );
});
