/**
 * MOVE-KIND-1: an owner says what a lifecycle move means instead of the
 * platform guessing it from the label. The one kind is `cancels` (the
 * record's work will not go ahead), stored as `meaning: 'cancels'` on the
 * transition only when the owner ticks it. A move that cancels always
 * releases the record's stock hold, even when its step has a way back into
 * a step where Take works, and a declined request for it never releases.
 * A repair order is a test case only (rule 17).
 *
 * Controls (test/evidence/MOVE-KIND-1.expected-red.json): a cancelling move
 * that keeps its hold; a declined cancel request that releases; an
 * undeclared move treated as cancelling because of its label.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  moveKindForms,
  moveKindSubmission,
  patchFromForm,
} from '../../apps/web/src/customize-screen.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  LINE_STOCK_CANCEL_KEEPS,
  lineStockCancellingMoves,
  lineStockDeclarationProblem,
  lineStockDeclineMoves,
  MOVE_MEANING_LINE_TABLE,
  moveMeaningProblem,
} from '../../packages/canonical-model/src/line-stock.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { heldLinesLabel } from '../../packages/customization/src/apply/line-stock.js';
import {
  MOVE_KIND_SENTENCES,
  looksLikeCancellation,
} from '../../packages/customization/src/apply/move-meaning.js';
import {
  compileCustomizationCandidate,
  parseCustomizationPatch,
  renderReleaseDiff,
  type CustomizationPatch,
  type DiffDefinition,
} from '../../packages/customization/src/index.js';
import {
  draftLineStock,
  lineStockHoldSentence,
  lineStockTargets,
} from '../../packages/customization/src/line-stock-draft.js';
import {
  draftMoveKinds,
  moveKindSentences,
  moveKindTargets,
} from '../../packages/customization/src/move-kind.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  NS,
  applyChain,
  base,
  ent,
  hostChange,
  lineStockMember,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const id = (kind: string, local: string) => `${NS}:${kind}.custom_${local}`;
const state = (local: string) => id('state', `repair_order_${local}`);
const move = (label: string) => id('operation', `repair_order_action_${label}`);
const transition = (label: string) => id('transition', `repair_order_${label}`);
const PARTS_USED = state('parts_used');

function applied(chain: readonly unknown[], from?: Authored): Authored {
  const result = applyChain(chain, from);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return (result as { authored: Authored }).authored;
}
const refusal = (chain: readonly unknown[], from?: Authored) => {
  const result = applyChain(chain, from);
  return result.status === 'refused' || result.status === 'unsupported'
    ? result.message
    : result.status;
};
const rows = (a: Authored, key: string) => (a[key] ?? []) as Row[];
const machineOf = (a: Authored) =>
  rows(a, 'stateMachines').find(
    (m) => (m.entity as Row).targetId === ent('repair_order'),
  )!;
const transitionOf = (a: Authored, label: string) =>
  (machineOf(a).transitions as Row[]).find((t) => t.label === label)!;
const holdOf = (a: Authored) =>
  (
    (
      rows(a, 'operations').find(
        (o) =>
          o.operationId ===
          id('operation', 'repair_order_lines_stock_draft_take'),
      )!.lineStock as Row
    ).host as Row
  ).hold as Row;
const clean = (a: Authored) =>
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );

const tip = parseCompiledApplication(
  readCompiledRelease('apps/web/release/app.compiled'),
).application;
const compiled = (chain: readonly unknown[]) => {
  const result = compileCustomizationCandidate({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      resolve('apps/web/release/app.authored.json'),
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

/** Compile a hand-edited authored definition as the base, with no change. */
const compiledFrom = (authored: Authored) => {
  const result = compileCustomizationCandidate({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      resolve('apps/web/release/app.authored.json'),
      'northstar.app:package.application',
    ),
    base: authored,
    chain: [],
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

/**
 * Open -> Submit -> Requested; Start (needs an approval) -> Parts used,
 * where Take works; Withdraw (needs an approval) -> Withdrawn; Revive ->
 * Parts used. `cancels` marks Withdraw as cancelling the record.
 */
const lifecycle = (cancels: boolean) => [
  hostChange(),
  {
    kind: 'extendLifecycle',
    entity: ent('repair_order'),
    states: [
      { label: 'Requested', role: 'inProgress' },
      { label: 'Withdrawn', role: 'blocked' },
    ],
    transitions: [
      { label: 'Submit', from: 'Open', to: 'Requested' },
      { label: 'Start', from: 'Requested', to: 'Parts used' },
      {
        label: 'Withdraw',
        from: 'Requested',
        to: 'Withdrawn',
        ...(cancels && { cancels: true }),
      },
      { label: 'Revive', from: 'Withdrawn', to: 'Parts used' },
    ],
  },
  { kind: 'requireApproval', entity: ent('repair_order'), action: 'Start' },
  { kind: 'requireApproval', entity: ent('repair_order'), action: 'Withdraw' },
];
const HOLD = {
  on: [move('parts_used'), move('submit'), move('revive')],
  releaseOn: [move('cancel'), move('invoice')],
};
const stock = (hold: Row = HOLD) =>
  lineStockMember(
    { noun: 'parts' },
    {
      take: { when: 'button', inStates: [PARTS_USED] },
      hold,
      beforeApproval: {
        take: [PARTS_USED],
        hold: [move('parts_used'), move('submit')],
      },
    },
  );
const meaning = (action: string, cancels: boolean) => ({
  kind: 'extendLifecycle',
  entity: ent('repair_order'),
  states: [],
  transitions: [],
  meanings: [{ action, cancels }],
});

test('the owner’s tick, never the label, stores the meaning', () => {
  const ticked = applied(lifecycle(true));
  assert.equal(transitionOf(ticked, 'Withdraw').meaning, 'cancels');
  // The fixture's "Cancel" reads like a cancellation; nobody ticked it.
  const unticked = applied(lifecycle(false));
  assert.ok(looksLikeCancellation('Cancel'));
  assert.ok(looksLikeCancellation('Withdraw'));
  assert.ok(!looksLikeCancellation('Revive'));
  for (const label of ['Cancel', 'Withdraw'])
    assert.equal(
      Object.hasOwn(transitionOf(unticked, label), 'meaning'),
      false,
      `${label} has no stored meaning`,
    );
  assert.deepEqual(
    lineStockCancellingMoves(machineOf(unticked), rows(unticked, 'operations')),
    [],
  );
  assert.deepEqual(
    lineStockCancellingMoves(machineOf(ticked), rows(ticked, 'operations')),
    [move('withdraw')],
  );
  // A held record whose Withdraw is not ticked keeps its hold through it
  // and a declined Withdraw may still release (the old boundary).
  const a = applied([...lifecycle(false), stock()]);
  assert.ok(!(holdOf(a).releaseMoves as string[]).includes(move('withdraw')));
  assert.ok((holdOf(a).declineMoves as string[]).includes(move('withdraw')));
  clean(a);
});

test('a cancelling move always releases: apply adds it to the releases, and the walk, the decline and the approved moves follow', () => {
  const a = applied([...lifecycle(true), stock()]);
  const hold = holdOf(a);
  assert.deepEqual(hold.releaseMoves, [
    move('cancel'),
    move('invoice'),
    move('withdraw'),
  ]);
  // Withdrawn now holds nothing on the way in, so it is not a holding step.
  assert.ok(!(hold.holdingStates as string[]).includes(state('withdrawn')));
  // A declined Withdraw never releases; a declined Start still may.
  assert.deepEqual(hold.declineMoves, [move('start')]);
  assert.deepEqual(hold.approvedMoves, [move('start')]);
  assert.deepEqual(hold.waitingStates, [state('requested')]);
  clean(a);
});

test('the decline rule excludes a cancelling move even when it is not passed as a release', () => {
  const a = applied(lifecycle(true));
  assert.deepEqual(
    lineStockDeclineMoves(
      machineOf(a),
      rows(a, 'operations'),
      [],
      [PARTS_USED],
    ),
    [move('start')],
  );
  const b = applied(lifecycle(false));
  assert.deepEqual(
    lineStockDeclineMoves(
      machineOf(b),
      rows(b, 'operations'),
      [],
      [PARTS_USED],
    ),
    [move('start'), move('withdraw')],
  );
});

test('compile refuses a hold whose releases leave out a cancelling move', () => {
  const a = applied([...lifecycle(true), stock()]);
  const copy = structuredClone(a);
  const hold = holdOf(copy);
  hold.releaseMoves = (hold.releaseMoves as string[]).filter(
    (m) => m !== move('withdraw'),
  );
  assert.equal(
    lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
      ?.reason,
    LINE_STOCK_CANCEL_KEEPS,
  );
});

test('a cancelling move cannot hold, and the AI drafter is refused the same way', () => {
  assert.equal(
    refusal([
      ...lifecycle(true),
      stock({ ...HOLD, on: [...HOLD.on, move('withdraw')] }),
    ]),
    MOVE_KIND_SENTENCES.holdsAndCancels('Withdraw'),
  );
  const [target] = lineStockTargets(applied(lifecycle(true)));
  assert.equal(
    target!.moves.find((m) => m.id === move('withdraw'))!.cancels,
    true,
  );
  assert.throws(
    () =>
      draftLineStock([target!], {
        kind: 'declareLineStock',
        lineTable: target!.lines,
        item: target!.items[0]!.id,
        quantity: target!.quantities[0]!.id,
        location: {
          on: target!.locations[0]!.on,
          link: target!.locations[0]!.id,
        },
        hold: { on: [move('withdraw')] },
        takeIn: [PARTS_USED],
      }),
    /Choose when stock is held/u,
  );
});

test('an existing move gains the kind through an ordinary change, and the hold is derived again', () => {
  const before = applied([...lifecycle(false), stock()]);
  const after = applied([meaning('Withdraw', true)], before);
  assert.equal(transitionOf(after, 'Withdraw').meaning, 'cancels');
  const hold = holdOf(after);
  assert.ok((hold.releaseMoves as string[]).includes(move('withdraw')));
  assert.deepEqual(hold.declineMoves, [move('start')]);
  // HOLD-EDIT-1 review H2: the change also remembers where records may
  // stand that a record of the new rule never reaches (one whose hold a
  // declined Withdraw released before it cancelled, at Requested).
  const { inFlight, ...derived } = hold;
  assert.deepEqual(
    derived,
    holdOf(applied([...lifecycle(true), stock()])),
    'the same hold as when Withdraw was ticked from the start',
  );
  clean(after);
  // The reviewed change says what it does to the hold and to records in flight.
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(before) as unknown as DiffDefinition,
    to: normalizeApplicationPackage(after) as unknown as DiffDefinition,
    storage: [],
  }).text;
  assert.match(text, /Withdraw now cancels the Repair order\./u);
  assert.ok(
    text.includes(
      `Withdraw now cancels the Repair order. ${MOVE_KIND_SENTENCES.cancels} ${MOVE_KIND_SENTENCES.keepsRelease}`,
    ),
    'the tick card says unticking keeps the release (owner ruling 3)',
  );
  assert.match(
    text,
    /Held stock: Withdraw now also releases the stock the record holds\. A record that holds stock now keeps it until its next move, and a record already in the step this move leads to keeps what it holds until it moves again \(nothing is released when this change is published\); declining a request for this move never releases\./u,
  );
  // Taking it back leaves the declared release in place.
  const back = applied([meaning('Withdraw', false)], after);
  assert.equal(Object.hasOwn(transitionOf(back, 'Withdraw'), 'meaning'), false);
  assert.ok((holdOf(back).releaseMoves as string[]).includes(move('withdraw')));
  clean(back);
  // The remembered steps (asserted last, so the checks above keep their order).
  assert.deepEqual(inFlight, {
    held: [
      state('done'),
      state('open'),
      PARTS_USED,
      state('requested'),
      state('withdrawn'),
    ],
    unheld: [
      state('cancelled'),
      state('invoiced'),
      state('open'),
      state('withdrawn'),
    ],
    declined: [state('requested')],
  });
});

