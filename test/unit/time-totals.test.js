"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * TIME-TOTALS-1 (docs/design-notes/TIME-TOTALS-1-DESIGN.md; FAB-GAPS-3 §5 F4
 * with the design read's amendments): a total over the time clocked on a
 * record, and a total that adds those totals. The binder admits the shape and
 * refuses the rest by name; the compiled shape is pinned and raises the query
 * floor to its rung; the screen, the approval text and the drafter offer it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const time_clock_fixture_js_1 = require("../helpers/time-clock-fixture.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const base = (0, time_totals_fixture_js_1.readApp)();
const authored = (0, time_totals_fixture_js_1.timeTotalsAuthored)(base);
const bound = (definition) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(definition));
const refusal = (definition) => {
    const result = bound(definition);
    strict_1.default.equal(result.status, 'refused', 'the binder admitted it');
    return result.message;
};
const apply = (definition, patches) => (0, index_js_2.applyCustomizationPatches)(definition, patches.map((patch) => index_js_2.CustomizationPatchSchema.parse(patch)));
const applied = (definition, patches) => {
    const result = apply(definition, patches);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const total = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: { kind: 'total', ...value },
});
const rollups = (definition) => definition.rollups;
/** The definition with one declared total replaced (a hand-typed shape). */
const withTotal = (fieldId, change) => {
    const copy = structuredClone(authored);
    copy.rollups = rollups(copy).map((entry) => entry.fieldId === fieldId ? { ...entry, ...change } : entry);
    return copy;
};
(0, node_test_1.default)('TIME-TOTALS-1: hours and entries over a record’s clocked time compile to the pinned time source and raise the query floor to its rung', () => {
    const result = bound(authored);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const order = result.binding.rollups.get(time_clock_fixture_js_1.repairOrderId);
    const hours = order.find((entry) => entry.fieldId === time_totals_fixture_js_1.ORDER_HOURS);
    strict_1.default.deepEqual(hours, {
        fieldId: time_totals_fixture_js_1.ORDER_HOURS,
        lineEntityId: time_clock_fixture_js_1.repairOrderId,
        relationId: 'northstar.app:time.custom_repair_order',
        precision: 11,
        scale: 1,
        lineQueryId: 'northstar.app:query.custom_repair_order_time_entries',
        source: 'timeEntries',
        // The Time list's own permission, from the release; never a request's.
        timePermissionId: 'northstar.app:permission.custom_repair_order_time_entries',
    });
    const entries = order.find((entry) => entry.fieldId === time_totals_fixture_js_1.ORDER_ENTRIES);
    strict_1.default.equal(entries.operator, 'count');
    strict_1.default.equal(entries.scale, 0);
    const job = result.binding.rollups
        .get(time_totals_fixture_js_1.jobId)
        .find((entry) => entry.fieldId === time_totals_fixture_js_1.JOB_HOURS);
    strict_1.default.equal(job.source, 'link');
    strict_1.default.equal(job.aggregandTotal?.fieldId, time_totals_fixture_js_1.ORDER_HOURS);
    strict_1.default.equal(job.maximumLines, 100);
    strict_1.default.equal(job.scale, 1);
    strict_1.default.equal(result.binding.timeAggregates, true);
    const floors = (0, line_totals_js_1.lineTotalsReaderFloors)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.equal(floors.timeAggregates, true);
    strict_1.default.equal(index_js_1.TIME_TOTAL_QUERY_READER, 21);
    strict_1.default.ok(reader_rungs_js_1.QUERY_READER_MAXIMUM >= index_js_1.TIME_TOTAL_QUERY_READER);
    // The pinned shapes round-trip exactly.
    const pinned = JSON.parse(JSON.stringify([hours, entries, job]));
    strict_1.default.deepEqual((0, line_totals_js_1.parseCompiledRollups)(pinned), [hours, entries, job]);
});
(0, node_test_1.default)('TIME-TOTALS-1: a pinned time total that reads a field, a condition or a scale on a count, or a roll-up that compares, is refused', () => {
    const result = bound(authored);
    strict_1.default.ok(result.status === 'bound');
    const order = result.binding.rollups.get(time_clock_fixture_js_1.repairOrderId);
    const hours = order.find((entry) => entry.fieldId === time_totals_fixture_js_1.ORDER_HOURS);
    const entries = order.find((entry) => entry.fieldId === time_totals_fixture_js_1.ORDER_ENTRIES);
    const job = result.binding.rollups.get(time_totals_fixture_js_1.jobId)[0];
    const malformed = [
        { ...hours, aggregandFieldId: time_totals_fixture_js_1.ORDER_HOURS },
        { ...hours, timePermissionId: undefined },
        { ...hours, operator: 'max' },
        { ...entries, scale: 1 },
        { ...hours, scale: 5, precision: 15 },
        { ...hours, source: 'link' },
        { ...job, operator: 'max' },
        { ...job, maximumLines: undefined },
        { ...hours, maximumLines: 5 },
    ];
    for (const entry of malformed)
        strict_1.default.equal((0, line_totals_js_1.parseCompiledRollups)([
            JSON.parse(JSON.stringify(entry)),
        ]), null, JSON.stringify(entry));
});
(0, node_test_1.default)('TIME-TOTALS-1 compiler refusal: a type with no clock-in has no time to total', () => {
    const definition = applied(authored, [
        total(time_totals_fixture_js_1.jobId, { label: 'Job clocked', source: { kind: 'timeEntries' } }),
    ]);
    strict_1.default.equal(refusal(definition), 'Job has no clock-in to total.');
});
(0, node_test_1.default)('TIME-TOTALS-1 compiler refusal: a rule cannot read a total of clocked time (a clock-out does not lock the record)', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal((0, formula_validation_bindings_js_1.bindValidationAggregate)(normalized, time_clock_fixture_js_1.repairOrderId, time_totals_fixture_js_1.ORDER_HOURS), 'A rule cannot read “Actual hours”: a clock-out does not lock the record. Show it on the page instead.');
});
(0, node_test_1.default)('TIME-TOTALS-1: hand-typed shapes are refused by name', () => {
    strict_1.default.equal(refusal(withTotal(time_totals_fixture_js_1.ORDER_HOURS, { relationId: time_totals_fixture_js_1.JOB_LINK })), 'A total reads either a relation or the time clocked on its record.');
    strict_1.default.equal(refusal(withTotal(time_totals_fixture_js_1.ORDER_HOURS, {
        aggregandFieldId: 'northstar.app:field.custom_repair_order_name',
    })), 'A total of clocked time names no relation, field, condition or window: it reads the time clocked on its own record.');
    strict_1.default.equal(refusal(withTotal(time_totals_fixture_js_1.ORDER_HOURS, { operator: 'max' })), 'A total of clocked time adds hours (sum) or counts entries (count).');
    strict_1.default.equal(refusal(withTotal(time_totals_fixture_js_1.JOB_HOURS, { operator: 'max' })), 'A total of clocked-time totals adds them up: it cannot take the smallest or largest.');
    strict_1.default.equal(refusal(withTotal(time_totals_fixture_js_1.ORDER_ENTRIES, { scale: 2 })), 'A total of clocked time names no relation, field, condition or window: it reads the time clocked on its own record.');
});
(0, node_test_1.default)('TIME-TOTALS-1 Customize member: a time total names no records; a relation total names no places; neither is refused', () => {
    const before = (0, index_js_2.applyCustomizationPatches)(base, (0, time_totals_fixture_js_1.timeTotalsChain)(base).slice(0, -6));
    strict_1.default.ok(before.status === 'applied');
    const start = before.authored;
    const refused = (value) => {
        const result = apply(start, [total(time_clock_fixture_js_1.repairOrderId, value)]);
        strict_1.default.equal(result.status, 'refused', JSON.stringify(result));
        return result.message;
    };
    strict_1.default.match(refused({
        label: 'X',
        source: { kind: 'timeEntries' },
        relationId: time_totals_fixture_js_1.JOB_LINK,
    }), /it names no records, field, condition, stage or window/u);
    strict_1.default.match(refused({ label: 'X', source: { kind: 'timeEntries' }, stages: ['A'] }), /it names no records, field, condition, stage or window/u);
    strict_1.default.equal(refused({ label: 'X' }), 'Choose the records to total, or the time clocked on this record.');
    strict_1.default.equal(refused({ label: 'X', relationId: time_totals_fixture_js_1.JOB_LINK, scale: 2 }), 'Only a total of clocked time names its decimal places.');
    // Placed as the canonical declaration, default places 2.
    const placed = applied(start, [
        total(time_clock_fixture_js_1.repairOrderId, { label: 'Hours', source: { kind: 'timeEntries' } }),
    ]);
    strict_1.default.deepEqual(rollups(placed).find((entry) => entry.label === 'Hours'), {
        schemaVersion: 'v6',
        fieldId: 'northstar.app:field.custom_repair_order_hours',
        entityId: time_clock_fixture_js_1.repairOrderId,
        label: 'Hours',
        source: { kind: 'timeEntries' },
        operator: 'sum',
        scale: 2,
        maximumLines: 1000,
        materialize: 'onRead',
    });
});
(0, node_test_1.default)('TIME-TOTALS-1: the approval text says what is counted, that open clocks are not, and Hidden', () => {
    const before = (0, index_js_2.applyCustomizationPatches)(base, (0, time_totals_fixture_js_1.timeTotalsChain)(base).slice(0, -6));
    strict_1.default.ok(before.status === 'applied');
    const diff = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: before.authored,
        storage: [],
        to: authored,
    });
    const text = JSON.stringify(diff);
    strict_1.default.match(text, /Shows “Actual hours” on Repair order as the hours clocked on it, their seconds added and rounded once, half away from zero, to 1 decimal places; a clock that still runs counts up to now, and what is billed, paid or booked counts it once it has stopped; “Hidden” to anyone who cannot see its time/u);
    strict_1.default.match(text, /Shows “Actual hours” on Job as the sum of “Actual hours” over the live Repair order records that link to it, adding their clocked seconds and rounding once/u);
});
(0, node_test_1.default)('TIME-TOTALS-1 drafter (A9): the existing time-entries catalog offers the clocked types; the member guidance names the source', () => {
    const prompt = (0, index_js_2.draftingSystemPrompt)((0, index_js_2.customizationTargets)(authored));
    strict_1.default.match(prompt, /Record types with clock-in time a total may add up \(addDerivedValue total source \{ kind: "timeEntries" \}[^\n]*\n- northstar\.app:entity\.custom_repair_order — Repair order/u);
    strict_1.default.match(index_js_2.DERIVED_VALUE_DRAFTER_GUIDANCE, /source \{ kind: "timeEntries" \} in place of relationId/u);
});
(0, node_test_1.default)('TIME-TOTALS-1 form: "Add a total" offers "Time clocked on this {Type}" for a type with Time entries and drafts the member', async () => {
    const targets = (0, index_js_2.customizationTargets)(authored);
    const drafts = [];
    const service = {
        targets: () => Promise.resolve(targets),
        draft: (input) => {
            drafts.push(input);
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: 'p',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'Shows “Actual hours”',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
        }),
    };
    const screen = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
    const form = screen.html.match(/<form method="post" data-customize-form="addTimeTotal">.*?<\/form>/su)?.[0];
    strict_1.default.ok(form, 'no Add a total form');
    strict_1.default.match(form, /<option value="northstar\.app:entity\.custom_repair_order">Time clocked on this Repair order<\/option>/u);
    strict_1.default.match(form, new RegExp(index_js_1.TIME_TOTAL_OPEN_NOTE, 'u'));
    // Job has no clock-in: it is not offered.
    strict_1.default.doesNotMatch(form, /Time clocked on this Job/u);
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
        action: 'draft',
        kind: 'addTimeTotal',
        entityId: time_clock_fixture_js_1.repairOrderId,
        label: 'Actual hours',
        measure: 'hours',
        scale: '2',
    });
    strict_1.default.deepEqual(drafts, [
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: time_clock_fixture_js_1.repairOrderId,
            value: {
                kind: 'total',
                label: 'Actual hours',
                source: { kind: 'timeEntries' },
                scale: 2,
            },
        },
    ]);
    strict_1.default.match(response.html, /“Actual hours” on Repair order adds the hours clocked on it, rounded once to 2 decimal places\. A clock that is still running counts up to now, and the page says so\./u);
    strict_1.default.equal((0, customize_screen_js_1.timeTotalSentence)('Phase', 'Entries', true, 0), '“Entries” on Phase counts the time entries clocked on it that have ended.');
    const unknownType = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
        action: 'draft',
        kind: 'addTimeTotal',
        entityId: time_totals_fixture_js_1.jobId,
        label: 'Actual hours',
        measure: 'hours',
        scale: '2',
    });
    strict_1.default.match(unknownType.html, /A total of clocked time needs a record type with Time entries\./u);
    strict_1.default.equal(drafts.length, 1);
});
(0, node_test_1.default)('TIME-TOTALS-1: a compiled release with a clocked total takes query reader 21, an older reader refuses it, and the same release without one stays below it', () => {
    const floor = (release) => (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application.compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog).requiredRuntimeCapability.minimumVersion;
    strict_1.default.equal(floor((0, time_totals_fixture_js_1.timeTotalsRelease)()), index_js_1.TIME_TOTAL_QUERY_READER, 'a clocked total did not raise the query floor');
    strict_1.default.ok(floor((0, time_clock_fixture_js_1.timeClockRelease)()) < index_js_1.TIME_TOTAL_QUERY_READER);
    // An older reader refuses the release by name; the current one serves it.
    const family = protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog;
    const requirement = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, time_totals_fixture_js_1.timeTotalsRelease)()).application.compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === family).requiredRuntimeCapability;
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement), null);
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, {
        [family]: {
            capabilityId: requirement.capabilityId,
            maximumSupportedVersion: index_js_1.TIME_TOTAL_QUERY_READER - 1,
        },
    }) ?? '', new RegExp(`requires version ${String(index_js_1.TIME_TOTAL_QUERY_READER)}`, 'u'), 'a reader below the time-total rung served the release');
    strict_1.default.ok(request_runtime_view_js_1.SUPPORTED_RUNTIME_CAPABILITIES[family].maximumSupportedVersion >=
        index_js_1.TIME_TOTAL_QUERY_READER);
});
(0, node_test_1.default)('TIME-TOTALS-1 record page: a clocked total reads its value, says when a clock still runs, or reads Hidden when withheld; other totals are untouched', () => {
    const rollups = [
        { fieldId: 'own', source: 'timeEntries' },
        {
            fieldId: 'rolled',
            source: 'link',
            aggregandTotal: { source: 'timeEntries' },
        },
        { fieldId: 'plain', source: 'link' },
    ];
    const columns = [
        { columnId: 'c1', field: 'own' },
        { columnId: 'c2', field: 'rolled' },
        { columnId: 'c3', field: 'plain' },
    ];
    const cells = { c1: '1.0', c2: '2.5', c3: '7' };
    strict_1.default.deepEqual((0, surface_composition_js_1.clockedTotalCells)(rollups, columns, cells, []), {
        c1: '1.0',
        c2: '2.5',
        c3: '7',
    });
    strict_1.default.deepEqual((0, surface_composition_js_1.clockedTotalCells)(rollups, columns, { c1: 'Unavailable', c2: 'Unavailable', c3: 'Unavailable' }, ['own', 'rolled', 'plain']), { c1: 'Hidden', c2: 'Hidden', c3: 'Unavailable' });
    // CLOCKS-1: while clocks run the figure counts them and says what is billed,
    // paid or booked, also what is worked out from it; what is hidden says
    // nothing of a clock.
    const running = {
        own: { clocks: 1, hours: '0.5', with: '1.0' },
        rolled: { clocks: 2, hours: '1.3', with: '2.5' },
        plain: { clocks: 1, hours: null, with: '7' },
    };
    const ended = { own: '0.5', rolled: '1.2', plain: '9' };
    strict_1.default.deepEqual((0, surface_composition_js_1.clockedTotalCells)(rollups, columns, cells, [], running, ended), {
        c1: '1.0 · With a clock still running (0.5 so far). What is billed, paid or booked counts 0.5.',
        c2: '2.5 · With 2 clocks still running (1.3 so far). What is billed, paid or booked counts 1.2.',
        c3: '7 · With a clock still running. What is billed, paid or booked does not count it yet.',
    });
    const left = { clocks: 0, hours: '0.0', with: '1.0', forgotten: 1 };
    strict_1.default.deepEqual((0, surface_composition_js_1.clockedTotalCells)(rollups, columns, cells, [], {
        own: { ...left, afterHours: 12 },
        plain: { clocks: 1, hours: null, with: null },
    }), {
        c1: '1.0 · A clock has run for more than 12 hours and is not counted. Forgotten? Its person stops it, and somebody who may correct time puts it right.',
        c2: '2.5',
        c3: '7 · A clock is still running; its time is not in this yet.',
    });
    strict_1.default.deepEqual([
        (0, index_js_1.runningBeside)(undefined),
        (0, index_js_1.runningBeside)(running.own),
        (0, index_js_1.runningBeside)(running.rolled),
        (0, index_js_1.runningBeside)(left),
    ], [
        '',
        ' (a clock is running)',
        ' (2 clocks are running)',
        ' (a clock was left running?)',
    ]);
    // A number of entries is no number of hours: it says that one still runs.
    strict_1.default.equal((0, surface_composition_js_1.clockedTotalCells)([{ fieldId: 'own', source: 'timeEntries', operator: 'count' }], columns, { c1: '3' }, [], { own: { clocks: 1, hours: '0.50', with: '3' } }, { own: '3' }).c1, '3 · A clock is still running; its time is not in this yet.');
    // The record itself keeps what has ended: only a page asks for the other.
    const record = { values: ended, runningTime: running };
    strict_1.default.deepEqual((0, index_js_1.withRunningClocks)(record).values, {
        own: '1.0',
        rolled: '2.5',
        plain: '7',
    });
    strict_1.default.equal(record.values.own, '0.5');
    strict_1.default.equal((0, surface_composition_js_1.clockedTotalCells)(rollups, columns, cells, ['own'], running).c1, 'Hidden');
});
