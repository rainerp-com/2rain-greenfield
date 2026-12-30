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
 * RUNNING-CHARGE-2: the charge so far of a billed record.
 *
 * - The figure adds up cents the billing engine returned, split into billed
 *   and not yet billed; two currencies are never summed.
 * - Customize `saveListView` `chargeSoFar` adds the column for a record type a
 *   price rule drafts charges for, caps the page at 25, refuses otherwise, and
 *   the AI drafter is offered it where the form offers it.
 * - The canonical model refuses a charge column that is not an unsorted money
 *   value over such a rule's quote.
 * - A release with the column lifts the surface reader to its rung; one
 *   without it keeps its floor.
 * - The change preview says where the number comes from and who sees it.
 */
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const billing_running_charge_js_1 = require("../../packages/canonical-model/src/billing-running-charge.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const NS = 'northstar.app';
const FIGURE = (0, index_js_1.chargeFigureId)(`${NS}:entity.custom_agreement`);
const QUOTE = `${NS}:query.custom_agreement_billing_quote`;
const rule = (over = {}) => ({
    live: [],
    drafting: [],
    currency: 'CAD',
    asOf: '2026-12-01T00:00:00.000Z',
    reviewStatus: 'due',
    charged: false,
    waitsForEnd: false,
    ...over,
});
(0, node_test_1.default)('the charge so far adds up the engine’s cents, split into billed and not yet billed', () => {
    strict_1.default.deepEqual((0, billing_running_charge_js_1.chargeSoFarOf)([
        rule({
            live: [{ cents: '21000' }],
            drafting: [{ cents: '5', currency: 'CAD' }],
        }),
        rule({
            drafting: [{ cents: '2500', currency: 'CAD' }],
            asOf: '2026-12-01T00:00:01.000Z',
            reviewStatus: 'notDue',
        }),
    ]), {
        status: 'charge',
        total: '235.05',
        billed: '210.00',
        unbilled: '25.05',
        currency: 'CAD',
        asOf: '2026-12-01T00:00:01.000Z',
        nothingDueYet: false,
        atEnd: null,
    });
    const none = (0, billing_running_charge_js_1.chargeSoFarOf)([rule({ reviewStatus: 'notDue' })]);
    strict_1.default.ok(none.status === 'charge' && none.nothingDueYet);
    strict_1.default.equal(none.total, '0.00');
    // The sentence under the figure is about what is due, and always true.
    const noteOf = (...rules) => {
        const charge = (0, billing_running_charge_js_1.chargeSoFarOf)(rules.map(rule));
        strict_1.default.ok(charge.status === 'charge');
        return (0, billing_running_charge_js_1.dueNote)(charge);
    };
    strict_1.default.equal(noteOf({ reviewStatus: 'notDue' }), 'No billing period is due yet.');
    strict_1.default.equal(noteOf({
        reviewStatus: 'notDue',
        charged: true,
        live: [{ cents: '7000' }],
    }), 'Nothing more is due now.', 'a fully billed record must not say that nothing is due yet');
    const waits = { reviewStatus: 'notDue', waitsForEnd: true };
    strict_1.default.equal(noteOf(waits), 'Billed once, when it ends.');
    strict_1.default.equal(noteOf(waits, {}), 'One part is billed once, when it ends.');
    strict_1.default.equal(noteOf({ drafting: [{ cents: '1', currency: 'CAD' }] }), '');
    for (const mixed of [
        [rule(), rule({ currency: 'USD' })],
        [rule({ drafting: [{ cents: '1', currency: 'USD' }] })],
        [],
    ])
        strict_1.default.equal((0, billing_running_charge_js_1.chargeSoFarOf)(mixed).status, 'refused');
    strict_1.default.equal((0, billing_running_charge_js_1.centsAmount)(-5n), '-0.05');
    strict_1.default.equal((0, billing_running_charge_js_1.centsAmount)(123456n), '1234.56');
});
(0, node_test_1.default)('MERGE-RECORDS-1: time that can still bring a charge names the day of its next bill; ended service names none', () => {
    const zone = 'America/Edmonton';
    const time = { kind: 'time', id: 'time' };
    const ask = (schedule, evidence, components = [time]) => {
        const next = (0, arrears_js_1.dueArrearsCycle)({ schedule, components }, { zone, periodStart: evidence.anchor, ...evidence }, { upcoming: true });
        return next && { day: next.nextBill && next.nextBill.slice(0, 10) };
    };
    const every28 = { kind: 'fixedDays', days: 28 };
    const start = '2026-06-01T06:00:00.000Z';
    const day20 = '2026-06-21T06:00:00.000Z';
    const open = { anchor: start, asOf: day20, serviceEnd: null };
    strict_1.default.deepEqual(ask(every28, open), { day: '2026-06-29' });
    strict_1.default.deepEqual(ask({ kind: 'fixedDays', days: 7 }, open), {
        day: '2026-06-22',
    });
    strict_1.default.deepEqual(ask({ kind: 'anniversary', months: 1 }, open), {
        day: '2026-07-01',
    });
    // Exactly on a boundary the cycle before it is due now: the next is named.
    strict_1.default.deepEqual(ask(every28, { ...open, asOf: '2026-06-29T06:00:00.000Z' }), { day: '2026-07-27' });
    // An end that is known and still ahead closes the cycle it falls in.
    const agreed = { ...open, serviceEnd: '2026-06-25T06:00:00.000Z' };
    strict_1.default.deepEqual(ask(every28, agreed), { day: '2026-06-25' });
    strict_1.default.deepEqual(ask({ kind: 'onServiceEnd' }, agreed), {
        day: '2026-06-25',
    });
    strict_1.default.deepEqual(ask({ kind: 'onServiceEnd' }, open), { day: null });
    // Before it starts; a fee billed in advance is owed when it does.
    const ahead = { ...open, asOf: '2026-05-20T06:00:00.000Z' };
    strict_1.default.deepEqual(ask(every28, ahead), { day: '2026-06-29' });
    const fee = {
        kind: 'fixed',
        id: 'fee',
        occurrence: {
            kind: 'recurring',
            cadence: { kind: 'anniversary', months: 1 },
        },
        timing: { when: 'advance' },
    };
    strict_1.default.deepEqual(ask(every28, ahead, [time, fee]), { day: '2026-06-01' });
    // Ended, at the very instant or before it: what it owes is due by now.
    for (const serviceEnd of [day20, start.replace('06-01', '06-10')])
        strict_1.default.equal(ask(every28, { ...open, serviceEnd }), null);
    const running = (...upcoming) => {
        const cell = (0, billing_running_charge_js_1.chargeSoFarOf)(upcoming.map((u) => rule({ upcoming: u })));
        strict_1.default.ok(cell.status === 'charge');
        return cell.running;
    };
    strict_1.default.equal(running(null, null), undefined);
    strict_1.default.deepEqual(running(null, { day: null }), { nextBill: null });
    strict_1.default.deepEqual(running({ day: '2026-07-01' }, { day: '2026-06-29' }), {
        nextBill: '2026-06-29',
    });
});
const bound = () => (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true }).authored;
const apply = (authored, patches) => customization.applyCustomizationPatches(authored, patches.map((p) => customization.CustomizationPatchSchema.parse(p)));
const listOf = (authored) => authored.surfaces.find((s) => s.surfaceId === billing_drafts_fixture_js_1.AGREEMENT_LIST)
    .list;
