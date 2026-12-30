"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PROOF-3: what no form of Customize gives the company of the long run today,
 * each with the words it is refused in. Nothing is skipped: the cure turns the
 * test over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof3_refused_js_1 = require("../helpers/proof3-refused.js");
(0, node_test_1.default)('(g) a text of a decision starts as the report says', () => {
    strict_1.default.equal((0, proof3_refused_js_1.startsAs)('text'), 'applied');
});
(0, node_test_1.default)('(g) a yes/no starts from another record too, since OPENED-FILLS-1', () => {
    strict_1.default.equal((0, proof3_refused_js_1.startsAs)('yesNo'), 'applied');
});
(0, node_test_1.default)('(c) A GAP: the price of a ready-made kit is not copied with its lines', () => {
    strict_1.default.match((0, proof3_refused_js_1.copiesPrice)(), /Fill cannot write a money, calculated, total, roll-up, tax or measured field, nor copy from a measured one: leave it out\./u);
});
(0, node_test_1.default)('(i) a section is billed whole and in shares onto a bill with one income account of its own', () => {
    strict_1.default.deepEqual((0, proof3_refused_js_1.oneAccount)(), [1, 1]);
});
(0, node_test_1.default)('(i) onto a bill whose lines choose between two accounts, shares are offered too (CREDIT-LINE-ACCOUNT-1)', () => {
    strict_1.default.deepEqual((0, proof3_refused_js_1.twoAccounts)(), [1, 1]);
});
(0, node_test_1.default)('(c) an owner may ask for a price before an extra is sent for a yes', () => {
    strict_1.default.equal((0, proof3_refused_js_1.asksPrice)(), 'applied');
});
(0, node_test_1.default)('(h) a rule that asks for a photo is taken; A GAP: the form of a rule lists no photo field', () => {
    const { taken, listed } = (0, proof3_refused_js_1.asksPhoto)();
    strict_1.default.equal(taken, 'applied');
    strict_1.default.ok(listed.includes('Name') && !listed.includes('Photos'));
});
(0, node_test_1.default)('(i) a link to read a bill can be set up for 24 hours, or readable for up to 90 days (READ-LINK-90-1)', () => {
    const { purpose, maximumLifetimeHours } = (0, proof3_refused_js_1.readsBill)();
    strict_1.default.deepEqual([purpose.kind, maximumLifetimeHours], ['view', 24]);
    strict_1.default.throws(() => (0, proof3_refused_js_1.readsBill)(14), /Only a link that asks the customer to approve or decline can stay open for days\./u);
    strict_1.default.equal((0, proof3_refused_js_1.readsBill)(undefined, 90).readableDays, 90);
    strict_1.default.throws(() => (0, proof3_refused_js_1.readsBill)(undefined, 91));
});
(0, node_test_1.default)('an application holds more than 55 record types of the owner beside the shipped ones (APP-SIZE-1)', () => {
    strict_1.default.equal((0, proof3_refused_js_1.ownTypes)(56), 'applied');
    // One change holds 100 members; 150 types stand in app-size-limits.test.ts.
    strict_1.default.equal((0, proof3_refused_js_1.ownTypes)(100), 'applied');
});
