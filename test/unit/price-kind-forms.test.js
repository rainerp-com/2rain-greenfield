"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PRICE-KIND-1: one choice, three ways in. The Builder's form, the assistant's
 * draft and Customize's own form make the same member; the staff worker
 * rebuilds it whole; and the author and the approver read the same sentences.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_design_screen_js_1 = require("../../apps/web/src/staff-design-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const NS = 'northstar.app:';
const stored = (authored, change) => {
    const recorded = (0, index_js_2.preparePatchForRecording)(change);
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [recorded], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
    const patch = (0, index_js_2.pinCompiledPostings)(recorded, (0, index_js_1.normalizeApplicationPackage)(result.authored));
    strict_1.default.ok(patch);
    return { patch, authored: result.authored };
};
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const hires = stored(stored(base, (0, index_js_2.draftBookedRecord)(base, {
    label: 'Hires',
    customer: { target: NS + 'entity.party', label: 'Customer' },
    booked: { newLabel: 'Pumps' },
})).authored, {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Kinds',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLink',
            entity: NS + 'entity.custom_pumps',
            label: 'Kind',
            target: NS + 'entity.custom_kinds',
        },
    ],
}).authored;
const SLOT = NS + 'slot.custom_hires_pumps';
const KIND = NS + 'relation.custom_pumps_kind';
const by = { item: { slotId: SLOT }, group: KIND };
const choice = (over = {}) => ({
    record: NS + 'entity.custom_hires',
    name: 'Pump rates',
    unit: 'day',
    also: ['week', 'fourWeek'],
    eachPeriod: false,
    schedule: 'end',
    currency: 'CAD',
    customer: NS + 'relation.custom_hires_customer',
    currencyField: NS + 'field.custom_hires_currency',
    start: NS + 'field.custom_hires_starts_at',
    end: NS + 'field.custom_hires_ends_at',
    zone: 'America/Edmonton',
    slot: SLOT,
    early: 'actualEnd',
    pricedBy: by,
    invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
    ...over,
});
const bound = (change) => {
    const member = change.kind === 'changeSet' && change.patches.at(-1);
    strict_1.default.ok(member && member.kind === 'bindRatePlan');
    return member;
};
(0, node_test_1.default)('the form offers what is booked and its kind; the change names them, and no choice is the rule as it was', () => {
    const everything = new Set(hires.entities.map((e) => String(e.entityId)));
    const [target] = (0, index_js_2.priceRuleTargets)(hires, everything);
    strict_1.default.ok(target?.pricedBy?.some(({ id, label }) => id === `${SLOT}|${KIND}` &&
        label === 'each Pumps, and each Kind of Pumps'), JSON.stringify(target?.pricedBy));
    // Whoever may not read the kinds is not offered them.
    everything.delete(NS + 'entity.custom_kinds');
    strict_1.default.ok(!(0, index_js_2.priceRuleTargets)(hires, everything)[0]?.pricedBy?.some(({ id }) => id.includes(KIND)));
    const { pricedBy, ...plain } = choice();
    strict_1.default.ok(pricedBy);
    const without = (0, index_js_2.draftPriceRule)(hires, plain);
    strict_1.default.ok(!('pricedBy' in bound(without)));
    const change = (0, index_js_2.draftPriceRule)(hires, choice());
    strict_1.default.deepEqual(bound(change).pricedBy, by);
    const { authored, patch } = stored(hires, change);
    const plan = authored.billingPlans[0];
    strict_1.default.deepEqual(plan.bindings.pricedBy, {
        item: {
            source: { kind: 'booked', slotId: SLOT },
            entityId: NS + 'entity.custom_pumps',
            queryId: NS + 'query.custom_pumps_get',
            nameFieldId: NS + 'field.custom_pumps_name',
        },
        group: {
            relationId: KIND,
            entityId: NS + 'entity.custom_kinds',
            queryId: NS + 'query.custom_kinds_get',
            nameFieldId: NS + 'field.custom_kinds_name',
        },
    });
    strict_1.default.ok((0, index_js_2.matchesPriceRule)(hires, patch), 'the worker does not rebuild it');
    const gaps = stored(hires, (0, index_js_2.draftPriceRule)(hires, choice({ fillGaps: true })));
    strict_1.default.ok((0, index_js_2.matchesPriceRule)(hires, gaps.patch));
    // A change altered after it was drafted is not one the form makes.
    const altered = structuredClone(patch);
    strict_1.default.ok(altered.kind === 'changeSet');
    bound(altered).pricedBy.group =
        NS + 'relation.custom_hires_customer';
    strict_1.default.equal((0, index_js_2.matchesPriceRule)(hires, altered), false);
});
(0, node_test_1.default)('the assistant drafts the same member from the listed choices, and nothing that is not listed', () => {
    const { input, guidance } = index_js_2.DRAFTER_KINDS.bindRatePlan;
    strict_1.default.match(guidance, /Set pricedBy only when the person says/u);
    const change = (0, index_js_2.draftPriceRule)(hires, choice());
    strict_1.default.ok(change.kind === 'changeSet');
    const { schemaVersion, ...member } = bound(change);
    strict_1.default.ok(schemaVersion);
    strict_1.default.ok(input.safeParse(member).success, 'the assistant cannot draft it');
    const targets = (0, index_js_2.ratePlanBindingTargets)(stored(hires, {
        kind: 'changeSet',
        patches: change.patches.slice(0, -1),
    }).authored);
    strict_1.default.deepEqual((0, index_js_2.draftRatePlanBinding)(targets, member), bound(change));
    const refused = (over, why) => strict_1.default.throws(() => (0, index_js_2.draftRatePlanBinding)(targets, { ...member, ...over }), why);
    refused({ pricedBy: { group: NS + 'relation.custom_hires_customer' } }, /Choose what the prices of Hires go by/u);
    refused({ source: { kind: 'agreedInterval' } }, /need a rule that bills the actual time of that same booking/u);
    refused({ drafts: { ...member.drafts, wordsField: undefined } }, /say which price was used/u);
});
(0, node_test_1.default)('the author and the approver read the same: the order, what is left out, whose unit it is', () => {
    const approver = (over = {}) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(hires),
        to: (0, index_js_1.normalizeApplicationPackage)(stored(hires, (0, index_js_2.draftPriceRule)(hires, choice(over))).authored),
    }).text;
    const author = (0, index_js_2.priceRuleSentences)(hires, choice()).join(' ');
    for (const text of [author, approver()]) {
        strict_1.default.ok(text.includes('each Pumps, and each Kind of Pumps'), text);
        for (const words of [
            index_js_2.PRICED_BY_ORDER,
            index_js_2.GAPS_WORDS.leave,
            index_js_2.PRICED_BOOKED_WORDS,
        ])
            strict_1.default.ok(text.includes(words), words);
    }
    const filled = approver({ fillGaps: true });
    strict_1.default.ok(filled.includes(index_js_2.GAPS_WORDS.fromList));
    strict_1.default.ok(!filled.includes(index_js_2.GAPS_WORDS.leave));
});
(0, node_test_1.default)('the posted choice round-trips, and a form without it says one set for everything', () => {
    const posted = (of) => ({
        previewBase: 'a'.repeat(64),
        ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)({ kind: 'priceRule', ...of })),
    });
    const { eachPeriod, ...asked } = choice({ fillGaps: true });
    strict_1.default.equal(eachPeriod, false);
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(posted(asked)), {
        kind: 'priceRule',
        ...asked,
    });
    const { designPricedBy, designFillGaps, ...older } = posted(asked);
    strict_1.default.ok(designPricedBy && designFillGaps);
    const { pricedBy, fillGaps, ...before } = asked;
    strict_1.default.ok(pricedBy && fillGaps);
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(older), { kind: 'priceRule', ...before });
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...older, designPricedBy: 'a|b|c' }), null);
});
(0, node_test_1.default)('a kind of work is a link of the record itself, with no booking', () => {
    const plan = (0, index_js_2.pricePlan)({
        name: 'Work rate',
        unit: 'hour',
        schedule: 'end',
        currency: 'CAD',
    });
    strict_1.default.equal(plan.slots.length, 1);
    const { slot, early, ...agreed } = choice({
        unit: 'hour',
        also: [],
        pricedBy: { group: NS + 'relation.custom_hires_customer' },
    });
    strict_1.default.ok(slot && early);
    strict_1.default.throws(() => (0, index_js_2.draftPriceRule)(hires, agreed), /Choose what the prices of Hires go by/u, 'the customer was taken for a kind');
});