test('HAS-NOW-1: an action that leads on from a last stage is said to end the wait there', () => {
  // People clock in on this type; without that its records have nothing.
  const clocked = (authored: Authored, on = true) => {
    const made = normalizeApplicationPackage(
      authored,
    ) as unknown as DiffDefinition;
    return {
      ...made,
      operations: [
        ...(made.operations ?? []),
        ...(on
          ? [
              {
                operationId: id('operation', 'repair_order_correct_time'),
                effect: { kind: 'registeredCapabilityEffect' },
                permission: { targetId: id('permission', 'repair_order_time') },
                timeClock: {
                  bindingVersion: 'time.entry/v1',
                  operation: 'correct',
                  blockId: id('time_block', 'repair_order'),
                  entityId: ent('repair_order'),
                  recordReadPermission: id('permission', 'repair_order_read'),
                  timeReadPermission: id('permission', 'repair_order_time'),
                  workerEntityId: ent('worker'),
                },
              },
            ]
          : []),
      ],
    } as DiffDefinition;
  };
  const before = applied(lifecycle(false));
  const read = (after: Authored, on?: boolean) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: clocked(before, on),
      to: clocked(after, on),
      storage: [],
    }).text;
  const grown = (from: string, to: string) =>
    applied(
      [
        {
          kind: 'extendLifecycle',
          entity: ent('repair_order'),
          states: [],
          transitions: [{ label: 'Open again', from, to }],
        },
      ],
      before,
    );
  const said =
    'Open again leads on from Invoiced, so Invoiced is no longer the end of a Repair order. An action that leads to Invoiced then no longer waits until bookings are returned, people have clocked out and other records are given back. An action marked as cancelling still waits for bookings and clocks.';
  assert.ok(read(grown('Invoiced', 'Open')).includes(said));
  assert.ok(
    !read(grown('Invoiced', 'Open'), false).includes('no longer waits'),
  );
  // From a stage that other actions leave already nothing changes.
  assert.ok(!read(grown('Requested', 'Open')).includes('no longer waits'));
  // An engine leads on as well: a posting of the record, and money on it.
  const invoiced = state('invoiced');
  const engine = (more: object) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: clocked(before),
      to: { ...clocked(before), ...more } as DiffDefinition,
      storage: [],
    }).text;
  const post = structuredClone(
    (
      JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as { operations: { documentPosting?: Record<string, object> }[] }
    ).operations.find((one) => one.documentPosting)!,
  ) as Record<string, unknown> & { documentPosting: Record<string, object> };
  Object.assign(post.documentPosting.header!, { entity: ent('repair_order') });
  Object.assign(post.documentPosting.state!, { from: invoiced });
  const posted = engine({
    operations: [...clocked(before).operations!, post],
  });
  assert.ok(
    posted.includes('Post leads on from Invoiced, so Invoiced is no longer'),
    'a posting that leads on from a last stage is not said',
  );
  const { machineId } = (
    clocked(before).stateMachines as unknown as {
      machineId: string;
      entity: { targetId: string };
    }[]
  ).find((one) => one.entity.targetId === ent('repair_order'))!;
  assert.ok(
    engine({
      openItems: [
        {
          entityId: ent('repair_order'),
          issue: {
            transitionId: move('invoice'),
            operationId: id('operation', 'repair_order_issue'),
          },
          states: {
            machineId,
            open: state('open'),
            partiallySettled: state('part'),
            settled: invoiced,
          },
        },
      ],
    }).includes(
      'Applying money or taking it back leads on from Invoiced, so Invoiced is no longer',
    ),
  );
});

