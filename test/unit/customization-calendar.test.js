"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const calendar_admission_js_1 = require("../../packages/postgres-provider/src/calendar-admission.js");
const calendar_page_js_1 = require("../../packages/postgres-provider/src/calendar-page.js");
const calendar_window_js_1 = require("../../packages/runtime/src/calendar-window.js");
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const helpers_js_1 = require("../compiler/helpers.js");
const index_js_4 = require("../../packages/compiler/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const axis = { kind: 'iana', zone: 'America/Vancouver' };
const dates = (record) => ({
    recordId: '00000000-0000-4000-8000-000000000001',
    revision: 1,
    archived: false,
    values: record,
});
const day = (date) => (0, calendar_window_js_1.calendarWindow)('day', date, axis.zone, '00:00:00.000', 0);
const pair = {
    kind: 'pair',
    start: { fieldId: 'start', granularity: 'date' },
    end: { fieldId: 'end', granularity: 'date' },
    endConvention: 'inclusiveCivil',
    boundaryRule: 'ADR-0083-A1',
};
(0, node_test_1.default)('Toronto March 8 leave keeps its entered civil date on a Vancouver axis, through inclusive, exclusive and spanning endpoints', () => {
    const row = dates({ start: '2026-03-08', end: '2026-03-08' });
    for (const date of ['2026-03-07', '2026-03-08', '2026-03-09'])
        strict_1.default.equal((0, calendar_window_js_1.calendarEntry)(row, pair, day(date)).selected, date === '2026-03-08');
    const exclusive = { ...pair, endConvention: 'exclusive' };
    strict_1.default.equal((0, calendar_window_js_1.calendarEntry)(row, exclusive, day('2026-03-08')).invalid, true);
    strict_1.default.equal((0, calendar_window_js_1.calendarEntry)(dates({ start: '2026-03-07', end: '2026-03-08' }), exclusive, day('2026-03-08')).selected, false);
    const span = (0, calendar_window_js_1.calendarEntry)(dates({ start: '2026-03-04', end: '2026-03-17' }), exclusive, day('2026-03-08'));
    strict_1.default.ok(span.selected && span.before && span.after);
    strict_1.default.equal(span.start, '2026-03-04');
    strict_1.default.equal(span.end, '2026-03-17');
    strict_1.default.ok((0, calendar_window_js_1.calendarEntry)(dates({ start: null, end: null }), pair, day('2026-03-08'))
        .missing);
    strict_1.default.ok((0, calendar_window_js_1.calendarEntry)(dates({ start: '2026-03-08', end: null }), pair, day('2026-03-08')).invalid);
});
(0, node_test_1.default)('point dates and UTC Status changed instants obey half-open windows, Monday weeks and the 42-day month budget', () => {
    const w = day('2026-03-08');
    strict_1.default.equal(w.endInstant - w.startInstant, 23 * 3600000);
    for (const [instant, expected] of [
        ['2026-03-08T07:59:59Z', false],
        ['2026-03-08T08:00:00Z', true],
        ['2026-03-09T06:59:59Z', true],
        ['2026-03-09T07:00:00Z', false],
    ])
        strict_1.default.equal((0, calendar_window_js_1.calendarEntry)(dates({ changed: instant }), { kind: 'point', granularity: 'instant', fieldId: 'changed' }, w).selected, expected);
    strict_1.default.equal((0, calendar_window_js_1.calendarEntry)(dates({ due: '2026-03-08' }), { kind: 'point', granularity: 'date', fieldId: 'due' }, w).selected, true);
    strict_1.default.equal((0, calendar_window_js_1.calendarWindow)('week', '2026-03-08', axis.zone, '00:00:00', 0).start, '2026-03-02');
    strict_1.default.equal((0, calendar_window_js_1.calendarWindow)('month', '2026-03-08', axis.zone, '00:00:00', 0).dates
        .length, 42);
    strict_1.default.throws(() => day('2026-02-30'));
});
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
delete base.staffRoles;
(0, node_test_1.default)('Calendar records stable choices, typed contracts and exactly one source; labels replay and a changed source is diagnosed', () => {
    const fieldId = 'northstar.app:field.location_status_changed_at';
    const target = (0, index_js_1.calendarTargets)(base).find((t) => t.points.some((p) => p.point.fieldId === fieldId));
    strict_1.default.ok(target, 'Location Status changed is selectable');
    const revision = (0, index_js_1.draftCalendarRevision)(target, 'Location changes', {
        startFieldId: fieldId,
        axis,
        factFieldIds: [],
    });
    strict_1.default.equal((0, index_js_2.calendarSelfProblem)(revision), null);
    strict_1.default.deepEqual((0, index_js_2.calendarBindingConflicts)(base, revision.body), []);
    strict_1.default.equal(revision.resultDigest, (0, index_js_2.calendarDigest)(revision.body));
    strict_1.default.equal(index_js_1.CustomizationPatchSchema.safeParse({ ...revision, unknown: true }).success, false);
    strict_1.default.equal(index_js_1.CustomizationPatchSchema.safeParse({
        ...revision,
        body: { ...revision.body, sources: [] },
    }).success, false);
    const result = (0, index_js_1.applyCustomizationPatches)(base, [revision]);
    strict_1.default.equal(result.status, 'applied');
    const renamed = structuredClone(base);
    const f = renamed.fields.find((f) => f.fieldId === fieldId);
    f.label = 'Last change';
    strict_1.default.deepEqual((0, index_js_2.calendarBindingConflicts)(renamed, revision.body), []);
    const typed = {
        ...renamed,
        dateTimeFields: [
            {
                schemaVersion: 'v6',
                entityId: revision.body.entityId,
                fieldId,
                logicalType: 'dateTime',
                zoneSource: { kind: 'perRecordIana', version: 'v1' },
            },
        ],
    };
    strict_1.default.ok((0, index_js_2.calendarBindingConflicts)(typed, revision.body).some((c) => c.subject === fieldId && c.code === 'INCOMPATIBLE_TYPE'));
    const offered = (0, index_js_1.calendarTargets)(typed).find((t) => t.frame.listSurfaceId === target.frame.listSurfaceId);
    const typedPatch = (0, index_js_1.draftCalendarRevision)(offered, 'Local appointment', {
        startFieldId: fieldId,
        axis,
        factFieldIds: [],
    });
    strict_1.default.equal(typedPatch.body.sources[0].kind, 'typedPoint');
    strict_1.default.deepEqual((0, index_js_2.calendarBindingConflicts)(typed, typedPatch.body), []);
    f.lifecycle = 'retired';
    strict_1.default.ok((0, index_js_2.calendarBindingConflicts)(renamed, revision.body).some((c) => c.subject === fieldId && c.code === 'RETIRED_TARGET'));
    const manifest = {
        surfaces: [
            {
                surfaceId: revision.surfaceId,
                archetype: 'calendar',
                calendar: revision,
            },
        ],
    };
    strict_1.default.match((0, calendar_admission_js_1.calendarBindingsProblem)(manifest, index_js_2.CALENDAR_READER - 1, {}), /floor/);
    strict_1.default.match((0, calendar_admission_js_1.calendarBindingsProblem)({ surfaces: [] }, index_js_2.CALENDAR_READER, {}), /floor/);
});
(0, node_test_1.default)('the actual compiled Calendar admits its manifest and refuses an understated floor or a changed query selection', async (suite) => {
    const fieldId = 'northstar.app:field.location_status_changed_at';
    const t = (0, index_js_1.calendarTargets)(base).find((t) => t.points.some((p) => p.point.fieldId === fieldId));
    const patch = (0, index_js_1.draftCalendarRevision)(t, 'Changed', {
        startFieldId: fieldId,
        axis,
        factFieldIds: [],
    });
    const compiled = await (0, index_js_3.compileInSandbox)({
        // LOT-SERIAL-2: without the later rung the shipped number inputs need.
        base: (0, without_line_numbers_js_1.withoutNumberInputs)(base),
        acknowledgement: (0, reports_preceding_release_js_1.acknowledgementForBase)(base),
        chain: [patch],
        tip: (0, index_js_3.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application),
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
    const release = (0, index_js_3.parseSerializedRelease)(compiled.steps[0].release).compiled;
    const manifest = (0, helpers_js_1.projectionPayload)(release, index_js_4.PROJECTION_FAMILY_IDS.surfaceManifest);
    const queries = (0, helpers_js_1.projectionPayload)(release, index_js_4.PROJECTION_FAMILY_IDS.queryCatalog);
    const floor = release.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_4.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    strict_1.default.equal(floor, index_js_2.CALENDAR_READER);
    strict_1.default.equal((0, calendar_admission_js_1.calendarBindingsProblem)(manifest, floor, queries), null);
    await suite.test('Calendar binding refuses a company-list row restriction', () => {
        const request = {
            view: { projections: { surface: { payload: manifest } } },
            definition: queries.queries.find((q) => q.queryId === patch.body.listQuery.queryId),
            arguments: {
                calendarPage: {
                    surfaceId: patch.surfaceId,
                    revisionId: patch.revisionId,
                    period: 'month',
                    company: null,
                    filters: [],
                },
            },
        };
        strict_1.default.equal((0, calendar_page_js_1.calendarBinding)(request).view.revisionId, patch.revisionId);
        strict_1.default.throws(() => (0, calendar_page_js_1.calendarBinding)({
            ...request,
            companyListScope: { legalEntityIds: [], policyVersion: 'test' },
        }), /Calendar binding unavailable/u);
    });
    strict_1.default.match((0, calendar_admission_js_1.calendarBindingsProblem)(manifest, floor - 1, queries), /floor/);
    const tampered = structuredClone(queries);
    const list = tampered.queries.find((q) => q.queryId === patch.body.listQuery.queryId);
    list.selections = list.selections.filter((s) => s.fieldId !== fieldId);
    strict_1.default.match((0, calendar_admission_js_1.calendarBindingsProblem)(manifest, floor, tampered), /query bindings/);
});
(0, node_test_1.default)('a repeated 01:30 business boundary assigns the second 01:15 to the new civil day', () => {
    const instant = Date.parse('2026-11-01T09:15:00Z');
    const w = (0, calendar_window_js_1.calendarWindow)('day', undefined, axis.zone, '01:30:00', instant);
    strict_1.default.equal(w.date, '2026-11-01');
    strict_1.default.equal(w.dayAt(instant), '2026-11-01');
});
(0, node_test_1.default)('a captured appointment is admitted as a typed Calendar point or a display fact, and refused as an ordinary endpoint', () => {
    const fieldId = 'northstar.app:field.custom_job_appointment';
    const ids = new Set([fieldId]);
    const consumer = (sources, lifecycle = 'active') => ({
        surfaces: [
            {
                lifecycle,
                calendar: {
                    body: {
                        sources,
                        facts: [{ fieldId, fieldType: 'dateTimeFieldType' }],
                    },
                },
            },
        ],
    });
    strict_1.default.equal((0, date_time_field_js_1.dateTimeConsumerRefusal)(consumer([{ kind: 'typedPoint', fieldId }]), ids), null);
    strict_1.default.ok((0, date_time_field_js_1.dateTimeConsumerRefusal)(consumer([{ kind: 'point', fieldId }]), ids));
    strict_1.default.ok((0, date_time_field_js_1.dateTimeConsumerRefusal)(consumer([{ kind: 'pair', start: { fieldId } }]), ids));
    strict_1.default.equal((0, date_time_field_js_1.dateTimeConsumerRefusal)(consumer([{ kind: 'point', fieldId }], 'retired'), ids), null);
});
