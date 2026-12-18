/**
 * APPROVAL-COMPOSES-1: a record an owner built with a staff approval on one
 * of its moves can also take, hold and put back stock through the same
 * "Lines take stock" change (`declareLineStock`). The approval is a gate on
 * a generic move, not a second mover of the lifecycle, so apply no longer
 * refuses the pair, in either order. The widening is one optional key,
 * `take.inStates`: the steps in which Take works, and which the record
 * cannot leave while a slip waits. The visual builder and the AI drafter
 * propose it from one catalog.
 *
 * A repair order and a customer return are test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  lineStockSubmission,
  lineStockTakeInChoices,
} from '../../apps/web/src/customize-screen.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  LINE_STOCK_TAKE_IN_OPERATION_READER,
  lineStockDeclarationProblem,
} from '../../packages/canonical-model/src/line-stock.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import {
  compileCustomizationCandidate,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftLineStock,
  lineStockHoldSentence,
  lineStockTakeInSentence,
  lineStockTargets,
} from '../../packages/customization/src/line-stock-draft.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  NS,
  applyChain,
  base,
  ent,
  fld,
  hostChange,
  lineStockMember,
  rel,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const id = (kind: string, local: string) => `${NS}:${kind}.custom_${local}`;
const state = (local: string) => id('state', `repair_order_${local}`);
const move = (label: string) => id('operation', `repair_order_action_${label}`);
const PARTS_USED = state('parts_used');
const DONE = state('done');
const APPROVE = {
  kind: 'requireApproval',
  entity: ent('repair_order'),
  action: 'Parts used',
};
const TAKE_IN = { take: { when: 'button', inStates: [PARTS_USED, DONE] } };

function applied(chain: readonly unknown[]): Authored {
  const result = applyChain(chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return (result as { authored: Authored }).authored;
}
const refusal = (chain: readonly unknown[]) => {
  const result = applyChain(chain);
  return result.status === 'refused'
    ? `${result.code}: ${result.message}`
    : result.status;
};
const rows = (a: Authored, key: string) => (a[key] ?? []) as Row[];
const takeOf = (a: Authored, local = 'repair_order_lines_stock_draft_take') =>
  rows(a, 'operations').find(
    (o) => o.operationId === id('operation', local),
  ) as Row & { lineStock: { host: Row } };

const authoredPath = resolve('apps/web/release/app.authored.json');
const tip = parseCompiledApplication(
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
  ) as unknown,
).application;
const compiled = (chain: readonly unknown[]) => {
  const result = compileCustomizationCandidate({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base: base(),
    chain: chain.map((c) => {
      const parsed = parseCustomizationPatch(c);
      assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
      return (parsed as { patch: CustomizationPatch }).patch;
    }),
    parent: tip,
    sandbox: {
      kind: 'processIsolatedCompile',
      heapLimitBytes: 2 * 1024 * 1024 * 1024,
      wallClockLimitMilliseconds: 120_000,
    },
  });
  return result.status === 'rejected'
    ? JSON.stringify(result.diagnostics)
    : 'compiled';
};

/** A customer return an owner builds: staff approve it, then it is received. */
const customerReturn = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Customer return',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: ent('customer_return'),
      label: 'Return to',
      target: `${NS}:entity.location`,
    },
    {
      kind: 'addLineTable',
      entity: ent('customer_return'),
      label: 'Lines',
      fields: [{ label: 'Quantity', type: 'decimal', scale: 3 }],
    },
    {
      kind: 'addLink',
      entity: ent('customer_return_lines'),
      label: 'Item',
      target: `${NS}:entity.item`,
    },
    {
      kind: 'declareLifecycle',
      entity: ent('customer_return'),
      initial: 'Requested',
      states: [
        { label: 'Requested' },
        { label: 'Approved' },
        { label: 'Received', role: 'success' },
        { label: 'Rejected', role: 'blocked' },
      ],
      transitions: [
        { label: 'Approve', from: 'Requested', to: 'Approved' },
        { label: 'Reject', from: 'Requested', to: 'Rejected' },
        { label: 'Receive', from: 'Approved', to: 'Received' },
      ],
    },
    {
      kind: 'requireApproval',
      entity: ent('customer_return'),
      action: 'Approve',
    },
  ],
};
const returnStock = {
  kind: 'declareLineStock',
  schemaVersion: 'v6',
  recordType: ent('customer_return'),
  lines: rel('customer_return_lines_parent'),
  noun: 'goods',
  item: rel('customer_return_lines_item'),
  quantity: fld('customer_return_lines_quantity'),
  location: { on: 'header', link: rel('customer_return_return_to') },
  take: {
    when: 'button',
    inStates: [id('state', 'customer_return_approved')],
  },
  costing: 'quantityOnly',
};

