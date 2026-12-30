"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const refusal = (authored, step) => {
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [
        (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse((0, part_for_record_designs_js_1.waitsChange)(step))),
    ], undefined, true);
    strict_1.default.ok(applied.status !== 'applied', 'it was not refused');
    return JSON.stringify(applied);
};
const waits = (authored) => {
    const [on] = authored.operations.flatMap((o) => {
        const host = o.lineStock?.host;
        return host?.orderedOn ? [host.orderedOn] : [];
    });
    return on.waits;
};
const state = (name) => `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_${name}`;
(0, node_test_1.default)('WAITING-STOCK-1: nothing said is nothing stored, and taking it back gives the same bytes', () => {
    const plain = (0, part_for_record_designs_js_1.withOrderingFor)(true);
    strict_1.default.equal(waits(plain), undefined);
    const said = (0, part_for_record_designs_js_1.withWaits)(plain, 'Draft');
    strict_1.default.deepEqual(waits(said), {
        from: state('draft'),
        states: [state('draft'), state('open')],
    });
    strict_1.default.equal(JSON.stringify((0, part_for_record_designs_js_1.changed)(said, (0, part_for_record_designs_js_1.waitsChange)(null))), JSON.stringify(plain));
});
(0, node_test_1.default)('WAITING-STOCK-1: from Open on is not a draft, though Open can go back to it', () => {
    // Reopen leads from Open to Draft: a record in Draft may never have been open.
    strict_1.default.deepEqual(waits((0, part_for_record_designs_js_1.withWaits)((0, part_for_record_designs_js_1.withOrderingFor)(), 'Open')), {
        from: state('open'),
        states: [state('open')],
    });
});
(0, node_test_1.default)('WAITING-STOCK-1: a step added later follows the one that was said', () => {
    const grown = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withWaits)((0, part_for_record_designs_js_1.withOrderingFor)(), 'Open'), {
        kind: 'extendLifecycle',
        entity: `${part_for_record_designs_js_1.ns}entity.${part_for_record_designs_js_1.JOB}`,
        states: [{ label: 'Working' }],
        transitions: [
            { label: 'Start', from: 'Open', to: 'Working' },
            { label: 'Finish', from: 'Working', to: 'Closed' },
        ],
    });
    strict_1.default.deepEqual(waits(grown).states, [state('open'), state('working')]);
});
(0, node_test_1.default)('WAITING-STOCK-1: refused in words where it cannot be', () => {
    strict_1.default.match(refusal((0, part_for_record_designs_js_1.withoutOrderingFor)(true), 'Draft'), /Say first on what the lines of Jobs are ordered/u);
    strict_1.default.match(refusal((0, part_for_record_designs_js_1.withOrderingFor)(), 'Cancelled'), /Nothing is held for a record at Cancelled/u);
    strict_1.default.match(refusal((0, part_for_record_designs_js_1.withOrderingFor)(), 'Nowhere'), /no step Nowhere/u);
});
(0, node_test_1.default)('WAITING-STOCK-1: the form offers the steps, and the approver reads what it does', () => {
    const plain = (0, part_for_record_designs_js_1.withOrderingFor)(true);
    const targets = (0, index_js_1.lineStockEditTargets)(plain);
    const [target] = targets.filter((t) => t.waits);
    strict_1.default.deepEqual(target.waits, { steps: ['Draft', 'Open'], from: null });
    strict_1.default.match((0, customize_screen_js_1.lineStockEditForms)(targets), /Its lines wait for stock from this step on.*Only where a move holds stock.*an offer takes no stock/su);
    const drafted = (0, index_js_1.draftLineStockEdit)(targets, {
        lines: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`),
        moves: {},
        waitsFrom: 'Draft',
        shownWaitsFrom: null,
    });
    strict_1.default.deepEqual(drafted.stock, {
        lines: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`),
        waitsFrom: 'Draft',
    });
    const said = (0, part_for_record_designs_js_1.changed)(plain, drafted);
    strict_1.default.match((0, index_js_1.lineStockChangeSentences)(plain, said).join('\n'), /Lines of Jobs wait for stock from Draft on\. Goods that name no line, or more than a line needs, are held for them by themselves/u);
    // Opened before somebody else said it, and not changed: nothing is sent.
    strict_1.default.throws(() => (0, index_js_1.draftLineStockEdit)((0, index_js_1.lineStockEditTargets)(said), {
        lines: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`),
        moves: {},
        waitsFrom: null,
        shownWaitsFrom: null,
    }), /Change what a move does/u);
});
(0, node_test_1.default)('WAITING-STOCK-1: a record this person may not open is another record, and no more', async () => {
    const html = await (0, record_part_pages_js_1.drawnFrom)('northstar.supply:source.given', {
        operationGateway: {},
        orderedFor: {
            forArrival: () => Promise.resolve({ status: 'ready', letGo: false, holds: [null] }),
        },
    });
    strict_1.default.match(html, />For another record\.<\/p>/u);
    strict_1.default.doesNotMatch(html, /\d EA|Taken/u);
});
(0, node_test_1.default)('WAITING-STOCK-1: where a move holds and nothing is said, the approver reads that open lines take free goods', () => {
    // The same words the approver of the change reads (`orderedOnSentence`).
    const read = (authored) => (0, index_js_1.recordAdditionOffers)(authored, `${part_for_record_designs_js_1.ns}entity.${part_for_record_designs_js_1.JOB}`).orderedOn.choices[0]
        .sentence;
    const said = read((0, part_for_record_designs_js_1.withoutOrderingFor)(true));
    strict_1.default.match(said, /is then free stock, or held for the next line that waits/u, 'the approver is told that it is free stock');
    strict_1.default.match(said, /While a move holds stock for it, goods that name no line are held for it too, the line that waits longest first\./u);
    // No move holds and nothing is said: free stock, and no more is promised.
    const quiet = read((0, part_for_record_designs_js_1.withoutOrderingFor)());
    strict_1.default.match(quiet, /is then free stock\./u);
    strict_1.default.doesNotMatch(quiet, /waits/u);
});
