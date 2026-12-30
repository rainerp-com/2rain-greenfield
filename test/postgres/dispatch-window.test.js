"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-543 (estimate 248 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importStar(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const archived_commit_js_1 = require("../helpers/archived-commit.js");
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const node_crypto_1 = require("node:crypto");
const dispatch_journey_js_1 = require("../helpers/dispatch-journey.js");
const dispatch_definition_js_1 = require("../helpers/dispatch-definition.js");
const booking_release_js_1 = require("../helpers/booking-release.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const resource_timeline_js_1 = require("../../packages/canonical-model/src/resource-timeline.js");
// The history below lives in one disposable database. Each case restores any
// live state another case reads, and the paging fixture uses its own day.
const ready = Promise.withResolvers();
const close = Promise.withResolvers();
let fixtureLifetime;
(0, node_test_1.before)(async () => {
    fixtureLifetime = (0, dispatch_journey_js_1.withDispatchDay)(dispatch_definition_js_1.businesses[0], async (f) => {
        ready.resolve(f);
        await close.promise;
    });
    await Promise.race([ready.promise, fixtureLifetime]);
});
(0, node_test_1.after)(async () => {
    close.resolve();
    await fixtureLifetime;
});
async function useDiary(run) {
    await run(await ready.promise);
}
(0, node_test_1.default)('a readable job with only booking detail denied yields one anonymous busy interval', async () => {
    await useDiary(async ({ window, definition, admin, owner, bookings }) => {
        strict_1.default.ok((await window()).segments.some((s) => s.kind === 'booking' && s.ownerId === owner.recordId));
        const hidden = await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id', [(0, dispatch_definition_js_1.id)('permission', definition.job + '_booking_detail')]);
        strict_1.default.ok(hidden.rowCount);
        const result = await window();
        strict_1.default.equal(result.segments.length, 1);
        strict_1.default.equal(result.segments[0]?.kind, 'busy', 'an otherwise readable job leaked denied booking detail');
        strict_1.default.ok(!JSON.stringify(result).includes(owner.recordId) &&
            !JSON.stringify(result).includes(bookings[0]));
        await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])', [
            (0, dispatch_definition_js_1.id)('permission', definition.job + '_booking_detail'),
            hidden.rows.map((r) => r.role_id),
        ]);
    });
});
(0, node_test_1.default)('a job read revoked independently of booking detail yields anonymous occupancy', async () => {
    await useDiary(async ({ window, definition, admin }) => {
        const permission = (0, dispatch_definition_js_1.id)('permission', definition.job + '_read');
        const result = await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id', [permission]);
        strict_1.default.ok(result.rowCount);
        try {
            strict_1.default.equal((await window()).segments[0]?.kind, 'busy', 'booking detail bypassed the separate job read grant');
        }
        finally {
            await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])', [permission, result.rows.map((r) => r.role_id)]);
        }
    });
});
(0, node_test_1.default)('the diary includes unselected slots and keeps the half-open end', async () => {
    await useDiary(async ({ window, definition }) => {
        const result = await window({ slots: [definition.sources[1].slotId] });
        strict_1.default.equal(result.segments[0]?.kind, 'busy', 'unselected slots erased occupied time');
        const tomorrow = await window({ date: '2030-11-04' });
        strict_1.default.deepEqual(tomorrow.segments, []);
    });
});
(0, node_test_1.default)('equal resource UUIDs retain their typed booking identities before job filters', async () => {
    await useDiary(async ({ window, ids, bookings, definition }) => {
        for (const index of [0, 2, 3]) {
            strict_1.default.equal(ids[index], ids[0]);
            const result = await window({}, index);
            strict_1.default.deepEqual(result.segments.map((s) => s.kind === 'booking' ? s.bookingId : s.kind), [bookings[index]], 'the diary mixed records with the same UUID from another resource type');
        }
        const filtered = await window({
            filters: {
                [definition.desk.calendarResourceRows.body.title.fieldId]: 'Other job',
            },
        });
        strict_1.default.equal(filtered.segments[0]?.kind, 'busy', 'a job display filter erased occupied time');
    });
});
async function createCompany(world, companyId, code) {
    const company = await world.invoke('legal_entity_create', {
        recordId: companyId,
        relations: {},
        values: {
            [(0, dispatch_definition_js_1.id)('field', 'legal_entity_code')]: code,
            [(0, dispatch_definition_js_1.id)('field', 'legal_entity_name')]: code,
            [(0, dispatch_definition_js_1.id)('field', 'legal_entity_status')]: (0, dispatch_definition_js_1.id)('option', 'legal_entity_status_active'),
            [(0, dispatch_definition_js_1.id)('field', 'legal_entity_is_default')]: false,
        },
    });
    strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
}
(0, node_test_1.default)('another company owns the readable job on the shared diary', async () => {
    await useDiary(async ({ app, databaseUrl, definition, window, ids, owner }) => {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
        const companyB = (0, node_crypto_1.randomUUID)(), foreign = (0, node_crypto_1.randomUUID)(), index = 2, job = definition.job;
        await createCompany(world, companyB, 'SOUTH');
        const created = await world.invoke(job + '_create', {
            recordId: foreign,
            legalEntityId: companyB,
            values: { [(0, dispatch_definition_js_1.id)('field', job + '_name')]: 'Private B repair' },
            relations: { [(0, dispatch_definition_js_1.id)('relation', job + '_station')]: ids[0] },
        });
        strict_1.default.ok(created.readBack, JSON.stringify(created));
        const hold = await world.invoke(job + '_hold_' + index, {
            recordId: foreign,
            expectedRevision: created.readBack.revision,
            arguments: {
                resourceId: ids[index],
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: '2030-11-03T19:00',
                    end: '2030-11-03T20:00',
                },
            },
        });
        const held = hold.capabilityResult;
        strict_1.default.ok(held?.bookingId, JSON.stringify(hold));
        const confirm = await world.invoke(job + '_confirm_' + index, {
            recordId: foreign,
            expectedRevision: created.readBack.revision,
            arguments: {
                bookingId: held.bookingId,
                bookingRevision: held.revision,
            },
        });
        strict_1.default.equal(confirm.outcome, 'succeeded', JSON.stringify(confirm));
        const result = await window({}, index);
        strict_1.default.equal(result.segments.length, 2);
        strict_1.default.ok(result.segments.some((s) => s.kind === 'booking' && s.ownerId === owner.recordId));
        strict_1.default.equal(result.segments[1]?.kind, 'busy', 'a foreign company job was disclosed on the shared diary');
        for (const secret of [
            foreign,
            companyB,
            held.bookingId,
            'Private B repair',
        ])
            strict_1.default.ok(!JSON.stringify(result).includes(secret));
    });
});
(0, node_test_1.default)('anonymous intervals coalesce before a 101-segment continuation', async () => {
    await useDiary(async ({ admin, bookings, window }) => {
        // Persist completed history interleaved with adjacent, independently occupied slots.
        // One hundred permitted historical segments precede two touching anonymous uses.
        await admin.query(`INSERT INTO platform.booking_commitments
      SELECT copy.* FROM platform.booking_commitments b CROSS JOIN generate_series(0,101) i
      CROSS JOIN LATERAL (SELECT tstzrange('2030-11-08 08:00Z'::timestamptz+i*interval '1 minute',
        '2030-11-08 08:01Z'::timestamptz+i*interval '1 minute','[)') AS span) w
      CROSS JOIN LATERAL jsonb_populate_record(NULL::platform.booking_commitments,to_jsonb(b)||jsonb_build_object(
        'booking_id',gen_random_uuid(),'state',CASE WHEN i<100 THEN 'completed' ELSE 'confirmed' END,
        'slot_id',CASE WHEN i<100 THEN b.slot_id ELSE 'historical-slot-'||i END,
        'agreed_interval',span,'occupied_interval',span)) copy WHERE b.booking_id=$1`, [bookings[0]]);
        const first = await window({ date: '2030-11-08' });
        strict_1.default.equal(first.segments.length, 100);
        strict_1.default.ok(first.cursor);
        const continued = await window({
            date: '2030-11-08',
            cursor: first.cursor,
        });
        strict_1.default.equal(continued.restart, false);
        strict_1.default.equal(continued.cursor, null);
        strict_1.default.equal(continued.segments.length, 1, 'a page boundary revealed two touching hidden commitments');
        const busy = continued.segments[0];
        strict_1.default.equal(busy.kind, 'busy');
        strict_1.default.equal(Date.parse(busy.end) - Date.parse(busy.start), 120000);
        const changed = await window({
            date: '2030-11-08',
            cursor: first.cursor,
            filters: { unknown: 'x' },
        }).catch(() => null);
        strict_1.default.ok(!changed || changed.restart);
    });
});
(0, node_test_1.default)('hold deadline equality releases occupancy and overdue possession reaches tomorrow', async () => {
    await useDiary(async ({ admin, bookings, window, definition }) => {
        await admin.query(`UPDATE platform.booking_resources SET decision_floor='2030-11-03 06:30Z'
      WHERE resource_key=(SELECT resource_key FROM platform.booking_commitments WHERE booking_id=$1)`, [bookings[0]]);
        await admin.query("UPDATE platform.booking_commitments SET state='hold',deadline='2030-11-03 06:30Z' WHERE booking_id=$1", [bookings[0]]);
        strict_1.default.equal((await window()).segments.length, 0, 'a hold at its deadline still occupied the diary');
        await admin.query("UPDATE platform.booking_commitments SET state='inUse',fulfilment_mode='tracked',out_quantity=quantity WHERE booking_id=$1", [bookings[0]]);
        const next = await window({
            date: '2030-11-04',
            slots: [definition.sources[1].slotId],
        });
        strict_1.default.equal((await window({}, 2)).readInstant, next.readInstant, 'typed diaries disagreed about the page read instant');
        strict_1.default.equal(next.segments[0]?.kind, 'busy', 'overdue possession disappeared on the following day');
        strict_1.default.equal(Date.parse(next.segments[0].end), Date.parse(next.end));
        await admin.query("UPDATE platform.booking_commitments SET state='confirmed',fulfilment_mode='scheduled',out_quantity=NULL WHERE booking_id=$1", [bookings[0]]);
        await admin.query("UPDATE platform.booking_resources SET decision_floor='-infinity' WHERE resource_key=(SELECT resource_key FROM platform.booking_commitments WHERE booking_id=$1)", [bookings[0]]);
    });
});
(0, node_test_1.default)('the company spring day contains the overnight job and skips the nonexistent local hour', async () => {
    await useDiary(async ({ admin, bookings, window, url }) => {
        await admin.query(`UPDATE platform.booking_commitments SET agreed_interval=tstzrange('2030-03-10 04:30Z','2030-03-10 07:30Z'),
      occupied_interval=tstzrange('2030-03-10 04:30Z','2030-03-10 07:30Z') WHERE booking_id=$1`, [bookings[0]]);
        const result = await window({ date: '2030-03-10' });
        strict_1.default.equal(Date.parse(result.end) - Date.parse(result.start), 23 * 3600000, 'spring day ignored the working company time zone');
        strict_1.default.equal(result.segments.length, 1);
        url.searchParams.set('date', '2030-03-10');
        const html = await (await fetch(url, { headers: dispatch_journey_js_1.manager })).text();
        strict_1.default.match(html, /23:30 GMT-5/u);
        strict_1.default.match(html, /03:30 GMT-4/u);
    });
});
const quoted = (value) => '"' + value.replaceAll('"', '""') + '"';
async function storedEntity(admin, entity) {
    const { rows } = await admin.query(`
    SELECT spec FROM platform.active_release_pointers p CROSS JOIN LATERAL
      jsonb_array_elements(north_star_internal.booking_projection(tenant_id,environment_id,release_id,'storageTargetPayload')->'entities') spec
    WHERE spec->>'entityId'=$1`, [entity]);
    strict_1.default.ok(rows[0]);
    return rows[0].spec;
}
(0, node_test_1.default)('an empty resource row observes the declared resource block and an unassigned class promise', async () => {
    await useDiary(async ({ app, databaseUrl, admin, definition, window, ids, bookings }) => {
        const source = definition.sources[0], spec = await storedEntity(admin, source.resourceEntityId);
        const condition = spec.columns.find((c) => c.canonicalFieldId ===
            (0, dispatch_definition_js_1.id)('field', definition.types[0] + '_condition'));
        const update = 'UPDATE north_star_module.' +
            quoted(spec.physicalTableName) +
            ' SET ' +
            quoted(condition.physicalName) +
            '=$2 WHERE record_id=$1';
        await admin.query(update, [
            ids[0],
            (0, dispatch_definition_js_1.id)('option', definition.types[0] + '_condition_offline'),
        ]);
        const blocked = await window({ date: '2030-11-04' });
        strict_1.default.deepEqual(blocked.segments, []);
        strict_1.default.equal(blocked.resources[0]?.capacity, 'blocked', 'an empty blocked unit lost its unavailable status');
        await admin.query(update, [
            ids[0],
            (0, dispatch_definition_js_1.id)('option', definition.types[0] + '_condition_ready'),
        ]);
        const classKey = (0, node_crypto_1.randomUUID)(), classRecord = (0, node_crypto_1.randomUUID)(), type = definition.types[0];
        const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
        const created = await world.invoke(type + '_create', {
            recordId: classRecord,
            relations: {},
            values: {
                [(0, dispatch_definition_js_1.id)('field', type + '_name')]: 'Unassigned promise class',
                [(0, dispatch_definition_js_1.id)('field', type + '_condition')]: (0, dispatch_definition_js_1.id)('option', type + '_condition_ready'),
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        await admin.query(`INSERT INTO platform.booking_resources(tenant_id,environment_id,resource_key,entity_id,company_id,record_id,kind,unit,quantity_scale,class_member_entity)
      SELECT tenant_id,environment_id,$2,entity_id,company_id,$3::uuid,'class',unit,0,entity_id FROM platform.booking_resources
      WHERE resource_key=(SELECT resource_key FROM platform.booking_commitments WHERE booking_id=$1)`, [bookings[0], classKey, classRecord]);
        await admin.query(`INSERT INTO platform.booking_class_member_rows(tenant_id,environment_id,unit_key,class_key,added_revision)
      SELECT tenant_id,environment_id,resource_key,$2,1 FROM platform.booking_commitments WHERE booking_id=$1`, [bookings[0], classKey]);
        await admin.query(`INSERT INTO platform.booking_commitments SELECT copy.* FROM platform.booking_commitments b CROSS JOIN LATERAL
      jsonb_populate_record(NULL::platform.booking_commitments,to_jsonb(b)||jsonb_build_object('booking_id',gen_random_uuid(),'kind','class',
      'resource_key',$2::uuid,'requested_resource_key',$2::uuid,'assigned_unit_key',NULL,'slot_id','class-promise','short_places',0,
      'agreed_interval',tstzrange('2030-11-04 12:00Z','2030-11-04 13:00Z'),'occupied_interval',tstzrange('2030-11-04 12:00Z','2030-11-04 13:00Z'))) copy
      WHERE b.booking_id=$1`, [bookings[0], classKey]);
        const promised = await window({ date: '2030-11-04' });
        strict_1.default.deepEqual(promised.segments, []);
        strict_1.default.equal(promised.resources[0]?.capacity, 'unavailable', 'an empty unit ignored unassigned class demand');
    });
});
(0, node_test_1.default)('the preceding binary preserves the ordinary envelope and refuses the opt-in dispatch release', async () => {
    // Keep the predecessor witness on a recorded base below the archived
    // reader so an unrelated operation floor cannot mask which dispatch reader
    // refuses the release. X30 merge: the reviewed X17 base (7e710c645) still
    // declares the retired legacy purchase-order approval types, which today's
    // compiler refuses; X30's last commit before it took main past b3b23c0cc
    // retires them, and its own declared approval readers are stripped.
    // Its recorded compiled bytes carry X30's pre-merge rung numbers, so the
    // base is compiled here, directly after the retained bootstrap.
    const dispatchBase = '811eae34899da46a9e39ed32356fd673abde336a';
    (0, archived_commit_js_1.requireCommit)(dispatchBase);
    const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)(JSON.parse((0, node_child_process_1.execFileSync)('git', ['show', `${dispatchBase}:apps/web/release/app.authored.json`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })));
    const { authored } = (0, dispatch_definition_js_1.dispatchDefinition)(dispatch_definition_js_1.businesses[0], base);
    const release = (0, dispatch_definition_js_1.dispatchRelease)(authored, (0, application_before_stock_count_workflow_js_1.singleTransitionApplication)(base).release);
    await (0, booking_release_js_1.withBookingApplication)(release, async ({ app, databaseUrl }) => {
        await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('aee8e3f216b12cf2fe289d0fc78549f6dec518f8', async (run) => {
            await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
            const refused = await (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                databaseUrl,
                identity: app.runtime.identity,
            });
            strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
            strict_1.default.match(refused.message ?? '', new RegExp(`(?:surface-manifest requires version ${String(resource_timeline_js_1.BOOKING_TIMELINE_READER)}|query-catalog requires version ${String(booking_js_1.BOOKING_WINDOW_QUERY_READER)}) and this runtime supports `, 'u'));
        });
    });
});
async function directTimeline(f, overrides = {}, surface = f.definition.desk) {
    return f.app.runtime.entry.run({ headers: dispatch_journey_js_1.manager }, async (view) => {
        const { body, revisionId } = surface.calendarResourceRows;
        const result = await f.app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: body.listQuery.queryId,
            arguments: {
                [(0, dispatch_definition_js_1.id)('parameter', f.definition.job + '_list_legal_entity_scope')]: agent_world_js_1.COMPANY,
                timelinePage: {
                    company: agent_world_js_1.COMPANY,
                    date: '2030-11-03',
                    days: 1,
                    filters: {},
                    surfaceId: surface.surfaceId,
                    revisionId,
                    ...overrides,
                },
            },
        });
        strict_1.default.ok(result.timelinePage, JSON.stringify(result));
        return result.timelinePage;
    });
}
(0, node_test_1.default)('equal resource IDs in two companies have independent diaries and block status', async () => {
    await useDiary(async ({ admin, app, databaseUrl, definition, bookings, ids, window }) => {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
        const south = (0, node_crypto_1.randomUUID)(), key = (0, node_crypto_1.randomUUID)(), i = dispatch_definition_js_1.businesses[0].poolSlot, type = definition.types[2];
        strict_1.default.ok(definition.poolBooking);
        await createCompany(world, south, 'DIARY-S');
        const created = await world.invoke(type + '_create', {
            recordId: ids[i],
            legalEntityId: south,
            relations: {},
            values: {
                [(0, dispatch_definition_js_1.id)('field', type + '_name')]: 'South technician',
                [(0, dispatch_definition_js_1.id)('field', type + '_condition')]: (0, dispatch_definition_js_1.id)('option', type + '_condition_ready'),
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        const foreignJob = (0, node_crypto_1.randomUUID)(), foreignOwner = (0, node_crypto_1.randomUUID)();
        const job = await world.invoke(definition.job + '_create', {
            recordId: foreignJob,
            legalEntityId: south,
            relations: { [(0, dispatch_definition_js_1.id)('relation', definition.job + '_station')]: ids[0] },
            values: {
                [(0, dispatch_definition_js_1.id)('field', definition.job + '_name')]: 'South appointment',
            },
        });
        strict_1.default.equal(job.outcome, 'succeeded', JSON.stringify(job));
        await admin.query(`INSERT INTO platform.booking_owner_cursors(tenant_id,environment_id,owner_key,entity_id,company_id,record_id)
        SELECT tenant_id,environment_id,$2,entity_id,$3,$4 FROM platform.booking_owner_cursors
        WHERE owner_key=(SELECT owner_key FROM platform.booking_commitments WHERE booking_id=$1)`, [bookings[i], foreignOwner, south, foreignJob]);
        await admin.query(`INSERT INTO platform.booking_resources(tenant_id,environment_id,resource_key,entity_id,company_id,record_id,kind,unit,quantity_scale)
      SELECT tenant_id,environment_id,$2,entity_id,$3,record_id,'pool',unit,quantity_scale FROM platform.booking_resources
      WHERE resource_key=(SELECT resource_key FROM platform.booking_commitments WHERE booking_id=$1)`, [bookings[i], key, south]);
        await admin.query(`INSERT INTO platform.booking_commitments SELECT copy.* FROM platform.booking_commitments b
      CROSS JOIN LATERAL jsonb_populate_record(NULL::platform.booking_commitments,to_jsonb(b)||jsonb_build_object(
        'booking_id',gen_random_uuid(),'resource_key',$2::uuid,'assigned_unit_key',NULL,'owner_key',$3::uuid,
        'kind','pool','quantity',2,'binding',$4::jsonb,
        'agreed_interval',tstzrange('2030-11-03 14:00Z','2030-11-03 16:00Z'),'occupied_interval',tstzrange('2030-11-03 14:00Z','2030-11-03 16:00Z'))) copy
      WHERE b.booking_id=$1`, [bookings[i], key, foreignOwner, definition.poolBooking]);
        const spec = await storedEntity(admin, definition.sources[i].resourceEntityId);
        const condition = spec.columns.find((c) => c.canonicalFieldId === (0, dispatch_definition_js_1.id)('field', type + '_condition'));
        const setSouthCondition = (value) => admin.query('UPDATE north_star_module.' +
            quoted(spec.physicalTableName) +
            ' SET ' +
            quoted(condition.physicalName) +
            '=$3 WHERE record_id=$1 AND legal_entity_id=$2', [ids[i], south, (0, dispatch_definition_js_1.id)('option', type + '_condition_' + value)]);
        await setSouthCondition('offline');
        try {
            const north = await window({}, i);
            strict_1.default.deepEqual(north.segments.map((s) => s.kind === 'booking' ? s.bookingId : s.kind), [bookings[i]], 'a foreign resource diary changed local busy hours');
            strict_1.default.equal(north.resources[0]?.capacity, 'unchecked', 'a same-ID resource supplied the other company’s block status');
            const selected = await window({ company: south, slots: [definition.sources[i].slotId] }, i);
            strict_1.default.deepEqual(selected.segments.map((s) => s.kind === 'booking' ? [s.recordId, s.ownerId, s.quantity] : s.kind), [[ids[i], foreignJob, '2']], 'the selected slot lost its pooled resource booking');
            const other = await window({ company: south, slots: [definition.sources[0].slotId] }, i);
            strict_1.default.equal(other.resources[0]?.capacity, 'blocked', 'a same-ID resource supplied the other company’s block status');
            strict_1.default.deepEqual(other.segments.map((s) => [
                s.kind,
                Date.parse(s.start),
                Date.parse(s.end),
            ]), [
                [
                    'busy',
                    Date.parse('2030-11-03T14:00Z'),
                    Date.parse('2030-11-03T16:00Z'),
                ],
            ]);
        }
        finally {
            await setSouthCondition('ready');
        }
    });
});
(0, node_test_1.default)('returned and completed assignments retain their actual occupied hours', async () => {
    await useDiary(async ({ admin, window, bookings, definition }) => {
        for (const state of ['returned', 'completed']) {
            await admin.query(`UPDATE platform.booking_commitments SET state=$2,
        occupied_interval=tstzrange(lower(agreed_interval),upper(agreed_interval)-interval '20 minutes'),
        fulfilment_mode=CASE WHEN $2='returned' THEN 'tracked' ELSE 'scheduled' END WHERE booking_id=$1`, [bookings[1], state]);
            const [visible] = (await window({}, 1)).segments;
            strict_1.default.ok(visible?.kind === 'booking');
            strict_1.default.equal(visible.occupiedStart, visible.start, 'the finished booking lost its actual occupied hours');
            strict_1.default.equal(Date.parse(visible.occupiedEnd), Date.parse(visible.end) - 20 * 60000);
            const [hidden] = (await window({ slots: [definition.sources[0].slotId] }, 1)).segments;
            strict_1.default.deepEqual(hidden, {
                kind: 'busy',
                recordId: visible.recordId,
                start: visible.start,
                end: visible.occupiedEnd,
            });
        }
        await admin.query("UPDATE platform.booking_commitments SET state='confirmed',fulfilment_mode='scheduled',occupied_interval=agreed_interval WHERE booking_id=$1", [bookings[1]]);
    });
});
(0, node_test_1.default)('a direct dispatch read sees both sides of an atomic assignment change', async (t) => {
    await useDiary(async (f) => {
        const pair = [f.bookings[2], f.bookings[3]];
        const update = (state) => f.admin.query('UPDATE platform.booking_commitments SET state=$1 WHERE booking_id=ANY($2::uuid[])', [state, pair]);
        await update('cancelled');
        const original = semantic_query_gateway_js_1.SemanticQueryGateway.prototype.invoke;
        let confirmed = false;
        t.mock.method(semantic_query_gateway_js_1.SemanticQueryGateway.prototype, 'invoke', async function (...args) {
            const part = await original.apply(this, args);
            if (part.resourceWindow && !confirmed) {
                confirmed = true;
                await update('confirmed');
            }
            return part;
        });
        const members = (page) => page.rows
            .flatMap((r) => r.entries)
            .filter((s) => s.kind === 'booking' && pair.includes(s.bookingId))
            .length;
        try {
            strict_1.default.equal(members(await directTimeline(f)), 0, 'dispatch split one atomic confirmation between resource types');
            strict_1.default.equal(confirmed, true);
            strict_1.default.equal(members(await directTimeline(f)), 2);
        }
        finally {
            await update('confirmed');
        }
    });
});
// Clone only writable columns. Folded search columns are generated by PostgreSQL.
async function copyRecords(f, entity, template, changes) {
    const spec = await storedEntity(f.admin, entity);
    const table = 'north_star_module.' + quoted(spec.physicalTableName);
    const cols = await f.admin.query("SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum", [table]);
    const names = cols.rows.map((c) => quoted(c.attname));
    await f.admin.query(`INSERT INTO ${table} (${names.join(',')})
    SELECT ${names.map((n) => 'copy.' + n).join(',')} FROM ${table} seed CROSS JOIN jsonb_array_elements($2::jsonb) changes
    CROSS JOIN LATERAL jsonb_populate_record(seed,changes) copy WHERE seed.record_id=$1`, [template, JSON.stringify(changes)]);
}
(0, node_test_1.default)('a type boundary restarts after a new resource joins the preceding page', async () => {
    await useDiary(async (f) => {
        const truck = f.definition.sources[2], newTruck = (0, node_crypto_1.randomUUID)();
        await copyRecords(f, truck.resourceEntityId, f.ids[2], Array.from({ length: 19 }, () => ({ record_id: (0, node_crypto_1.randomUUID)() })));
        const first = await directTimeline(f);
        strict_1.default.equal(first.rows.length, 20);
        strict_1.default.ok(first.rows.every((r) => r.entityId === truck.resourceEntityId));
        strict_1.default.ok(first.cursor);
        const stable = await directTimeline(f, { cursor: first.cursor });
        strict_1.default.equal(stable.restart, false);
        strict_1.default.ok(stable.rows.length &&
            stable.rows.every((r) => r.entityId !== truck.resourceEntityId));
        await copyRecords(f, truck.resourceEntityId, f.ids[2], [
            { record_id: newTruck },
        ]);
        const world = (0, agent_world_js_1.worldOver)(f.app.runtime, 'booking-serving', f.databaseUrl, 'booking-serving');
        const job = await world.create(f.definition.job, { name: 'New truck job' }, { station: f.ids[0] });
        const held = await world.invoke(f.definition.job + '_hold_2', {
            recordId: job.recordId,
            expectedRevision: job.revision,
            arguments: {
                resourceId: newTruck,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: '2030-11-03T14:00',
                    end: '2030-11-03T15:00',
                },
            },
        });
        strict_1.default.equal(held.outcome, 'succeeded', JSON.stringify(held));
        const changed = await directTimeline(f, { cursor: first.cursor });
        strict_1.default.equal(changed.restart, true, 'the continuation skipped a new resource in the preceding type');
        strict_1.default.deepEqual(changed.rows, []);
        const restarted = await directTimeline(f, {
            resource: { entityId: truck.resourceEntityId, recordId: newTruck },
        });
        strict_1.default.ok(restarted.rows[0]?.entries.some((e) => e.kind === 'booking' && e.ownerId === job.recordId));
    });
});
(0, node_test_1.default)('a station shows today’s job after 512 older jobs', async () => {
    await useDiary(async (f) => {
        const { ordinary } = f.definition, { body } = ordinary.calendarResourceRows;
        const source = body.sources[0];
        strict_1.default.ok(source?.kind === 'relatedInterval');
        const spec = await storedEntity(f.admin, body.entityId);
        const column = (id) => spec.columns.find((c) => c.canonicalFieldId === id).physicalName;
        const history = Array.from({ length: 512 }, (_, i) => ({
            record_id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'),
            [column(source.interval.start.fieldId)]: '2029-01-01',
            [column(source.interval.end.fieldId)]: '2029-01-01',
        }));
        await copyRecords(f, body.entityId, f.owner.recordId, history);
        const page = await directTimeline(f, { resource: { entityId: source.resourceEntityId, recordId: f.ids[0] } }, ordinary);
        strict_1.default.deepEqual(page.rows[0]?.entries.map((e) => e.kind === 'interval' && e.ownerId), [f.owner.recordId], 'older job IDs hid the in-window job');
        strict_1.default.equal(page.partial, false);
    });
});
(0, node_test_1.default)('dispatch shows both endpoints down to their significant fractional seconds', async () => {
    await useDiary(async (f) => {
        await f.admin.query(`UPDATE platform.booking_commitments SET agreed_interval=tstzrange('2030-11-03 14:00:10.123401Z','2030-11-03 14:00:50.000009Z'),
      occupied_interval=tstzrange('2030-11-03 14:00:10.123401Z','2030-11-03 14:00:50.000009Z') WHERE booking_id=$1`, [f.bookings[4]]);
        const url = new URL(f.url);
        url.searchParams.set('date', '2030-11-03');
        url.searchParams.set('resourceType', f.definition.sources[4].resourceEntityId);
        url.searchParams.set('resourceId', f.ids[4]);
        const html = await (await fetch(url, { headers: dispatch_journey_js_1.manager })).text();
        strict_1.default.match(html, /09:00:10\.123401 GMT-5[^<]*09:00:50\.000009 GMT-5/u, 'sub-minute endpoints collapsed on the dispatch row');
    });
});
