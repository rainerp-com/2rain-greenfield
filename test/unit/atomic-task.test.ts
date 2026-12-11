/**
 * ATOMIC-TASK S1 (`docs/design-notes/ATOMIC-TASK.md` §5, §6, §9, §11): the
 * `together` declaration, its compiler checks, the reader rung it raises,
 * PARTS-FROM-STOCK's take on the move emitted as one Task, the one Task
 * grant, and the one refusal sentence.
 *
 * A repair order is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  ATOMIC_TASK_SURFACE_READER,
  TOGETHER_TASK_MAX_STEPS,
  declaresTogetherTask,
  togetherTaskProblem,
} from '../../packages/canonical-model/src/atomic-task.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { SemanticOperationPolicyDeniedError } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  TaskRefusedError,
  taskStepKey,
} from '../../packages/runtime/src/atomic-task-contract.js';
import { togetherRefusalSentence } from '../../apps/web/src/surface-composition.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  NS,
  applyChain,
  hostChange,
  lineStockMember,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const MOVE = `${NS}:operation.custom_repair_order_action_parts_used`;
const ACTION = `${NS}:action.custom_repair_order_action_parts_used_together`;

const applied = (member: Record<string, unknown>): Authored => {
  const result = applyChain([
    hostChange(),
    lineStockMember({ noun: 'parts' }, member),
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Authored }).authored;
};
const actionsOf = (a: Authored) =>
  (
    (a.surfaces as Row[]).find(
      (s) => s.surfaceId === `${NS}:surface.custom_repair_order_detail`,
    )!.composition as { actions: Row[] }
  ).actions;

test('a take on the move is ONE together Task per move; no standalone Take button', () => {
  const a = applied({ take: { when: 'move', moves: [MOVE] } });
  const actions = actionsOf(a);
  const task = actions.find((x) => x.actionId === ACTION)!;
  assert.equal(task.commit, 'together');
  assert.equal(task.label, 'Parts used');
  const steps = task.steps as {
    stepId: string;
    operation: { targetId: string };
    bindings: { path: string[]; value: Row }[];
  }[];
  assert.deepEqual(
    steps.map((s) => s.operation.targetId),
    [
      `${NS}:operation.custom_repair_order_lines_stock_draft_take`,
      `${NS}:operation.custom_repair_order_lines_stock_slip_take`,
      MOVE,
    ],
  );
  // The issue binds only the record the take made (§4.4).
  assert.deepEqual(steps[1]!.bindings, [
    {
      path: ['recordId'],
      value: { source: 'step', stepId: steps[0]!.stepId, field: 'recordId' },
    },
  ]);
  assert.equal(
    actions.some(
      (x) =>
        x.actionId ===
        `${NS}:action.custom_repair_order_lines_stock_draft_take`,
    ),
    false,
    'no standalone Take button on a take-on-move record (owner answer A)',
  );
  // Shown only in the move's from-state.
  assert.equal((task.conditions as Row[]).length, 1);
  assert.equal(
    togetherTaskProblem(
      task as never,
      new Map(
        (a.operations as Row[]).map((o) => [String(o.operationId), o as never]),
      ),
    ),
    null,
  );
});

test('a take on a button keeps its standalone Take button and declares no Task', () => {
  const actions = actionsOf(applied({}));
  assert.ok(
    actions.some(
      (x) =>
        x.actionId ===
        `${NS}:action.custom_repair_order_lines_stock_draft_take`,
    ),
  );
  assert.equal(
    actions.some((x) => x.commit === 'together'),
    false,
  );
});

test('compiler checks: bound, joinable steps, order, and a stock issue binds only an earlier record', () => {
  const ops = new Map<
    string,
    { effect: { kind: string }; documentPosting?: unknown }
  >([
    ['move', { effect: { kind: 'transitionStateEffect' } }],
    ['cap', { effect: { kind: 'registeredCapabilityEffect' } }],
    [
      'issue',
      { effect: { kind: 'registeredCapabilityEffect' }, documentPosting: {} },
    ],
    ['create', { effect: { kind: 'createRecordEffect' } }],
  ]);
  const step = (stepId: string, op: string, bindings: Row[] = []) => ({
    stepId,
    operation: { targetId: op },
    bindings: bindings as never,
  });
  const ok = {
    commit: 'together' as const,
    steps: [
      step('a', 'cap'),
      step('b', 'issue', [
        { path: ['recordId'], value: { source: 'step', stepId: 'a' } },
      ]),
      step('c', 'move'),
    ],
  };
  assert.equal(togetherTaskProblem(ok, ops), null);
  assert.equal(
    togetherTaskProblem({ steps: [step('x', 'create')] }, ops),
    null,
  );
  assert.match(
    String(
      togetherTaskProblem(
        { commit: 'together', steps: [step('x', 'create')] },
        ops,
      ),
    ),
    /^task\.stepNotEnlistable/u,
  );
  assert.match(
    String(
      togetherTaskProblem(
        {
          commit: 'together',
          steps: Array.from({ length: TOGETHER_TASK_MAX_STEPS + 1 }, (_, i) =>
            step(String(i), 'move'),
          ),
        },
        ops,
      ),
    ),
    /^task\.bound/u,
  );
  assert.match(
    String(
      togetherTaskProblem(
        {
          commit: 'together',
          steps: [{ ...step('a', 'move'), each: true as const }],
        },
        ops,
      ),
    ),
    /^task\.bound/u,
  );
  assert.match(
    String(
      togetherTaskProblem(
        {
          commit: 'together',
          steps: [
            step('b', 'issue', [
              { path: ['recordId'], value: { source: 'step', stepId: 'a' } },
            ]),
            step('a', 'cap'),
          ],
        },
        ops,
      ),
    ),
    /^task\.order/u,
  );
  assert.match(
    String(
      togetherTaskProblem(
        {
          commit: 'together',
          steps: [
            step('a', 'cap'),
            step('b', 'issue', [
              { path: ['recordId'], value: { source: 'step', stepId: 'a' } },
              { path: ['expectedRevision'], value: { source: 'literal' } },
            ]),
          ],
        },
        ops,
      ),
    ),
    /^task\.stockIdentityUnplanned/u,
  );
});

test('a together Task raises the surface reader floor to its rung; the rung is registered once', () => {
  assert.equal(
    SURFACE_READER_RUNGS.ATOMIC_TASK_SURFACE_READER,
    ATOMIC_TASK_SURFACE_READER,
  );
  assert.equal(declaresTogetherTask([{ actions: [{ steps: [] }] }]), false);
  const a = applied({ take: { when: 'move', moves: [MOVE] } });
  a.package = (
    JSON.parse(
      readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
    ) as Row
  ).package;
  const release = parseCompiledApplication(
    nextPlatformRelease(
      JSON.parse(
        readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
      ) as Row,
      a as Row,
      customPermissionBindings(a as Row),
    ),
  ).application;
  const decoder = new TextDecoder();
  const payloads = release.compiled.stagedArtifacts.flatMap((artifact) => {
    try {
      return [JSON.parse(decoder.decode(artifact.canonicalBytes)) as Row];
    } catch {
      return [];
    }
  });
  const floors = payloads.find((p) => Array.isArray(p.projections))!
    .projections as {
    familyId: string;
    requiredRuntimeCapability: { minimumVersion: number };
  }[];
  assert.equal(
    floors.find((p) => p.familyId.endsWith('surface-manifest'))!
      .requiredRuntimeCapability.minimumVersion,
    ATOMIC_TASK_SURFACE_READER,
  );
});

test('step keys derive from the Task key: a Retry runs the same keys', () => {
  const k = '3f1d2c4b-5a6e-4f70-8a91-b2c3d4e5f607';
  assert.equal(taskStepKey(k, 'x'), taskStepKey(k, 'x'));
  assert.notEqual(taskStepKey(k, 'x'), taskStepKey(k, 'y'));
});

test('one refusal sentence: what was not done, why, and that nothing was changed', () => {
  const refused = (code: string, cause: unknown) =>
    new TaskRefusedError(ACTION, 'step', code, cause);
  assert.equal(
    togetherRefusalSentence(
      'Parts used',
      refused('INVENTORY_DOCUMENT_REVIEW_CHANGED', {
        code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED',
      }),
      false,
    ),
    'Parts used was not done: the record changed since you opened it; check and confirm again. Nothing was changed.',
  );
  assert.equal(
    togetherRefusalSentence(
      'Parts used',
      refused('X', { code: '40P01' }),
      false,
    ),
    'Something changed while you confirmed; try again. Nothing was changed.',
  );
  assert.equal(
    togetherRefusalSentence(
      'Parts used',
      new TaskRefusedError(ACTION, null, 'TASK_COMMIT_UNCERTAIN', null, true),
      false,
    ),
    'We could not confirm it was saved. Press Retry; it will not be done twice.',
  );
  const denied = Object.create(
    SemanticOperationPolicyDeniedError.prototype,
  ) as Error;
  assert.equal(
    togetherRefusalSentence('Parts used', denied, true),
    "You can't do Parts used here, so it is not offered.",
  );
  assert.match(
    togetherRefusalSentence(
      'Parts used',
      refused('TASK_KEY_REUSED', null),
      false,
    ),
    /^Parts used was not done: .*\. Nothing was changed\.$/u,
  );
});
