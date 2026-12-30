"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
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
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const workflows_js_1 = require("../../packages/compiler/src/workflows.js");
const line_stock_js_2 = require("../../packages/customization/src/apply/line-stock.js");
const move_meaning_js_1 = require("../../packages/customization/src/apply/move-meaning.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const line_stock_draft_js_1 = require("../../packages/customization/src/line-stock-draft.js");
const move_kind_js_1 = require("../../packages/customization/src/move-kind.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const id = (kind, local) => `${line_stock_fixture_js_1.NS}:${kind}.custom_${local}`;
const state = (local) => id('state', `repair_order_${local}`);
const move = (label) => id('operation', `repair_order_action_${label}`);
const transition = (label) => id('transition', `repair_order_${label}`);
const PARTS_USED = state('parts_used');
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
const machineOf = (a) => rows(a, 'stateMachines').find((m) => m.entity.targetId === (0, line_stock_fixture_js_1.ent)('repair_order'));
const transitionOf = (a, label) => machineOf(a).transitions.find((t) => t.label === label);
const holdOf = (a) => rows(a, 'operations').find((o) => o.operationId ===
    id('operation', 'repair_order_lines_stock_draft_take')).lineStock.host.hold;
const clean = (a) => strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(a, (0, workflows_js_1.guardableMachineIds)(a)), null);
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const compiled = (chain) => {
    const result = (0, index_js_2.compileCustomizationCandidate)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'northstar.app:package.application'),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: chain.map((c) => {
            const parsed = (0, index_js_2.parseCustomizationPatch)(c);
            strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
            return parsed.patch;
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
const compiledFrom = (authored) => {
    const result = (0, index_js_2.compileCustomizationCandidate)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'northstar.app:package.application'),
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
const lifecycle = (cancels) => [
    (0, line_stock_fixture_js_1.hostChange)(),
    {
        kind: 'extendLifecycle',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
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
    { kind: 'requireApproval', entity: (0, line_stock_fixture_js_1.ent)('repair_order'), action: 'Start' },
    { kind: 'requireApproval', entity: (0, line_stock_fixture_js_1.ent)('repair_order'), action: 'Withdraw' },
];
const HOLD = {
    on: [move('parts_used'), move('submit'), move('revive')],
    releaseOn: [move('cancel'), move('invoice')],
};
const stock = (hold = HOLD) => (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
    take: { when: 'button', inStates: [PARTS_USED] },
    hold,
    beforeApproval: {
        take: [PARTS_USED],
        hold: [move('parts_used'), move('submit')],
    },
});
const meaning = (action, cancels) => ({
    kind: 'extendLifecycle',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
    states: [],
    transitions: [],
    meanings: [{ action, cancels }],
});
(0, node_test_1.default)('the owner’s tick, never the label, stores the meaning', () => {
    const ticked = applied(lifecycle(true));
    strict_1.default.equal(transitionOf(ticked, 'Withdraw').meaning, 'cancels');
    // The fixture's "Cancel" reads like a cancellation; nobody ticked it.
    const unticked = applied(lifecycle(false));
    strict_1.default.ok((0, move_meaning_js_1.looksLikeCancellation)('Cancel'));
    strict_1.default.ok((0, move_meaning_js_1.looksLikeCancellation)('Withdraw'));
    strict_1.default.ok(!(0, move_meaning_js_1.looksLikeCancellation)('Revive'));
    for (const label of ['Cancel', 'Withdraw'])
        strict_1.default.equal(Object.hasOwn(transitionOf(unticked, label), 'meaning'), false, `${label} has no stored meaning`);
    strict_1.default.deepEqual((0, line_stock_js_1.lineStockCancellingMoves)(machineOf(unticked), rows(unticked, 'operations')), []);
    strict_1.default.deepEqual((0, line_stock_js_1.lineStockCancellingMoves)(machineOf(ticked), rows(ticked, 'operations')), [move('withdraw')]);
    // A held record whose Withdraw is not ticked keeps its hold through it
    // and a declined Withdraw may still release (the old boundary).
    const a = applied([...lifecycle(false), stock()]);
    strict_1.default.ok(!holdOf(a).releaseMoves.includes(move('withdraw')));
    strict_1.default.ok(holdOf(a).declineMoves.includes(move('withdraw')));
    clean(a);
});
(0, node_test_1.default)('a cancelling move always releases: apply adds it to the releases, and the walk, the decline and the approved moves follow', () => {
    const a = applied([...lifecycle(true), stock()]);
    const hold = holdOf(a);
    strict_1.default.deepEqual(hold.releaseMoves, [
        move('cancel'),
        move('invoice'),
        move('withdraw'),
    ]);
    // Withdrawn now holds nothing on the way in, so it is not a holding step.
    strict_1.default.ok(!hold.holdingStates.includes(state('withdrawn')));
    // A declined Withdraw never releases; a declined Start still may.
    strict_1.default.deepEqual(hold.declineMoves, [move('start')]);
    strict_1.default.deepEqual(hold.approvedMoves, [move('start')]);
    strict_1.default.deepEqual(hold.waitingStates, [state('requested')]);
    clean(a);
});
(0, node_test_1.default)('the decline rule excludes a cancelling move even when it is not passed as a release', () => {
    const a = applied(lifecycle(true));
    strict_1.default.deepEqual((0, line_stock_js_1.lineStockDeclineMoves)(machineOf(a), rows(a, 'operations'), [], [PARTS_USED]), [move('start')]);
    const b = applied(lifecycle(false));
    strict_1.default.deepEqual((0, line_stock_js_1.lineStockDeclineMoves)(machineOf(b), rows(b, 'operations'), [], [PARTS_USED]), [move('start'), move('withdraw')]);
});
(0, node_test_1.default)('compile refuses a hold whose releases leave out a cancelling move', () => {
    const a = applied([...lifecycle(true), stock()]);
    const copy = structuredClone(a);
    const hold = holdOf(copy);
    hold.releaseMoves = hold.releaseMoves.filter((m) => m !== move('withdraw'));
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
        ?.reason, line_stock_js_1.LINE_STOCK_CANCEL_KEEPS);
});
(0, node_test_1.default)('a cancelling move cannot hold, and the AI drafter is refused the same way', () => {
    strict_1.default.equal(refusal([
        ...lifecycle(true),
        stock({ ...HOLD, on: [...HOLD.on, move('withdraw')] }),
    ]), move_meaning_js_1.MOVE_KIND_SENTENCES.holdsAndCancels('Withdraw'));
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied(lifecycle(true)));
    strict_1.default.equal(target.moves.find((m) => m.id === move('withdraw')).cancels, true);
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], {
        kind: 'declareLineStock',
        lineTable: target.lines,
        item: target.items[0].id,
        quantity: target.quantities[0].id,
        location: {
            on: target.locations[0].on,
            link: target.locations[0].id,
        },
        hold: { on: [move('withdraw')] },
        takeIn: [PARTS_USED],
    }), /Choose when stock is held/u);
});
(0, node_test_1.default)('an existing move gains the kind through an ordinary change, and the hold is derived again', () => {
    const before = applied([...lifecycle(false), stock()]);
    const after = applied([meaning('Withdraw', true)], before);
    strict_1.default.equal(transitionOf(after, 'Withdraw').meaning, 'cancels');
    const hold = holdOf(after);
    strict_1.default.ok(hold.releaseMoves.includes(move('withdraw')));
    strict_1.default.deepEqual(hold.declineMoves, [move('start')]);
    // HOLD-EDIT-1 review H2: the change also remembers where records may
    // stand that a record of the new rule never reaches (one whose hold a
    // declined Withdraw released before it cancelled, at Requested).
    const { inFlight, ...derived } = hold;
    strict_1.default.deepEqual(derived, holdOf(applied([...lifecycle(true), stock()])), 'the same hold as when Withdraw was ticked from the start');
    clean(after);
    // The reviewed change says what it does to the hold and to records in flight.
    const text = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(before),
        to: (0, index_js_1.normalizeApplicationPackage)(after),
        storage: [],
    }).text;
    strict_1.default.match(text, /Withdraw now cancels the Repair order\./u);
    strict_1.default.ok(text.includes(`Withdraw now cancels the Repair order. ${move_meaning_js_1.MOVE_KIND_SENTENCES.cancels} ${move_meaning_js_1.MOVE_KIND_SENTENCES.keepsRelease}`), 'the tick card says unticking keeps the release (owner ruling 3)');
    strict_1.default.match(text, /Held stock: Withdraw now also releases the stock the record holds\. A record that holds stock now keeps it until its next move, and a record already in the step this move leads to keeps what it holds until it moves again \(nothing is released when this change is published\); declining a request for this move never releases\./u);
    // Taking it back leaves the declared release in place.
    const back = applied([meaning('Withdraw', false)], after);
    strict_1.default.equal(Object.hasOwn(transitionOf(back, 'Withdraw'), 'meaning'), false);
    strict_1.default.ok(holdOf(back).releaseMoves.includes(move('withdraw')));
    clean(back);
    // The remembered steps (asserted last, so the checks above keep their order).
    strict_1.default.deepEqual(inFlight, {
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
(0, node_test_1.default)('HAS-NOW-1: an action that leads on from a last stage is said to end the wait there', () => {
    // People clock in on this type; without that its records have nothing.
    const clocked = (authored, on = true) => {
        const made = (0, index_js_1.normalizeApplicationPackage)(authored);
        return {
            ...made,
            operations: [
                ...(made.operations ?? []),
                ...(on
                    ? [
                        {
                            operationId: id('operation', 'repair_order_clock_out'),
                            timeClock: { entityId: (0, line_stock_fixture_js_1.ent)('repair_order') },
                        },
                    ]
                    : []),
            ],
        };
    };
    const before = applied(lifecycle(false));
    const read = (after, on) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: clocked(before, on),
        to: clocked(after, on),
        storage: [],
    }).text;
    const grown = (from, to) => applied([
        {
            kind: 'extendLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
            states: [],
            transitions: [{ label: 'Open again', from, to }],
        },
    ], before);
    const said = 'Open again leads on from Invoiced, so Invoiced is no longer the end of a Repair order. An action that leads to Invoiced then no longer waits until bookings are returned, people have clocked out and other records are given back. An action marked as cancelling still waits for bookings and clocks.';
    strict_1.default.ok(read(grown('Invoiced', 'Open')).includes(said));
    strict_1.default.ok(!read(grown('Invoiced', 'Open'), false).includes('no longer waits'));
    // From a stage that other actions leave already nothing changes.
    strict_1.default.ok(!read(grown('Requested', 'Open')).includes('no longer waits'));
    // An engine leads on as well: a posting of the record, and money on it.
    const invoiced = state('invoiced');
    const engine = (more) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: clocked(before),
        to: { ...clocked(before), ...more },
        storage: [],
    }).text;
    const post = structuredClone(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).operations.find((one) => one.documentPosting));
    Object.assign(post.documentPosting.header, { entity: (0, line_stock_fixture_js_1.ent)('repair_order') });
    Object.assign(post.documentPosting.state, { from: invoiced });
    const posted = engine({
        operations: [...clocked(before).operations, post],
    });
    strict_1.default.ok(posted.includes('Post leads on from Invoiced, so Invoiced is no longer'), 'a posting that leads on from a last stage is not said');
    const { machineId } = clocked(before).stateMachines.find((one) => one.entity.targetId === (0, line_stock_fixture_js_1.ent)('repair_order'));
    strict_1.default.ok(engine({
        openItems: [
            {
                entityId: (0, line_stock_fixture_js_1.ent)('repair_order'),
                states: {
                    machineId,
                    open: state('open'),
                    partiallySettled: state('part'),
                    settled: invoiced,
                },
            },
        ],
    }).includes('Applying money or taking it back leads on from Invoiced, so Invoiced is no longer'));
});
(0, node_test_1.default)('the kind change refuses what the hold rules refuse, in plain words', () => {
    const pause = [
        (0, line_stock_fixture_js_1.hostChange)(),
        {
            kind: 'extendLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
            states: [{ label: 'Paused', role: 'attention' }],
            transitions: [
                { label: 'Pause', from: 'Parts used', to: 'Paused' },
                { label: 'Resume', from: 'Paused', to: 'Parts used' },
            ],
        },
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            take: { when: 'button', inStates: [PARTS_USED] },
            hold: {
                on: [move('parts_used')],
                releaseOn: [move('cancel'), move('invoice')],
            },
        }),
    ];
    const a = applied(pause);
    // Marking Pause as cancelling releases there; Resume then reaches Parts
    // used holding nothing, and nothing has been changed.
    // Review M3: a sentence of its own, naming the move that would have to
    // hold (HOLD-EDIT-1: and that the same change can say so).
    strict_1.default.equal(refusal([meaning('Pause', true)], a), move_meaning_js_1.MOVE_KIND_SENTENCES.cannotMarkYet('Pause', 'Parts used', ['Parts used', 'Pause', 'Resume'], ['Resume']));
    strict_1.default.match(move_meaning_js_1.MOVE_KIND_SENTENCES.cannotMarkYet('Pause', 'Parts used', ['Parts used', 'Pause', 'Resume'], ['Resume']), 
    // HOLD-EDIT-1: the advice is now one the owner can follow in the same
    // change (what each move does to held stock).
    /Resume would have to hold stock for that: say so in the same change \(what each move does to held stock\), or leave Pause unmarked\./u);
    strict_1.default.doesNotMatch(String(refusal([meaning('Pause', true)], a)), /Name a move on that way/u, 'no advice the owner cannot follow');
    strict_1.default.equal(refusal([meaning('Parts used', true)], a), move_meaning_js_1.MOVE_KIND_SENTENCES.holdsAndCancels('Parts used'));
    strict_1.default.equal(refusal([meaning('Halt', true)], a), move_meaning_js_1.MOVE_KIND_SENTENCES.noAction('Halt'));
    strict_1.default.equal(refusal([
        {
            ...meaning('Pause', true),
            states: [{ label: 'Stopped' }],
        },
    ], a), move_meaning_js_1.MOVE_KIND_SENTENCES.alone);
});
(0, node_test_1.default)('the card says what the runtime does: a cancelling move is listed and always releases', () => {
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied(lifecycle(true)));
    const card = (0, line_stock_draft_js_1.lineStockHoldSentence)(target, HOLD, [PARTS_USED]);
    strict_1.default.match(card, /It is released at Cancel, Invoice, Withdraw, and a confirmed slip takes what it holds; until then the stock stays held\. Withdraw cancels the record, so it releases the stock even when a later move can reopen it\./u);
    strict_1.default.match(card, /declining a move that releases the hold, such as one that cancels the record, keeps it/u);
    strict_1.default.doesNotMatch(card, /even one that cancels it/u);
    const [plain] = (0, line_stock_draft_js_1.lineStockTargets)(applied(lifecycle(false)));
    strict_1.default.match((0, line_stock_draft_js_1.lineStockHoldSentence)(plain, HOLD, [PARTS_USED]), /until that move is marked as cancelling the record\./u);
});
(0, node_test_1.default)('heldLinesLabel does not throw on a stored binding that does not parse', () => {
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            hold: {
                on: [move('parts_used')],
                releaseOn: [move('cancel'), move('invoice')],
            },
        }),
    ]);
    const broken = structuredClone(a);
    const take = rows(broken, 'operations').find((o) => Object.hasOwn(o, 'lineStock'));
    take.lineStock.bindingVersion = 'lineStock/v0';
    delete take.lineStock.slip;
    strict_1.default.equal((0, line_stock_js_2.heldLinesLabel)(broken, (0, line_stock_fixture_js_1.ent)('repair_order'), 'another lines table'), 'Lines');
    strict_1.default.doesNotThrow(() => (0, line_stock_draft_js_1.lineStockTargets)(broken));
});
(0, node_test_1.default)('Customize: the box on a new move, the form for existing moves, and the suggestion', () => {
    const patch = (0, customize_screen_js_1.patchFromForm)({
        kind: 'extendRecordType',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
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
    });
    const transitions = patch.transitions;
    strict_1.default.equal(transitions[0].cancels, true);
    strict_1.default.equal(Object.hasOwn(transitions[1], 'cancels'), false);
    const authored = applied(lifecycle(false));
    const targets = (0, move_kind_js_1.moveKindTargets)(authored);
    const target = targets.find((t) => t.entity === (0, line_stock_fixture_js_1.ent)('repair_order'));
    const cancel = target.moves.find((m) => m.label === 'Cancel');
    strict_1.default.deepEqual({ cancels: cancel.cancels, suggested: cancel.suggested }, { cancels: false, suggested: true });
    const html = (0, customize_screen_js_1.moveKindForms)(targets);
    strict_1.default.ok(html.includes(move_meaning_js_1.MOVE_KIND_SENTENCES.suggest('Withdraw')));
    strict_1.default.ok(!/name="cancels:Withdraw" value="1" checked/u.test(html), 'never ticked for the owner');
    const submitted = (0, customize_screen_js_1.moveKindSubmission)({
        kind: 'declareMoveKinds',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        'cancels:Withdraw': '1',
    });
    const member = (0, move_kind_js_1.draftMoveKinds)(targets, submitted.entity, submitted.cancelling);
    strict_1.default.deepEqual(member.meanings, [{ action: 'Withdraw', cancels: true }]);
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(member).status, 'parsed');
    strict_1.default.deepEqual((0, move_kind_js_1.moveKindSentences)(target, member.meanings), [
        `Withdraw cancels the Repair order. ${move_meaning_js_1.MOVE_KIND_SENTENCES.cancels} ${move_meaning_js_1.MOVE_KIND_SENTENCES.keepsRelease} ${move_meaning_js_1.MOVE_KIND_SENTENCES.alreadyCancelled}`,
        move_meaning_js_1.MOVE_KIND_SENTENCES.suggest('Cancel'),
    ]);
    strict_1.default.throws(() => (0, move_kind_js_1.draftMoveKinds)(targets, (0, line_stock_fixture_js_1.ent)('repair_order'), []), /Tick or untick a move/u);
});
(0, node_test_1.default)('compile accepts a lifecycle with a cancelling move and its re-derived hold', () => {
    strict_1.default.equal(compiled([...lifecycle(false), stock(), meaning('Withdraw', true)]), 'compiled');
});
(0, node_test_1.default)('a move without a meaning keeps its bytes', () => {
    const a = applied(lifecycle(false));
    for (const t of machineOf(a).transitions)
        if (t.label !== 'Withdraw')
            strict_1.default.equal(Object.hasOwn(t, 'meaning'), false);
    strict_1.default.equal(transition('withdraw'), transitionOf(a, 'Withdraw').transitionId);
});
const voidTicked = {
    kind: 'extendLifecycle',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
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
const holdOnly = () => (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { hold: HOLD });
(0, node_test_1.default)('review M1: a new action ticked as cancelling on a type that holds stock joins the releases, so apply and compile agree', () => {
    const before = applied([...noApproval(), holdOnly()]);
    clean(before);
    const after = applied([voidTicked], before);
    strict_1.default.equal(transitionOf(after, 'Void').meaning, 'cancels');
    const hold = holdOf(after);
    strict_1.default.ok(hold.releaseMoves.includes(move('void')));
    strict_1.default.ok(!(hold.declineMoves ?? []).includes(move('void')));
    clean(after);
    strict_1.default.equal(compiled([...noApproval(), holdOnly(), voidTicked]), 'compiled');
});
const lineLifecycle = (cancels) => ({
    kind: 'declareLifecycle',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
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
(0, node_test_1.default)('review M2: a line table’s own move cannot be marked as cancelling, in apply and compile, and the form leaves line tables out', () => {
    const said = move_meaning_js_1.MOVE_KIND_SENTENCES.lineTable('Lines');
    strict_1.default.equal(refusal([(0, line_stock_fixture_js_1.hostChange)(), lineLifecycle(true)]), said);
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), lineLifecycle(false)]);
    strict_1.default.equal(refusal([
        {
            kind: 'extendLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
            states: [],
            transitions: [],
            meanings: [{ action: 'Drop', cancels: true }],
        },
    ], a), said);
    strict_1.default.equal(refusal([
        {
            kind: 'extendLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
            states: [],
            transitions: [
                { label: 'Scrap', from: 'Open', to: 'Dropped', cancels: true },
            ],
        },
    ], a), said);
    strict_1.default.ok(!(0, move_kind_js_1.moveKindTargets)(a).some((t) => t.entity === (0, line_stock_fixture_js_1.ent)('repair_order_lines')));
    strict_1.default.ok((0, move_kind_js_1.moveKindTargets)(a).some((t) => t.entity === (0, line_stock_fixture_js_1.ent)('repair_order')));
    // Compile refuses a stored mark on a line's move by name, however written.
    const marked = structuredClone(a);
    const lineMachine = rows(marked, 'stateMachines').find((m) => m.entity.targetId === (0, line_stock_fixture_js_1.ent)('repair_order_lines'));
    const drop = lineMachine.transitions[0];
    drop.meaning = 'cancels';
    strict_1.default.deepEqual((0, line_stock_js_1.moveMeaningProblem)(marked), {
        subject: String(drop.transitionId),
        rule: line_stock_js_1.MOVE_MEANING_LINE_TABLE,
    });
    strict_1.default.equal((0, line_stock_js_1.moveMeaningProblem)(a), null);
    strict_1.default.match(compiledFrom(marked), /transition\.meaning\.lineTable/u);
    strict_1.default.equal(compiledFrom(a), 'compiled');
});
(0, node_test_1.default)('review L3: a form opened before another change marked a move leaves that move alone', () => {
    const marked = applied([...lifecycle(true)]);
    const targets = (0, move_kind_js_1.moveKindTargets)(marked);
    // Shown unticked (stale), posted unticked: nothing to change.
    strict_1.default.throws(() => (0, move_kind_js_1.draftMoveKinds)(targets, (0, line_stock_fixture_js_1.ent)('repair_order'), [], []), /Tick or untick a move/u);
    // Shown ticked, posted unticked: the owner took it back.
    strict_1.default.deepEqual((0, move_kind_js_1.draftMoveKinds)(targets, (0, line_stock_fixture_js_1.ent)('repair_order'), [], ['Withdraw']).meanings, [{ action: 'Withdraw', cancels: false }]);
    const html = (0, customize_screen_js_1.moveKindForms)(targets);
    strict_1.default.ok(html.includes('name="shown:Withdraw" value="1"'));
    strict_1.default.deepEqual((0, customize_screen_js_1.moveKindSubmission)({
        kind: 'declareMoveKinds',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        'shown:Withdraw': '1',
    }).shownTicked, ['Withdraw']);
});
(0, node_test_1.default)('the owner’s tick, never the label, stores the meaning on an added action too', () => {
    const a = applied([
        ...lifecycle(false),
        {
            kind: 'extendLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
            states: [],
            transitions: [{ label: 'Void', from: 'Requested', to: 'Withdrawn' }],
        },
    ]);
    strict_1.default.equal(Object.hasOwn(transitionOf(a, 'Void'), 'meaning'), false, 'Void has no stored meaning');
});
