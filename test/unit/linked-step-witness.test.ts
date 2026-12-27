/**
 * STEP-REQUIRED-1: the check before go-live accepts ONE answer for each linked
 * step of a move on a new record, and stops the go-live at every other.
 * Deliveries and repair visits are words of this test only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CompiledLinkedStep } from '../../packages/canonical-model/src/linked-step.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import {
  linkedStepWitnessProblem,
  type WitnessedStep,
} from '../../packages/postgres-provider/src/linked-step-witness.js';
import type { LinkedStepPreview } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { linkedStepBase } from '../helpers/linked-step-fixture.js';

const NS = 'northstar.app:';
const HIRE = '76000000-0000-4000-8000-000000000001';
const OTHER = '76000000-0000-4000-8000-000000000002';
const TODO = `${NS}state.job_open`;
const DONE = `${NS}state.job_done`;

const step = (
  local: string,
  more: Partial<CompiledLinkedStep> = {},
): CompiledLinkedStep => ({
  operationId: `${NS}operation.${local}`,
  relationId: `${NS}relation.visit_${local}`,
  stepId: `${NS}linkedstep.${local}`,
  targetEntityId: `${NS}entity.${local}`,
  time: 'confirmation',
  whenLinkEmpty: 'stop',
  ...more,
});
const handOver = step('hire');
const move = step('job', { operationKind: 'move' });
const bill = step('bill', { operationKind: 'action' });
const linked = { recordId: HIRE, revision: 1 };
const base = (one: CompiledLinkedStep, target: string | null = HIRE) => ({
  stepId: one.stepId,
  operationId: one.operationId,
  targetEntityId: one.targetEntityId,
  targetRecordId: target,
});
const preview = (more: Partial<LinkedStepPreview>): LinkedStepPreview => ({
  recordId: OTHER,
  expectedRevision: 1,
  lines: [],
  ...more,
});
const booked = (outcome: string, more = {}, target: string | null = HIRE) =>
  preview({
    lines: [{ ...base(handOver, target), outcome, ...more }] as never,
  });
const moved = (outcome: string, more = {}, current = TODO) =>
  preview({
    moveLines: [
      { kind: 'move', ...base(move), outcome, currentStateId: current },
    ] as never,
    ...more,
  });
const yes = (expect: string, more = {}) => ({
  linkedSteps: [
    {
      stepId: move.stepId,
      targetRecordId: HIRE,
      targetRevision: 1,
      expect,
      ...more,
    },
  ] as never,
});
const acted = (outcome: string, more = {}) =>
  preview({
    actionLines: [{ kind: 'action', ...base(bill), outcome }] as never,
    ...more,
  });
const jobMove = (
  more: Partial<NonNullable<WitnessedStep['move']>> = {},
  of: CompiledLinkedStep = move,
): WitnessedStep => ({
  step: of,
  linked,
  move: {
    fromStateId: TODO,
    toStateId: DONE,
    newStateId: TODO,
    others: new Set(),
    needsApproval: false,
    mayMove: true,
    does: 'other',
    stopped: new Set(),
    ...more,
  },
});
const asked = (
  steps: readonly WitnessedStep[],
  review: LinkedStepPreview,
  grant?: string,
  ownApproval = false,
) =>
  linkedStepWitnessProblem({ steps, ownApproval }, { review, grant })
    ?.problem ?? 'right';

test('a hand-over behind a required link: “unavailable” is right only without the right to read, “no booking” only with it', () => {
  const held = { step: handOver, linked, rights: { read: true, press: true } };
  const without = { ...held, rights: { read: false, press: false } };
  assert.equal(
    asked([held], booked('noBooking', { latestState: null })),
    'right',
  );
  assert.equal(asked([without], booked('unavailable')), 'right');
  assert.match(
    asked([held], booked('unavailable')),
    /answered “unavailable”, and the right answer is “noBooking”/u,
    'an answer that says nothing was accepted',
  );
  assert.match(
    asked([without], booked('noBooking')),
    /right answer is “unavailable”/u,
  );
  // A booking role that is new on a type people use already.
  const press = { ...held, rights: { read: true, press: false } };
  assert.equal(asked([press], booked('permission')), 'right');
  assert.match(
    asked([held], booked('permission')),
    /the right answer is “noBooking”/u,
  );
  for (const outcome of [
    'handOver',
    'alreadyOut',
    'refused',
    'tryAgain',
    'linkEmpty',
    'newWord',
  ])
    for (const facts of [held, without])
      assert.match(
        asked([facts], booked(outcome)),
        /the right answer is/u,
        outcome,
      );
  assert.match(
    asked([{ step: handOver, linked }], booked('unavailable')),
    /not known/u,
  );
  assert.match(
    asked([held], booked('noBooking', { latestState: 'returned' })),
    /a booking nobody made/u,
  );
  assert.match(
    asked([held], booked('noBooking', {}, OTHER)),
    /about another record/u,
  );
});

test('an empty link has one right answer, whatever the step', () => {
  const empty = { step: handOver, linked: null };
  assert.equal(asked([empty], booked('linkEmpty', {}, null)), 'right');
  assert.match(asked([empty], booked('noBooking', {}, null)), /“linkEmpty”/u);
  assert.match(asked([empty], booked('unavailable', {}, null)), /“linkEmpty”/u);
});

test('a token nobody may be given stops the go-live', () => {
  const facts = { step: handOver, linked, rights: { read: true, press: true } };
  const review = booked('noBooking');
  assert.match(
    asked([facts], review, 'token'),
    /a yes that nobody may give/u,
    'a token for a hand-over without a booking was accepted',
  );
  assert.match(
    asked([facts], { ...review, ...yes('handOver') }),
    /a yes that nobody may give/u,
  );
  // Nor with an approval nobody gave, a rule nobody asked, or an engine action.
  const runs = moved('move', yes('move'));
  assert.match(asked([jobMove()], runs, 'token', true), /nobody may give/u);
  const ruled = { ...move, rule: { logicBlockId: 'r', port: 'p' } };
  assert.match(asked([jobMove({}, ruled)], runs, 'token'), /nobody may give/u);
  assert.equal(asked([jobMove({}, ruled)], moved('move')), 'right');
  assert.equal(asked([{ step: bill, linked }], acted('refused')), 'right');
  assert.match(asked([{ step: bill, linked }], acted('run')), /“refused”/u);
  assert.match(
    asked([{ step: bill, linked }], acted('refused'), 'token'),
    /nobody may give/u,
  );
});

test('a move of a required linked record comes to a yes for exactly that record and stage', () => {
  assert.equal(
    asked([jobMove()], moved('move', yes('move')), 'token'),
    'right',
  );
  assert.match(asked([jobMove()], moved('move')), /did not come to the yes/u);
  for (const other of [
    { targetRecordId: OTHER },
    { targetRevision: 2 },
    { expect: 'alreadyMoved' },
    { stepId: handOver.stepId },
  ])
    assert.match(
      asked([jobMove()], moved('move', yes('move', other)), 'token'),
      /covers something else/u,
      JSON.stringify(other),
    );
  assert.match(
    asked([jobMove()], moved('move', yes('move'), DONE), 'token'),
    /another stage/u,
  );
  // The first stage decides; a design without it is never taken on trust.
  assert.equal(
    asked(
      [jobMove({ newStateId: DONE })],
      moved('alreadyMoved', yes('alreadyMoved'), DONE),
      'token',
    ),
    'right',
  );
  const later = { fromStateId: DONE, toStateId: `${NS}state.job_closed` };
  assert.equal(asked([jobMove(later)], moved('wrongState')), 'right');
  assert.match(
    asked([jobMove(later)], moved('move', yes('move')), 't'),
    /“wrongState”/u,
  );
  assert.match(
    asked([jobMove({ newStateId: null })], moved('move', yes('move')), 't'),
    /not known/u,
  );
  // Its own approval, a missing right, and a step that may stay undone.
  const approval = { needsApproval: true };
  assert.equal(asked([jobMove(approval)], moved('needsApproval')), 'right');
  assert.match(
    asked([jobMove(approval)], moved('move', yes('move')), 't'),
    /“needsApproval”/u,
  );
  assert.equal(
    asked([jobMove({ mayMove: false })], moved('permission')),
    'right',
  );
  const optional = { ...move, whenRefused: 'goOn' as const };
  assert.equal(
    asked(
      [jobMove(later, optional)],
      moved('wrongState', yes('notMoved')),
      't',
    ),
    'right',
  );
});

test('a new record stands where it can be booked: a step that lets go leaves it, one that takes it moves it', () => {
  const stopped = new Set([DONE]);
  const away = { fromStateId: DONE, toStateId: TODO, stopped };
  assert.equal(
    asked(
      [jobMove({ ...away, does: 'lets' })],
      moved('alreadyMoved', yes('alreadyMoved')),
      't',
    ),
    'right',
  );
  const repair = `${NS}state.job_repair`;
  const freed = { ...away, toStateId: repair, does: 'lets' as const };
  assert.equal(
    asked([jobMove(freed)], moved('letGo', yes('letGo')), 't'),
    'right',
  );
  assert.equal(
    asked([jobMove(freed)], moved('notAsApproved'), undefined, true),
    'right',
  );
  assert.match(
    asked([jobMove(freed)], moved('stillHeld', yes('stillHeld')), 't'),
    /“letGo”/u,
  );
});

test('the line and the yes name the step’s own move, or one that begins in the first stage', () => {
  const other = `${NS}operation.job_reopen`;
  const line = (outcome: string, operationId: string, named?: string) => {
    const review = moved(
      outcome,
      yes(outcome, named ? { operationId: named } : {}),
    );
    return {
      ...review,
      moveLines: review.moveLines!.map((one) => ({ ...one, operationId })),
    } as LinkedStepPreview;
  };
  assert.match(
    asked([jobMove()], line('move', other, other), 't'),
    /names another move/u,
  );
  assert.match(
    asked([jobMove()], line('move', move.operationId, other), 't'),
    /covers something else/u,
  );
  // It stands where nothing can be booked, and goes its own way from there.
  const own = [
    jobMove({
      fromStateId: DONE,
      toStateId: `${NS}state.job_closed`,
      stopped: new Set([TODO, DONE]),
      does: 'lets',
      others: new Set([other]),
    }),
  ];
  assert.equal(asked(own, line('move', other, other), 't'), 'right');
  assert.equal(asked(own, line('letGo', other), 't'), 'right');
  assert.equal(asked(own, line('letGo', move.operationId), 't'), 'right');
  assert.match(
    asked(own, line('move', move.operationId), 't'),
    /names another move/u,
  );
  const strange = `${NS}operation.job_strange`;
  assert.match(
    asked(own, line('move', strange, strange), 't'),
    /names another move/u,
  );
  assert.match(asked(own, line('move', other), 't'), /covers something else/u);
});

test('each step of a list has its line, and one that stops keeps the whole list from a yes', () => {
  const facts = [
    { step: handOver, linked, rights: { read: true, press: true } },
    jobMove(),
  ];
  const both = { ...moved('move'), lines: booked('noBooking').lines };
  assert.equal(asked(facts, both), 'right');
  assert.match(
    asked(facts, { ...both, ...yes('move') }, 't'),
    /nobody may give/u,
  );
  assert.match(asked(facts, moved('move')), /one line for each step/u);
  assert.match(asked([], preview({})), /one line for each step/u);
});

test('required links that cannot be made are refused when they are saved, with the links, the types and the way out', () => {
  const entity = (local: string) => `${NS}entity.${local}`;
  const type = (label: string) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  });
  const link = (from: string, label: string, to: string, required = true) => ({
    kind: 'addLink',
    entity: entity(from),
    label,
    target: entity(to),
    required,
  });
  const base = linkedStepBase();
  const saved = (patches: unknown[]) => {
    const done = applyCustomizationPatches(
      base,
      [{ kind: 'changeSet', patches }] as never,
      undefined,
      true,
    );
    return done.status === 'applied' ? 'applied' : done.message;
  };
  const types = [type('Deliveries'), type('Hires')];
  const there = link('custom_deliveries', 'Hire', 'custom_hires');
  const back = (required: boolean) =>
    link('custom_hires', 'First delivery', 'custom_deliveries', required);
  assert.equal(
    saved([...types, there, back(true)]),
    'Deliveries needs “Hire” (Hires), Hires needs “First delivery” (Deliveries): no first record could ever be made, by a person or by the check before go-live. Make one of these links optional.',
  );
  assert.equal(saved([...types, there, back(false)]), 'applied');
  const engine = (required: boolean) => [
    ...types,
    there,
    link('custom_hires', 'Stock move', 'inventory_movement', required),
  ];
  assert.match(
    saved(engine(true)),
    /Hires needs “Stock move” \(.+\): only the system writes .+ Make the link “Stock move” on Hires optional\./u,
  );
  assert.equal(saved(engine(false)), 'applied');
});
