"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** ROLE-LINE-1: the words of a save that needs what a person may not see. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const shared_names_js_1 = require("../../packages/canonical-model/src/shared-names.js");
const opened_record_run_js_1 = require("../../packages/runtime/src/opened-record-run.js");
const refusal_sentences_js_1 = require("../../packages/runtime/src/refusal-sentences.js");
const words = (0, refusal_sentences_js_1.ruleReadNotSeen)('Item name', 'Product');
const refusal = (code, message, details = {}) => Object.assign(new Error(message), { code, details });
const UNREADABLE = 'MODULE_VALIDATION_OPERAND_UNREADABLE';
const kept = refusal(UNREADABLE, words, { [refusal_sentences_js_1.RULE_READ_REFUSED]: 'true' });
const other = refusal(UNREADABLE, 'Enter a positive quantity.');
(0, node_test_1.default)('the page and a button say what is not shown, and only when it is that', () => {
    strict_1.default.equal(words, 'This needs “Item name” of the linked “Product”, which you may not see. Nothing was saved. Ask somebody who may see it.');
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(kept), words);
    // A record that is not there keeps today's answer: no words of its own.
    strict_1.default.equal((0, refusal_sentences_js_1.ruleReadSentence)(other), null);
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(other), null);
    strict_1.default.ok((0, opened_record_run_js_1.partRefusal)('The step', 'Visit', 'add', kept).message.includes(words));
    strict_1.default.equal((0, opened_record_run_js_1.partRefusal)('The step', 'Visit', 'add', other), null);
});
(0, node_test_1.default)('the one field read for everybody who writes a line is the unit of an item', () => {
    const item = 'northstar.app:entity.item';
    strict_1.default.ok((0, shared_names_js_1.isUnitOfItem)(item, 'northstar.app:field.item_base_unit'));
    for (const field of (0, shared_names_js_1.sharedNameFieldIds)(item))
        strict_1.default.equal((0, shared_names_js_1.isUnitOfItem)(item, field), field.endsWith('item_base_unit'));
    strict_1.default.ok(!(0, shared_names_js_1.isUnitOfItem)(item, 'other.app:field.item_base_unit'));
    strict_1.default.ok(!(0, shared_names_js_1.isUnitOfItem)('northstar.app:entity.custom_item', 'northstar.app:field.item_base_unit'));
});
