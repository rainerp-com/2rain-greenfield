"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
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
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const workflows_js_1 = require("../../packages/compiler/src/workflows.js");
const line_stock_js_2 = require("../../packages/customization/src/apply/line-stock.js");
const line_stock_edit_js_1 = require("../../packages/customization/src/apply/line-stock-edit.js");
const move_meaning_js_1 = require("../../packages/customization/src/apply/move-meaning.js");
const handyman = __importStar(require("../helpers/handyman-discovery-steps.js"));
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const line_stock_edit_draft_js_1 = require("../../packages/customization/src/line-stock-edit-draft.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const id = (kind, local) => `${line_stock_fixture_js_1.NS}:${kind}.custom_${local}`;
const state = (local) => id('state', `repair_order_${local}`);
const move = (label) => id('operation', `repair_order_action_${label}`);
const PARTS_USED = state('parts_used');
const LINES = (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent');
const ORDER = (0, line_stock_fixture_js_1.ent)('repair_order');
const TAKE = id('operation', 'repair_order_lines_stock_draft_take');
const ENDS = [move('cancel'), move('invoice')];
function applied(chain, from) {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain, from);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
const refusal = (chain, from) => {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain, from);
    return result.status === 'refused' || result.status === 'unsupported'
        ? result.message
        : result.status;
};
const rows = (a, key) => (a[key] ?? []);
const hostOf = (a) => rows(a, 'operations').find((o) => o.operationId === TAKE).lineStock
    .host;
const holdOf = (a) => hostOf(a).hold;
const clean = (a) => strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(a, (0, workflows_js_1.guardableMachineIds)(a)), null);
const compiled = (chain) => {
    const result = (0, index_js_2.compileCustomizationCandidate)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: chain.map((c) => {
            const parsed = (0, index_js_2.parseCustomizationPatch)(c);
            strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
            return parsed.patch;
        }),
        parent: (0, line_stock_fixture_js_1.tip)(),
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
void unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor;
void line_stock_fixture_js_1.authoredPath;
const card = (from, to) => (0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: (0, index_js_1.normalizeApplicationPackage)(from),
    to: (0, index_js_1.normalizeApplicationPackage)(to),
    storage: [],
}).text;
/** Take at Parts used; Parts used holds; Cancel and Invoice release. */
const stock = (overrides = {}) => (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
    take: { when: 'button', inStates: [PARTS_USED] },
    hold: { on: [move('parts_used')], releaseOn: ENDS },
    ...overrides,
});
const extend = (states, transitions, more = {}) => ({
    kind: 'extendLifecycle',
    entity: ORDER,
    states,
    transitions,
    ...more,
});
const edit = (moves, more = {}) => extend([], [], { stock: { lines: LINES, moves, ...more } });
const PAUSE = extend([{ label: 'Paused', role: 'attention' }], [
    { label: 'Pause', from: 'Parts used', to: 'Paused' },
    { label: 'Resume', from: 'Paused', to: 'Parts used' },
]);
(0, node_test_1.default)('a move added to a type whose Take is limited to steps is derived into the binding, so apply and compile agree', () => {
    const declared = [(0, line_stock_fixture_js_1.hostChange)(), stock()];
    const a = applied(declared);
    const b = applied([PAUSE], a);
    // APPROVAL-COMPOSES-1 follow-up (i): this failed compile on lineStock.takeIn.
    strict_1.default.deepEqual(hostOf(b).takeIn.leaveMoves, [
        move('cancel'),
        move('done'),
        move('invoice'),
        move('pause'),
    ]);
    // The new moves leave held stock as it is (the default, stated on the card).
    strict_1.default.deepEqual(holdOf(b).placeMoves, [move('parts_used')]);
    strict_1.default.deepEqual(holdOf(b).releaseMoves, ENDS);
    strict_1.default.ok(holdOf(b).holdingStates.includes(state('paused')));
    clean(b);
    strict_1.default.equal(compiled([...declared, PAUSE]), 'compiled');
    const text = card(a, b);
    strict_1.default.ok(text.includes('Pause (new): leaves held stock as it is.'), text);
    strict_1.default.ok(text.includes(line_stock_edit_js_1.HOLD_EDIT_SENTENCES.leavesByDefault(['Pause', 'Resume'])));
    strict_1.default.ok(text.includes(line_stock_edit_js_1.HOLD_EDIT_SENTENCES.inFlightCard));
});
(0, node_test_1.default)('an edit derives the binding a fresh declaration with the same answers derives', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), stock()]);
    const b = applied([edit([{ action: 'Reopen', does: 'releases' }])], a);
    const fresh = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        stock({
            hold: {
                on: [move('parts_used')],
                releaseOn: [...ENDS, move('reopen')],
            },
        }),
    ]);
    // Review H2: the edit also remembers where records may stand that a new
    // record never reaches: one reopened under the old rule stands at Open
    // still holding. Everything else is what a fresh declaration derives.
    const { inFlight, ...held } = holdOf(b);
    strict_1.default.deepEqual({ ...hostOf(b), hold: held }, hostOf(fresh));
    strict_1.default.deepEqual(inFlight, {
        held: [state('done'), state('open'), PARTS_USED],
        unheld: [state('cancelled'), state('invoiced'), state('open')],
        declined: [],
    });
    strict_1.default.equal(Object.hasOwn(holdOf(fresh), 'inFlight'), false);
    clean(b);
    strict_1.default.equal(compiled([
        (0, line_stock_fixture_js_1.hostChange)(),
        stock(),
        edit([{ action: 'Reopen', does: 'releases' }]),
    ]), 'compiled');
});
(0, node_test_1.default)('a hold is never dropped by default: a move not named keeps what it does', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), stock()]);
    const b = applied([edit([{ action: 'Done', does: 'releases' }])], a);
    strict_1.default.deepEqual(holdOf(b).placeMoves, [move('parts_used')]);
    strict_1.default.deepEqual(holdOf(b).releaseMoves, [...ENDS, move('done')]);
    // Review H1 (owner ruling 2): leaving the hold with no hold move is
    // refused by name, in apply, in compile and on the form: records may hold
    // stock under it, and no move would release it again (HOLD-REMOVE, a
    // later packet, keeps releasing old holds).
    const dropAll = edit([{ action: 'Parts used', does: 'leaves' }]);
    strict_1.default.equal(refusal([dropAll], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.holdRemoved('Repair order'));
    strict_1.default.match(compiled([(0, line_stock_fixture_js_1.hostChange)(), stock(), dropAll]), /no move would ever release it again/u);
    const [target] = (0, line_stock_edit_draft_js_1.lineStockEditTargets)(a);
    strict_1.default.throws(() => (0, line_stock_edit_draft_js_1.draftLineStockEdit)([target], {
        lines: LINES,
        moves: { 'Parts used': 'leaves' },
    }), { message: line_stock_edit_js_1.HOLD_EDIT_SENTENCES.holdRemoved('Repair order') });
    strict_1.default.equal(Object.hasOwn(hostOf(a), 'hold'), true);
});
(0, node_test_1.default)('with Take at every step no rule B refuses a dropped hold, and an edit naming other moves still keeps it', () => {
    // Take at every step (no take steps): rule B refuses no dropped hold;
    // the move-by-move edit keeps it, and leaving it with no hold move is
    // refused by its own rule (review H1).
    const everywhere = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { hold: { on: [move('parts_used')], releaseOn: ENDS } }),
    ]);
    const kept = applied([edit([{ action: 'Reopen', does: 'leaves' }])], everywhere);
    strict_1.default.deepEqual(hostOf(kept).hold, hostOf(everywhere).hold);
    strict_1.default.equal(refusal([edit([{ action: 'Parts used', does: 'leaves' }])], everywhere), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.holdRemoved('Repair order'));
});
(0, node_test_1.default)('a move and its answer travel in one change; without the answer the change is refused in plain words', () => {
    const declared = [(0, line_stock_fixture_js_1.hostChange)(), stock()];
    const a = applied(declared);
    const scrap = (more = {}) => extend([{ label: 'Scrapped', role: 'blocked' }], [{ label: 'Scrap', from: 'Parts used', to: 'Scrapped' }], more);
    strict_1.default.equal(refusal([scrap()], a), line_stock_js_2.LINE_STOCK_SENTENCES.holdEnding('Repair order', ['Scrap']));
    const answered = scrap({
        stock: { lines: LINES, moves: [{ action: 'Scrap', does: 'releases' }] },
    });
    const b = applied([answered], a);
    strict_1.default.deepEqual(holdOf(b).releaseMoves, [...ENDS, move('scrap')]);
    clean(b);
    strict_1.default.equal(compiled([...declared, answered]), 'compiled');
    const text = card(a, b);
    strict_1.default.ok(text.includes('How the Repair order holds stock for its Lines, move by move:'), text);
    strict_1.default.ok(text.includes('Scrap (new): releases held stock.'));
    // A way back from a released step into the take step must hold.
    const restart = (more = {}) => extend([], [{ label: 'Restart', from: 'Cancelled', to: 'Parts used' }], more);
    strict_1.default.equal(refusal([restart()], a), line_stock_js_2.LINE_STOCK_SENTENCES.holdUnheldTake('Parts used', ['Cancel', 'Restart']));
    const c = applied([
        restart({
            stock: { lines: LINES, moves: [{ action: 'Restart', does: 'holds' }] },
        }),
    ], a);
    strict_1.default.deepEqual(holdOf(c).placeMoves, [move('parts_used'), move('restart')]);
    clean(c);
});
(0, node_test_1.default)('review M3 is followable: marking Pause as cancelling and saying Resume holds, in one change', () => {
    const declared = [(0, line_stock_fixture_js_1.hostChange)(), PAUSE, stock()];
    const a = applied(declared);
    const meaning = { meanings: [{ action: 'Pause', cancels: true }] };
    strict_1.default.match(String(refusal([extend([], [], meaning)], a)), /Resume would have to hold stock for that: say so in the same change/u);
    const both = extend([], [], {
        ...meaning,
        stock: { lines: LINES, moves: [{ action: 'Resume', does: 'holds' }] },
    });
    const b = applied([both], a);
    strict_1.default.deepEqual(holdOf(b).placeMoves, [move('parts_used'), move('resume')]);
    strict_1.default.ok(holdOf(b).releaseMoves.includes(move('pause')));
    clean(b);
    strict_1.default.equal(compiled([...declared, both]), 'compiled');
    // A cancelling move cannot be made to hold.
    strict_1.default.equal(refusal([
        extend([], [], {
            ...meaning,
            stock: { lines: LINES, moves: [{ action: 'Pause', does: 'holds' }] },
        }),
    ], a), move_meaning_js_1.MOVE_KIND_SENTENCES.holdsAndCancels('Pause'));
});
(0, node_test_1.default)('records in flight: a change that lets a record already past the old hold reach Take with nothing held is refused, naming the way', () => {
    const requested = extend([{ label: 'Requested', role: 'inProgress' }], [
        { label: 'Submit', from: 'Open', to: 'Requested' },
        { label: 'Start', from: 'Requested', to: 'Parts used' },
    ]);
    const declared = [
        (0, line_stock_fixture_js_1.hostChange)(),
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
    strict_1.default.equal(refusal([moved], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.inFlight('Repair order', 'Requested', 'Parts used', [
        'Start',
    ]));
    // Keeping Start as a hold as well is accepted: Start tops up what is missing.
    const kept = edit([{ action: 'Submit', does: 'holds' }]);
    const b = applied([kept], a);
    strict_1.default.deepEqual(holdOf(b).placeMoves, [
        move('parts_used'),
        move('start'),
        move('submit'),
    ]);
    clean(b);
});
(0, node_test_1.default)('every attribute the edit does not derive is kept, and dropping one is refused by name', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), PAUSE, stock()]);
    // Attributes another setting may add (here hand-written).
    const host = hostOf(a);
    host.futureSetting = { on: true };
    host.hold.futureFact = 'kept';
    host.takeIn.futureStep = 'kept';
    const b = applied([edit([{ action: 'Reopen', does: 'releases' }])], a);
    strict_1.default.deepEqual(hostOf(b).futureSetting, { on: true });
    strict_1.default.equal(holdOf(b).futureFact, 'kept');
    strict_1.default.equal(hostOf(b).takeIn.futureStep, 'kept');
    // The meaning path (MOVE-KIND-1) derives the hold again and keeps them
    // too (called directly: the strict binding parse elsewhere refuses keys
    // the schema does not know yet).
    const c = structuredClone(a);
    const machine = rows(c, 'stateMachines').find((m) => m.entity.targetId === ORDER);
    machine.transitions.find((t) => t.label === 'Cancel').meaning =
        'cancels';
    strict_1.default.equal((0, move_meaning_js_1.rederiveHoldsForMeanings)(c, ORDER), null);
    strict_1.default.equal(holdOf(c).futureFact, 'kept');
    // Dropping the hold is refused first by its own rule (review H1) ...
    strict_1.default.equal(refusal([edit([{ action: 'Parts used', does: 'leaves' }])], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.holdRemoved('Repair order'));
    // ... and the path that still drops a derived group, the approval names
    // when the lifecycle no longer has an approval, refuses losing an
    // attribute it carries, by name (a stale binding written by hand: no
    // change takes an approval off today).
    const d = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        { kind: 'requireApproval', entity: ORDER, action: 'Parts used' },
        stock(),
    ]);
    hostOf(d).beforeApproval.futureNote = 'kept';
    for (const t of rows(d, 'stateMachines').find((m) => m.entity.targetId === ORDER).transitions)
        delete t.approval;
    const lostResult = (0, line_stock_edit_js_1.redeclareLineStock)(d, structuredClone(d), ORDER, undefined);
    strict_1.default.deepEqual(lostResult && {
        status: lostResult.status,
        message: lostResult.message,
    }, {
        status: 'refused',
        message: line_stock_edit_js_1.HOLD_EDIT_SENTENCES.lost('Repair order', 'beforeApproval.futureNote'),
    });
    strict_1.default.equal(hostOf(d).beforeApproval.futureNote, 'kept');
});
(0, node_test_1.default)('with an approval, a new hold before it must be named, in the same change', () => {
    const declared = [
        (0, line_stock_fixture_js_1.hostChange)(),
        { kind: 'requireApproval', entity: ORDER, action: 'Parts used' },
        stock(),
    ];
    const a = applied(declared);
    strict_1.default.deepEqual(hostOf(a).beforeApproval, { takeStates: [], holdMoves: [] });
    const quote = (more = {}) => extend([{ label: 'Quoted', role: 'inProgress' }], [
        { label: 'Quote', from: 'Open', to: 'Quoted' },
        { label: 'Accept', from: 'Quoted', to: 'Open' },
    ], {
        stock: {
            lines: LINES,
            moves: [{ action: 'Quote', does: 'holds' }],
            ...more,
        },
    });
    strict_1.default.equal(refusal([quote()], a), line_stock_js_2.LINE_STOCK_SENTENCES.holdBeforeApproval('Quote'));
    const named = quote({ beforeApproval: { hold: ['Quote'] } });
    const b = applied([named], a);
    strict_1.default.deepEqual(hostOf(b).beforeApproval, {
        takeStates: [],
        holdMoves: [move('quote')],
    });
    clean(b);
    strict_1.default.equal(compiled([...declared, named]), 'compiled');
});
(0, node_test_1.default)('take steps change by label, and their leave moves are derived again', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), stock()]);
    const b = applied([
        extend([], [], {
            stock: { lines: LINES, takeIn: ['Parts used', 'Done'] },
        }),
    ], a);
    strict_1.default.deepEqual(hostOf(b).takeIn.states, [
        PARTS_USED,
        state('done'),
    ]);
    strict_1.default.deepEqual(hostOf(b).takeIn.leaveMoves, ENDS);
    clean(b);
    strict_1.default.ok(card(a, b).includes('Take works at: Parts used → Parts used, Done.'));
});
(0, node_test_1.default)('names that are not there, and a release with nothing held, are refused in plain words', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), stock()]);
    strict_1.default.equal(refusal([edit([{ action: 'Fly', does: 'holds' }])], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.noAction('Fly'));
    strict_1.default.equal(refusal([
        edit([
            { action: 'Done', does: 'holds' },
            { action: 'Done', does: 'leaves' },
        ]),
    ], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.twice('Done'));
    strict_1.default.equal(refusal([extend([], [], { stock: { lines: LINES, takeIn: ['Nowhere'] } })], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.noState('Nowhere'));
    strict_1.default.equal(refusal([
        edit([
            { action: 'Parts used', does: 'leaves' },
            { action: 'Done', does: 'releases' },
        ]),
    ], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.releaseWithoutHold);
    strict_1.default.equal(refusal([
        extend([], [], {
            stock: { lines: (0, line_stock_fixture_js_1.rel)('nothing_parent'), takeIn: ['Done'] },
        }),
    ], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.noStock('Repair order'));
});
(0, node_test_1.default)('Customize and the AI drafter: the form drafts the same extendLifecycle member, with only what changed', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), stock()]);
    const targets = (0, line_stock_edit_draft_js_1.lineStockEditTargets)(a);
    strict_1.default.equal(targets.length, 1);
    const [target] = targets;
    strict_1.default.deepEqual(target.moves.map((m) => [m.label, m.does]), [
        ['Parts used', 'holds'],
        ['Done', 'leaves'],
        ['Reopen', 'leaves'],
        ['Invoice', 'releases'],
        ['Cancel', 'releases'],
    ]);
    const html = (0, customize_screen_js_1.lineStockEditForms)(targets);
    strict_1.default.match(html, /name="does:Reopen" value="releases"/u);
    strict_1.default.match(html, /name="shown:Reopen" value="leaves"/u);
    const shown = Object.fromEntries(target.moves.map((m) => [m.label, m.does]));
    const form = {
        kind: 'editLineStock',
        lines: LINES,
        'take_in:Parts used': '1',
        ...Object.fromEntries(target.moves.map((m) => [`does:${m.label}`, m.does])),
        ...Object.fromEntries(target.moves.map((m) => [`shown:${m.label}`, m.does])),
        'does:Reopen': 'releases',
    };
    const choice = (0, customize_screen_js_1.lineStockEditSubmission)(form);
    strict_1.default.deepEqual(choice.shown, shown);
    const member = (0, line_stock_edit_draft_js_1.draftLineStockEdit)(targets, choice);
    strict_1.default.deepEqual(member, edit([{ action: 'Reopen', does: 'releases' }]));
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(member).status, 'parsed');
    strict_1.default.deepEqual((0, line_stock_edit_draft_js_1.lineStockEditSentences)(target, member.stock), [
        'How the Repair order holds stock for its Lines, move by move:',
        'Reopen: leaves held stock as it is → releases held stock.',
        line_stock_edit_js_1.HOLD_EDIT_SENTENCES.inFlightCard,
    ]);
    // Nothing changed: the form says so instead of drafting.
    strict_1.default.throws(() => (0, line_stock_edit_draft_js_1.draftLineStockEdit)(targets, { lines: LINES, moves: shown, shown }), /Change what a move does to held stock/u);
    // A form opened before another change leaves a move it did not change.
    strict_1.default.throws(() => (0, line_stock_edit_draft_js_1.draftLineStockEdit)(targets, {
        lines: LINES,
        moves: { ...shown, Reopen: 'releases' },
        shown: { ...shown, Reopen: 'releases' },
    }), /Change what a move does to held stock/u);
});
// ---- review fixes (HOLD-EDIT-1 review, owner rulings 2 to 7)
/** Open -> Submit -> Requested -> Start -> Parts used; Parts used and Start hold. */
const REQUESTED = extend([{ label: 'Requested', role: 'inProgress' }], [
    { label: 'Submit', from: 'Open', to: 'Requested' },
    { label: 'Start', from: 'Requested', to: 'Parts used' },
]);
const requestedDeclared = () => [
    (0, line_stock_fixture_js_1.hostChange)(),
    REQUESTED,
    stock({
        hold: { on: [move('parts_used'), move('start')], releaseOn: ENDS },
    }),
];
(0, node_test_1.default)('review H2: "Submit holds, Start leaves" sent as two members of one draft is refused as the single change is, and compile agrees', () => {
    const declared = requestedDeclared();
    const a = applied(declared);
    const submitHolds = edit([{ action: 'Submit', does: 'holds' }]);
    const startLeaves = edit([{ action: 'Start', does: 'leaves' }]);
    const sentence = line_stock_edit_js_1.HOLD_EDIT_SENTENCES.inFlight('Repair order', 'Requested', 'Parts used', ['Start']);
    // One draft, two members: no record moved between them.
    strict_1.default.equal(refusal([submitHolds, startLeaves], a), sentence);
    strict_1.default.match(compiled([...declared, submitHolds, startLeaves]), /already at Requested may hold nothing there/u);
    // The first member alone is accepted, and the binding remembers that a
    // record may stand at Requested holding nothing.
    const b = applied([submitHolds], a);
    strict_1.default.deepEqual(holdOf(b).inFlight, {
        held: [state('done'), state('open'), PARTS_USED, state('requested')],
        unheld: [
            state('cancelled'),
            state('invoiced'),
            state('open'),
            state('requested'),
        ],
        declined: [],
    });
    clean(b);
    strict_1.default.equal(compiled([...declared, submitHolds]), 'compiled');
});
(0, node_test_1.default)('review H2: the same two changes published one after the other are refused at the second, by apply and by compile', () => {
    const a = applied(requestedDeclared());
    const b = applied([edit([{ action: 'Submit', does: 'holds' }])], a);
    // The second publish starts from the first's binding, which remembers.
    strict_1.default.equal(refusal([edit([{ action: 'Start', does: 'leaves' }])], b), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.inFlight('Repair order', 'Requested', 'Parts used', [
        'Start',
    ]));
    // A binding written by hand with Start no longer holding, its facts
    // derived again but its memory kept, fails compile and load.
    const c = structuredClone(b);
    const machine = rows(c, 'stateMachines').find((m) => m.entity.targetId === ORDER);
    const host = hostOf(c);
    host.hold = {
        ...(0, move_meaning_js_1.derivedHold)(machine, rows(c, 'operations'), [move('parts_used'), move('submit')], holdOf(b).releaseMoves.slice(), [PARTS_USED]),
        inFlight: holdOf(b).inFlight,
    };
    const problem = (0, line_stock_js_1.lineStockDeclarationProblem)(c, (0, workflows_js_1.guardableMachineIds)(c));
    strict_1.default.equal(problem?.reason, line_stock_js_1.LINE_STOCK_IN_FLIGHT);
    // Without the memory the same hand-written binding compiles: the memory
    // is what carries the record at Requested across the publish.
    delete host.hold.inFlight;
    clean(c);
});
(0, node_test_1.default)('orchestrator ruling 5: an upgrade replays the members in order over the base, so the remembered steps are derived again the same way and the second change is refused at replay too', () => {
    // No other writer exists to check here: a draft made on an older release
    // is refused as stale when it is approved ("draft it again", no rebase);
    // there is no joining of two drafts (two members of one draft are the
    // H2 case above); an import template is an authoring channel through
    // the same draft path.
    const parse = (change) => {
        const parsed = (0, index_js_2.parseCustomizationPatch)(change);
        strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
        return parsed.patch;
    };
    const submitHolds = edit([{ action: 'Submit', does: 'holds' }]);
    const chain = [...requestedDeclared(), submitHolds];
    const replayed = (0, upgrade_replay_js_1.replayCustomizationPatches)((0, line_stock_fixture_js_1.base)(), chain.map(parse));
    strict_1.default.equal(replayed.status, 'applied', JSON.stringify(replayed));
    const authored = replayed.authored;
    strict_1.default.deepEqual(holdOf(authored), holdOf(applied(chain)));
    strict_1.default.ok(holdOf(authored).inFlight, 'the replay remembers Requested');
    clean(authored);
    const refused = (0, upgrade_replay_js_1.replayCustomizationPatches)((0, line_stock_fixture_js_1.base)(), [
        ...chain.map(parse),
        parse(edit([{ action: 'Start', does: 'leaves' }])),
    ]);
    strict_1.default.notEqual(refused.status, 'applied');
    strict_1.default.match(JSON.stringify(refused), /already at Requested may hold nothing there/u);
});
(0, node_test_1.default)('review H2: a hold released by a declined approval is followed too: a new way from the waiting step to a take step must hold', () => {
    const declared = [
        (0, line_stock_fixture_js_1.hostChange)(),
        REQUESTED,
        { kind: 'requireApproval', entity: ORDER, action: 'Start' },
        { kind: 'requireApproval', entity: ORDER, action: 'Parts used' },
        stock({
            hold: { on: [move('parts_used'), move('submit')], releaseOn: ENDS },
            beforeApproval: { hold: [move('submit')] },
        }),
    ];
    const a = applied(declared);
    // A record whose Start request was declined at Requested holds nothing.
    strict_1.default.ok(holdOf(a).waitingStates.includes(state('requested')));
    // Rush reaches a new take step, Rushed, without an approval (a step of
    // its own: an edge with an approved move must be approved too).
    const rush = (moves = []) => extend([{ label: 'Rushed', role: 'inProgress' }], [
        { label: 'Rush', from: 'Requested', to: 'Rushed' },
        { label: 'Finish', from: 'Rushed', to: 'Done' },
    ], {
        stock: {
            lines: LINES,
            ...(moves.length && { moves }),
            takeIn: ['Parts used', 'Rushed'],
            beforeApproval: {
                take: ['Rushed'],
                hold: moves.length ? ['Submit', 'Rush'] : ['Submit'],
            },
        },
    });
    // A new record reaches Requested holding, so for it Rush is sound; the
    // declined record would take at Rushed with nothing held.
    strict_1.default.equal(refusal([rush()], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.inFlight('Repair order', 'Requested', 'Rushed', [
        'Rush',
    ]));
    // Rush holding is accepted, and the binding remembers the declined step.
    const held = rush([{ action: 'Rush', does: 'holds' }]);
    const b = applied([held], a);
    strict_1.default.ok(holdOf(b).inFlight.declined.includes(state('requested')));
    clean(b);
    strict_1.default.equal(compiled([...declared, held]), 'compiled');
});
(0, node_test_1.default)('review M2 (owner ruling 4): the first hold on a record type with records open is allowed, and the card says records already past it take without a hold', () => {
    const declared = [(0, line_stock_fixture_js_1.hostChange)(), stock({ hold: undefined })];
    const a = applied(declared);
    strict_1.default.equal(Object.hasOwn(hostOf(a), 'hold'), false);
    const first = edit([
        { action: 'Parts used', does: 'holds' },
        { action: 'Cancel', does: 'releases' },
        { action: 'Invoice', does: 'releases' },
    ]);
    const b = applied([first], a);
    strict_1.default.deepEqual(holdOf(b).placeMoves, [move('parts_used')]);
    strict_1.default.equal(Object.hasOwn(holdOf(b), 'inFlight'), false);
    clean(b);
    strict_1.default.equal(compiled([...declared, first]), 'compiled');
    const sentence = line_stock_edit_js_1.HOLD_EDIT_SENTENCES.firstHold('Repair order', [
        'Parts used',
    ]);
    strict_1.default.ok(card(a, b).includes(sentence), card(a, b));
    const [target] = (0, line_stock_edit_draft_js_1.lineStockEditTargets)(a);
    const member = (0, line_stock_edit_draft_js_1.draftLineStockEdit)([target], {
        lines: LINES,
        moves: { 'Parts used': 'holds', Cancel: 'releases', Invoice: 'releases' },
    });
    strict_1.default.ok((0, line_stock_edit_draft_js_1.lineStockEditSentences)(target, member.stock).includes(sentence));
});
(0, node_test_1.default)('review L1 (owner ruling 7): a first hold that leaves a way to Take with nothing held for a new record is refused by rule B(i) alone', () => {
    // No hold before, so there is no in-flight check: rule B(i) is the only
    // guard. Start holds, but the Parts used move from Open reaches the take
    // step without passing it.
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), REQUESTED, stock({ hold: undefined })]);
    const result = (0, line_stock_fixture_js_1.applyChain)([
        edit([
            { action: 'Start', does: 'holds' },
            { action: 'Cancel', does: 'releases' },
            { action: 'Invoice', does: 'releases' },
        ]),
    ], a);
    strict_1.default.equal(result.status === 'refused' ? result.message : result.status, line_stock_js_2.LINE_STOCK_SENTENCES.holdUnheldTake('Parts used', ['Parts used']));
});
(0, node_test_1.default)('review M4 (HOLD-WRITERS-1, owner ruling 6): an edit that makes a customer-decided move hold or release stock is refused with the sentence compile gives, naming the link and the move', () => {
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        PAUSE,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { hold: { on: [move('parts_used')], releaseOn: ENDS } }),
    ]);
    // A customer decides Pause (approve) and Resume (decline).
    a.customerLinks = [
        {
            entityId: ORDER,
            label: 'Pause or resume',
            purpose: {
                kind: 'decide',
                approveOperationId: move('pause'),
                declineOperationId: move('resume'),
            },
        },
    ];
    strict_1.default.equal(refusal([edit([{ action: 'Resume', does: 'holds' }])], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.customerDecided('Pause or resume', 'Resume', 'hold stock'));
    strict_1.default.ok(line_stock_edit_js_1.HOLD_EDIT_SENTENCES.customerDecided('x', 'y', 'z').includes(line_stock_js_1.CUSTOMER_DECISION_STOCK_REFUSAL));
    strict_1.default.equal(refusal([edit([{ action: 'Pause', does: 'releases' }])], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.customerDecided('Pause or resume', 'Pause', 'release held stock'));
    // A move no decision makes is changed as before.
    applied([edit([{ action: 'Done', does: 'releases' }])], a);
    // Review B1: only a list a decided move newly joins counts. Resume held
    // before the link was declared (a binding older than the link rules);
    // a later change that leaves Resume as it is, here a new step, applies.
    const older = applied([edit([{ action: 'Resume', does: 'holds' }])], {
        ...a,
        customerLinks: [],
    });
    older.customerLinks = a.customerLinks;
    applied([
        extend([{ label: 'Checked', role: 'attention' }], [
            { label: 'Check', from: 'Parts used', to: 'Checked' },
            { label: 'Back to work', from: 'Checked', to: 'Parts used' },
        ]),
    ], older);
});
/**
 * Review B1 (orchestrator ruling 2): Take at Quoted and Parts used; a
 * customer accepts (Quoted to Parts used, between two take steps) or
 * declines (Open... Quoted to Declined, a leave move from a take step is
 * refused by compile, so Decline here starts at Asked, before them).
 */
