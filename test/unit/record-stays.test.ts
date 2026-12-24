/**
 * EVERY-LINKED-1, without a database: which stages are behind an action, where
 * a rule may stay, and that the form, the assistant and the approver know the
 * same rule. A design without it compiles as before.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  ownWorkForms,
  ownWorkSubmission,
} from '../../apps/web/src/customize-screen.js';
import { directlyWrittenEntityIds } from '../../packages/canonical-model/src/filtered-aggregates.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compiledMoveConditions,
  CompiledMoveConditions,
  moveConditionProblem,
} from '../../packages/canonical-model/src/move-condition.js';
import {
  declaresStays,
  stagesBehind,
  STAYS_FINISHED_OPERATION_READER,
} from '../../packages/canonical-model/src/record-stays.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import * as customization from '../../packages/customization/src/index.js';
import { staysOf } from '../../packages/postgres-provider/src/record-stays.js';
import {
  CHECK,
  entity,
  JOB,
  lineRule,
  NS,
  relation,
  rule,
  step,
  TASK,
  types,
} from '../helpers/record-stays-fixture.js';

type Row = Record<string, unknown>;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const parsed = (change: unknown) =>
  customization.preparePatchForRecording(
    customization.CustomizationPatchSchema.parse(change),
  );
const outcomeOf = (on: Row, ...changes: unknown[]) =>
  customization.applyCustomizationPatches(on, changes.map(parsed));
const applied = (on: Row, ...changes: unknown[]) => {
  const outcome = outcomeOf(on, ...changes);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Row;
};
const definition = (of: Row) =>
  normalizeApplicationPackage(structuredClone(of) as never) as unknown as Row;
const without = applied(base, types, step);
const full = applied(without, rule, lineRule);
const machineOf = (of: Row, type: string) =>
  (of.stateMachines as Row[]).find(
    (m) => (m.entity as { targetId: string }).targetId === entity(type),
  )!;
const closing = (of: Row) =>
  (machineOf(of, JOB).transitions as Row[]).find((t) => t.label === 'Close')!;
const state = (name: string) => `${NS}:state.${JOB}_${name}`;

test('the stages behind an action are those the record comes to by it alone', () => {
  const machine = machineOf(definition(full), JOB);
  const move = (label: string) =>
    (machine.transitions as Row[]).find((t) => t.label === label)!;
  assert.deepEqual(stagesBehind(machine, move('Close')), [
    state('closed'),
    state('invoiced'),
  ]);
  assert.deepEqual(stagesBehind(machine, move('Drop')), [state('dropped')]);
  // Back to the first stage finishes nothing.
  assert.deepEqual(stagesBehind(machine, move('Take back')), []);
});

test('it compiles beside the condition, on its own reader; without it no byte changes', () => {
  const compiled = compiledMoveConditions(
    definition(full),
    machineOf(definition(full), JOB) as never,
    closing(definition(full)),
  )!;
  assert.ok(CompiledMoveConditions.safeParse(compiled).success);
  assert.deepEqual(
    compiled.map((c) => 'stays' in c && c.stays),
    [0, 1].map(() => ({
      stateFieldId: `${NS}:derived_state_field.machine.${JOB}`,
      stateIds: [state('closed'), state('invoiced')],
    })),
  );
  assert.ok(declaresStays(definition(full)));
  assert.ok(
    postingOperationReaderFloors(definition(full)).includes(
      STAYS_FINISHED_OPERATION_READER,
    ),
  );
  const loose = applied(without, {
    ...rule,
    requires: { ...rule.requires, stays: undefined },
  });
  assert.ok(!declaresStays(definition(loose)));
  assert.ok(!JSON.stringify(definition(loose)).includes('"stays":'));
  const operations = [{ operationId: 'x', effect: { conditions: compiled } }];
  assert.equal(staysOf(operations, entity(TASK)).length, 1);
  assert.equal(staysOf(operations, entity(CHECK)).length, 1);
  assert.equal(staysOf(operations, entity(JOB)).length, 0);
});

test('only where it can be kept: not with a warning, not towards the first stage, not over records the system makes', () => {
  const refused = (change: object) =>
    JSON.stringify(outcomeOf(without, change));
  assert.match(
    refused({ ...rule, otherwise: 'warn' }),
    /only warns, so nothing can be kept so afterwards/u,
  );
  assert.match(
    refused({ ...rule, action: 'Take back' }),
    /leads to the first stage, so Job is not finished by it/u,
  );
  // The compiler asks again, also when the writer came after the rule.
  const design = definition(full);
  const guardable = guardableMachineIds(design as never);
  assert.equal(
    moveConditionProblem(design, guardable, () =>
      directlyWrittenEntityIds(design as never),
    ),
    null,
  );
  assert.match(
    moveConditionProblem(design, guardable, () => new Set([entity(TASK)]))!
      .rule,
    /the system itself makes or moves/u,
  );
  const taskMachine = String(machineOf(design, TASK).machineId);
  assert.match(
    moveConditionProblem(
      design,
      new Set([...guardable].filter((id) => id !== taskMachine)),
    )!.rule,
    /the system itself makes or moves/u,
  );
});

const targets = customization.customizationTargets(
  definition(without) as never,
);
const target = targets.guardMoves!.find((t) => t.entityId === entity(JOB))!;
async function assistant(chosen: Row) {
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['guardMove'] },
    },
    {
      name: customization.DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'guardMove',
        entity: entity(JOB),
        action: target.moves.find((m) => m.label === 'Close')!.operationId,
        ...chosen,
      },
    },
  ];
  const drafted = await customization.draftPatchFromRequest(
    {
      modelId: 'record-stays-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Close a job only when every task is done, and keep it so',
    targets,
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 600),
  );
  return drafted.patch;
}

test('the form and the assistant draft the same rules, and say that none at all does not block', async () => {
  const html = ownWorkForms(target).join('');
  assert.match(html, /A Job without any Task record may still go ahead/u);
  assert.match(html, /name="stays" value="yes"> Keep it so: once a Job/u);
  const done = `${NS}:state.${TASK}_done`;
  const linked = ownWorkSubmission(target, {
    requires: 'linkedHereIn',
    linkedHere: relation(`${TASK}_job`),
    [`stage:${done}`]: 'on',
    whenNone: 'allow',
    stays: 'yes',
  } as never);
  assert.deepEqual(linked, rule.requires);
  assert.deepEqual(
    await assistant({
      linkedHereIn: {
        link: relation(`${TASK}_job`),
        states: [done],
        whenNone: 'allow',
        stays: true,
      },
    }),
    rule,
  );
  const { kind: _kind, ...lines } = lineRule.requires;
  void _kind;
  const passed = `${NS}:state.${CHECK}_passed`;
  assert.deepEqual(
    ownWorkSubmission(target, {
      requires: 'linesIn',
      lines: lines.lines,
      field: lines.field,
      [`answer:${passed}`]: 'on',
      whenNone: 'allow',
      stays: 'yes',
    } as never),
    lineRule.requires,
  );
  assert.deepEqual(await assistant({ linesIn: lines }), lineRule);
});

test('the approver reads what stays, and an action that goes round it', () => {
  const said = (from: Row, to: Row) =>
    moveConditionLines(definition(from) as never, definition(to) as never).join(
      '\n',
    );
  const words = said(without, full);
  assert.match(
    words,
    /And it stays so: while a Job is in the stage this leads to, or in one it can only come to from there, a Task record that is not can no longer be added, reopened, brought back or linked to it, by anybody\./u,
  );
  assert.doesNotMatch(words, /can still be added or reopened afterwards/u);
  assert.match(words, /One that was open before can still be corrected and/u);
  const round = structuredClone(definition(full));
  const machine = machineOf(round, JOB);
  (machine.transitions as Row[]).push({
    ...closing(round),
    conditions: undefined,
    label: 'Force close',
    transitionId: `${NS}:transition.${JOB}_force_close`,
  });
  assert.match(
    moveConditionLines(definition(full) as never, round as never).join('\n'),
    /“Force close” on Job leads to the same stage and does not look, so an unfinished one can still stand there\./u,
  );
});
