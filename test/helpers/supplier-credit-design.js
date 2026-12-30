"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NAMES = exports.PRICE_DIFFERENCE = void 0;
exports.supplierCreditDesign = supplierCreditDesign;
exports.supplierCreditApplication = supplierCreditApplication;
exports.supplierCreditOn = supplierCreditOn;
/**
 * SUPPLIER-CREDIT-1: the shipped distribution starter (purchase orders, goods
 * receipts, supplier bills and payments), then the two Customize changes this
 * packet offers: "Goods can go back to the supplier" on the goods receipts, and
 * a credit note against "The goods sent back". Each is drafted by the function
 * the form uses and applied as Save applies it. Installed as the deployment's
 * own application, so a test starts from the finished design.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const index_js_3 = require("../../packages/domain/src/starters/index.js");
const combined_business_js_1 = require("./combined-business.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const NS = 'northstar.app';
exports.PRICE_DIFFERENCE = 'northstar.ledger:role.purchase_price_variance';
exports.NAMES = {
    sent: 'Sent back to supplier',
    again: 'Taken in again',
    credit: 'Supplier credit',
    use: 'Use supplier credit',
    /** An ordinary credit: an amount against Expense, knowing no goods. */
    plain: 'Agreed credit',
    usePlain: 'Use agreed credit',
};
function supplierCreditDesign(upTo, 
/** COST-HOME-1: another application than the shipped one. */
base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'))) {
    const applier = (0, index_js_1.createChainApplier)();
    const live = new Map();
    const patches = [];
    let authored = base;
    const add = (name, change) => {
        const parsed = (0, index_js_1.parseCustomizationPatch)(change);
        strict_1.default.ok(parsed.status === 'parsed', name + JSON.stringify(parsed));
        const attempt = (patch) => {
            const result = (0, index_js_1.applyCustomizationPatches)(base, [...patches, patch], undefined, true, undefined, applier);
            strict_1.default.ok(result.status === 'applied', name + JSON.stringify(result).slice(0, 900));
            return result.authored;
        };
        const recorded = (0, index_js_1.preparePatchForRecording)(parsed.patch);
        const members = recorded.kind === 'changeSet' ? recorded.patches : [recorded];
        const patch = members.some((m) => m.kind === 'declareOpenItemPosting')
            ? (0, index_js_1.pinCompiledPostings)(recorded, (0, index_js_2.normalizeApplicationPackage)(structuredClone(attempt(recorded))))
            : recorded;
        strict_1.default.ok(patch, name + ': posting not pinned');
        authored = attempt(patch);
        patches.push(patch);
    };
    for (const step of (0, index_js_1.builderStarter)(index_js_3.DISTRIBUTION_STARTER).steps) {
        const choice = (0, index_js_1.starterChoices)(NS, step, (0, index_js_1.starterNames)(step), live);
        strict_1.default.ok(choice, step.id);
        const { document, charge, receipt } = choice;
        const change = receipt
            ? (0, index_js_1.draftSettlement)(authored, choice.label, receipt)
            : charge
                ? (0, index_js_1.draftReceiptPayable)(authored, choice.label, {
                    ...charge,
                    prefix: charge.prefix,
                    product: charge.product,
                })
                : (0, index_js_1.draftLinkedDocument)(authored, `${NS}:entity.location`, choice.label, choice.fieldType, document);
        live.set(step.id, (0, index_js_1.createdRecordTypes)(NS, change).map((one) => one.entityId));
        add(step.name, change);
    }
    const types = Object.fromEntries(live);
    const arrivals = String(authored.operations.find((o) => o.documentPosting?.effect === 'receive' &&
        o.documentPosting.costing === 'actual').documentPosting.header.entity);
    const bills = String(authored.openItemPostings.find((p) => p.receiptComparison)
        .openItemEntityId);
    if (upTo !== 'starter')
        add('goods can go back', (0, index_js_1.draftRecordAdditions)(authored, arrivals, {
            goodsBack: { label: exports.NAMES.sent, againLabel: exports.NAMES.again },
        }));
    if (!upTo) {
        add('an agreed credit', (0, index_js_1.draftSettlement)(authored, exports.NAMES.plain, {
            target: bills,
            applicationLabel: exports.NAMES.usePlain,
            prefix: 'AC',
            creditRole: 'northstar.ledger:role.expense',
        }));
        add('the goods sent back', (0, index_js_1.draftSettlement)(authored, exports.NAMES.credit, {
            target: bills,
            applicationLabel: exports.NAMES.use,
            prefix: 'SC',
            creditRole: exports.PRICE_DIFFERENCE,
        }));
    }
    return { base, authored, patches, types, arrivals, bills };
}
let made;
/** The finished design, or an earlier step of it, as an installable release. */
function supplierCreditApplication(upTo) {
    if (!made) {
        const { base, authored, patches } = supplierCreditDesign(upTo);
        const app = structuredClone(authored);
        app.package = base.package;
        made = { authored: app, compiled: (0, combined_business_js_1.installableRelease)(patches) };
    }
    return made;
}
/** COST-HOME-1: the finished design on another application, compiled whole. */
function supplierCreditOn(application) {
    const { authored } = supplierCreditDesign(undefined, application);
    return {
        compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored)),
    };
}