test('two owner-built records with a staff approval take stock and compile, in either order', () => {
  // The repair order: approval first, then stock with take states and a hold.
  const first = [
    hostChange(),
    APPROVE,
    lineStockMember(
      { noun: 'parts' },
      { ...TAKE_IN, hold: { on: [move('parts_used')] } },
    ),
  ];
  const a = applied(first);
  assert.deepEqual(takeOf(a).lineStock.host.takeIn, {
    field: `${NS}:derived_state_field.machine.custom_repair_order`,
    states: [PARTS_USED, DONE],
    // Every move that ends outside Parts used / Done, reopen excepted
    // (Reopen already refuses while a slip waits).
    leaveMoves: [move('cancel'), move('invoice')].sort(),
  });
  // Both take steps are reached only through the approval, and the hold is
  // on the approved move: nothing runs before the approval.
  assert.deepEqual(takeOf(a).lineStock.host.beforeApproval, {
    takeStates: [],
    holdMoves: [],
  });

  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );
  assert.ok(
    postingOperationReaderFloors(a).includes(
      LINE_STOCK_TAKE_IN_OPERATION_READER,
    ),
  );
  assert.equal(compiled(first), 'compiled');
  // Stock first (with take steps the approval will gate), then the
  // approval: the same composition compiles, because the recomputed fact
  // (nothing before the approval) matches the empty list stored.
  assert.equal(
    compiled([
      hostChange(),
      lineStockMember({ noun: 'parts' }, TAKE_IN),
      APPROVE,
    ]),
    'compiled',
  );
  // The customer return: a second, unrelated owner-built record.
  assert.equal(compiled([customerReturn, returnStock]), 'compiled');
  // Without an approval and without take states the binding carries
  // neither and asks for no new rung.
  const plain = applied([hostChange(), lineStockMember({ noun: 'parts' })]);
  assert.equal(takeOf(plain).lineStock.host.takeIn, undefined);
  assert.equal(takeOf(plain).lineStock.host.beforeApproval, undefined);
  assert.ok(
    !postingOperationReaderFloors(plain).includes(
      LINE_STOCK_TAKE_IN_OPERATION_READER,
    ),
  );
});

// ---- review fixes: the approval gates every take step and hold move

const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
/** Open -> Done without an approval ("Close without parts"). */
const CLOSE = {
  kind: 'extendLifecycle',
  entity: ent('repair_order'),
  states: [],
  transitions: [{ label: 'Close without parts', from: 'Open', to: 'Done' }],
};

