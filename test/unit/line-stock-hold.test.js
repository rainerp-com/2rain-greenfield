"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CUSTOM-RESERVATION-SOURCE-1: "Hold stock for open lines" on the existing
 * "Lines take stock" change (`declareLineStock.hold`). The owner chooses the
 * moves that hold and release; nothing is held unless a move is chosen; a
 * move back to the start can never hold. APPROVAL-COMPOSES-1 (review round
 * 4, rule A): only the chosen moves release, and every move that ends the
 * record must be chosen as a release (rule B(iii)). The visual
 * builder and the AI drafter share one catalog and one member builder, so
 * they propose the same change.
 *
 * A repair order and a customer order are test cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_stock_js_1 = require("../../packages/customization/src/apply/line-stock.js");
const line_stock_draft_js_1 = require("../../packages/customization/src/line-stock-draft.js");
const line_stock_js_2 = require("../../packages/canonical-model/src/line-stock.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const workflows_js_1 = require("../../packages/compiler/src/workflows.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const id = (kind, local) => `${line_stock_fixture_js_1.NS}:${kind}.custom_${local}`;
const move = (record, label) => id('operation', `${record}_action_${label}`);
const PARTS_USED = move('repair_order', 'parts_used');
const CANCEL = move('repair_order', 'cancel');
const REOPEN = move('repair_order', 'reopen');
/** Into Invoiced, a state no move leaves: it must be declared a release. */
const INVOICE = move('repair_order', 'invoice');
const HOLD = {
    hold: { on: [PARTS_USED], releaseOn: [CANCEL, INVOICE, REOPEN] },
};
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
const takeOf = (a) => rows(a, 'operations').find((o) => o.operationId === id('operation', 'repair_order_lines_stock_draft_take'));
(0, node_test_1.default)('the chosen moves become the binding hold; the release asks for the hold rung', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, HOLD)]);
    // Exactly the chosen moves (rule A), nothing added.
    strict_1.default.deepEqual(takeOf(a).lineStock.host.hold, {
        placeMoves: [PARTS_USED],
        releaseMoves: [CANCEL, INVOICE, REOPEN],
        // APPROVAL-COMPOSES-1: where the record holds on every way in.
        holdingStates: [
            id('state', 'repair_order_done'),
            id('state', 'repair_order_parts_used'),
        ],
    });
    // Rule B(iii): with no release chosen, the moves that end the record are
    // not added; the change is refused naming them.
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { hold: { on: [PARTS_USED] } }),
    ]), 'CUSTOMIZE_LINE_STOCK_INVALID: ' +
        line_stock_js_1.LINE_STOCK_SENTENCES.holdEnding('Repair order', ['Cancel', 'Invoice']));
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, without_line_numbers_js_1.withoutLineNumbers)(a)).includes(line_stock_js_2.LINE_STOCK_HOLD_OPERATION_READER));
    strict_1.default.equal((0, line_stock_js_2.lineStockDeclarationProblem)(a, (0, workflows_js_1.guardableMachineIds)(a)), null);
    // Nothing is held unless a move is chosen.
    const plain = applied([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' })]);
    strict_1.default.equal(takeOf(plain).lineStock.host.hold, undefined);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)((0, without_line_numbers_js_1.withoutLineNumbers)(plain)).includes(line_stock_js_2.LINE_STOCK_HOLD_OPERATION_READER));
});
(0, node_test_1.default)('a hold move must be the record own move, never a move back to the start, never both', () => {
    const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
    const S = line_stock_js_1.LINE_STOCK_SENTENCES;
    const ends = [CANCEL, INVOICE];
    for (const hold of [
        { on: [REOPEN], releaseOn: ends },
        { on: [PARTS_USED], releaseOn: [...ends, PARTS_USED] },
        { on: [id('operation', 'repair_order_update')], releaseOn: ends },
        {
            on: [PARTS_USED],
            releaseOn: [...ends, id('operation', 'other_action_x')],
        },
        // A move that ends the record must release; it can never also hold.
        { on: [INVOICE], releaseOn: ends },
    ])
        strict_1.default.equal(refusal([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { hold })]), code + S.holdMoves, JSON.stringify(hold));
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)({ lifecycle: false }),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { hold: { on: [PARTS_USED] } }),
    ]), code + S.holdLifecycle);
});
(0, node_test_1.default)('the declaration check refuses a hold that places on a reopen or names no live move', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, HOLD)]);
    const broken = (change) => {
        const copy = structuredClone(a);
        change(takeOf(copy).lineStock.host.hold);
        return (0, line_stock_js_2.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
            ?.reason;
    };
    strict_1.default.equal(broken((h) => {
        h.placeMoves = [REOPEN];
    }), 'lineStock.hold');
    strict_1.default.equal(broken((h) => {
        h.releaseMoves = [id('operation', 'repair_order_update')];
    }), 'lineStock.hold');
    strict_1.default.equal(broken((h) => {
        h.releaseMoves = [PARTS_USED];
    }), 'lineStock.hold');
    // A hold that a move ending the record would not release is refused.
    strict_1.default.equal(broken((h) => {
        h.releaseMoves = [CANCEL, REOPEN];
    }), 'lineStock.hold');
    // Rule B(iii) alone: Cancel leaves Open, where the record never holds
    // (Reopen releases), so dropping it changes no derived list; the check
    // that every move ending the record is a declared release refuses it.
    strict_1.default.equal(broken((h) => {
        h.releaseMoves = [INVOICE, REOPEN];
    }), 'lineStock.hold');
    // A drifted derived list is refused.
    strict_1.default.equal(broken((h) => {
        h.holdingStates = [id('state', 'repair_order_parts_used')];
    }), 'lineStock.hold');
});
(0, node_test_1.default)('the AI drafter and the visual builder propose the same hold from one catalog', () => {
    const host = applied([(0, line_stock_fixture_js_1.hostChange)()]);
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(host);
    strict_1.default.ok(target);
    const moves = Object.fromEntries(target.moves.map((m) => [m.id, m.toStart]));
    strict_1.default.equal(moves[PARTS_USED], false);
    strict_1.default.equal(moves[REOPEN], true);
    const ends = Object.fromEntries(target.moves.map((m) => [m.id, m.ends]));
    strict_1.default.deepEqual([ends[PARTS_USED], ends[CANCEL], ends[INVOICE]], [false, true, true]);
    const choice = {
        kind: 'declareLineStock',
        lineTable: (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent'),
        noun: 'parts',
        item: (0, line_stock_fixture_js_1.rel)('repair_order_lines_item'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty'),
        location: { on: 'header', link: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') },
        hold: { on: [PARTS_USED], releaseOn: [CANCEL, INVOICE, REOPEN] },
    };
    const drafted = (0, line_stock_draft_js_1.draftLineStock)([target], choice);
    strict_1.default.deepEqual(drafted, (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, HOLD));
    const viaDrafter = applied([(0, line_stock_fixture_js_1.hostChange)(), drafted]);
    const viaBuilder = applied([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, HOLD),
    ]);
    strict_1.default.deepEqual(viaDrafter, viaBuilder);
    strict_1.default.match((0, line_stock_draft_js_1.lineStockHoldSentence)(target, choice.hold), /held at Parts used.*released at Cancel, Invoice, Reopen, and a confirmed slip takes what it holds; until then the stock stays held\. No other move holds or releases it;.*Take works at every step/u);
    // A move that ends the record is listed but can never hold.
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], { ...choice, hold: { on: [INVOICE] } }), /Choose when stock is held/u);
    // A move back to the start is listed but can never hold.
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], { ...choice, hold: { on: [REOPEN] } }), /Choose when stock is held/u);
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], {
        ...choice,
        hold: { on: [PARTS_USED], releaseOn: [(0, line_stock_fixture_js_1.ent)('repair_order')] },
    }), /Choose when the hold is released/u);
});
(0, node_test_1.default)('review round 5 ruling 1: a second lines table of one record type cannot hold too; refused by name at draft, for the AI drafter and at compile', () => {
    const second = (extra) => (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'consumables' }, {
        lines: (0, line_stock_fixture_js_1.rel)('repair_order_consumables_parent'),
        item: (0, line_stock_fixture_js_1.rel)('repair_order_consumables_item'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_consumables_qty'),
        ...extra,
    });
    const chain = [
        (0, line_stock_fixture_js_1.hostChange)(),
        {
            kind: 'addLineTable',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
            label: 'Consumables',
            fields: [
                { label: 'Description', type: 'text' },
                { label: 'Qty', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLink',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order_consumables'),
            label: 'Item',
            target: `${line_stock_fixture_js_1.NS}:entity.item`,
        },
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, HOLD),
    ];
    const sentence = line_stock_js_1.LINE_STOCK_SENTENCES.secondHold('Repair order', 'Lines', 'Consumables');
    strict_1.default.match(sentence, /Repair order already holds stock for its Lines\./u);
    strict_1.default.equal(refusal([...chain, second(HOLD)]), `CUSTOMIZE_LINE_STOCK_INVALID: ${sentence}`);
    // The form and the AI drafter share this catalog: refused before apply.
    const [target] = (0, line_stock_draft_js_1.lineStockTargets)(applied(chain));
    strict_1.default.equal(target?.heldLines, 'Lines');
    const choice = {
        kind: 'declareLineStock',
        lineTable: (0, line_stock_fixture_js_1.rel)('repair_order_consumables_parent'),
        item: (0, line_stock_fixture_js_1.rel)('repair_order_consumables_item'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_consumables_qty'),
        location: { on: 'header', link: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') },
    };
    strict_1.default.throws(() => (0, line_stock_draft_js_1.draftLineStock)([target], { ...choice, ...HOLD }), {
        message: sentence,
    });
    strict_1.default.equal((0, line_stock_draft_js_1.draftLineStock)([target], choice).hold, undefined);
    // The second table still takes stock without a hold.
    const a = applied([...chain, second({})]);
    const problem = (authored) => (0, line_stock_js_2.lineStockDeclarationProblem)(authored, (0, workflows_js_1.guardableMachineIds)(authored))?.reason;
    strict_1.default.equal(problem(a), undefined);
    // The declaration check alone, with the same valid hold on both bindings.
    const both = structuredClone(a);
    const other = rows(both, 'operations').find((o) => o.operationId ===
        id('operation', 'repair_order_consumables_stock_draft_take'));
    other.lineStock.host.hold = structuredClone(takeOf(both).lineStock.host.hold);
    strict_1.default.equal(problem(both), 'lineStock.secondHold');
    // The compiler refuses the same release, naming the rule in plain words.
    const result = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: both,
        chain: [
            (0, line_stock_fixture_js_1.parse)({
                kind: 'addRecordType',
                label: 'Note',
                fields: [{ label: 'Name', type: 'text', required: true }],
            }),
        ],
        parent: (0, line_stock_fixture_js_1.tip)(),
        sandbox: {
            kind: 'processIsolatedCompile',
            heapLimitBytes: 2 * 1024 * 1024 * 1024,
            wallClockLimitMilliseconds: 120_000,
        },
    });
    strict_1.default.equal(result.status, 'rejected');
    const refused = result.diagnostics.find((d) => d.rule === 'lineStock.secondHold');
    strict_1.default.equal(refused?.acceptedAlternative, 'hold stock for one lines table of a record type only; leave out the hold on its other lines tables');
});
