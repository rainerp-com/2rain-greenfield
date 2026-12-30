"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-82 (estimate 592 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const date_time_field_suite_js_1 = require("../helpers/date-time-field-suite.js");
(0, node_test_1.default)('a dateTime field added to a populated record type builds its window index in the attempt and enters, refuses, lists and reads in record zone', { timeout: 1_800_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('date-time-field', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const options = { databaseUrl, tenantSlug: 'date-time-field' };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
        const ship = async (patch) => {
            const draft = await opened.service.draft(patch, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            return draft.patchId;
        };
        try {
            await opened.service.activate(await ship({
                kind: 'addRecordType',
                label: 'Equipment',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            }));
            const create = (name, values = {}) => world.invoke('custom_equipment_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                relations: {},
                values: {
                    [`${agent_world_js_1.NS}:field.custom_equipment_name`]: name,
                    ...values,
                },
            });
            console.error(`[date-time] record type active ${new Date().toISOString()}`);
            const earlier = await create('Earlier boiler');
            strict_1.default.equal(earlier.outcome, 'succeeded', JSON.stringify(earlier));
            // Existing populated table: exactly one window createIndex runs in
            // the approved attempt, and it ends ready and valid.
            const patchId = await ship(date_time_field_suite_js_1.appointment);
            await opened.service.activate(patchId);
            const indexName = (await pool.query(`SELECT element.physical_object_name AS name
                 FROM north_star_internal.module_storage_element_applications AS application
                 JOIN north_star_internal.module_storage_elements AS element
                   ON element.element_id = application.element_id
                WHERE element.element_kind = 'createIndex'
                  AND application.application_state = 'APPLIED'
                  AND application.attempt_id IS NOT NULL
                  AND application.generation_id = (
                    SELECT generation_id FROM north_star_internal.module_storage_generations
                     ORDER BY created_at DESC LIMIT 1)`)).rows.map((row) => row.name);
            strict_1.default.equal(indexName.length, 1, JSON.stringify(indexName));
            const index = await pool.query(`SELECT indisready AS ready, indisvalid AS valid,
                    pg_get_indexdef(indexrelid) AS definition
               FROM pg_index JOIN pg_class ON pg_class.oid = indexrelid
              WHERE relname = $1`, [indexName[0]]);
            strict_1.default.equal(index.rows[0]?.ready, true);
            strict_1.default.equal(index.rows[0]?.valid, true);
            strict_1.default.match(index.rows[0].definition, /btree \(tenant_id, environment_id, legal_entity_id, nsm_c_\w+, record_id\)/u);
            const check = await pool.query(`SELECT convalidated AS validated FROM pg_constraint
              WHERE contype = 'c' AND conrelid = (
                SELECT indrelid FROM pg_index JOIN pg_class ON pg_class.oid = indexrelid
                 WHERE relname = $1)
                AND pg_get_constraintdef(oid) LIKE '%make_interval%'`, [indexName[0]]);
            strict_1.default.deepEqual(check.rows, [{ validated: false }]);
            // The earlier row reads as absent.
            const before = await world.read('custom_equipment', earlier.readBack.recordId);
            strict_1.default.equal(before.values[date_time_field_suite_js_1.appointment.fieldId], null);
            // Typed entry, per-record zone. The spring gap refuses and keeps
            // the entry; the autumn repeat asks for an offset; a foreign offset
            // refuses; each offset of the repeat resolves to its own instant.
            const refused = async (civil, extra = {}) => {
                const error = await create('Refused', {
                    [date_time_field_suite_js_1.appointment.fieldId]: (0, date_time_field_suite_js_1.value)(civil, {
                        zone: 'America/Toronto',
                        ...extra,
                    }),
                }).then(() => null, (failure) => failure);
                strict_1.default.ok(error, `${civil} was accepted`);
                return error;
            };
            console.error(`[date-time] field active; index verified ${new Date().toISOString()}`);
            const gap = await refused('2026-03-08T02:30');
            strict_1.default.equal(gap.code, 'MODULE_FIELD_VALUE_INVALID');
            strict_1.default.equal(gap.details.reason, 'DATE_TIME_NONEXISTENT');
            strict_1.default.equal(gap.details.civil, '2026-03-08T02:30');
            const repeat = await refused('2026-11-01T01:30');
            strict_1.default.equal(repeat.details.reason, 'DATE_TIME_AMBIGUOUS');
            strict_1.default.equal(repeat.details.offsets, '-14400,-18000');
            const foreign = await refused('2026-11-01T01:30', {
                offsetSeconds: -21600,
            });
            strict_1.default.equal(foreign.details.reason, 'DATE_TIME_OFFSET_INVALID');
            const fixed = await refused('2026-11-01T09:00', {
                zone: 'Etc/GMT+5',
            });
            strict_1.default.equal(fixed.details.reason, 'DATE_TIME_ZONE_INVALID');
            const precise = await refused('2026-11-01T09:00:00.0001');
            strict_1.default.equal(precise.details.reason, 'DATE_TIME_PRECISION_EXCEEDED');
            const later = await create('Later', {
                [date_time_field_suite_js_1.appointment.fieldId]: (0, date_time_field_suite_js_1.value)('2026-11-01T01:30', {
                    zone: 'America/Toronto',
                    offsetSeconds: -18000,
                }),
            });
            const sooner = await create('Sooner', {
                [date_time_field_suite_js_1.appointment.fieldId]: (0, date_time_field_suite_js_1.value)('2026-11-01T01:30', {
                    zone: 'America/Toronto',
                    offsetSeconds: -14400,
                }),
            });
            const linked = await create('Linked zone', {
                [date_time_field_suite_js_1.appointment.fieldId]: (0, date_time_field_suite_js_1.value)('2026-11-01T12:00', {
                    zone: 'Canada/Eastern',
                }),
            });
            const defaulted = await create('Default zone', {
                [date_time_field_suite_js_1.appointment.fieldId]: (0, date_time_field_suite_js_1.value)('2026-11-01T12:00'),
            });
            const saved = (result) => index_js_1.SavedDateTimeSchema.parse(result.readBack.values[date_time_field_suite_js_1.appointment.fieldId]);
            strict_1.default.equal(saved(later).instant, '2026-11-01T06:30:00.000Z');
            strict_1.default.equal(saved(sooner).instant, '2026-11-01T05:30:00.000Z');
            strict_1.default.equal(saved(linked).zone, 'America/Toronto');
            strict_1.default.equal(saved(defaulted).zone, 'America/Edmonton');
            strict_1.default.equal((0, index_js_1.formatRecordZone)(saved(later)), 'November 1, 2026, 01:30 UTC−05:00 America/Toronto');
            strict_1.default.deepEqual(saved(later).zoneSource, { kind: 'perRecordIana' });
            strict_1.default.match(saved(later).tzdbVersion, /^\d{4}[a-z]$/u);
            // The list orders the two equal-looking civil times by instant,
            // with record ID breaking ties, and prints them in record zone.
            console.error(`[date-time] entries saved ${new Date().toISOString()}`);
            const listed = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${agent_world_js_1.NS}:query.custom_equipment_list`,
                arguments: {
                    includeArchived: false,
                    [`${agent_world_js_1.NS}:parameter.custom_equipment_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 50,
                        relationLabels: [],
                        schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [
                            { fieldId: date_time_field_suite_js_1.appointment.fieldId, direction: 'ascending' },
                        ],
                    },
                },
            }));
            const names = listed.records.map((record) => record.values[`${agent_world_js_1.NS}:field.custom_equipment_name`]);
            strict_1.default.deepEqual(names, [
                'Sooner',
                'Later',
                'Linked zone', // 12:00 Toronto, 17:00Z
                'Default zone', // 12:00 Edmonton, 18:00Z (UTC-6, IANA 2026c)
                'Earlier boiler',
            ]);
            const display = listed.records.find((record) => record.values[`${agent_world_js_1.NS}:field.custom_equipment_name`] === 'Later');
            strict_1.default.equal(display.displayValues?.[date_time_field_suite_js_1.appointment.fieldId], 'November 1, 2026, 01:30 UTC−05:00 America/Toronto');
            // Untouched keeps the capture; a changed civil time recaptures.
            const id = later.readBack.recordId;
            const kept = await world.invoke('custom_equipment_update', {
                recordId: id,
                expectedRevision: later.readBack.revision,
                patch: {
                    [date_time_field_suite_js_1.appointment.fieldId]: (0, date_time_field_suite_js_1.value)('2026-11-01T01:30', {
                        zone: 'America/Toronto',
                    }),
                },
            });
            strict_1.default.deepEqual(kept.readBack.values[date_time_field_suite_js_1.appointment.fieldId], later.readBack.values[date_time_field_suite_js_1.appointment.fieldId]);
            const moved = await world.invoke('custom_equipment_update', {
                recordId: id,
                expectedRevision: kept.readBack.revision,
                patch: {
                    [date_time_field_suite_js_1.appointment.fieldId]: (0, date_time_field_suite_js_1.value)('2026-11-02T09:15', {
                        zone: 'America/Vancouver',
                    }),
                },
            });
            // TIME-ZONE-DATA-1: British Columbia stays on UTC-7 from 2026-11-01
            // (IANA 2026b), so 09:15 is 16:15Z; zone data 2025c gave 17:15Z.
            strict_1.default.equal(index_js_1.SavedDateTimeSchema.parse(moved.readBack.values[date_time_field_suite_js_1.appointment.fieldId]).instant, '2026-11-02T16:15:00.000Z');
            // Database checks hold without the runtime: a partial capture and a
            // civil/offset/instant disagreement are refused by the table itself.
            const table = (await pool.query(`SELECT t.relname FROM pg_index AS i
                 JOIN pg_class AS t ON t.oid = i.indrelid
                 JOIN pg_class AS x ON x.oid = i.indexrelid
                WHERE x.relname = $1`, [indexName[0]])).rows[0].relname;
            const columns = (await pool.query(`SELECT attname, format_type(atttypid, atttypmod) AS typname
                 FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0
                 ORDER BY attnum`, [`north_star_module.${table}`])).rows;
            const civilColumn = columns.find((c) => c.typname === 'timestamp(3) without time zone').attname;
            const offsetColumn = columns.find((c) => c.typname === 'integer').attname;
            for (const [label, sql] of [
                [
                    'partial capture',
                    `UPDATE north_star_module.${table} SET ${civilColumn} = NULL WHERE record_id = $1`,
                ],
                [
                    'inconsistent offset',
                    `UPDATE north_star_module.${table} SET ${offsetColumn} = ${offsetColumn} + 3600 WHERE record_id = $1`,
                ],
            ])
                await strict_1.default.rejects(pool.query(sql, [id]), { code: '23514' }, label);
            console.error(`[date-time] database checks verified ${new Date().toISOString()}`);
            // Company-sourced field: the current company calendar decides.
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(pool, {
                tenantId: null,
                timeZone: 'America/Toronto',
            });
            const duePatch = await ship(date_time_field_suite_js_1.due);
            await opened.service.activate(duePatch);
            console.error(`[date-time] company field active ${new Date().toISOString()}`);
            const company = await create('Company', {
                [date_time_field_suite_js_1.due.fieldId]: (0, date_time_field_suite_js_1.value)('2026-11-01T01:30', { offsetSeconds: -14400 }),
            });
            const capture = index_js_1.SavedDateTimeSchema.parse(company.readBack.values[date_time_field_suite_js_1.due.fieldId]);
            strict_1.default.equal(capture.instant, '2026-11-01T05:30:00.000Z');
            strict_1.default.deepEqual(capture.zoneSource, {
                kind: 'companyBusinessCalendar',
                companyId: agent_world_js_1.COMPANY,
                calendarId: capture.zoneSource.kind === 'companyBusinessCalendar'
                    ? capture.zoneSource.calendarId
                    : '',
                dayBoundary: capture.zoneSource.kind === 'companyBusinessCalendar'
                    ? capture.zoneSource.dayBoundary
                    : '',
            });
            const companyGap = await create('Company gap', {
                [date_time_field_suite_js_1.due.fieldId]: (0, date_time_field_suite_js_1.value)('2026-03-08T02:30'),
            }).then(() => null, (error) => error);
            strict_1.default.equal(companyGap?.details.reason, 'DATE_TIME_NONEXISTENT');
            // A calendar change leaves an untouched value intact.
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(pool, {
                tenantId: null,
                timeZone: 'America/Edmonton',
            });
            const reread = await world.read('custom_equipment', company.readBack.recordId);
            strict_1.default.deepEqual(reread.values[date_time_field_suite_js_1.due.fieldId], capture);
            // Pointer rollback hides the field and keeps the stored capture;
            // re-activating the same release reads the original value again.
            const companyId = company.readBack.recordId;
            await opened.service.rollback();
            const hidden = await world.read('custom_equipment', companyId);
            strict_1.default.equal(date_time_field_suite_js_1.due.fieldId in hidden.values, false);
            strict_1.default.ok(date_time_field_suite_js_1.appointment.fieldId in hidden.values);
            await opened.service.approve(duePatch);
            await opened.service.activate(duePatch);
            strict_1.default.deepEqual((await world.read('custom_equipment', companyId)).values[date_time_field_suite_js_1.due.fieldId], capture);
            // Presence is admitted at run time: a job named for an appointment
            // refuses without one, on create and on an update that leaves the
            // field out of its patch, and saves with one.
            const schemaVersion = 'v6';
            const nameField = `${agent_world_js_1.NS}:field.custom_equipment_name`;
            await opened.service.activate(await ship({
                kind: 'addValidation',
                rule: {
                    kind: 'validationRule',
                    schemaVersion,
                    ruleId: `${agent_world_js_1.NS}:rule.custom_equipment_needs_appointment`,
                    targetId: date_time_field_suite_js_1.equipment,
                    boundOperationIds: [
                        `${agent_world_js_1.NS}:operation.custom_equipment_create`,
                        `${agent_world_js_1.NS}:operation.custom_equipment_update`,
                    ],
                    trigger: {
                        schemaVersion,
                        kind: 'afterDefaultsOrChangedFields',
                    },
                    absence: { schemaVersion, kind: 'validationThreeValued' },
                    effect: 'refuse',
                    existingRecords: 'grandfather',
                    message: 'This job needs an appointment.',
                    fieldAnchors: [date_time_field_suite_js_1.appointment.fieldId],
                    predicate: {
                        schemaVersion,
                        kind: 'any',
                        terms: [
                            {
                                schemaVersion,
                                kind: 'not',
                                term: {
                                    schemaVersion,
                                    kind: 'comparison',
                                    operator: 'equal',
                                    left: {
                                        schemaVersion,
                                        kind: 'field',
                                        fieldId: nameField,
                                        select: 'value',
                                    },
                                    right: {
                                        schemaVersion,
                                        kind: 'literal',
                                        scalar: { kind: 'text', value: 'Needs appointment' },
                                    },
                                },
                            },
                            {
                                schemaVersion,
                                kind: 'required',
                                operand: {
                                    schemaVersion,
                                    kind: 'field',
                                    fieldId: date_time_field_suite_js_1.appointment.fieldId,
                                    select: 'value',
                                },
                            },
                        ],
                    },
                },
            }));
            await strict_1.default.rejects(create('Needs appointment'), {
                code: 'MODULE_VALIDATION_REFUSED',
            });
            const booked = await create('Needs appointment', {
                [date_time_field_suite_js_1.appointment.fieldId]: (0, date_time_field_suite_js_1.value)('2026-11-03T08:00', {
                    zone: 'America/Toronto',
                }),
            });
            strict_1.default.equal(booked.outcome, 'succeeded');
            const unbooked = await world.read('custom_equipment', companyId);
            await strict_1.default.rejects(world.invoke('custom_equipment_update', {
                recordId: companyId,
                expectedRevision: unbooked.revision,
                patch: { [nameField]: 'Needs appointment' },
            }), { code: 'MODULE_VALIDATION_REFUSED' });
            // Ruling 2026-11-21: on a shared record type a company-sourced
            // field resolves through the writer's authorized working company;
            // without one the entry is refused by name and kept.
            await opened.service.activate(await ship({
                kind: 'addRecordType',
                label: 'Visit',
                companyOwnership: 'tenantShared',
                fields: [{ label: 'Name', type: 'text', required: true }],
            }));
            const visitEntity = `${agent_world_js_1.NS}:entity.custom_visit`;
            const visitDue = {
                ...date_time_field_suite_js_1.due,
                target: { kind: 'tenantRecordType', recordTypeId: visitEntity },
                fieldId: `${agent_world_js_1.NS}:field.custom_visit_due_at`,
            };
            await opened.service.activate(await ship(visitDue));
            const visit = (entry) => world.invoke('custom_visit_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: {
                    [`${agent_world_js_1.NS}:field.custom_visit_name`]: 'Visit',
                    [visitDue.fieldId]: entry,
                },
            });
            const unscoped = await visit((0, date_time_field_suite_js_1.value)('2026-11-04T10:00')).then(() => null, (error) => error);
            strict_1.default.equal(unscoped?.code, 'MODULE_FIELD_VALUE_INVALID');
            strict_1.default.equal(unscoped?.details.reason, 'DATE_TIME_COMPANY_REQUIRED');
            const scoped = await visit((0, date_time_field_suite_js_1.value)('2026-11-04T10:00', { companyId: agent_world_js_1.COMPANY }));
            const shared = index_js_1.SavedDateTimeSchema.parse(scoped.readBack.values[visitDue.fieldId]);
            strict_1.default.equal(shared.zoneSource.kind === 'companyBusinessCalendar' &&
                shared.zoneSource.companyId, agent_world_js_1.COMPANY);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
