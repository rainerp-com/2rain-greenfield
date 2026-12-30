"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LABOUR-COST-2: the record page's two labour lines and the ways out that
 * cannot carry the gate. The server sends labour only to a viewer who may
 * read every entry's rate; the panel prints what it is sent and says so when
 * it is withheld. The AI's record view keeps values only, so neither labour
 * nor a rate reaches a model; a calculated value cannot name pay rates.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const costing_js_1 = require("../../apps/web/src/engine-answers/costing.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const time_clock_js_1 = require("../../apps/web/src/time-clock.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const labour_cost_fixture_js_1 = require("../helpers/labour-cost-fixture.js");
const record = (extra) => ({
    recordId: '00000000-0000-4000-8000-000000000001',
    entityId: 'northstar.app:entity.custom_job',
    revision: 1,
    values: { 'northstar.app:field.custom_job_name': 'Pump' },
    ...extra,
});
const posted = {
    status: 'available',
    cutover: '2031-01-01T00:00:00Z',
    months: [],
    totals: [
        {
            currency: 'CAD',
            revenue: '500.00',
            cost: '120.00',
            margin: '380.00',
        },
    ],
};
/** What the page says of labour; null when it says nothing. */
const labourText = (of) => (0, record_part_pages_js_1.knownText)((0, record_part_pages_js_1.drawnByDefault)((0, costing_js_1.costAnswers)({
    record: of,
    typeLabel: () => undefined,
    linkLabel: () => undefined,
    ownLabel: 'Job',
})), 'northstar.costing:source.labour');
(0, node_test_1.default)('the panel says labour is not shown when the server withholds it', () => {
    const html = labourText(record({
        costObjectProfitAndLoss: posted,
        labourCost: { status: 'withheld' },
    }));
    strict_1.default.equal(html, 'Labour cost is not shown to you.');
    strict_1.default.equal(labourText(record({ costObjectProfitAndLoss: posted })), null);
});
(0, node_test_1.default)('labour (not posted) stands without a margin of its own', () => {
    const html = labourText(record({
        costObjectProfitAndLoss: posted,
        labourCost: {
            status: 'shown',
            entries: 3,
            missing: 0,
            running: 0,
            totals: [{ currency: 'CAD', amount: '70.25', entries: 3 }],
        },
    }));
    strict_1.default.equal(html, 'Labour Currency Labour (not posted) CAD 70.25');
    strict_1.default.doesNotMatch(html, /margin|309\.75/iu);
});
(0, node_test_1.default)('hours that are in the books already are named in hours, never in money', () => {
    const html = labourText(record({
        costObjectProfitAndLoss: posted,
        labourCost: {
            status: 'shown',
            entries: 2,
            missing: 0,
            running: 0,
            totals: [],
            booked: { waiting: 5400, goods: 21600 },
        },
    }));
    strict_1.default.match(html, /1\.50 hours wait on an account in the books/u);
    strict_1.default.match(html, /6\.00 hours are in finished goods/u);
    strict_1.default.doesNotMatch(html, /CAD/u);
});
(0, node_test_1.default)('a missing rate is stated with a count, and that the margin is not shown', () => {
    const html = labourText(record({
        costObjectProfitAndLoss: posted,
        labourCost: {
            status: 'shown',
            entries: 3,
            missing: 2,
            running: 0,
            totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
        },
    }));
    strict_1.default.match(html, /CAD 30\.00/u);
    strict_1.default.match(html, /2 time entries on this record have no pay rate on their work day: labour leaves them out, and the margin is not shown\./u);
});
(0, node_test_1.default)('the AI sees record values only: never labour, a rate or a margin after labour', () => {
    const compact = (0, session_js_1.compactRecord)(record({
        costObjectProfitAndLoss: posted,
        labourCost: {
            status: 'shown',
            entries: 1,
            missing: 0,
            running: 0,
            totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
        },
    }));
    strict_1.default.deepEqual(Object.keys(compact).sort(), ['recordId', 'values'], 'the AI sees record values only');
    strict_1.default.doesNotMatch(JSON.stringify(compact), /labour|30\.00/iu);
});
(0, node_test_1.default)('a calculated value cannot read pay rates or labour', () => {
    for (const kind of ['payRates', 'labourCost', 'labour'])
        strict_1.default.equal(index_js_1.CustomizationPatchSchema.safeParse({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: 'northstar.app:entity.custom_job',
            value: { kind: 'total', label: 'Labour', source: { kind } },
        }).success, false, 'a calculated value cannot read ' + kind);
});
(0, node_test_1.default)('a clock that still runs is said beside labour', () => {
    strict_1.default.match(labourText(record({
        costObjectProfitAndLoss: posted,
        labourCost: {
            status: 'shown',
            entries: 1,
            missing: 0,
            running: 1,
            totals: [{ currency: 'JPY', amount: '1200', entries: 1 }],
        },
    })), /1 clock is still running on this record: its time is not in labour or in the margin yet\./u);
});
(0, node_test_1.default)('a mistyped pay rate is refused in its own words, never with the typed value', () => {
    const said = (code) => (0, time_clock_js_1.timeClockSentence)(code, { name: 'Ana Ruiz', payRate: true });
    strict_1.default.match(said('timeClock.rateDateRefused'), /YYYY-MM-DD/u);
    strict_1.default.match(said('timeClock.rateAmountRefused'), /up to 4 decimals/u);
    strict_1.default.match(said('timeClock.rateCurrencyUnknown'), /three capital letters/u);
    strict_1.default.match(said('timeClock.ratePersonUnknown'), /Choose the person again/u);
    strict_1.default.equal(said('timeClock.humanOnly'), 'Only a person can add a pay rate.');
    for (const code of [
        'timeClock.rateDateRefused',
        'timeClock.rateAmountRefused',
        'timeClock.rateCurrencyUnknown',
        'timeClock.ratePersonUnknown',
        'timeClock.rateRefused',
        'timeClock.endpointUnavailable',
    ])
        strict_1.default.match(said(code), /^The pay rate was not added/u, code);
    strict_1.default.equal((0, time_clock_js_1.timeClockSentence)('anything.else', { name: 'Ana Ruiz' }), 'Time could not be recorded. Try again.');
});
(0, node_test_1.default)('the Pay rates list opens on a click and says which rate is in force', () => {
    const row = {
        lineId: '00000000-0000-4000-8000-000000000009',
        workerRecordId: '00000000-0000-4000-8000-000000000008',
        personName: 'Ana <Ruiz>',
        effectiveFrom: '2031-05-01',
        rate: '60.00',
        currency: 'CAD',
        addedBy: 'Olive Owner',
        state: 'inForce',
    };
    const html = (0, surface_composition_js_1.renderPayRates)([
        row,
        { ...row, personName: null, state: 'corrected' },
    ]);
    strict_1.default.match(html, /<details><summary>Show 2 pay rates in this company/u);
    strict_1.default.match(html, /<td>Ana &lt;Ruiz&gt;<\/td><td>2031-05-01<\/td><td>60\.00<\/td><td>CAD<\/td><td>Olive Owner<\/td><td>In force<\/td>/u);
    strict_1.default.match(html, /Name not shown to you.*Replaced by a correction/u);
    strict_1.default.match((0, surface_composition_js_1.renderPayRates)([]), /No pay rate has been added/u);
});
(0, node_test_1.default)("a Task's journal stores a read-back without labour", () => {
    const kept = (0, surface_composition_js_1.journalReadBack)(record({
        costObjectProfitAndLoss: posted,
        labourCost: {
            status: 'shown',
            entries: 1,
            missing: 0,
            running: 0,
            totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
        },
    }));
    strict_1.default.doesNotMatch(JSON.stringify(kept), /labour|30\.00/iu, 'a labour figure is written down in a Task journal');
    strict_1.default.match(JSON.stringify(kept), /Pump/u);
});
(0, node_test_1.default)('a report offers no pay rate or labour, and refuses one named by hand', () => {
    const definition = (0, labour_cost_fixture_js_1.labourCostAuthored)((0, labour_cost_fixture_js_1.readApp)());
    let offers = 0;
    for (const surface of definition.surfaces) {
        const offer = (0, declared_report_js_1.reportOffer)(definition, String(surface.surfaceId));
        if (!offer)
            continue;
        offers += 1;
        strict_1.default.doesNotMatch(JSON.stringify(offer.fields), /pay.?rate|labour/iu);
        for (const fieldId of [
            'northstar.app:field.custom_repair_order_labour_cost',
            'northstar.app:input.custom_repair_order_set_rate_rate',
        ])
            strict_1.default.equal((0, declared_report_js_1.resolveReportChoices)(offer, {
                dimensions: [],
                filters: [],
                measures: [
                    {
                        measureId: 'northstar.app:measure.custom_labour',
                        label: 'Labour',
                        kind: 'aggregate',
                        operator: { kind: 'sum', fieldId },
                    },
                ],
                outputs: [{ kind: 'table' }],
            }), fieldId);
    }
    strict_1.default.ok(offers > 0, 'the release offers at least one report source');
});
