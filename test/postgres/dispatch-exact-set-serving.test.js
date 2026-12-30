"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-394 (estimate 310 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const node_crypto_1 = require("node:crypto");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const service_use_js_1 = require("../../packages/domain/src/billing/service-use.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const arrange_js_1 = require("../agent/arrange.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const dispatch_definition_js_1 = require("../helpers/dispatch-definition.js");
const dispatch_journey_js_1 = require("../helpers/dispatch-journey.js");
(0, node_test_1.default)('the operating assistant waits for the dispatcher to approve all five positions', async () => {
    await (0, dispatch_journey_js_1.withDispatchDay)(dispatch_definition_js_1.businesses[0], async ({ app, definition, admin, calendar, owner, ids, databaseUrl, url, }) => {
        const { job } = definition;
        const hours = [
            ['08:00', '11:00'],
            ['08:00', '11:00'],
            ['07:30', '11:30'],
            ['08:30', '10:30'],
            ['08:30', '10:30'],
        ];
        const members = ids.map((resourceId, i) => {
            const [start, end] = hours[i].map((h) => '2030-11-04T' + h);
            return {
                operationId: (0, dispatch_definition_js_1.id)('operation', job + '_hold_' + i),
                recordId: owner.recordId,
                expectedOwnerRevision: owner.revision,
                resourceId,
                quantity: '1',
                interval: { kind: 'time', start: start, end: end },
                reviewed: { start: start + ':00-05:00', end: end + ':00-05:00' },
            };
        });
        const count = async () => (await admin.query('SELECT count(*)::int AS n FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key) WHERE o.record_id=$1', [owner.recordId])).rows[0].n;
        const recordUrl = await app.runtime.entry.run({ headers: dispatch_journey_js_1.manager }, async (view) => {
            const { surfaces } = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
            const record = surfaces.find((r) => r.surfaceId ===
                definition.desk.calendarResourceRows.body.recordSurfaceId);
            return new URL((0, component_registry_js_1.surfaceHref)(record, owner.recordId, false, {
                view,
                legalEntitySelection: [agent_world_js_1.COMPANY],
            }), url);
        });
        const task = async (fields) => {
            const response = await fetch(recordUrl, {
                method: 'POST',
                headers: { ...dispatch_journey_js_1.manager, origin: recordUrl.origin },
                body: new URLSearchParams(fields),
            });
            const html = await response.text();
            strict_1.default.equal(response.status, 200, html.slice(-1600));
            return html;
        };
        const holdId = (0, dispatch_definition_js_1.id)('operation', job + '_set_hold'), confirmId = (0, dispatch_definition_js_1.id)('operation', job + '_set_confirm');
        const open = await fetch(recordUrl, { headers: dispatch_journey_js_1.manager });
        strict_1.default.equal(open.status, 200);
        strict_1.default.match(await open.text(), /name="bookingSet"[^>]*>Hold resources</u);
        const fresh = await task({ bookingSet: holdId, day: '2030-11-04' });
        strict_1.default.equal((fresh.match(/<fieldset>/gu) ?? []).length, 5);
        strict_1.default.ok(!fresh.includes(confirmId));
        for (const consent of [false, true]) {
            let asked = 0;
            const assistant = new index_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                personHeaders: dispatch_journey_js_1.manager,
                companyId: agent_world_js_1.COMPANY,
                businessCalendar: {
                    timeZone: 'America/New_York',
                    businessDayBoundary: '00:00',
                },
                autoApproveReversible: true,
                approve: async (plan) => {
                    asked++;
                    strict_1.default.match(JSON.stringify(plan), /07:30/u);
                    return consent;
                },
            });
            const seen = await assistant.call('erp_query', {
                queryId: (0, dispatch_definition_js_1.id)('query', job + '_get'),
                arguments: { recordId: owner.recordId },
            });
            strict_1.default.equal(seen.isError, false, JSON.stringify(seen.content));
            const plan = await assistant.call('erp_plan', {
                intents: [
                    {
                        operationId: (0, dispatch_definition_js_1.id)('operation', job + '_set_hold'),
                        target: owner.recordId,
                        arguments: {
                            companyId: agent_world_js_1.COMPANY,
                            calendar: { id: calendar, version: 1 },
                            members,
                        },
                    },
                ],
            });
            strict_1.default.equal(plan.isError, false, JSON.stringify(plan.content));
            strict_1.default.equal(assistant.approvals[0]?.riskClass, 'needsYes');
            strict_1.default.equal(asked, 1, 'the assistant skipped the dispatcher’s decision');
            strict_1.default.equal(await count(), 0);
            const result = await assistant.call('erp_execute', {
                planId: plan.content.planId,
                executionIdempotencyKey: 'dispatch-' + String(consent),
            });
            strict_1.default.equal(result.isError, !consent, JSON.stringify(result.content));
            strict_1.default.equal(await count(), consent ? 5 : 0);
        }
        const current = await task({ bookingSet: holdId, day: '2030-11-04' });
        strict_1.default.ok(current.includes(confirmId), 'the held group must offer its Confirm Task');
        const taskButton = (operationId) => '<button name="bookingSet" value="' + operationId + '">';
        const before = await (await fetch(recordUrl, { headers: dispatch_journey_js_1.manager })).text();
        strict_1.default.ok(before.includes(taskButton(holdId)), 'the job must offer Hold resources before its grant is revoked');
        for (const setOperation of [holdId, confirmId])
            strict_1.default.ok(!before.includes('name="operationId" value="' + setOperation + '"'), 'a set operation must not also render as a bare command without its members');
        await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND permission_id=$2', [app.runtime.identity.tenantId, (0, dispatch_definition_js_1.id)('permission', job + '_set_hold')]);
        const independent = await fetch(recordUrl, { headers: dispatch_journey_js_1.manager });
        strict_1.default.equal(independent.status, 200);
        const recordActions = await independent.text();
        strict_1.default.ok(recordActions.includes(taskButton(confirmId)), 'Confirm disappeared when only the Hold grant was revoked');
        strict_1.default.ok(!recordActions.includes('value="' + holdId + '"'), 'Hold is still offered after its grant was revoked');
        const groupId = (await admin.query('SELECT DISTINCT c.group_id FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key) WHERE o.record_id=$1', [owner.recordId])).rows[0].group_id;
        const reviewed = await task({
            bookingSet: confirmId,
            groupId,
            day: '2030-11-04',
            review: 'yes',
        });
        strict_1.default.match(reviewed, /Approve Confirm resources/u);
        const decode = (value) => value
            .replaceAll('&quot;', '"')
            .replaceAll('&#39;', "'")
            .replaceAll('&amp;', '&');
        const submitted = Object.fromEntries([
            ...reviewed.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
        ].map((m) => [m[1], decode(m[2])]));
        strict_1.default.match(await task(submitted), /Resources confirmed/u);
        // A swap on the truck moves the member; every reader shows the replacement only.
        const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
        const truckType = definition.types[dispatch_definition_js_1.businesses[0].positions[2]];
        const replacement = (0, node_crypto_1.randomUUID)();
        const created = await world.invoke(truckType + '_create', {
            recordId: replacement,
            values: {
                [(0, dispatch_definition_js_1.id)('field', truckType + '_name')]: 'T-14',
                [(0, dispatch_definition_js_1.id)('field', truckType + '_condition')]: (0, dispatch_definition_js_1.id)('option', truckType + '_condition_ready'),
            },
            relations: {},
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        const truck = (await admin.query('SELECT c.booking_id,c.revision FROM platform.booking_commitments c JOIN platform.booking_resources d USING(resource_key) WHERE c.group_id=$1 AND d.record_id=$2', [groupId, ids[2]])).rows[0];
        const swapped = await world.invoke(job + '_swap_2', {
            recordId: owner.recordId,
            expectedRevision: owner.revision,
            arguments: {
                bookingId: truck.booking_id,
                bookingRevision: truck.revision,
                replacementResourceId: replacement,
            },
        });
        strict_1.default.equal(swapped.outcome, 'succeeded', JSON.stringify(swapped));
        const cancelTask = await task({
            bookingSet: (0, dispatch_definition_js_1.id)('operation', job + '_set_cancel'),
            groupId,
            day: '2030-11-04',
        });
        strict_1.default.ok(cancelTask.includes('T-14') && !cancelTask.includes('T-12'), 'the Cancel Task still shows the swapped-out truck');
        await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('9ea9f5a4e4a04b356a3f12db0dd1cb8b95429f6c', async (run) => {
            await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
            const refused = await (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                databaseUrl,
                identity: app.runtime.identity,
            });
            strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
            strict_1.default.match(refused.message ?? '', new RegExp('operation-catalog requires version ' +
                booking_js_1.BOOKING_EXACT_SET_OPERATION_READER, 'u'));
        });
    }, 'exactSet');
});
(0, node_test_1.default)('repair dispatch preserves the pump rental, billable time, stock and ledger through retry', async () => {
    await (0, dispatch_journey_js_1.withDispatchDay)(dispatch_definition_js_1.businesses[0], async ({ app, admin, databaseUrl, definition, owner, subject, ids, calendar, }) => {
        const { job, sources } = definition;
        const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
        const rental = await world.create(job, { name: 'Pump rental' }, { station: subject });
        const rentalSlot = (0, dispatch_definition_js_1.id)('slot', job + '_rental');
        await admin.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
        await admin.query("INSERT INTO public.booking_test_clock VALUES ('2025-02-11T11:00Z')");
        await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        const rent = async (verb, args) => {
            const result = await world.invoke(job + '_rental_' + verb, {
                recordId: rental.recordId,
                expectedRevision: rental.revision,
                arguments: args,
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.capabilityResult;
        };
        const held = await rent('hold', {
            resourceId: subject,
            quantity: '1',
            interval: {
                kind: 'time',
                start: '2025-02-11T12:00',
                end: '2030-12-11T13:00',
            },
        });
        const booked = await rent('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        await admin.query("UPDATE public.booking_test_clock SET instant='2025-02-11T12:00Z'");
        const started = await rent('start', {
            bookingId: booked.bookingId,
            bookingRevision: booked.revision,
        });
        strict_1.default.equal(started.state, 'inUse');
        await admin.query("UPDATE public.booking_test_clock SET instant='2025-02-11T13:00Z'");
        const tables = await app.runtime.entry.run({ headers: dispatch_journey_js_1.manager }, async (view) => {
            const res = await admin.query("SELECT value->>'entityId' AS id,value->>'physicalTableName' AS physical FROM jsonb_array_elements(north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload')->'entities') WHERE value->>'entityId'=ANY($4::text[]) ORDER BY id", [
                app.runtime.identity.tenantId,
                app.runtime.identity.environmentId,
                view.release.releaseId,
                [
                    (0, dispatch_definition_js_1.id)('entity', 'inventory_movement'),
                    (0, dispatch_definition_js_1.id)('entity', 'posted_stock_balance'),
                ],
            ]);
            strict_1.default.equal(res.rowCount, 2);
            return res.rows.map((row) => {
                strict_1.default.match(row.physical, /^[a-z_][a-z0-9_]{0,62}$/u);
                return 'north_star_module."' + row.physical + '"';
            });
        });
        const snapshot = async () => {
            const usage = await app.runtime.entry.run({ headers: dispatch_journey_js_1.manager }, async (view) => {
                const result = await app.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: (0, dispatch_definition_js_1.id)('query', job + '_usage'),
                    arguments: {
                        recordId: rental.recordId,
                        [(0, dispatch_definition_js_1.id)('parameter', job + '_get_legal_entity_scope')]: agent_world_js_1.COMPANY,
                        usage: {
                            from: '2025-02-11T12:00:00Z',
                            until: '2025-02-11T13:00:00Z',
                        },
                    },
                });
                strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
                return (0, service_use_js_1.serviceUseCoverage)({
                    snapshot: (0, booking_js_1.bookingServiceUse)(result.records[0].values[(0, dispatch_definition_js_1.id)('metric', job + '_usage')]),
                    subjectId: rentalSlot,
                    owner: {
                        entityId: rental.entityId,
                        recordId: rental.recordId,
                        companyId: agent_world_js_1.COMPANY,
                    },
                }, 'each', '2025-02-11T13:00:00Z');
            });
            const rentalBooking = (await admin.query('SELECT to_jsonb(c) AS fact FROM platform.booking_commitments c WHERE booking_id=$1', [started.bookingId])).rows;
            strict_1.default.equal(rentalBooking.length, 1);
            return {
                rentalBooking,
                usage,
                financial: await Promise.all([
                    ...tables,
                    'platform.inventory_movement_facts',
                    'platform.ledger_entries',
                    'platform.ledger_lines',
                    'platform.ledger_balances',
                ].map(async (table) => (await admin.query('SELECT to_jsonb(r) AS fact FROM ' +
                    table +
                    ' r WHERE tenant_id=$1 ORDER BY to_jsonb(r)::text', [app.runtime.identity.tenantId])).rows)),
            };
        };
        const stock = (0, arrange_js_1.ids)();
        await (0, arrange_js_1.openingStock)(world, stock.notebook, stock.calgary, '4');
        const books = await admin.connect();
        try {
            await books.query('BEGIN');
            await books.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [app.runtime.identity.tenantId, app.runtime.identity.environmentId]);
            await books.query('SELECT north_star_internal.ledger_provision_company($1)', [agent_world_js_1.COMPANY]);
            const { rows: [scope], } = await books.query('SELECT books_start::text AS start,greatest(CURRENT_DATE,books_start,closed_through+1)::text AS day FROM platform.ledger_companies WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3', [
                app.runtime.identity.tenantId,
                app.runtime.identity.environmentId,
                agent_world_js_1.COMPANY,
            ]);
            strict_1.default.ok(scope);
            if (!scope.start)
                await books.query('SELECT north_star_internal.ledger_set_books_start($1,$2)', [agent_world_js_1.COMPANY, scope.day]);
            const cash = (0, node_crypto_1.randomUUID)(), revenue = (0, node_crypto_1.randomUUID)();
            for (const [account, code, role] of [
                [cash, '9111', 'cash'],
                [revenue, '9112', 'revenue'],
            ]) {
                await books.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                    agent_world_js_1.COMPANY,
                    account,
                    code,
                    'northstar.ledger:role.' + role,
                    'Rental ' + role,
                ]);
            }
            await books.query("SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)", [
                (0, node_crypto_1.randomUUID)(),
                agent_world_js_1.COMPANY,
                { civil: scope.day },
                JSON.stringify([
                    { accountId: cash, side: 'D', amount: 1500 },
                    { accountId: revenue, side: 'C', amount: 1500 },
                ]),
                { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
            ]);
            await books.query('COMMIT');
        }
        catch (error) {
            await books.query('ROLLBACK');
            throw error;
        }
        finally {
            books.release();
        }
        const before = await snapshot();
        strict_1.default.ok(before.financial[0].length && before.financial[1].length, 'stock movements and posted balances must exist');
        // Only document stock (0099-0104) writes platform movement facts; this
        // journey's movements are the module rows asserted above. Pin the
        // emptiness so the comparison below is never silently vacuous.
        strict_1.default.equal(before.financial[2].length, 0, 'platform inventory movement facts appeared; compare them non-vacuously');
        strict_1.default.ok(before.financial[3].length &&
            before.financial[4].length &&
            before.financial[5].length, 'posted journal entries, lines and balances must exist');
        strict_1.default.ok(before.usage.bands[0]?.intervals.length, 'the rented pump must have billable use before dispatch');
        strict_1.default.ok(!ids.includes(subject));
        const hours = [
            ['08:00', '11:00'],
            ['08:00', '11:00'],
            ['07:30', '11:30'],
            ['08:30', '10:30'],
            ['08:30', '10:30'],
        ];
        const group = async (verb, args, key = (0, node_crypto_1.randomUUID)()) => {
            const result = await world.invoke(job + '_set_' + verb, {
                recordId: owner.recordId,
                expectedRevision: owner.revision,
                arguments: args,
            }, { idempotencyKey: key });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            strict_1.default.deepEqual(await snapshot(), before, 'dispatch changed rental or financial evidence');
            return result.capabilityResult;
        };
        const proposal = {
            companyId: agent_world_js_1.COMPANY,
            calendar: { id: calendar, version: 1 },
            members: ids.map((resourceId, i) => {
                const [start, end] = hours[i].map((h) => '2030-11-04T' + h);
                return {
                    operationId: (0, dispatch_definition_js_1.id)('operation', job + '_hold_' + i),
                    recordId: owner.recordId,
                    expectedOwnerRevision: owner.revision,
                    resourceId,
                    quantity: '1',
                    interval: { kind: 'time', start: start, end: end },
                    reviewed: { start: start + ':00-05:00', end: end + ':00-05:00' },
                };
            }),
        };
        let state = await group('hold', proposal);
        for (const verb of ['confirm', 'cancel']) {
            const key = (0, node_crypto_1.randomUUID)(), args = {
                companyId: agent_world_js_1.COMPANY,
                groupId: state.groupId,
                members: state.members.map((m) => ({
                    recordId: owner.recordId,
                    expectedOwnerRevision: owner.revision,
                    operationId: (0, dispatch_definition_js_1.id)('operation', job +
                        '_' +
                        verb +
                        '_' +
                        sources.findIndex((s) => s.slotId === m.slotId)),
                    bookingId: m.bookingId,
                    bookingRevision: m.revision,
                })),
            };
            state = await group(verb, args, key);
            if (verb === 'cancel')
                strict_1.default.deepEqual(await group(verb, args, key), state);
        }
        const evidence = await admin.query("SELECT h.revision,count(*)::int AS members,count(DISTINCT h.receipt_id)::int AS receipts FROM platform.booking_history h JOIN platform.booking_receipts r USING(tenant_id,environment_id,receipt_id) WHERE h.after_fact->>'group_id'=$1 GROUP BY h.revision ORDER BY h.revision", [state.groupId]);
        strict_1.default.deepEqual(evidence.rows, [1, 2, 3].map((revision) => ({ revision, members: 5, receipts: 1 })));
    }, 'repair');
});