const QUOTED = extend([{ label: 'Asked' }, { label: 'Quoted' }, { label: 'Declined' }], [
    { label: 'Ask', from: 'Open', to: 'Asked' },
    { label: 'Quote', from: 'Asked', to: 'Quoted' },
    { label: 'Decline', from: 'Asked', to: 'Declined' },
    { label: 'Accept', from: 'Quoted', to: 'Parts used' },
]);
const quotedLink = (a) => {
    a.customerLinks = [
        {
            entityId: ORDER,
            label: 'Approve estimate',
            purpose: {
                kind: 'decide',
                approveOperationId: move('accept'),
                declineOperationId: move('decline'),
            },
        },
    ];
    return a;
};
(0, node_test_1.default)('review B1 (orchestrator ruling 2): with take steps and a customer Decline that already leaves them, a plain new step is applied; only a decided move newly joining a list from a take step is refused, naming the link and the move', () => {
    const a = quotedLink(applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        QUOTED,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { take: { when: 'button', inStates: [state('quoted'), PARTS_USED] } }),
    ]));
    // Decline ends outside the take steps: it is a leave move, and always was.
    strict_1.default.ok(hostOf(a).takeIn.leaveMoves.includes(move('decline')));
    strict_1.default.ok(!hostOf(a).takeIn.leaveMoves.includes(move('accept')));
    // A step and an action that have nothing to do with stock or the link.
    const b = applied([
        extend([{ label: 'On hold', role: 'attention' }], [{ label: 'Put on hold', from: 'Parts used', to: 'On hold' }]),
    ], a);
    clean(b);
    // The take steps no longer include Parts used: Accept (Quoted to Parts
    // used) now leaves them from a take step, so a customer could move a
    // record out of a take step: refused, naming the link and the move.
    strict_1.default.equal(refusal([extend([], [], { stock: { lines: LINES, takeIn: ['Quoted'] } })], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.customerDecided('Approve estimate', 'Accept', 'leave the steps where Take works'));
    // Take moved to Parts used only: Accept now ends in it (not a leave move)
    // and Decline still leaves from outside the take steps: allowed.
    const c = applied([extend([], [], { stock: { lines: LINES, takeIn: ['Parts used'] } })], a);
    strict_1.default.ok(hostOf(c).takeIn.leaveMoves.includes(move('decline')));
    // A Decline already among the leave moves may not become a hold move.
    const held = quotedLink(applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        QUOTED,
        extend([], [{ label: 'Ask again', from: 'Declined', to: 'Asked' }]),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            take: { when: 'button', inStates: [state('quoted'), PARTS_USED] },
            hold: { on: [move('quote'), move('parts_used')], releaseOn: ENDS },
        }),
    ]));
    strict_1.default.equal(refusal([edit([{ action: 'Decline', does: 'releases' }])], held), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.customerDecided('Approve estimate', 'Decline', 'release held stock'));
    // And a plain new step and its way back on the held one are applied too
    // (the new actions leave held stock as it is, the stated default).
    clean(applied([
        extend([{ label: 'On hold', role: 'attention' }], [
            { label: 'Put on hold', from: 'Parts used', to: 'On hold' },
            { label: 'Take off hold', from: 'On hold', to: 'Parts used' },
        ]),
    ], held));
});
(0, node_test_1.default)('review B1 (orchestrator ruling 2), walkthrough shape: the handyman Job with its approve/decline estimate link and parts taken at Approved and In progress gains a new step and action', () => {
    // The handyman walkthrough's own steps, as its test applies them, up to
    // H25 (kept here: the walkthrough does not keep it).
    let authored = handyman.base;
    const chain = [];
    for (const step of handyman.STEPS) {
        const key = step.id.split(' ')[0];
        if (step.expect !== 'accepted')
            continue;
        if (key !== 'H25' && step.keep === false)
            continue;
        if (step.compile && step.compile !== 'compiled')
            continue;
        const parsed = (0, index_js_2.parseCustomizationPatch)(step.build(authored, chain));
        strict_1.default.equal(parsed.status, 'parsed', key);
        const patch = parsed.patch;
        const result = (0, index_js_2.applyCustomizationPatches)(handyman.base, [...chain, patch], undefined, true);
        strict_1.default.equal(result.status, 'applied', `${key}: ${JSON.stringify(result)}`);
        authored = result.authored;
        chain.push(patch);
        if (key === 'H25')
            break;
    }
    const job = handyman.ent('job');
    const decide = rows(authored, 'customerLinks').find((l) => l.entityId === job && l.purpose.kind === 'decide');
    strict_1.default.ok(decide, 'H23 declared the estimate decision link');
    const binding = rows(authored, 'operations').find((o) => o.lineStock?.host?.entity ===
        job);
    const takeIn = binding.lineStock.host.takeIn;
    // Decline estimate leaves the take steps, from Estimate sent, before them.
    strict_1.default.ok(takeIn.leaveMoves.includes(decide.purpose.declineOperationId));
    const newStep = {
        kind: 'extendLifecycle',
        entity: job,
        states: [{ label: 'Waiting for parts', role: 'attention' }],
        transitions: [
            { label: 'Wait for parts', from: 'In progress', to: 'Waiting for parts' },
            { label: 'Parts arrived', from: 'Waiting for parts', to: 'In progress' },
        ],
    };
    const grown = (0, index_js_2.applyCustomizationPatches)(handyman.base, [
        ...chain,
        (0, index_js_2.parseCustomizationPatch)(newStep).patch,
    ], undefined, true);
    strict_1.default.equal(grown.status, 'applied', JSON.stringify(grown));
    clean(grown.authored);
    // The same chain replayed by an upgrade (review B1: "decide link, lines
    // take stock at steps, later a new step" must not stop at the third).
    const replayed = (0, upgrade_replay_js_1.replayCustomizationPatches)(handyman.base, [
        ...chain,
        (0, index_js_2.parseCustomizationPatch)(newStep).patch,
    ]);
    strict_1.default.equal(replayed.status, 'applied', JSON.stringify(replayed));
});
(0, node_test_1.default)('review L4: a cancelling move named as leaving held stock is refused in plain words', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), PAUSE, stock()]);
    const b = applied([
        extend([], [], {
            meanings: [{ action: 'Cancel', cancels: true }],
        }),
    ], a);
    strict_1.default.equal(refusal([edit([{ action: 'Cancel', does: 'leaves' }])], b), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.cancelsReleases('Cancel'));
});
(0, node_test_1.default)('review M1 (owner ruling 5): a stale form never reverts another change: what was shown is posted, an untouched answer is not sent, a changed one is refused', () => {
    const declared = [(0, line_stock_fixture_js_1.hostChange)(), stock()];
    const a = applied(declared);
    const [opened] = (0, line_stock_edit_draft_js_1.lineStockEditTargets)(a);
    // Someone else adds Done as a take step after the form was opened.
    const b = applied([
        extend([], [], {
            stock: { lines: LINES, takeIn: ['Parts used', 'Done'] },
        }),
    ], a);
    const [now] = (0, line_stock_edit_draft_js_1.lineStockEditTargets)(b);
    const html = (0, customize_screen_js_1.lineStockEditForms)([opened]);
    strict_1.default.match(html, /name="take_shown" value="1"/u);
    strict_1.default.match(html, /name="shown_take:Parts used" value="1"/u);
    const shown = Object.fromEntries(opened.moves.map((m) => [m.label, m.does]));
    const form = (more) => (0, customize_screen_js_1.lineStockEditSubmission)({
        kind: 'editLineStock',
        lines: LINES,
        take_shown: '1',
        'shown_take:Parts used': '1',
        ...Object.fromEntries(opened.moves.map((m) => [`does:${m.label}`, m.does])),
        ...Object.fromEntries(opened.moves.map((m) => [`shown:${m.label}`, m.does])),
        ...more,
    });
    // Ana changes only Reopen: the take steps she did not touch are not sent.
    const member = (0, line_stock_edit_draft_js_1.draftLineStockEdit)([now], form({ 'take_in:Parts used': '1', 'does:Reopen': 'releases' }));
    strict_1.default.deepEqual(member, edit([{ action: 'Reopen', does: 'releases' }]));
    // Ana changes the take steps too: refused, someone changed them.
    strict_1.default.throws(() => (0, line_stock_edit_draft_js_1.draftLineStockEdit)([now], form({ 'take_in:Parts used': '1', 'take_in:Invoiced': '1' })), /someone changed this since you opened it: the steps where Take works/iu);
    // A move someone else changed since is refused too, not overwritten.
    const c = applied([edit([{ action: 'Reopen', does: 'releases' }])], a);
    const [moved] = (0, line_stock_edit_draft_js_1.lineStockEditTargets)(c);
    strict_1.default.throws(() => (0, line_stock_edit_draft_js_1.draftLineStockEdit)([moved], form({ 'take_in:Parts used': '1', 'does:Reopen': 'holds' })), /someone changed this since you opened it: what Reopen does/iu);
    void shown;
    // Review L7: unticking every step is refused, not dropped.
    strict_1.default.throws(() => (0, line_stock_edit_draft_js_1.draftLineStockEdit)([opened], form({})), {
        message: line_stock_edit_js_1.HOLD_EDIT_SENTENCES.takeEverywhere,
    });
});
(0, node_test_1.default)('review M1: approval names post what was shown; a stale set is refused, an untouched one is not sent', () => {
    const declared = [
        (0, line_stock_fixture_js_1.hostChange)(),
        { kind: 'requireApproval', entity: ORDER, action: 'Parts used' },
        stock(),
    ];
    const a = applied(declared);
    const [opened] = (0, line_stock_edit_draft_js_1.lineStockEditTargets)(a);
    const choice = {
        lines: LINES,
        moves: { Reopen: 'releases' },
        beforeApproval: { take: [], hold: [] },
        shownBeforeApproval: { take: [], hold: ['Quote'] },
    };
    strict_1.default.throws(() => (0, line_stock_edit_draft_js_1.draftLineStockEdit)([opened], {
        ...choice,
        beforeApproval: { take: ['Open'], hold: [] },
    }), /someone changed this since you opened it: what is allowed before the approval/iu);
    const member = (0, line_stock_edit_draft_js_1.draftLineStockEdit)([opened], {
        ...choice,
        beforeApproval: { take: [], hold: ['Quote'] },
    });
    strict_1.default.equal(Object.hasOwn(member.stock, 'beforeApproval'), false);
});
(0, node_test_1.default)('review L2, L3, L6: the card speaks of moves only with a hold, says "every step", and keeps steps and moves apart', () => {
    // L2: a new action on a type that holds nothing says nothing about holds.
    const plain = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { take: { when: 'button', inStates: [PARTS_USED] } }),
    ]);
    const paused = applied([PAUSE], plain);
    strict_1.default.equal(card(plain, paused).includes('leaves held stock'), false);
    // L3: Take everywhere before reads "every step".
    const everywhere = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { hold: { on: [move('parts_used')], releaseOn: ENDS } }),
    ]);
    const limited = applied([extend([], [], { stock: { lines: LINES, takeIn: ['Parts used'] } })], everywhere);
    strict_1.default.ok(card(everywhere, limited).includes('Take works at: every step → Parts used.'), card(everywhere, limited));
    // L6: the step Parts used and the move Parts used share a label; moving
    // the early answer from one to the other is said, both halves.
    const declared = [
        (0, line_stock_fixture_js_1.hostChange)(),
        { kind: 'requireApproval', entity: ORDER, action: 'Parts used' },
        extend([], [{ label: 'Fast', from: 'Open', to: 'Parts used' }]),
        stock({
            hold: { on: [move('parts_used'), move('fast')], releaseOn: ENDS },
            beforeApproval: { take: [PARTS_USED], hold: [move('fast')] },
        }),
    ];
    const a = applied(declared);
    const text = card(a, applied([
        extend([], [], {
            stock: {
                lines: LINES,
                beforeApproval: { take: ['Parts used'], hold: ['Fast'] },
            },
        }),
    ], a));
    void text;
    const [target] = (0, line_stock_edit_draft_js_1.lineStockEditTargets)(a);
    strict_1.default.deepEqual((0, line_stock_edit_draft_js_1.lineStockEditSentences)(target, {
        lines: LINES,
        beforeApproval: { take: [], hold: ['Fast', 'Parts used'] },
    }).slice(1, 3), [
        'Take before the approval at: Parts used → no step.',
        'Holds before the approval on: Fast → Fast, Parts used.',
    ]);
});
(0, node_test_1.default)('BATCH-249A review L1: making the from-step of a decided leave move a take step is refused at apply, naming the link and the move', () => {
    const a = quotedLink(applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        QUOTED,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { take: { when: 'button', inStates: [state('quoted'), PARTS_USED] } }),
    ]));
    // Decline (Asked to Declined) is a leave move from outside the take steps.
    strict_1.default.ok(hostOf(a).takeIn.leaveMoves.includes(move('decline')));
    // Asked becomes a take step: Decline stays on the list (it joins
    // nothing) but now leaves from a take step, so a customer could move a
    // record out of one. Refused at apply in plain words, not at compile.
    strict_1.default.equal(refusal([
        extend([], [], {
            stock: { lines: LINES, takeIn: ['Asked', 'Quoted', 'Parts used'] },
        }),
    ], a), line_stock_edit_js_1.HOLD_EDIT_SENTENCES.customerDecided('Approve estimate', 'Decline', 'leave the steps where Take works'));
});
// ---- BATCH-249A review M1/M2: the staff notice on the record ----
const NOTICE_HOST = 'northstar.app:entity.custom_notice_host';
const NOTICE_FIELD = 'northstar.app:derived_state_field.machine.notice_host';
const noticeTarget = {
    entities: [
        {
            entityId: NOTICE_HOST,
            physicalTableName: 'notice_host',
            legalEntity: { column: 'company_id' },
            recordIdentity: { column: 'record_id' },
            derivedStateFields: [],
            columns: [{ canonicalFieldId: NOTICE_FIELD, physicalName: 'state' }],
        },
    ],
    relations: [],
};
const noticeCandidate = (fromStateId) => ({
    label: 'Approve estimate',
    choice: 'decline',
    take: 'take',
    binding: { noun: 'parts' },
    fromStateId,
    stateFieldId: NOTICE_FIELD,
});
function fakeClient(answer) {
    const sent = [];
    return {
        sent,
        client: {
            query: (sql) => {
                sent.push(sql.trim().split(/\s+/u).slice(0, 3).join(' '));
                const rows = answer(sql);
                return rows instanceof Error
                    ? Promise.reject(rows)
                    : Promise.resolve({ rows, rowCount: rows.length });
            },
        },
    };
}
(0, node_test_1.default)('BATCH-249A review M2: a record type with no customer decision that a slip could hold back reads nothing', async () => {
    const { customerDecisionCandidates, customerDecisionsHeldBySlip } = await import('../../packages/postgres-provider/src/line-stock-guard.js');
    const decide = {
        entityId: NOTICE_HOST,
        label: 'Approve estimate',
        purpose: {
            kind: 'decide',
            approveOperationId: 'a',
            declineOperationId: 'd',
        },
    };
    // No binding in the release, or no decide link on this record type.
    strict_1.default.deepEqual(customerDecisionCandidates({ operations: [] }, [decide], NOTICE_HOST), []);
    strict_1.default.deepEqual(customerDecisionCandidates({ operations: [] }, [{ ...decide, purpose: { kind: 'submitFiles' } }], NOTICE_HOST), []);
    strict_1.default.deepEqual(customerDecisionCandidates({ operations: [] }, [decide], 'other'), []);
    const { sent, client } = fakeClient(() => {
        throw new Error('no read is owed');
    });
    strict_1.default.deepEqual(await customerDecisionsHeldBySlip(client, noticeTarget, {}, [], NOTICE_HOST, 'r', 'c'), []);
    strict_1.default.deepEqual(sent, []);
});
(0, node_test_1.default)('BATCH-249A review M1: no notice when the record does not stand at the step the decided move leaves', async () => {
    const { customerDecisionsHeldBySlip } = await import('../../packages/postgres-provider/src/line-stock-guard.js');
    const { sent, client } = fakeClient(() => [
        { s0: 'northstar.app:state.approved' },
    ]);
    strict_1.default.deepEqual(await customerDecisionsHeldBySlip(client, noticeTarget, {}, [noticeCandidate('northstar.app:state.estimate_sent')], NOTICE_HOST, 'record', 'company'), []);
    // One read of the record's step, and no read of its slips.
    strict_1.default.equal(sent.length, 1);
    strict_1.default.match(sent[0], /^SELECT "state"::text AS/u);
});
(0, node_test_1.default)('BATCH-249A review M2: an error in the notice read leaves the page without the notice; a lost connection still fails it', async () => {
    const { noticeOrNothing } = await import('../../packages/postgres-provider/src/document-attachments.js');
    const ok = fakeClient(() => []);
    strict_1.default.deepEqual(await noticeOrNothing(ok.client, () => Promise.resolve(['n'])), ['n']);
    strict_1.default.deepEqual(ok.sent, [
        'SAVEPOINT contact_notices',
        'RELEASE SAVEPOINT contact_notices',
    ]);
    const failed = fakeClient(() => []);
    strict_1.default.deepEqual(await noticeOrNothing(failed.client, () => Promise.reject(new Error('read failed'))), []);
    strict_1.default.deepEqual(failed.sent, [
        'SAVEPOINT contact_notices',
        'ROLLBACK TO SAVEPOINT',
        'RELEASE SAVEPOINT contact_notices',
    ]);
    const lost = fakeClient((sql) => sql.startsWith('ROLLBACK') ? new Error('connection lost') : []);
    await strict_1.default.rejects(noticeOrNothing(lost.client, () => Promise.reject(new Error('read failed'))), /read failed/u);
});
(0, node_test_1.default)('BATCH-249 (249A review N1): a swallowed notice error is logged; a cancelled statement fails the page', async (t) => {
    const { noticeOrNothing } = await import('../../packages/postgres-provider/src/document-attachments.js');
    const logged = [];
    t.mock.method(console, 'error', (line) => {
        logged.push(line);
    });
    const failed = fakeClient(() => []);
    strict_1.default.deepEqual(await noticeOrNothing(failed.client, () => Promise.reject(new Error('read failed'))), []);
    strict_1.default.equal(logged.length, 1);
    strict_1.default.match(logged[0], /contact_notice_read_failed/u);
    strict_1.default.match(logged[0], /read failed/u);
    const cancelled = fakeClient(() => []);
    await strict_1.default.rejects(noticeOrNothing(cancelled.client, () => Promise.reject(Object.assign(new Error('canceling statement'), { code: '57014' }))), (error) => error.code === '57014');
    strict_1.default.deepEqual(cancelled.sent, ['SAVEPOINT contact_notices']);
    strict_1.default.equal(logged.length, 1);
});
(0, node_test_1.default)('BATCH-249A review I9: the set review titles a stock-only change by what it does and lists its stock effect', async () => {
    const { previewChangeSet } = await import('../../packages/customization/src/change-set-preview.js');
    const { changeMemberTitle, changeMemberKindEffects } = await import('../../packages/customization/src/change-member.js');
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), stock()]);
    const member = edit([{ action: 'Done', does: 'releases' }]);
    const b = applied([member], a);
    const before = (0, index_js_1.normalizeApplicationPackage)(a);
    const preview = previewChangeSet({
        members: [member],
        before: before,
        after: [b],
    });
    strict_1.default.equal(preview.members[0].title, 'Changes what actions do to held stock');
    strict_1.default.ok(preview.members[0].effects.includes('stock'));
    // A member that cannot be shown alone still lists the stock effect.
    const unshown = previewChangeSet({
        members: [member],
        before: before,
        after: [{ broken: true }],
    });
    strict_1.default.deepEqual(unshown.members[0].effects, ['stock', 'lifecycle']);
    // Meanings, and a new stage, keep their own titles.
    strict_1.default.equal(changeMemberTitle(extend([], [], { meanings: [{ action: 'Done', cancels: true }] })), 'Says what actions mean');
    strict_1.default.equal(changeMemberTitle(PAUSE), 'Adds a stage');
    strict_1.default.deepEqual(changeMemberKindEffects(PAUSE), ['lifecycle']);
    strict_1.default.deepEqual(changeMemberKindEffects(member), ['stock', 'lifecycle']);
});