test('defect 2: approval plus stock with no take steps is refused, in either order', () => {
  // Approval first: apply asks for the steps.
  assert.equal(
    refusal([hostChange(), APPROVE, lineStockMember({ noun: 'parts' })]),
    code + LINE_STOCK_SENTENCES.approvalSteps('Repair order'),
  );
  // Stock first, approval later: compile refuses (Take would work in Open).
  assert.match(
    compiled([hostChange(), lineStockMember({ noun: 'parts' }), APPROVE]),
    /lineStock\.approval/u,
  );
  // An owner who wants Take at every step says so, step by step.
  const everywhere = [
    hostChange(),
    APPROVE,
    lineStockMember(
      { noun: 'parts' },
      {
        take: {
          when: 'button',
          inStates: [state('open'), PARTS_USED, DONE],
        },
        beforeApproval: { take: [state('open')] },
      },
    ),
  ];
  assert.deepEqual(takeOf(applied(everywhere)).lineStock.host.beforeApproval, {
    takeStates: [state('open')],
    holdMoves: [],
  });
  assert.equal(compiled(everywhere), 'compiled');
});

test('defect 1 scenario A: a second way into a take step without the approval is named, not hidden', () => {
  const chain = [hostChange(), CLOSE, APPROVE];
  // Done is now reachable from Open without the approval.
  assert.equal(
    refusal([...chain, lineStockMember({ noun: 'parts' }, TAKE_IN)]),
    code +
      LINE_STOCK_SENTENCES.takeBeforeApproval('Done', 'Close without parts'),
  );
  const host = applied(chain);
  const [target] = lineStockTargets(host);
  assert.ok(target);
  const marked = Object.fromEntries(
    target.states.map((st) => [st.id, st.approved]),
  );
  assert.equal(marked[PARTS_USED], true);
  assert.equal(marked[DONE], false, 'Done is not marked "(after approval)"');
  assert.doesNotMatch(
    lineStockTakeInChoices(target),
    /Done \(after approval\)/u,
  );
  // The owner allows it by name: accepted, and the sentence says so.
  const allowed = lineStockMember(
    { noun: 'parts' },
    { ...TAKE_IN, beforeApproval: { take: [DONE] } },
  );
  assert.deepEqual(
    takeOf(applied([...chain, allowed])).lineStock.host.beforeApproval,
    { takeStates: [DONE], holdMoves: [] },
  );
  const sentence = lineStockTakeInSentence(target, [PARTS_USED, DONE]);
  assert.match(sentence, /Stock can be taken before approval on step Done\./u);
  assert.doesNotMatch(sentence, /nothing is taken/u);
});

test('defect 1 scenario B: the starting state is never "after approval", even when its only way in needs one', () => {
  const chain = [
    hostChange(),
    APPROVE,
    { kind: 'requireApproval', entity: ent('repair_order'), action: 'Reopen' },
  ];
  const host = applied(chain);
  const [target] = lineStockTargets(host);
  assert.ok(target);
  const open = target.states.find((st) => st.id === state('open'))!;
  assert.equal(open.approved, false);
  assert.equal(
    refusal([
      ...chain,
      lineStockMember(
        { noun: 'parts' },
        { take: { when: 'button', inStates: [state('open'), PARTS_USED] } },
      ),
    ]),
    code + LINE_STOCK_SENTENCES.takeBeforeApproval('Open', null),
  );
});

test('defect 1 scenario C: a later change that opens a way around the approval, or takes it off, fails compile', () => {
  const declared = [
    hostChange(),
    APPROVE,
    lineStockMember({ noun: 'parts' }, TAKE_IN),
  ];
  assert.equal(compiled(declared), 'compiled');
  // A later move from Open into Done, with no approval.
  assert.match(compiled([...declared, CLOSE]), /lineStock\.approval/u);
  // The approval taken off later.
  assert.match(
    compiled([...declared, { ...APPROVE, required: false }]),
    /lineStock\.approval/u,
  );
  // The declaration check alone, on the applied candidate.
  const a = applied([...declared, CLOSE]);
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never))?.reason,
    'lineStock.approval',
  );
});

