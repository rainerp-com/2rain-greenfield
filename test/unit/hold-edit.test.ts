/**
 * HOLD-EDIT-1: an owner changes how an existing record type takes and
 * holds stock, instead of choosing once forever. The change is the existing
 * `extendLifecycle` kind widened with `stock`: move by move, each named
 * action now holds, releases or leaves held stock; the take steps; the
 * names allowed before an approval. A lifecycle that grows gets every fact
 * its binding derives from the lifecycle derived again, by the code a fresh
 * declaration uses, so apply and compile agree. A repair order is a test
 * case only (rule 17).
 *
 * Controls (test/evidence/HOLD-EDIT-1.expected-red.json): an edit that
 * drops a hold without listing it; a path to Take with nothing held for a
 * record already in flight; an attribute lost in an edit, kept or refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lineStockEditForms,
  lineStockEditSubmission,
} from '../../apps/web/src/customize-screen.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { lineStockDeclarationProblem } from '../../packages/canonical-model/src/line-stock.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import { HOLD_EDIT_SENTENCES } from '../../packages/customization/src/apply/line-stock-edit.js';
import {
  MOVE_KIND_SENTENCES,
  rederiveHoldsForMeanings,
} from '../../packages/customization/src/apply/move-meaning.js';
import {
  compileCustomizationCandidate,
  parseCustomizationPatch,
  renderReleaseDiff,
  type CustomizationPatch,
  type DiffDefinition,
} from '../../packages/customization/src/index.js';
import {
  draftLineStockEdit,
  lineStockEditSentences,
  lineStockEditTargets,
} from '../../packages/customization/src/line-stock-edit-draft.js';
import {
  NS,
  acknowledgement,
  applyChain,
  authoredPath,
  base,
  ent,
  hostChange,
  lineStockMember,
  rel,
  tip,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const id = (kind: string, local: string) => `${NS}:${kind}.custom_${local}`;
const state = (local: string) => id('state', `repair_order_${local}`);
const move = (label: string) => id('operation', `repair_order_action_${label}`);
const PARTS_USED = state('parts_used');
const LINES = rel('repair_order_lines_parent');
const ORDER = ent('repair_order');
const TAKE = id('operation', 'repair_order_lines_stock_draft_take');
const ENDS = [move('cancel'), move('invoice')];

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
const hostOf = (a: Authored) =>
  (rows(a, 'operations').find((o) => o.operationId === TAKE)!.lineStock as Row)
    .host as Row;
const holdOf = (a: Authored) => hostOf(a).hold as Row;
const clean = (a: Authored) =>
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );
const compiled = (chain: readonly unknown[]) => {
  const result = compileCustomizationCandidate({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: chain.map((c) => {
      const parsed = parseCustomizationPatch(c);
      assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
      return (parsed as { patch: CustomizationPatch }).patch;
    }),
    parent: tip(),
    sandbox: {
      kind: 'processIsolatedCompile',
      heapLimitBytes: 2 * 1024 * 1024 * 1024,
      wallClockLimitMilliseconds: 120_000,
    },
  });
  return result.status === 'rejected'
    ? JSON.stringify(result.diagnostics)
    : result.status === 'compiled'
      ? 'compiled'
      : `refused: ${JSON.stringify(result)}`;
};
void readUnboundPermissionAcknowledgementFor;
void authoredPath;
const card = (from: Authored, to: Authored) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(from) as unknown as DiffDefinition,
    to: normalizeApplicationPackage(to) as unknown as DiffDefinition,
    storage: [],
  }).text;

/** Take at Parts used; Parts used holds; Cancel and Invoice release. */
const stock = (overrides: Row = {}) =>
  lineStockMember(
    { noun: 'parts' },
    {
      take: { when: 'button', inStates: [PARTS_USED] },
      hold: { on: [move('parts_used')], releaseOn: ENDS },
      ...overrides,
    },
  );
const extend = (
  states: readonly Row[],
  transitions: readonly Row[],
  more: Row = {},
) => ({
  kind: 'extendLifecycle',
  entity: ORDER,
  states,
  transitions,
  ...more,
});
const edit = (moves: readonly Row[], more: Row = {}) =>
  extend([], [], { stock: { lines: LINES, moves, ...more } });
const PAUSE = extend(
  [{ label: 'Paused', role: 'attention' }],
  [
    { label: 'Pause', from: 'Parts used', to: 'Paused' },
    { label: 'Resume', from: 'Paused', to: 'Parts used' },
  ],
);

