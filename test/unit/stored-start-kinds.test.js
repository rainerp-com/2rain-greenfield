"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WRITTEN-AT-APPLY-1, test (b): a change gives the same design on the stored
 * release as on the whole chain made again. One worked case for every kind of
 * change, with the changes before it; `stored-start-chains.test.ts` has the
 * long chains. The cases are the upgrade tests', where a kind without one is
 * red, so a new kind is here by itself.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const change_kind_cases_js_1 = require("../helpers/change-kind-cases.js");
const stored_start_js_1 = require("../helpers/stored-start.js");
const kinds = Object.entries(change_kind_cases_js_1.changeKindCases);
(0, node_test_1.default)('every kind of change gives the same design from the stored release as from the replayed chain', () => {
    let steps = 0;
    for (const [kind, { source, prefix, change }] of kinds)
        steps += (0, stored_start_js_1.assertSameBothWays)(kind, source ?? change_kind_cases_js_1.changeKindBase, (0, stored_start_js_1.recordedChanges)([...(prefix ?? []), change]));
    strict_1.default.ok(steps >= kinds.length);
});
