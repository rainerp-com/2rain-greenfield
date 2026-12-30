"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * MADE-PLAN-1, part 3: a total over what a record's own button made: what is
 * offered, how it binds, what refuses it and what the approver reads.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const field_value_format_js_1 = require("../../apps/web/src/field-value-format.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const many_makers_fixture_js_1 = require("../helpers/many-makers-fixture.js");
const made_totals_fixture_js_1 = require("../helpers/made-totals-fixture.js");
const { order, invoice, field } = docgen_fixture_js_1.DOCGEN_BILL;
const before = (0, many_makers_fixture_js_1.designed)((0, made_totals_fixture_js_1.beforeMadeTotals)());
const after = (0, many_makers_fixture_js_1.designed)((0, made_totals_fixture_js_1.madeTotalsDesign)());
const bound = (authored) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
(0, node_test_1.default)('what a record’s buttons make is offered, with what is left of its amounts', () => {
    const offer = (0, made_totals_fixture_js_1.offersOn)().find((o) => o.entityId === order);
    strict_1.default.deepEqual(offer.makes.map(({ label, billed }) => [label, billed]), [
        ['Invoice', true],
        ['Supply request', false],
    ]);
    strict_1.default.ok(offer.makes[0].leftOf.some((l) => l.label === 'Whole amount'));
    // Nothing is offered on a record type without a button.
    strict_1.default.ok(!(0, made_totals_fixture_js_1.offersOn)().some((o) => o.entityId === invoice));
});
(0, node_test_1.default)('it binds in the currency the button bills in, and a formula reads it', () => {
    const binding = bound(after);
    strict_1.default.equal(binding.status, 'bound', JSON.stringify(binding).slice(0, 400));
    strict_1.default.ok(binding.status === 'bound');
    const totals = binding.binding.rollups.get(order);
    const billed = totals.find((t) => t.fieldId === made_totals_fixture_js_1.BILLED);
    strict_1.default.equal(billed.source, 'made');
    strict_1.default.ok(billed.made?.kind === 'billed');
    // Neither a draft nor a voided invoice is on the list of stages.
    strict_1.default.equal(billed.made.states.length, 3);
    strict_1.default.ok(!billed.made.states.some((s) => /_(?:draft|void)$/u.test(s)));
    strict_1.default.deepEqual(billed.made.currency, {
        fieldId: field('work_order_currency'),
    });
    strict_1.default.equal(binding.binding.totalTypes.get(made_totals_fixture_js_1.LEFT)?.currency, `stored:${field('work_order_currency')}`);
    strict_1.default.equal(totals.find((t) => t.fieldId === made_totals_fixture_js_1.RAISED)?.made?.kind, 'raised');
    strict_1.default.equal(binding.binding.madeAggregates, true);
    const plain = bound(before);
    strict_1.default.ok(plain.status === 'bound' && !plain.binding.madeAggregates);
    // What was compiled is read back exactly, and nothing beside it.
    const compiled = JSON.parse(JSON.stringify([billed]));
    strict_1.default.deepEqual((0, line_totals_js_1.parseCompiledRollups)(compiled), [billed]);
    for (const broken of [
        { ...compiled[0], made: undefined },
        { ...compiled[0], made: { ...billed.made, states: [] } },
        { ...compiled[0], maximumLines: 5 },
        { ...compiled[0], source: 'link' },
    ])
        strict_1.default.equal((0, line_totals_js_1.parseCompiledRollups)([JSON.parse(JSON.stringify(broken))]), null);
});
(0, node_test_1.default)('what it refuses, each in words', () => {
    const refused = (value, on = before) => {
        const applied = (0, index_js_2.applyCustomizationPatches)(on, [
            index_js_2.CustomizationPatchSchema.parse({
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: order,
                value: { kind: 'total', label: 'Wrong', ...value },
            }),
        ], undefined, true);
        if (applied.status === 'refused')
            return applied.message;
        const binding = bound(applied.authored);
        strict_1.default.equal(binding.status, 'refused');
        return JSON.stringify(binding);
    };
    const made = (entityId) => ({ source: { kind: 'made', entityId } });
    strict_1.default.match(refused(made(docgen_fixture_js_1.DOCGEN_BILL.client)), /No button of Work order/u);
    strict_1.default.match(refused({ ...made(invoice), aggregandFieldId: field('invoice_name') }), /it names no field/u);
    strict_1.default.match(refused(made(many_makers_fixture_js_1.REQUEST.entity)), /Choose a number/u);
    strict_1.default.match(refused({ ...made(invoice), operator: 'max', aggregandFieldId: made_totals_fixture_js_1.BILLED }), /adds up or counts/u);
    strict_1.default.match(refused({ ...made(invoice), stages: ['Draft'] }), /names no relation, condition, stage/u);
    // The form does not draft what it does not offer.
    const offers = (0, made_totals_fixture_js_1.offersOn)();
    const choice = { entityId: order, madeEntityId: invoice, label: 'X' };
    strict_1.default.equal((0, index_js_2.draftMadeTotal)(offers, { ...choice, measure: 'max' }), null);
    strict_1.default.equal((0, index_js_2.draftMadeTotal)(offers, { ...choice, measure: 'amount', leftOf: 'Nothing' }), null);
});
(0, node_test_1.default)('the approver reads what counts, in words', () => {
    const said = (0, render_js_1.renderReleaseDiff)({
        diff: { changes: [], canonicalDiffDigest: '' },
        from: (0, index_js_1.normalizeApplicationPackage)(before),
        to: (0, index_js_1.normalizeApplicationPackage)((0, many_makers_fixture_js_1.designed)([...(0, made_totals_fixture_js_1.beforeMadeTotals)(), (0, made_totals_fixture_js_1.billedChange)()])),
        storage: [],
    }).text;
    strict_1.default.match(said, /“Billed so far”.*the “Invoice” records its own buttons drafted, once they are issued: a draft counts nothing, a voided one no longer counts, and an issued credit note takes off what it gives back/u);
});
(0, node_test_1.default)('a total without a value says why, on the page and in the list', async () => {
    const record = {
        entityId: docgen_fixture_js_1.DOCGEN_BILL.order,
        recordId: 'r',
        revision: 1,
        archived: false,
        values: { [made_totals_fixture_js_1.BILLED]: null, [made_totals_fixture_js_1.LEFT]: null },
        unreadTotals: { [made_totals_fixture_js_1.BILLED]: 'tooMany', [made_totals_fixture_js_1.LEFT]: 'otherCurrency' },
    };
    strict_1.default.equal((0, field_value_format_js_1.displayFieldValue)({}, record, made_totals_fixture_js_1.BILLED, null), 'Not worked out: more than 50,000 lines');
    const { rows } = (await (0, surface_runtime_js_1.readListTotals)({
        fields: [made_totals_fixture_js_1.BILLED, made_totals_fixture_js_1.LEFT],
        records: [record],
        byRecord: true,
        read: () => Promise.resolve(record),
        text: () => 'a figure',
    }));
    strict_1.default.deepEqual(rows.get('r'), {
        [made_totals_fixture_js_1.BILLED]: { missing: 'Not worked out: more than 50,000 lines' },
        [made_totals_fixture_js_1.LEFT]: { missing: 'Not one amount: an invoice is in another currency' },
    });
});
