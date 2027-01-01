/**
 * CHANGE-JOIN-1, slice 4: what a later change put on something that ends goes
 * with it in one press, all of it or nothing, and comes back with it; a view
 * that only shows it stays without it. On made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { LiveChange } from '../../packages/customization/src/what-stands.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { same } from '../helpers/live-chance.js';
import { asSeen, company, type LiveCompany } from '../helpers/live-company.js';
import {
  entity,
  id,
  type Json,
  life,
  type,
} from '../helpers/record-follows-fixture.js';
import { DESIGN } from '../helpers/live-chance.js';

const ZORBLE = entity('zorble');
const NOTE = id('field', 'zorble_note');
const LIST = id('surface', 'zorble_list');
const text = (stored: Uint8Array) => new TextDecoder().decode(stored);
const holds = (one: LiveCompany) => {
  const simply = one.simply();
  same(
    'a person would say',
    asSeen(one.design(), simply),
    asSeen(simply, one.design()),
  );
  same('our next version', text(one.upgraded()), text(one.stored()));
};
const field = (label: string): Json => ({
  kind: 'addField',
  entity: ZORBLE,
  field: { label, type: 'text' },
});
function zorbles() {
  const one = company(DESIGN);
  one.ship(type('Zorble', []));
  one.ship(
    life(
      'zorble',
      [{ label: 'Open' }, { label: 'Closed' }],
      [{ label: 'Close', from: 'Open', to: 'Closed' }],
    ),
  );
  const note = one.ship(field('Note'));
  return { one, note };
}
const rule = (one: LiveCompany): Json =>
  literalValidationDraft(
    customizationTargets(
      normalizeApplicationPackage(one.design()) as never,
    ).validationTargets!.find(({ entityId }) => entityId === ZORBLE)!,
    { fieldId: NOTE, check: 'maximumLength', limit: '3', message: 'Too long.' },
  ) as unknown as Json;
const columnOf = (one: LiveCompany, label: string): string => {
  const list = one
    .rows('surfaces')
    .find(({ surfaceId }) => surfaceId === LIST)!;
  const columns = (list.list as Json).columns as Json[];
  const found = columns.find((column) => column.label === label);
  assert.ok(found, JSON.stringify(columns));
  return String(found.columnId);
};
const view = (one: LiveCompany, label: string, ...columns: string[]): Json => ({
  kind: 'saveListView',
  surface: LIST,
  label,
  columns: columns.map((name) => columnOf(one, name)),
  sort: [],
  filters: [],
});
const last = (one: LiveCompany) => one.chain.at(-1)!;
const went = (one: LiveCompany) => last(one).change as LiveChange;

test('a rule, a question of an action and a view go with a box, and come back with it', () => {
  const { one, note } = zorbles();
  one.ship(rule(one));
  one.ship({
    kind: 'extendLifecycle',
    entity: ZORBLE,
    states: [],
    transitions: [],
    asking: [{ action: 'Close', asks: [NOTE], mustFill: [NOTE] }],
  });
  const shown = one.ship(view(one, 'This week', 'Name', 'Note'));
  one.ship(field('Later'));
  const before = one.stored();
  const said = one.ends(note);
  assert.equal(said, 'live');
  const { with: more = [], names } = went(one);
  assert.equal(names?.of, 'Adds the field “Note”');
  console.log('#', names.with);
  assert.equal(names.with?.length, 3);
  assert.equal(
    more.find(({ of }) => of === shown)?.instead?.kind,
    'saveListView',
  );
  assert.ok(!text(one.stored()).includes('Too long.'));
  assert.match(text(one.stored()), /This week/u);
  holds(one);
  // One press back, and all of it is as it was.
  assert.equal(one.ends(last(one).id), 'live');
  assert.equal(text(one.stored()), text(before));
  holds(one);
});

test('what goes with it is never sent along, and another form takes nothing with it', () => {
  const { one, note } = zorbles();
  one.ship(rule(one));
  assert.match(
    one.ends(note, {
      instead: {
        kind: 'addField',
        entity: ZORBLE,
        field: { label: 'Note', type: 'date' },
      },
    }),
    /came later|other parts|does not fit/u,
  );
});

test('a thing that only makes sense with what is gone is not brought back alone', () => {
  const { one, note } = zorbles();
  const check = one.ship(rule(one));
  assert.equal(one.ends(check), 'live');
  const ending = last(one).id;
  assert.equal(one.ends(note), 'live');
  assert.match(
    one.ends(ending),
    /cannot be there again.*Bring that back first/u,
  );
  holds(one);
});
