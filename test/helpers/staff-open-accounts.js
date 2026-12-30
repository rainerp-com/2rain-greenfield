"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertOwnerOpenAccounts = assertOwnerOpenAccounts;
const strict_1 = __importDefault(require("node:assert/strict"));
/**
 * AGEING-STATEMENTS-1: after an owner's whole cycle, the signed-in owner's own
 * page counts the documents that owner built, equals the ledger, and the
 * party's statement runs from nothing through each document back to nothing.
 */
async function assertOwnerOpenAccounts(visit, company, direction, party, amount) {
    const page = `/?openAccounts=${direction}&company=${company}`;
    const { html } = await visit(page);
    strict_1.default.match(html, /data-ledger="agrees">Nothing is open here, and the ledger’s \w+ account is zero\./u, 'the owner’s own page did not agree with the settled ledger');
    const statement = (await visit(`${page}&party=${party}&print=yes`)).html;
    const rows = [
        ...statement.matchAll(/<td class="print-amount">([\d,.-]*)<\/td><\/tr>/gu),
    ].map((m) => m[1]);
    strict_1.default.deepEqual([rows[0], rows.at(-1), statement.split(amount).length > 3], ['0.00', '0.00', true], 'the statement did not run from nothing through the document and its payment');
}
