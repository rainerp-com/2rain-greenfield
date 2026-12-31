/**
 * HIRE-RIGHT-1, without a database: which stages let a booking for later be
 * made and what is read of it, what an unanswered yes/no is to an owner's
 * rule, and the words of a refused Void or delete.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  dependentEntity,
  dependentsSentence,
  plainRefusalSentence,
} from '../../apps/web/src/plain-refusals.js';
import { BOOKING_LATER_OPERATION_READER } from '../../packages/canonical-model/src/booking.js';
import { BookingResourceBlocks } from '../../packages/canonical-model/src/booking-binding-schema.js';
import type { BoundFormulaValidation } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import {
  VALIDATION_NODE_VERSION as schemaVersion,
  type ValidationPredicate,
} from '../../packages/canonical-model/src/formula-validation.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { sendsWhereLaterIsBooked } from '../../packages/canonical-model/src/record-hold.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
} from '../../packages/customization/src/index.js';
import {
  bookingRuleTargets,
  draftResourceBlock,
  draftResourceStatusChange,
} from '../../packages/customization/src/booking-rules.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { observeValidationRefusals } from '../../packages/runtime/src/formula-validation.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { HIRE, PUMP, STOCK_STEPS } from '../helpers/proof-hire-stock-steps.js';
import { entity, N } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const at = STOCK_STEPS.findIndex(
  ({ name }) => name === 'Stages in which a pump cannot be booked',
);
/** Booked by name, and no stage stops a booking yet. */
const free = composeSteps(STOCK_STEPS.slice(0, at));
const stage = (local: string) => `${N}state.${PUMP}_${local}`;
const offers = () => bookingRuleTargets(free.authored as never);
const block = () =>
  offers().blocks.find((t) => t.resourceEntity === entity(PUMP))!;
const STOPS = ['in_repair', 'lost', 'written_off'].map(stage);
const declare = (later?: string[]) =>
  draftResourceBlock(offers(), {
    kind: 'declareResourceBlock',
    resourceBlock: {
      action: 'declare',
      resourceEntity: entity(PUMP),
      fieldId: block().fields[0]!.fieldId,
      values: STOPS,
      ...(later && { later }),
    },
  });
const applied = (...patches: Row[]): Row =>
  composeSteps([
    ...STOCK_STEPS.slice(0, at),
    ...patches.map((patch) => ({ name: 'The rule', draft: () => patch })),
  ]).authored;
const compiled = (app: Row) =>
  JSON.stringify(
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      app as never,
      customPermissionBindings(app as never),
    ),
  );
const sentences = (from: Row, to: Row) =>
  JSON.stringify(
    renderReleaseDiff({
      diff: { changes: [] },
      storage: [],
      from: normalizeApplicationPackage(from),
      to: normalizeApplicationPackage(to),
    } as never),
  );

test('a stage without a way out is never offered for later; a repair is, also where it can end in one', () => {
  const offered = block().laterValues;
  for (const passes of ['in_repair', 'in_check', 'lost'])
    assert.ok(offered.includes(stage(passes)), passes);
  assert.ok(!offered.includes(stage('written_off')), 'written off was offered');
  assert.throws(
    () => declare([stage('written_off')]),
    /“Written off” cannot be booked for later: no action leads out of it/u,
  );
  // "In repair" with an action straight into "Written off" is offered too.
  const scrapped = structuredClone(free.authored) as {
    stateMachines: { entity: Row; transitions: Row[] }[];
  };
  const { transitions } = scrapped.stateMachines.find(
    (m) => m.entity.targetId === entity(PUMP),
  )!;
  const written = transitions.find(
    (move) => (move.toState as Row).targetId === stage('written_off'),
  )!;
  transitions.push({
    ...written,
    transitionId: `${N}transition.scrap`,
    fromState: { ...(written.fromState as Row), targetId: stage('in_repair') },
  });
  assert.ok(
    bookingRuleTargets(scrapped as never)
      .blocks.find((t) => t.resourceEntity === entity(PUMP))!
      .laterValues.includes(stage('in_repair')),
  );
  // And never one that does not stop a booking at all.
  assert.equal(
    BookingResourceBlocks.safeParse({
      fieldId: block().fields[0]!.fieldId,
      values: [stage('lost')],
      later: [stage('in_repair')],
    }).success,
    false,
  );
});

test('the choice adds its key and its reader; without it nothing of the application changes', () => {
  const plain = applied(declare());
  const later = applied(declare([stage('in_repair')]));
  const without = structuredClone(later) as { operations: Row[] };
  for (const { booking } of without.operations as { booking?: Row }[]) {
    const blocks = booking?.resourceBlocks as Row | undefined;
    if (!blocks) continue;
    assert.deepEqual(blocks.later, [stage('in_repair')]);
    delete blocks.later;
  }
  assert.deepEqual(without, plain);
  const reader = `"minimumVersion":${String(BOOKING_LATER_OPERATION_READER)}`;
  assert.ok(compiled(later).includes(reader), 'an older program would read it');
  assert.ok(!compiled(plain).includes(reader));
});

