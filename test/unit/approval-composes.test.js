"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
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
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const workflows_js_1 = require("../../packages/compiler/src/workflows.js");
const line_stock_js_2 = require("../../packages/customization/src/apply/line-stock.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_draft_js_1 = require("../../packages/customization/src/line-stock-draft.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const id = (kind, local) => `${line_stock_fixture_js_1.NS}:${kind}.custom_${local}`;
const state = (local) => id('state', `repair_order_${local}`);
const move = (label) => id('operation', `repair_order_action_${label}`);
const PARTS_USED = state('parts_used');
const DONE = state('done');
const APPROVE = {
    kind: 'requireApproval',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
    action: 'Parts used',
};
const TAKE_IN = { take: { when: 'button', inStates: [PARTS_USED, DONE] } };
/** The host's moves into a step no move leaves (Cancelled, Invoiced). */
const ENDS = [move('cancel'), move('invoice')];
function applied(chain) {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
const refusal = (chain) => {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain);
    return result.status === 'refused'
        ? `${result.code}: ${result.message}`
        : result.status;
};
const rows = (a, key) => (a[key] ?? []);
const takeOf = (a, local = 'repair_order_lines_stock_draft_take') => rows(a, 'operations').find((o) => o.operationId === id('operation', local));
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const compiled = (chain) => {
    const result = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: chain.map((c) => {
            const parsed = (0, index_js_1.parseCustomizationPatch)(c);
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
    // HOLD-EDIT-1: an apply refusal is its own answer, never 'compiled'.
    return result.status === 'rejected'
        ? JSON.stringify(result.diagnostics)
        : result.status === 'compiled'
            ? 'compiled'
            : `refused: ${JSON.stringify(result)}`;
};
/** Compile a hand-built authored definition as the base, with no change. */
const compiledFrom = (authored) => {
    const result = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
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
        : result.status;
};
/**
 * HOLD-EDIT-1: `change` applied after `declared` with the binding as it was
 * declared (not derived again), as anything but apply could write it.
 */
const staleCandidate = (declared, change) => {
    const a = applied(declared);
    const take = takeOf(a);
    const binding = take.lineStock;
    delete take.lineStock;
    const result = (0, line_stock_fixture_js_1.applyChain)([change], a);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    const b = result.authored;
    takeOf(b).lineStock = binding;
    return b;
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
            entity: (0, line_stock_fixture_js_1.ent)('customer_return'),
            label: 'Return to',
            target: `${line_stock_fixture_js_1.NS}:entity.location`,
        },
        {
            kind: 'addLineTable',
            entity: (0, line_stock_fixture_js_1.ent)('customer_return'),
            label: 'Lines',
            fields: [
                { label: 'Description', type: 'text' },
                { label: 'Quantity', type: 'decimal', scale: 3 },
            ],
        },
        {
            kind: 'addLink',
            entity: (0, line_stock_fixture_js_1.ent)('customer_return_lines'),
            label: 'Item',
            target: `${line_stock_fixture_js_1.NS}:entity.item`,
        },
        {
            kind: 'declareLifecycle',
            entity: (0, line_stock_fixture_js_1.ent)('customer_return'),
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
            entity: (0, line_stock_fixture_js_1.ent)('customer_return'),
            action: 'Approve',
        },
    ],
};
const returnStock = {
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType: (0, line_stock_fixture_js_1.ent)('customer_return'),
    lines: (0, line_stock_fixture_js_1.rel)('customer_return_lines_parent'),
    noun: 'goods',
    item: (0, line_stock_fixture_js_1.rel)('customer_return_lines_item'),
    quantity: (0, line_stock_fixture_js_1.fld)('customer_return_lines_quantity'),
    location: { on: 'header', link: (0, line_stock_fixture_js_1.rel)('customer_return_return_to') },
    take: {
        when: 'button',
        inStates: [id('state', 'customer_return_approved')],
    },
    costing: 'quantityOnly',
};
(0, node_test_1.default)('two owner-built records with a staff approval take stock and compile, in either order', () => {
    // The repair order: approval first, then stock with take states and a hold.
    const first = [
        (0, line_stock_fixture_js_1.hostChange)(),
        APPROVE,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...TAKE_IN, hold: { on: [move('parts_used')], releaseOn: ENDS } }),
    ];
    const a = applied(first);
    strict_1.default.deepEqual(takeOf(a).lineStock.host.takeIn, {
        field: `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_repair_order`,
        states: [PARTS_USED, DONE],
        // Every move that ends outside Parts used / Done, reopen excepted
        // (Reopen already refuses while a slip waits).
        leaveMoves: [move('cancel'), move('invoice')].sort(),
    });
    // Both take steps are reached only through the approval, and the hold is
    // on the approved move: nothing runs before the approval.
    strict_1.default.deepEqual(takeOf(a).lineStock.host.beforeApproval, {
        takeStates: [],
        holdMoves: [],
    });
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(a, (0, workflows_js_1.guardableMachineIds)(a)), null);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, without_line_numbers_js_1.withoutLineNumbers)(a)).includes(line_stock_js_1.LINE_STOCK_TAKE_IN_OPERATION_READER));
    strict_1.default.equal(compiled(first), 'compiled');
    // Stock first (with take steps the approval will gate), then the
    // approval: the same composition compiles, because the recomputed fact
    // (nothing before the approval) matches the empty list stored.
    strict_1.default.equal(compiled([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, TAKE_IN),
        APPROVE,
    ]), 'compiled');
    // The customer return: a second, unrelated owner-built record.
    strict_1.default.equal(compiled([customerReturn, returnStock]), 'compiled');
    // Without an approval and without take states the binding carries
    // neither and asks for no new rung.
    const plain = applied([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' })]);
    strict_1.default.equal(takeOf(plain).lineStock.host.takeIn, undefined);
    strict_1.default.equal(takeOf(plain).lineStock.host.beforeApproval, undefined);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(plain).includes(line_stock_js_1.LINE_STOCK_TAKE_IN_OPERATION_READER));
});
// ---- review fixes: the approval gates every take step and hold move
const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
/** Open -> Done without an approval ("Close without parts"). */
const CLOSE = {
    kind: 'extendLifecycle',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
    states: [],
    transitions: [{ label: 'Close without parts', from: 'Open', to: 'Done' }],
};
(0, node_test_1.default)('defect 2: approval plus stock with no take steps is refused, in either order', () => {
    // Approval first: apply asks for the steps.
    strict_1.default.equal(refusal([(0, line_stock_fixture_js_1.hostChange)(), APPROVE, (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' })]), code + line_stock_js_2.LINE_STOCK_SENTENCES.approvalSteps('Repair order'));
    // Stock first, approval later: compile refuses (Take would work in Open).
    strict_1.default.match(compiled([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }), APPROVE]), /lineStock\.approval/u);
    // An owner who wants Take at every step says so, step by step.
    const everywhere = [
        (0, line_stock_fixture_js_1.hostChange)(),
        APPROVE,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            take: {
                when: 'button',
                inStates: [state('open'), PARTS_USED, DONE],
            },
            beforeApproval: { take: [state('open')] },
        }),
    ];
    strict_1.default.deepEqual(takeOf(applied(everywhere)).lineStock.host.beforeApproval, {
        takeStates: [state('open')],
        holdMoves: [],
    });
    strict_1.default.equal(compiled(everywhere), 'compiled');
});
(0, node_test_1.default)('defect 1 scenario A: a second way into a take step without the approval is named, not hidden', () => {
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), CLOSE, APPROVE];
    // Done is now reachable from Open without the approval.
    strict_1.default.equal(refusal([...chain, (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, TAKE_IN)]), code +
        line_stock_js_2.LINE_STOCK_SENTENCES.takeBeforeApproval('Done', 'Close without parts'));
    const host = applied(chain);
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(host);
    strict_1.default.ok(target);
    const marked = Object.fromEntries(target.states.map((st) => [st.id, st.approved]));
    strict_1.default.equal(marked[PARTS_USED], true);
    strict_1.default.equal(marked[DONE], false, 'Done is not marked "(after approval)"');
    strict_1.default.doesNotMatch((0, customize_screen_js_1.lineStockTakeInChoices)(target), /Done \(after approval\)/u);
    // The owner allows it by name: accepted, and the sentence says so.
    const allowed = (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...TAKE_IN, beforeApproval: { take: [DONE] } });
    strict_1.default.deepEqual(takeOf(applied([...chain, allowed])).lineStock.host.beforeApproval, { takeStates: [DONE], holdMoves: [] });
    const sentence = (0, line_stock_draft_js_1.lineStockTakeInSentence)(target, [PARTS_USED, DONE]);
    strict_1.default.match(sentence, /Stock can be taken before approval on step Done\./u);
    strict_1.default.doesNotMatch(sentence, /nothing is taken/u);
});
(0, node_test_1.default)('defect 1 scenario B: the starting state is never "after approval", even when its only way in needs one', () => {
    const chain = [
        (0, line_stock_fixture_js_1.hostChange)(),
        APPROVE,
        { kind: 'requireApproval', entity: (0, line_stock_fixture_js_1.ent)('repair_order'), action: 'Reopen' },
    ];
    const host = applied(chain);
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(host);
    strict_1.default.ok(target);
    const open = target.states.find((st) => st.id === state('open'));
    strict_1.default.equal(open.approved, false);
    strict_1.default.equal(refusal([
        ...chain,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { take: { when: 'button', inStates: [state('open'), PARTS_USED] } }),
    ]), code + line_stock_js_2.LINE_STOCK_SENTENCES.takeBeforeApproval('Open', null));
});
(0, node_test_1.default)('defect 1 scenario C: a later change that opens a way around the approval, or takes it off, fails compile', () => {
    const declared = [
        (0, line_stock_fixture_js_1.hostChange)(),
        APPROVE,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, TAKE_IN),
    ];
    strict_1.default.equal(compiled(declared), 'compiled');
    // A later move from Open into Done, with no approval. HOLD-EDIT-1: apply
    // derives the binding again and refuses the change in plain words; a
    // binding not derived again still fails compile.
    strict_1.default.equal(refusal([...declared, CLOSE]), code +
        line_stock_js_2.LINE_STOCK_SENTENCES.takeBeforeApproval('Done', 'Close without parts'));
    strict_1.default.match(compiledFrom(staleCandidate(declared, CLOSE)), /lineStock\.approval/u);
    // The approval taken off later.
    strict_1.default.match(compiled([...declared, { ...APPROVE, required: false }]), /lineStock\.approval/u);
    // The declaration check alone, on the stale candidate.
    const a = staleCandidate(declared, CLOSE);
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(a, (0, workflows_js_1.guardableMachineIds)(a))?.reason, 'lineStock.approval');
});
// ---- review round 4 (orchestrator change of approach): three plain rules
// A. Declared, not guessed: the owner's change names the moves that hold
//    and the moves that release; nothing else places or releases a hold,
//    except rule C.
// B. One compile-time invariant, by graph search over the lifecycle,
//    refused at draft with a sentence naming the way: (i) every way to a
//    take step passes a hold move after its last release move; (ii) every
//    hold move that can run before the approval is behind it or named in
//    beforeApproval; (iii) every move that ends the record releases.
// C. Run time reads the record (PostgreSQL suite): a decline releases this
//    record's live hold at its waiting step; a later approved move holds
//    again only for a record whose own hold a decline released.
const extend = (states, transitions) => ({
    kind: 'extendLifecycle',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
    states: states.map((st) => ({ role: 'inProgress', ...st })),
    transitions,
});
const holdOf = (a) => takeOf(a).lineStock.host.hold;
const unheld = (step, way) => code + line_stock_js_2.LINE_STOCK_SENTENCES.holdUnheldTake(step, way);
const clean = (a) => strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(a, (0, workflows_js_1.guardableMachineIds)(a)), null);
(0, node_test_1.default)('rule B(ii): hold moves run after the approval unless allowed by name', () => {
    const submit = extend([{ label: 'Requested' }, { label: 'Rejected', role: 'blocked' }], [
        { label: 'Submit', from: 'Open', to: 'Requested' },
        { label: 'Reject', from: 'Requested', to: 'Rejected' },
    ]);
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), submit, APPROVE];
    // Rejected has no way out: Reject ends the record and is a release.
    const releaseOn = [...ENDS, move('reject')];
    const holdOnSubmit = {
        ...TAKE_IN,
        hold: { on: [move('submit'), move('parts_used')], releaseOn },
    };
    strict_1.default.equal(refusal([...chain, (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, holdOnSubmit)]), code + line_stock_js_2.LINE_STOCK_SENTENCES.holdBeforeApproval('Submit'));
    // Naming a gated move as "before the approval" is refused too: the
    // sentence would be false.
    strict_1.default.equal(refusal([
        ...chain,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            ...TAKE_IN,
            hold: { on: [move('parts_used')], releaseOn },
            beforeApproval: { hold: [move('parts_used')] },
        }),
    ]), code + line_stock_js_2.LINE_STOCK_SENTENCES.notBeforeApproval('The hold on Parts used'));
    const allowed = [
        ...chain,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...holdOnSubmit, beforeApproval: { hold: [move('submit')] } }),
    ];
    const host = takeOf(applied(allowed)).lineStock.host;
    strict_1.default.deepEqual(host.beforeApproval, {
        takeStates: [],
        holdMoves: [move('submit')],
    });
    strict_1.default.equal(compiled(allowed), 'compiled');
    // No approval on the lifecycle: "before the approval" is refused.
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...TAKE_IN, beforeApproval: { take: [DONE] } }),
    ]), code + line_stock_js_2.LINE_STOCK_SENTENCES.noApproval('Repair order'));
});
(0, node_test_1.default)('rule A: the binding stores exactly the declared moves; a move between two steps keeps the hold unless declared (rulings d and a shape)', () => {
    const shape = extend([
        { label: 'Requested' },
        { label: 'Under review' },
        { label: 'Rejected', role: 'blocked' },
    ], [
        { label: 'Submit', from: 'Open', to: 'Requested' },
        { label: 'Review', from: 'Requested', to: 'Under review' },
        { label: 'Reject', from: 'Under review', to: 'Rejected' },
        { label: 'Resubmit', from: 'Rejected', to: 'Requested' },
    ]);
    const releaseOn = [...ENDS, move('reject')];
    const member = (on, before) => (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
        ...TAKE_IN,
        hold: { on, releaseOn },
        beforeApproval: { hold: before },
    });
    // Resubmit declared as a hold move runs before the approval: named or
    // refused (rule B(ii)); it never holds unless declared (rule A).
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        shape,
        APPROVE,
        member([move('submit'), move('resubmit'), move('parts_used')], [move('submit')]),
    ]), code + line_stock_js_2.LINE_STOCK_SENTENCES.holdBeforeApproval('Resubmit'));
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        shape,
        APPROVE,
        member([move('submit'), move('parts_used')], [move('submit')]),
    ]);
    // Review and Resubmit are neither: Review keeps whatever the record holds,
    // Resubmit holds nothing. Only the take steps hold on every way in (a
    // resubmitted record waits at Requested holding nothing).
    strict_1.default.deepEqual(holdOf(a), {
        placeMoves: [move('submit'), move('parts_used')],
        releaseMoves: releaseOn,
        holdingStates: [DONE, PARTS_USED],
        // The only move needing an approval leaves Open (held there after
        // Reopen, which is not a release).
        waitingStates: [state('open')],
        declineMoves: [move('parts_used')],
    });
    clean(a);
    // A drifted derived list, or a release list missing a move that ends the
    // record, fails the declaration check.
    for (const drift of [
        (h) => {
            h.holdingStates = [PARTS_USED];
        },
        (h) => {
            h.waitingStates = [state('open'), state('requested')];
        },
        (h) => {
            h.approvedMoves = [move('resubmit')];
        },
        (h) => {
            h.releaseMoves = [move('cancel'), move('reject')];
        },
    ]) {
        const copy = structuredClone(a);
        drift(holdOf(copy));
        strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
            ?.reason, 'lineStock.hold');
    }
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied([(0, line_stock_fixture_js_1.hostChange)(), shape, APPROVE]));
    strict_1.default.match((0, line_stock_draft_js_1.lineStockTakeInSentence)(target, [PARTS_USED, DONE], [move('submit')]), /Every way into those steps passes a move that holds after the last move that releases\. Stock can be held before approval on move Submit\./u);
    // Only the moves into a step no move leaves are marked as ending.
    strict_1.default.deepEqual(target.moves
        .filter((m) => m.ends)
        .map((m) => m.id)
        .sort(), ENDS);
    // The card lists both declared lists by label, and says nothing else
    // holds or releases.
    strict_1.default.match((0, line_stock_draft_js_1.lineStockHoldSentence)(target, { on: [move('submit'), move('parts_used')], releaseOn }, [PARTS_USED, DONE]), /held at Submit, Parts used,.*It is released at Cancel, Invoice, Reject, .*No other move holds or releases it, except as a declined approval does below;/u);
});
(0, node_test_1.default)('rule B(i): a Reopen out of a released step into a take step must hold; refused naming the way (ruling a shape)', () => {
    const restart = extend([], [{ label: 'Restart', from: 'Cancelled', to: 'Parts used' }]);
    // Cancelled now has a way out, so only Invoice ends the record.
    const releaseOn = [move('cancel'), move('invoice')];
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        restart,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...TAKE_IN, hold: { on: [move('parts_used')], releaseOn } }),
    ]), unheld('Parts used', ['Cancel', 'Restart']));
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        restart,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            ...TAKE_IN,
            hold: { on: [move('parts_used'), move('restart')], releaseOn },
        }),
    ]);
    strict_1.default.deepEqual(holdOf(a).placeMoves, [move('parts_used'), move('restart')]);
    strict_1.default.deepEqual(holdOf(a).releaseMoves, releaseOn);
    clean(a);
    // A later lifecycle change that opens such a way: HOLD-EDIT-1, apply
    // refuses it naming the way (the owner can say in the same change that
    // Restart holds); a binding not derived again fails compile with
    // lineStock.hold.
    const heldAtPartsUsed = [
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...TAKE_IN, hold: { on: [move('parts_used')], releaseOn } }),
    ];
    strict_1.default.equal(refusal([...heldAtPartsUsed, restart]), unheld('Parts used', ['Cancel', 'Restart']));
    strict_1.default.match(compiledFrom(staleCandidate(heldAtPartsUsed, restart)), /lineStock\.hold/u);
    // The declaration check alone, on a binding whose Restart hold is dropped.
    const copy = structuredClone(a);
    holdOf(copy).placeMoves = [move('parts_used')];
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
        ?.reason, 'lineStock.hold');
    // Rule B(i) alone: take steps widened to Open (leave moves recomputed to
    // match) change no derived hold list, but Open is reached holding nothing.
    const widened = structuredClone(a);
    Object.assign(takeOf(widened).lineStock.host.takeIn, {
        states: [state('open'), PARTS_USED, DONE],
        leaveMoves: [move('cancel'), move('invoice')],
    });
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(widened, (0, workflows_js_1.guardableMachineIds)(widened))
        ?.reason, 'lineStock.hold');
});
(0, node_test_1.default)('review round 3 item 1 shape (Send back, Reject, Resubmit): served with the hold on Approve; Resubmit holds only when declared and named', () => {
    const lifecycle = (resubmit) => extend([
        { label: 'Requested' },
        { label: 'Approved' },
        { label: 'Rejected', role: 'blocked' },
    ], [
        { label: 'Submit', from: 'Open', to: 'Requested' },
        { label: 'Approve', from: 'Requested', to: 'Approved' },
        { label: 'Finish', from: 'Approved', to: 'Done' },
        { label: 'Send back', from: 'Approved', to: 'Requested' },
        { label: 'Reject', from: 'Requested', to: 'Rejected' },
        ...(resubmit
            ? [{ label: 'Resubmit', from: 'Rejected', to: 'Requested' }]
            : []),
    ]);
    const approve = {
        kind: 'requireApproval',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        action: 'Approve',
    };
    const member = (hold, extra = {}) => (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
        take: { when: 'button', inStates: [state('approved')] },
        hold,
        ...extra,
    });
    // Without Resubmit, Rejected ends the record: Reject must release.
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        lifecycle(false),
        approve,
        member({ on: [move('approve')], releaseOn: ENDS }),
    ]), code + line_stock_js_2.LINE_STOCK_SENTENCES.holdEnding('Repair order', ['Reject']));
    const cleanShape = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        lifecycle(false),
        approve,
        member({ on: [move('approve')], releaseOn: [...ENDS, move('reject')] }),
    ]);
    strict_1.default.deepEqual(takeOf(cleanShape).lineStock.host.beforeApproval, {
        takeStates: [],
        holdMoves: [],
    });
    // With Resubmit: served as declared. Nothing holds before the approval and
    // Resubmit holds nothing (it is not declared); the binding has no move
    // that holds other than Approve.
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), lifecycle(true), approve];
    const served = applied([
        ...chain,
        member({ on: [move('approve')], releaseOn: [...ENDS, move('reject')] }),
    ]);
    const host = takeOf(served).lineStock.host;
    strict_1.default.deepEqual(host.hold, {
        placeMoves: [move('approve')],
        releaseMoves: [...ENDS, move('reject')],
        holdingStates: [state('approved')],
        waitingStates: [state('requested')],
        declineMoves: [move('approve')],
    });
    strict_1.default.deepEqual(host.beforeApproval, { takeStates: [], holdMoves: [] });
    clean(served);
    // Declared as a hold move, Resubmit runs before the approval: refused
    // until named, then stored and said.
    strict_1.default.equal(refusal([
        ...chain,
        member({
            on: [move('approve'), move('resubmit')],
            releaseOn: [...ENDS, move('reject')],
        }),
    ]), code + line_stock_js_2.LINE_STOCK_SENTENCES.holdBeforeApproval('Resubmit'));
    const namedMember = member({
        on: [move('approve'), move('resubmit')],
        releaseOn: [...ENDS, move('reject')],
    }, { beforeApproval: { hold: [move('resubmit')] } });
    const named = applied([...chain, namedMember]);
    strict_1.default.deepEqual(takeOf(named).lineStock.host.beforeApproval, {
        takeStates: [],
        holdMoves: [move('resubmit')],
    });
    strict_1.default.equal(compiled([...chain, namedMember]), 'compiled');
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied(chain));
    strict_1.default.match((0, line_stock_draft_js_1.lineStockTakeInSentence)(target, [state('approved')], [move('approve'), move('resubmit')], [move('resubmit')]), /Stock can be held before approval on move Resubmit\./u);
    // The compile check refuses the binding without the exemption.
    const copy = structuredClone(named);
    takeOf(copy).lineStock.host.beforeApproval.holdMoves = [];
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
        ?.reason, 'lineStock.approval');
});
(0, node_test_1.default)('review round 3 item 2 shape (Cancel from the first step, Revive deeper): refused naming the way, served when Revive holds', () => {
    const shape = extend([{ label: 'Quoted' }, { label: 'Confirmed' }], [
        { label: 'Quote', from: 'Open', to: 'Quoted' },
        { label: 'Confirm', from: 'Quoted', to: 'Confirmed' },
        { label: 'Drop', from: 'Quoted', to: 'Cancelled' },
        { label: 'Withdraw', from: 'Confirmed', to: 'Cancelled' },
        { label: 'Revive', from: 'Cancelled', to: 'Confirmed' },
        { label: 'Ship', from: 'Confirmed', to: 'Done' },
    ]);
    const releaseOn = [
        move('cancel'),
        move('drop'),
        move('invoice'),
        move('withdraw'),
    ];
    const take = { take: { when: 'button', inStates: [state('confirmed')] } };
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        shape,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...take, hold: { on: [move('confirm')], releaseOn } }),
    ]), unheld('Confirmed', ['Cancel', 'Revive']));
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        shape,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...take, hold: { on: [move('confirm'), move('revive')], releaseOn } }),
    ]);
    strict_1.default.deepEqual(holdOf(a).releaseMoves, releaseOn);
    strict_1.default.deepEqual(holdOf(a).placeMoves, [move('confirm'), move('revive')]);
    clean(a);
});
(0, node_test_1.default)('review round 4 item 2 shape (two branches merge, Reopen into the first): nothing releases unless declared; refused naming the way, served when the Reopen holds', () => {
    const shape = extend([
        { label: 'Diagnosed' },
        { label: 'Quoted' },
        { label: 'Warranty' },
        { label: 'In repair' },
    ], [
        { label: 'Diagnose', from: 'Open', to: 'Diagnosed' },
        { label: 'Quote', from: 'Diagnosed', to: 'Quoted' },
        { label: 'Cover', from: 'Diagnosed', to: 'Warranty' },
        { label: 'Repair quoted', from: 'Quoted', to: 'In repair' },
        { label: 'Repair covered', from: 'Warranty', to: 'In repair' },
        { label: 'Finish', from: 'In repair', to: 'Done' },
        { label: 'Abandon', from: 'In repair', to: 'Cancelled' },
        { label: 'Rediagnose', from: 'Cancelled', to: 'Diagnosed' },
    ]);
    const take = { take: { when: 'button', inStates: [state('in_repair')] } };
    const releaseOn = [move('abandon'), move('cancel'), move('invoice')];
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        shape,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...take, hold: { on: [move('diagnose')], releaseOn } }),
    ]), unheld('In repair', ['Cancel', 'Rediagnose', 'Quote', 'Repair quoted']));
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        shape,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            ...take,
            hold: { on: [move('diagnose'), move('rediagnose')], releaseOn },
        }),
    ]);
    // Quote and Cover are not releases: In repair holds on every way in.
    strict_1.default.deepEqual(holdOf(a).releaseMoves, releaseOn);
    strict_1.default.ok(holdOf(a).holdingStates.includes(state('in_repair')));
    strict_1.default.ok(holdOf(a).holdingStates.includes(state('quoted')));
    clean(a);
});
(0, node_test_1.default)('rule B(i): Pause released and Resume not declared is refused naming the way; Resume declared holds (ruling 5 shape)', () => {
    const pause = extend([{ label: 'Paused', role: 'attention' }], [
        { label: 'Pause', from: 'Parts used', to: 'Paused' },
        { label: 'Resume', from: 'Paused', to: 'Parts used' },
    ]);
    const releaseOn = [...ENDS, move('pause')];
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        pause,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...TAKE_IN, hold: { on: [move('parts_used')], releaseOn } }),
    ]), unheld('Parts used', ['Parts used', 'Pause', 'Resume']));
    const hold = { on: [move('parts_used'), move('resume')], releaseOn };
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        pause,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...TAKE_IN, hold }),
    ]);
    strict_1.default.deepEqual(holdOf(a).placeMoves, hold.on);
    clean(a);
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied([(0, line_stock_fixture_js_1.hostChange)(), pause]));
    strict_1.default.match((0, line_stock_draft_js_1.lineStockHoldSentence)(target, hold, [PARTS_USED, DONE]), /held at Parts used, Resume,.*released at Cancel, Invoice, Pause,/u);
});
(0, node_test_1.default)('rule C facts: a decline releases only at a step before the approval from which no take step is reached without one; the approved moves are the undeclared ones (ruling 3 shape)', () => {
    const shape = extend([
        { label: 'Requested' },
        { label: 'Rejected', role: 'blocked' },
        { label: 'Checked' },
    ], [
        { label: 'Submit', from: 'Open', to: 'Requested' },
        { label: 'Reject', from: 'Requested', to: 'Rejected' },
        { label: 'Start', from: 'Requested', to: 'Parts used' },
        { label: 'Check', from: 'Parts used', to: 'Checked' },
        { label: 'Finish', from: 'Checked', to: 'Done' },
    ]);
    const chain = [
        (0, line_stock_fixture_js_1.hostChange)(),
        shape,
        APPROVE,
        { kind: 'requireApproval', entity: (0, line_stock_fixture_js_1.ent)('repair_order'), action: 'Start' },
        { kind: 'requireApproval', entity: (0, line_stock_fixture_js_1.ent)('repair_order'), action: 'Finish' },
    ];
    const member = (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
        ...TAKE_IN,
        hold: {
            on: [move('submit'), move('parts_used')],
            releaseOn: [...ENDS, move('reject')],
        },
        beforeApproval: { hold: [move('submit')] },
    });
    const a = applied([...chain, member]);
    // Start and Finish need an approval and are not declared: they hold again
    // only for a record whose own hold a decline released (run time).
    strict_1.default.deepEqual(holdOf(a).approvedMoves, [move('finish'), move('start')]);
    // Open (after Reopen, which keeps the hold) and Requested wait for an
    // approval; Checked is past it: a declined Finish keeps the hold.
    strict_1.default.deepEqual(holdOf(a).waitingStates, [
        state('open'),
        state('requested'),
    ]);
    // All three lead to a take step; the waiting step alone excludes Finish.
    strict_1.default.deepEqual(holdOf(a).declineMoves, [
        move('finish'),
        move('parts_used'),
        move('start'),
    ]);
    clean(a);
    const copy = structuredClone(a);
    holdOf(copy).waitingStates = [
        state('open'),
        state('requested'),
        state('checked'),
    ];
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
        ?.reason, 'lineStock.hold');
    // Review round 4 item 7: a step from which a take step allowed before the
    // approval is reached without one is not a waiting step, so a decline
    // there keeps the hold (nothing would hold it again before the take):
    // Requested reaches Done by Shortcut, Open by Submit then Shortcut.
    const shortcut = applied([
        ...chain,
        extend([], [{ label: 'Shortcut', from: 'Requested', to: 'Done' }]),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            ...TAKE_IN,
            hold: {
                on: [move('submit'), move('parts_used')],
                releaseOn: [...ENDS, move('reject')],
            },
            beforeApproval: { hold: [move('submit')], take: [DONE] },
        }),
    ]);
    strict_1.default.equal(holdOf(shortcut).waitingStates, undefined);
    clean(shortcut);
});
(0, node_test_1.default)('review round 5 ruling 3: only a declined move that leads toward a take step releases; a declined Cancel with a way back, or a move that only comes back, keeps the hold', () => {
    const approve = (action) => ({
        kind: 'requireApproval',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        action,
    });
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        extend([{ label: 'Requested' }, { label: 'Stopped' }, { label: 'Parked' }], [
            { label: 'Submit', from: 'Open', to: 'Requested' },
            { label: 'Start', from: 'Requested', to: 'Parts used' },
            { label: 'Cancel request', from: 'Requested', to: 'Stopped' },
            { label: 'Restore', from: 'Stopped', to: 'Parts used' },
            { label: 'Park', from: 'Requested', to: 'Parked' },
            { label: 'Unpark', from: 'Parked', to: 'Requested' },
        ]),
        APPROVE,
        approve('Start'),
        approve('Cancel request'),
        approve('Park'),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            take: { when: 'button', inStates: [PARTS_USED] },
            hold: {
                on: [
                    move('submit'),
                    move('parts_used'),
                    move('start'),
                    move('restore'),
                ],
                releaseOn: [...ENDS, move('cancel_request')],
            },
            beforeApproval: { hold: [move('submit')] },
        }),
    ]);
    // Cancel request reaches Parts used again through Restore, but it is a
    // declared release; Park only leads back to the step it left.
    strict_1.default.deepEqual(holdOf(a).declineMoves, [move('parts_used'), move('start')]);
    // A binding that also releases on a declined Cancel fails the compile check.
    const copy = structuredClone(a);
    holdOf(copy).declineMoves = [
        move('cancel_request'),
        move('parts_used'),
        move('start'),
    ];
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
        ?.reason, 'lineStock.hold');
});
(0, node_test_1.default)('review round 5 ruling 2 (withdrawn): an undeclared Cancel whose step has a Reopen keeps the hold, and the card says so', () => {
    const chain = [
        (0, line_stock_fixture_js_1.hostChange)(),
        extend([], [
            { label: 'Call off', from: 'Parts used', to: 'Cancelled' },
            { label: 'Reinstate', from: 'Cancelled', to: 'Open' },
        ]),
    ];
    const hold = { on: [move('parts_used')], releaseOn: [move('invoice')] };
    const a = applied([
        ...chain,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { take: { when: 'button', inStates: [PARTS_USED] }, hold }),
    ]);
    // Cancelled has a way out, so neither move into it ends the record; the
    // owner declared neither, so neither is stored as a release.
    const releases = holdOf(a).releaseMoves;
    strict_1.default.ok(!releases.includes(move('call_off')));
    strict_1.default.ok(!releases.includes(move('cancel')));
    clean(a);
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied(chain));
    strict_1.default.match((0, line_stock_draft_js_1.lineStockHoldSentence)(target, hold, [PARTS_USED]), 
    // MOVE-KIND-1: true only while the move is not marked as cancelling.
    /It is released at Invoice, and .*No other move holds or releases it; the record keeps its stock through any move not named here, even one whose name reads like a cancellation, until that move is marked as cancelling the record\./u);
});
(0, node_test_1.default)('review round 4 item 1 shape: a fresh record never holds at the approved move the owner did not declare; the card names only Schedule', () => {
    const shape = extend([{ label: 'Requested' }, { label: 'Approved' }, { label: 'Scheduled' }], [
        { label: 'Submit', from: 'Open', to: 'Requested' },
        { label: 'Approve', from: 'Requested', to: 'Approved' },
        { label: 'Schedule', from: 'Approved', to: 'Scheduled' },
        { label: 'Finish', from: 'Scheduled', to: 'Done' },
        { label: 'Send back', from: 'Scheduled', to: 'Requested' },
    ]);
    const approve = {
        kind: 'requireApproval',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        action: 'Approve',
    };
    const hold = { on: [move('schedule')], releaseOn: ENDS };
    const take = { take: { when: 'button', inStates: [state('scheduled')] } };
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), shape, approve];
    const a = applied([
        ...chain,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...take, hold }),
    ]);
    // Approve is an approved move: at run time it holds again only after a
    // decline released this record's own hold (PostgreSQL suite); the binding
    // places at Schedule only.
    strict_1.default.deepEqual(holdOf(a), {
        placeMoves: [move('schedule')],
        releaseMoves: ENDS,
        holdingStates: [state('scheduled')],
        waitingStates: [state('requested')],
        approvedMoves: [move('approve')],
        declineMoves: [move('approve')],
    });
    strict_1.default.deepEqual(takeOf(a).lineStock.host.beforeApproval, {
        takeStates: [],
        holdMoves: [],
    });
    clean(a);
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied(chain));
    const card = (0, line_stock_draft_js_1.lineStockHoldSentence)(target, hold, [state('scheduled')]);
    strict_1.default.match(card, /^Stock for the open lines is held at Schedule, and/u);
    strict_1.default.match(card, /No other move holds or releases it, except as a declined approval does below;/u);
    strict_1.default.match(card, /the next approved move holds again for that record only, and only if no other move has held or released since\./u);
    strict_1.default.doesNotMatch(card, /held at [^.]*Approve/u);
});
(0, node_test_1.default)('review round 4 item 5 shape: a declared Reopen out of a step only reachable after the approval passes the gate (it runs after an approval)', () => {
    const shape = extend([
        { label: 'Requested' },
        { label: 'Approved' },
        { label: 'Aborted', role: 'blocked' },
    ], [
        { label: 'Submit', from: 'Open', to: 'Requested' },
        { label: 'Approve', from: 'Requested', to: 'Approved' },
        { label: 'Finish', from: 'Approved', to: 'Done' },
        { label: 'Abort', from: 'Approved', to: 'Aborted' },
        { label: 'Retry', from: 'Aborted', to: 'Requested' },
    ]);
    const approve = {
        kind: 'requireApproval',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        action: 'Approve',
    };
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        shape,
        approve,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            take: { when: 'button', inStates: [state('approved')] },
            hold: {
                on: [move('approve'), move('retry')],
                releaseOn: [...ENDS, move('abort')],
            },
        }),
    ]);
    strict_1.default.deepEqual(takeOf(a).lineStock.host.beforeApproval, {
        takeStates: [],
        holdMoves: [],
    });
    // The record re-held by Retry waits at Requested; a decline there releases.
    strict_1.default.deepEqual(holdOf(a).waitingStates, [state('requested')]);
    clean(a);
});
(0, node_test_1.default)('review round 4 item 3: allowing Take before the approval with no hold is accepted through the drafter', () => {
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), CLOSE, APPROVE];
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied(chain));
    strict_1.default.ok(target);
    const choice = {
        kind: 'declareLineStock',
        lineTable: (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent'),
        noun: 'parts',
        item: (0, line_stock_fixture_js_1.rel)('repair_order_lines_item'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'),
        location: { on: 'header', link: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') },
        takeIn: [PARTS_USED, DONE],
        beforeApproval: { take: [DONE] },
    };
    const drafted = (0, line_stock_draft_js_1.draftLineStock)([target], choice);
    strict_1.default.deepEqual(drafted, (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { ...TAKE_IN, beforeApproval: { take: [DONE] } }));
    strict_1.default.deepEqual(takeOf(applied([...chain, drafted])).lineStock.host.beforeApproval, { takeStates: [DONE], holdMoves: [] });
    // A hold exemption with no hold is still refused.
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], {
        ...choice,
        beforeApproval: { take: [DONE], hold: [move('parts_used')] },
    }), /Allow a hold before the approval only on moves that hold stock\./u);
});
(0, node_test_1.default)('a posting block still refuses: only an approval stopped being a mover', () => {
    // The L11 sentence stays for a record another block moves (C16 unchanged).
    strict_1.default.match(line_stock_js_2.LINE_STOCK_SENTENCES.unguardable('Repair order', 'Post'), /also moved by Post/u);
});
(0, node_test_1.default)('take states must be states of the record own lifecycle', () => {
    const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
    const sentence = line_stock_js_2.LINE_STOCK_SENTENCES.takeIn('Repair order');
    for (const inStates of [
        [id('state', 'customer_return_approved')],
        [PARTS_USED, PARTS_USED],
    ])
        strict_1.default.equal(refusal([
            (0, line_stock_fixture_js_1.hostChange)(),
            (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { take: { when: 'button', inStates } }),
        ]), code + sentence, JSON.stringify(inStates));
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)({ lifecycle: false }),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, TAKE_IN),
    ]), code + sentence);
});
(0, node_test_1.default)('the declaration check refuses take states whose leave moves, field or states drift', () => {
    const a = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        APPROVE,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, TAKE_IN),
    ]);
    const broken = (change) => {
        const copy = structuredClone(a);
        change(takeOf(copy).lineStock.host.takeIn);
        return (0, line_stock_js_1.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
            ?.reason;
    };
    // A leave move dropped would let the record leave while a slip waits.
    strict_1.default.equal(broken((t) => {
        t.leaveMoves = [move('invoice')];
    }), 'lineStock.takeIn');
    strict_1.default.equal(broken((t) => {
        t.field = `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_other`;
    }), 'lineStock.takeIn');
    strict_1.default.equal(broken((t) => {
        t.states = [PARTS_USED, id('state', 'other_open')];
    }), 'lineStock.takeIn');
});
(0, node_test_1.default)('the AI drafter and the visual builder propose the same take states from one catalog', () => {
    const host = applied([(0, line_stock_fixture_js_1.hostChange)(), APPROVE]);
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(host);
    strict_1.default.ok(target, 'a record with an approval is listed for line stock');
    const approved = Object.fromEntries(target.states.map((s) => [s.id, s.approved]));
    strict_1.default.equal(approved[PARTS_USED], true);
    // Done is reached only from Parts used, so only through the approval.
    strict_1.default.equal(approved[DONE], true);
    strict_1.default.equal(approved[state('open')], false);
    const choice = {
        kind: 'declareLineStock',
        lineTable: (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent'),
        noun: 'parts',
        item: (0, line_stock_fixture_js_1.rel)('repair_order_lines_item'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'),
        location: { on: 'header', link: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') },
        takeIn: [PARTS_USED, DONE],
    };
    const drafted = (0, line_stock_draft_js_1.draftLineStock)([target], choice);
    strict_1.default.deepEqual(drafted, (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, TAKE_IN));
    strict_1.default.match((0, line_stock_draft_js_1.lineStockTakeInSentence)(target, choice.takeIn), /only while the Repair order is Parts used or Done.*reached only through the approval, so nothing is taken before the approval\..*lines can still change after it/u);
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], {
        ...choice,
        takeIn: [id('state', 'other_open')],
    }), /Choose when the button can take stock/u);
    // The screen form: one box per state, the approved one marked; ticking
    // boxes posts the same choice the drafter takes.
    const form = (0, customize_screen_js_1.lineStockTakeInChoices)(target);
    strict_1.default.match(form, /Parts used \(after approval\)/u);
    strict_1.default.match(form, new RegExp(`name="take_in:${DONE.replaceAll('.', '\\.')}"`, 'u'));
    const posted = (0, customize_screen_js_1.lineStockSubmission)({
        lines: choice.lineTable,
        noun: 'parts',
        item: choice.item,
        quantity: choice.quantity,
        location: `header ${choice.location.link}`,
        [`take_in:${PARTS_USED}`]: '1',
        [`take_in:${DONE}`]: '1',
    });
    strict_1.default.deepEqual((0, line_stock_draft_js_1.draftLineStock)([target], posted), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, 
    // The form posts its boxes in a stable order.
    { take: { when: 'button', inStates: [DONE, PARTS_USED] } }));
});
