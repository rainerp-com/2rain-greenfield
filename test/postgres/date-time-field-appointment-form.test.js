"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-455 (estimate 189 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const date_time_field_suite_js_1 = require("../helpers/date-time-field-suite.js");
(0, node_test_1.default)('a shared appointment form saves the displayed company and reopens its own zone', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('date-time-shared-form', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const options = { databaseUrl, tenantSlug: 'date-time-shared-form' };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
        try {
            const change = await opened.service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Equipment',
                        companyOwnership: 'tenantShared',
                        fields: [{ label: 'Name', type: 'text', required: true }],
                    },
                    date_time_field_suite_js_1.appointment,
                    date_time_field_suite_js_1.due,
                ],
            }, 'visualBuilder');
            strict_1.default.equal(change.status, 'drafted', JSON.stringify(change));
            await opened.service.approve(change.patchId);
            await opened.service.activate(change.patchId);
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(pool, {
                tenantId: null,
                timeZone: 'America/Toronto',
            });
            const createCompany = async (code, status) => {
                const result = await world.invoke('legal_entity_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    relations: {},
                    values: {
                        [`${agent_world_js_1.NS}:field.legal_entity_name`]: code,
                        [`${agent_world_js_1.NS}:field.legal_entity_code`]: code,
                        [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                        [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_${status}`,
                    },
                });
                return result.readBack;
            };
            const inactive = await createCompany('C5-INACTIVE', 'archived');
            const archived = await createCompany('C5-ARCHIVED', 'active');
            await world.invoke('legal_entity_archive', {
                recordId: archived.recordId,
                expectedRevision: archived.revision,
            });
            for (const companyId of [
                (0, node_crypto_1.randomUUID)(),
                inactive.recordId,
                archived.recordId,
            ]) {
                await strict_1.default.rejects(world.invoke('custom_equipment_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    relations: {},
                    values: {
                        [`${agent_world_js_1.NS}:field.custom_equipment_name`]: 'Refused visit',
                        [date_time_field_suite_js_1.due.fieldId]: {
                            schemaVersion: 'northstar.date-time-value/v1',
                            civil: '2026-11-02T12:00',
                            companyId,
                        },
                    },
                }), {
                    code: 'MODULE_FIELD_VALUE_INVALID',
                    details: { reason: 'DATE_TIME_COMPANY_REQUIRED' },
                }, 'shared capture requires a live working company');
            }
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.custom_equipment_form`);
            const scope = `${agent_world_js_1.NS}:parameter.on_hand_legal_entity_id`;
            const selected = (await createCompany('C5-OTHER', 'active')).recordId;
            url.searchParams.set(scope, selected);
            const headers = {
                cookie: 'northstar-demo-actor=manager',
                origin: url.origin,
            };
            // Submit the rendered inputs, including blank-field intents. HTML
            // selects default to their first option when none is selected.
            const form = async (target = url) => {
                const page = await fetch(target, { headers });
                const html = await page.text();
                const match = /<form id="surface-record-form" method="post" action="([^"]*)">([\s\S]*?)<\/form>/u.exec(html);
                strict_1.default.ok(match, 'the shared record form was rendered');
                const body = new URLSearchParams();
                for (const [input] of match[2].matchAll(/<input\b[^>]*>/gu)) {
                    const name = /\bname="([^"]+)"/u.exec(input)?.[1];
                    if (name)
                        body.set(name, /\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '');
                }
                for (const [, name, options] of match[2].matchAll(/<select\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gu)) {
                    const chosen = /<option value="([^"]*)" selected>/u.exec(options) ??
                        /<option value="([^"]*)"/u.exec(options);
                    if (chosen)
                        body.set(name, chosen[1]);
                }
                return {
                    body,
                    post: async () => {
                        const response = await fetch(new URL(match[1].replaceAll('&amp;', '&'), url), { method: 'POST', headers, body });
                        const result = await response.text();
                        strict_1.default.equal(response.status, 200, result.slice(-1500));
                        return result;
                    },
                };
            };
            const first = await form();
            strict_1.default.equal(first.body.get(`value:${date_time_field_suite_js_1.due.fieldId}:company`), selected, 'the shared form pins the displayed workspace company');
            const otherTab = new URL(url);
            otherTab.searchParams.set(scope, agent_world_js_1.COMPANY);
            strict_1.default.equal((await form(otherTab)).body.get(`value:${date_time_field_suite_js_1.due.fieldId}:company`), agent_world_js_1.COMPANY);
            first.body.set(`value:${agent_world_js_1.NS}:field.custom_equipment_name`, 'Visit');
            first.body.set(`value:${date_time_field_suite_js_1.due.fieldId}`, '2026-11-02T09:00');
            first.body.set(`value:${date_time_field_suite_js_1.appointment.fieldId}`, '2026-11-02T10:00');
            first.body.set(`value:${date_time_field_suite_js_1.appointment.fieldId}:zone`, 'UTC');
            const confirmation = await first.post();
            strict_1.default.ok(confirmation.includes(`name="value:${date_time_field_suite_js_1.due.fieldId}:company" value="${selected}"`), 'the saved form keeps the workspace company shown on submit');
            const recordId = first.body.get('recordId');
            const read = () => app.runtime.entry.run({ headers }, async (view) => (await app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${agent_world_js_1.NS}:query.custom_equipment_get`,
                arguments: { recordId },
            })).records[0]);
            const prior = await read();
            const source = index_js_1.SavedDateTimeSchema.parse(prior.values[date_time_field_suite_js_1.due.fieldId]).zoneSource;
            strict_1.default.equal(source.kind === 'companyBusinessCalendar' && source.companyId, selected);
            strict_1.default.equal(index_js_1.SavedDateTimeSchema.parse(prior.values[date_time_field_suite_js_1.appointment.fieldId]).zone, 'Etc/UTC');
            url.searchParams.set('record', recordId);
            const reopened = await form();
            reopened.body.set(`value:${date_time_field_suite_js_1.appointment.fieldId}`, '2026-11-02T12:00');
            await reopened.post();
            const saved = index_js_1.SavedDateTimeSchema.parse((await read()).values[date_time_field_suite_js_1.appointment.fieldId]);
            strict_1.default.equal(saved.instant, '2026-11-02T12:00:00.000Z', 'editing the reopened UTC value keeps noon UTC');
            strict_1.default.equal(saved.zone, 'Etc/UTC');
            strict_1.default.equal(saved.zoneSource.kind, 'perRecordIana');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