test('the approver reads what it allows, and the form offers it only where it may be', async () => {
  const from = applied();
  assert.match(
    sentences(from, applied(declare([stage('in_repair')]))),
    /While it is “In repair”, it can still be booked for hours that begin later: whoever books is told that it is “In repair” now, and it is not handed over or exchanged for until that ends\./u,
  );
  assert.doesNotMatch(sentences(from, applied(declare())), /begin later/u);

  const drafts: Row[] = [];
  const screen = (submission: Record<string, string> | null) =>
    renderCustomizeScreen(
      {
        status: () =>
          Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
          }),
        targets: () => Promise.resolve({ bookingRules: offers() }),
        draft: (patch: Row) => {
          drafts.push(patch);
          return Promise.resolve({ status: 'refused', message: 'stop here' });
        },
      } as unknown as Parameters<typeof renderCustomizeScreen>[0],
      '/?customize',
      submission,
    );
  const submit = {
    action: 'draft',
    kind: 'declareResourceBlock',
    resourceEntity: entity(PUMP),
    statusField: block().fields[0]!.fieldId,
    ...Object.fromEntries(STOPS.map((v) => [`status:${v}`, 'on'])),
  };
  await screen({ ...submit, [`later:${stage('in_repair')}`]: 'on' });
  // The form and the member it drafts say one thing.
  assert.deepEqual(drafts, [declare([stage('in_repair')])]);
  const gone = await screen({
    ...submit,
    [`later:${stage('written_off')}`]: 'on',
  });
  assert.match(gone.html, /“Written off” cannot be booked for later/u);
  const loose = await screen({
    ...submit,
    [`later:${stage('in_check')}`]: 'on',
  });
  assert.match(loose.html, /has to be ticked as one that stops bookings too/u);
  assert.equal(drafts.length, 1);
});

test('the assistant drafts the same member from the listed choices, and is told which stages pass', async () => {
  const answers = [
    {
      tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareResourceBlock'] },
    },
    {
      tool: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'declareResourceBlock',
        resourceBlock: {
          action: 'declare',
          resourceEntity: entity(PUMP),
          fieldId: block().fields[0]!.fieldId,
          values: STOPS,
          later: [stage('in_repair')],
        },
      },
    },
  ];
  const asked: string[] = [];
  let turn = 0;
  const proposal = await draftPatchFromRequest(
    {
      modelId: 'hire-right-scripted',
      next(request: unknown) {
        asked.push(JSON.stringify(request));
        const answer = answers[turn++]!;
        return Promise.resolve({
          text: '',
          toolCalls: [
            { id: `c${String(turn)}`, input: answer.input, name: answer.tool },
          ],
        });
      },
    } as never,
    'A pump in repair can be booked for next week',
    customizationTargets(free.authored as never),
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.deepEqual(
    (proposal as { patch: Row }).patch,
    declare([stage('in_repair')]),
  );
  assert.ok(asked.join().includes('laterValues'));
});

test('the list of stages changes and keeps or drops the choice as said', () => {
  const later = applied(declare([stage('in_repair')]));
  const next = draftResourceStatusChange(
    bookingRuleTargets(later as never),
    entity(PUMP),
    {
      fieldId: block().fields[0]!.fieldId,
      values: STOPS as [string, ...string[]],
    },
  );
  assert.equal(next.length, 2);
  assert.equal(next[1]!.choices?.predicate?.later, undefined);
});

test('a move into such a stage tells who waits; into another, only where the owner asked', () => {
  const { operations } = applied(declare([stage('in_repair')])) as {
    operations: Row[];
  };
  const effect = (toStateId: string) => ({
    kind: 'transitionStateEffect',
    entity: { targetId: entity(PUMP) },
    stateFieldId: block().fields[0]!.fieldId,
    toStateId,
  });
  assert.equal(
    sendsWhereLaterIsBooked(operations, effect(stage('in_repair'))),
    true,
  );
  assert.equal(
    sendsWhereLaterIsBooked(operations, effect(stage('lost'))),
    false,
  );
  assert.equal(
    sendsWhereLaterIsBooked(operations, {
      ...effect(stage('in_repair')),
      conditions: [{ kind: 'notBooked', otherwise: 'refuse' }],
    }),
    false,
  );
  // OUTSIDE-1-A1: a rule asked only of some says nothing of the others.
  assert.equal(
    sendsWhereLaterIsBooked(operations, {
      ...effect(stage('in_repair')),
      conditions: [{ kind: 'notBooked', otherwise: 'refuse', askedWhen: {} }],
    }),
    true,
    'OUTSIDE-1-A1 who waits',
  );
});

// ---- A yes/no nobody answered ----