test('the kind change refuses what the hold rules refuse, in plain words', () => {
  const pause = [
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
    lineStockMember(
      { noun: 'parts' },
      {
        take: { when: 'button', inStates: [PARTS_USED] },
        hold: {
          on: [move('parts_used')],
          releaseOn: [move('cancel'), move('invoice')],
        },
      },
    ),
  ];
  const a = applied(pause);
  // Marking Pause as cancelling releases there; Resume then reaches Parts
  // used holding nothing, and nothing has been changed.
  // Review M3: a sentence of its own, naming the move that would have to
  // hold (HOLD-EDIT-1: and that the same change can say so).
  assert.equal(
    refusal([meaning('Pause', true)], a),
    MOVE_KIND_SENTENCES.cannotMarkYet(
      'Pause',
      'Parts used',
      ['Parts used', 'Pause', 'Resume'],
      ['Resume'],
    ),
  );
  assert.match(
    MOVE_KIND_SENTENCES.cannotMarkYet(
      'Pause',
      'Parts used',
      ['Parts used', 'Pause', 'Resume'],
      ['Resume'],
    ),
    // HOLD-EDIT-1: the advice is now one the owner can follow in the same
    // change (what each move does to held stock).
    /Resume would have to hold stock for that: say so in the same change \(what each move does to held stock\), or leave Pause unmarked\./u,
  );
  assert.doesNotMatch(
    String(refusal([meaning('Pause', true)], a)),
    /Name a move on that way/u,
    'no advice the owner cannot follow',
  );
  assert.equal(
    refusal([meaning('Parts used', true)], a),
    MOVE_KIND_SENTENCES.holdsAndCancels('Parts used'),
  );
  assert.equal(
    refusal([meaning('Halt', true)], a),
    MOVE_KIND_SENTENCES.noAction('Halt'),
  );
  assert.equal(
    refusal(
      [
        {
          ...meaning('Pause', true),
          states: [{ label: 'Stopped' }],
        },
      ],
      a,
    ),
    MOVE_KIND_SENTENCES.alone,
  );
});

