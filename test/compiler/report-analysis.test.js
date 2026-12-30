"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const use_orders_design_js_1 = require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const declared_report_v2_js_1 = require("../../packages/canonical-model/src/declared-report-v2.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const measure_revision_js_1 = require("../../packages/customization/src/measure-revision.js");
const helpers_js_1 = require("./helpers.js");
const report_analysis_fixture_js_1 = require("../helpers/report-analysis-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const asOf = { businessDate: report_analysis_fixture_js_1.AGING_AS_OF, zone: 'UTC', boundary: '00:00:00' };
const due = report_analysis_fixture_js_1.AGING_DUE_DATES;
const count = { id: 'count', operator: 'count', scale: 0 };
(0, node_test_1.default)('the packet aging fixture lands 1, 2, 2, 2 and 1 with day 90 in exactly one band', () => {
    const result = (0, index_js_1.evaluateReportFacts)([
        {
            operand: 'due',
            kind: 'age',
            type: 'date',
            bands: index_js_1.DEFAULT_AGE_BANDS,
        },
    ], [count], [...due.map((d) => ({ due: d })), { due: null }], asOf);
    strict_1.default.deepEqual(result.groups.map((g) => [g.keys[0], g.cells[0].value]), [
        ['not_due', '1'],
        ['d0_30', '2'],
        ['d31_60', '2'],
        ['d61_90', '2'],
        ['d91', '1'],
        [null, '1'],
    ]);
    // R8: a finite dimension emits typed zero rows for its empty members.
    const empty = (0, index_js_1.evaluateReportFacts)([{ operand: 'due', kind: 'age', type: 'date', bands: index_js_1.DEFAULT_AGE_BANDS }], [
        count,
        { id: 'least', operator: 'min', operand: 'due', scale: 0, type: 'date' },
    ], [], asOf);
    strict_1.default.equal(empty.groups.length, 6);
    strict_1.default.ok(empty.groups.every((g) => g.cells[0].value === '0' && g.cells[1].value === null));
    strict_1.default.equal(empty.totals[0].cells[1].value, null);
    strict_1.default.equal((0, index_js_1.ageBandProblem)(index_js_1.DEFAULT_AGE_BANDS), null);
    const gap = index_js_1.DEFAULT_AGE_BANDS.map((b) => b.bandId === 'd31_60' ? { ...b, from: 32 } : b);
    strict_1.default.match((0, index_js_1.ageBandProblem)(gap), /gap or overlaps/u);
    const overlap = index_js_1.DEFAULT_AGE_BANDS.map((b) => b.bandId === 'd31_60' ? { ...b, from: 30 } : b);
    strict_1.default.match((0, index_js_1.ageBandProblem)(overlap), /gap or overlaps/u);
});
(0, node_test_1.default)('periods use the company calendar: Monday weeks, civil dates never zoned, instants through DST at the day boundary', () => {
    strict_1.default.equal((0, index_js_1.calendarKey)('2026-11-22', 'week'), '2026-11-16');
    strict_1.default.equal((0, index_js_1.calendarKey)('2026-11-23', 'week'), '2026-11-23');
    strict_1.default.equal((0, index_js_1.calendarKey)('2026-11-30', 'month'), '2026-11');
    const toronto = {
        businessDate: '2026-11-20',
        zone: 'America/Toronto',
        boundary: '04:00:00',
    };
    // A civil-encoded instant is its UTC date whatever the company zone.
    strict_1.default.equal((0, index_js_1.businessDateOf)('2026-11-01T00:00:00.000Z', 'instant', 'civilDate', toronto), '2026-11-01');
    // Fall back, 2026-11-01: 07:30Z is 02:30 EST, before the 04:00 boundary.
    strict_1.default.equal((0, index_js_1.businessDateOf)('2026-11-01T07:30:00.000Z', 'instant', 'instant', toronto), '2026-10-31');
    strict_1.default.equal((0, index_js_1.businessDateOf)('2026-11-01T09:30:00.000Z', 'instant', 'instant', toronto), '2026-11-01');
    // Spring forward, 2026-03-08: 08:30Z is 04:30 EDT (after), 07:30Z is 03:30 EDT.
    strict_1.default.equal((0, index_js_1.businessDateOf)('2026-03-08T08:30:00.000Z', 'instant', 'instant', toronto), '2026-03-08');
    strict_1.default.equal((0, index_js_1.businessDateOf)('2026-03-08T07:30:00.000Z', 'instant', 'instant', toronto), '2026-03-07');
});
(0, node_test_1.default)('averages carry the exact ratio and their total is recomputed from sum and count; distinct totals come from the full set', () => {
    const avg = {
        id: 'avg',
        operator: 'average',
        operand: 'v',
        scale: 2,
        type: 'decimal',
    };
    const distinct = {
        id: 'd',
        operator: 'distinctCount',
        operand: 'who',
        scale: 0,
        type: 'text',
    };
    const facts = [
        { g: 'a', v: '1.00', who: 'x' },
        { g: 'a', v: '2.00', who: 'y' },
        { g: 'b', v: '10.00', who: 'x' },
        { g: 'b', v: null, who: 'x' },
    ];
    const r = (0, index_js_1.evaluateReportFacts)([{ operand: 'g', kind: 'direct', type: 'text' }], [avg, distinct], facts, asOf);
    strict_1.default.deepEqual(r.groups.map((g) => [g.keys[0], g.cells[0].value, g.cells[1].value]), [
        ['a', '1.50', '2'],
        ['b', '10.00', '1'],
    ]);
    // 13.00 / 3 rounds half-even to 4.33; the mean of group means would be 5.75,
    // and adding group distinct counts would give 3.
    strict_1.default.deepEqual(r.totals[0].cells[0], {
        measureId: 'avg',
        value: '4.33',
        exact: { sum: '13.00', count: 3 },
        recordsWithoutMeasure: 1,
    });
    strict_1.default.equal(r.totals[0].cells[1].value, '2');
    const half = (0, index_js_1.evaluateReportFacts)([], [{ ...avg, scale: 0 }], [{ v: '1' }, { v: '2' }, { v: '3' }, { v: '4' }], asOf);
    strict_1.default.equal(half.totals[0].cells[0].value, '2', '2.5 rounds to even');
});
// --- Releases --------------------------------------------------------------
// LOT-SERIAL-2: without the later rung its number inputs need.
const def = (0, without_line_numbers_js_1.withoutNumberInputs)((0, use_orders_design_js_1.ordersDesign)());
delete def.staffRoles;
const app = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
async function compileHead(chain) {
    const result = await (0, index_js_3.compileInSandbox)({
        base: def,
        tip: (0, index_js_3.serializeRelease)(app),
        chain,
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', 'northstar.app:package.application'),
    });
    strict_1.default.ok(result.status === 'compiled', result.status === 'compiled' ? '' : JSON.stringify(result));
    return (0, index_js_3.parseSerializedRelease)(result.steps.at(-1).release).compiled;
}
const floor = (compiled) => compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
const registrations = (compiled) => (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).groupedReports;
const targetFor = (catalog, query) => (0, report_revision_js_1.reportTargets)(catalog).find((t) => t.source.queryId.endsWith(query));
const invoices = targetFor(def, ':query.customer_invoice_list');
const field = (t, end) => t.fields.find((f) => f.operand.fieldId.endsWith(end)).operand.fieldId;
(0, node_test_1.default)('slice-1 choices keep their v1 body, member and floor; an age dimension rides v2 at its own rung', async () => {
    const v1 = (0, report_revision_js_1.draftReport)(invoices, 'Balance by customer', index_js_1.ReportChoicesSchema.parse({
        grain: 'record',
        dimensions: [
            { kind: 'direct', fieldId: field(invoices, '_customer_party_id') },
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_balance',
                label: 'Balance',
                operator: { kind: 'sum', fieldId: field(invoices, '_balance') },
            },
        ],
        outputs: [{ kind: 'table' }],
    }));
    strict_1.default.equal(v1.version, 'report-revision/v1');
    strict_1.default.equal(v1.body.version, 'grouped-report/v1');
    strict_1.default.ok(!('links' in v1.body));
    const before = await compileHead([v1]);
    strict_1.default.ok(floor(before) >= declared_report_js_1.DECLARED_REPORT_READER);
    strict_1.default.ok(floor(before) < declared_report_v2_js_1.REPORT_ANALYSIS_READER);
    strict_1.default.ok(!('links' in registrations(before)[0]));
    const aging = (0, report_revision_js_1.draftReport)(invoices, 'Aging', index_js_1.ReportChoicesSchema.parse({
        dimensions: [
            {
                kind: 'age',
                fieldId: field(invoices, '_due_date'),
                bands: index_js_1.DEFAULT_AGE_BANDS,
                absentLabel: 'No due date',
            },
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_count',
                label: 'Count',
                operator: { kind: 'count' },
            },
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_balance',
                label: 'Balance',
                operator: { kind: 'sum', fieldId: field(invoices, '_balance') },
            },
        ],
        outputs: [{ kind: 'table' }, { kind: 'csv' }],
    }));
    strict_1.default.equal(aging.version, 'report-revision/v2');
    strict_1.default.equal(aging.body.version, 'grouped-report/v2');
    const compiled = await compileHead([aging]);
    strict_1.default.equal(floor(compiled), declared_report_v2_js_1.REPORT_ANALYSIS_READER);
    const [registration] = registrations(compiled);
    strict_1.default.deepEqual(registration.links, []);
    strict_1.default.deepEqual(registration.measures.map((m) => m.operator.kind), ['count', 'sum']);
    // R5: the member version names the body vocabulary, and an unknown variant
    // refuses the whole patch, inside a change set too.
    const mislabelled = { ...aging, version: 'report-revision/v1' };
    const applied = (0, index_js_3.applyCustomizationPatches)(def, [mislabelled]);
    strict_1.default.equal(applied.status, 'refused');
    const unknown = structuredClone(aging);
    unknown.body.dimensions[0].kind = 'quarter';
    strict_1.default.equal(index_js_3.CustomizationPatchSchema.safeParse(unknown).success, false);
    strict_1.default.equal(index_js_3.CustomizationPatchSchema.safeParse({
        kind: 'changeSet',
        patches: [v1, unknown],
    }).success, false);
});
(0, node_test_1.default)('Invoice lines report one row per line with the invoice as required parent; a header balance summed per line refuses in preview', () => {
    const lines = targetFor(def, ':query.customer_invoice_line_list');
    strict_1.default.equal(lines.grain, 'line');
    const parent = lines.links.find((l) => l.parent);
    strict_1.default.ok(parent.link.required);
    strict_1.default.equal(parent.link.entityId, invoices.source.entityId);
    const via = parent.link.via;
    const balance = parent.fields.find((f) => f.operand.fieldId.endsWith('_balance')).operand;
    const choices = (operator) => index_js_1.ReportChoicesSchema.parse({
        grain: 'line',
        dimensions: [{ kind: 'direct', fieldId: field(lines, '_item_id') }],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_lines',
                label: 'Lines',
                operator: { kind: 'count' },
            },
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_invoices',
                label: 'Invoices',
                operator,
            },
        ],
        outputs: [{ kind: 'table' }],
    });
    const report = (0, report_revision_js_1.draftReport)(lines, 'Lines and invoices', choices({ kind: 'distinctTargets', via }));
    strict_1.default.equal(report.body.version, 'grouped-report/v2');
    strict_1.default.ok(report.body.version === 'grouped-report/v2');
    strict_1.default.equal(report.body.source.grain, 'line');
    strict_1.default.deepEqual(report.body.links.map((l) => [l.via, l.required]), [[via, true]]);
    // The header's invoice date carries no currency, so the fan-out rule alone
    // refuses its maximum per line.
    const invoiceDate = parent.fields.find((f) => f.operand.fieldId.endsWith('_invoice_date')).operand.fieldId;
    strict_1.default.throws(() => (0, report_revision_js_1.draftReport)(lines, 'Fan-out', choices({ kind: 'max', fieldId: invoiceDate, via })), /would repeat once per line/u);
    // A header balance is refused twice over: by the fan-out rule and because
    // its currency binding is not local to the line.
    strict_1.default.throws(() => (0, report_revision_js_1.draftReport)(lines, 'Fan-out', choices({ kind: 'sum', fieldId: balance.fieldId, via })), /would repeat once per line/u);
    // The same header balance is measurable at its own grain.
    strict_1.default.ok(balance.currency);
});
const tenantTypes = report_analysis_fixture_js_1.reportAnalysisTypes;
(0, node_test_1.default)('a tenant Inspection groups by a linked Site field, counts distinct sites, and an approved measure is reused by ID and contract', async () => {
    const applied = (0, index_js_3.applyCustomizationPatches)(def, [tenantTypes]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const t = targetFor(applied.authored, ':query.custom_inspection_list');
    strict_1.default.equal(t.grain, 'record');
    const siteLink = t.links.find((l) => l.link.entityId.endsWith('custom_site'));
    strict_1.default.equal(siteLink.link.required, false);
    const region = siteLink.fields.find((f) => f.operand.fieldId.endsWith('_region')).operand;
    const score = field(t, '_score');
    const trial = (0, measure_revision_js_1.draftMeasure)(t, 'Average score', 'trial', {
        kind: 'average',
        fieldId: score,
    });
    // An approval is exactly the trialled candidate; a new measure cannot skip
    // the trial.
    strict_1.default.throws(() => (0, measure_revision_js_1.draftMeasure)(t, 'Skipped', 'approved', { kind: 'count' }), /Trial a new measure/u);
    const afterTrial = (0, index_js_3.applyCustomizationPatches)(applied.authored, [trial]);
    strict_1.default.ok(afterTrial.status === 'applied', JSON.stringify(afterTrial));
    const t2 = targetFor(afterTrial.authored, ':query.custom_inspection_list');
    strict_1.default.equal(t2.measures.length, 0, 'a trial confers nothing on reports');
    const approve = (0, measure_revision_js_1.draftMeasure)(t2, 'Average score', 'approved', undefined, trial.measureId);
    strict_1.default.equal(approve.contractDigest, trial.contractDigest);
    // A self-consistent approval of a different contract than the trial refuses.
    const tampered = (0, measure_revision_js_1.draftMeasure)(t2, 'Average score', 'approved', { kind: 'count' }, trial.measureId);
    strict_1.default.notEqual(tampered.contractDigest, trial.contractDigest);
    strict_1.default.equal((0, index_js_3.applyCustomizationPatches)(afterTrial.authored, [
        tampered,
    ]).status, 'refused');
    const approved = (0, index_js_3.applyCustomizationPatches)(afterTrial.authored, [approve]);
    strict_1.default.ok(approved.status === 'applied');
    const t3 = targetFor(approved.authored, ':query.custom_inspection_list');
    strict_1.default.deepEqual(t3.measures.map((m) => [m.measureId, m.contractDigest]), [[trial.measureId, trial.contractDigest]]);
    const bound = (label) => (0, report_revision_js_1.draftReport)(t3, label, index_js_1.ReportChoicesSchema.parse({
        dimensions: [
            { kind: 'direct', fieldId: region.fieldId, via: region.via },
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_sites',
                label: 'Sites',
                operator: { kind: 'distinctTargets', via: siteLink.link.via },
            },
            {
                kind: 'approved',
                measureId: trial.measureId,
                contractDigest: trial.contractDigest,
            },
        ],
        outputs: [{ kind: 'table' }],
    }));
    const first = bound('By region');
    const second = bound('Again by region');
    const compiled = await compileHead([
        tenantTypes,
        trial,
        approve,
        first,
        second,
    ]);
    strict_1.default.equal(floor(compiled), declared_report_v2_js_1.REPORT_MEASURE_READER);
    const regs = registrations(compiled);
    const reports = regs.filter((r) => r.kind !== 'measure');
    strict_1.default.equal(reports.length, 2);
    for (const r of reports) {
        strict_1.default.deepEqual(r.links.map((l) => [l.via, l.legalEntity]), [[siteLink.link.via, true]]);
        strict_1.default.deepEqual(r.measures[1], {
            measureId: trial.measureId,
            label: 'Average score',
            operator: { kind: 'average', fieldId: score },
            approved: { contractDigest: trial.contractDigest },
        });
    }
    strict_1.default.equal(regs.filter((r) => r.kind === 'measure').length, 1);
    // Retiring the measure while a report binds it refuses the release; retiring
    // the consumers in the same ordered change set admits it.
    const retire = (0, measure_revision_js_1.draftMeasure)(t3, 'Average score', 'retired', undefined, trial.measureId);
    await strict_1.default.rejects(compileHead([tenantTypes, trial, approve, first, retire]), /REPORT_BINDING_UNAVAILABLE|REPORT_MEASURE_UNAVAILABLE|rejected|refused/u);
    const withFirst = (0, index_js_3.applyCustomizationPatches)(approved.authored, [first]);
    strict_1.default.ok(withFirst.status === 'applied');
    const t4 = targetFor(withFirst.authored, ':query.custom_inspection_list');
    const retireFirst = (0, report_revision_js_1.draftReport)(t4, 'By region', undefined, first.reportId, 'retired');
    await compileHead([
        tenantTypes,
        trial,
        approve,
        first,
        index_js_3.CustomizationPatchSchema.parse({
            kind: 'changeSet',
            patches: [retireFirst, retire],
        }),
    ]);
    // A retired measure ID is never reused.
    const afterRetire = (0, index_js_3.applyCustomizationPatches)(approved.authored, [retire]);
    strict_1.default.ok(afterRetire.status === 'applied');
    const revived = {
        ...trial,
        predecessorDigest: null,
        revisionId: crypto.randomUUID(),
    };
    strict_1.default.equal((0, index_js_3.applyCustomizationPatches)(afterRetire.authored, [
        revived,
    ]).status, 'refused');
});
(0, node_test_1.default)('fix round: a line source is offered only with its declared parent, and a stored line body without it is refused', () => {
    const all = (0, report_revision_js_1.reportTargets)(def);
    for (const t of all.filter((t) => t.grain === 'line'))
        strict_1.default.ok(t.links.some((l) => l.parent && l.link.required), t.source.listSurfaceId + ' is offered without its parent');
    const lines = targetFor(def, ':query.customer_invoice_line_list');
    const report = (0, report_revision_js_1.draftReport)(lines, 'Lines', index_js_1.ReportChoicesSchema.parse({
        grain: 'line',
        dimensions: [{ kind: 'direct', fieldId: field(lines, '_item_id') }],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_lines',
                label: 'Lines',
                operator: { kind: 'count' },
            },
        ],
        outputs: [{ kind: 'table' }],
    }));
    strict_1.default.ok(report.body.version === 'grouped-report/v2');
    strict_1.default.equal((0, declared_report_js_1.reportBindingProblem)(def, report.body), null);
    strict_1.default.match(String((0, declared_report_js_1.reportBindingProblem)(def, {
        ...report.body,
        links: [],
    })), /parent record type/u);
});
(0, node_test_1.default)('fix round: a linked report keeps its pinned list when another list of the target is added or a label changes (rule 10)', () => {
    const applied = (0, index_js_3.applyCustomizationPatches)(def, [tenantTypes]);
    strict_1.default.ok(applied.status === 'applied');
    const t = targetFor(applied.authored, ':query.custom_inspection_list');
    const site = t.links.find((l) => l.link.entityId.endsWith('custom_site'));
    const report = (0, report_revision_js_1.draftReport)(t, 'By region', index_js_1.ReportChoicesSchema.parse({
        dimensions: [
            {
                kind: 'direct',
                fieldId: 'northstar.app:field.custom_site_region',
                via: site.link.via,
            },
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_count',
                label: 'Count',
                operator: { kind: 'count' },
            },
        ],
        outputs: [{ kind: 'table' }],
    }));
    const changed = structuredClone(applied.authored);
    const list = changed.surfaces.find((s) => s.surfaceId === site.link.listSurfaceId);
    // A second List on the same query whose ID sorts first.
    changed.surfaces.push({
        ...structuredClone(list),
        surfaceId: 'northstar.app:surface.aaa_site_list',
    });
    changed.fields.find((f) => f.fieldId === 'northstar.app:field.custom_site_region').label = 'Area';
    strict_1.default.equal((0, declared_report_js_1.reportBindingProblem)(changed, report.body), null);
});
(0, node_test_1.default)('fix round: finite zero fill past the group ceiling refuses in preview; money averages round at the minor unit; Vendor Bills age', () => {
    const dims = (n) => ['_state', '_payment_terms'].slice(0, n).map((end) => ({
        kind: 'direct',
        fieldId: field(invoices, end),
    }));
    const choices = (n) => index_js_1.ReportChoicesSchema.parse({
        dimensions: [
            {
                kind: 'age',
                fieldId: field(invoices, '_due_date'),
                bands: index_js_1.DEFAULT_AGE_BANDS,
                absentLabel: 'No due date',
            },
            ...dims(n),
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_balance',
                label: 'Balance',
                operator: { kind: 'sum', fieldId: field(invoices, '_balance') },
            },
        ],
        outputs: [{ kind: 'table' }],
    });
    strict_1.default.throws(() => (0, report_revision_js_1.draftReport)(invoices, 'Too wide', choices(2)), /500-group ceiling/u);
    (0, report_revision_js_1.draftReport)(invoices, 'Narrow enough', choices(0));
    const cad = {
        id: 'mean',
        operator: 'average',
        operand: 'v',
        scale: 18,
        type: 'decimal',
        currency: { kind: 'stored', fieldId: 'c', codes: ['CAD'] },
    };
    const r = (0, index_js_1.evaluateReportFacts)([], [cad], [
        { v: '1.00', c: 'CAD' },
        { v: '2.25', c: 'CAD' },
    ], asOf);
    strict_1.default.deepEqual([r.totals[0].cells[0].value, r.totals[0].cells[0].exact], ['1.62', { sum: '3.250000000000000000', count: 2 }]);
    const bills = targetFor(def, ':query.vendor_bill_list');
    const aging = (0, report_revision_js_1.draftReport)(bills, 'Payables aging', index_js_1.ReportChoicesSchema.parse({
        dimensions: [
            {
                kind: 'age',
                fieldId: field(bills, '_due_date'),
                bands: index_js_1.DEFAULT_AGE_BANDS,
                absentLabel: 'No due date',
            },
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_balance',
                label: 'Balance',
                operator: { kind: 'sum', fieldId: field(bills, '_balance') },
            },
        ],
        outputs: [{ kind: 'table' }],
    }));
    strict_1.default.equal(aging.body.version, 'grouped-report/v2');
});
// Fix 2 (D1). Vendor Bill dates are posting instants (bill_date is stamped at
// post; due_date adds whole days to it). A fixture at T00:00:00Z reads the same
// under either basis, so these cases post in the local evening: in Edmonton
// (UTC-6 all year since IANA 2026c) 01:00Z is still the previous local day.
(0, node_test_1.default)('local evening: a Vendor Bill posted in the Edmonton evening buckets by its local month and ages from its local due date', async () => {
    const bills = targetFor(def, ':query.vendor_bill_list');
    const billDate = field(bills, '_bill_date');
    const dueDate = field(bills, '_due_date');
    const report = (0, report_revision_js_1.draftReport)(bills, 'Payables by month and age', index_js_1.ReportChoicesSchema.parse({
        dimensions: [
            { kind: 'calendar', fieldId: billDate, unit: 'month' },
            {
                kind: 'age',
                fieldId: dueDate,
                bands: index_js_1.DEFAULT_AGE_BANDS,
                absentLabel: 'No due date',
            },
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_count',
                label: 'Count',
                operator: { kind: 'count' },
            },
        ],
        outputs: [{ kind: 'table' }],
    }));
    strict_1.default.equal(report.body.version, 'grouped-report/v2');
    // The compiled registration carries the declared basis to the reader; map
    // it to reference dimensions exactly as the provider does.
    const [registration] = registrations(await compileHead([report]));
    const column = (fieldId) => registration.columns.find((c) => c.fieldId === fieldId);
    const dims = report.body.dimensions.map((d) => {
        const c = column(d.fieldId);
        return {
            operand: d.fieldId,
            kind: d.kind,
            type: c.type,
            ...(c.basis && { basis: c.basis }),
            ...(d.kind === 'calendar' && { unit: d.unit }),
            ...(d.kind === 'age' && { bands: d.bands }),
        };
    });
    // Net 30, posted Nov 30 at 19:00 UTC-06:00 in Edmonton (Dec 1 01:00Z; UTC-6
    // all year since IANA 2026c). The writer's due date
    // is +30 x 24 h: Dec 31 01:00Z, which is Dec 30 in Edmonton.
    const bill = {
        [billDate]: '2026-12-01T01:00:00.000Z',
        [dueDate]: '2026-12-31T01:00:00.000Z',
    };
    const counted = (businessDate) => (0, index_js_1.evaluateReportFacts)(dims, [count], [bill], {
        businessDate,
        zone: 'America/Edmonton',
        boundary: '00:00:00',
    })
        .groups.filter((g) => g.cells[0].value === '1')
        .map((g) => g.keys);
    strict_1.default.deepEqual(counted('2027-01-30'), [['2026-11', 'd31_60']], 'a bill posted at 18:00 on Nov 30 in Edmonton is a November bill, and on Jan 30 its Dec 30 due date is 31 days old');
    strict_1.default.deepEqual(counted('2027-01-29'), [['2026-11', 'd0_30']], 'one local day earlier the same bill is 30 days old');
    strict_1.default.deepEqual([column(billDate).basis, column(dueDate).basis], ['instant', 'instant'], 'Vendor Bill dates declare the instant basis');
    // Knock-on (rule 17(c)): min and max read only civil dates, so they refuse.
    for (const kind of ['min', 'max'])
        strict_1.default.throws(() => (0, report_revision_js_1.draftReport)(bills, 'Earliest bill', index_js_1.ReportChoicesSchema.parse({
            dimensions: [{ kind: 'direct', fieldId: field(bills, '_state') }],
            filters: [],
            measures: [
                {
                    kind: 'inline',
                    measureId: 'northstar.app:measure.custom_edge',
                    label: 'Edge',
                    operator: { kind, fieldId: billDate },
                },
            ],
            outputs: [{ kind: 'table' }],
        })), /“Bill date” cannot be used here the way it was chosen/u);
});
// Fix 2 (D2, rule 10). Option counts are live, not pinned in the body, so the
// group ceiling is an authoring check only. A saved report near the cap keeps
// compiling and replaying when one of its grouped choices gains an option.
(0, node_test_1.default)('group ceiling at authoring only: a saved report near the cap still compiles and replays clean after a grouped choice gains an option', async () => {
    const visits = index_js_3.CustomizationPatchSchema.parse({
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Due', type: 'date' },
            {
                label: 'Kind',
                type: 'choice',
                options: Array.from({ length: 10 }, (_, i) => 'Kind ' + i),
            },
            {
                label: 'Zone',
                type: 'choice',
                options: Array.from({ length: 8 }, (_, i) => 'Zone ' + i),
            },
        ],
    });
    const withVisits = (0, index_js_3.applyCustomizationPatches)(def, [visits]);
    strict_1.default.ok(withVisits.status === 'applied');
    const visitTarget = (catalog) => targetFor(catalog, ':query.custom_visit_list');
    const target = visitTarget(withVisits.authored);
    // Six age members (five bands and No due date) x 10 kinds x 8 zones = 480,
    // with no currency partition: within the 500-group ceiling.
    const choices = index_js_1.ReportChoicesSchema.parse({
        dimensions: [
            {
                kind: 'age',
                fieldId: field(target, '_visit_due'),
                bands: index_js_1.DEFAULT_AGE_BANDS,
                absentLabel: 'No due date',
            },
            { kind: 'direct', fieldId: field(target, '_visit_kind') },
            { kind: 'direct', fieldId: field(target, '_visit_zone') },
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_count',
                label: 'Count',
                operator: { kind: 'count' },
            },
        ],
        outputs: [{ kind: 'table' }],
    });
    const report = (0, report_revision_js_1.draftReport)(target, 'Visits by age, kind and zone', choices);
    // A ninth zone makes it 6 x 10 x 9 = 540.
    const grow = index_js_3.CustomizationPatchSchema.parse({
        kind: 'addChoice',
        enumField: field(target, '_visit_zone'),
        option: 'Zone 8',
    });
    const chain = [visits, report, grow];
    const compiled = await compileHead(chain);
    strict_1.default.ok(registrations(compiled).some((r) => r.revision.revisionId === report.revisionId), 'the saved report still compiles after its grouped choice gains an option');
    // An upgrade replay onto a label-only base change is clean too.
    const relabelled = structuredClone(def);
    relabelled.fields.find((f) => f.fieldId.endsWith(':field.customer_invoice_number')).label = 'Invoice no.';
    const replayed = await (0, index_js_3.compileInSandbox)({
        base: relabelled,
        tip: (0, index_js_3.serializeRelease)(app),
        chain,
        upgradeBaseRoot: app.compiled.releaseRoot,
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', 'northstar.app:package.application'),
    });
    strict_1.default.equal(replayed.status, 'compiled', 'the saved report replays clean on a later base: ' +
        JSON.stringify(replayed).slice(0, 600));
    // The stored body is over the cap now; only a new draft is refused.
    const grown = (0, index_js_3.applyCustomizationPatches)(def, [visits, grow]);
    strict_1.default.ok(grown.status === 'applied');
    strict_1.default.throws(() => (0, report_revision_js_1.draftReport)(visitTarget(grown.authored), 'Too wide now', choices), /500-group ceiling/u);
});
(0, node_test_1.default)('fix round: the report page names each filter input by its path, and the request reads it back', async () => {
    const { groupedReportHtml } = await import('../../apps/web/src/component-registry.js');
    const { reportRequest } = await import('../../apps/web/src/grouped-report.js');
    const via = ['northstar.app:relation.custom_inspection_site'];
    const pid = via.join('>') + '|northstar.app:field.custom_site_region';
    const report = {
        queryId: 'northstar.app:query.custom_report_x',
        label: 'By region',
        revision: {
            body: {
                version: 'grouped-report/v2',
                dimensions: [],
                filters: [
                    {
                        kind: 'membership',
                        fieldId: 'northstar.app:field.custom_site_region',
                        via,
                    },
                ],
                measures: [],
                outputs: [{ kind: 'table' }],
            },
        },
        columns: [
            {
                fieldId: 'northstar.app:field.custom_site_region',
                via,
                type: 'choice',
                label: 'Site › Region',
                columnName: 'region',
                options: [{ id: 'east', label: 'East' }],
            },
        ],
        measures: [],
    };
    const html = groupedReportHtml(report, new URL('http://x/?' + new URLSearchParams({ [pid]: 'east' })), 'c', { kind: 'narrow' }, false);
    strict_1.default.ok(html.includes('name="' + pid.replaceAll('>', '&gt;') + '"'), html);
    strict_1.default.ok(html.includes('value="east" selected'), html);
    const url = new URL('http://x/');
    url.searchParams.append(pid, 'east');
    strict_1.default.deepEqual(reportRequest(report, url, 'c').parameters, {
        [pid]: ['east'],
    });
});