test('hold moves run after the approval unless allowed by name', () => {
  // Requested leads on (to Rejected): a state with no way out is a release
  // state, where no move may hold (CUSTOM-RESERVATION-SOURCE-1 ruling).
  const submit = {
    kind: 'extendLifecycle',
    entity: ent('repair_order'),
    states: [
      { label: 'Requested', role: 'inProgress' },
      { label: 'Rejected', role: 'blocked' },
    ],
    transitions: [
      { label: 'Submit', from: 'Open', to: 'Requested' },
      { label: 'Reject', from: 'Requested', to: 'Rejected' },
    ],
  };
  const chain = [hostChange(), submit, APPROVE];
  const holdOnSubmit = { ...TAKE_IN, hold: { on: [move('submit')] } };
  assert.equal(
    refusal([...chain, lineStockMember({ noun: 'parts' }, holdOnSubmit)]),
    code + LINE_STOCK_SENTENCES.holdBeforeApproval('Submit'),
  );
  // Naming a gated move as "before the approval" is refused too: the
  // sentence would be false.
  assert.equal(
    refusal([
      ...chain,
      lineStockMember(
        { noun: 'parts' },
        {
          ...TAKE_IN,
          hold: { on: [move('parts_used')] },
          beforeApproval: { hold: [move('parts_used')] },
        },
      ),
    ]),
    code + LINE_STOCK_SENTENCES.notBeforeApproval('The hold on Parts used'),
  );
  const allowed = [
    ...chain,
    lineStockMember(
      { noun: 'parts' },
      { ...holdOnSubmit, beforeApproval: { hold: [move('submit')] } },
    ),
  ];
  const host = takeOf(applied(allowed)).lineStock.host;
  assert.deepEqual(host.beforeApproval, {
    takeStates: [],
    holdMoves: [move('submit')],
  });
  assert.equal(compiled(allowed), 'compiled');
  // No approval on the lifecycle: "before the approval" is refused.
  assert.equal(
    refusal([
      hostChange(),
      lineStockMember(
        { noun: 'parts' },
        { ...TAKE_IN, beforeApproval: { take: [DONE] } },
      ),
    ]),
    code + LINE_STOCK_SENTENCES.noApproval('Repair order'),
  );
});

test('rulings (d) and (a): only a move into a step the record can only go back from releases; a move between two steps that lead on keeps the hold; a Resubmit holds again', () => {
  const extend = {
    kind: 'extendLifecycle',
    entity: ent('repair_order'),
    states: [
      { label: 'Requested', role: 'inProgress' },
      { label: 'Under review', role: 'inProgress' },
      { label: 'Rejected', role: 'blocked' },
    ],
    transitions: [
      { label: 'Submit', from: 'Open', to: 'Requested' },
      { label: 'Review', from: 'Requested', to: 'Under review' },
      { label: 'Reject', from: 'Under review', to: 'Rejected' },
      { label: 'Resubmit', from: 'Rejected', to: 'Requested' },
    ],
  };
  // Review round 3 (ruling 1): Resubmit holds again from a step reached
  // without the approval, so it goes through the same gate as Submit and
  // must be named too.
  assert.equal(
    refusal([
      hostChange(),
      extend,
      APPROVE,
      lineStockMember(
        { noun: 'parts' },
        {
          ...TAKE_IN,
          hold: { on: [move('submit')] },
          beforeApproval: { hold: [move('submit')] },
        },
      ),
    ]),
    code + LINE_STOCK_SENTENCES.holdBeforeApproval('Resubmit'),
  );
  const a = applied([
    hostChange(),
    extend,
    APPROVE,
    lineStockMember(
      { noun: 'parts' },
      {
        ...TAKE_IN,
        hold: { on: [move('submit')] },
        beforeApproval: { hold: [move('submit'), move('resubmit')] },
      },
    ),
  ]);
  const host = takeOf(a).lineStock.host;
  // Review (Requested -> Under review, both before the approval and both
  // leading on) is not a release: the hold placed at Submit reaches the
  // record's take step. Reject (into Rejected, whose only way out goes
  // back), Cancel and Invoice (no way out) release. Resubmit, out of
  // Rejected back into a holding step, holds again (ruling a).
  assert.deepEqual(host.hold, {
    placeMoves: [move('submit')],
    releaseMoves: [move('cancel'), move('invoice'), move('reject')].sort(),
    reholdMoves: [move('resubmit')],
    holdingStates: [state('requested'), state('under_review')].sort(),
    waitingStates: [state('requested'), state('under_review')].sort(),
  });
  assert.ok(
    !(host.hold as { releaseMoves: string[] }).releaseMoves.includes(
      move('review'),
    ),
  );
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );
  // A drifted derived list fails the declaration check.
  for (const drift of [
    (h: Row) => {
      h.reholdMoves = [];
    },
    (h: Row) => {
      h.holdingStates = [state('requested')];
    },
    (h: Row) => {
      h.releaseMoves = [move('cancel'), move('invoice')];
    },
  ]) {
    const copy = structuredClone(a);
    drift(takeOf(copy).lineStock.host.hold as Row);
    assert.equal(
      lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
        ?.reason,
      'lineStock.hold',
    );
  }
  // The sentence tells the owner.
  const [target] = lineStockTargets(applied([hostChange(), extend, APPROVE]));
  assert.match(
    lineStockTakeInSentence(target!, [PARTS_USED, DONE], [move('submit')]),
    /a move between two steps that both lead on keeps it\. Stock can be held before approval on move Submit\./u,
  );
  // Review is offered as a hold move; Reject is not (it releases).
  assert.deepEqual(
    target!.moves
      .filter((m) => m.ends)
      .map((m) => m.id)
      .sort(),
    [move('cancel'), move('invoice'), move('reject')].sort(),
  );
  assert.doesNotMatch(
    lineStockTakeInChoices(target!),
    new RegExp(`hold_early:${move('reject').replaceAll('.', '\\.')}`, 'u'),
  );
});

