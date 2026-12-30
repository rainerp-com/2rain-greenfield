"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CASH-BASIS-1: some sources ask something of every report over them, because
 * their figures go by it. The company says it once, on the form; there is no
 * default and nobody answers for it. Tried on a source no engine of ours has.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_source_report_js_1 = require("../../apps/web/src/customize-source-report.js");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const source_report_body_js_1 = require("../../packages/canonical-model/src/source-report-body.js");
const source_report_words_js_1 = require("../../packages/canonical-model/src/source-report-words.js");
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const source_report_run_js_1 = require("../../packages/postgres-provider/src/source-report-run.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const NS = 'invented.orchard';
const TIDE = `${NS}:choice.weighed`;
const crates = {
    sourceId: `${NS}:source.crates`,
    label: 'Crates of the orchard',
    row: 'one crate',
    columns: [
        { columnId: `${NS}:column.sort`, label: 'Sort', value: { kind: 'text' } },
        {
            columnId: `${NS}:column.weight`,
            label: 'Weight',
            value: { kind: 'quantity', unit: 'kg' },
            adds: true,
        },
    ],
    chooses: [
        {
            choiceId: TIDE,
            label: 'Crates are weighed',
            words: 'Ask the buyer.',
            options: [
                { optionId: 'full', label: 'with the crate' },
                { optionId: 'net', label: 'without the crate' },
            ],
        },
    ],
    parts: [
        {
            partId: `${NS}:part.all`,
            label: 'All',
            rests: { queryIds: [`${NS}:query.all`], fieldIds: [] },
        },
    ],
    speaksOf: 'now',
    companies: 'one',
    order: [],
    limits: { rows: 10 },
};
let declared = [crates];
(0, engine_sources_js_1.registerEngineSourceProvider)({ provider: NS, sources: () => declared });
const sourceOf = (id) => (id === crates.sourceId ? crates : undefined);
const choices = {
    sourceId: crates.sourceId,
    rows: { kind: 'by', columns: [{ columnId: `${NS}:column.sort` }] },
    figures: [{ columnId: `${NS}:column.weight`, label: 'Weight', show: 'net' }],
    csv: false,
};
const said = (optionId, choiceId = TIDE) => ({
    ...choices,
    chosen: [{ choiceId, optionId }],
});
const ASKS = 'Say first: “Crates are weighed” with the crate or without the crate. Ask the buyer.';
const host = {
    source: { listSurfaceId: `${NS}:surface.list` },
    label: 'Orchard',
    reports: [],
};
void (0, node_test_1.default)('a choice nobody made, one that is none, and both at once are refused', () => {
    strict_1.default.equal((0, source_report_js_1.sourceReportProblem)(choices, sourceOf), ASKS);
    strict_1.default.equal((0, source_report_js_1.sourceReportProblem)(said('both'), sourceOf), ASKS);
    strict_1.default.equal((0, source_report_js_1.sourceReportProblem)({ ...choices, chosen: ['full', 'net'].map((o) => said(o).chosen[0]) }, sourceOf), ASKS);
    strict_1.default.match((0, source_report_js_1.sourceReportProblem)({
        ...choices,
        chosen: [
            ...said('net').chosen,
            ...said('x', `${NS}:choice.no`).chosen,
        ],
    }, sourceOf), /does not ask for a choice this report makes/u);
    strict_1.default.equal((0, source_report_js_1.sourceReportProblem)(said('net'), sourceOf), null);
});
void (0, node_test_1.default)('the form asks, chooses nothing by itself, and keeps what was said', () => {
    const form = (0, source_report_designs_js_1.sentForm)((0, customize_source_report_js_1.sourceReportEditor)(host, crates, { label: 'Crates', choices }));
    strict_1.default.equal(form.chosen0, '', 'the form chose for the company');
    strict_1.default.throws(() => (0, customize_source_report_js_1.sourceReportChoices)(crates, form), { message: ASKS });
    const html = (0, customize_source_report_js_1.sourceReportEditor)(host, crates, {
        label: 'Crates',
        choices: said('net'),
    });
    strict_1.default.match(html, /Ask the buyer\./u);
    strict_1.default.deepEqual((0, customize_source_report_js_1.sourceReportChoices)(crates, (0, source_report_designs_js_1.sentForm)(html)).chosen, said('net').chosen);
    strict_1.default.ok((0, source_report_words_js_1.sourceReportWords)(crates, said('net')).includes('Crates are weighed without the crate.'));
});
void (0, node_test_1.default)('a saved report without the choice is there, shows nothing and says what is missing', async () => {
    const sources = (0, engine_sources_js_1.engineSourceIndex)({});
    const report = (0, source_report_body_js_1.openedSourceReport)(sources, choices);
    strict_1.default.ok(report, 'the report is told as gone');
    const answer = await (0, source_report_run_js_1.runSourceReport)({
        get pool() {
            throw new Error('it was read');
        },
    }, report, {});
    strict_1.default.deepEqual(answer, {
        kind: 'refused',
        why: `This report shows nothing yet. ${ASKS} It is said in Customize, on the form of this report.`,
    });
    strict_1.default.equal((0, source_report_body_js_1.makesSourceChoice)({ engine: choices }), false);
    strict_1.default.equal((0, source_report_body_js_1.makesSourceChoice)({ engine: said('net') }), true);
});
void (0, node_test_1.default)('a choice of one answer, or one offered twice, is no source', () => {
    const [one] = crates.chooses;
    for (const chooses of [
        [{ ...one, options: [one.options[0]] }],
        [one, one],
        [{ ...one, options: [one.options[0], one.options[0]] }],
    ]) {
        declared = [{ ...crates, chooses }];
        strict_1.default.equal((0, engine_sources_js_1.engineCatalogue)({}).problems.length, 1);
    }
    declared = [crates];
    strict_1.default.deepEqual((0, engine_sources_js_1.engineCatalogue)({}).problems, []);
});
