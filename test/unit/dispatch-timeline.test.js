"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const dispatch_definition_js_1 = require("../helpers/dispatch-definition.js");
const resource_timeline_js_1 = require("../../packages/canonical-model/src/resource-timeline.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
for (const business of dispatch_definition_js_1.businesses)
    (0, node_test_1.default)(business.job + ' binds its own job, diary types and named slots', () => {
        const { authored, desk, ordinary } = (0, dispatch_definition_js_1.dispatchDefinition)(business);
        strict_1.default.equal((0, resource_timeline_js_1.timelineReader)(ordinary.calendarResourceRows.body), resource_timeline_js_1.RESOURCE_TIMELINE_READER);
        strict_1.default.equal((0, resource_timeline_js_1.timelineReader)(desk.calendarResourceRows.body), resource_timeline_js_1.BOOKING_TIMELINE_READER);
        const release = (0, composed_application_runtime_js_1.parseCompiledApplication)(
        // LOT-SERIAL-2: without the later rung the shipped number inputs need.
        (0, dispatch_definition_js_1.dispatchRelease)((0, without_line_numbers_js_1.withoutNumberInputs)(authored))).application;
        const requirements = release.compiled.bundle.releaseManifest.projections.map((p) => p.requiredRuntimeCapability);
        for (const [family, floor] of [
            ['surface-manifest', resource_timeline_js_1.BOOKING_TIMELINE_READER],
            ['query-catalog', booking_js_1.BOOKING_WINDOW_QUERY_READER],
        ])
            strict_1.default.equal(requirements.find((r) => r.capabilityId.endsWith(family))
                ?.minimumVersion, floor);
    });
(0, node_test_1.default)('a related interval refuses the same field at both endpoints', () => {
    const { ordinary, authored } = (0, dispatch_definition_js_1.dispatchDefinition)();
    const view = ordinary.calendarResourceRows;
    const source = view.body.sources[0];
    strict_1.default.ok(source?.kind === 'relatedInterval');
    source.interval.endConvention = 'exclusive';
    source.interval.end = source.interval.start;
    view.resultDigest = (0, index_js_1.timelineDigest)(view.body);
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(authored), (error) => error instanceof index_js_1.CanonicalModelError &&
        error.diagnostics.some((d) => d.objectId === source.interval.end.fieldId), 'a disappearing same-field interval was admitted');
});
(0, node_test_1.default)('dispatch compilation names the Q1 job collection it cannot execute', () => {
    const { ordinary, desk, authored } = (0, dispatch_definition_js_1.dispatchDefinition)();
    const jobList = desk.calendarResourceRows.body.listQuery.queryId;
    const q = authored.queries.find((q) => q.queryId === jobList);
    q.tier = 'q1';
    q.filter = {
        kind: 'fieldComparisonPredicate',
        schemaVersion: 'v6',
        operator: 'equals',
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v6',
            targetId: desk.calendarResourceRows.body.title.fieldId,
        },
        value: { kind: 'textValue', schemaVersion: 'v6', value: 'Open repair' },
    };
    for (const { calendarResourceRows: view } of [ordinary, desk]) {
        Object.assign(view.body.listQuery, { tier: 'q1' });
        view.resultDigest = (0, index_js_1.timelineDigest)(view.body);
    }
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(authored), (error) => error instanceof index_js_1.CanonicalModelError &&
        error.diagnostics.some((d) => d.objectId === jobList), 'an unsupported dispatch collection was admitted');
});