test('the card says what the runtime does: a cancelling move is listed and always releases', () => {
  const [target] = lineStockTargets(applied(lifecycle(true)));
  const card = lineStockHoldSentence(target!, HOLD, [PARTS_USED]);
  assert.match(
    card,
    /It is released at Cancel, Invoice, Withdraw, and a confirmed slip takes what it holds; until then the stock stays held\. Withdraw cancels the record, so it releases the stock even when a later move can reopen it\./u,
  );
  assert.match(
    card,
    /declining a move that releases the hold, such as one that cancels the record, keeps it/u,
  );
  assert.doesNotMatch(card, /even one that cancels it/u);
  const [plain] = lineStockTargets(applied(lifecycle(false)));
  assert.match(
    lineStockHoldSentence(plain!, HOLD, [PARTS_USED]),
    /until that move is marked as cancelling the record\./u,
  );
});

test('heldLinesLabel does not throw on a stored binding that does not parse', () => {
  const a = applied([
    hostChange(),
    lineStockMember(
      { noun: 'parts' },
      {
        hold: {
          on: [move('parts_used')],
          releaseOn: [move('cancel'), move('invoice')],
        },
      },
    ),
  ]);
  const broken = structuredClone(a);
  const take = rows(broken, 'operations').find((o) =>
    Object.hasOwn(o, 'lineStock'),
  )!;
  (take.lineStock as Row).bindingVersion = 'lineStock/v0';
  delete (take.lineStock as Row).slip;
  assert.equal(
    heldLinesLabel(broken, ent('repair_order'), 'another lines table'),
    'Lines',
  );
  assert.doesNotThrow(() => lineStockTargets(broken));
});

