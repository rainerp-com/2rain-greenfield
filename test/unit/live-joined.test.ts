/**
 * CHANGE-JOIN-1: what the three slices of a change on a live design ask of each
 * other, on made-up types: a must with its answer for older records, an action
 * that asks one more thing, and an ending, in one chain. After every step the
 * design is what a person would say, and our next version is the same one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DESIGN, same } from '../helpers/live-chance.js';
import { asSeen, company, type LiveCompany } from '../helpers/live-company.js';
import {
  entity,
  id,
  type Json,
  life,
  type,
} from '../helpers/record-follows-fixture.js';

const ZORBLE = entity('zorble');
const NOTE = id('field', 'zorble_note');
const SLIP = id('field', 'zorble_slip');
const SHELF = id('relation', 'zorble_shelf');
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
const field = (label: string, more: Json = {}): Json => ({
  kind: 'addField',
  entity: ZORBLE,
  field: { label, type: 'text', ...more },
});
const asking = (
  asks: readonly string[],
  must: readonly string[] = [],
): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [],
  transitions: [],
  asking: [{ action: 'Close', asks, ...(must.length && { mustFill: must }) }],
});
function zorbles() {
  const one = company(DESIGN);
  one.ship(type('Zorble', []));
  one.ship(type('Shelf', []));
  one.ship(
    life(
      'zorble',
      [{ label: 'Open' }, { label: 'Closed' }],
      [
        { label: 'Close', from: 'Open', to: 'Closed' },
        { label: 'Reopen', from: 'Closed', to: 'Open' },
      ],
    ),
  );
  one.ship(field('Note'));
  one.ship(field('Slip'));
  return one;
}
/** What “Close” asks for, and what of it has to be filled in. */
const close = (one: LiveCompany) => {
  const move = one
    .rows('stateMachines')
    .flatMap(({ transitions }) => transitions as Json[])
    .find(({ label }) => label === 'Close')!;
  const ids = (holder: unknown) =>
    (((holder as Json | undefined)?.argumentFields ?? []) as Json[]).map(
      ({ targetId }) => String(targetId),
    );
  return {
    asks: [...ids(move), ...ids(move.approval)],
    must: ((move.conditions ?? []) as Json[])
      .filter(({ kind }) => kind === 'textGiven')
      .map(({ fieldId }) => String(fieldId)),
    yes: move.approval !== undefined,
  };
};
const last = (one: LiveCompany) => one.chain.at(-1)!.id;

test('what an action asks for is changed, ended and brought back like any other change', () => {
  const one = zorbles();
  const first = one.ship(asking([NOTE], [NOTE]));
  holds(one);
  // Another form of it: one more thing, and the first is no must any more.
  assert.equal(
    one.ends(first, { instead: asking([NOTE, SLIP], [SLIP]) }),
    'live',
  );
  assert.deepEqual(close(one), {
    asks: [NOTE, SLIP],
    must: [SLIP],
    yes: false,
  });
  holds(one);
  const other = last(one);
  assert.equal(one.ends(first), 'live');
  assert.deepEqual(close(one), { asks: [], must: [], yes: false });
  holds(one);
  // Back again: in the form that stood when it ended.
  assert.equal(one.ends(last(one)), 'live');
  assert.deepEqual(close(one), {
    asks: [NOTE, SLIP],
    must: [SLIP],
    yes: false,
  });
  holds(one);
  // And the other form ends: the first one stands.
  assert.equal(one.ends(other), 'live');
  assert.deepEqual(close(one), { asks: [NOTE], must: [NOTE], yes: false });
  holds(one);
});

test('a later word on what an action asks stands when an earlier one ends', () => {
  const one = zorbles();
  const first = one.ship(asking([NOTE], [NOTE]));
  const second = one.ship(asking([NOTE, SLIP]));
  assert.equal(one.ends(first), 'live');
  assert.deepEqual(close(one).asks, [NOTE, SLIP]);
  holds(one);
  assert.equal(one.ends(second), 'live');
  assert.deepEqual(close(one).asks, []);
  holds(one);
  // The first of them again: nothing of the second comes with it.
  assert.equal(one.ends(one.chain.at(-2)!.id), 'live');
  assert.deepEqual(close(one), { asks: [NOTE], must: [NOTE], yes: false });
  holds(one);
});

