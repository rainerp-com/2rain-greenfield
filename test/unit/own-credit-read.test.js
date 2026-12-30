"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** PRICES-HOME-1: which design bills a customer with invoices of its own. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const own_credit_read_js_1 = require("../../packages/postgres-provider/src/own-credit-read.js");
const PARTY = 'northstar.app:entity.party';
const design = (direction, targetId = PARTY) => ({
    openItems: [{ direction, counterpartyRelationId: 'r' }],
    relations: [{ relationId: 'r', targetEntity: { targetId } }],
});
(0, node_test_1.default)('PRICES-HOME-1: only an open amount that this customer type owes counts as an own invoice', () => {
    strict_1.default.equal((0, own_credit_read_js_1.billsWithOwn)(design('receivable'), PARTY), true);
    strict_1.default.equal((0, own_credit_read_js_1.billsWithOwn)(design('payable'), PARTY), false);
    strict_1.default.equal((0, own_credit_read_js_1.billsWithOwn)(design('receivable', 'northstar.app:entity.x'), PARTY), false);
    strict_1.default.equal((0, own_credit_read_js_1.billsWithOwn)({}, PARTY), false);
});