test('Customize: the box on a new move, the form for existing moves, and the suggestion', () => {
  const patch = patchFromForm({
    kind: 'extendRecordType',
    entity: ent('repair_order'),
    initial: 'Open',
    state_1_label: 'Open',
    state_2_label: 'Gone',
    transition_1_label: 'Withdraw',
    transition_1_from: 'Open',
    transition_1_to: 'Gone',
    transition_1_cancels: '1',
    transition_2_label: 'Cancel',
    transition_2_from: 'Open',
    transition_2_to: 'Gone',
  } as never) as Row;
  const transitions = patch.transitions as Row[];
  assert.equal(transitions[0]!.cancels, true);
  assert.equal(Object.hasOwn(transitions[1]!, 'cancels'), false);

  const authored = applied(lifecycle(false));
  const targets = moveKindTargets(authored);
  const target = targets.find((t) => t.entity === ent('repair_order'))!;
  const cancel = target.moves.find((m) => m.label === 'Cancel')!;
  assert.deepEqual(
    { cancels: cancel.cancels, suggested: cancel.suggested },
    { cancels: false, suggested: true },
  );
  const html = moveKindForms(targets);
  assert.ok(html.includes(MOVE_KIND_SENTENCES.suggest('Withdraw')));
  assert.ok(
    !/name="cancels:Withdraw" value="1" checked/u.test(html),
    'never ticked for the owner',
  );
  const submitted = moveKindSubmission({
    kind: 'declareMoveKinds',
    entity: ent('repair_order'),
    'cancels:Withdraw': '1',
  } as never);
  const member = draftMoveKinds(
    targets,
    submitted.entity,
    submitted.cancelling,
  );
  assert.deepEqual(member.meanings, [{ action: 'Withdraw', cancels: true }]);
  assert.equal(parseCustomizationPatch(member).status, 'parsed');
  assert.deepEqual(moveKindSentences(target, member.meanings), [
    `Withdraw cancels the Repair order. ${MOVE_KIND_SENTENCES.cancels} ${MOVE_KIND_SENTENCES.keepsRelease} ${MOVE_KIND_SENTENCES.alreadyCancelled}`,
    MOVE_KIND_SENTENCES.suggest('Cancel'),
  ]);
  assert.throws(
    () => draftMoveKinds(targets, ent('repair_order'), []),
    /Tick or untick a move/u,
  );
});