test('a move added to a type whose Take is limited to steps is derived into the binding, so apply and compile agree', () => {
  const declared = [hostChange(), stock()];
  const a = applied(declared);
  const b = applied([PAUSE], a);
  // APPROVAL-COMPOSES-1 follow-up (i): this failed compile on lineStock.takeIn.
  assert.deepEqual((hostOf(b).takeIn as Row).leaveMoves, [
    move('cancel'),
    move('done'),
    move('invoice'),
    move('pause'),
  ]);
  // The new moves leave held stock as it is (the default, stated on the card).
  assert.deepEqual(holdOf(b).placeMoves, [move('parts_used')]);
  assert.deepEqual(holdOf(b).releaseMoves, ENDS);
  assert.ok((holdOf(b).holdingStates as string[]).includes(state('paused')));
  clean(b);
  assert.equal(compiled([...declared, PAUSE]), 'compiled');
  const text = card(a, b);
  assert.ok(text.includes('Pause (new): leaves held stock as it is.'), text);
  assert.ok(
    text.includes(HOLD_EDIT_SENTENCES.leavesByDefault(['Pause', 'Resume'])),
  );
  assert.ok(text.includes(HOLD_EDIT_SENTENCES.inFlightCard));
});

test('an edit derives the binding a fresh declaration with the same answers derives', () => {
  const a = applied([hostChange(), stock()]);
  const b = applied([edit([{ action: 'Reopen', does: 'releases' }])], a);
  const fresh = applied([
    hostChange(),
    stock({
      hold: {
        on: [move('parts_used')],
        releaseOn: [...ENDS, move('reopen')],
      },
    }),
  ]);
  assert.deepEqual(hostOf(b), hostOf(fresh));
  clean(b);
  assert.equal(
    compiled([
      hostChange(),
      stock(),
      edit([{ action: 'Reopen', does: 'releases' }]),
    ]),
    'compiled',
  );
});

test('a hold is never dropped by default: a move not named keeps what it does', () => {
  const a = applied([hostChange(), stock()]);
  const b = applied([edit([{ action: 'Done', does: 'releases' }])], a);
  assert.deepEqual(holdOf(b).placeMoves, [move('parts_used')]);
  assert.deepEqual(holdOf(b).releaseMoves, [...ENDS, move('done')]);
  // Dropping it is a choice the owner names, and the card says so.
  const c = applied([edit([{ action: 'Parts used', does: 'leaves' }])], a);
  assert.equal(Object.hasOwn(hostOf(c), 'hold'), false);
  clean(c);
  assert.ok(
    card(a, c).includes(
      'Parts used: holds stock → leaves held stock as it is.',
    ),
  );
});

test('with Take at every step no rule refuses a dropped hold, and an edit naming other moves still keeps it', () => {
  // Take at every step (no take steps): no rule refuses a dropped hold, so
  // only the move-by-move edit keeps it.
  const everywhere = applied([
    hostChange(),
    lineStockMember(
      { noun: 'parts' },
      { hold: { on: [move('parts_used')], releaseOn: ENDS } },
    ),
  ]);
  const kept = applied(
    [edit([{ action: 'Reopen', does: 'leaves' }])],
    everywhere,
  );
  assert.deepEqual(hostOf(kept).hold, hostOf(everywhere).hold);
});

test('a move and its answer travel in one change; without the answer the change is refused in plain words', () => {
  const declared = [hostChange(), stock()];
  const a = applied(declared);
  const scrap = (more: Row = {}) =>
    extend(
      [{ label: 'Scrapped', role: 'blocked' }],
      [{ label: 'Scrap', from: 'Parts used', to: 'Scrapped' }],
      more,
    );
  assert.equal(
    refusal([scrap()], a),
    LINE_STOCK_SENTENCES.holdEnding('Repair order', ['Scrap']),
  );
  const answered = scrap({
    stock: { lines: LINES, moves: [{ action: 'Scrap', does: 'releases' }] },
  });
  const b = applied([answered], a);
  assert.deepEqual(holdOf(b).releaseMoves, [...ENDS, move('scrap')]);
  clean(b);
  assert.equal(compiled([...declared, answered]), 'compiled');
  const text = card(a, b);
  assert.ok(
    text.includes(
      'How the Repair order holds stock for its Lines, move by move:',
    ),
    text,
  );
  assert.ok(text.includes('Scrap (new): releases held stock.'));
  // A way back from a released step into the take step must hold.
  const restart = (more: Row = {}) =>
    extend(
      [],
      [{ label: 'Restart', from: 'Cancelled', to: 'Parts used' }],
      more,
    );
  assert.equal(
    refusal([restart()], a),
    LINE_STOCK_SENTENCES.holdUnheldTake('Parts used', ['Cancel', 'Restart']),
  );
  const c = applied(
    [
      restart({
        stock: { lines: LINES, moves: [{ action: 'Restart', does: 'holds' }] },
      }),
    ],
    a,
  );
  assert.deepEqual(holdOf(c).placeMoves, [move('parts_used'), move('restart')]);
  clean(c);
});

