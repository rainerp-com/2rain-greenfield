"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-174 (estimate 30 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_context_js_2 = require("../../packages/postgres-provider/src/request-context.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const service_use_js_1 = require("../../packages/domain/src/billing/service-use.js");
const booking_owner_usage_js_1 = require("../../packages/postgres-provider/src/booking-owner-usage.js");
const service_use_fence_js_1 = require("../../packages/postgres-provider/src/service-use-fence.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
function fixtureId(label) {
    return (0, node_crypto_1.createHash)('md5')
        .update(label)
        .digest('hex')
        .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
}
const tenant = fixtureId('tenant'), environment = fixtureId('env'), principal = fixtureId('staff'), release = fixtureId('release');
const owner = (n) => fixtureId('owner' + String(n));
const resource = (n) => fixtureId('resource' + String(n));
const window = (start, end) => ({
    kind: 'time',
    start: '2030-02-11T' + start,
    end: '2030-02-11T' + end,
});
const hold = (n, resourceNumber, interval, quantity = '1') => ({
    recordId: owner(n),
    expectedOwnerRevision: 1,
    resourceId: resource(resourceNumber),
    expectedRevision: 0,
    quantity,
    interval,
});
(0, node_test_1.default)('idempotent request reopens the transaction once for a booking or mapped module deadlock', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('booking-request-retry', async ({ pool, connection }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            admin.release();
        }
        const runtime = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 1,
        });
        const context = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
            tenantId: (0, node_crypto_1.randomUUID)(),
            environmentId: (0, node_crypto_1.randomUUID)(),
            principalId: (0, node_crypto_1.randomUUID)(),
        })).enter({});
        try {
            for (const mapped of [false, true]) {
                const transactions = [];
                await (0, request_context_js_2.withIdempotentTransaction)(runtime, context, async (client) => {
                    const { rows } = await client.query('SELECT pg_current_xact_id()::text AS id');
                    transactions.push(rows[0].id);
                    if (transactions.length === 1) {
                        if (mapped)
                            throw Object.assign(new Error('module provider failure'), {
                                providerMetadata: { sqlstate: '40P01' },
                            });
                        await client.query('DO $$ BEGIN RAISE deadlock_detected; END $$');
                    }
                });
                strict_1.default.equal(new Set(transactions).size, 2);
            }
            for (const [code, expected] of [
                ['40P01', 2],
                ['40001', 1],
            ]) {
                let attempts = 0;
                await strict_1.default.rejects((0, request_context_js_2.withIdempotentTransaction)(runtime, context, async () => {
                    attempts++;
                    throw Object.assign(new Error('transaction aborted'), { code });
                }), { code });
                strict_1.default.equal(attempts, expected);
            }
        }
        finally {
            await runtime.end();
        }
    });
});
(0, node_test_1.default)('booking commitment writer', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('booking-commitments', async ({ pool }) => {
        const admin = await pool.connect(), left = await pool.connect(), right = await pool.connect(), issuer = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            await admin.query(await (0, promises_1.readFile)('test/fixtures/booking-commitments.sql', 'utf8'));
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
                tenantId: tenant,
                timeZone: 'America/Denver',
                boundary: '08:00',
            });
            await issuer.query('SET ROLE north_star_approval_issuer');
            const policy = 'northstar.current-policy/' +
                String((await admin.query('SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1', [tenant])).rows[0].policy_version);
            const requestId = (0, node_crypto_1.randomUUID)();
            const actor = {
                executionPrincipal: { kind: 'HUMAN', principalId: principal },
                requestId,
                channel: 'UI',
                policyVersion: policy,
            };
            for (const client of [left, right]) {
                await client.query('SET ROLE north_star_runtime');
                await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)", [tenant, environment, principal, requestId]);
            }
            let activeFence = 1;
            const grant = async (id, action, key, input, who = principal, fence = activeFence, channel = 'UI') => {
                await issuer.query('SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10)', [
                    id,
                    tenant,
                    environment,
                    who,
                    release,
                    fence,
                    action,
                    key,
                    input,
                    channel,
                ]);
            };
            const call = async (client, verb, args, key = (0, node_crypto_1.randomUUID)(), kind = 'unit', who = principal, approval = undefined, channel = 'UI') => {
                const action = 'example.booking:operation.' + verb.toLowerCase() + '_' + kind;
                let grantId = approval;
                if (!['hold', 'holdTracked', 'kitHold'].includes(verb) &&
                    approval === undefined) {
                    grantId = (0, node_crypto_1.randomUUID)();
                    await grant(grantId, action, key, args, who, activeFence, channel);
                }
                const { rows } = await client.query('SELECT platform.booking_apply($1,$6,$2,$3,$4,$5) AS result', [
                    release,
                    action,
                    key,
                    args,
                    {
                        ...actor,
                        channel,
                        executionPrincipal: { kind: 'HUMAN', principalId: who },
                        approvalGrantId: grantId,
                    },
                    activeFence,
                ]);
                return rows[0].result;
            };
            const terms = (n, booking) => ({
                recordId: owner(n),
                expectedOwnerRevision: 1,
                bookingId: booking.bookingId,
                expectedRevision: booking.revision,
            });
            const capacity = (n, quantity, revision) => ({
                recordId: resource(n),
                expectedOwnerRevision: 1,
                resourceId: resource(n),
                quantity,
                reason: 'scheduled capacity',
                expectedRevision: revision,
            });
            const time = (instant) => admin.query('UPDATE public.booking_test_clock SET instant=$1', [
                instant,
            ]);
            const read = async (n, after = null, high = null, page = 32, from = '2030-02-11T00:00Z') => (await left.query('SELECT platform.booking_owner_usage($1,$2,$3,$4,$5,$6,$7,$8,$9) AS usage', [
                release,
                activeFence,
                'example.booking:query.usage',
                owner(n),
                from,
                '2030-02-12T00:00Z',
                after,
                high,
                page,
            ])).rows[0].usage;
            const rightPid = Number((await right.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
            const leftPid = Number((await left.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
            // Observe the wait in PostgreSQL before releasing the winning transaction.
            const waitForRight = async (blocker = leftPid) => {
                const deadline = node_perf_hooks_1.performance.now() + 30000;
                while (node_perf_hooks_1.performance.now() < deadline) {
                    const row = (await admin.query('SELECT $1 = ANY(pg_blocking_pids($2)) AS blocked', [blocker, rightPid])).rows[0];
                    if (row?.blocked === true)
                        return;
                    await new Promise((resolve) => setTimeout(resolve, 10));
                }
                strict_1.default.fail('the contender never waited on the other session');
            };
            const race = async (first, second) => {
                await left.query('BEGIN');
                try {
                    const winner = await first();
                    strict_1.default.ok(!winner.refused, winner.refused);
                    const contender = second();
                    void contender.catch(() => undefined);
                    await waitForRight();
                    await left.query('COMMIT');
                    return [winner, await contender];
                }
                finally {
                    await left.query('ROLLBACK');
                }
            };
            await t.test('two companies racing for a shared unit commit one claim, one receipt and one event', async () => {
                const args = hold(1, 1, window('09:00', '11:00')), key = (0, node_crypto_1.randomUUID)();
                const [won, lost] = await race(() => call(left, 'hold', args, key), () => call(right, 'hold', hold(2, 1, window('10:00', '12:00'))));
                strict_1.default.equal(lost.refused, 'booking.noLongerAvailable', 'the conflicting unit hold acquired capacity');
                strict_1.default.deepEqual((await admin.query(`SELECT
          (SELECT count(*)::int FROM platform.booking_commitments) AS facts,
          (SELECT count(*)::int FROM platform.booking_history) AS revisions,
          (SELECT count(*)::int FROM platform.semantic_operation_receipts) AS receipts,
          (SELECT count(*)::int FROM platform.trust_outbox) AS events`)).rows, [{ facts: 1, revisions: 1, receipts: 1, events: 1 }]);
                const event = (await admin.query('SELECT event_type,event_schema_version,payload FROM platform.trust_domain_events WHERE domain_event_id=$1', [won.domainEventId])).rows[0];
                strict_1.default.equal(event.event_type, 'booking.changed');
                strict_1.default.equal(event.event_schema_version, 'booking.changed/v1');
                strict_1.default.deepEqual(Object.keys(event.payload).sort(), [
                    'effectiveAt',
                    'operation',
                    'ownerScope',
                    'owners',
                ]);
                strict_1.default.deepEqual(event.payload.owners.value, [
                    {
                        ownerRef: {
                            entityId: 'example.booking:entity.visit',
                            recordId: owner(1),
                        },
                        previousCursor: '0',
                        cursor: '1',
                        bookings: [{ bookingId: won.bookingId, revision: 1 }],
                    },
                ]);
                const confirmed = await call(right, 'confirm', terms(1, won));
                strict_1.default.equal(confirmed.state, 'confirmed');
                strict_1.default.deepEqual(await call(right, 'hold', args, key), won);
                await strict_1.default.rejects(call(right, 'hold', { ...args, quantity: '2' }, key), /booking.requestKeyConflict/u);
                strict_1.default.equal((await call(right, 'cancel', terms(1, confirmed))).state, 'cancelled');
            });
            await t.test('adjacent claims fit and the database rejects empty, open, closed-end and infinite intervals', async () => {
                for (const [n, start, end] of [
                    [3, '09:00', '10:00'],
                    [4, '10:00', '11:00'],
                ])
                    strict_1.default.equal((await call(left, 'hold', hold(n, 2, window(start, end)))).state, 'hold');
                for (const range of [
                    'empty',
                    '(2030-01-02,2030-01-03)',
                    '[2030-01-02,2030-01-03]',
                    '(,2030-01-02)',
                    '[2030-01-02,)',
                    '[-infinity,infinity)',
                ])
                    await strict_1.default.rejects(admin.query('SELECT $1::platform.booking_interval', [range]), { code: '23514' });
            });
            await t.test('last pool quantity, dated capacity reductions and rescheduling serialize at the resource lock', async () => {
                await call(left, 'setCapacity', capacity(3, '10', 0), (0, node_crypto_1.randomUUID)(), 'pool');
                const poolHold = (c, n, q, start = '09:00', end = '11:00') => call(c, 'hold', hold(n, 3, window(start, end), q), (0, node_crypto_1.randomUUID)(), 'pool');
                const [first, last] = await race(() => poolHold(left, 5, '6', '09:00', '10:00'), () => poolHold(right, 6, '5'));
                strict_1.default.equal(last.refused, 'booking.noLongerAvailable', 'the pool admitted demand beyond its dated capacity');
                strict_1.default.equal((await poolHold(left, 6, '6', '10:00', '11:00')).state, 'hold');
                strict_1.default.equal((await poolHold(left, 7, '4')).state, 'hold');
                strict_1.default.equal((await call(right, 'setCapacity', capacity(3, '9', 1), (0, node_crypto_1.randomUUID)(), 'pool')).refused, 'booking.noLongerAvailable');
                strict_1.default.equal(first.revision, 1);
                await call(left, 'setCapacity', capacity(4, '4', 0), (0, node_crypto_1.randomUUID)(), 'pool');
                const [, declined] = await race(() => call(left, 'setCapacity', capacity(4, '3', 1), (0, node_crypto_1.randomUUID)(), 'pool'), () => call(right, 'hold', hold(8, 4, window('09:00', '10:00'), '4'), (0, node_crypto_1.randomUUID)(), 'pool'));
                strict_1.default.equal(declined.refused, 'booking.noLongerAvailable');
                const original = await call(left, 'hold', hold(9, 5, window('09:00', '10:00')));
                const [, conflict] = await race(() => call(left, 'hold', hold(10, 5, window('10:00', '11:00'))), () => call(right, 'changeInterval', {
                    ...terms(9, original),
                    interval: window('09:00', '11:00'),
                }));
                strict_1.default.equal(conflict.refused, 'booking.noLongerAvailable', 'the reschedule displaced a competing unit hold');
                const kept = (await admin.query('SELECT revision,upper(occupied_interval) AS ending FROM platform.booking_commitments WHERE booking_id=$1', [original.bookingId])).rows[0];
                strict_1.default.equal(kept.revision, 1);
                strict_1.default.equal(kept.ending.toISOString(), '2030-02-11T17:00:00.000Z');
            });
            await t.test('invalid isolation, forged owners and direct table writes refuse', async () => {
                await left.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
                await strict_1.default.rejects(call(left, 'hold', hold(11, 6, window('09:00', '10:00'))), /booking.requiresReadCommitted/u);
                await left.query('ROLLBACK');
                await strict_1.default.rejects(call(right, 'hold', {
                    ...hold(11, 6, window('09:00', '10:00')),
                    recordId: (0, node_crypto_1.randomUUID)(),
                }), /booking.endpointUnavailable/u);
                await strict_1.default.rejects(right.query("UPDATE platform.booking_commitments SET state='confirmed'"), { code: '42501' });
                await strict_1.default.rejects(admin.query('TRUNCATE platform.booking_history, platform.booking_use_revisions'), /booking.historyImmutable/u);
            });
            await t.test('archive and another company cannot change an active allocation', async () => {
                const held = await call(left, 'hold', hold(18, 9, window('09:00', '10:00')));
                await right.query('SELECT platform.lock_record_allocations($1,$2)', [
                    'example.booking:entity.visit',
                    owner(18),
                ]);
                await admin.query('SET ROLE north_star_module_runtime');
                try {
                    await admin.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [tenant, environment, principal]);
                    await strict_1.default.rejects(admin.query('SELECT north_star_internal.require_record_archivable($1,$2)', ['example.booking:entity.visit', owner(18)]), /booking.activeAllocation/u);
                }
                finally {
                    await admin.query('RESET ROLE');
                }
                const scoped = fixtureId('scoped');
                await right.query("SELECT set_config('north_star.principal_id',$1,false)", [scoped]);
                try {
                    const own = await call(right, 'hold', hold(31, 18, window('09:00', '10:00')), (0, node_crypto_1.randomUUID)(), 'unit', scoped);
                    strict_1.default.equal((await call(right, 'confirm', terms(31, own), (0, node_crypto_1.randomUUID)(), 'unit', scoped)).state, 'confirmed');
                    await strict_1.default.rejects(call(right, 'confirm', terms(18, held), (0, node_crypto_1.randomUUID)(), 'unit', scoped), /booking.endpointUnavailable/u);
                    await right.query('SET ROLE north_star_module_runtime');
                    try {
                        // The archive guard is integrity, not disclosure: it refuses
                        // whatever the caller can see (ADR-0082 archive rule).
                        await strict_1.default.rejects(right.query('SELECT north_star_internal.require_record_archivable($1,$2)', ['example.booking:entity.visit', owner(18)]), /booking.activeAllocation/u);
                        await strict_1.default.rejects(right.query('SELECT north_star_internal.require_record_archivable($1,$2)', ['example.booking:entity.visit', owner(31)]), /booking.activeAllocation/u);
                    }
                    finally {
                        await right.query('SET ROLE north_star_runtime');
                    }
                }
                finally {
                    await right.query("SELECT set_config('north_star.principal_id',$1,false)", [principal]);
                }
                strict_1.default.equal((await call(left, 'cancel', terms(18, held))).state, 'cancelled');
            });
            await t.test('a missing audit row rolls back the entire decision', async () => {
                await admin.query(`CREATE FUNCTION public.suppress_booking_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
          CREATE TRIGGER booking_drop_outbox BEFORE INSERT ON platform.trust_outbox FOR EACH ROW EXECUTE FUNCTION public.suppress_booking_outbox()`);
                try {
                    await strict_1.default.rejects(call(left, 'hold', hold(19, 10, window('09:00', '10:00'))), /booking.evidenceMismatch/u);
                    const result = await admin.query('SELECT FROM platform.booking_owner_cursors WHERE record_id=$1', [owner(19)]);
                    strict_1.default.equal(result.rowCount, 0);
                }
                finally {
                    await admin.query('DROP TRIGGER booking_drop_outbox ON platform.trust_outbox');
                }
            });
            await t.test('a trigger writing a managed record aborts the booking', async () => {
                await admin.query(`CREATE FUNCTION public.touch_managed_owner() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
          UPDATE north_star_module.test_booking_owners SET revision=revision+1 WHERE record_id=md5('owner20')::uuid;
          RETURN NEW; END $$;
          CREATE TRIGGER booking_unexpected_write AFTER INSERT ON platform.booking_history FOR EACH ROW EXECUTE FUNCTION public.touch_managed_owner()`);
                try {
                    await strict_1.default.rejects(call(left, 'hold', hold(20, 11, window('09:00', '10:00'))), /booking.unexpectedModuleWrite/u);
                    strict_1.default.equal((await admin.query('SELECT revision FROM north_star_module.test_booking_owners WHERE record_id=$1', [owner(20)])).rows[0].revision, '1');
                }
                finally {
                    await admin.query('DROP TRIGGER booking_unexpected_write ON platform.booking_history');
                }
            });
            await t.test('SQL accepts only an attested approval bound to this decision', async () => {
                const privileges = await right.query(`SELECT
          has_function_privilege(current_user,'platform.attest_booking_approval(uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text)','EXECUTE') AS issue,
          has_table_privilege(current_user,'platform.booking_approval_grants','INSERT') AS insert`);
                strict_1.default.deepEqual(privileges.rows, [{ issue: false, insert: false }]);
                const held = await call(left, 'hold', hold(24, 15, window('10:00', '11:00')));
                const args = terms(24, held), id = (0, node_crypto_1.randomUUID)(), key = (0, node_crypto_1.randomUUID)(), action = 'example.booking:operation.confirm_unit';
                await strict_1.default.rejects(call(right, 'confirm', args, key, 'unit', principal, null), /booking.approvalRequired/u);
                await grant(id, action, key, args);
                const confirmed = await call(right, 'confirm', args, key, 'unit', principal, id);
                strict_1.default.equal(confirmed.state, 'confirmed');
                strict_1.default.deepEqual(await call(right, 'confirm', args, key, 'unit', principal, id), confirmed);
                const otherKey = (0, node_crypto_1.randomUUID)();
                await grant(id, action, otherKey, args);
                await strict_1.default.rejects(call(right, 'confirm', args, otherKey, 'unit', principal, id), /booking.approvalRequired/u);
                strict_1.default.deepEqual((await admin.query('SELECT consumed, human_id FROM platform.booking_approval_grants WHERE grant_id=$1', [id])).rows, [{ consumed: true, human_id: principal }]);
            });
            await t.test('first hold and archive agree after the row lock; an old archive snapshot refuses', async () => {
                const endpoint = ['example.booking:entity.visit', owner(25)];
                await right.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
                try {
                    await right.query('SELECT txid_current_snapshot()');
                    await left.query('BEGIN');
                    strict_1.default.equal((await call(left, 'hold', hold(25, 16, window('10:00', '11:00'))))
                        .state, 'hold');
                    await strict_1.default.rejects(right.query('SELECT platform.lock_record_allocations($1,$2)', endpoint), /booking.requiresReadCommitted/u);
                }
                finally {
                    await right.query('ROLLBACK');
                    await left.query('ROLLBACK');
                }
                await right.query('BEGIN');
                try {
                    await right.query('SELECT platform.lock_record_allocations($1,$2)', endpoint);
                    await left.query('BEGIN');
                    strict_1.default.equal((await call(left, 'hold', hold(25, 16, window('10:00', '11:00'))))
                        .state, 'hold');
                    await right.query('SET LOCAL ROLE north_star_module_runtime');
                    const archive = right.query('SELECT record_id FROM north_star_module.test_booking_owners WHERE record_id=$1 FOR UPDATE', [owner(25)]);
                    await waitForRight();
                    await left.query('COMMIT');
                    await archive;
                    await strict_1.default.rejects(right.query('SELECT north_star_internal.require_record_archivable($1,$2)', endpoint), /booking.activeAllocation/u);
                }
                finally {
                    await left.query('ROLLBACK');
                    await right.query('ROLLBACK');
                }
                await right.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
                try {
                    await right.query('SET LOCAL ROLE north_star_module_runtime');
                    await strict_1.default.rejects(right.query('SELECT north_star_internal.require_record_archivable($1,$2)', endpoint), /booking.requiresReadCommitted/u);
                }
                finally {
                    await right.query('ROLLBACK');
                }
            });
            await t.test('endpoints lock descendants before ancestors, whatever their entity ids', async () => {
                const adminPid = Number((await admin.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
                await admin.query('BEGIN');
                const row = owner(26);
                // entity.account (the parent) sorts before entity.visit (the child).
                await admin.query('SELECT FROM north_star_module.test_booking_owners WHERE record_id=$1 FOR UPDATE', [row]);
                const writer = call(right, 'hold', hold(26, 17, window('10:00', '11:00')));
                void writer.catch(() => undefined);
                try {
                    await waitForRight(adminPid);
                    await admin.query('SELECT FROM north_star_module.test_booking_parents WHERE record_id=$1 FOR UPDATE NOWAIT', [row]);
                }
                finally {
                    await admin.query('ROLLBACK');
                }
                strict_1.default.equal((await writer).state, 'hold');
            });
            await t.test('a booking and an ordinary child update share one lock order', async () => {
                const adminPid = Number((await admin.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
                const row = owner(37);
                // The generic module writer: the child's ownership row, the child
                // itself, then its parent FOR SHARE (readRecordCompany, loadRawRecord,
                // requireRelationTarget). The parent's entity id sorts first.
                await admin.query('BEGIN');
                let writer;
                try {
                    await admin.query('SELECT FROM north_star_module.test_booking_owners WHERE record_id=$1 FOR NO KEY UPDATE', [row]);
                    await admin.query('SELECT FROM north_star_module.test_booking_owners WHERE record_id=$1 FOR UPDATE', [row]);
                    writer = call(right, 'hold', {
                        ...hold(37, 21, window('10:00', '11:00')),
                        expectedOwnerRevision: 2,
                    });
                    void writer.catch(() => undefined);
                    await waitForRight(adminPid);
                    await admin.query('SELECT FROM north_star_module.test_booking_parents WHERE record_id=$1 FOR SHARE', [row]);
                    await admin.query('UPDATE north_star_module.test_booking_owners SET revision=revision+1 WHERE record_id=$1', [row]);
                    await admin.query('COMMIT');
                }
                catch (error) {
                    await admin.query('ROLLBACK');
                    throw error;
                }
                strict_1.default.equal((await writer).state, 'hold');
            });
            await t.test('an active allocation refuses archive whatever grant authorized it', async () => {
                // The archiver's only grant names entity.account, not the visit.
                const archiver = fixtureId('archiver');
                const held = await call(left, 'hold', hold(38, 22, window('10:00', '11:00')));
                const diary = (await admin.query('SELECT resource_key FROM platform.booking_resources WHERE (entity_id,record_id)=($1,$2)', ['example.booking:entity.asset', resource(22)])).rows[0].resource_key;
                const endpoints = [
                    ['example.booking:entity.visit', owner(38)],
                    ['example.booking:entity.asset', resource(22)],
                ];
                await right.query("SELECT set_config('north_star.principal_id',$1,false)", [archiver]);
                try {
                    for (const endpoint of endpoints) {
                        await right.query('BEGIN');
                        try {
                            await right.query('SELECT platform.lock_record_allocations($1,$2)', endpoint);
                            await strict_1.default.rejects(admin.query('SELECT FROM platform.booking_resources WHERE resource_key=$1 FOR UPDATE NOWAIT', [diary]), { code: '55P03' });
                        }
                        finally {
                            await right.query('ROLLBACK');
                        }
                    }
                    await right.query('SET ROLE north_star_module_runtime');
                    try {
                        for (const endpoint of endpoints)
                            await strict_1.default.rejects(right.query('SELECT north_star_internal.require_record_archivable($1,$2)', endpoint), /booking.activeAllocation/u);
                    }
                    finally {
                        await right.query('SET ROLE north_star_runtime');
                    }
                }
                finally {
                    await right.query("SELECT set_config('north_star.principal_id',$1,false)", [principal]);
                }
                strict_1.default.equal((await call(left, 'cancel', terms(38, held))).state, 'cancelled');
            });
            await t.test('a workflow hold needs an attested human decision', async () => {
                const args = hold(39, 23, window('12:00', '13:00')), key = (0, node_crypto_1.randomUUID)(), id = (0, node_crypto_1.randomUUID)();
                await strict_1.default.rejects(call(left, 'hold', args, key, 'unit', principal, undefined, 'WORKFLOW'), /booking.approvalRequired/u);
                await grant(id, 'example.booking:operation.hold_unit', key, args, principal, activeFence, 'WORKFLOW');
                strict_1.default.equal((await call(left, 'hold', args, key, 'unit', principal, id, 'WORKFLOW')).state, 'hold');
            });
            await t.test('one owner cursor spans successful writes and a failed concurrent write on another diary', async () => {
                const [held, denied] = await race(() => call(left, 'hold', hold(27, 19, window('10:00', '11:00'))), () => call(right, 'hold', hold(27, 20, window('10:00', '11:00'))));
                strict_1.default.equal(denied.refused, 'booking.slotOccupied');
                const confirmed = await call(left, 'confirm', terms(27, held));
                await call(left, 'cancel', terms(27, confirmed));
                const other = await call(right, 'hold', hold(27, 20, window('10:00', '11:00')));
                strict_1.default.equal(other.state, 'hold');
                const chain = await admin.query(`SELECT v.payload #>> '{owners,value,0,previousCursor}' AS prev,
          v.payload #>> '{owners,value,0,cursor}' AS current,h.booking_id FROM platform.booking_history h
          JOIN platform.booking_owner_cursors o USING(tenant_id,environment_id,owner_key)
          JOIN platform.trust_domain_events v ON (v.tenant_id,v.environment_id,v.invocation_id)=(h.tenant_id,h.environment_id,h.receipt_id)
          WHERE o.record_id=$1 ORDER BY h.cursor_value`, [owner(27)]);
                strict_1.default.deepEqual(chain.rows, [held, held, held, other].map((b, i) => ({
                    prev: String(i),
                    current: String(i + 1),
                    booking_id: b.bookingId,
                })));
            });
            await t.test('post-lock today and Change interval retain the agreement and clamp occupation', async () => {
                const today = {
                    kind: 'date',
                    start: '2030-02-10',
                    end: '2030-02-12',
                };
                const early = await call(left, 'hold', hold(12, 7, today));
                const project = async (id) => (await admin.query(`SELECT lower(agreed_interval) AS agreed,lower(occupied_interval) AS occupied
          FROM platform.booking_commitments WHERE booking_id=$1`, [id])).rows[0];
                strict_1.default.equal((await project(early.bookingId)).agreed.toISOString(), '2030-02-10T15:00:00.000Z');
                strict_1.default.equal((await project(early.bookingId)).occupied.toISOString(), '2030-02-10T18:00:00.000Z', 'the hold occupied time before the decision');
                await call(left, 'cancel', terms(12, early));
                const later = await call(right, 'hold', hold(13, 7, window('13:00', '14:00')));
                await time('2030-02-10T18:05Z');
                const moved = await call(left, 'changeInterval', {
                    ...terms(13, later),
                    interval: today,
                });
                strict_1.default.equal(moved.revision, 2);
                strict_1.default.equal((await project(later.bookingId)).occupied.toISOString(), '2030-02-10T18:05:00.000Z');
                strict_1.default.equal((await project(later.bookingId)).agreed.toISOString(), '2030-02-10T15:00:00.000Z');
                await left.query('BEGIN');
                await call(left, 'cancel', terms(13, moved));
                const waiting = call(right, 'hold', hold(14, 7, today));
                void waiting.catch(() => undefined);
                await waitForRight();
                await time('2030-02-11T07:00Z');
                await left.query('COMMIT');
                strict_1.default.equal((await waiting).refused, 'booking.startInPast');
            });
            await t.test('overlapping agreements fit when their occupied intervals are adjacent', async () => {
                const morning = await call(left, 'hold', hold(22, 14, window('08:00', '11:00')));
                strict_1.default.equal((await call(left, 'confirm', terms(22, morning))).state, 'confirmed');
                await time('2030-02-11T18:00Z'); // 11:00 in the pinned calendar.
                const day = await call(right, 'hold', hold(23, 14, {
                    kind: 'date',
                    start: '2030-02-11',
                    end: '2030-02-12',
                }));
                strict_1.default.equal(day.state, 'hold', 'the two adjacent occupied intervals did not fit');
                const read = await admin.query(`SELECT a.agreed_interval && b.agreed_interval AS agreements,
          upper(a.occupied_interval)=lower(b.occupied_interval) AS adjacent FROM platform.booking_commitments a,
          platform.booking_commitments b WHERE a.booking_id=$1 AND b.booking_id=$2`, [morning.bookingId, day.bookingId]);
                strict_1.default.deepEqual(read.rows, [{ agreements: true, adjacent: true }], 'a hold made today takes up time from before it was made');
            });
            await t.test('expiry wins at equality after a lock wait and a backward clock cannot revive the claim', async () => {
                await time('2030-02-11T07:00Z');
                const held = await call(left, 'hold', hold(15, 8, window('09:00', '10:00')));
                await left.query('BEGIN');
                await call(left, 'hold', hold(16, 8, window('10:00', '11:00')));
                const waiting = call(right, 'confirm', terms(15, held));
                void waiting.catch(() => undefined);
                await waitForRight();
                await time(held.deadline);
                await left.query('COMMIT');
                strict_1.default.equal((await waiting).refused, 'booking.closed', 'confirmation won at the expiry deadline');
                const evidence = (await admin.query(`SELECT h.reason,h.effective_at,h.recorded_at,o.event_schema_version
          FROM platform.booking_history h JOIN platform.trust_outbox o ON o.invocation_id=h.receipt_id
          WHERE h.booking_id=$1 AND h.revision=2`, [held.bookingId])).rows[0];
                strict_1.default.equal(evidence.reason, 'hold expired');
                strict_1.default.equal(+evidence.effective_at, Date.parse(held.deadline));
                strict_1.default.equal(+evidence.recorded_at, Date.parse(held.deadline));
                strict_1.default.equal(evidence.event_schema_version, 'booking.changed/v1');
                await time('2030-02-11T06:00Z');
                const again = await call(left, 'hold', hold(17, 8, {
                    kind: 'date',
                    start: '2030-02-11',
                    end: '2030-02-12',
                }));
                strict_1.default.equal(again.state, 'hold');
                const stored = (await admin.query('SELECT lower(occupied_interval) AS start_at FROM platform.booking_commitments WHERE booking_id=$1', [again.bookingId])).rows[0];
                strict_1.default.equal(+stored.start_at, Date.parse(held.deadline), 'the backward-step hold ignored the diary time floor');
            });
            await t.test('before the 08:00 day boundary today occupies from the 06:00 decision', async () => {
                await time('2030-02-11T13:00Z');
                const held = await call(left, 'hold', hold(28, 13, {
                    kind: 'date',
                    start: '2030-02-11',
                    end: '2030-02-12',
                }));
                strict_1.default.equal(held.state, 'hold');
                const bounds = await admin.query('SELECT lower(agreed_interval) AS agreed,lower(occupied_interval) AS occupied FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId]);
                strict_1.default.equal(bounds.rows[0].agreed.toISOString(), '2030-02-11T15:00:00.000Z');
                strict_1.default.equal(bounds.rows[0].occupied.toISOString(), '2030-02-11T13:00:00.000Z');
                strict_1.default.equal((await call(right, 'hold', hold(29, 13, window('06:30', '07:30'))))
                    .refused, 'booking.noLongerAvailable');
            });
            await t.test('a worker skips a foreground owner cursor and commits unrelated expiries with colliding user keys', async () => {
                await time('2030-02-11T14:00Z');
                const held = await call(left, 'hold', hold(32, 10, window('09:00', '10:00')));
                const expiryKey = fixtureId('booking.expire/' + held.bookingId + '/1');
                const locked = await call(left, 'hold', hold(33, 11, window('09:00', '10:00')), expiryKey);
                strict_1.default.equal(locked.state, 'hold');
                await time(locked.deadline);
                await admin.query('BEGIN');
                try {
                    await admin.query('SELECT FROM platform.booking_owner_cursors WHERE record_id=$1 FOR UPDATE', [owner(33)]);
                    await right.query('SET ROLE north_star_workflow_worker');
                    let finished = false;
                    const sweep = right
                        .query('SELECT platform.booking_sweep_due(128)')
                        .finally(() => {
                        finished = true;
                    });
                    void sweep.catch(() => undefined);
                    while (!finished) {
                        const wait = await admin.query('SELECT pg_backend_pid() = ANY(pg_blocking_pids($1)) AS waiting', [rightPid]);
                        if (wait.rows[0].waiting) {
                            await admin.query('ROLLBACK');
                            await sweep;
                            strict_1.default.fail('the sweeper waited on the foreground owner cursor');
                        }
                        if (!finished)
                            await new Promise((resolve) => setTimeout(resolve, 10));
                    }
                    await sweep;
                    const states = await admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId]);
                    strict_1.default.equal(states.rows[0].state, 'cancelled', 'the sweeper left a hold standing at its deadline');
                    strict_1.default.equal((await admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [locked.bookingId])).rows[0].state, 'hold');
                    strict_1.default.equal((await admin.query('SELECT FROM platform.booking_receipts WHERE request_key=$1', [expiryKey])).rowCount, 2);
                }
                finally {
                    await admin.query('ROLLBACK');
                    await right.query('SET ROLE north_star_runtime');
                }
                await admin.query('SELECT platform.booking_sweep_due(128)');
                strict_1.default.equal((await admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [locked.bookingId])).rows[0].state, 'cancelled');
            });
            await t.test('one conflicting receipt leaves only its own hold due', async () => {
                await time('2030-02-11T14:20Z');
                const failed = await call(left, 'hold', hold(34, 10, window('09:00', '10:00')));
                const due = await call(right, 'hold', hold(35, 10, window('10:00', '11:00')));
                strict_1.default.equal(failed.state, 'hold');
                strict_1.default.equal(due.state, 'hold');
                await admin.query(`CREATE FUNCTION public.conflict_one_expiry() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN IF NEW.operation_id='expireHold' AND NEW.input->>'bookingId'=TG_ARGV[0] THEN
            RAISE unique_violation; END IF; RETURN NEW; END $$`);
                // Install the conflict on this one fixture booking, on the same diary as its neighbour.
                await admin.query(`CREATE TRIGGER booking_expiry_conflict BEFORE INSERT ON platform.booking_receipts
          FOR EACH ROW EXECUTE FUNCTION public.conflict_one_expiry('${failed.bookingId}')`);
                try {
                    await time(due.deadline);
                    await admin.query('SELECT platform.booking_sweep_due(128)');
                    strict_1.default.deepEqual((await admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [due.bookingId])).rows, [{ state: 'cancelled' }], 'the hold beside the conflicting one stands past its deadline');
                    strict_1.default.deepEqual((await admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [failed.bookingId])).rows, [{ state: 'hold' }]);
                }
                finally {
                    await admin.query('DROP TRIGGER booking_expiry_conflict ON platform.booking_receipts');
                }
                await admin.query('SELECT platform.booking_sweep_due(128)');
                strict_1.default.deepEqual((await admin.query('SELECT revision FROM platform.booking_commitments WHERE booking_id=$1', [failed.bookingId])).rows, [{ revision: 2 }]);
            });
            await t.test('the bounded worker expires a due hold once and keeps its original authority', async () => {
                await time('2030-02-11T08:00Z');
                const holdForWorker = await call(left, 'hold', hold(21, 12, window('09:00', '10:00')));
                strict_1.default.equal(holdForWorker.state, 'hold');
                await time('2030-02-11T08:30Z');
                await admin.query('SET ROLE north_star_workflow_worker');
                try {
                    for (let i = 0; i < 20; i++) {
                        const rows = await admin.query('SELECT platform.booking_sweep_due(1) AS count');
                        if (rows.rows[0].count === 0)
                            break;
                        strict_1.default.equal(rows.rows[0].count, 1);
                    }
                    strict_1.default.equal((await admin.query('SELECT platform.booking_sweep_due(1) AS count')).rows[0].count, 0, 'the worker counts a hold as expired again and again');
                }
                finally {
                    await admin.query('RESET ROLE');
                }
                const evidence = await admin.query(`SELECT i.execution_principal_kind AS actor, i.causation_id=issued.receipt_id AS linked
          FROM platform.booking_history h JOIN platform.booking_history issued ON (issued.booking_id,issued.revision)=(h.booking_id,1)
          JOIN platform.trust_action_invocations i ON i.invocation_id=h.receipt_id
          JOIN platform.booking_owner_cursors o ON o.owner_key=h.owner_key
          WHERE h.operation='expireHold' AND o.record_id=$1`, [owner(21)]);
                strict_1.default.deepEqual(evidence.rows, [{ actor: 'SYSTEM', linked: true }]);
            });
            await t.test('a fresh approval is required when the same release returns at a new fence', async () => {
                await time('2030-02-11T15:00Z');
                const held = await call(left, 'hold', hold(36, 20, window('11:00', '12:00')));
                strict_1.default.equal(held.state, 'hold');
                const args = terms(36, held), id = (0, node_crypto_1.randomUUID)(), key = (0, node_crypto_1.randomUUID)();
                const action = 'example.booking:operation.confirm_unit';
                await grant(id, action, key, args);
                const alternate = (0, node_crypto_1.randomUUID)();
                await admin.query(`INSERT INTO platform.tenant_releases
          (tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,compiler_semantic_profile_version,
           output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
          SELECT tenant_id,environment_id,$2,app_package_revision_id,compiler_version,compiler_semantic_profile_version,
           output_protocol_version,content_hash,compiler_attestation_digest,gen_random_uuid(),created_by
          FROM platform.tenant_releases WHERE release_id=$1`, [release, alternate]);
                const activate = (target) => admin.query('UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE tenant_id=$1 AND environment_id=$2 RETURNING fence', [tenant, environment, target]);
                for (const target of [alternate, release]) {
                    if (target === release) {
                        await admin.query("SELECT set_config('north_star.operation_reader',$1,false)", [String(line_totals_js_1.FILTERED_AGGREGATE_OPERATION_READER)]);
                        await strict_1.default.rejects(activate(target), /booking\.operationReaderRequired/u);
                        strict_1.default.deepEqual((await admin.query('SELECT release_id,fence::int FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2', [tenant, environment])).rows, [{ release_id: alternate, fence: 2 }]);
                        await admin.query("SELECT set_config('north_star.operation_reader',$1,false)", [String(booking_js_1.BOOKING_RESOURCE_BLOCK_OPERATION_READER)]);
                    }
                    const moved = await activate(target);
                    activeFence = Number(moved.rows[0].fence);
                }
                strict_1.default.equal(activeFence, 3);
                await strict_1.default.rejects(call(right, 'confirm', args, key, 'unit', principal, id), /booking.approvalRequired/u);
                const confirmed = await call(right, 'confirm', args, key);
                strict_1.default.equal(confirmed.state, 'confirmed');
            });
            await t.test('scheduled end and tracked no-show use the current revision at the committed due end', async () => {
                await time('2030-02-11T15:00Z');
                const interval = window('13:00', '14:00');
                const scheduled = await call(left, 'hold', hold(41, 22, interval));
                const tracked = await call(left, 'holdTracked', hold(42, 23, interval));
                const a = await call(left, 'confirm', terms(41, scheduled));
                const b = await call(left, 'confirm', terms(42, tracked));
                strict_1.default.equal(a.state, 'confirmed');
                strict_1.default.equal(b.state, 'confirmed');
                const moved = await call(left, 'changeInterval', {
                    ...terms(41, a),
                    interval: window('14:00', '15:00'),
                });
                strict_1.default.equal(moved.revision, 3);
                const evidence = async () => (await admin.query(`SELECT f.state, f.revision, o.cursor_value AS cursor FROM platform.booking_commitments f
           JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
           WHERE f.booking_id=ANY($1) ORDER BY o.record_id=$2 DESC`, [[a.bookingId, b.bookingId], owner(41)])).rows;
                await time('2030-02-11T21:00Z');
                strict_1.default.deepEqual(await evidence(), [
                    { state: 'confirmed', revision: 3, cursor: '3' },
                    { state: 'confirmed', revision: 2, cursor: '2' },
                ]);
                await admin.query('SELECT platform.booking_sweep_due(128)');
                strict_1.default.deepEqual(await evidence(), [
                    { state: 'confirmed', revision: 3, cursor: '3' },
                    { state: 'noShow', revision: 3, cursor: '3' },
                ]);
                await time('2030-02-11T22:00Z');
                await admin.query('SELECT platform.booking_sweep_due(128)');
                await admin.query('SELECT platform.booking_sweep_due(128)');
                strict_1.default.deepEqual(await evidence(), [
                    { state: 'completed', revision: 4, cursor: '4' },
                    { state: 'noShow', revision: 3, cursor: '3' },
                ]);
                strict_1.default.equal((await call(right, 'cancel', {
                    ...terms(41, { ...moved, revision: 4 }),
                    reason: 'too late',
                })).refused, 'booking.closed');
                const { evidence: [outcome], } = await read(41);
                strict_1.default.equal(outcome.kind, 'attendance');
                strict_1.default.equal(outcome.reason, 'completed');
                strict_1.default.equal(outcome.voided, false);
                const revised = await call(left, 'correctActuals', {
                    ...terms(41, moved),
                    expectedRevision: 4,
                    evidenceId: outcome.id,
                    evidenceRevision: outcome.revision,
                    outcome: 'noShow',
                    reason: 'dispatcher confirmed absence',
                });
                strict_1.default.equal(revised.state, 'noShow');
                const { evidence: [correction], } = await read(41);
                strict_1.default.deepEqual([correction.id, correction.reason, correction.supersedes], [outcome.id, 'noShow', outcome.revision]);
                const receipts = await admin.query(`SELECT h.operation, i.causation_id, b.system_expiry AS system,
          o.deduplication_key LIKE 'booking/system/%' AS isolated FROM platform.booking_history h
          JOIN platform.booking_receipts b USING (tenant_id,environment_id,receipt_id)
          JOIN platform.trust_action_invocations i ON i.invocation_id=b.receipt_id
          JOIN platform.trust_outbox o ON o.invocation_id=b.receipt_id
          WHERE b.receipt_id IN (SELECT receipt_id FROM platform.booking_history WHERE booking_id=ANY($1) AND
            operation IN ('completeScheduled','markNoShow')) ORDER BY h.operation`, [[a.bookingId, b.bookingId]]);
                strict_1.default.deepEqual(receipts.rows, [
                    {
                        operation: 'completeScheduled',
                        causation_id: moved.invocationId,
                        system: true,
                        isolated: true,
                    },
                    {
                        operation: 'markNoShow',
                        causation_id: b.invocationId,
                        system: true,
                        isolated: true,
                    },
                ]);
            });
            await t.test('tracked unit handover keeps both assignments, closes pauses and blocks an overdue second start', async () => {
                await time('2030-02-11T15:00Z');
                const first = await call(left, 'holdTracked', hold(43, 25, window('10:00', '11:00')));
                const later = await call(right, 'holdTracked', hold(44, 26, window('11:00', '12:00')));
                const c = await call(left, 'confirm', terms(43, first));
                const l = await call(right, 'confirm', terms(44, later));
                await time('2030-02-11T17:00Z');
                const started = await call(left, 'start', terms(43, c));
                strict_1.default.equal(started.state, 'inUse');
                await time('2030-02-11T17:10Z');
                const paused = await call(left, 'pause', {
                    ...terms(43, started),
                    pauseReason: 'serviceInterrupted',
                });
                strict_1.default.equal(paused.revision, 4);
                await time('2030-02-11T17:20Z');
                const resumed = await call(left, 'resume', terms(43, paused));
                strict_1.default.equal(resumed.revision, 5);
                await time('2030-02-11T17:30Z');
                const swapped = await call(left, 'swap', {
                    ...terms(43, resumed),
                    replacementResourceId: resource(26),
                });
                strict_1.default.equal(swapped.state, 'inUse');
                strict_1.default.equal(swapped.bookingId, first.bookingId);
                await time('2030-02-11T18:00Z');
                strict_1.default.equal((await call(right, 'start', terms(44, l))).refused, 'booking.capacityTaken');
                const pausedAgain = await call(left, 'pause', {
                    ...terms(43, swapped),
                    pauseReason: 'operatorRequested',
                });
                const returned = await call(left, 'return', terms(43, pausedAgain));
                strict_1.default.equal(returned.state, 'returned');
                strict_1.default.equal((await call(right, 'start', terms(44, l))).state, 'inUse');
                const legs = await admin.query(`SELECT evidence_kind, d.record_id AS target,
          effective_start AS start, effective_end AS finish
          FROM platform.booking_commitments f CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
          LEFT JOIN platform.booking_resources d ON d.resource_key=u.resource_key
          WHERE f.booking_id=$1 ORDER BY u.evidence_kind,u.effective_start`, [first.bookingId]);
                strict_1.default.deepEqual(legs.rows.map((row) => [
                    row.evidence_kind,
                    row.target,
                    row.start.toISOString().slice(11, 16),
                    row.finish.toISOString().slice(11, 16),
                ]), [
                    ['assignment', resource(25), '17:00', '17:30'],
                    ['assignment', resource(26), '17:30', '18:00'],
                    ['pause', null, '17:10', '17:20'],
                    ['pause', null, '18:00', '18:00'],
                    ['use', resource(25), '17:00', '17:30'],
                    ['use', resource(26), '17:30', '18:00'],
                ]);
            });
            await t.test('pool quantity and partial return preserve the agreement and release the exact remainder', async () => {
                await time('2030-02-11T15:00Z');
                strict_1.default.equal((await call(left, 'setCapacity', capacity(27, '8', 0), undefined, 'pool')).revision, 1);
                const held = await call(left, 'holdTracked', hold(45, 27, window('10:00', '13:00'), '5'), undefined, 'pool');
                const changed = await call(left, 'changeQuantity', { ...terms(45, held), quantity: '7.25' }, undefined, 'pool');
                strict_1.default.equal(changed.revision, 2);
                const confirmed = await call(left, 'confirm', terms(45, changed), undefined, 'pool');
                await time('2030-02-11T17:00Z');
                const started = await call(left, 'start', terms(45, confirmed), undefined, 'pool');
                strict_1.default.equal(started.state, 'inUse');
                await time('2030-02-11T18:00Z');
                const part = await call(left, 'return', { ...terms(45, started), returnedQuantity: '3.50' }, undefined, 'pool');
                strict_1.default.equal(part.state, 'inUse');
                const claim = await call(right, 'hold', hold(46, 27, window('12:00', '13:00'), '4.25'), undefined, 'pool');
                strict_1.default.equal(claim.state, 'hold');
                strict_1.default.equal((await call(right, 'hold', hold(47, 27, window('12:00', '13:00'), '0.01'), undefined, 'pool')).refused, 'booking.noLongerAvailable', 'the pool gave out more than the part that came back');
                await time('2030-02-11T18:30Z');
                strict_1.default.equal((await call(left, 'return', terms(45, part), undefined, 'pool'))
                    .state, 'returned');
                const legs = await admin.query(`SELECT f.quantity::text AS agreed,u.quantity::text AS actual, u.effective_start,u.effective_end
          FROM platform.booking_commitments f CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
          WHERE f.booking_id=$1 AND u.evidence_kind='use' ORDER BY u.effective_start`, [held.bookingId]);
                strict_1.default.deepEqual(legs.rows.map((row) => [
                    row.agreed,
                    Number(row.actual),
                    row.effective_start.toISOString().slice(11, 16),
                    row.effective_end.toISOString().slice(11, 16),
                ]), [
                    ['7.25', 7.25, '17:00', '18:00'],
                    ['7.25', 3.75, '18:00', '18:30'],
                ]);
            });
            await t.test('an owner snapshot stays at its committed cursor and a steward correction pages past a billing checkpoint', async () => {
                await time('2030-02-11T15:00Z');
                const held = await call(left, 'holdTracked', hold(48, 30, window('10:00', '11:00')));
                const confirmed = await call(left, 'confirm', terms(48, held));
                const agreedEnd = '2030-02-11T18:00Z';
                const readFromEnd = (after = null, high = null) => read(48, after, high, 32, agreedEnd);
                await time(agreedEnd);
                const due = await read(48);
                strict_1.default.equal(due.bookings[0].state, 'confirmed');
                strict_1.default.equal(due.cursor, '2');
                await admin.query('SELECT platform.booking_sweep_due(128)');
                const absent = await readFromEnd();
                strict_1.default.equal(absent.cursor, '3');
                strict_1.default.equal(absent.bookings[0].state, 'noShow');
                strict_1.default.deepEqual((await read(48, null, due.cursor)).bookings, due.bookings, 'a report of an earlier cursor shows what was recorded after it');
                const late = await call(left, 'start', {
                    ...terms(48, { ...confirmed, revision: 3 }),
                    effectiveAt: '2030-02-11T17:15Z',
                    reason: 'logged on return',
                });
                strict_1.default.equal(late.state, 'inUse');
                const [absence] = absent.evidence;
                strict_1.default.deepEqual([absence.kind, absence.reason, absence.voided], ['attendance', 'noShow', false]);
                const recovered = await read(48);
                const kinds = recovered.evidence.map((e) => e.kind);
                strict_1.default.ok(kinds.includes('use'));
                strict_1.default.ok(!kinds.includes('attendance'), 'recovered usage still contains attendance');
                const deltaAtStart = await readFromEnd(absent.cursor, recovered.cursor);
                strict_1.default.equal(deltaAtStart.changes.length, 1);
                const retraction = deltaAtStart.changes[0].evidence.find((change) => change.after.kind === 'attendance');
                strict_1.default.deepEqual(retraction.before, absence);
                strict_1.default.deepEqual([
                    retraction.after.id,
                    retraction.after.supersedes,
                    retraction.after.voided,
                ], [absence.id, absence.revision, true]);
                strict_1.default.deepEqual((await readFromEnd(null, absent.cursor)).evidence, absent.evidence);
                const pause = await call(left, 'pause', {
                    ...terms(48, late),
                    effectiveAt: '2030-02-11T17:20Z',
                    pauseReason: 'serviceInterrupted',
                    reason: 'service log',
                });
                const end = await call(left, 'return', {
                    ...terms(48, pause),
                    effectiveAt: '2030-02-11T17:45Z',
                    reason: 'signed handover',
                });
                strict_1.default.equal(end.state, 'returned');
                const afterReturn = await readFromEnd();
                strict_1.default.deepEqual([afterReturn.bookings, afterReturn.evidence], [[], []], 'retracted no-show selected a rental outside the snapshot window');
                const deltaAtReturn = await readFromEnd(recovered.cursor, afterReturn.cursor);
                strict_1.default.equal(deltaAtReturn.changes.at(-1).after.state, 'returned');
                const checkpoint = await read(48);
                const evidence = checkpoint.evidence.find((e) => e.kind === 'pause');
                strict_1.default.equal(evidence.revision, 2);
                await time('2030-03-25T08:00Z');
                const fix = {
                    ...terms(48, end),
                    evidenceId: evidence.id,
                    evidenceRevision: evidence.revision,
                    start: '2030-02-11T17:21Z',
                    reason: 'supervisor verified the service log',
                };
                await left.query("SELECT set_config('north_star.principal_id',$1,false)", [fixtureId('ordinary')]);
                try {
                    strict_1.default.equal((await read(48)).cursor, checkpoint.cursor);
                    await strict_1.default.rejects(call(left, 'correctActuals', fix, undefined, 'unit', fixtureId('ordinary')), /booking.endpointUnavailable/u);
                }
                finally {
                    await left.query("SELECT set_config('north_star.principal_id',$1,false)", [principal]);
                }
                const corrected = await call(left, 'correctActuals', fix);
                strict_1.default.equal(corrected.state, 'returned', `a correction inside the days the role may correct was refused: ${corrected.refused}`);
                const delta = await read(48, checkpoint.cursor);
                strict_1.default.equal(delta.changes.length, 1);
                const [supersession] = delta.changes[0].evidence;
                strict_1.default.equal(supersession.before.effectiveStart, evidence.effectiveStart);
                strict_1.default.equal(supersession.after.supersedes, 2);
                strict_1.default.equal(new Date(supersession.after.effectiveStart).toISOString(), '2030-02-11T17:21:00.000Z');
                strict_1.default.equal((await read(48, null, checkpoint.cursor)).evidence.find((e) => e.kind === 'pause').revision, 2);
                const firstPage = await read(48, '0', checkpoint.cursor, 1);
                strict_1.default.equal(firstPage.cursor, '1');
                strict_1.default.equal(firstPage.highWater, checkpoint.cursor);
                strict_1.default.equal(firstPage.hasMore, true);
                await time('2030-06-01T15:00Z');
                strict_1.default.equal((await call(left, 'correctActuals', {
                    ...terms(48, corrected),
                    evidenceId: evidence.id,
                    evidenceRevision: 3,
                    void: true,
                    reason: 'supervisor retracts the pause',
                })).refused, 'booking.effectiveTimeOutsideBound');
                await left.query("SELECT set_config('north_star.principal_id',$1,false)", [fixtureId('scoped')]);
                try {
                    await strict_1.default.rejects(read(48), /booking.endpointUnavailable/u);
                    await strict_1.default.rejects(left.query('SELECT platform.booking_owner_cursor_fence($1,$2,$3)', [
                        release,
                        activeFence,
                        JSON.stringify([
                            {
                                queryId: 'example.booking:query.usage',
                                recordId: owner(48),
                            },
                        ]),
                    ]), /booking.endpointUnavailable/u);
                }
                finally {
                    await left.query("SELECT set_config('north_star.principal_id',$1,false)", [principal]);
                }
            });
            await t.test('HIRE-CORRECT-1: a return taken back goes on with the down time it ended, and the bill follows the real return', async () => {
                // Out on day 0, down since day 7, the return pressed on day 9 and
                // taken back, really back on day 12: 7 days of use, 210.00 at 30.00
                // a day, and not the 10 days and 300.00 of the days that were not down.
                const day = (n, at = '17:00') => `2030-02-${String(11 + n)}T${at}Z`;
                await time(day(0, '15:00'));
                const held = await call(left, 'holdTracked', hold(88, 74, {
                    kind: 'time',
                    start: '2030-02-11T10:00',
                    end: '2030-02-25T10:00',
                }));
                const agreed = await call(left, 'confirm', terms(88, held));
                await time(day(0));
                let now = await call(left, 'start', terms(88, agreed));
                await time(day(7));
                now = await call(left, 'pause', {
                    ...terms(88, now),
                    pauseReason: 'serviceInterrupted',
                });
                await time(day(9));
                now = await call(left, 'return', terms(88, now));
                strict_1.default.equal(now.state, 'returned');
                const recorded = async () => (await admin.query(`SELECT * FROM (SELECT DISTINCT ON (evidence_id) evidence_id AS id,revision,evidence_kind AS kind,
                    effective_start AS "effectiveStart",effective_end AS "effectiveEnd",voided
                   FROM platform.booking_use_revisions WHERE booking_id=$1 ORDER BY evidence_id,revision DESC) u WHERE NOT voided`, [held.bookingId])).rows;
                const kept = async (kind) => {
                    const [one, ...more] = (await recorded()).filter((e) => e.kind === kind);
                    strict_1.default.ok(one && !more.length, kind);
                    return one;
                };
                const use = await kept('use');
                const fix = {
                    evidenceId: use.id,
                    evidenceRevision: use.revision,
                    reason: 'The wrong one was returned',
                };
                strict_1.default.equal((await call(left, 'correctActuals', {
                    ...terms(88, now),
                    ...fix,
                    takeBack: true,
                    end: day(8),
                })).refused, 'booking.invalidCorrection');
                now = await call(left, 'correctActuals', {
                    ...terms(88, now),
                    ...fix,
                    takeBack: true,
                });
                strict_1.default.equal(now.state, 'inUse');
                strict_1.default.deepEqual([
                    (await kept('use')).effectiveEnd,
                    (await kept('pause')).effectiveEnd,
                ], [null, null], 'down time ended with a return that never happened');
                await time(day(12));
                now = await call(left, 'return', terms(88, now));
                const days = async () => {
                    const [out, down] = [await kept('use'), await kept('pause')];
                    const length = (e) => (e.effectiveEnd.valueOf() - e.effectiveStart.valueOf()) /
                        86_400_000;
                    return length(out) - length(down);
                };
                strict_1.default.equal((await days()) * 30, 210);
                // Another time of the return: the down time it ended moves with it.
                const last = await kept('use');
                now = await call(left, 'correctActuals', {
                    ...terms(88, now),
                    evidenceId: last.id,
                    evidenceRevision: last.revision,
                    end: day(11),
                    reason: 'It was back a day earlier',
                });
                strict_1.default.equal((await days()) * 30, 210);
                // The hand-over never was: neither is what was recorded in it.
                for (const state of ['inUse', 'confirmed']) {
                    const at = await kept('use');
                    now = await call(left, 'correctActuals', {
                        ...terms(88, now),
                        evidenceId: at.id,
                        evidenceRevision: at.revision,
                        takeBack: true,
                        reason: 'It never left',
                    });
                    strict_1.default.equal(now.state, state, `what never happened could not be taken back: ${now.refused}`);
                }
                strict_1.default.deepEqual(await recorded(), [], 'use or down time is left of a hand-over that never happened');
            });
            await t.test('HIRE-CORRECT-1: down time follows the real return also when the hand-over was corrected in between, and stays where somebody ended it', async () => {
                // As above, 210.00; and before the return is taken back or timed
                // anew, the hand-over is put right by an hour, which ends no day.
                const day = (n, at = '17:00') => `2030-02-${String(11 + n)}T${at}Z`;
                const corrected = async ([ownerNumber, unitNumber], resumed) => {
                    await time(day(0, '15:00'));
                    const held = await call(left, 'holdTracked', hold(ownerNumber, unitNumber, {
                        kind: 'time',
                        start: '2030-02-11T10:00',
                        end: '2030-02-25T10:00',
                    }));
                    const at = (b) => terms(ownerNumber, b);
                    const agreed = await call(left, 'confirm', at(held));
                    await time(day(0));
                    let now = await call(left, 'start', at(agreed));
                    await time(day(7));
                    now = await call(left, 'pause', {
                        ...at(now),
                        pauseReason: 'serviceInterrupted',
                    });
                    await time(day(9));
                    // Ended by hand in the minute of the return is no end by it.
                    if (resumed)
                        now = await call(left, 'resume', at(now));
                    now = await call(left, 'return', at(now));
                    const kept = async (kind) => {
                        const { rows } = await admin.query(`SELECT * FROM (SELECT DISTINCT ON (evidence_id) evidence_id AS id,revision,evidence_kind AS kind,
                    effective_start AS "from",effective_end AS until,voided
                   FROM platform.booking_use_revisions WHERE booking_id=$1 ORDER BY evidence_id,revision DESC) u
                  WHERE NOT voided AND kind=$2`, [held.bookingId, kind]);
                        strict_1.default.equal(rows.length, 1, kind);
                        return rows[0];
                    };
                    const put = async (what) => {
                        const use = await kept('use');
                        now = await call(left, 'correctActuals', {
                            ...at(now),
                            evidenceId: use.id,
                            evidenceRevision: use.revision,
                            reason: 'Recorded wrongly',
                            ...what,
                        });
                        strict_1.default.ok(now.state, `actual times were not put right: ${now.refused}`);
                    };
                    const cents = async () => {
                        const [use, down] = [await kept('use'), await kept('pause')];
                        const length = (e) => e.until.valueOf() - e.from.valueOf();
                        return Math.round((length(use) - length(down)) / 86_400_000) * 30;
                    };
                    await put({ start: day(0, '16:00') });
                    if (resumed) {
                        await put({ takeBack: true });
                        strict_1.default.equal((await kept('pause')).until?.toISOString(), new Date(day(9)).toISOString(), 'down time somebody ended goes on again');
                        return;
                    }
                    await time(day(10));
                    // Another time of the return first: a day earlier, a day later.
                    await put({ end: day(8) });
                    strict_1.default.equal(await cents(), 210);
                    await put({ end: day(9) });
                    await put({ start: day(0) });
                    await put({ takeBack: true });
                    strict_1.default.equal((await kept('pause')).until, null, 'down time stays ended by a return that was taken back after the hand-over was corrected');
                    await time(day(12));
                    now = await call(left, 'return', at(now));
                    strict_1.default.equal(await cents(), 210);
                };
                await corrected([87, 73], false);
                await corrected([82, 71], true);
            });
            await t.test('HIRE-CORRECT-1: a return is as old as the return and a hand-over as old as the hand-over, whatever came before or after', async () => {
                await time('2030-02-11T15:00Z');
                const held = await call(left, 'holdTracked', hold(86, 72, {
                    kind: 'time',
                    start: '2030-02-11T10:00',
                    end: '2030-02-25T10:00',
                }));
                const agreed = await call(left, 'confirm', terms(86, held));
                await time('2030-02-11T17:00Z');
                const out = await call(left, 'start', terms(86, agreed));
                // 95 days later, and the role corrects 90 days back.
                await time('2030-05-17T17:00Z');
                let now = await call(left, 'return', terms(86, out));
                await time('2030-05-20T17:00Z');
                const put = async (what) => {
                    const { rows } = await admin.query(`SELECT evidence_id AS id,revision FROM platform.booking_use_revisions
                WHERE booking_id=$1 AND evidence_kind='use' ORDER BY revision DESC LIMIT 1`, [held.bookingId]);
                    const done = await call(left, 'correctActuals', {
                        ...terms(86, now),
                        evidenceId: rows[0].id,
                        evidenceRevision: rows[0].revision,
                        reason: 'Written down wrongly',
                        ...what,
                    });
                    if (!done.refused)
                        now = done;
                    return done.refused ?? done.state;
                };
                strict_1.default.equal(await put({ start: '2030-02-11T18:00Z' }), 'booking.effectiveTimeOutsideBound');
                const moved = await put({ end: '2030-05-18T17:00Z' });
                strict_1.default.equal(moved, 'returned', `a return of three days ago was measured by the hand-over: ${moved}`);
                strict_1.default.equal(await put({ takeBack: true }), 'inUse');
                strict_1.default.equal(await put({ takeBack: true }), 'booking.effectiveTimeOutsideBound');
            });
            await t.test('usage and fence require each read permission in the stored owner company', async () => {
                for (const granted of ['visit', 'usage']) {
                    await left.query("SELECT set_config('north_star.principal_id',$1,false)", [fixtureId(granted + '-only')]);
                    try {
                        const checks = await Promise.allSettled([
                            read(80),
                            (0, booking_owner_usage_js_1.bookingOwnerCursorFence)(left, release, activeFence, [
                                {
                                    queryId: 'example.booking:query.usage',
                                    recordId: owner(80),
                                },
                            ]),
                        ]);
                        strict_1.default.deepEqual(checks.map((check) => check.status === 'rejected'
                            ? check.reason.message
                            : 'admitted'), ['booking.endpointUnavailable', 'booking.endpointUnavailable'], 'usage and fence admitted a single company-scoped permission: ' +
                            granted);
                    }
                    finally {
                        await left.query("SELECT set_config('north_star.principal_id',$1,false)", [principal]);
                    }
                }
            });
            await t.test('a swap refuses a replacement from another company in the same tenant', async () => {
                await time('2030-02-11T15:00Z');
                const held = await call(left, 'holdTracked', hold(78, 51, window('10:00', '11:00')));
                const confirmed = await call(left, 'confirm', terms(78, held));
                await time('2030-02-11T17:00Z');
                const started = await call(left, 'start', terms(78, confirmed));
                strict_1.default.equal(started.state, 'inUse');
                await left.query("SELECT set_config('north_star.principal_id',$1,false)", [fixtureId('ordinary')]);
                try {
                    await strict_1.default.rejects(call(left, 'swap', { ...terms(78, started), replacementResourceId: resource(52) }, undefined, 'unit', fixtureId('ordinary')), /booking.endpointUnavailable/u, 'cross-company replacement was admitted');
                    const allowed = await call(left, 'swap', { ...terms(78, started), replacementResourceId: resource(53) }, undefined, 'unit', fixtureId('ordinary'));
                    strict_1.default.equal(allowed.state, 'inUse');
                }
                finally {
                    await left.query("SELECT set_config('north_star.principal_id',$1,false)", [principal]);
                }
            });
            await t.test('the consuming transaction fences a zero cursor through the first booking commit', async () => {
                await time('2030-02-11T15:00Z');
                const owners = [
                    { queryId: 'example.booking:query.usage', recordId: owner(49) },
                ];
                const fence = () => (0, booking_owner_usage_js_1.bookingOwnerCursorFence)(left, release, activeFence, owners);
                let first;
                await left.query('BEGIN');
                try {
                    strict_1.default.equal((await fence()).owners[0].cursor, '0');
                    const writer = call(right, 'hold', hold(49, 32, window('12:00', '13:00')));
                    void writer.catch(() => undefined);
                    await waitForRight();
                    strict_1.default.equal((await fence()).owners[0].cursor, '0');
                    await left.query('COMMIT');
                    first = await writer;
                    strict_1.default.equal(first.state, 'hold');
                }
                finally {
                    await left.query('ROLLBACK');
                }
                await left.query('BEGIN');
                try {
                    strict_1.default.equal((await fence()).owners[0].cursor, '1');
                    const writer = call(right, 'cancel', terms(49, first));
                    void writer.catch(() => undefined);
                    await waitForRight();
                    await left.query('COMMIT');
                    strict_1.default.equal((await writer).state, 'cancelled');
                }
                finally {
                    await left.query('ROLLBACK');
                }
                strict_1.default.equal((await fence()).owners[0].cursor, '2');
            });
            await t.test('manual no-show requires the scheduled start and releases only unstarted work', async () => {
                await time('2030-02-11T15:00Z');
                const h = await call(left, 'hold', hold(51, 33, window('12:00', '14:00')));
                const c = await call(left, 'confirm', terms(51, h));
                strict_1.default.equal((await call(left, 'noShow', terms(51, c))).refused, 'booking.invalidState');
                await time('2030-02-11T19:00Z');
                strict_1.default.equal((await call(left, 'noShow', terms(51, c))).state, 'noShow');
                const replacement = await call(right, 'hold', hold(52, 33, window('12:30', '13:30')));
                strict_1.default.equal(replacement.state, 'hold');
            });
            await t.test('onboarding admits documented overdue possession once under its stable source key', async () => {
                await time('2030-02-11T20:00Z');
                const args = {
                    ...hold(54, 35, window('08:00', '09:00')),
                    sourceKey: 'legacy-238',
                    evidence: 'signed equipment register',
                    state: 'inUse',
                    earliestEvidenceAt: '2030-02-11T14:00Z',
                    actuals: [
                        {
                            kind: 'use',
                            start: '2030-02-11T15:00Z',
                            end: null,
                            quantity: '1',
                        },
                    ],
                };
                const imported = await call(left, 'recordExisting', args);
                strict_1.default.equal(imported.state, 'inUse');
                strict_1.default.equal((await call(left, 'recordExisting', args)).invocationId, imported.invocationId);
                strict_1.default.equal((await call(left, 'recordExisting', {
                    ...args,
                    evidence: 'different source',
                })).refused, 'booking.sourceConflict');
                strict_1.default.equal((await call(right, 'hold', hold(55, 35, window('14:00', '15:00'))))
                    .refused, 'booking.capacityTaken');
                const returned = await call(left, 'return', terms(54, imported));
                strict_1.default.equal(returned.state, 'returned');
                strict_1.default.equal((await call(right, 'hold', hold(55, 35, window('14:00', '15:00'))))
                    .state, 'hold');
                strict_1.default.equal((await call(left, 'recordExisting', {
                    ...args,
                    recordId: owner(56),
                    resourceId: resource(36),
                    sourceKey: 'before review',
                    earliestEvidenceAt: '2030-02-11T16:00Z',
                })).refused, 'booking.invalidImport');
            });
            await t.test('kit hold, confirm, cancel and expiry change every member and advance both owners once', async () => {
                await time('2030-02-11T14:00Z');
                const action = (v) => 'example.booking:operation.' + v + '_unit';
                const member = (n, asset) => ({
                    ...hold(n, asset, window('12:00', '14:00')),
                    operationId: action('hold'),
                });
                const args = {
                    recordId: owner(61),
                    expectedOwnerRevision: 1,
                    members: [member(61, 41), member(63, 42)],
                };
                const key = (0, node_crypto_1.randomUUID)();
                const first = await call(left, 'kitHold', args, key);
                strict_1.default.equal(first.state, 'hold', JSON.stringify(first));
                const facts = async (group) => (await admin.query('SELECT booking_id,record_id,state,revision,cursor_value,deadline FROM platform.booking_commitments JOIN platform.booking_owner_cursors USING(owner_key) WHERE group_id=$1 ORDER BY record_id', [group])).rows;
                const held = await facts(first.groupId);
                strict_1.default.equal(held.length, 2);
                strict_1.default.equal(held[0].deadline.getTime(), held[1].deadline.getTime());
                strict_1.default.deepEqual(held.map((f) => [f.state, f.revision, f.cursor_value]), [
                    ['hold', 1, '1'],
                    ['hold', 1, '1'],
                ]);
                const change = (v, rev) => ({
                    recordId: owner(61),
                    expectedOwnerRevision: 1,
                    groupId: first.groupId,
                    members: held.map((f) => ({
                        operationId: action(v),
                        recordId: f.record_id,
                        expectedOwnerRevision: 1,
                        bookingId: f.booking_id,
                        bookingRevision: rev,
                    })),
                });
                const stale = change('confirm', 1);
                stale.members[1].bookingRevision = 7;
                strict_1.default.equal((await call(left, 'kitConfirm', stale)).refused, 'booking.staleRevision');
                strict_1.default.deepEqual(await facts(first.groupId), held);
                const confirmed = await call(right, 'kitConfirm', change('confirm', 1));
                strict_1.default.equal(confirmed.state, 'confirmed');
                const outbox = await admin.query("SELECT payload->'owners'->'value' AS owners FROM platform.trust_domain_events WHERE domain_event_id=$1", [confirmed.domainEventId]);
                strict_1.default.deepEqual(outbox.rows[0].owners.map((o) => [
                    o.ownerRef.recordId,
                    o.previousCursor,
                    o.cursor,
                    o.bookings,
                ]).sort(), held
                    .map((f) => [
                    f.record_id,
                    '1',
                    '2',
                    [{ bookingId: f.booking_id, revision: 2 }],
                ])
                    .sort());
                strict_1.default.deepEqual((await facts(first.groupId)).map((f) => [
                    f.revision,
                    f.cursor_value,
                ]), [
                    [2, '2'],
                    [2, '2'],
                ]);
                strict_1.default.deepEqual(await call(left, 'kitHold', args, key), first);
                strict_1.default.equal((await call(left, 'kitCancel', change('cancel', 2))).state, 'cancelled');
                const groupChanges = await admin.query("SELECT receipt_id,count(DISTINCT owner_key)::integer AS owners FROM platform.booking_history WHERE after_fact->>'group_id'=$1 GROUP BY receipt_id", [first.groupId]);
                strict_1.default.deepEqual(groupChanges.rows.map((x) => x.owners), [2, 2, 2]);
                const expired = await call(left, 'kitHold', args);
                strict_1.default.equal(expired.state, 'hold');
                await time(expired.deadline);
                await admin.query("SELECT north_star_internal.booking_expire_kit($1,$2,$3,$4::timestamptz - interval '1 second')", [tenant, environment, expired.groupId, expired.deadline]);
                strict_1.default.deepEqual((await facts(expired.groupId)).map((f) => f.state), ['hold', 'hold']);
                // The first diary swept has an earlier floor than the other member.
                const laterFloor = new Date(Date.parse(expired.deadline) + 1000);
                await admin.query(`UPDATE platform.booking_resources SET decision_floor=$2 WHERE resource_key=(
            SELECT resource_key FROM platform.booking_commitments WHERE group_id=$1 ORDER BY resource_key DESC LIMIT 1)`, [expired.groupId, laterFloor]);
                await admin.query('SELECT platform.booking_sweep_due(100)');
                strict_1.default.deepEqual((await facts(expired.groupId)).map((f) => [
                    f.state,
                    f.revision,
                    f.cursor_value,
                ]), [
                    ['cancelled', 2, '5'],
                    ['cancelled', 2, '5'],
                ]);
                const floors = await admin.query(`SELECT decision_floor FROM platform.booking_resources
            JOIN platform.booking_commitments USING(resource_key) WHERE group_id=$1`, [expired.groupId]);
                strict_1.default.deepEqual(floors.rows.map((row) => row.decision_floor), [laterFloor, laterFloor]);
                await strict_1.default.rejects(call(left, 'kitHold', {
                    ...args,
                    members: [member(61, 41), member(64, 42)],
                }), /booking.endpointUnavailable/u);
            });
            await t.test('opposing swaps and return versus reschedule serialize on the actual diaries', async () => {
                await time('2030-02-11T14:00Z');
                const book = async (n, asset, start, end) => {
                    const h = await call(left, 'holdTracked', hold(n, asset, window(start, end)));
                    return call(left, 'confirm', terms(n, h));
                };
                const a = await book(65, 43, '10:00', '12:00');
                const b = await book(66, 44, '13:00', '15:00');
                const [x, y] = await race(() => call(left, 'swap', {
                    ...terms(65, a),
                    replacementResourceId: resource(44),
                }), () => call(right, 'swap', {
                    ...terms(66, b),
                    replacementResourceId: resource(43),
                }));
                strict_1.default.deepEqual([x.bookingId, x.revision, y.bookingId, y.revision], [a.bookingId, 3, b.bookingId, 3]);
                const latter = await book(67, 44, '13:00', '15:00');
                await time('2030-02-11T17:00Z');
                const started = await call(left, 'start', terms(65, x));
                await time('2030-02-11T17:30Z');
                const [returned, moved] = await race(() => call(left, 'return', terms(65, started)), () => call(right, 'changeInterval', {
                    ...terms(67, latter),
                    interval: window('10:45', '13:00'),
                }));
                strict_1.default.deepEqual([returned.state, moved.state], ['returned', 'confirmed']);
                const spans = await admin.query('SELECT lower(occupied_interval) AS start,upper(occupied_interval) AS finish,upper(agreed_interval) AS agreed FROM platform.booking_commitments WHERE booking_id=$1', [x.bookingId]);
                strict_1.default.deepEqual([
                    spans.rows[0].finish.toISOString(),
                    spans.rows[0].agreed.toISOString(),
                ], ['2030-02-11T17:30:00.000Z', '2030-02-11T19:00:00.000Z']);
            });
            await t.test('a backdated start checks historical scheduled occupation from before its own live claim', async () => {
                await time('2030-02-11T14:00Z');
                const appointment = await call(left, 'hold', hold(68, 45, window('09:00', '10:00')));
                const confirmed = await call(left, 'confirm', terms(68, appointment));
                strict_1.default.equal(confirmed.state, 'confirmed');
                await time('2030-02-11T18:00Z');
                const today = {
                    kind: 'date',
                    start: '2030-02-11',
                    end: '2030-02-12',
                };
                const h = await call(left, 'holdTracked', hold(69, 45, today));
                const tracked = await call(left, 'confirm', terms(69, h));
                const backdate = {
                    ...terms(69, tracked),
                    effectiveAt: '2030-02-11T16:30:00Z',
                    reason: 'handover reported later',
                };
                strict_1.default.equal((await call(right, 'start', backdate)).refused, 'booking.historicalOverlap', 'a hand-over was dated back into the hours of another booking');
                strict_1.default.equal((await call(right, 'start', {
                    ...backdate,
                    effectiveAt: '2030-02-11T17:00:00Z',
                })).state, 'inUse');
            });
            await t.test('a late start refuses a completed scheduled appointment in the gap after a timed no-show', async () => {
                await time('2030-02-11T15:00Z');
                const rental = await call(left, 'holdTracked', hold(75, 50, window('10:00', '11:00')));
                const confirmed = await call(left, 'confirm', terms(75, rental));
                strict_1.default.equal(confirmed.state, 'confirmed');
                const state = async (booking) => (await admin.query('SELECT state,revision FROM platform.booking_commitments WHERE booking_id=$1', [booking.bookingId])).rows[0];
                await time('2030-02-11T18:00Z');
                await admin.query('SELECT platform.booking_sweep_due(128)');
                strict_1.default.deepEqual(await state(rental), {
                    state: 'noShow',
                    revision: 3,
                });
                await time('2030-02-11T18:05Z');
                const visit = await call(left, 'hold', hold(77, 50, window('11:30', '12:00')));
                strict_1.default.equal((await call(left, 'confirm', terms(77, visit))).state, 'confirmed');
                await time('2030-02-11T19:00Z');
                await admin.query('SELECT platform.booking_sweep_due(128)');
                strict_1.default.deepEqual(await state(visit), {
                    state: 'completed',
                    revision: 3,
                });
                await time('2030-02-11T19:15Z');
                const late = await call(left, 'start', {
                    ...terms(75, confirmed),
                    expectedRevision: 3,
                    effectiveAt: '2030-02-11T17:30Z',
                    reason: 'late handover report',
                });
                strict_1.default.equal(late.refused, 'booking.capacityTaken', JSON.stringify(late));
                strict_1.default.deepEqual(await state(rental), {
                    state: 'noShow',
                    revision: 3,
                });
            });
            await t.test('only an endpoint change maps to a try-again refusal and the request can be replayed', async () => {
                await time('2030-02-11T15:00Z');
                const input = hold(84, 54, window('14:00', '15:00'));
                const key = (0, node_crypto_1.randomUUID)();
                await admin.query(`CREATE FUNCTION public.interrupt_booking_registration() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION '%', TG_ARGV[0] USING ERRCODE='40001'; END $$`);
                for (const message of [
                    'booking.endpointChanged',
                    'unrelated serialization failure',
                ]) {
                    await admin.query(`CREATE TRIGGER interrupt_registration AFTER INSERT ON platform.booking_resources
              FOR EACH ROW EXECUTE FUNCTION public.interrupt_booking_registration('${message}')`);
                    try {
                        if (message === 'booking.endpointChanged') {
                            strict_1.default.deepEqual(await call(left, 'hold', input, key), {
                                refused: 'booking.tryAgain',
                            });
                        }
                        else {
                            await strict_1.default.rejects(call(left, 'hold', input, key), {
                                code: '40001',
                                message,
                            });
                        }
                    }
                    finally {
                        await admin.query('DROP TRIGGER interrupt_registration ON platform.booking_resources');
                    }
                }
                strict_1.default.equal((await call(left, 'hold', input, key)).state, 'hold');
            });
            await t.test('a timed tracked absence recovers at its effective start only while the handover still fits', async () => {
                await time('2030-02-11T14:00Z');
                async function confirmed(n, asset, interval) {
                    const h = await call(left, 'holdTracked', hold(n, asset, interval));
                    return call(left, 'confirm', terms(n, h));
                }
                const missed = await confirmed(70, 46, window('10:00', '11:00'));
                const taken = await confirmed(71, 47, window('10:00', '11:00'));
                // The following claim starts exactly at the decision, after the historical window.
                const next = await confirmed(72, 47, window('11:15', '13:00'));
                await time('2030-02-11T18:15Z');
                await admin.query('SELECT platform.booking_sweep_due(128)');
                const late = (n, b) => ({
                    ...terms(n, b),
                    expectedRevision: b.revision + 1,
                    effectiveAt: '2030-02-11T17:15:00Z',
                    reason: 'recorded after handover',
                });
                strict_1.default.equal((await call(left, 'start', late(70, missed))).state, 'inUse');
                strict_1.default.equal((await call(right, 'start', late(71, taken))).refused, 'booking.capacityTaken');
                strict_1.default.equal((await call(right, 'start', terms(72, next))).state, 'inUse');
            });
            await t.test('fencing fresh owners acquires their identity rows in the same entity and record order as kit writers', async () => {
                await admin.query(`
          CREATE TABLE public.booking_observed_owner_order (sequence bigint GENERATED ALWAYS AS IDENTITY,entity_id text,record_id uuid);
          CREATE FUNCTION public.observe_booking_owner_order() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN INSERT INTO public.booking_observed_owner_order(entity_id,record_id) VALUES(NEW.entity_id,NEW.record_id); RETURN NEW; END $$;
          CREATE TRIGGER observe_identity AFTER INSERT ON platform.booking_owner_cursors FOR EACH ROW EXECUTE FUNCTION public.observe_booking_owner_order()`);
                const [first, last] = [owner(74), owner(76)].sort();
                const result = await (0, booking_owner_usage_js_1.bookingOwnerCursorFence)(left, release, activeFence, [
                    { queryId: 'example.booking:query.usage', recordId: first },
                    {
                        queryId: 'example.booking:query.account_usage',
                        recordId: last,
                    },
                ]);
                strict_1.default.deepEqual(result.owners.map((o) => o.cursor), ['0', '0']);
                const order = await admin.query('SELECT entity_id FROM public.booking_observed_owner_order ORDER BY sequence');
                strict_1.default.deepEqual(order.rows.map((row) => row.entity_id), ['example.booking:entity.account', 'example.booking:entity.visit']);
                await time('2030-02-11T15:00Z');
                const members = [85, 89].map((n, i) => ({
                    ...hold(n, 55 + i, window('13:00', '14:00')),
                    recordId: i === 0 ? owner(n) : owner(n).toUpperCase(),
                    operationId: 'example.booking:operation.hold_unit',
                }));
                strict_1.default.equal((await call(left, 'kitHold', {
                    recordId: owner(85),
                    expectedOwnerRevision: 1,
                    members,
                })).state, 'hold');
                const kitOrder = await admin.query('SELECT record_id FROM public.booking_observed_owner_order WHERE record_id=ANY($1) ORDER BY sequence', [[owner(85), owner(89)]]);
                strict_1.default.deepEqual(kitOrder.rows.map((row) => row.record_id), [owner(85), owner(89)]);
            });
            await t.test('a Billing review consumes the actual projected leg and fences its observed owner cursor', async () => {
                const day = '2025-02-11';
                await time(day + 'T15:00Z');
                const held = await call(left, 'holdTracked', hold(90, 75, {
                    kind: 'time',
                    start: day + 'T10:00',
                    end: day + 'T11:00',
                }));
                const confirmed = await call(left, 'confirm', terms(90, held));
                await time(day + 'T17:00Z');
                const started = await call(left, 'start', terms(90, confirmed));
                strict_1.default.equal(started.state, 'inUse');
                await time(day + 'T18:00Z');
                const returned = await call(left, 'return', terms(90, started));
                strict_1.default.equal(returned.state, 'returned');
                const queryId = 'example.booking:query.usage';
                const source = {
                    entityId: 'example.booking:entity.visit',
                    recordId: owner(90),
                    companyId: fixtureId('company0'),
                };
                const snapshot = await left.query('SELECT platform.booking_owner_usage($1,$2,$3,$4,$5,$6,NULL,NULL,64) AS usage', [
                    release,
                    activeFence,
                    queryId,
                    source.recordId,
                    day + 'T17:00Z',
                    day + 'T18:00Z',
                ]);
                const usage = (0, service_use_js_1.serviceUseCoverage)({
                    snapshot: (0, booking_js_1.bookingServiceUse)(snapshot.rows[0].usage),
                    subjectId: 'example.booking:slot.visit',
                    owner: source,
                }, 'each', day + 'T18:00Z');
                const fenceBillingBookingOwners = (0, service_use_fence_js_1.serviceUseFence)(booking_js_1.BOOKING_USAGE_BINDING);
                strict_1.default.deepEqual(usage.bands[0]?.intervals.map((i) => [i.start, i.end]), [[day + 'T17:00:00.000Z', day + 'T18:00:00.000Z']]);
                strict_1.default.equal(usage.cursor, '4');
                const observed = { ...source, queryId, cursor: usage.cursor };
                await fenceBillingBookingOwners(left, release, activeFence, [
                    observed,
                ]);
                await strict_1.default.rejects(fenceBillingBookingOwners(left, release, activeFence, [
                    { ...observed, cursor: '3' },
                ]), /Stale service-use cursor/);
            });
        }
        finally {
            issuer.release();
            left.release();
            right.release();
            admin.release();
        }
    });
});
