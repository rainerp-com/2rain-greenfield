"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * MONEY-ASKS-1: "held money is a part of the price" in Customize. It is offered
 * for the kinds of held money the owner built and for nothing else, put on and
 * taken off again to the byte, read in words by the approver, and the form and
 * the scripted AI drafter propose the same member.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const base = (0, three_in_one_setup_js_1.composeSteps)(money_asks_design_js_1.MONEY_STEPS).authored;
const member = {
    kind: 'declareHeldMoney',
    entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.HELD),
    partOfPrice: true,
};
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const apply = (from, ...chain) => customization.applyCustomizationPatches(from, chain.map(parse));
const applied = (from, ...chain) => {
    const outcome = apply(from, ...chain);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome).slice(0, 400));
    return outcome.authored;
};
(0, node_test_1.default)('held money is marked as a part of the price, and unmarked again to the byte', () => {
    const marked = applied(base, member);
    const item = marked.openItems.find((one) => one.entityId === (0, proof_names_js_1.entity)(money_asks_design_js_1.HELD));
    strict_1.default.equal(item.heldAs, 'partOfPrice');
    // Any change makes the package the company's own; all the rest is as it was.
    const off = applied(marked, { ...member, partOfPrice: false });
    strict_1.default.deepEqual({ ...off, package: base.package }, base);
    strict_1.default.match((0, index_js_2.heldMoneySentences)(base, marked).join(), /more than that record bills is refused/u);
    strict_1.default.match((0, index_js_2.heldMoneySentences)(marked, base).join(), /nothing is refused/u);
    strict_1.default.deepEqual((0, index_js_2.heldMoneySentences)(base, base), []);
    strict_1.default.ok(index_js_1.HELD_PRICE_OPERATION_READER > 226);
});
(0, node_test_1.default)('only a kind of held money can be marked, and not twice', () => {
    for (const [from, patch] of [
        [base, { ...member, entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.BILL) }],
        [base, { ...member, partOfPrice: false }],
        [applied(base, member), member],
    ]) {
        const refused = apply(from, patch);
        strict_1.default.equal(refused.status, 'refused', 'the change was accepted');
        strict_1.default.equal(refused.code, 'CUSTOMIZE_HELD_MONEY_INVALID');
    }
});
(0, node_test_1.default)('declareHeldMoney: the builder form and the AI drafter propose the same member', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(base);
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.heldMoneyKind, targets);
    const index = offers.findIndex((o) => o.entityId === (0, proof_names_js_1.entity)(money_asks_design_js_1.HELD));
    strict_1.default.ok(index >= 0, 'the builder offers the held money');
    const input = customization.changeKindFormInput(index_js_2.heldMoneyKind, offers[index], {});
    strict_1.default.deepEqual(input, member);
    const [built] = customization.changeKindMembers(index_js_2.heldMoneyKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareHeldMoney'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-held-money',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'A deposit is never more than the order', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