test('a box that an action has to have does not go while it does', () => {
  const one = zorbles();
  const slip = one.chain.at(-1)!.id;
  const asks = one.ship(asking([SLIP], [SLIP]));
  assert.match(one.ends(slip), /came later and stands on what this takes off/u);
  assert.equal(one.ends(asks), 'live');
  assert.equal(one.ends(slip), 'live');
  holds(one);
  // The question does not come back without its box, and does with it.
  const gone = one.chain.at(-2)!.id;
  assert.notEqual(one.ends(gone), 'live');
  assert.equal(one.ends(last(one)), 'live');
  assert.equal(one.ends(gone), 'live');
  assert.deepEqual(close(one).must, [SLIP]);
  holds(one);
});

test('what an action with a yes asks for ends, and the yes stays', () => {
  const one = zorbles();
  const yes = one.ship({
    kind: 'requireApproval',
    entity: ZORBLE,
    action: 'Close',
    // What is asked for stands beside the yes, then, and is no part of it.
    argumentFields: [NOTE],
  });
  const asks = one.ship(asking([SLIP], [SLIP]));
  assert.deepEqual(close(one), { asks: [SLIP], must: [SLIP], yes: true });
  assert.equal(one.ends(asks), 'live');
  assert.deepEqual(close(one), { asks: [NOTE], must: [], yes: true });
  holds(one);
  assert.equal(one.ends(last(one)), 'live');
  assert.deepEqual(close(one).must, [SLIP]);
  holds(one);
  // The yes itself neither goes nor changes by an ending, until slice 5.
  assert.match(one.ends(yes), /a yes that is asked for today/u);
});

test('an action ends with the yes that it asks, and neither comes back alone', () => {
  const one = zorbles();
  const set = one.ship({
    kind: 'changeSet',
    patches: [
      {
        kind: 'extendLifecycle',
        entity: ZORBLE,
        states: [],
        transitions: [{ label: 'Burn', from: 'Open', to: 'Closed' }],
      },
      { kind: 'requireApproval', entity: ZORBLE, action: 'Burn' },
    ],
  });
  assert.match(
    one.ends(set, { member: 1 }),
    /a yes that is asked for today/u,
    'the action would stand without its yes',
  );
  assert.equal(one.ends(set), 'live');
  assert.ok(!text(one.stored()).includes('action_burn'));
  holds(one);
  // And the whole of it comes back: the right to say yes to it is its own.
  assert.equal(one.ends(last(one)), 'live');
  holds(one);
});

test('a must on a box and on a link, each with its own answer, through endings and our next version', () => {
  const one = zorbles();
  const link = (required: boolean): Json => ({
    kind: 'addLink',
    entity: ZORBLE,
    label: 'Shelf',
    target: entity('shelf'),
    ...(required && { required }),
  });
  const note = one.chain.at(-2)!.id;
  const shelf = one.ship(link(false));
  const marks = () =>
    [
      one.rows('fields').find(({ fieldId }) => fieldId === NOTE),
      one.rows('relations').find(({ relationId }) => relationId === SHELF),
    ].map((row) => row?.olderMayLack);
  assert.match(
    one.ends(shelf, { instead: link(true) }),
    /may have nothing in “Shelf”/u,
  );
  const must = field('Note', { required: true });
  assert.equal(one.ends(note, { instead: must, old: 'whenEdited' }), 'live');
  assert.equal(
    one.ends(shelf, { instead: link(true), old: 'newOnly' }),
    'live',
  );
  assert.deepEqual(marks(), ['whenEdited', 'newOnly']);
  holds(one);
  // Both are left alone by what is changed elsewhere.
  const asks = one.ship(asking([NOTE], [NOTE]));
  assert.equal(one.ends(asks), 'live');
  assert.deepEqual(marks(), ['whenEdited', 'newOnly']);
  holds(one);
  // The link goes and comes back as the must it was, with its answer.
  assert.equal(one.ends(shelf), 'live');
  holds(one);
  assert.equal(one.ends(last(one)), 'live');
  assert.deepEqual(marks(), ['whenEdited', 'newOnly']);
  holds(one);
  // A must with its answer in the change itself is the same thing.
  const own = field('Weight', { required: true, olderRecords: 'newOnly' });
  const weight = one.ship(own);
  assert.equal(one.ends(weight), 'live');
  assert.equal(one.ends(last(one)), 'live');
  const is = one
    .rows('fields')
    .find(({ fieldId }) => fieldId === id('field', 'zorble_weight'));
  assert.equal(is?.olderMayLack, 'newOnly');
  holds(one);
});
