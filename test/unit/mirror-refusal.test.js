"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const entry_plan_js_1 = require("../../packages/postgres-provider/src/entry-plan.js");
(0, node_test_1.default)('each refusal of an undo of two entries says that nothing was undone, why, and what to do', () => {
    const said = (message, code) => (0, entry_plan_js_1.mirrorRefusalSentence)(Object.assign(new Error(message), code ? { code } : {}));
    strict_1.default.equal(said('ledger.closedBooks: 2026-11-30'), 'Nothing was undone. The books are closed through 2026-11-30, and both entries of an undo are dated today. Ask your bookkeeper to open the period, then try again.');
    strict_1.default.equal(said('ledger.mirrorAccountInactive: 5000'), 'Nothing was undone. The cost of the goods cannot be posted back: account 5000 is not active. Ask your bookkeeper to make it active, then try again.');
    strict_1.default.match(said('ledger.mirrorDay: 2026-11-30, 2026-12-01'), /^Nothing was undone\. .* same day, today\. Set the date/u);
    for (const busy of [
        said('ledger.planBusy', '55P03'),
        said('canceling statement due to lock timeout', '55P03'),
        said('deadlock detected', '40P01'),
    ])
        strict_1.default.equal(busy, 'Nothing was undone. Somebody else is working on the same records; try again.');
    strict_1.default.match(said('ledger.planMirrorMissing'), /one of the two/u);
    strict_1.default.match(said('ledger.planOneCompany'), /different companies/u);
});
(0, node_test_1.default)('what the two operations refuse is left to their own words', () => {
    for (const other of ['openItem.applied', 'ledger.oneEntryPerTransaction', ''])
        strict_1.default.equal((0, entry_plan_js_1.mirrorRefusalSentence)(new Error(other)), null);
    strict_1.default.equal((0, entry_plan_js_1.mirrorRefusalSentence)('ledger.planBusy'), null);
});
