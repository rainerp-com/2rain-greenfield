"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-166 (estimate 20 s)
// BOOKING-2: the availability read over the BOOKING-1 writer fixture. Every
// claim is made through the real writer; the read is the released routine.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const fixtureId = (label) => (0, node_crypto_1.createHash)('md5')
    .update(label)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
const tenant = fixtureId('tenant'), environment = fixtureId('env'), principal = fixtureId('staff'), release = fixtureId('release');
const owner = (n) => fixtureId('owner' + String(n));
const resource = (n) => fixtureId('resource' + String(n));
const company0 = fixtureId('company0');
const local = (time, day = '11') => ({
    kind: 'time',
    start: `2030-02-${day}T` + time.slice(0, 5),
    end: `2030-02-${day}T` + time.slice(6),
});
const hold = (n, r, time, quantity = '1') => ({
    recordId: owner(n),
    expectedOwnerRevision: 1,
    resourceId: resource(r),
    expectedRevision: 0,
    quantity,
    interval: local(time),
});
// 09:00-11:00 America/Denver on 2030-02-11.
const MORNING = ['2030-02-11T16:00:00Z', '2030-02-11T18:00:00Z'];
(0, node_test_1.default)('booking availability', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('booking-availability', async ({ pool }) => {
        const admin = await pool.connect(), left = await pool.connect(), reader = await pool.connect(), issuer = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            await admin.query(await (0, promises_1.readFile)('test/fixtures/booking-commitments.sql', 'utf8'));
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
                tenantId: tenant,
                timeZone: 'America/Denver',
                boundary: '08:00',
            });
            // A company0-owned bookable record beside company1's resource 52.
            await admin.query('UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=$2', [company0, resource(53)]);
            await issuer.query('SET ROLE north_star_approval_issuer');
            const policy = 'northstar.current-policy/' +
                String((await admin.query('SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1', [tenant])).rows[0].policy_version);
            const requests = new Map();
            const as = async (client, who) => {
                const requestId = (0, node_crypto_1.randomUUID)();
                requests.set(client, requestId);
                await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)", [tenant, environment, who, requestId]);
            };
            for (const client of [left, reader]) {
                await client.query('SET ROLE north_star_runtime');
                await as(client, principal);
            }
            const call = async (verb, args, kind = 'unit') => {
                const action = 'example.booking:operation.' + verb.toLowerCase() + '_' + kind;
                const key = (0, node_crypto_1.randomUUID)();
                let grantId = null;
                if (!['hold', 'holdTracked'].includes(verb)) {
                    grantId = (0, node_crypto_1.randomUUID)();
                    await issuer.query('SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10)', [
                        grantId,
                        tenant,
                        environment,
                        principal,
                        release,
                        1,
                        action,
                        key,
                        args,
                        'UI',
                    ]);
                }
                const { rows } = await left.query('SELECT platform.booking_apply($1,$6,$2,$3,$4,$5) AS result', [
                    release,
                    action,
                    key,
                    args,
                    {
                        executionPrincipal: { kind: 'HUMAN', principalId: principal },
                        requestId: requests.get(left),
                        channel: 'UI',
                        policyVersion: policy,
                        approvalGrantId: grantId,
                    },
                    1,
                ]);
                const result = rows[0].result;
                strict_1.default.ok(!result.refused, result.refused);
                return result;
            };
            const terms = (n, b) => ({
                recordId: owner(n),
                expectedOwnerRevision: 1,
                bookingId: b.bookingId,
                expectedRevision: b.revision,
            });
            const time = (instant) => admin.query('UPDATE public.booking_test_clock SET instant=$1', [
                instant,
            ]);
            const available = async (ids, window = MORNING, quantity = null, client = left) => (await client.query('SELECT platform.booking_availability($1,$2,$3,$4::uuid[],$5,$6,$7) AS a', [
                release,
                1,
                'example.booking:query.availability',
                ids.map(resource),
                window[0],
                window[1],
                quantity,
            ])).rows[0].a;
            const only = async (n, window) => (await available([n], window)).resources[0];
            await t.test('a pool of three with two committed in the window returns one, and a hold counts as taken', async () => {
                await call('setCapacity', {
                    recordId: resource(60),
                    expectedOwnerRevision: 1,
                    resourceId: resource(60),
                    quantity: '3',
                    reason: 'three units',
                    expectedRevision: 0,
                }, 'pool');
                strict_1.default.equal((await only(60)).available, '3.00', 'the pool ignored its dated capacity');
                for (const n of [10, 12])
                    await call('confirm', terms(n, await call('hold', hold(n, 60, '09:00-11:00'), 'pool')), 'pool');
                const pool = (await available([60], MORNING, '1')).resources[0];
                strict_1.default.equal(pool.kind, 'pool');
                strict_1.default.equal(pool.available, '1.00', 'the pool reported committed units as free');
                strict_1.default.equal(pool.fits, true);
                strict_1.default.equal((await available([60], MORNING, '2')).resources[0].fits, false);
                // An unconfirmed hold on the second hour is taken for that hour only.
                const held = await call('hold', hold(14, 60, '10:00-11:00'), 'pool');
                const partly = await only(60);
                strict_1.default.equal(partly.available, '0.00', 'a live hold was read as free');
                strict_1.default.deepEqual(partly.segments.map((s) => s.remaining), ['1.00', '0.00']);
                strict_1.default.equal(partly.segments[1].start, '2030-02-11T17:00:00+00:00');
                await call('cancel', terms(14, held), 'pool');
                strict_1.default.equal((await only(60)).available, '1.00', 'a cancelled hold still took capacity');
            });
            await t.test('of three units with two committed, only the third is free, and a cancelled commitment frees its unit', async () => {
                // A claim outside the window registers the third unit and blocks nothing.
                await call('hold', hold(24, 63, '13:00-14:00'));
                const committed = [];
                for (const [n, r] of [
                    [20, 61],
                    [22, 62],
                ])
                    committed.push(await call('confirm', terms(n, await call('hold', hold(n, r, '09:00-11:00')))));
                const answer = await available([61, 62, 63]);
                strict_1.default.deepEqual(answer.resources.filter((r) => r.fits).map((r) => r.recordId), [resource(63)]);
                strict_1.default.deepEqual(answer.resources.map((r) => r.recordId), [61, 62, 63].map(resource).sort());
                // An adjacent window is free: [start, end) leaves 11:00 open.
                strict_1.default.equal((await only(61, ['2030-02-11T18:00:00Z', '2030-02-11T19:00:00Z']))
                    .fits, true);
                await call('cancel', terms(22, committed[1]));
                strict_1.default.equal((await only(62)).fits, true, 'a cancelled commitment still took its unit');
            });
            await t.test('two companies in one tenant: the answer is anonymous and another company cannot read it', async () => {
                // company0's owner books company0's resource.
                const booked = await call('hold', hold(2, 53, '09:00-11:00'));
                const answer = await available([53]);
                strict_1.default.equal(answer.resources[0].fits, false, 'a held company record was read as free');
                const text = JSON.stringify(answer);
                for (const secret of [booked.bookingId, owner(2), company0])
                    strict_1.default.equal(text.includes(secret), false, 'the answer leaked ' + secret);
                // A company0 dispatcher sees the same busy answer.
                await as(reader, fixtureId('ordinary'));
                strict_1.default.equal((await available([53], MORNING, null, reader)).resources[0].fits, false);
                // It holds the resource read tenant-wide but availability only in company0.
                await strict_1.default.rejects(available([52], MORNING, null, reader), /booking\.endpointUnavailable/, 'a company0 reader saw company1 availability');
                // A company1-only reader is refused company0's record, alone or among its own.
                await as(reader, fixtureId('scoped'));
                // Its own never-booked record: one type declares unit and pool, so
                // an unregistered record errs toward busy.
                const own = (await available([52], MORNING, null, reader))
                    .resources[0];
                strict_1.default.deepEqual([own.kind, own.available, own.fits], [null, '0', false]);
                await strict_1.default.rejects(available([53], MORNING, null, reader), /booking\.endpointUnavailable/, 'a company1 reader saw company0 availability');
                await strict_1.default.rejects(available([52, 53], MORNING, null, reader), /booking\.endpointUnavailable/);
                // A reader holding neither read is refused.
                await as(reader, fixtureId('archiver'));
                await strict_1.default.rejects(available([53], MORNING, null, reader), /booking\.endpointUnavailable/);
                await as(reader, principal);
            });
            await t.test('a hold expires at its deadline even before the sweeper runs', async () => {
                const held = await call('hold', hold(30, 66, '09:00-11:00'));
                const deadline = new Date(held.deadline);
                await time(new Date(deadline.getTime() - 1).toISOString());
                strict_1.default.equal((await only(66)).fits, false, 'a live hold before its deadline was read as free');
                await time(deadline.toISOString());
                strict_1.default.equal((await only(66)).fits, true, 'a hold at its deadline was still read as taken');
                strict_1.default.equal((await available([66])).asOf, '2030-02-10T18:15:00+00:00');
            });
            await t.test('overdue possession stays taken after its planned end', async () => {
                await time('2030-02-11T15:00Z');
                const held = await call('holdTracked', hold(40, 64, '10:00-11:00'));
                const confirmed = await call('confirm', terms(40, held));
                await time('2030-02-11T17:00Z');
                strict_1.default.equal((await call('start', terms(40, confirmed))).state, 'inUse');
                await time('2030-02-11T18:30Z');
                const later = await only(64, [
                    '2030-02-11T19:00:00Z',
                    '2030-02-11T20:00:00Z',
                ]);
                strict_1.default.equal(later.fits, false, 'an overdue unit was read as free');
                strict_1.default.equal(later.available, '0');
            });
            await t.test('the read refuses an unbounded or malformed request', async () => {
                await strict_1.default.rejects(available([61], ['2030-02-11T18:00:00Z', '2030-02-11T18:00:00Z']), /booking\.invalidAvailabilityWindow/);
                await strict_1.default.rejects(available([61], ['2030-01-01T00:00:00Z', '2031-03-01T00:00:00Z']), /booking\.invalidAvailabilityWindow/);
                await strict_1.default.rejects(available([61, 61]), /booking\.invalidAvailabilityWindow/);
                await strict_1.default.rejects(left.query('SELECT platform.booking_availability($1,$2,$3,$4::uuid[],$5,$6,NULL)', [
                    release,
                    1,
                    'example.booking:query.usage',
                    [resource(61)],
                    ...MORNING,
                ]), /booking\.endpointUnavailable/);
            });
        }
        finally {
            issuer.release();
            reader.release();
            left.release();
            admin.release();
        }
    });
});