test('ruling (a): Cancel releases whether or not its state has a Reopen, and the Reopen holds again', () => {
  const reopen = {
    kind: 'extendLifecycle',
    entity: ent('repair_order'),
    states: [],
    transitions: [{ label: 'Restart', from: 'Cancelled', to: 'Parts used' }],
  };
  const a = applied([
    hostChange(),
    reopen,
    lineStockMember({ noun: 'parts' }, { hold: { on: [move('parts_used')] } }),
  ]);
  const hold = takeOf(a).lineStock.host.hold as Row;
  assert.deepEqual(hold.releaseMoves, [move('cancel'), move('invoice')].sort());
  assert.deepEqual(hold.reholdMoves, [move('restart')]);
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );
  // A later lifecycle change that moves the release states fails compile
  // with lineStock.hold until line stock is declared again.
  assert.match(
    compiled([
      hostChange(),
      lineStockMember(
        { noun: 'parts' },
        { hold: { on: [move('parts_used')] } },
      ),
      reopen,
    ]),
    /lineStock\.hold/u,
  );
});

test('review round 3 item 1: a Resubmit that holds again for a never-approved record goes through the approval gate', () => {
  const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
  const lifecycle = (resubmit: boolean) => ({
    kind: 'extendLifecycle',
    entity: ent('repair_order'),
    states: [
      { label: 'Requested', role: 'inProgress' },
      { label: 'Approved', role: 'inProgress' },
      { label: 'Rejected', role: 'blocked' },
    ],
    transitions: [
      { label: 'Submit', from: 'Open', to: 'Requested' },
      { label: 'Approve', from: 'Requested', to: 'Approved' },
      { label: 'Finish', from: 'Approved', to: 'Done' },
      { label: 'Send back', from: 'Approved', to: 'Requested' },
      { label: 'Reject', from: 'Requested', to: 'Rejected' },
      ...(resubmit
        ? [{ label: 'Resubmit', from: 'Rejected', to: 'Requested' }]
        : []),
    ],
  });
  const approve = {
    kind: 'requireApproval',
    entity: ent('repair_order'),
    action: 'Approve',
  };
  const member = (extra: Row = {}) =>
    lineStockMember(
      { noun: 'parts' },
      {
        take: { when: 'button', inStates: [state('approved')] },
        hold: { on: [move('approve')] },
        ...extra,
      },
    );
  // The lifecycle without Resubmit applies cleanly with the hold on Approve,
  // and nothing is held before the approval.
  const clean = applied([hostChange(), lifecycle(false), approve, member()]);
  assert.deepEqual(takeOf(clean).lineStock.host.beforeApproval, {
    takeStates: [],
    holdMoves: [],
  });
  // With Resubmit: Send back makes Requested a holding step, Rejected is a
  // release step, so Resubmit would hold for a record nobody approved.
  // Apply names it.
  const chain = [hostChange(), lifecycle(true), approve];
  assert.equal(
    refusal([...chain, member()]),
    code + LINE_STOCK_SENTENCES.holdBeforeApproval('Resubmit'),
  );
  // Named by the owner, it is accepted, stored and said.
  const named = applied([
    ...chain,
    member({ beforeApproval: { hold: [move('resubmit')] } }),
  ]);
  const host = takeOf(named).lineStock.host;
  assert.deepEqual((host.hold as Row).reholdMoves, [move('resubmit')]);
  assert.deepEqual(host.beforeApproval, {
    takeStates: [],
    holdMoves: [move('resubmit')],
  });
  assert.equal(
    compiled([
      ...chain,
      member({ beforeApproval: { hold: [move('resubmit')] } }),
    ]),
    'compiled',
  );
  const [target] = lineStockTargets(applied(chain));
  assert.match(
    lineStockTakeInSentence(
      target!,
      [state('approved')],
      [move('approve')],
      [move('resubmit')],
    ),
    /Stock can be held before approval on move Resubmit\./u,
  );
  // The compile check refuses a binding that carries Resubmit as a move that
  // holds again without the exemption.
  const copy = structuredClone(named);
  (takeOf(copy).lineStock.host.beforeApproval as Row).holdMoves = [];
  assert.equal(
    lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
      ?.reason,
    'lineStock.approval',
  );
  // The way out for an owner who does not want Resubmit to hold: release on
  // it. Then it holds nothing, and nothing is held before the approval.
  const out = takeOf(
    applied([
      ...chain,
      member({
        hold: { on: [move('approve')], releaseOn: [move('resubmit')] },
      }),
    ]),
  ).lineStock.host;
  assert.equal((out.hold as Row).reholdMoves, undefined);
  assert.deepEqual(out.beforeApproval, { takeStates: [], holdMoves: [] });
});