const HELD = 'northstar.test:field.held';
const LINK = 'northstar.test:relation.customer';
const MOVE = 'northstar.test:operation.agree';
const own = { schemaVersion, kind: 'field', fieldId: HELD, select: 'value' };
const linked = {
  schemaVersion,
  kind: 'path',
  relationIds: [LINK],
  fieldId: HELD,
};
const is = (left: object, value: boolean, operator = 'equal') => ({
  schemaVersion,
  kind: 'comparison',
  operator,
  left,
  right: { schemaVersion, kind: 'literal', scalar: { kind: 'boolean', value } },
});
const not = (term: object) => ({ schemaVersion, kind: 'not', term });
const of = (kind: 'all' | 'any', ...terms: object[]) => ({
  schemaVersion,
  kind,
  terms,
});
/** Whether the record goes through; `guard` for a rule on an action. */
const passes = (
  predicate: object,
  answer: boolean | null,
  guard: boolean,
): boolean =>
  observeValidationRefusals(
    [
      {
        rule: {
          ruleId: 'r',
          boundOperationIds: [MOVE],
          fieldAnchors: [HELD],
          message: 'No.',
          predicate: predicate as ValidationPredicate,
        },
        watchedFields: { [HELD]: { kind: 'boolean' } },
        paths: [
          {
            relationId: LINK,
            fieldId: HELD,
            fieldType: { kind: 'boolean' },
          },
        ],
        ...(guard && { resultPolicy: 'trueOnly' }),
      } as unknown as BoundFormulaValidation,
    ],
    {
      operationId: MOVE,
      businessDate: null,
      values: { [HELD]: answer },
      pathValues: { [LINK]: { [HELD]: answer } },
    },
  ).length === 0;

test('a yes/no nobody answered is "not yes" in every rule, of this record and of a linked one', () => {
  for (const guard of [true, false])
    for (const side of [own, linked]) {
      const mustBeYes = is(side, true);
      const mustNotBeYes = [
        is(side, false),
        is(side, true, 'notEqual'),
        not(mustBeYes),
      ];
      assert.equal(passes(mustBeYes, true, guard), true);
      assert.equal(passes(mustBeYes, false, guard), false);
      assert.equal(
        passes(mustBeYes, null, guard),
        false,
        'a yes/no nobody answered passed for yes',
      );
      for (const rule of mustNotBeYes) {
        assert.equal(passes(rule, true, guard), false, 'a real yes passed');
        assert.equal(passes(rule, false, guard), true);
        assert.equal(
          passes(rule, null, guard),
          true,
          'a yes/no nobody answered counted as yes',
        );
      }
      // Either side of "and" and "or" decides as it does with a plain no.
      const [no] = mustNotBeYes;
      for (const [rule, expected] of [
        [of('all', no!, mustBeYes), false],
        [of('all', mustBeYes, no!), false],
        [of('all', no!, no!), true],
        [of('any', mustBeYes, no!), true],
        [of('any', no!, mustBeYes), true],
        [of('any', mustBeYes, mustBeYes), false],
      ] as const) {
        assert.equal(passes(rule, null, guard), expected);
        assert.equal(passes(rule, null, guard), passes(rule, false, guard));
      }
    }
});

test('"must be answered" still tells empty from no', () => {
  const answered = { schemaVersion, kind: 'required', operand: own };
  for (const guard of [true, false]) {
    assert.equal(passes(answered, null, guard), false);
    assert.equal(passes(answered, false, guard), true);
  }
});

test('the shipped application has no rule that reads a yes/no, so none begins to refuse', () => {
  assert.deepEqual(
    (free.base as { formulaRules?: unknown[] }).formulaRules ?? [],
    [],
  );
});

// ---- The words of a refusal ----

test('a refused Void or delete says its own words, and never a key or an ID', () => {
  const refused = (message: string, extra: object) =>
    Object.assign(new Error(message), extra);
  const said = plainRefusalSentence(
    refused('openItem.notOpen', {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      sentence: 'A payment or credit of CAD 82.00 is applied to it.',
    }),
  );
  assert.equal(said, 'A payment or credit of CAD 82.00 is applied to it.');
  // Void already, or not issued: the key alone stays the ordinary diagnostic.
  assert.equal(
    plainRefusalSentence(
      refused('openItem.notOpen', { code: 'SEMANTIC_OPERATION_INPUT_INVALID' }),
    ),
    null,
  );
  const blocked = (dependentKind: string) =>
    refused('record has active dependent records', {
      code: 'MODULE_ARCHIVE_RESTRICTED',
      subjectId: 'northstar.test:relation.x',
      details: { dependentEntityId: entity(HIRE), dependentKind },
    });
  assert.equal(dependentEntity(blocked('record')), entity(HIRE));
  assert.match(
    dependentsSentence(blocked('record'), 'Hires')!,
    /^Another record still names this one: Hires\. Archive that one first\./u,
  );
  assert.match(
    dependentsSentence(blocked('line'), 'Hires')!,
    /^This record still has lines \(Hires\)\. Archive its lines first/u,
  );
  // Nobody is told of a type they may not read.
  assert.equal(dependentsSentence(blocked('record'), null), null);
  assert.equal(dependentsSentence(new Error('other'), 'Hires'), null);
});
