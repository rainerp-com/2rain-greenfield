"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-REPORT-1: what a change costs. Forty reports over a source ask the
 * engines for their sources as often as one does: once for the design. And a
 * list's columns are worked out only when that list is chosen.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const source_report_body_js_1 = require("../../packages/canonical-model/src/source-report-body.js");
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const walked = { all: 0, names: 0, one: 0 };
const WEATHER = 'invented.weather:source.readings';
const readings = {
    sourceId: WEATHER,
    label: 'Readings',
    row: 'one reading',
    columns: [
        {
            columnId: 'invented.weather:column.station',
            label: 'Station',
            value: { kind: 'text' },
        },
        {
            columnId: 'invented.weather:column.rain',
            label: 'Rain',
            value: { kind: 'quantity', unit: 'mm' },
            adds: true,
        },
        {
            columnId: 'invented.weather:column.never_used',
            label: 'Never used',
            value: { kind: 'text' },
        },
    ],
    parts: [
        {
            partId: 'invented.weather:part.all',
            label: 'All',
            rests: { queryIds: ['invented.weather:query.all'], fieldIds: [] },
        },
    ],
    companies: 'one',
    speaksOf: 'now',
    order: [],
    limits: { rows: 10 },
};
(0, engine_sources_js_1.registerEngineSourceProvider)({
    provider: 'invented.weather',
    sources() {
        walked.all += 1;
        return [readings];
    },
});
(0, engine_sources_js_1.registerEngineSourceProvider)({
    provider: 'invented.lists',
    names() {
        walked.names += 1;
        return [];
    },
    named(_design, sourceId) {
        if (!sourceId.startsWith('invented.lists:'))
            return null;
        walked.one += 1;
        return { ...readings, sourceId };
    },
});
const choices = source_report_js_1.SourceReportChoicesSchema.parse({
    sourceId: WEATHER,
    rows: {
        kind: 'by',
        columns: [{ columnId: 'invented.weather:column.station' }],
    },
    figures: [
        { columnId: 'invented.weather:column.rain', label: 'Rain', show: 'net' },
    ],
    total: 'Total',
    csv: false,
});
const list = 'invented.app:surface.station_list';
const design = {
    entities: [{ entityId: 'invented.app:entity.station' }],
    fields: [],
    queries: [
        {
            queryId: 'invented.app:query.station_list',
            queryType: 'list',
            tier: 'q0',
            sourceEntity: { targetId: 'invented.app:entity.station' },
            permission: { targetId: 'invented.app:permission.station_read' },
        },
    ],
    surfaces: [
        {
            surfaceId: list,
            archetype: 'list',
            dataSource: { targetId: 'invented.app:query.station_list' },
        },
    ],
};
const host = {
    kind: 'generatedCollection',
    grain: 'record',
    listSurfaceId: list,
    queryId: 'invented.app:query.station_list',
    entityId: 'invented.app:entity.station',
    readPermissionId: 'invented.app:permission.station_read',
    scope: 'tenant',
};
void (0, node_test_1.default)('forty reports walk the design as often as one', () => {
    const walks = (reports) => {
        Object.assign(walked, { all: 0, names: 0, one: 0 });
        const sources = (0, engine_sources_js_1.engineSourceIndex)(design);
        for (let n = 0; n < reports; n += 1) {
            const body = (0, source_report_body_js_1.resolveSourceReport)(sources, host, choices);
            strict_1.default.ok(typeof body !== 'string', JSON.stringify(body));
            strict_1.default.equal((0, declared_report_js_1.reportBindingProblem)(design, body, sources), null);
            strict_1.default.ok((0, source_report_body_js_1.openedSourceReport)(sources, choices));
        }
        return { ...walked };
    };
    strict_1.default.deepEqual(walks(1), { all: 1, names: 0, one: 0 });
    strict_1.default.deepEqual(walks(40), walks(1));
});
void (0, node_test_1.default)('a list is worked out when it is chosen, and once', () => {
    Object.assign(walked, { all: 0, names: 0, one: 0 });
    const sources = (0, engine_sources_js_1.engineSourceIndex)(design);
    strict_1.default.equal(walked.one, 0);
    sources.of('invented.lists:source.a');
    sources.of('invented.lists:source.a');
    sources.of('invented.lists:source.b');
    strict_1.default.deepEqual(walked, { all: 1, names: 0, one: 2 });
});
void (0, node_test_1.default)('a run is given the columns a report uses, not all of a source', () => {
    const { source } = (0, source_report_body_js_1.openedSourceReport)((0, engine_sources_js_1.engineSourceIndex)(design), choices);
    strict_1.default.deepEqual(source.columns.map((c) => c.label), ['Station', 'Rain']);
});