test('review round 3 item 2: Cancel releases even when it can be pressed from the first step and the Reopen lands deeper', () => {
  const a = applied([
    hostChange(),
    {
      kind: 'extendLifecycle',
      entity: ent('repair_order'),
      states: [
        { label: 'Quoted', role: 'inProgress' },
        { label: 'Confirmed', role: 'inProgress' },
      ],
      transitions: [
        { label: 'Quote', from: 'Open', to: 'Quoted' },
        { label: 'Confirm', from: 'Quoted', to: 'Confirmed' },
        { label: 'Drop', from: 'Quoted', to: 'Cancelled' },
        { label: 'Withdraw', from: 'Confirmed', to: 'Cancelled' },
        { label: 'Revive', from: 'Cancelled', to: 'Confirmed' },
        { label: 'Ship', from: 'Confirmed', to: 'Done' },
      ],
    },
    lineStockMember({ noun: 'parts' }, { hold: { on: [move('confirm')] } }),
  ]);
  const hold = takeOf(a).lineStock.host.hold as Row;
  // Cancelled is one move from the start (Cancel from Open) and Revive lands
  // two moves from it: Cancelled is still a release step.
  assert.deepEqual(
    hold.releaseMoves,
    [move('cancel'), move('drop'), move('invoice'), move('withdraw')].sort(),
  );
  assert.deepEqual(hold.reholdMoves, [move('revive')]);
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );
});

