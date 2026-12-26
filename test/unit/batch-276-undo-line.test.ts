/**
 * BATCH-276, START-UNDO-1 beside LOST-UNIT-2: an action may add a line to the
 * record it is pressed on. The undo of a press takes back records, not that
 * line, and the next press would add it a second time: so an action that adds
 * one has no undo, and a change that gives an action with an undo such a step
 * is refused by the compiler.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftPressUndo,
  pressUndoTargets,
} from '../../packages/customization/src/press-undo-draft.js';
import { documentGenerationProblems } from '../../packages/canonical-model/src/document-generation.js';
import { does, LOST_BASE, lossSetup } from '../helpers/lost-unit-design.js';
import {
  composeSteps,
  entity,
  field,
  link,
  normalized,
  recordType,
  relation,
  set,
  TYPES,
  type Step,
} from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';
const ORDER = TYPES.rental;
const VISIT = 'custom_visit_notes';
const PLAN = `${N}operation.${ORDER}_visit_notes_generate`;
const BEGIN = `${N}operation.${ORDER}_action_begin`;
/** "Begin" on an order plans a visit, and leads back. */
const begins: readonly Step[] = [
  {
    name: 'Begin plans a visit',
    draft: () =>
      set([
        recordType('Visit notes', [
          { label: 'Name', type: 'text', required: true },
        ]),
        link(entity(VISIT), 'Order', entity(ORDER), false),
        {
          kind: 'declareLifecycle',
          entity: entity(VISIT),
          initial: 'Planned',
          states: [{ label: 'Planned' }, { label: 'Dropped', role: 'blocked' }],
          transitions: [
            { label: 'Drop', from: 'Planned', to: 'Dropped', cancels: true },
          ],
        },
        {
          kind: 'extendLifecycle',
          entity: entity(ORDER),
          states: [{ label: 'Begun', role: 'inProgress' }],
          transitions: [
            { label: 'Begin', from: 'Agreed', to: 'Begun' },
            { label: 'Step back', from: 'Begun', to: 'Agreed' },
          ],
        },
        {
          kind: 'declareDocumentGeneration',
          schemaVersion: 'v6',
          label: 'Plan a visit',
          source: entity(ORDER),
          target: {
            kind: 'create',
            entity: entity(VISIT),
            backLink: relation(`${VISIT}_order`),
            header: [
              { from: field(`${ORDER}_name`), to: field(`${VISIT}_name`) },
            ],
            repeat: 'once',
          },
        },
      ]),
  },
  {
    name: 'Begin: plan a visit',
    draft: () => ({
      kind: 'addLinkedStep',
      entity: entity(ORDER),
      action: 'Begin',
      operation: PLAN,
    }),
  },
];
const undo: Step = {
  name: 'The undo of Begin',
  draft: (authored) =>
    draftPressUndo(pressUndoTargets(authored), 'Undo this start', {
      press: BEGIN,
    }),
};
const adds = does(
  'Begin',
  'Add a line to Losses, charged at Replacement price',
);
const company = [...LOST_BASE, ...lossSetup, ...begins];
/** The presses that can have an undo, and why a declared one does not hold. */
const asked = (steps: readonly Step[]) => {
  const { authored } = composeSteps(steps);
  return {
    offered: pressUndoTargets(authored).map(({ press }) => press),
    problems: documentGenerationProblems(normalized(authored)),
  };
};

test('an action that only makes records has an undo', () => {
  const { offered, problems } = asked([...company, undo]);
  assert.ok(offered.includes(BEGIN), 'the undo is not offered');
  assert.deepEqual(problems, []);
});

test('with a line added to its own record it has none, and one that was there stops the change before it goes live', () => {
  const { offered, problems } = asked([...company, undo, adds]);
  assert.ok(!offered.includes(BEGIN), 'it is offered');
  assert.match(
    JSON.stringify(problems),
    /“Begin” does more than make records: “.+” cannot be taken back with them/u,
  );
});
