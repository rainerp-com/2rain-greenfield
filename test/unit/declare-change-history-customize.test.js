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
 * HISTORY-1: a record type's page lists its changes, as Customize, the
 * assistant and the approver see it; a type that did not ask for it, and a
 * company that did not, keep the bytes they had.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const change_history_js_1 = require("../../packages/canonical-model/src/change-history.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const declare_change_history_js_1 = require("../../packages/customization/src/change-kinds/declare-change-history.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const normal = (source) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(source));
const refused = (...chain) => {
    const outcome = (0, change_history_fixture_js_1.applyChain)([...(0, change_history_fixture_js_1.orderTypes)(), ...chain]);
    strict_1.default.equal(outcome.status, 'refused');
    return outcome;
};
(0, node_test_1.default)('the list is put on a page and taken off again, and leaves no trace', () => {
    const before = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    const on = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER)]);
    strict_1.default.deepEqual(on.changeHistories, [{ entityId: change_history_fixture_js_1.ORDER }]);
    const rest = { ...on };
    delete rest.changeHistories;
    strict_1.default.deepEqual(rest, before, 'no permission, action or field is written');
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER, false)]), before);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(before)).includes(change_history_js_1.CHANGE_HISTORY_OPERATION_READER));
    strict_1.default.equal(Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(on))), change_history_js_1.CHANGE_HISTORY_OPERATION_READER);
});
(0, node_test_1.default)('what changes nothing, lines and a type without a page are refused in words', () => {
    strict_1.default.match(refused((0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER)).message, /already lists/u);
    strict_1.default.match(refused((0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER, false)).message, /does not list/u);
    for (const entity of [change_history_fixture_js_1.LINES, `${change_history_fixture_js_1.ORDER}_unknown`]) {
        const { code, message } = refused((0, change_history_fixture_js_1.shows)(entity));
        strict_1.default.equal(code, 'CUSTOMIZE_CHANGE_HISTORY_INVALID');
        strict_1.default.match(message, /has a page of its own/u);
    }
    // The compiler asks the same question of a design written by hand.
    const forged = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    forged.changeHistories = [{ entityId: change_history_fixture_js_1.LINES }];
    strict_1.default.equal((0, change_history_js_1.changeHistoryProblem)(forged)?.entityId, change_history_fixture_js_1.LINES);
});
(0, node_test_1.default)('the binding names the fields, the stage and the lines, each with its own read', () => {
    const [bound] = (0, change_history_js_1.bindChangeHistories)(normal((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER)])));
    strict_1.default.equal(bound.label, 'Order');
    strict_1.default.match(bound.permissionId, /custom_order_read$/u);
    strict_1.default.ok(bound.fields.some(({ label }) => label === 'Price'));
    strict_1.default.deepEqual(bound.lines.map(({ entityId }) => entityId), [change_history_fixture_js_1.LINES]);
    strict_1.default.ok(bound.lines[0].fields.some((f) => f.label === 'Unit price'));
});
(0, node_test_1.default)('the approver reads what will be shown and to whom', () => {
    const from = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    const to = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER)]);
    const [sentence, ...more] = (0, declare_change_history_js_1.changeHistorySentences)(from, to);
    strict_1.default.equal(more.length, 0);
    strict_1.default.match(sentence, /page of “Order” lists its changes: who changed/u);
    strict_1.default.match(sentence, /Whoever may open the record sees the list/u);
    strict_1.default.match(sentence, /names of the people/u);
    strict_1.default.match(sentence, /also changes made before today/u);
    strict_1.default.match(sentence, /also a field that was taken off the page but may still be read/u);
    strict_1.default.match((0, declare_change_history_js_1.changeHistorySentences)(to, from)[0], /no longer lists/u);
    strict_1.default.deepEqual((0, declare_change_history_js_1.changeHistorySentences)(to, to), []);
});
(0, node_test_1.default)('the form and the assistant propose the same change', async () => {
    const targets = customization.customizationTargets(normal((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.PLAIN)])));
    const offers = customization.changeKindOffers(declare_change_history_js_1.changeHistoryKind, targets);
    const offer = offers.find((o) => o.entityId === change_history_fixture_js_1.ORDER);
    strict_1.default.ok(offer, 'the builder offers the record type');
    strict_1.default.ok(!offers.some((o) => o.entityId === change_history_fixture_js_1.LINES));
    const input = customization.changeKindFormInput(declare_change_history_js_1.changeHistoryKind, offer, {});
    strict_1.default.deepEqual(input, (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER));
    // Where the list stands already, the same form takes it off.
    const on = offers.find((o) => o.entityId === change_history_fixture_js_1.PLAIN);
    strict_1.default.deepEqual(customization.changeKindFormInput(declare_change_history_js_1.changeHistoryKind, on, {}), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.PLAIN, false));
    const [built] = customization.changeKindMembers(declare_change_history_js_1.changeHistoryKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareChangeHistory'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-change-history',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(seen.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Show who changed an order', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
