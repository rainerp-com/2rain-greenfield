"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const own_lines_js_1 = require("../../packages/canonical-model/src/own-lines.js");
const own_lines_words_js_1 = require("../../packages/customization/src/own-lines-words.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const NONE = { held: false, putBack: false, help: false };
const refusal = (authored, change) => {
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [(0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change))], undefined, true);
    strict_1.default.ok(applied.status !== 'applied', 'it was not refused');
    return JSON.stringify(applied);
};
const said = (authored, record) => (0, line_stock_js_1.lineStockBindings)(authored).find(({ binding }) => binding.host.entity === (0, part_for_record_designs_js_1.entity)(record)).binding.host.linesFollow;
(0, node_test_1.default)('LINES-FOLLOW-1: nothing chosen is nothing stored, and taken back the design has its bytes again', () => {
    const plain = (0, lines_follow_designs_js_1.withoutFollowing)();
    const before = JSON.stringify(plain);
    for (const record of lines_follow_designs_js_1.TRADES) {
        strict_1.default.equal(said(plain, record), undefined);
        const chosen = (0, part_for_record_designs_js_1.changed)(plain, (0, lines_follow_designs_js_1.followChange)(record, lines_follow_designs_js_1.ALL));
        strict_1.default.deepEqual(said(chosen, record), lines_follow_designs_js_1.ALL);
        strict_1.default.equal(JSON.stringify((0, part_for_record_designs_js_1.changed)(chosen, (0, lines_follow_designs_js_1.followChange)(record, NONE))), before);
    }
    // One company record type says nothing for another one.
    strict_1.default.equal(said((0, part_for_record_designs_js_1.changed)(plain, (0, lines_follow_designs_js_1.followChange)(part_for_record_designs_js_1.JOB, lines_follow_designs_js_1.ALL)), lines_follow_designs_js_1.SALE), undefined);
    strict_1.default.equal(JSON.stringify(plain), before);
});
(0, node_test_1.default)('LINES-FOLLOW-1: an older runtime does not serve it', () => {
    const plain = (0, lines_follow_designs_js_1.withoutFollowing)();
    const asks = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(design).includes(line_stock_js_1.LINES_FOLLOW_OPERATION_READER);
    strict_1.default.equal(asks(plain), false);
    strict_1.default.equal(asks((0, part_for_record_designs_js_1.changed)(plain, (0, lines_follow_designs_js_1.followChange)(part_for_record_designs_js_1.JOB, lines_follow_designs_js_1.ALL))), true);
});
(0, node_test_1.default)('LINES-FOLLOW-1: refused in words where it has nothing to stand on', () => {
    const free = (0, part_for_record_designs_js_1.withoutOrderingFor)(false);
    strict_1.default.match(refusal(free, (0, lines_follow_designs_js_1.followChange)(part_for_record_designs_js_1.JOB, { ...NONE, held: true })), /No move of Jobs holds stock/u);
    strict_1.default.match(refusal(free, (0, lines_follow_designs_js_1.followChange)(part_for_record_designs_js_1.JOB, { ...NONE, help: true })), /nothing to help each other with/u);
    strict_1.default.match(refusal((0, part_for_record_designs_js_1.withoutOrderingFor)(true), (0, lines_follow_designs_js_1.followChange)(part_for_record_designs_js_1.JOB, lines_follow_designs_js_1.ALL)), /Say first that part of a slip can come back/u);
    // A design written by hand is refused by compile as well.
    const forged = structuredClone(free);
    const take = forged.operations.find((o) => o.lineStock);
    take.lineStock.host.linesFollow = { held: true };
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(forged, new Set(forged.stateMachines.map(({ machineId }) => machineId)))?.reason, 'lineStock.linesFollow');
});
(0, node_test_1.default)('LINES-FOLLOW-1: the form asks three things, and the approver reads each in words', () => {
    const plain = (0, lines_follow_designs_js_1.withoutFollowing)();
    const targets = (0, index_js_1.lineStockEditTargets)(plain);
    const form = (0, customize_screen_js_1.lineStockEditForms)(targets);
    strict_1.default.match(form, /When a line is changed later/u);
    const drafted = (0, index_js_1.draftLineStockEdit)(targets, {
        ...(0, customize_screen_js_1.lineStockEditSubmission)({
            lines: (0, part_for_record_designs_js_1.relation)(`${lines_follow_designs_js_1.SALE}_lines_parent`),
            follow_shown: '1',
            'follow:held': '1',
            'follow:help': '1',
        }),
    });
    strict_1.default.deepEqual(drafted.stock.linesFollow, {
        held: true,
        putBack: false,
        help: true,
    });
    const chosen = (0, part_for_record_designs_js_1.changed)(plain, drafted);
    const words = (0, index_js_1.lineStockChangeSentences)(plain, chosen).join('\n');
    strict_1.default.match(words, /A line of Counter sales can be changed while stock is held/u);
    strict_1.default.match(words, /Never the stock of another record/u);
    strict_1.default.doesNotMatch(words, /goes back and where/u);
    strict_1.default.match((0, index_js_1.lineStockChangeSentences)(plain, (0, lines_follow_designs_js_1.withFollowing)()).join('\n'), /One yes puts it back in stock at the cost it left at and changes the line, or does neither/u);
    // Somebody else chose in between.
    strict_1.default.throws(() => (0, index_js_1.draftLineStockEdit)((0, index_js_1.lineStockEditTargets)(chosen), {
        lines: (0, part_for_record_designs_js_1.relation)(`${lines_follow_designs_js_1.SALE}_lines_parent`),
        moves: {},
        linesFollow: lines_follow_designs_js_1.ALL,
        shownLinesFollow: NONE,
    }), /Someone changed this since you opened it: what happens when a line is changed/u);
});
(0, node_test_1.default)('LINES-FOLLOW-1: a line may stand without its item, chosen later by one action with the right that edits it', () => {
    const plain = (0, lines_follow_designs_js_1.withoutFollowing)({ billed: true });
    const later = (0, part_for_record_designs_js_1.changed)(plain, (0, lines_follow_designs_js_1.itemLaterChange)(part_for_record_designs_js_1.JOB));
    const operations = later.operations;
    const { host } = (0, line_stock_js_1.lineStockBindings)(later).find(({ binding }) => binding.host.entity === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).binding;
    const setter = operations.find((o) => o.operationId === host.itemLater.setBy);
    const edit = operations.find((o) => o.effect.kind === 'updateRecordEffect' &&
        o.effect.entity.targetId === host.lineEntity);
    strict_1.default.deepEqual(setter.permission, edit.permission);
    strict_1.default.equal(setter.confirmation, 'humanRequired');
    strict_1.default.match(String(host.itemLater.words), /lines_description$/u);
    const link = (design) => design.relations.find((r) => r.relationId === host.item);
    strict_1.default.equal(link(plain).required, true);
    strict_1.default.equal(link(later).required, false);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(later).includes(line_stock_js_1.LINES_FOLLOW_OPERATION_READER));
    // Said once; the approver reads all of it, and the other type keeps its own.
    strict_1.default.match(refusal(later, (0, lines_follow_designs_js_1.itemLaterChange)(part_for_record_designs_js_1.JOB)), /can be chosen later already/u);
    const words = (0, index_js_1.lineStockChangeSentences)(plain, later).join('\n');
    strict_1.default.match(words, /no bill takes it/u);
    strict_1.default.match(words, /no permission is added/u);
    strict_1.default.doesNotMatch(words, /Counter sales/u);
    const form = (0, customize_screen_js_1.lineStockEditForms)((0, index_js_1.lineStockEditTargets)(later));
    strict_1.default.match(form, /name="item_later"/u);
    strict_1.default.match(form, /written in words alone \(“Description”\)/u);
    strict_1.default.deepEqual((0, index_js_1.draftLineStockEdit)((0, index_js_1.lineStockEditTargets)(plain), (0, customize_screen_js_1.lineStockEditSubmission)({
        lines: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`),
        item_later: '1',
    })).stock, (0, lines_follow_designs_js_1.itemLaterChange)(part_for_record_designs_js_1.JOB).stock);
    // Written by hand: a link every line must have cannot be chosen later.
    const forged = structuredClone(later);
    link(forged).required = true;
    const machines = new Set(forged.stateMachines.map((m) => m.machineId));
    strict_1.default.equal((0, line_stock_js_1.lineStockDeclarationProblem)(forged, machines)?.reason, 'lineStock.itemLater');
});
(0, node_test_1.default)('LINES-FOLLOW-1: one choice holds a role to its own lines for every action that touches one', () => {
    const plain = (0, part_for_record_designs_js_1.changed)((0, lines_follow_designs_js_1.withoutFollowing)(), (0, lines_follow_designs_js_1.itemLaterChange)(part_for_record_designs_js_1.JOB));
    strict_1.default.equal((0, own_lines_js_1.ownLineRoles)(plain).size, 0);
    const own = (0, part_for_record_designs_js_1.changed)(plain, (0, lines_follow_designs_js_1.ownLinesChange)(part_for_record_designs_js_1.JOB));
    const table = (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`);
    const touching = own.operations.filter((o) => o.effect.entity?.targetId === table);
    const kinds = (of) => of.map((o) => o.effect.kind).sort();
    const held = (0, own_lines_js_1.ownLineRoles)(own);
    strict_1.default.deepEqual(kinds(touching.filter((o) => held.has(String(o.operationId)))), [
        'archiveRecordEffect',
        'restoreRecordEffect',
        'setRelationEffect',
        'updateRecordEffect',
    ]);
    strict_1.default.deepEqual([...held.values()], Array(4).fill([lines_follow_designs_js_1.HELPER]));
    strict_1.default.ok((0, own_lines_js_1.hasOwnLines)(own));
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(own).includes(line_stock_js_1.LINES_FOLLOW_OPERATION_READER));
    // Only on lines, once, and taken back it is gone.
    strict_1.default.match(refusal(plain, {
        ...(0, lines_follow_designs_js_1.ownLinesChange)(part_for_record_designs_js_1.JOB),
        target: { kind: 'operation', id: `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_update` },
    }), /Choose lines of a record/u);
    strict_1.default.match(refusal(own, (0, lines_follow_designs_js_1.ownLinesChange)(part_for_record_designs_js_1.JOB)), /already restricted/u);
    const { target, roleKey } = (0, lines_follow_designs_js_1.ownLinesChange)(part_for_record_designs_js_1.JOB);
    strict_1.default.equal(JSON.stringify((0, part_for_record_designs_js_1.changed)(own, { kind: 'unNarrowPermission', target, roleKey })), JSON.stringify(plain));
    const words = (0, own_lines_words_js_1.ownLinesSentence)('helper', 'Jobs lines');
    strict_1.default.match(words, /adds Jobs lines as before/u);
    strict_1.default.match(words, /Another role of the same person .+ lifts it/u);
    strict_1.default.match(words, /No permission is added/u);
});
