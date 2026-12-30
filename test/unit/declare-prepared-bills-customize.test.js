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
 * REPEAT-BILL-1: `declarePreparedBills` on the price rules of a record type the
 * owner built, from the form and from the scripted assistant; what it writes,
 * what it leaves alone, and the three fixed amounts that repeat.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const staff_design_screen_js_1 = require("../../apps/web/src/staff-design-screen.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const billing_normalization_js_1 = require("../../packages/canonical-model/src/billing-normalization.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const billing_quote_js_1 = require("../../packages/postgres-provider/src/billing-quote.js");
const NS = 'northstar.app:';
const AGREEMENTS = NS + 'entity.custom_agreements';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const applied = (authored, patch) => {
    const result = customization.applyCustomizationPatches(authored, [patch], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
};
const field = (name) => `${NS}field.custom_agreements_${name}`;
const rule = (over = {}) => ({
    record: AGREEMENTS,
    name: 'Monthly amount',
    unit: 'eachMonth',
    schedule: 'month',
    currency: 'CAD',
    customer: NS + 'relation.custom_agreements_customer',
    currencyField: field('currency'),
    start: field('starts_at'),
    end: field('ends_at'),
    zone: 'America/Edmonton',
    invoice: { newLabel: 'Agreement invoice', prefix: 'AI' },
    ...over,
});
const booked = applied(base, customization.draftBookedRecord(base, {
    label: 'Agreements',
    customer: { target: NS + 'entity.party', label: 'Customer' },
    booked: { newLabel: 'Places' },
}));
const billed = applied(booked, customization.draftPriceRule(booked, rule()));
const prepare = (entity = AGREEMENTS, how = 'whenDue') => ({ kind: 'declarePreparedBills', entity, prepare: how });
const prepared = applied(billed, prepare());
const plansOf = (authored) => billing_js_1.BillingPlansSchema.parse(authored.billingPlans);
const refusalOf = (authored, patch) => {
    const result = customization.applyCustomizationPatches(authored, [
        patch,
    ]);
    strict_1.default.equal(result.status, 'refused');
    return result;
};
(0, node_test_1.default)('it writes one word on the rules of the record type, and taking it off leaves no trace', () => {
    strict_1.default.deepEqual(plansOf(prepared).map((p) => p.bindings?.drafts?.prepared), ['whenDue']);
    strict_1.default.equal((0, index_js_1.canonicalize)(applied(prepared, prepare(AGREEMENTS, 'no'))), (0, index_js_1.canonicalize)(billed), 'taking it off changes something else');
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)(billed.billingPlans).floor < 204, true);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)(prepared.billingPlans).floor, billing_js_1.BILLING_PREPARED_SURFACE_READER);
});
(0, node_test_1.default)('prices already published stay: neither the pricing plan nor its digest moves', () => {
    const [before] = plansOf(billed);
    const [after] = plansOf(prepared);
    strict_1.default.equal((0, index_js_1.canonicalize)((0, billing_normalization_js_1.billingPricingPlan)((0, billing_normalization_js_1.normalizeBillingPlan)(after))), (0, index_js_1.canonicalize)((0, billing_normalization_js_1.billingPricingPlan)((0, billing_normalization_js_1.normalizeBillingPlan)(before))), 'the prices of the rule would be lost');
    strict_1.default.equal((0, billing_quote_js_1.billingPlanDigest)(after), (0, billing_quote_js_1.billingPlanDigest)(before));
});
(0, node_test_1.default)('refused in words: no price rule, a built-in record type, twice, nothing to take off', () => {
    for (const [authored, patch] of [
        [booked, prepare()],
        [billed, prepare(NS + 'entity.custom_places')],
        [billed, prepare(NS + 'entity.party')],
        [prepared, prepare()],
        [billed, prepare(AGREEMENTS, 'no')],
    ]) {
        const refused = refusalOf(authored, patch);
        strict_1.default.equal(refused.code, 'CUSTOMIZE_PREPARED_BILLS_INVALID');
    }
});
(0, node_test_1.default)('the approver reads what it does, that an owner still has to allow it, and that nothing is issued', () => {
    const words = (from, to) => (0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(from),
        to: (0, index_js_1.normalizeApplicationPackage)(to),
        storage: [],
    }).text;
    const on = words(billed, prepared);
    strict_1.default.match(on, /Prepares the draft “Agreement invoice” of each “Agreements”/u);
    strict_1.default.match(on, /until an owner does, nothing is prepared/u);
    strict_1.default.match(on, /Nothing is issued, sent or posted without that/u);
    const off = words(prepared, billed);
    strict_1.default.match(off, /No longer prepares the draft “Agreement invoice”/u);
});
(0, node_test_1.default)('the Customize form and the assistant propose the same member', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(billed));
    const offers = customization.changeKindOffers(index_js_2.preparedBillsKind, targets);
    strict_1.default.equal(offers.length, 1, 'only a record type with a price rule');
    const input = customization.changeKindFormInput(index_js_2.preparedBillsKind, offers[0], { prepare: 'whenDue' });
    strict_1.default.deepEqual(input, prepare());
    const [built] = customization.changeKindMembers(index_js_2.preparedBillsKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declarePreparedBills'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-prepared-bills',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(seen.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Prepare the monthly invoices of agreements by themselves', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
(0, node_test_1.default)('a fixed amount every month, 28 days or 3 months: whole periods, billed when each has ended', () => {
    for (const [unit, schedule, cadence] of [
        ['eachMonth', 'month', { kind: 'anniversary', months: 1 }],
        ['each28Days', 'days28', { kind: 'fixedDays', days: 28 }],
        ['eachQuarter', 'quarter', { kind: 'anniversary', months: 3 }],
    ]) {
        strict_1.default.equal(customization.usualPriceSchedule({ unit }), schedule);
        const choice = rule({ unit, schedule });
        const change = customization.draftPriceRule(booked, choice);
        const [plan] = plansOf(applied(booked, change));
        const saved = customization.pinCompiledPostings(customization.preparePatchForRecording(change), (0, index_js_1.normalizeApplicationPackage)(applied(booked, change)));
        strict_1.default.deepEqual(plan.schedule, cadence);
        strict_1.default.equal(customization.planPriceUnit(plan), unit);
        strict_1.default.ok(customization.matchesPriceRule(booked, saved));
        strict_1.default.match(customization.priceRuleSentences(booked, choice).join(' '), /charged whole, also when the agreement is stopped on its second day/u);
    }
    strict_1.default.throws(() => customization.draftPriceRule(booked, rule({ unit: 'eachQuarter', schedule: 'month' })), /billed every 3 months from the start, or once/u);
    strict_1.default.throws(() => customization.draftPriceRule(booked, rule({ also: ['day'] })), /A fixed amount that repeats is a rule of its own/u);
});
(0, node_test_1.default)('ticked on the price rule form, it is the same member, and the saved change is rebuilt from it', () => {
    const choice = rule({ prepared: true });
    const change = customization.draftPriceRule(booked, choice);
    const made = applied(booked, change);
    strict_1.default.equal((0, index_js_1.canonicalize)(made), (0, index_js_1.canonicalize)(prepared), 'the form and the change of its own make two different designs');
    const saved = customization.pinCompiledPostings(customization.preparePatchForRecording(change), (0, index_js_1.normalizeApplicationPackage)(made));
    strict_1.default.ok(customization.matchesPriceRule(booked, saved));
    strict_1.default.match(customization.priceRuleSentences(booked, choice).join(' '), /Nothing is issued or sent by itself/u);
    // BATCH-268: closed for a signed-in owner until a review of its own: its form
    // does not ask for it, and the worker takes no such part from a ready form.
    strict_1.default.ok(saved?.kind === 'changeSet');
    strict_1.default.deepEqual(saved.patches.filter((m) => !(0, staff_review_kinds_js_1.readyFormMember)(m)).map((m) => m.kind), ['declarePreparedBills']);
    strict_1.default.ok(!(0, staff_design_screen_js_1.staffDesignControls)({ kind: 'priceRule', ...choice }).some(([name]) => name === 'designPrepared'));
    // A second rule of the record type shares it.
    const fee = customization.draftPriceRule(made, rule({
        name: 'Entry fee',
        unit: 'atStart',
        schedule: 'end',
        prepared: true,
        invoice: { target: NS + 'entity.custom_agreement_invoice' },
    }));
    strict_1.default.ok(fee.kind === 'changeSet');
    strict_1.default.ok(!fee.patches.some((m) => m.kind === 'declarePreparedBills'));
});
(0, node_test_1.default)('NUMBER-OWN-1: the drafts it prepares are invoices, numbered when they are issued', () => {
    const invoice = prepared.entities.find(({ label }) => label === 'Agreement invoice');
    const refused = customization.applyCustomizationPatches(prepared, [
        {
            kind: 'declareNumbering',
            entity: String(invoice.entityId),
            label: 'My number',
            prefix: 'A',
            start: '1',
        },
    ]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(refused.message, /Agreement invoice already gets its number when it is issued/u);
});