test('ruling 5: a step whose only way out goes back releases (Pause), and Resume holds again', () => {
  const a = applied([
    hostChange(),
    {
      kind: 'extendLifecycle',
      entity: ent('repair_order'),
      states: [{ label: 'Paused', role: 'attention' }],
      transitions: [
        { label: 'Pause', from: 'Parts used', to: 'Paused' },
        { label: 'Resume', from: 'Paused', to: 'Parts used' },
      ],
    },
    lineStockMember({ noun: 'parts' }, { hold: { on: [move('parts_used')] } }),
  ]);
  const hold = takeOf(a).lineStock.host.hold as Row;
  assert.ok((hold.releaseMoves as string[]).includes(move('pause')));
  assert.deepEqual(hold.reholdMoves, [move('resume')]);
  const [target] = lineStockTargets(
    applied([
      hostChange(),
      {
        kind: 'extendLifecycle',
        entity: ent('repair_order'),
        states: [{ label: 'Paused', role: 'attention' }],
        transitions: [
          { label: 'Pause', from: 'Parts used', to: 'Paused' },
          { label: 'Resume', from: 'Paused', to: 'Parts used' },
        ],
      },
    ]),
  );
  assert.match(
    lineStockHoldSentence(target!, { on: [move('parts_used')] }),
    /It is released on .*Pause.*Every step the record can only go back from releases, a pause too\. A move out of a released step back into a holding one \(a Reopen, a Resume\) holds again/u,
  );
});

test('ruling 3: a declined approval releases only at a step before the approval; the approved move holds again', () => {
  const a = applied([
    hostChange(),
    {
      kind: 'extendLifecycle',
      entity: ent('repair_order'),
      states: [
        { label: 'Requested', role: 'inProgress' },
        { label: 'Rejected', role: 'blocked' },
        { label: 'Checked', role: 'inProgress' },
      ],
      transitions: [
        { label: 'Submit', from: 'Open', to: 'Requested' },
        { label: 'Reject', from: 'Requested', to: 'Rejected' },
        { label: 'Start', from: 'Requested', to: 'Parts used' },
        { label: 'Check', from: 'Parts used', to: 'Checked' },
        { label: 'Finish', from: 'Checked', to: 'Done' },
      ],
    },
    APPROVE,
    { kind: 'requireApproval', entity: ent('repair_order'), action: 'Start' },
    { kind: 'requireApproval', entity: ent('repair_order'), action: 'Finish' },
    lineStockMember(
      { noun: 'parts' },
      {
        ...TAKE_IN,
        hold: { on: [move('submit')] },
        beforeApproval: { hold: [move('submit')] },
      },
    ),
  ]);
  const hold = takeOf(a).lineStock.host.hold as Row;
  // Start and Finish need an approval and run from a holding step into a
  // holding step: each holds again (tops up what a decline released).
  assert.deepEqual(hold.reholdMoves, [move('finish'), move('start')].sort());
  // Only Requested is a holding step before the approval: a declined Finish
  // at Checked (past the approval) keeps the hold.
  assert.deepEqual(hold.waitingStates, [state('requested')]);
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );
  const copy = structuredClone(a);
  (takeOf(copy).lineStock.host.hold as Row).waitingStates = [
    state('requested'),
    state('checked'),
  ];
  assert.equal(
    lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
      ?.reason,
    'lineStock.hold',
  );
});

test('a posting block still refuses: only an approval stopped being a mover', () => {
  // The L11 sentence stays for a record another block moves (C16 unchanged).
  assert.match(
    LINE_STOCK_SENTENCES.unguardable('Repair order', 'Post'),
    /also moved by Post/u,
  );
});

