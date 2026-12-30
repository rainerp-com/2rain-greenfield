"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FIRST-PAGE-1: the day a stage must be done by, by hand on December 2026
 * (the 7th is a Monday).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const engines_in_use_js_1 = require("../../packages/canonical-model/src/engines-in-use.js");
const condition_js_1 = require("../../packages/canonical-model/src/condition.js");
const step_deadline_js_1 = require("../../packages/canonical-model/src/step-deadline.js");
const step_deadline_source_js_1 = require("../../packages/canonical-model/src/step-deadline-source.js");
const engine_source_list_js_1 = require("../../packages/postgres-provider/src/engine-source-list.js");
const first_page_fixture_js_1 = require("../helpers/first-page-fixture.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const working = (count, weekdays = [1, 2, 3, 4, 5]) => ({
    kind: 'workingDays',
    count,
    weekdays,
});
(0, node_test_1.default)('two working days: a weekend and closed days are passed over', () => {
    const due = (began, ...closed) => (0, step_deadline_js_1.stepDueDay)(began, working(2), closed.map(([from, to]) => ({ from, to })));
    strict_1.default.equal(due('2026-12-07'), '2026-12-09');
    strict_1.default.equal(due('2026-12-07', ['2026-12-08', null]), '2026-12-10');
    strict_1.default.equal(due('2026-12-10'), '2026-12-14');
    strict_1.default.equal(due('2026-12-05'), '2026-12-08');
    // Closed Thursday 24 to Friday 1 January, typed the wrong way round too.
    strict_1.default.equal(due('2026-12-23', ['2026-12-24', '2027-01-01']), '2027-01-05');
    strict_1.default.equal(due('2026-12-23', ['2027-01-01', '2026-12-24']), '2027-01-05');
    // The day it began itself being closed moves nothing.
    strict_1.default.equal(due('2026-12-07', ['2026-12-07', null]), '2026-12-09');
});
(0, node_test_1.default)('a working Saturday, a month end and a leap day', () => {
    strict_1.default.equal((0, step_deadline_js_1.stepDueDay)('2026-12-10', working(2, [1, 2, 3, 4, 5, 6]), []), '2026-12-12');
    strict_1.default.equal((0, step_deadline_js_1.stepDueDay)('2028-02-28', working(1), []), '2028-02-29');
    strict_1.default.equal((0, step_deadline_js_1.stepDueDay)('2026-12-31', { kind: 'days', count: 1 }, []), '2027-01-01');
    strict_1.default.equal((0, step_deadline_js_1.stepDueDay)('2026-12-12', { kind: 'days', count: 0 }, []), '2026-12-12');
    // Before 1970 the weekday is right too: 5 January 1970 was a Monday.
    strict_1.default.equal((0, step_deadline_js_1.stepDueDay)('1969-12-26', working(1), []), '1969-12-29');
});
(0, node_test_1.default)('always closed: no day is invented', () => {
    strict_1.default.equal((0, step_deadline_js_1.stepDueDay)('2026-12-07', working(1), [
        { from: '2026-12-01', to: '2046-12-01' },
    ]), null);
});
(0, node_test_1.default)('the ready list keeps late, today and not known apart', () => {
    const { authored } = (0, role_reads_fixture_js_1.shop)(...first_page_fixture_js_1.TRADES, first_page_fixture_js_1.byPromise);
    const ready = (0, engine_sources_js_1.engineCatalogue)(authored).sources.get(step_deadline_source_js_1.STEP_DUE_SOURCE).ready;
    strict_1.default.equal(ready.length, 1);
    const today = '2026-12-10';
    const due = {
        Wednesday: '2026-12-09',
        Thursday: '2026-12-10',
        Friday: '2026-12-11',
        November: '2026-11-30',
        'Nothing typed': null,
    };
    const kept = Object.fromEntries(ready[0].views.map((view) => [
        view.label,
        Object.entries(due).flatMap(([title, day]) => (0, condition_js_1.conditionTruth)(view.conditions, (operand) => {
            strict_1.default.ok(operand.kind === 'engine');
            strict_1.default.equal(operand.valueId, step_deadline_source_js_1.STEP_DUE.due);
            return day === null ? null : { kind: 'date', value: day };
        }, today) === 'true'
            ? [title]
            : []),
    ]));
    strict_1.default.deepEqual(kept, {
        Late: ['Wednesday', 'November'],
        'Due today': ['Thursday'],
        'Not known': ['Nothing typed'],
    });
    // The oldest stands first, and each row says how many days it is late.
    strict_1.default.deepEqual(ready[0].views[0].sort, [
        { column: step_deadline_source_js_1.STEP_DUE.due, direction: 'ascending' },
    ]);
    strict_1.default.ok(ready[0].views[0].columns.includes(step_deadline_source_js_1.STEP_DUE.late));
    strict_1.default.equal((0, step_deadline_js_1.daysBetween)(due.November, today), 10);
    strict_1.default.equal((0, step_deadline_js_1.daysBetween)(due.Wednesday, today), 1);
});
const NO_QUERIES = {
    familyId: 'northstar.compiler:projection-family.query-catalog',
    payloadSchemaVersion: 'northstar.query-catalog-payload/v0-provisional',
    payload: {
        kind: 'queryCatalogPayload',
        schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
        queries: [],
    },
};
(0, node_test_1.default)('five seconds hold for the questions about rights too, and each list is asked once', async () => {
    const { authored } = (0, role_reads_fixture_js_1.shop)(...first_page_fixture_js_1.TRADES, first_page_fixture_js_1.byPromise, first_page_fixture_js_1.roundsInTwo, first_page_fixture_js_1.roundsOut, first_page_fixture_js_1.lateList);
    const engines = (0, engines_in_use_js_1.enginesInUse)(authored);
    const read = async (takes) => {
        let clock = 0;
        const asked = [];
        const kind = await (0, engine_source_list_js_1.createSourceListReader)({
            now: () => clock,
            pool: {},
            policy: async () => ({}),
            storage: async () => null,
            queryGateway: {
                previewEligibility: async (_view, queryId) => {
                    clock += takes;
                    asked.push(queryId);
                    return 'ineligible';
                },
            },
        })
            .read({
            engines,
            projections: { query: NO_QUERIES },
        }, {
            queryId: 'none',
            company: '74000000-0000-4000-8000-000000000001',
            query: { source: step_deadline_source_js_1.STEP_DUE_SOURCE },
        })
            .then((answer) => (answer === null ? 'unavailable' : 'shown'), (error) => error.code);
        return { kind, asked };
    };
    // Three stages of two types, and nobody may open either list.
    const quick = await read(0);
    strict_1.default.equal(quick.kind, 'unavailable');
    strict_1.default.equal(quick.asked.length, 2);
    strict_1.default.equal(new Set(quick.asked).size, 2);
    const slow = await read(6_000);
    strict_1.default.equal(slow.kind, 'SOURCE_LIST_TOO_MANY', 'the clock is not looked at');
    strict_1.default.equal(slow.asked.length, 1, 'a right was asked after the time was over');
});
