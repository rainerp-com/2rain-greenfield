"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.freightTypes = exports.baseAuthored = exports.supplierTypes = exports.paysBills = exports.ticksToPay = exports.PAYMENT_TYPE = exports.BILL_TYPE = exports.repeats = exports.DRAFT = exports.NS = void 0;
exports.booksChain = booksChain;
exports.booksAuthored = booksAuthored;
/**
 * BOOKS-MONTH-1: the designs the tests of the monthly books start from: the
 * shipped application, supplier bills and payments made on the Builder's own
 * form, and the change that adds each part. No database is needed here.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("../../packages/customization/src/index.js");
const ticked_buttons_js_1 = require("./ticked-buttons.js");
exports.NS = 'northstar.app';
exports.DRAFT = `${exports.NS}:entity.bookkeeping_draft`;
const repeats = (show = true) => ({
    kind: 'declareMonthlyBooks',
    part: 'repeatingJournal',
    entity: exports.DRAFT,
    show,
});
exports.repeats = repeats;
exports.BILL_TYPE = `${exports.NS}:entity.custom_office_bill`;
exports.PAYMENT_TYPE = `${exports.NS}:entity.custom_office_payment`;
/** TICK-ACT-1: a button over the ticked bills, as Customize saves it. */
const ticksToPay = () => (0, ticked_buttons_js_1.tickedButton)(booksAuthored([(0, exports.supplierTypes)()]), {
    list: `${exports.NS}:surface.custom_office_bill_list`,
    label: 'Pay the ticked bills',
    action: `${exports.NS}:operation.custom_office_allocation_create`,
    together: 'all',
});
exports.ticksToPay = ticksToPay;
/** What a design published before TICK-ACT-1 has; it does nothing any more. */
const paysBills = (show = true) => ({
    kind: 'declareMonthlyBooks',
    part: 'paymentRun',
    entity: exports.PAYMENT_TYPE,
    show,
});
exports.paysBills = paysBills;
/** Supplier bills and their payments, as the Builder's own form makes them. */
const supplierTypes = (prefix = 'OB') => (0, index_js_1.draftSupplierSettlement)((0, exports.baseAuthored)(), 'Office bill', {
    target: `${exports.NS}:entity.party`,
    prefix,
    paymentLabel: 'Office payment',
    paymentPrefix: 'OP',
    applicationLabel: 'Office allocation',
});
exports.supplierTypes = supplierTypes;
const baseAuthored = () => JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
exports.baseAuthored = baseAuthored;
/** TICK-ACT-1: a second type of bill that the same payment is used on. */
const freightTypes = () => ({
    kind: 'changeSet',
    patches: (0, exports.supplierTypes)().patches.flatMap((patch) => {
        const text = JSON.stringify(patch);
        return /office_payment"|"label":"Office payment"/u.test(text) &&
            !text.includes('custom_office_allocation')
            ? []
            : [
                JSON.parse(text
                    .replaceAll('custom_office_bill', 'custom_freight_bill')
                    .replaceAll('custom_office_allocation', 'custom_freight_allocation')
                    .replaceAll('Office bill', 'Freight bill')
                    .replaceAll('Office allocation', 'Freight allocation')
                    .replaceAll('"OB"', '"FB"')),
            ];
    }),
});
exports.freightTypes = freightTypes;
function booksChain(chain, from = (0, exports.baseAuthored)()) {
    return (0, index_js_1.applyCustomizationPatches)(from, chain.map((patch) => {
        const parsed = (0, index_js_1.parseCustomizationPatch)(patch);
        strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
        return parsed.patch;
    }));
}
function booksAuthored(chain) {
    const applied = booksChain(chain);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return { ...applied.authored, package: (0, exports.baseAuthored)().package };
}
