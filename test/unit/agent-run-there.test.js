"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const run_there_js_1 = require("../../packages/operations-agent/src/run-there.js");
(0, node_test_1.default)('somebody is in a chat for a minute after their page asked for it', () => {
    let now = 5;
    const there = new run_there_js_1.SomebodyThere(() => now);
    strict_1.default.equal(there.in('a'), false);
    there.asked('a');
    now += run_there_js_1.THERE_MILLISECONDS;
    strict_1.default.equal(there.in('a'), true);
    strict_1.default.equal(there.in('b'), false);
    there.asked('b');
    now += 1;
    strict_1.default.equal(there.in('a'), false);
    strict_1.default.equal(there.in('b'), true);
    there.asked('a');
    strict_1.default.equal(there.in('a'), true);
});
