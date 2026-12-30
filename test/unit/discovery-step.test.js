"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const discovery_step_js_1 = require("../helpers/discovery-step.js");
const kind = 'declareDocumentGeneration';
const gap = { id: 'probe', drafter: false };
function recorder() {
    const messages = [];
    return {
        messages,
        t: { diagnostic: (value) => void messages.push(value) },
    };
}
(0, node_test_1.default)('a newly registered kind is reported, not failed', () => {
    const { messages, t } = recorder();
    (0, discovery_step_js_1.checkDiscoveryStep)(t, gap, kind, true);
    strict_1.default.deepEqual(messages, [
        `probe: newly registered kind ${kind}, verify this variant separately`,
    ]);
    (0, discovery_step_js_1.checkDiscoveryStep)(t, gap, kind, false);
    (0, discovery_step_js_1.checkDiscoveryStep)(t, { ...gap, drafter: true }, kind, true);
    strict_1.default.equal(messages.length, 1);
});
(0, node_test_1.default)('a kind that used to draft and stops drafting still fails', () => {
    const { t } = recorder();
    for (const step of [
        { ...gap, drafter: true },
        { ...gap, registered: true },
    ])
        strict_1.default.throws(() => (0, discovery_step_js_1.checkDiscoveryStep)(t, step, kind, false), /lost drafter coverage/);
});