test('compile accepts a lifecycle with a cancelling move and its re-derived hold', () => {
  assert.equal(
    compiled([...lifecycle(false), stock(), meaning('Withdraw', true)]),
    'compiled',
  );
});

test('a move without a meaning keeps its bytes', () => {
  const a = applied(lifecycle(false));
  for (const t of machineOf(a).transitions as Row[])
    if (t.label !== 'Withdraw')
      assert.equal(Object.hasOwn(t, 'meaning'), false);
  assert.equal(
    transition('withdraw'),
    transitionOf(a, 'Withdraw').transitionId,
  );
});

const voidTicked = {
  kind: 'extendLifecycle',
  entity: ent('repair_order'),
  states: [],
  transitions: [
    { label: 'Void', from: 'Requested', to: 'Withdrawn', cancels: true },
  ],
};

// A hold with Take working in every step (no approval, no take steps):
// adding an action to a type whose Take is limited to steps still fails
// compile on `lineStock.takeIn`, ticked or not (APPROVAL-COMPOSES-1
// follow-up i).
const noApproval = () => lifecycle(false).slice(0, 2);
const holdOnly = () => lineStockMember({ noun: 'parts' }, { hold: HOLD });

test('review M1: a new action ticked as cancelling on a type that holds stock joins the releases, so apply and compile agree', () => {
  const before = applied([...noApproval(), holdOnly()]);
  clean(before);
  const after = applied([voidTicked], before);
  assert.equal(transitionOf(after, 'Void').meaning, 'cancels');
  const hold = holdOf(after);
  assert.ok((hold.releaseMoves as string[]).includes(move('void')));
  assert.ok(!((hold.declineMoves ?? []) as string[]).includes(move('void')));
  clean(after);
  assert.equal(compiled([...noApproval(), holdOnly(), voidTicked]), 'compiled');
});