test('take states must be states of the record own lifecycle', () => {
  const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
  const sentence = LINE_STOCK_SENTENCES.takeIn('Repair order');
  for (const inStates of [
    [id('state', 'customer_return_approved')],
    [PARTS_USED, PARTS_USED],
  ])
    assert.equal(
      refusal([
        hostChange(),
        lineStockMember(
          { noun: 'parts' },
          { take: { when: 'button', inStates } },
        ),
      ]),
      code + sentence,
      JSON.stringify(inStates),
    );
  assert.equal(
    refusal([
      hostChange({ lifecycle: false }),
      lineStockMember({ noun: 'parts' }, TAKE_IN),
    ]),
    code + sentence,
  );
});

test('the declaration check refuses take states whose leave moves, field or states drift', () => {
  const a = applied([
    hostChange(),
    APPROVE,
    lineStockMember({ noun: 'parts' }, TAKE_IN),
  ]);
  const broken = (change: (takeIn: Row) => void) => {
    const copy = structuredClone(a);
    change(takeOf(copy).lineStock.host.takeIn as Row);
    return lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
      ?.reason;
  };
  // A leave move dropped would let the record leave while a slip waits.
  assert.equal(
    broken((t) => {
      t.leaveMoves = [move('invoice')];
    }),
    'lineStock.takeIn',
  );
  assert.equal(
    broken((t) => {
      t.field = `${NS}:derived_state_field.machine.custom_other`;
    }),
    'lineStock.takeIn',
  );
  assert.equal(
    broken((t) => {
      t.states = [PARTS_USED, id('state', 'other_open')];
    }),
    'lineStock.takeIn',
  );
});

test('the AI drafter and the visual builder propose the same take states from one catalog', () => {
  const host = applied([hostChange(), APPROVE]);
  const [target] = lineStockTargets(host);
  assert.ok(target, 'a record with an approval is listed for line stock');
  const approved = Object.fromEntries(
    target.states.map((s) => [s.id, s.approved]),
  );
  assert.equal(approved[PARTS_USED], true);
  // Done is reached only from Parts used, so only through the approval.
  assert.equal(approved[DONE], true);
  assert.equal(approved[state('open')], false);
  const choice = {
    kind: 'declareLineStock',
    lineTable: rel('repair_order_lines_parent'),
    noun: 'parts',
    item: rel('repair_order_lines_item'),
    quantity: fld('repair_order_lines_qty'),
    location: { on: 'header', link: rel('repair_order_take_from') },
    takeIn: [PARTS_USED, DONE],
  };
  const drafted = draftLineStock([target], choice);
  assert.deepEqual(drafted, lineStockMember({ noun: 'parts' }, TAKE_IN));
  assert.match(
    lineStockTakeInSentence(target, choice.takeIn),
    /only while the Repair order is Parts used or Done.*reached only through the approval, so nothing is taken before the approval\..*lines can still change after it/u,
  );
  assert.throws(
    () =>
      draftLineStock([target], {
        ...choice,
        takeIn: [id('state', 'other_open')],
      }),
    /Choose when the button can take stock/u,
  );
  // The screen form: one box per state, the approved one marked; ticking
  // boxes posts the same choice the drafter takes.
  const form = lineStockTakeInChoices(target);
  assert.match(form, /Parts used \(after approval\)/u);
  assert.match(
    form,
    new RegExp(`name="take_in:${DONE.replaceAll('.', '\\.')}"`, 'u'),
  );
  const posted = lineStockSubmission({
    lines: choice.lineTable,
    noun: 'parts',
    item: choice.item,
    quantity: choice.quantity,
    location: `header ${choice.location.link}`,
    [`take_in:${PARTS_USED}`]: '1',
    [`take_in:${DONE}`]: '1',
  });
  assert.deepEqual(
    draftLineStock([target], posted),
    lineStockMember(
      { noun: 'parts' },
      // The form posts its boxes in a stable order.
      { take: { when: 'button', inStates: [DONE, PARTS_USED] } },
    ),
  );
});
