"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-455 (estimate 291 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const calendar_revision_js_1 = require("../../packages/customization/src/calendar-revision.js");
const calendar_view_js_1 = require("../../packages/canonical-model/src/calendar-view.js");
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
const catalog_parse_count_js_1 = require("../../packages/runtime/src/catalog-parse-count.js");
const postgres_js_1 = require("../helpers/postgres.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const date_time_field_suite_js_1 = require("../helpers/date-time-field-suite.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const tenantSlug = 'calendar-view';
const calendarPredecessor = '55b430f365a8b49fb5a028fba4a78120c029165b';
(0, node_test_1.default)('a tenant absence Calendar spans and pages within the served budget and admits only its reader', { timeout: 600000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)(tenantSlug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Calibrate both reads on a synthetic base before the Calendar's floor.
        const compiledApplication = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release;
        const options = { databaseUrl, tenantSlug, compiledApplication };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 }), opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(pool, {
                tenantId: app.runtime.identity.tenantId,
                timeZone: 'America/Edmonton',
                boundary: '04:00',
            });
            const draft = async (p) => {
                const d = await opened.service.draft(p, 'visualBuilder');
                strict_1.default.ok(d.status === 'drafted', JSON.stringify(d));
                await opened.service.approve(d.patchId);
                return d.patchId;
            };
            await opened.service.activate(await draft({
                kind: 'addRecordType',
                label: 'Absence',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'First day', type: 'date' },
                    { label: 'Last day', type: 'date' },
                ],
            }));
            const prefix = 'northstar.app:field.custom_absence_', entity = 'northstar.app:entity.custom_absence';
            const appointmentField = {
                ...date_time_field_suite_js_1.appointment,
                target: { kind: 'tenantRecordType', recordTypeId: entity },
                fieldId: prefix + 'appointment',
            };
            await opened.service.activate(await draft(appointmentField));
            const targets = (await opened.service.targets()).calendars;
            const target = targets.find((t) => t.frame.entityId === entity);
            strict_1.default.ok(target);
            const rev = (0, calendar_revision_js_1.draftCalendarRevision)(target, 'Leave days', {
                startFieldId: prefix + 'first_day',
                endFieldId: prefix + 'last_day',
                endConvention: 'inclusiveCivil',
                axis: { kind: 'iana', zone: 'America/Vancouver' },
                factFieldIds: [],
            });
            const axis = rev.body.axis;
            const typed = (0, calendar_revision_js_1.draftCalendarRevision)(target, 'Appointments', {
                startFieldId: appointmentField.fieldId,
                axis,
                factFieldIds: [],
            });
            strict_1.default.equal(typed.body.sources[0].kind, 'typedPoint');
            const due = (0, calendar_revision_js_1.draftCalendarRevision)(target, 'Due dates', {
                startFieldId: prefix + 'first_day',
                axis: { kind: 'companyBusinessCalendar' },
                factFieldIds: [],
            });
            const changedAt = 'northstar.app:field.location_status_changed_at';
            const location = targets.find((t) => t.points.some((p) => p.point.fieldId === changedAt));
            const changes = (0, calendar_revision_js_1.draftCalendarRevision)(location, 'Location changes', {
                startFieldId: changedAt,
                axis,
                factFieldIds: ['northstar.app:field.location_name'],
            });
            const patch = await draft({
                kind: 'changeSet',
                patches: [rev, typed, due, changes],
            });
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)(calendarPredecessor, async (run) => {
                await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
                const read = () => (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                    databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.equal((await read()).outcome, 'loaded');
                await opened.service.activate(patch);
                const refused = await read();
                strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.ok(refused.message?.includes('surface-manifest requires version ' +
                    calendar_view_js_1.CALENDAR_READER +
                    ' and this runtime supports ' +
                    (calendar_view_js_1.CALENDAR_READER - 1)), refused.message);
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const create = async (name, start, end, civil) => {
                const result = await world.invoke('custom_absence_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [prefix + 'name']: name,
                        ...(civil
                            ? {
                                [appointmentField.fieldId]: (0, date_time_field_suite_js_1.value)(civil, {
                                    zone: 'America/Toronto',
                                }),
                            }
                            : {}),
                        ...(start ? { [prefix + 'first_day']: start } : {}),
                        ...(end ? { [prefix + 'last_day']: end } : {}),
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            await create('Toronto leave', '2026-03-08', '2026-03-08', '2026-03-08T05:59');
            await create('Long absence', '2026-01-31', '2026-03-10', '2026-03-08T06:01');
            await create('Unscheduled leave');
            await create('Incomplete leave', '2026-03-08');
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', rev.surfaceId);
            url.searchParams.set('date', '2026-03-08');
            url.searchParams.set('collectionCompany', agent_world_js_1.COMPANY);
            const served = async (surface, date) => {
                const target = new URL(url);
                target.searchParams.set('surface', surface);
                target.searchParams.set('collectionCompany', agent_world_js_1.COMPANY);
                target.searchParams.set('date', date);
                target.searchParams.set('period', 'day');
                const response = await fetch(target);
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html.slice(-1500));
                const entries = html.indexOf('data-platform-slot="calendar:calendarEntries"');
                strict_1.default.ok(entries >= 0, html.slice(-1500));
                return html.slice(entries);
            };
            for (const [code, instant] of [
                ['PRE', '2026-03-08T09:59:00.000Z'],
                ['POST', '2026-03-08T10:01:00.000Z'],
            ]) {
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await world.invoke('location_create', {
                    recordId,
                    relations: {},
                    values: {
                        'northstar.app:field.location_code': 'DST-' + code,
                        'northstar.app:field.location_name': 'Depot ' + code,
                        'northstar.app:field.location_type': 'northstar.app:option.warehouse',
                    },
                });
                strict_1.default.ok(created.outcome === 'succeeded' && created.readBack, JSON.stringify(created));
                const updated = await world.invoke('location_update', {
                    recordId,
                    expectedRevision: created.readBack.revision,
                    patch: {
                        [changedAt]: instant,
                        'northstar.app:field.location_status': 'northstar.app:option.location_status_quarantine',
                        'northstar.app:field.location_status_reason': 'Inspection',
                    },
                });
                strict_1.default.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
            }
            const depots = await served(changes.surfaceId, '2026-03-08');
            strict_1.default.match(depots, /DST-PRE/u);
            strict_1.default.match(depots, /Depot PRE/u);
            strict_1.default.match(depots, /DST-POST/u);
            strict_1.default.match(depots, /Depot POST/u);
            strict_1.default.match(depots, /01:59:00 (?:GMT|UTC)[−-]8/u);
            strict_1.default.match(depots, /03:01:00 (?:GMT|UTC)[−-]7/u);
            const appointments = await served(typed.surfaceId, '2026-03-08');
            strict_1.default.match(appointments, /01:59:00 (?:GMT|UTC)[−-]8/u);
            strict_1.default.match(appointments, /03:01:00 (?:GMT|UTC)[−-]7/u);
            strict_1.default.match(appointments, /America\/Toronto/u);
            const duePage = await served(due.surfaceId, '2026-03-08');
            strict_1.default.match(duePage, /Toronto leave/u);
            strict_1.default.match(duePage, /America\/Edmonton/u);
            strict_1.default.doesNotMatch(await served(rev.surfaceId, '2026-03-07'), /Toronto leave/u);
            strict_1.default.doesNotMatch(await served(rev.surfaceId, '2026-03-09'), /Toronto leave/u);
            const personHeaders = { cookie: 'northstar-demo-actor=buyer' };
            const read = async (period, page) => {
                const target = new URL(page ?? url.href, app.baseUrl);
                target.searchParams.set('period', period);
                const response = await fetch(target, { headers: personHeaders });
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html.slice(-1800));
                strict_1.default.match(html, /<h1>Leave days<\/h1>/u);
                return {
                    html,
                    work: (0, request_work_meter_js_1.parseServerTiming)(response.headers.get('server-timing')),
                };
            };
            strict_1.default.match((await read('unscheduled')).html, /Unscheduled leave/u);
            strict_1.default.match((await read('diagnostics')).html, /Incomplete leave/u);
            const day = (await read('day')).html;
            strict_1.default.match(day, /Toronto leave/u);
            strict_1.default.match(day, /Long absence/u);
            strict_1.default.match(day, /Continues from before this window/u);
            const measure = async () => {
                await read('month');
                const before = (0, catalog_parse_count_js_1.catalogParseCount)();
                const { html, work } = await read('month');
                const after = (0, catalog_parse_count_js_1.catalogParseCount)();
                strict_1.default.ok(work);
                strict_1.default.ok(work.transactions <= 2 &&
                    work.statements <= 40 &&
                    work.authorization <= 3 &&
                    work.repeats === 0, JSON.stringify(work));
                strict_1.default.equal(after.surfaceManifest, before.surfaceManifest);
                strict_1.default.equal(after.queryCatalog, before.queryCatalog);
                strict_1.default.equal(after.operationCatalog, before.operationCatalog);
                strict_1.default.match(html, /Long absence/u);
                return { html, work };
            };
            const assistant = new session_js_1.OperationsAgentSession({
                runtime: app.runtime,
                immediateEdits: [],
                companyId: agent_world_js_1.COMPANY,
                personHeaders,
                approve: () => Promise.resolve(false),
            });
            const context = await assistant.turnContext({
                surfaceId: rev.surfaceId,
                search: url.search + '&period=day',
            });
            strict_1.default.match(context, /Toronto leave/u);
            strict_1.default.match(context, /America\/Vancouver/u);
            strict_1.default.match(context, /"continuation":false/u);
            strict_1.default.doesNotMatch(context, /Unscheduled leave|Incomplete leave/u);
            const sparse = await measure();
            for (let i = 0; i < 100; i++)
                await create('Other leave ' + i, '2026-03-09', '2026-03-09');
            const full = await measure();
            strict_1.default.equal(full.work.statements, sparse.work.statements);
            strict_1.default.equal((full.html.match(/<li><a href=/gu) ?? []).length >= 100, true);
            const more = full.html.match(/<a href="([^"]+)">Next page<\/a>/u);
            strict_1.default.ok(more);
            strict_1.default.match(full.html, /Not fully loaded/u);
            const nextPage = new URL(more[1].replaceAll('&amp;', '&'), app.baseUrl);
            const second = await read('month', nextPage.href);
            strict_1.default.ok(second.work);
            strict_1.default.ok(second.work.transactions <= 2 &&
                second.work.statements <= 40 &&
                second.work.authorization <= 3 &&
                second.work.repeats === 0, JSON.stringify(second.work));
            strict_1.default.match(second.html, /Other leave/u);
            strict_1.default.doesNotMatch(second.html, /Toronto leave|Long absence|>Next page</u);
            strict_1.default.match(second.html, /<h2>[^<]* · Continuation<\/h2>/u);
            const firstPage = new URL(nextPage);
            firstPage.searchParams.delete('entries');
            const days = [
                ...second.html.matchAll(/<section class="calendar-day" data-empty="(true|false)"><h3><time datetime="([^"]+)">[^<]+<\/time><\/h3>([\s\S]*?)<\/section>/gu),
            ];
            strict_1.default.equal(days.length, 42);
            for (const [, empty, date, contents] of days) {
                const previous = contents.match(/<a href="([^"]+)">Earlier entries on the previous page<\/a>/u);
                // March 8 was on page one, March 9 is split, and the earlier long absence spans March 10.
                if (date <= '2026-03-10') {
                    strict_1.default.equal(empty, 'false', date);
                    strict_1.default.ok(previous, date);
                    strict_1.default.equal(new URL(previous[1].replaceAll('&amp;', '&'), app.baseUrl)
                        .href, firstPage.href, date);
                }
                else {
                    strict_1.default.equal(empty, 'true', date);
                    strict_1.default.equal(previous, null, date);
                }
            }
            const continuation = await assistant.turnContext({
                surfaceId: rev.surfaceId,
                search: nextPage.search,
            });
            strict_1.default.match(continuation, /"continuation":true/u);
            strict_1.default.match(continuation, /"previousEntriesThrough":"2026-03-10"/u);
            strict_1.default.match(continuation, /"partial":true/u);
            strict_1.default.match(continuation, /"more":false/u);
            strict_1.default.match(continuation, /Other leave/u);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