const lineLifecycle = (cancels: boolean) => ({
  kind: 'declareLifecycle',
  entity: ent('repair_order_lines'),
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
  transitions: [
    {
      label: 'Drop',
      from: 'Open',
      to: 'Dropped',
      ...(cancels && { cancels: true }),
    },
  ],
});

test('review M2: a line table’s own move cannot be marked as cancelling, in apply and compile, and the form leaves line tables out', () => {
  const said = MOVE_KIND_SENTENCES.lineTable('Lines');
  assert.equal(refusal([hostChange(), lineLifecycle(true)]), said);
  const a = applied([hostChange(), lineLifecycle(false)]);
  assert.equal(
    refusal(
      [
        {
          kind: 'extendLifecycle',
          entity: ent('repair_order_lines'),
          states: [],
          transitions: [],
          meanings: [{ action: 'Drop', cancels: true }],
        },
      ],
      a,
    ),
    said,
  );
  assert.equal(
    refusal(
      [
        {
          kind: 'extendLifecycle',
          entity: ent('repair_order_lines'),
          states: [],
          transitions: [
            { label: 'Scrap', from: 'Open', to: 'Dropped', cancels: true },
          ],
        },
      ],
      a,
    ),
    said,
  );
  assert.ok(
    !moveKindTargets(a).some((t) => t.entity === ent('repair_order_lines')),
  );
  assert.ok(moveKindTargets(a).some((t) => t.entity === ent('repair_order')));
  // Compile refuses a stored mark on a line's move by name, however written.
  const marked = structuredClone(a);
  const lineMachine = rows(marked, 'stateMachines').find(
    (m) => (m.entity as Row).targetId === ent('repair_order_lines'),
  )!;
  const drop = (lineMachine.transitions as Row[])[0]!;
  drop.meaning = 'cancels';
  assert.deepEqual(moveMeaningProblem(marked), {
    subject: String(drop.transitionId),
    rule: MOVE_MEANING_LINE_TABLE,
  });
  assert.equal(moveMeaningProblem(a), null);
  assert.match(compiledFrom(marked), /transition\.meaning\.lineTable/u);
  assert.equal(compiledFrom(a), 'compiled');
});

test('review L3: a form opened before another change marked a move leaves that move alone', () => {
  const marked = applied([...lifecycle(true)]);
  const targets = moveKindTargets(marked);
  // Shown unticked (stale), posted unticked: nothing to change.
  assert.throws(
    () => draftMoveKinds(targets, ent('repair_order'), [], []),
    /Tick or untick a move/u,
  );
  // Shown ticked, posted unticked: the owner took it back.
  assert.deepEqual(
    draftMoveKinds(targets, ent('repair_order'), [], ['Withdraw']).meanings,
    [{ action: 'Withdraw', cancels: false }],
  );
  const html = moveKindForms(targets);
  assert.ok(html.includes('name="shown:Withdraw" value="1"'));
  assert.deepEqual(
    moveKindSubmission({
      kind: 'declareMoveKinds',
      entity: ent('repair_order'),
      'shown:Withdraw': '1',
    } as never).shownTicked,
    ['Withdraw'],
  );
});

test('the owner’s tick, never the label, stores the meaning on an added action too', () => {
  const a = applied([
    ...lifecycle(false),
    {
      kind: 'extendLifecycle',
      entity: ent('repair_order'),
      states: [],
      transitions: [{ label: 'Void', from: 'Requested', to: 'Withdrawn' }],
    },
  ]);
  assert.equal(
    Object.hasOwn(transitionOf(a, 'Void'), 'meaning'),
    false,
    'Void has no stored meaning',
  );
});
