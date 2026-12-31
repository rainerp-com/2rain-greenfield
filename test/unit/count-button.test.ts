/**
 * COUNT-BUTTON-2: "Change how many" stays in the design of every record that
 * asks by kind, with its number, so that a company's own buttons survive a
 * platform upgrade; what refuses every answer is only not offered.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  isLineType,
  neverAnswered,
} from '../../packages/canonical-model/src/booking-kind.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  allPopupOptions,
  popupOptions,
  type PopupRevision,
} from '../../packages/canonical-model/src/popup-actions.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { tickedButtonOffers } from '../../packages/customization/src/ticked-button.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import {
  COUNT_TASK,
  JIG_STEPS,
  JOB,
  JOB_LINE,
  LINED_JOB_STEPS,
  OWN,
  OWN_BUTTON_STEPS,
} from '../helpers/kind-count-steps.js';
import { N, type Json } from '../helpers/proof-names.js';
import { appliedToStored } from '../helpers/stored-start.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const alone = composeSteps(JIG_STEPS);
const lined = composeSteps(LINED_JOB_STEPS);
const own = composeSteps(OWN_BUTTON_STEPS);
const COUNT = `${N}operation.${JOB}_jig_kind_changecount`;
const defOf = (authored: unknown) =>
  normalizeApplicationPackage(authored as never) as unknown as LayoutDefinition;
const pageOf = (authored: unknown, type: string) =>
  ((authored as Json).surfaces as Json[]).find(
    (s) => s.surfaceId === `${N}surface.${type}_detail`,
  )!;
const tasksOf = (authored: unknown, type: string) =>
  (pageOf(authored, type).composition as { actions: Json[] }).actions;
const buttonsOf = (authored: unknown) =>
  (pageOf(authored, JOB).popupActions as PopupRevision[]).map(
    ({ label, status }) => [label.text, status],
  );
const buttons = Object.values(OWN).map((label) => [label, 'active']);

test('the design keeps all five Tasks by kind and their numbers, on a line or not', () => {
  const five = ['Hold', 'Confirm', 'Choose', 'Change', 'Cancel'];
  for (const [authored, type] of [
    [alone.authored, JOB],
    [lined.authored, JOB],
    [lined.authored, JOB_LINE],
  ] as const) {
    const tasks = tasksOf(authored, type);
    assert.deepEqual(
      tasks.slice(-5).map(({ label }) => String(label).split(' ')[0]),
      five,
    );
    assert.deepEqual(
      tasks.map(({ orderKey }) => orderKey),
      tasks.map((_, at) => (at + 1) * 10),
    );
  }
});

test('only the count of a record that is no line refuses every answer', () => {
  for (const { authored } of [alone, lined, own])
    assert.deepEqual(neverAnswered(defOf(authored)), [COUNT]);
  assert.deepEqual(neverAnswered(defOf(alone.base)), []);
});

test('the refusal and the page ask one question, of stored and of designed links', () => {
  const ownership = 'parentScopedChild';
  const stored = [{ sourceEntityId: 'a', targetEntityId: 'b', ownership }];
  const designed = [
    {
      sourceEntity: { targetId: 'a' },
      targetEntity: { targetId: 'b' },
      ownership,
    },
  ];
  for (const links of [stored, designed]) {
    assert.equal(isLineType(links, 'a'), true);
    assert.equal(isLineType(links, 'b'), false);
    assert.equal(
      isLineType([{ ...links[0], ownership: 'reference' }], 'a'),
      false,
    );
  }
});

test('a platform upgrade keeps the company’s own buttons on these Tasks', () => {
  assert.deepEqual(buttonsOf(own.authored), buttons);
  const upgraded = replayCustomizationPatches(
    own.base,
    own.changes.map(({ patch }) => patch),
  );
  assert.ok(upgraded.status === 'applied', JSON.stringify(upgraded));
  assert.deepEqual(buttonsOf(upgraded.authored), buttons);
  assert.deepEqual(tasksOf(upgraded.authored, JOB), tasksOf(own.authored, JOB));
});

test('Customize offers the count for no new button of the job; one that is there can be taken off', () => {
  const offers = (authored: unknown) =>
    allPopupOptions(defOf(authored)).filter(
      ({ task }) => task?.label === COUNT_TASK,
    );
  // The page of a line takes no own button for any Task, before as after.
  assert.deepEqual(offers(lined.authored), []);
  const def = defOf(lined.authored);
  const known = (type: string) =>
    popupOptions(def, pageOf(def, type)).flatMap(({ task }) => task ?? []);
  assert.deepEqual(known(JOB_LINE), []);
  // What binds a stored button still knows it, and nothing else is left out.
  assert.ok(known(JOB).some(({ label }) => label === COUNT_TASK));
  assert.deepEqual(
    allPopupOptions(def).flatMap(({ surface, task }) =>
      surface === `${N}surface.${JOB}_detail` && task ? [task.label] : [],
    ),
    known(JOB).flatMap(({ label }) => (label === COUNT_TASK ? [] : [label])),
  );

  const there = offers(own.authored).find(({ surface }) =>
    surface.endsWith(`.${JOB}_detail`),
  )!;
  assert.match(String(there.idle), /not shown to anybody/u);
  const button = there.existing.find(({ label }) => label.text === OWN.count)!;
  const asked = {
    option: popupOptionId(there),
    label: 'Another one',
    inputs: there.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
  };
  assert.throws(() => popupCommand([there], asked), /Every answer to it/u);
  const off = popupCommand([there], {
    ...asked,
    label: OWN.count,
    actionId: button.actionId,
    predecessor: button.revisionId,
    retire: true,
  });
  const made = appliedToStored(
    normalizeApplicationPackage(own.authored as never),
    [
      ...own.changes.map(({ patch }) => patch),
      off as unknown as CustomizationPatch,
    ],
  );
  assert.ok(made.status === 'applied', JSON.stringify(made));
  assert.deepEqual(
    buttonsOf(made.authored).find(([label]) => label === OWN.count),
    [OWN.count, 'retired'],
  );
});

test('no act over ticked rows and no act of an engine is the count', () => {
  const def = defOf(own.authored);
  assert.ok(!JSON.stringify(tickedButtonOffers(def as never)).includes(COUNT));
  for (const { engine, target } of allPopupOptions(def))
    if (engine && target.kind === 'engineAction')
      assert.ok(!target.operationIds.includes(COUNT));
});