(0, node_test_1.default)('saveListView adds the charge so far column where a price rule drafts charges, caps the page, and refuses an unbound one', () => {
    const authored = bound();
    const view = (0, billing_drafts_fixture_js_1.chargeSoFarView)(authored);
    const applied = apply(authored, [view]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const list = listOf(applied.authored);
    const charge = list.columns.find((c) => c.charge);
    strict_1.default.deepEqual({
        label: charge.label,
        format: charge.format,
        sortable: charge.sortable,
        role: charge.role,
        query: charge.charge.query.targetId,
        field: charge.field,
    }, {
        label: 'Charge so far (before tax)',
        format: 'money',
        sortable: false,
        role: 'value',
        query: QUOTE,
        field: `${NS}:metric.custom_agreement_billing_explanation`,
    });
    strict_1.default.ok(Number(list.pageSize) <= index_js_1.RUNNING_CHARGE_PAGE_LIMIT);
    const saved = list.views.find((v) => v.label === 'Charges');
    strict_1.default.ok(saved.layout.columns.includes(String(charge.columnId)), 'the view shows the charge column');
    // A second view over the same plan reuses the one column.
    const again = apply(applied.authored, [
        { ...view, label: 'More charges' },
    ]);
    strict_1.default.equal(again.status, 'applied', JSON.stringify(again));
    strict_1.default.equal(listOf(again.authored).columns.filter((c) => c.charge).length, 1);
    // The plan exists but is not bound: refused in words, nothing saved.
    const unbound = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true })
        .authored;
    const refused = apply(unbound, [(0, billing_drafts_fixture_js_1.chargeSoFarView)(unbound)]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.message, "Nothing bills this list's record type yet. Add a price rule that drafts onto an invoice first.");
    // The form and the drafter are offered it in the same place.
    const offered = (from) => customization
        .customizationTargets(from)
        .lists.find((l) => l.surfaceId === billing_drafts_fixture_js_1.AGREEMENT_LIST)
        .savedView.columns.some(({ columnId }) => columnId === FIGURE);
    // SMART-LIST-1: as a column like any other, once.
    strict_1.default.equal(offered(authored), true);
    strict_1.default.equal(offered(unbound), false);
    strict_1.default.equal(offered(applied.authored), false);
    const { chargeSoFar, ...plain } = view;
    strict_1.default.equal(chargeSoFar, true);
    const named = { ...plain, columns: [...view.columns, FIGURE] };
    strict_1.default.equal(apply(authored, [named]).status, 'applied');
    for (const [on, twice] of [
        [authored, { ...named, chargeSoFar }],
        [applied.authored, { ...named, label: 'Twice' }],
    ]) {
        const again = apply(on, [twice]);
        strict_1.default.equal(again.status, 'refused');
        strict_1.default.match(again.message, /already/u);
    }
});
(0, node_test_1.default)('the canonical model refuses a charge so far column that is not an unsorted money value over a bound quote', () => {
    const applied = apply(bound(), [(0, billing_drafts_fixture_js_1.chargeSoFarView)(bound())]);
    strict_1.default.equal(applied.status, 'applied');
    const good = applied.authored;
    const normalize = (authored) => (0, index_js_1.normalizeApplicationPackage)({
        ...authored,
        package: {
            ...authored.package,
            provenance: 'firstParty',
        },
    });
    normalize(good);
    strict_1.default.equal((0, index_js_1.listNeedsRunningChargeReader)(listOf(good)), true);
    const mutate = (change) => {
        const copy = structuredClone(good);
        const list = listOf(copy);
        change(list, list.columns.find((c) => c.charge));
        return copy;
    };
    const refusedWith = (authored, reason) => strict_1.default.throws(() => normalize(authored), (error) => error instanceof index_js_1.CanonicalModelError &&
        error.diagnostics.some((d) => reason.test(d.rule)));
    const quoteReason = /quote of a price rule that drafts charges for the List's record type/u;
    const moneyReason = /unsorted money value/u;
    refusedWith(mutate((list) => {
        list.pageSize = index_js_1.RUNNING_CHARGE_PAGE_LIMIT + 1;
    }), /at most 25 rows a page/u);
    refusedWith(mutate((_, c) => {
        c.sortable = true;
    }), moneyReason);
    refusedWith(mutate((_, c) => {
        delete c.format;
    }), moneyReason);
    // The quote's explanation is the cell, nothing else.
    refusedWith(mutate((_, c) => {
        c.field = `${NS}:field.custom_agreement_name`;
    }), quoteReason);
    // Another query, or a quote no plan is bound through, is refused.
    refusedWith(mutate((_, c) => {
        c.charge.query.targetId =
            `${NS}:query.custom_agreement_get`;
    }), quoteReason);
    const unboundPlan = structuredClone(good);
    for (const plan of unboundPlan.billingPlans)
        if (plan.id === billing_drafts_fixture_js_1.WEEKLY_PLAN)
            plan.bindings.quoteQueryId = `${NS}:query.custom_agreement_get`;
    refusedWith(unboundPlan, quoteReason);
});
(0, node_test_1.default)('a release with a charge so far column lifts the surface reader; one without keeps its floor; the preview says who sees it', () => {
    const floorOf = (authored) => {
        const { bindings } = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true });
        // LOT-SERIAL-2: without the later rung the shipped number inputs need.
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)((0, without_line_numbers_js_1.withoutNumberInputs)(authored), bindings);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
        if (compiled.status !== 'compiled')
            throw new Error('not compiled');
        return compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    };
    const without = floorOf(bound());
    strict_1.default.ok(without < billing_js_1.RUNNING_CHARGE_SURFACE_READER, 'a release without the column moved its floor');
    const authored = bound();
    const applied = apply(authored, [(0, billing_drafts_fixture_js_1.chargeSoFarView)(authored)]);
    strict_1.default.equal(applied.status, 'applied');
    const withColumn = applied.authored;
    strict_1.default.equal(floorOf(withColumn), billing_js_1.RUNNING_CHARGE_SURFACE_READER, 'the column must raise the reader floor');
    const definition = (a) => (0, index_js_1.normalizeApplicationPackage)({
        ...a,
        package: { ...a.package, provenance: 'firstParty' },
    });
    const preview = customization.renderReleaseDiff({
        diff: {
            changes: [
                {
                    constructKind: 'surfaceDefinition',
                    changeKind: 'changed',
                    subjectId: billing_drafts_fixture_js_1.AGREEMENT_LIST,
                },
            ],
        },
        from: definition(authored),
        to: definition(withColumn),
        storage: [],
    }).text;
    strict_1.default.match(preview, /Charge so far \(before tax\) is what each row shown has been charged so far: .* people who cannot see the prices and the invoices do not see the column\. Pages show at most 25 rows\./u);
});
