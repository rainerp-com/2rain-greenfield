"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * REPORT-OPENS-1: whatever the form of a report offers can be saved, on every
 * list of a company's design, one offer at a time; and what is refused is said
 * with the name of the field. State is a field the compiler adds: the written
 * design does not have it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_report_js_1 = require("../../apps/web/src/customize-report.js");
const report_papers_js_1 = require("../../packages/canonical-model/src/report-papers.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const report_opens_design_js_1 = require("../helpers/report-opens-design.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const { authored } = (0, three_in_one_setup_js_1.composeSteps)([...several_units_steps_js_1.UNIT_STEPS, several_units_steps_js_1.price]);
const finished = (0, catalog_definition_js_1.catalogDefinition)(authored);
/** Drafted as the form drafts it and checked as the save checks it. */
function saved(target, choices) {
    const patch = (0, report_revision_js_1.draftReport)(target, 'Offer', {
        ...(target.grain === 'line' && { grain: 'line' }),
        filters: [],
        outputs: [{ kind: 'table' }],
        ...choices,
    });
    const def = { ...authored, surfaces: [...authored.surfaces] };
    return (0, report_revision_js_1.applyReportRevision)(def, patch, false, () => finished);
}
(0, node_test_1.default)('every offer of the form can be saved', () => {
    let offers = 0;
    for (const target of (0, report_revision_js_1.reportTargets)(finished)) {
        const count = [(0, customize_report_js_1.measureChoices)(target)[0].value];
        const dims = (0, customize_report_js_1.dimensionChoices)(target, '');
        const first = dims[0];
        if (!first)
            continue;
        const other = (fieldId) => dims.find((d) => d.value.fieldId !== fieldId)?.value;
        const tried = (label, choices) => {
            offers += 1;
            let problem;
            try {
                problem = saved(target, choices);
            }
            catch (error) {
                problem = String(error);
            }
            strict_1.default.equal(problem, null, `${target.label}: ${label}`);
        };
        for (const d of dims)
            tried(d.label, { dimensions: [d.value], measures: count });
        for (const m of (0, customize_report_js_1.measureChoices)(target))
            tried(m.label, { dimensions: [first.value], measures: [m.value] });
        for (const f of (0, customize_report_js_1.allFields)(target))
            for (const kind of [
                'equals',
                ...(f.operand.type === 'choice' ? ['membership'] : []),
                ...(f.operand.basis && !f.operand.via ? ['dateRange'] : []),
            ])
                tried(`filter ${f.label} ${kind}`, {
                    dimensions: [first.value],
                    measures: count,
                    filters: [{ kind, ...(0, customize_report_js_1.at)(f) }],
                });
        for (const c of (0, customize_report_js_1.columnChoices)(target, '')) {
            const { fieldId, kind } = c.value;
            const row = other(fieldId);
            if (row)
                tried(`columns ${c.label}`, {
                    dimensions: [row],
                    measures: count,
                    columns: c.value,
                    ...(kind === 'calendar' && {
                        filters: [{ kind: 'dateRange', fieldId }],
                    }),
                });
        }
    }
    strict_1.default.ok(offers > 500, `only ${String(offers)} offers were tried`);
});
(0, node_test_1.default)('a refusal names the field and never its ID', () => {
    const target = (0, report_opens_design_js_1.targetOn)(authored, several_units_steps_js_1.INVOICE);
    const patch = (0, report_revision_js_1.draftReport)(target, 'By state', {
        dimensions: [{ kind: 'direct', fieldId: report_opens_design_js_1.STATE }],
        measures: [(0, customize_report_js_1.measureChoices)(target)[0].value],
        filters: [],
        outputs: [{ kind: 'table' }],
    });
    // Without the finished design this is the refusal of the finding.
    strict_1.default.equal((0, report_revision_js_1.applyReportRevision)({ ...authored, surfaces: [...authored.surfaces] }, patch, false), report_opens_design_js_1.STATE);
    strict_1.default.match((0, report_revision_js_1.reportProblemWords)(finished, report_opens_design_js_1.STATE), /^“State” cannot be used/u);
    strict_1.default.throws(() => (0, report_revision_js_1.draftReport)(target, 'Wrong', {
        dimensions: [{ kind: 'direct', fieldId: report_opens_design_js_1.STATE }],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_wrong',
                label: 'Wrong',
                operator: { kind: 'sum', fieldId: report_opens_design_js_1.STATE },
            },
        ],
        filters: [],
        outputs: [{ kind: 'table' }],
    }), /“State” cannot be used here the way it was chosen/u);
});
(0, node_test_1.default)('money of papers leaves void ones out, and only that', () => {
    const target = (0, report_opens_design_js_1.targetOn)(authored, several_units_steps_js_1.INVOICE);
    const draft = (form) => (0, customize_report_js_1.reportSubmission)([target], {
        surface: target.source.listSurfaceId,
        prior: '',
        label: 'R',
        group0: JSON.stringify({ kind: 'direct', fieldId: report_opens_design_js_1.STATE }),
        ...form,
    }).body;
    const total = JSON.stringify((0, customize_report_js_1.measureChoices)(target).find((m) => m.label === 'Sum Total').value);
    const count = JSON.stringify((0, customize_report_js_1.measureChoices)(target)[0].value);
    const kept = { ...(0, report_papers_js_1.voidPapersOf)(finished, (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE)) };
    strict_1.default.ok(kept.stateId);
    const papers = (body) => 'voidPapers' in body ? body.voidPapers : undefined;
    strict_1.default.deepEqual(papers(draft({ measure0: total })), kept);
    strict_1.default.equal(papers(draft({ measure0: total, voidPapers: 'on' })), undefined);
    strict_1.default.equal(draft({ measure0: count }).version, 'grouped-report/v1');
    // A record type of the company's own has no void papers.
    strict_1.default.equal((0, report_opens_design_js_1.targetOn)(authored, several_units_steps_js_1.ORDER).voidPapers, undefined);
});
(0, node_test_1.default)('what writes a paper: a price rule on a line, a bill button, Collect', () => {
    strict_1.default.deepEqual((0, report_papers_js_1.raisedFromTypes)(finished, (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE)), [
        (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER),
        (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT),
    ]);
    const button = (target, sourceEntityId) => (0, report_papers_js_1.raisedFromTypes)({
        relations: [
            { relationId: 'lines', sourceEntity: { targetId: 'job_lines' } },
        ],
        documentGenerations: [{ sourceEntityId, target }],
    }, 'invoice');
    strict_1.default.deepEqual(button({
        kind: 'bill',
        documentEntityId: 'invoice',
        lines: { relationId: 'lines' },
    }, 'job'), ['job', 'job_lines']);
    strict_1.default.deepEqual(button({ kind: 'collect', sources: [{ entityId: 'visit' }] }, 'invoice'), ['visit']);
    strict_1.default.deepEqual(button({ kind: 'bill', documentEntityId: 'bill', lines: {} }, 'job'), []);
});