test('review M3 is followable: marking Pause as cancelling and saying Resume holds, in one change', () => {
  const declared = [hostChange(), PAUSE, stock()];
  const a = applied(declared);
  const meaning = { meanings: [{ action: 'Pause', cancels: true }] };
  assert.match(
    String(refusal([extend([], [], meaning)], a)),
    /Resume would have to hold stock for that: say so in the same change/u,
  );
  const both = extend([], [], {
    ...meaning,
    stock: { lines: LINES, moves: [{ action: 'Resume', does: 'holds' }] },
  });
  const b = applied([both], a);
  assert.deepEqual(holdOf(b).placeMoves, [move('parts_used'), move('resume')]);
  assert.ok((holdOf(b).releaseMoves as string[]).includes(move('pause')));
  clean(b);
  assert.equal(compiled([...declared, both]), 'compiled');
  // A cancelling move cannot be made to hold.
  assert.equal(
    refusal(
      [
        extend([], [], {
          ...meaning,
          stock: { lines: LINES, moves: [{ action: 'Pause', does: 'holds' }] },
        }),
      ],
      a,
    ),
    MOVE_KIND_SENTENCES.holdsAndCancels('Pause'),
  );
});

test('records in flight: a change that lets a record already past the old hold reach Take with nothing held is refused, naming the way', () => {
  const requested = extend(
    [{ label: 'Requested', role: 'inProgress' }],
    [
      { label: 'Submit', from: 'Open', to: 'Requested' },
      { label: 'Start', from: 'Requested', to: 'Parts used' },
    ],
  );
  const declared = [
    hostChange(),
    requested,
    stock({
      hold: { on: [move('parts_used'), move('start')], releaseOn: ENDS },
    }),
  ];
  const a = applied(declared);
  // For a new record the moved hold is sound (Submit now holds before
  // Start); a record already at Requested got there holding nothing.
  const moved = edit([
    { action: 'Submit', does: 'holds' },
    { action: 'Start', does: 'leaves' },
  ]);
  assert.equal(
    refusal([moved], a),
    HOLD_EDIT_SENTENCES.inFlight('Repair order', 'Requested', 'Parts used', [
      'Start',
    ]),
  );
  // Keeping Start as a hold as well is accepted: Start tops up what is missing.
  const kept = edit([{ action: 'Submit', does: 'holds' }]);
  const b = applied([kept], a);
  assert.deepEqual(holdOf(b).placeMoves, [
    move('parts_used'),
    move('start'),
    move('submit'),
  ]);
  clean(b);
});

test('every attribute the edit does not derive is kept, and dropping one is refused by name', () => {
  const a = applied([hostChange(), PAUSE, stock()]);
  // Attributes another setting may add (here hand-written).
  const host = hostOf(a);
  host.futureSetting = { on: true };
  (host.hold as Row).futureFact = 'kept';
  (host.takeIn as Row).futureStep = 'kept';
  const b = applied([edit([{ action: 'Reopen', does: 'releases' }])], a);
  assert.deepEqual(hostOf(b).futureSetting, { on: true });
  assert.equal(holdOf(b).futureFact, 'kept');
  assert.equal((hostOf(b).takeIn as Row).futureStep, 'kept');
  // The meaning path (MOVE-KIND-1) derives the hold again and keeps them
  // too (called directly: the strict binding parse elsewhere refuses keys
  // the schema does not know yet).
  const c = structuredClone(a);
  const machine = rows(c, 'stateMachines').find(
    (m) => (m.entity as Row).targetId === ORDER,
  )!;
  (machine.transitions as Row[]).find((t) => t.label === 'Cancel')!.meaning =
    'cancels';
  assert.equal(rederiveHoldsForMeanings(c, ORDER), null);
  assert.equal(holdOf(c).futureFact, 'kept');
  // Dropping the hold would drop futureFact with it: refused, by name.
  assert.equal(
    refusal([edit([{ action: 'Parts used', does: 'leaves' }])], a),
    HOLD_EDIT_SENTENCES.lost('Repair order', 'hold.futureFact'),
  );
});

test('with an approval, a new hold before it must be named, in the same change', () => {
  const declared = [
    hostChange(),
    { kind: 'requireApproval', entity: ORDER, action: 'Parts used' },
    stock(),
  ];
  const a = applied(declared);
  assert.deepEqual(hostOf(a).beforeApproval, { takeStates: [], holdMoves: [] });
  const quote = (more: Row = {}) =>
    extend(
      [{ label: 'Quoted', role: 'inProgress' }],
      [
        { label: 'Quote', from: 'Open', to: 'Quoted' },
        { label: 'Accept', from: 'Quoted', to: 'Open' },
      ],
      {
        stock: {
          lines: LINES,
          moves: [{ action: 'Quote', does: 'holds' }],
          ...more,
        },
      },
    );
  assert.equal(
    refusal([quote()], a),
    LINE_STOCK_SENTENCES.holdBeforeApproval('Quote'),
  );
  const named = quote({ beforeApproval: { hold: ['Quote'] } });
  const b = applied([named], a);
  assert.deepEqual(hostOf(b).beforeApproval, {
    takeStates: [],
    holdMoves: [move('quote')],
  });
  clean(b);
  assert.equal(compiled([...declared, named]), 'compiled');
});

