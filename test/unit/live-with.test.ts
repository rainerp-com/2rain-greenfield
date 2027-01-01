/**
 * CHANGE-JOIN-1, slice 4: what a later change put on something that ends goes
 * with it in one press, all of it or nothing, and comes back with it; a view
 * that only shows it stays without it. On made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  changesStandingRule,
  touchesCompanyRule,
} from '../../packages/customization/src/live-company-rules.js';
import { cleaningRule } from '../helpers/company-rule-fixture.js';
import { liveChangePage } from '../../apps/web/src/customize-live-change.js';
import { liveChangeShown } from '../../packages/customization/src/live-change-shown.js';
import { liveChangeWords } from '../../packages/customization/src/live-change-words.js';
import type { LiveChange } from '../../packages/customization/src/what-stands.js';
import {
  CustomizationPatchSchema,
  customizationTargets,
} from '../../packages/customization/src/index.js';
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

test('what is read before the yes: what goes, what stays, and how to take it back', () => {
  const { one, note } = zorbles();
  one.ship(rule(one));
  one.ship(view(one, 'This week', 'Name', 'Note'));
  const was = normalizeApplicationPackage(one.design()) as unknown as Json;
  assert.equal(one.ends(note), 'live');
  const words = (live: Json) =>
    liveChangeWords(
      went(one),
      live,
      normalizeApplicationPackage(one.design()) as unknown as Json,
    ).join('\n');
  const said = words(was);
  assert.match(said, /^From today the field “Note” ends\.$/mu);
  assert.match(said, /nobody checks “Too long\.” on Zorble/u);
  assert.match(said, /“Note” is not shown any more on Zorble/u);
  assert.match(said, /^With it go: .*All of it, or nothing\.$/mu);
  assert.match(said, /stays, without it\.$/mu);
  assert.match(said, /You can take this back/u);
  const ended = normalizeApplicationPackage(one.design()) as unknown as Json;
  assert.equal(one.ends(last(one).id), 'live');
  assert.match(words(ended), /^From today the field “Note” is there again/mu);
});

test('the page of a live change: each part that stands, and its boxes the other way round', () => {
  const { one } = zorbles();
  const set = one.ship({
    kind: 'changeSet',
    patches: [
      field('Slip'),
      {
        ...field('Mark'),
        field: { label: 'Mark', type: 'text', required: false },
      },
    ],
  });
  const shown = () =>
    liveChangeShown(
      set,
      one.chain.map(({ change }) => change),
      one.chain.map(({ id: of }) => of),
      [],
    );
  const both = shown()!;
  assert.deepEqual(
    both.parts.map(({ member, boxes }) => [member, boxes[0]!.required]),
    [
      [0, false],
      [1, false],
    ],
  );
  assert.ok(both.whole);
  const html = liveChangePage(both);
  assert.equal(html.match(/data-live-press="end"/gu)?.length, 3);
  // Nothing is chosen for anybody, and each answer is a change of its own.
  assert.doesNotMatch(html, /checked/u);
  assert.equal(html.match(/data-live-old=/gu)?.length, 6);
  const { instead } = both.parts[1]!.boxes[0]!;
  assert.equal(
    one.ends(set, { member: 1, instead, old: 'whenEdited' }),
    'live',
  );
  assert.equal(shown()!.parts[1]!.boxes[0]!.required, true);
  // A part that ended is not shown any more, and the whole not either.
  assert.equal(one.ends(set, { member: 0 }), 'live');
  assert.deepEqual(
    shown()!.parts.map(({ member }) => member),
    [1],
  );
  assert.match(liveChangePage(null), /nothing of it to end/u);
});

test('an ending cannot take a company rule along or bring it back unnoticed', () => {
  const { one, note } = zorbles();
  const recorded = one.chain.at(-1)!.change;
  const rule = CustomizationPatchSchema.parse(cleaningRule());
  const later = '88888888-8888-4888-8888-888888888888';
  const off = '99999999-9999-4999-8999-999999999999';
  const chain = [recorded, rule];
  const ids = [note, later];
  const end: LiveChange = { kind: 'declareLiveChange', of: note };
  const both: LiveChange = { ...end, with: [{ of: later, member: 0 }] };
  assert.ok(touchesCompanyRule(rule));
  assert.equal(changesStandingRule(chain, ids, [], end), false);
  assert.equal(
    changesStandingRule(chain, ids, [], both),
    true,
    'a companion took off a company rule',
  );
  assert.equal(
    changesStandingRule([...chain, both], [...ids, off], [], {
      kind: 'declareLiveChange',
      of: off,
    }),
    true,
    'undoing an ending restored a company rule',
  );
});

test('ending a restoration takes the later line table too, and undo restores both', () => {
  const one = company(DESIGN);
  one.ship(type('Quint', []));
  const made = one.ship(type('Zorble', []));
  assert.equal(one.ends(made), 'live');
  const first = last(one).id;
  assert.equal(one.ends(first), 'live');
  const back = last(one).id;
  const lines = one.ship({
    kind: 'addLineTable',
    entity: ZORBLE,
    label: 'Steps',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
  const before = one.stored();
  assert.equal(one.ends(back), 'live');
  assert.deepEqual(went(one).with, [{ of: lines, member: 0 }]);
  holds(one);
  assert.equal(one.ends(last(one).id), 'live');
  assert.deepEqual(one.stored(), before);
  holds(one);
});

test('undoing the first ending leaves later companion changes in force', () => {
  const one = company(DESIGN);
  one.ship(type('Quint', []));
  const made = one.ship(type('Zorble', []));
  assert.equal(one.ends(made), 'live');
  const first = last(one).id;
  assert.equal(one.ends(first), 'live');
  const back = last(one).id;
  const code = one.ship({
    kind: 'declareNumbering',
    entity: ZORBLE,
    label: 'Code',
    prefix: 'Z',
    start: '0101',
  });
  const before = one.stored();
  assert.equal(one.ends(back), 'live');
  assert.deepEqual(went(one).with, [{ of: code, member: 0 }]);
  const later = last(one).id;
  assert.equal(one.ends(first), 'live');
  assert.equal(
    one
      .rows('fields')
      .find(({ fieldId }) => fieldId === id('field', 'zorble_code'))?.lifecycle,
    'retired',
  );
  holds(one);
  one.undo();
  assert.equal(one.ends(later), 'live');
  assert.deepEqual(one.stored(), before);
  holds(one);
});
