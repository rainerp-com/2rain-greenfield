/**
 * PICK-1: correcting stock by hand, as choices. What was asked before they were
 * choices is asked after it, in every state there can be; and the answer that is
 * new stands between the two that there were.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  checkAct,
  type ChosenBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import {
  CORRECT_STOCK,
  correctingBoxes,
  CORRECTING_BOXES,
  STOCK_REASON_ANSWERS,
} from '../../packages/canonical-model/src/stock-correcting.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import { STOCK_REASON_SETTING } from '../../packages/canonical-model/src/stock-reason.js';
import { STAFF_PARTS_OPENABLE } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  renderStockReasonYes,
  stockReasonSection,
} from '../../apps/web/src/customize-screen.js';

/** Every state, by what the contract itself calls its questions and answers. */
const every = CORRECT_STOCK.choices
  .reduce<Record<string, string>[]>(
    (all, { id, answers }) =>
      all.flatMap((one) => answers.map((a) => ({ ...one, [id]: a.id }))),
    [{}],
  )
  .filter(({ way, cost }) => !(way === 'takeOff' && cost === 'unknown'));

/** What `stock-correct-step.ts` closed before PICK-1, as it was written there. */
const closedBefore = (at: ChosenBehaviors) => [
  ...(at.companies === 'one' ? ['company'] : []),
  ...(at.opened === 'product' ? ['item'] : []),
  ...(at.followed === 'none' ? ['number'] : []),
  ...(at.followed === 'unit' ? ['quantity'] : []),
  ...(at.places === 'one' ? ['place'] : []),
  ...(at.reason === 'told' ? [] : ['reason', 'happened']),
  ...(at.way === 'takeOff' || at.cost === 'known' ? ['cost'] : []),
];

test('what was asked before is asked after, and is a must as before', () => {
  const today = every.filter(({ reason }) => reason !== 'reason');
  assert.equal(today.length, 2 * 2 * 3 * 2 * 2 * 3);
  for (const at of today) {
    const { away, free } = correctingBoxes(at);
    assert.deepEqual(away, closedBefore(at), JSON.stringify(at));
    assert.deepEqual(free, [], JSON.stringify(at));
  }
});

test('a reason alone: one must, and the words are free', () => {
  for (const at of every.filter(({ reason }) => reason === 'reason')) {
    const { away, free } = correctingBoxes(at);
    assert.deepEqual(away, closedBefore({ ...at, reason: 'told' }));
    assert.deepEqual(free, ['happened']);
  }
});

test('no combination wants what nobody is asked, or asks for nothing', () => {
  const { faults, combinations } = checkAct(CORRECT_STOCK);
  assert.deepEqual(faults, []);
  // The one that cannot be, takes off at an unknown cost, is counted and not read.
  assert.equal(combinations, every.length + every.length / 3);
  // A must that no box asks for is found.
  const broken = structuredClone(CORRECT_STOCK);
  const told = broken.choices
    .find(({ id }) => id === 'reason')!
    .answers.find(({ id }) => id === 'told')!;
  (told as { shows?: unknown }).shows = [{ value: 'reason', must: true }];
  assert.deepEqual(
    checkAct(broken).faults.map(({ fault, value }) => [fault, value]),
    [['hidden must', 'happened']],
  );
});

test('the boxes are those of the two buttons', () => {
  for (const kind of ['addStock', 'takeOffStock'] as const) {
    const { button } = STEP_CATALOG[kind];
    assert.ok(typeof button === 'object');
    assert.deepEqual(
      button.asks.map(({ id }) => id),
      [...CORRECTING_BOXES],
    );
  }
});

const COMPANY = '1a4de0e6-3f0a-4b55-8c5f-0d2b7e7f9a11';
const companies = {
  rows: [{ id: COMPANY, name: 'Tidewater <Ltd>' }],
  more: false,
} as never;
const settings = (
  answer: (typeof STOCK_REASON_ANSWERS)[number],
  between: boolean,
) => ({
  owner: true,
  between,
  companies: new Map([
    [
      COMPANY,
      {
        answer,
        changes: [{ answer, by: 'Kim', at: '2031-03-04T10:20:30.000Z' }],
      },
    ],
  ]),
  refusal: null,
  words: STOCK_REASON_SETTING,
});
const sends = (html: string) =>
  [...html.matchAll(/name="stockReasonAsks" value="([a-z]+)"/gu)].map(
    ([, value]) => value,
  );

test('the third answer is offered only where it was opened', () => {
  assert.ok(STAFF_PARTS_OPENABLE.includes('reasonAlone'));
  const shut = stockReasonSection(settings('nothing', false), companies, null);
  assert.deepEqual(sends(shut), ['yes']);
  assert.ok(!shut.includes(STOCK_REASON_SETTING.between));
  const open = stockReasonSection(settings('nothing', true), companies, null);
  assert.deepEqual(sends(open), ['yes', 'reason']);
  assert.ok(open.includes(STOCK_REASON_SETTING.between));
  assert.deepEqual(
    sends(stockReasonSection(settings('reason', true), companies, null)),
    ['yes', 'no'],
  );
});

test('each yes says what it changes, for which company', () => {
  const said = STOCK_REASON_ANSWERS.map((answer) => {
    const { html } = renderStockReasonYes(
      settings('nothing', true),
      { id: COMPANY, name: 'Tidewater <Ltd>' },
      answer,
      '',
    );
    assert.ok(
      html.includes(STOCK_REASON_SETTING.yes[answer]('Tidewater &lt;Ltd&gt;')),
    );
    return sends(html)[0];
  });
  assert.deepEqual(said, ['no', 'reason', 'yes']);
});