test('take steps change by label, and their leave moves are derived again', () => {
  const a = applied([hostChange(), stock()]);
  const b = applied(
    [
      extend([], [], {
        stock: { lines: LINES, takeIn: ['Parts used', 'Done'] },
      }),
    ],
    a,
  );
  assert.deepEqual((hostOf(b).takeIn as Row).states, [
    PARTS_USED,
    state('done'),
  ]);
  assert.deepEqual((hostOf(b).takeIn as Row).leaveMoves, ENDS);
  clean(b);
  assert.ok(
    card(a, b).includes('Take works at: Parts used → Parts used, Done.'),
  );
});

test('names that are not there, and a release with nothing held, are refused in plain words', () => {
  const a = applied([hostChange(), stock()]);
  assert.equal(
    refusal([edit([{ action: 'Fly', does: 'holds' }])], a),
    HOLD_EDIT_SENTENCES.noAction('Fly'),
  );
  assert.equal(
    refusal(
      [
        edit([
          { action: 'Done', does: 'holds' },
          { action: 'Done', does: 'leaves' },
        ]),
      ],
      a,
    ),
    HOLD_EDIT_SENTENCES.twice('Done'),
  );
  assert.equal(
    refusal(
      [extend([], [], { stock: { lines: LINES, takeIn: ['Nowhere'] } })],
      a,
    ),
    HOLD_EDIT_SENTENCES.noState('Nowhere'),
  );
  assert.equal(
    refusal(
      [
        edit([
          { action: 'Parts used', does: 'leaves' },
          { action: 'Done', does: 'releases' },
        ]),
      ],
      a,
    ),
    HOLD_EDIT_SENTENCES.releaseWithoutHold,
  );
  assert.equal(
    refusal(
      [
        extend([], [], {
          stock: { lines: rel('nothing_parent'), takeIn: ['Done'] },
        }),
      ],
      a,
    ),
    HOLD_EDIT_SENTENCES.noStock('Repair order'),
  );
});

test('Customize and the AI drafter: the form drafts the same extendLifecycle member, with only what changed', () => {
  const a = applied([hostChange(), stock()]);
  const targets = lineStockEditTargets(a);
  assert.equal(targets.length, 1);
  const [target] = targets;
  assert.deepEqual(
    target!.moves.map((m) => [m.label, m.does]),
    [
      ['Parts used', 'holds'],
      ['Done', 'leaves'],
      ['Reopen', 'leaves'],
      ['Invoice', 'releases'],
      ['Cancel', 'releases'],
    ],
  );
  const html = lineStockEditForms(targets);
  assert.match(html, /name="does:Reopen" value="releases"/u);
  assert.match(html, /name="shown:Reopen" value="leaves"/u);
  const shown = Object.fromEntries(target!.moves.map((m) => [m.label, m.does]));
  const form: Record<string, string> = {
    kind: 'editLineStock',
    lines: LINES,
    'take_in:Parts used': '1',
    ...Object.fromEntries(
      target!.moves.map((m) => [`does:${m.label}`, m.does]),
    ),
    ...Object.fromEntries(
      target!.moves.map((m) => [`shown:${m.label}`, m.does]),
    ),
    'does:Reopen': 'releases',
  };
  const choice = lineStockEditSubmission(form);
  assert.deepEqual(choice.shown, shown);
  const member = draftLineStockEdit(targets, choice);
  assert.deepEqual(member, edit([{ action: 'Reopen', does: 'releases' }]));
  assert.equal(parseCustomizationPatch(member).status, 'parsed');
  assert.deepEqual(lineStockEditSentences(target!, member.stock), [
    'How the Repair order holds stock for its Lines, move by move:',
    'Reopen: leaves held stock as it is → releases held stock.',
    HOLD_EDIT_SENTENCES.inFlightCard,
  ]);
  // Nothing changed: the form says so instead of drafting.
  assert.throws(
    () => draftLineStockEdit(targets, { lines: LINES, moves: shown, shown }),
    /Change what a move does to held stock/u,
  );
  // A form opened before another change leaves a move it did not change.
  assert.throws(
    () =>
      draftLineStockEdit(targets, {
        lines: LINES,
        moves: { ...shown, Reopen: 'releases' },
        shown: { ...shown, Reopen: 'releases' },
      }),
    /Change what a move does to held stock/u,
  );
});
