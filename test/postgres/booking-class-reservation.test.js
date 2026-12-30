"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-523 (estimate 214 s)
// G19-CLASS-RESERVATION: reserve N places of a class now, name the units later. Every
// claim, pin, membership edit and outage goes through the released writer
// (platform.booking_apply); every read is the released availability routine.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const booking_capability_executor_js_1 = require("../../packages/postgres-provider/src/booking-capability-executor.js");
const fixtureId = (label) => (0, node_crypto_1.createHash)('md5')
    .update(label)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
const tenant = fixtureId('tenant'), environment = fixtureId('env'), staff = fixtureId('staff'), release = fixtureId('release');
const owner = (n) => fixtureId('owner' + String(n));
const resource = (n) => fixtureId('resource' + String(n));
const company0 = fixtureId('company0'), company1 = fixtureId('company1');
// Local America/Denver wall time on 2030-02-<day>.
const local = (time, day = '12') => ({
    kind: 'time',
    start: `2030-02-${day}T` + time.slice(0, 5),
    end: `2030-02-${day}T` + time.slice(6),
});
const utc = (time, day = '12') => [
    `2030-02-${day}T${String(Number(time.slice(0, 2)) + 7).padStart(2, '0')}:${time.slice(3, 5)}Z`,
    `2030-02-${day}T${String(Number(time.slice(6, 8)) + 7).padStart(2, '0')}:${time.slice(9, 11)}Z`,
];
const classEligibilityWait = 'eligibility locks unnamed member attributes during class admission';
const namedEligibility = 'eligibility rechecks a waiting hold against the committed candidate';
const scopedEligibility = 'eligibility reads require the work grant in its own company';
const relatedEligibility = 'eligibility offers use only live related records in the work company';
const classEligibility = 'eligibility preserves a separate candidate set for each class promise';
const statusRace = 'a hold waiting on a status write sees the committed block';
const blockedMember = 'class admission and auto-pick exclude blocked members';
const snapshotRace = 'a class holds one status snapshot across shortage allowance and admission';
const blockedConfirm = 'anonymous confirmation cannot increase the class deficiency';
const blockedWrites = 'new demand on blocked pool and class records is refused';
const blockedHandover = 'a status block prevents handover and replacement but permits release';
const blockedKit = 'a blocked kit member refuses the whole kit';
const blockedImport = 'a blocked import destination refuses planned remainder but admits elapsed possession';
const stalePick = 'automatic assignment retries a member blocked during its endpoint wait';
const blockedRead = 'availability distinguishes status blocks, named conflicts and outages';
// Each scenario runs alone on its own database, so a control's red names one test.
const run = async (only) => {
    await (0, postgres_js_1.withEphemeralPostgres)('booking-class', async ({ pool }) => {
        const admin = await pool.connect(), left = await pool.connect(), right = await pool.connect(), issuer = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            let fixture = await (0, promises_1.readFile)('test/fixtures/booking-commitments.sql', 'utf8');
            if (only === 'one declaration cannot enroll a different member entity') {
                fixture = fixture.replace("'memberEntity',target_entity", "'memberEntity',CASE WHEN verb='assignUnit' THEN owner_entity ELSE target_entity END");
            }
            if (only.startsWith('eligibility ')) {
                await admin.query(await (0, promises_1.readFile)('test/fixtures/booking-eligibility.sql', 'utf8'));
                fixture = fixture
                    .replace('    chunk :=', `    payload:=pg_temp.work_matching_payload(family,payload,${only === relatedEligibility ? 'true' : 'false'});\n    chunk :=`)
                    .replace("'minimumVersion',22", "'minimumVersion',23")
                    .replace("'north_star.operation_reader','22'", "'north_star.operation_reader','23'");
            }
            await admin.query(fixture);
            if (only.startsWith('eligibility ')) {
                await admin.query(`ALTER TABLE north_star_module.test_booking_owners ADD COLUMN required_value text DEFAULT 'east', ADD COLUMN alternate_value text;
          ALTER TABLE north_star_module.test_booking_resources ADD COLUMN offered_value text DEFAULT 'east';
          CREATE TABLE north_star_module.test_qualifications (tenant_id uuid,environment_id uuid,record_id uuid PRIMARY KEY,
            legal_entity_id uuid,candidate_id uuid,offered_value text,archived_at timestamptz);
          INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
            VALUES(md5('tenant')::uuid,md5('env')::uuid,md5('role')::uuid,'example.booking:permission.qualification','example.booking:entity.qualification')`);
            }
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
                tenantId: tenant,
                timeZone: 'America/Denver',
                boundary: '08:00',
            });
            await issuer.query('SET ROLE north_star_approval_issuer');
            const policy = 'northstar.current-policy/' +
                String((await admin.query('SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1', [tenant])).rows[0].policy_version);
            const requests = new Map();
            const as = async (client, who) => {
                const requestId = (0, node_crypto_1.randomUUID)();
                requests.set(client, requestId);
                await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)", [tenant, environment, who, requestId]);
            };
            for (const client of [left, right]) {
                await client.query('SET ROLE north_star_runtime');
                await as(client, staff);
            }
            let who = staff;
            let policyNow = policy;
            // One released command. Every verb except a hold carries an exact approval.
            const apply = async (verb, args, kind = 'class', client = left, key = (0, node_crypto_1.randomUUID)()) => {
                const action = 'example.booking:operation.' + verb.toLowerCase() + '_' + kind;
                let grantId = null;
                if (!['hold', 'holdTracked'].includes(verb)) {
                    grantId = (0, node_crypto_1.randomUUID)();
                    await issuer.query('SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10)', [
                        grantId,
                        tenant,
                        environment,
                        who,
                        release,
                        1,
                        action,
                        key,
                        args,
                        'UI',
                    ]);
                }
                const { rows } = await client.query('SELECT platform.booking_apply($1,$6,$2,$3,$4,$5) AS result', [
                    release,
                    action,
                    key,
                    args,
                    {
                        executionPrincipal: { kind: 'HUMAN', principalId: who },
                        requestId: requests.get(client),
                        channel: 'UI',
                        policyVersion: policyNow,
                        approvalGrantId: grantId,
                    },
                    1,
                ]);
                return rows[0].result;
            };
            const ok = async (verb, args, kind = 'class', client = left) => {
                const result = await apply(verb, args, kind, client);
                strict_1.default.ok(!result.refused, `${verb}: ${String(result.refused)}`);
                return result;
            };
            const hold = (n, r, time, quantity = '1') => ({
                recordId: owner(n),
                expectedOwnerRevision: 1,
                resourceId: resource(r),
                expectedRevision: 0,
                quantity,
                interval: local(time),
            });
            const terms = (n, b) => ({
                recordId: owner(n),
                expectedOwnerRevision: 1,
                bookingId: b.bookingId,
                expectedRevision: b.revision,
            });
            const assign = (n, b, unit, from) => ({
                ...terms(n, b),
                ...(unit === undefined ? {} : { resourceId: resource(unit) }),
                ...(from === undefined ? {} : { fromResourceId: resource(from) }),
                reason: 'dispatch',
            });
            const revisions = new Map();
            const member = async (verb, cls, unit) => {
                const result = await apply(verb, {
                    recordId: resource(cls),
                    expectedOwnerRevision: 1,
                    resourceId: resource(unit),
                    expectedRevision: revisions.get(cls) ?? 0,
                    reason: 'fleet change',
                });
                if (!result.refused)
                    revisions.set(cls, (revisions.get(cls) ?? 0) + 1);
                return result;
            };
            const read = async (ids, window, client = left) => (await client.query('SELECT platform.booking_availability($1,1,$2,$3::uuid[],$4,$5,NULL) AS a', [
                release,
                'example.booking:query.availability',
                ids.map(resource),
                ...window,
            ])).rows[0].a;
            const one = async (r, window) => (await read([r], window)).resources[0];
            const places = async (claim) => (await admin.query(`SELECT p.booking_id,d.record_id,p.kind,p.state FROM platform.booking_commitments p
               JOIN platform.booking_resources d USING (resource_key) WHERE p.parent_id=$1 ORDER BY p.booking_id`, [claim])).rows;
            const clock = (instant) => admin.query('UPDATE public.booking_test_clock SET instant=$1', [
                instant,
            ]);
            const MORNING = utc('09:00-11:00');
            const enroll = async (cls, ...units) => {
                for (const unit of units)
                    strict_1.default.equal((await member('addMember', cls, unit)).refused, undefined);
            };
            const confirmed = async (n, r, time, kind = 'class', tracked = false) => {
                const claim = await ok(tracked ? 'holdTracked' : 'hold', hold(n, r, time), kind);
                return ok('confirm', terms(n, claim), kind);
            };
            const outage = (n, r, time) => ({
                ...hold(n, r, time),
                reason: 'maintenance',
            });
            const refreshPolicy = async () => {
                policyNow =
                    'northstar.current-policy/' +
                        String((await admin.query('SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1', [tenant])).rows[0].policy_version);
            };
            const classInCompany = (n) => admin.query('UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=$2', [company0, resource(n)]);
            const revokeSharedDetail = () => admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE role_id=$1 AND permission_id='example.booking:permission.asset'`, [fixtureId('shared-reader')]);
            const status = (unit, state) => admin.query(`UPDATE north_star_module.test_booking_resources SET service_state=$4,revision=revision+1
         WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`, [tenant, environment, resource(unit), state]);
            const waitForBlock = async (pid, message = 'the writer never reached the expected lock') => {
                let waiting = false;
                const deadline = performance.now() + 10000;
                while (!waiting && performance.now() < deadline) {
                    waiting = (await admin.query('SELECT pg_backend_pid() = ANY(pg_blocking_pids($1)) AS waiting', [pid])).rows[0].waiting;
                    if (!waiting)
                        await new Promise((resolve) => setTimeout(resolve, 10));
                }
                strict_1.default.ok(waiting, message);
            };
            const offer = async (n, kind, units) => (await left.query('SELECT platform.booking_availability($1,1,$2,$3::uuid[],$4,$5,NULL,$6,$7) AS answer', [
                release,
                'example.booking:query.availability',
                units.map(resource),
                ...MORNING,
                'example.booking:operation.hold_' + kind,
                owner(n),
            ])).rows[0].answer.resources;
            const offered = (unit, value) => admin.query('UPDATE north_star_module.test_booking_resources SET offered_value=$2 WHERE record_id=$1', [resource(unit), value]);
            if (only === classEligibilityWait) {
                await enroll(20, 1);
                const pid = (await left.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
                await admin.query('BEGIN');
                let pending;
                try {
                    await offered(1, 'west');
                    pending = apply('hold', hold(2, 20, '09:00-11:00'));
                    void pending.catch(() => undefined);
                    await waitForBlock(pid, 'class admission bypassed the unnamed member lock');
                    await admin.query('COMMIT');
                }
                finally {
                    await admin.query('ROLLBACK');
                    await pending;
                }
                strict_1.default.equal((await pending).refused, 'booking.classCapacityTaken');
                return;
            }
            if (only === namedEligibility) {
                const pid = (await left.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
                await admin.query('BEGIN');
                let pending;
                try {
                    await offered(52, 'west');
                    pending = apply('hold', { ...hold(3, 52, '09:00-11:00'), offered_value: 'east' }, 'unit');
                    void pending.catch(() => undefined);
                    await waitForBlock(pid);
                    await admin.query('COMMIT');
                }
                finally {
                    await admin.query('ROLLBACK');
                }
                strict_1.default.equal((await pending).refused, 'booking.resourceIneligible', 'waiting writer admitted an ineligible resource');
                strict_1.default.deepEqual(await offer(3, 'unit', [52]), []);
                await admin.query('UPDATE north_star_module.test_booking_owners SET alternate_value=$2 WHERE record_id=$1', [owner(3), 'west']);
                strict_1.default.equal((await offer(3, 'unit', [52]))[0]?.fits, true);
                await ok('hold', hold(3, 52, '09:00-11:00'), 'unit');
                strict_1.default.equal((await offer(3, 'unit', [52]))[0]?.fits, false);
                return;
            }
            if (only === scopedEligibility) {
                // Give the principal both reads on the shared asset. Only the company of the owner differs.
                await admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES ($1,$2,$3,'example.booking:permission.availability','example.booking:entity.asset')`, [tenant, environment, fixtureId('shared-reader')]);
                await as(left, fixtureId('ordinary'));
                strict_1.default.equal((await offer(2, 'unit', [1]))[0]?.fits, true);
                await strict_1.default.rejects(offer(3, 'unit', [1]), /booking\.endpointUnavailable/u, 'foreign work grant was bypassed');
                await strict_1.default.rejects(read([1], MORNING), /booking\.eligibilityWorkRequired/u);
                return;
            }
            if (only === relatedEligibility) {
                await admin.query(`INSERT INTO north_star_module.test_qualifications VALUES
          ($1,$2,gen_random_uuid(),$3,$5,'east',NULL),($1,$2,gen_random_uuid(),$4,$6,'east',NULL),
          ($1,$2,gen_random_uuid(),$3,$6,'east',now())`, [tenant, environment, company0, company1, resource(1), resource(2)]);
                strict_1.default.deepEqual((await offer(2, 'unit', [1, 2])).map((x) => x.recordId), [resource(1)], 'foreign qualification leaked into offers');
                // Direct named holds admit an advisory mismatch.
                await ok('hold', hold(2, 2, '09:00-11:00'), 'unit');
                await enroll(20, 1, 2);
                const claim = await ok('hold', hold(4, 20, '09:00-11:00'));
                strict_1.default.equal((await ok('assignUnit', assign(4, claim))).unitId, resource(1));
                return;
            }
            if (only === classEligibility) {
                await offered(2, 'west');
                await admin.query('UPDATE north_star_module.test_booking_owners SET required_value=$2 WHERE record_id=$1', [owner(4), 'west']);
                await enroll(20, 1, 2, 3);
                const first = await ok('hold', hold(4, 20, '09:00-11:00'));
                strict_1.default.equal((await offer(2, 'class', [20]))[0]?.available, '2', 'other work lost its own eligible candidates');
                strict_1.default.equal((await offer(4, 'class', [20]))[0]?.freeUnits?.[0]?.free, '0', 'class offer counted an ineligible member');
                const east = await ok('hold', hold(2, 20, '09:00-11:00', '2'));
                strict_1.default.equal((await apply('assignUnit', assign(2, east, 2))).refused, 'booking.resourceIneligible');
                strict_1.default.equal((await ok('assignUnit', assign(4, first))).unitId, resource(2), 'auto-pick used an ineligible witness');
                return;
            }
            if (only === statusRace) {
                // The fixture owner issues only the physical status UPDATE. In particular
                // it holds no booking diary or policy lock that could cause a false wait.
                const pid = (await left.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
                const args = hold(3, 52, '09:00-11:00'); // owner and resource both in company1
                await admin.query('BEGIN');
                let contender;
                try {
                    strict_1.default.equal((await status(52, 'down')).rowCount, 1);
                    contender = apply('hold', args, 'unit');
                    void contender.catch(() => undefined);
                    await waitForBlock(pid);
                    await admin.query('COMMIT');
                }
                finally {
                    await admin.query('ROLLBACK');
                    await contender;
                }
                strict_1.default.equal((await contender).refused, 'booking.resourceBlocked', 'the waiting hold admitted a blocked resource');
                strict_1.default.equal((await admin.query('SELECT booking_id FROM platform.booking_commitments')).rowCount, 0);
                who = fixtureId('ordinary'); // scoped to company0; same tenant, same valid company1 endpoints
                await as(left, who);
                await strict_1.default.rejects(apply('hold', args, 'unit'), /booking\.endpointUnavailable/u);
                who = fixtureId('scoped');
                await as(left, who);
                strict_1.default.equal((await apply('hold', args, 'unit')).refused, 'booking.resourceBlocked');
                await status(52, 'ready');
                const key = (0, node_crypto_1.randomUUID)();
                const accepted = await apply('hold', args, 'unit', left, key);
                strict_1.default.equal(accepted.state, 'hold');
                await status(52, 'inspection');
                strict_1.default.deepEqual(await apply('hold', args, 'unit', left, key), accepted);
                strict_1.default.equal((await admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [accepted.bookingId])).rows[0].state, 'hold');
            }
            if (only === snapshotRace) {
                await enroll(70, 71, 72);
                for (const n of [2, 4])
                    await ok('hold', hold(n, 70, '09:00-11:00'));
                await status(72, 'down');
                // Pause the third INSERT between the two class solves. Only the ready edit
                // crosses the barrier. Neither serial order can admit three claims on two units.
                await admin.query(`CREATE FUNCTION public.pause_class_hold() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN PERFORM pg_advisory_xact_lock(810020); RETURN NEW; END $$;
          CREATE TRIGGER pause_class_hold BEFORE INSERT ON platform.booking_commitments
          FOR EACH ROW WHEN (NEW.kind='class') EXECUTE FUNCTION public.pause_class_hold()`);
                const pid = (await left.query('SELECT pg_backend_pid() AS pid'))
                    .rows[0].pid;
                await admin.query('SELECT pg_advisory_lock(810020)');
                const third = apply('hold', hold(6, 70, '09:00-11:00'));
                void third.catch(() => undefined);
                try {
                    await waitForBlock(pid);
                    await status(72, 'ready');
                }
                finally {
                    await admin.query('SELECT pg_advisory_unlock(810020)');
                }
                strict_1.default.equal((await third).refused, 'booking.classCapacityTaken', 'three overlapping promises landed on two units');
            }
            if (only === blockedConfirm) {
                await enroll(70, 71, 72);
                await confirmed(2, 70, '09:00-11:00');
                const second = await ok('hold', hold(4, 70, '09:00-11:00'));
                await status(72, 'down');
                strict_1.default.equal((await apply('confirm', terms(4, second))).refused, 'booking.classCapacityTaken', 'confirmed a promise that increased deficiency');
                await status(72, 'ready');
                await ok('confirm', terms(4, second));
            }
            if (only === blockedWrites) {
                await ok('setCapacity', {
                    recordId: resource(69),
                    resourceId: resource(69),
                    expectedOwnerRevision: 1,
                    expectedRevision: 0,
                    quantity: '5',
                    reason: 'capacity',
                }, 'pool');
                await enroll(70, 71, 72, 73);
                for (const [kind, r, n] of [
                    ['pool', 69, 2],
                    ['class', 70, 4],
                ]) {
                    let held = await ok('hold', hold(n, r, '09:00-11:00', '2'), kind);
                    await status(r, 'down');
                    strict_1.default.equal((await apply('hold', hold(8, r, '12:00-13:00'), kind)).refused, 'booking.resourceBlocked', 'new demand admitted on blocked ' + kind);
                    strict_1.default.equal((await apply('confirm', terms(n, held), kind)).refused, 'booking.resourceBlocked');
                    strict_1.default.equal((await apply('changeQuantity', { ...terms(n, held), quantity: '3' }, kind)).refused, 'booking.resourceBlocked');
                    strict_1.default.equal((await apply('changeInterval', { ...terms(n, held), interval: local('09:00-12:00') }, kind)).refused, 'booking.resourceBlocked');
                    held = await ok('changeQuantity', { ...terms(n, held), quantity: '1' }, kind);
                    held = await ok('changeInterval', { ...terms(n, held), interval: local('10:00-11:00') }, kind);
                    await ok('cancel', terms(n, held), kind);
                    await status(r, 'ready');
                }
            }
            if (only === blockedHandover) {
                const claim = await confirmed(2, 71, '09:00-11:00', 'unit', true);
                await status(71, 'down');
                await clock('2030-02-12T16:05Z');
                strict_1.default.equal((await apply('start', terms(2, claim), 'unit')).refused, 'booking.resourceBlocked', 'handed over a blocked unit');
                await status(72, 'down');
                const swap = {
                    ...terms(2, claim),
                    replacementResourceId: resource(72),
                };
                strict_1.default.equal((await apply('swap', swap, 'unit')).refused, 'booking.resourceBlocked');
                await status(72, 'ready');
                const changed = await ok('swap', swap, 'unit');
                const started = await ok('start', terms(2, changed), 'unit');
                await status(72, 'down');
                const paused = await ok('pause', { ...terms(2, started), pauseReason: 'operatorRequested' }, 'unit');
                const resumed = await ok('resume', terms(2, paused), 'unit');
                await ok('return', terms(2, resumed), 'unit');
            }
            if (only === blockedKit) {
                const members = [2, 4].map((n, i) => ({
                    ...hold(n, 71 + i, '09:00-11:00'),
                    operationId: 'example.booking:operation.hold_unit',
                }));
                const args = { recordId: owner(2), expectedOwnerRevision: 1, members };
                await status(72, 'down');
                strict_1.default.equal((await apply('kitHold', args, 'unit')).refused, 'booking.resourceBlocked', 'kit occupied a blocked member');
                strict_1.default.equal((await admin.query('SELECT booking_id FROM platform.booking_commitments')).rowCount, 0);
                await status(72, 'ready');
                const kit = await ok('kitHold', args, 'unit');
                const facts = await admin.query('SELECT booking_id,record_id FROM platform.booking_commitments JOIN platform.booking_owner_cursors USING(owner_key)');
                await status(71, 'down');
                const change = {
                    recordId: owner(2),
                    expectedOwnerRevision: 1,
                    groupId: kit.groupId,
                    members: facts.rows.map((f) => ({
                        bookingId: f.booking_id,
                        bookingRevision: 1,
                        recordId: f.record_id,
                        expectedOwnerRevision: 1,
                        operationId: 'example.booking:operation.confirm_unit',
                    })),
                };
                strict_1.default.equal((await apply('kitConfirm', change, 'unit')).refused, 'booking.resourceBlocked');
                strict_1.default.equal((await admin.query("SELECT booking_id FROM platform.booking_commitments WHERE state='hold'")).rowCount, 2);
            }
            if (only === blockedImport) {
                await clock('2030-02-12T17:00Z');
                const args = {
                    ...hold(2, 71, '09:00-11:00'),
                    sourceKey: 'shop-use',
                    state: 'inUse',
                    evidence: 'register',
                    earliestEvidenceAt: '2030-02-12T14:00Z',
                    actuals: [
                        {
                            kind: 'use',
                            start: '2030-02-12T15:30Z',
                            end: null,
                            resourceId: resource(72),
                            quantity: '1',
                        },
                    ],
                };
                await status(72, 'down');
                strict_1.default.equal((await apply('recordExisting', args, 'unit')).refused, 'booking.resourceBlocked', 'import added a blocked planned remainder');
                strict_1.default.equal((await admin.query('SELECT evidence_id FROM platform.booking_use_revisions')).rowCount, 0);
                const elapsed = { ...args, interval: local('08:00-09:00') };
                const imported = await ok('recordExisting', elapsed, 'unit');
                strict_1.default.deepEqual(await ok('recordExisting', elapsed, 'unit'), imported);
                await ok('return', terms(2, imported), 'unit');
            }
            if (only === stalePick) {
                await enroll(70, 71);
                const held = await ok('hold', hold(2, 70, '09:00-11:00'));
                const pid = (await left.query('SELECT pg_backend_pid() AS pid'))
                    .rows[0].pid;
                await admin.query('BEGIN');
                await status(71, 'down');
                const picking = apply('assignUnit', assign(2, held));
                void picking.catch(() => undefined);
                try {
                    await waitForBlock(pid);
                    await admin.query('COMMIT');
                }
                finally {
                    await admin.query('ROLLBACK');
                }
                strict_1.default.equal((await picking).refused, 'booking.tryAgain', 'stale automatic assignment was not retriable');
                await enroll(70, 72);
                strict_1.default.equal((await ok('assignUnit', assign(2, held))).unitId, resource(72));
            }
            if (only === blockedRead) {
                await status(75, 'inspection');
                const fresh = await one(75, MORNING);
                strict_1.default.deepEqual([
                    fresh.blocked,
                    fresh.fits,
                    fresh.available,
                    fresh.segments?.map((s) => s.remaining),
                ], [true, false, '0', ['0']]);
                await enroll(70, 71, 72);
                await status(71, null);
                strict_1.default.equal((await apply('hold', hold(6, 71, '09:00-11:00'), 'unit')).refused, 'booking.invalidResourceBlock');
                await ok('recordOutage', outage(2, 71, '09:00-11:00'));
                // SELL-HOME-1: whoever sells or scraps the unit reads this time.
                const away = await left.query(`SELECT jsonb_array_elements(north_star_internal.booking_move_open($1,'example.booking:entity.asset',$2,
             'northstar.none:field.none','northstar.none:state.none',false,$3,NULL,'{}')->'outages')->>'from' AS from`, [release, resource(71), who]);
                strict_1.default.equal(away.rows.length, 1);
                const available = await one(70, MORNING);
                strict_1.default.deepEqual([
                    available.blocked,
                    available.conflict,
                    available.available,
                    available.freeUnits?.map((x) => x.free),
                ], [false, false, '1', ['1']]);
                const held = await ok('hold', hold(4, 70, '09:00-11:00'));
                const named = await ok('assignUnit', assign(4, held));
                await status(72, 'down');
                const target = await one(72, MORNING), cls = await one(70, MORNING);
                strict_1.default.deepEqual([target.blocked, target.conflict, cls.blocked, cls.conflict], [true, true, false, true]);
                strict_1.default.equal((await apply('confirm', terms(4, named))).refused, 'booking.resourceBlocked');
                await status(70, 'down');
                await status(72, 'ready');
                const blocked = await one(70, utc('12:00-13:00'));
                strict_1.default.deepEqual([
                    blocked.blocked,
                    blocked.available,
                    blocked.fits,
                    blocked.freeUnits?.map((s) => s.free),
                ], [true, '0', false, ['0']]);
            }
            if (only === blockedMember) {
                await enroll(70, 71);
                const claim = await ok('hold', hold(2, 70, '09:00-11:00'));
                await status(71, 'inspection');
                strict_1.default.equal((await apply('assignUnit', assign(2, claim))).refused, 'booking.classUnitTaken', 'auto-pick chose an ineligible member');
                // A disjoint request would fit even with the first promise on this unit.
                strict_1.default.equal((await apply('hold', hold(4, 70, '13:00-14:00'))).refused, 'booking.classCapacityTaken', 'class promised a blocked member');
                strict_1.default.deepEqual(await places(claim.bookingId), []);
                strict_1.default.equal((await apply('assignUnit', assign(2, claim, 71))).refused, 'booking.resourceBlocked');
                strict_1.default.deepEqual(await places(claim.bookingId), []);
                await enroll(70, 72);
                strict_1.default.equal((await ok('assignUnit', assign(2, claim))).unitId, resource(72));
            }
            if (only ===
                'overdue possession blocks a named promise and conflicts with an existing pin') {
                await enroll(70, 71, 72);
                const out = await confirmed(2, 71, '08:00-09:00', 'unit', true);
                const next = await confirmed(4, 70, '09:00-11:00');
                const pinned = await confirmed(6, 70, '11:00-12:00');
                const reserved = await ok('assignUnit', assign(6, pinned, 71));
                await clock('2030-02-12T15:05Z');
                await ok('start', terms(2, out), 'unit');
                await clock('2030-02-12T16:05Z');
                strict_1.default.equal((await apply('assignUnit', assign(4, next, 71))).refused, 'booking.classUnitTaken', 'assigned an overdue unit');
                strict_1.default.equal((await apply('changeInterval', {
                    ...terms(6, reserved),
                    interval: local('11:00-13:00'),
                })).refused, 'booking.classUnitTaken');
                const conflict = await one(70, utc('11:00-12:00'));
                strict_1.default.deepEqual([conflict.available, conflict.conflict], ['0', true]);
            }
            if (only ===
                'a reschedule cannot move an overdue shortfall to another promise') {
                await enroll(70, 71, 72);
                const out = await confirmed(2, 72, '08:00-09:00', 'unit', true);
                const moving = await confirmed(4, 71, '09:00-10:00', 'unit');
                await confirmed(6, 70, '09:00-10:00');
                await confirmed(8, 70, '12:00-13:00');
                await clock('2030-02-12T15:05Z');
                await ok('start', terms(2, out), 'unit');
                await clock('2030-02-12T16:05Z');
                strict_1.default.equal((await apply('changeInterval', { ...terms(4, moving), interval: local('12:00-13:00') }, 'unit')).refused, 'booking.classCapacityTaken', 'transferred the shortfall to the noon customer');
                strict_1.default.equal((await one(70, utc('12:00-13:00'))).conflict, false);
            }
            if (only ===
                'an outage persists across a direct booking and blocks the rest of its window') {
                await enroll(70, 71, 72);
                await confirmed(2, 71, '09:00-10:00', 'unit');
                const result = await apply('recordOutage', outage(2, 71, '09:00-12:00'));
                strict_1.default.equal(result.state, 'confirmed', 'direct booking erased the outage');
                strict_1.default.equal((await one(70, utc('09:00-10:00'))).conflict, true);
                strict_1.default.equal((await one(71, utc('09:00-10:00'))).available, '0');
                strict_1.default.equal((await apply('hold', hold(6, 71, '10:00-12:00'), 'unit')).refused, 'booking.unitOutage');
                strict_1.default.equal((await one(71, utc('12:00-13:00'))).fits, true);
            }
            if (only ===
                'the outage witness identifies both named and anonymous unserviceable places') {
                await enroll(70, 71, 72);
                const early = await confirmed(2, 70, '09:00-10:00');
                const late = await confirmed(4, 70, '11:00-12:00');
                await ok('assignUnit', assign(2, early, 71));
                await ok('assignUnit', assign(4, late, 71));
                await confirmed(6, 72, '11:00-14:00', 'unit');
                const anonymous = await confirmed(8, 70, '13:00-14:00');
                const result = await ok('recordOutage', outage(10, 71, '09:00-14:00'));
                strict_1.default.equal(result.releasedPlaces, 2);
                strict_1.default.equal(result.shortPlaces, 2);
                for (const [claim, short] of [
                    [early, 0],
                    [late, 1],
                    [anonymous, 1],
                ]) {
                    strict_1.default.equal((await admin.query('SELECT short_places FROM platform.booking_commitments WHERE booking_id=$1', [claim.bookingId])).rows[0].short_places, short);
                }
                strict_1.default.equal((0, booking_capability_executor_js_1.bookingDecision)(result).shortPlaces, 2);
            }
            if (only ===
                'outage authorizes each affected owner and emits one scoped notification per owner') {
                await enroll(70, 71);
                const claim = await confirmed(3, 70, '09:00-11:00');
                const pin = await ok('assignUnit', assign(3, claim, 71));
                await admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES($1,$2,$3,'example.booking:permission.visit','example.booking:entity.visit')`, [tenant, environment, fixtureId('shared-reader')]);
                await refreshPolicy();
                who = fixtureId('ordinary');
                await as(left, who);
                // The outage always records (F4). Without the other company's write grant its
                // place stays on the unit and reads as a conflict; the broken unit is never free.
                const partial = await ok('recordOutage', outage(4, 71, '09:00-10:00'));
                strict_1.default.equal(partial.releasedPlaces, 0, 'outage changed another company without its write grant');
                strict_1.default.equal(partial.conflictPlaces, 1);
                strict_1.default.equal((await places(claim.bookingId))[0].state, 'confirmed');
                who = staff;
                await as(left, who);
                strict_1.default.equal((await apply('hold', hold(5, 71, '09:00-10:00'), 'unit')).refused, 'booking.unitOutage', 'a broken unit accepted a new booking inside its recorded outage');
                const result = await ok('recordOutage', outage(6, 71, '10:00-11:00'));
                const events = await admin.query(`SELECT v.payload#>>'{ownerScope,value,companyId}' AS company,
          v.payload#>>'{owners,value,0,ownerRef,recordId}' AS owner,jsonb_array_length(v.payload#>'{owners,value}') AS count
          FROM platform.trust_domain_events v JOIN platform.trust_action_invocations i USING(tenant_id,environment_id,invocation_id)
          JOIN platform.trust_outbox b USING(tenant_id,environment_id,invocation_id)
          WHERE i.invocation_id=$1 OR i.causation_id=$1 ORDER BY company`, [result.invocationId]);
                strict_1.default.deepEqual(events.rows, [
                    { company: company0, owner: owner(6), count: 1 },
                    { company: company1, owner: owner(3), count: 1 },
                ].sort((a, b) => a.company.localeCompare(b.company)));
                strict_1.default.equal((await admin.query('SELECT revision FROM platform.booking_commitments WHERE booking_id=$1', [pin.bookingId])).rows[0].revision, pin.revision + 1);
            }
            if (only ===
                'a held place kept through an outage cannot be confirmed onto the broken unit') {
                await enroll(70, 71);
                const claim = await ok('hold', hold(3, 70, '09:00-11:00'));
                const pinned = await ok('assignUnit', assign(3, claim, 71));
                await admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES($1,$2,$3,'example.booking:permission.visit','example.booking:entity.visit')`, [tenant, environment, fixtureId('shared-reader')]);
                await refreshPolicy();
                who = fixtureId('ordinary');
                await as(left, who);
                const partial = await ok('recordOutage', outage(4, 71, '09:00-10:00'));
                strict_1.default.equal(partial.conflictPlaces, 1);
                strict_1.default.equal((await places(claim.bookingId))[0].state, 'hold');
                who = staff;
                await as(left, who);
                strict_1.default.equal((await apply('confirm', terms(3, pinned))).refused, 'booking.unitOutage', 'a held place was confirmed onto a broken unit');
            }
            if (only ===
                'a corrected direct use cannot overlap prior possession of a class unit') {
                await enroll(70, 71);
                let claim = await confirmed(2, 70, '09:00-10:00', 'class', true);
                claim = await ok('assignUnit', assign(2, claim, 71));
                let direct = await confirmed(4, 71, '10:00-11:00', 'unit', true);
                await clock('2030-02-12T16:00Z');
                claim = await ok('start', terms(2, claim));
                await clock('2030-02-12T17:00Z');
                await ok('return', terms(2, claim));
                direct = await ok('start', terms(4, direct), 'unit');
                await clock('2030-02-12T18:00Z');
                direct = await ok('return', terms(4, direct), 'unit');
                const leg = (await admin.query(`SELECT u.evidence_id,u.revision FROM platform.booking_commitments c
          CROSS JOIN LATERAL north_star_internal.booking_current_evidence(c) u WHERE c.booking_id=$1 AND u.evidence_kind='use'`, [direct.bookingId])).rows[0];
                strict_1.default.equal((await apply('correctActuals', {
                    ...terms(4, direct),
                    evidenceId: leg.evidence_id,
                    evidenceRevision: leg.revision,
                    start: '2030-02-12T16:30Z',
                    reason: 'verify handover',
                }, 'unit')).refused, 'booking.historicalOverlap', 'corrected use double-counted the class unit');
            }
            if (only ===
                'class capacity requires both member reads in the member company') {
                await classInCompany(70);
                await enroll(70, 71);
                who = fixtureId('ordinary');
                await as(left, who);
                await strict_1.default.rejects(one(70, MORNING), /booking\.endpointUnavailable/u, 'counted a member without its availability grant');
                await admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES($1,$2,$3,'example.booking:permission.availability','example.booking:entity.asset')`, [tenant, environment, fixtureId('shared-reader')]);
                strict_1.default.equal((await one(70, MORNING)).available, '1');
                await revokeSharedDetail();
                await strict_1.default.rejects(one(70, MORNING), /booking\.endpointUnavailable/u, 'counted a member without its detail grant');
            }
            if (only ===
                'automatic assignment replay rechecks the unit named in its receipt') {
                await classInCompany(70);
                await enroll(70, 71);
                who = fixtureId('ordinary');
                await as(left, who);
                const claim = await confirmed(2, 70, '09:00-11:00');
                const args = assign(2, claim), key = (0, node_crypto_1.randomUUID)();
                const result = await apply('assignUnit', args, 'class', left, key);
                strict_1.default.equal(result.unitId, resource(71));
                strict_1.default.equal((0, booking_capability_executor_js_1.bookingDecision)(result).unitId, resource(71));
                strict_1.default.equal((0, booking_capability_executor_js_1.bookingDecision)(result).placesNamed, 1);
                await revokeSharedDetail();
                await refreshPolicy();
                await strict_1.default.rejects(apply('assignUnit', args, 'class', left, key), /booking\.endpointUnavailable/u);
            }
            if (only === 'an exhausted member search returns zero and an explicit limit') {
                await enroll(70, 71);
                // Bulk seed a fleet so each separate claim is feasible through the writer.
                await admin.query(`INSERT INTO north_star_module.test_booking_resources(tenant_id,environment_id,record_id)
          SELECT $1,$2,md5('fleet'||n)::uuid FROM generate_series(1,149) n`, [tenant, environment]);
                await admin.query(`WITH units AS (INSERT INTO platform.booking_resources(tenant_id,environment_id,entity_id,record_id,kind,unit,quantity_scale)
          SELECT $1,$2,'example.booking:entity.asset',md5('fleet'||n)::uuid,'unit','each',0 FROM generate_series(1,149) n RETURNING resource_key)
          INSERT INTO platform.booking_class_member_rows(tenant_id,environment_id,unit_key,class_key,added_revision)
          SELECT $1,$2,u.resource_key,d.resource_key,1+row_number() OVER (ORDER BY u.resource_key)
          FROM units u,platform.booking_resources d WHERE d.record_id=$3`, [tenant, environment, resource(70)]);
                await ok('hold', hold(2, 70, '09:00-10:00', '150'));
                await ok('hold', hold(4, 70, '11:00-12:00', '150'));
                const result = await one(71, utc('09:00-12:00'));
                strict_1.default.deepEqual([result.available, result.fits, result.limit], ['0', false, true]);
            }
            if (only === 'shared segment capacity accounts for company-dedicated units') {
                await classInCompany(72);
                await enroll(70, 71, 72);
                await confirmed(2, 70, '09:00-11:00');
                const result = await one(70, MORNING);
                strict_1.default.equal(result.available, '1');
                strict_1.default.deepEqual(result.freeUnits?.map((x) => x.free), ['1']);
            }
            if (only ===
                'first registration orders class and member by endpoint identity') {
                await admin.query(`CREATE TABLE public.registration_order(seq bigserial,id uuid);
          CREATE FUNCTION public.log_registration() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN INSERT INTO public.registration_order(id) VALUES (NEW.record_id); RETURN NEW; END $$;
          CREATE TRIGGER observe_registration AFTER INSERT ON platform.booking_resources FOR EACH ROW EXECUTE FUNCTION public.log_registration()`);
                const [unit, cls] = [70, 71].sort((a, b) => resource(a).localeCompare(resource(b)));
                await enroll(cls, unit);
                strict_1.default.deepEqual((await admin.query('SELECT id FROM public.registration_order ORDER BY seq')).rows.map((r) => r.id), [resource(unit), resource(cls)]);
            }
            if (only === 'one declaration cannot enroll a different member entity') {
                strict_1.default.equal((await member('addMember', 70, 71)).refused, 'booking.classMemberTypeMismatch');
                strict_1.default.equal((await admin.query('SELECT count(*)::int AS n FROM platform.booking_class_members')).rows[0].n, 0);
            }
            if (only ===
                'a quantity decrease preserves the previous short place in history') {
                await enroll(70, 71, 72);
                let claim = await ok('hold', hold(2, 70, '09:00-11:00', '2'));
                claim = await ok('assignUnit', assign(2, claim, 71));
                claim = await ok('assignUnit', assign(2, claim, 72));
                await ok('recordOutage', outage(4, 72, '09:00-11:00'));
                const changed = await ok('changeQuantity', {
                    ...terms(2, { ...claim, revision: claim.revision + 1 }),
                    quantity: '1',
                });
                const { rows } = await admin.query(`SELECT h.before_fact=p.after_fact AS continuous,h.before_fact->>'short_places' AS old,
          h.after_fact->>'short_places' AS current FROM platform.booking_history h JOIN platform.booking_history p
          ON p.booking_id=h.booking_id AND p.revision=h.revision-1 WHERE h.booking_id=$1 AND h.revision=$2`, [claim.bookingId, changed.revision]);
                strict_1.default.deepEqual(rows, [{ continuous: true, old: '1', current: '0' }]);
            }
            if (only ===
                'class places consume member capacity once, and a pinned unit is taken on its own diary')
                await (async () => {
                    for (const unit of [71, 72, 73])
                        strict_1.default.ok(!(await member('addMember', 70, unit)).refused);
                    const fresh = await read([70], MORNING);
                    strict_1.default.equal(fresh.schemaVersion, 'booking.availability/v2');
                    strict_1.default.equal(fresh.resources[0].kind, 'class');
                    strict_1.default.equal(fresh.resources[0].available, '3');
                    const claim = await ok('hold', hold(2, 70, '09:00-11:00', '2'));
                    strict_1.default.equal((await one(70, MORNING)).available, '1', 'unnamed class places were reported free');
                    // A direct booking of a member shares the same capacity.
                    await ok('hold', hold(4, 71, '09:00-11:00'), 'unit');
                    strict_1.default.equal((await one(70, MORNING)).available, '0');
                    // F6: C's own diary is empty, but the class needs it.
                    const c = await one(73, MORNING);
                    strict_1.default.equal(c.classMember, true);
                    strict_1.default.equal(c.fits, false, 'a member the class needs read as free');
                    strict_1.default.equal((await apply('hold', hold(6, 72, '09:00-11:00'), 'unit')).refused, 'booking.classCapacityTaken', 'direct and anonymous demand did not share capacity');
                    strict_1.default.equal((await apply('hold', hold(8, 70, '09:00-11:00'))).refused, 'booking.classCapacityTaken');
                    // A taken unit cannot be named; an automatic pick names a free member.
                    strict_1.default.equal((await apply('assignUnit', assign(2, claim, 71))).refused, 'booking.classUnitTaken');
                    const pinned = await ok('assignUnit', assign(2, claim));
                    strict_1.default.ok([resource(72), resource(73)].includes(pinned.unitId));
                    const [pin] = await places(claim.bookingId);
                    strict_1.default.equal(pin.kind, 'unit');
                    strict_1.default.equal(pin.record_id, pinned.unitId);
                    strict_1.default.equal(pin.booking_id, pinned.placeId);
                    strict_1.default.equal((await one(70, MORNING)).available, '0', 'assignment charged the same demand twice');
                    // F1: the pinned unit's own diary shows it taken.
                    const pinnedNumber = pinned.unitId === resource(72) ? 72 : 73;
                    strict_1.default.equal((await one(pinnedNumber, MORNING)).available, '0');
                    // A place is moved only by the class commands.
                    strict_1.default.equal((await apply('cancel', {
                        recordId: owner(2),
                        expectedOwnerRevision: 1,
                        bookingId: pinned.placeId,
                        expectedRevision: pinned.revision,
                        reason: 'bypass',
                    }, 'unit')).refused, 'booking.classPlaceOperationRequired', 'a unit command released a class place');
                    const confirmed = await ok('confirm', terms(2, pinned));
                    strict_1.default.equal((await places(claim.bookingId))[0].state, 'confirmed');
                    // Owner usage and billing read one booking of quantity two.
                    const { rows } = await left.query('SELECT platform.booking_owner_usage($1,1,$2,$3,$4,$5,NULL,NULL,128) AS usage', [
                        release,
                        'example.booking:query.usage',
                        owner(2),
                        '2030-02-12T00:00Z',
                        '2030-02-13T00:00Z',
                    ]);
                    const usage = rows[0].usage;
                    strict_1.default.deepEqual(usage.bookings.map((b) => [b.bookingId, b.quantity]), [[claim.bookingId, '2']], 'owner usage counted a class place as its own booking');
                    strict_1.default.equal((0, booking_js_1.bookingServiceUse)(usage).engagements.length, 1);
                    // F2: an unpinned member the class still needs cannot leave or be archived.
                    const free = pinnedNumber === 72 ? 73 : 72;
                    strict_1.default.equal((await member('removeMember', 70, free)).refused, 'booking.classCapacityTaken');
                    await admin.query('SET ROLE north_star_module_runtime');
                    try {
                        await admin.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [tenant, environment, staff]);
                        await strict_1.default.rejects(admin.query('SELECT north_star_internal.require_record_archivable($1,$2)', ['example.booking:entity.asset', resource(free)]), /booking\.classMemberActive/u, 'an unpinned member was archived under a promise');
                    }
                    finally {
                        await admin.query('RESET ROLE');
                    }
                    // Cancelling the claim releases its place; the member may then leave.
                    await ok('cancel', { ...terms(2, confirmed), reason: 'done' });
                    strict_1.default.equal((await places(claim.bookingId))[0].state, 'cancelled');
                    strict_1.default.ok(!(await member('removeMember', 70, free)).refused);
                })();
            if (only ===
                'company rule: a class picks and counts only members the owner may use')
                await (async () => {
                    // A shared class with one member in each company of the same tenant.
                    await admin.query('UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=$2', [company0, resource(41)]);
                    await admin.query('UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=$2', [company1, resource(42)]);
                    for (const unit of [41, 42])
                        strict_1.default.ok(!(await member('addMember', 40, unit)).refused);
                    // A company0-scoped dispatcher, booking for company0 owners.
                    who = fixtureId('ordinary');
                    await as(left, who);
                    try {
                        const first = await ok('hold', hold(10, 40, '09:00-11:00'));
                        strict_1.default.equal((await apply('hold', hold(12, 40, '09:00-11:00'))).refused, 'booking.classCapacityTaken', "another company's member was counted as capacity");
                        const pick = await ok('assignUnit', assign(10, first));
                        strict_1.default.equal(pick.unitId, resource(41), "an automatic pick handed another company's unit");
                        const second = await ok('hold', hold(14, 40, '13:00-14:00'));
                        // The released writer's company rule refuses the other company's unit by name.
                        await strict_1.default.rejects(apply('assignUnit', assign(14, second, 42)), /booking\.endpointUnavailable/u);
                    }
                    finally {
                        who = staff;
                        await as(left, who);
                    }
                    // A company1 owner may use company1's member.
                    strict_1.default.ok(!(await apply('hold', hold(11, 40, '09:00-11:00'))).refused);
                })();
            if (only ===
                'an outage records, releases the places on its unit and marks the unhomed one short')
                await (async () => {
                    for (const unit of [31, 32, 33])
                        strict_1.default.ok(!(await member('addMember', 30, unit)).refused);
                    const claims = [];
                    for (const [n, unit] of [
                        [20, 31],
                        [22, 32],
                        [24, 33],
                    ]) {
                        const claim = await ok('hold', hold(n, 30, '09:00-11:00'));
                        claims.push(await ok('assignUnit', assign(n, claim, unit)));
                    }
                    const outage = await ok('recordOutage', {
                        recordId: owner(26),
                        expectedOwnerRevision: 1,
                        resourceId: resource(32),
                        expectedRevision: 0,
                        interval: local('08:00-12:00'),
                        reason: 'hydraulic leak',
                    });
                    strict_1.default.equal(outage.state, 'confirmed');
                    strict_1.default.equal(outage.shortPlaces, 1, 'an unhomed place was not marked short');
                    strict_1.default.equal((await places(claims[1].bookingId))[0].state, 'cancelled');
                    const answer = await one(30, MORNING);
                    strict_1.default.equal(answer.available, '0');
                    strict_1.default.equal(answer.conflict, true, 'a short promise read as healthy');
                    // A fourth member re-admits the short place by assignment.
                    strict_1.default.ok(!(await member('addMember', 30, 34)).refused);
                    const { rows } = await admin.query('SELECT revision FROM platform.booking_commitments WHERE booking_id=$1', [claims[1].bookingId]);
                    const readmitted = await ok('assignUnit', assign(22, { ...claims[1], revision: rows[0].revision }, 34));
                    strict_1.default.equal(readmitted.shortPlaces, 0);
                    strict_1.default.equal((await one(30, MORNING)).conflict, false);
                })();
            if (only ===
                'admission closes the component over places and reports rotating segments')
                await (async () => {
                    for (const unit of [53, 54])
                        strict_1.default.ok(!(await member('addMember', 50, unit)).refused);
                    await ok('hold', hold(30, 53, '09:00-10:00'), 'unit');
                    await ok('hold', hold(32, 54, '12:00-13:00'), 'unit');
                    await ok('hold', hold(34, 50, '09:00-11:00'));
                    await ok('hold', hold(36, 50, '10:00-12:00'));
                    // Every instant 11-13 shows at most two of two taken, yet no unit serves 11-13.
                    strict_1.default.equal((await apply('hold', hold(38, 50, '11:00-13:00'))).refused, 'booking.classCapacityTaken', 'a per-instant count promised a unit nobody can deliver');
                    // A 12-14 busy, B 12-13, C 13-14: one free member in each half, none throughout.
                    for (const unit of [56, 57, 58])
                        strict_1.default.ok(!(await member('addMember', 55, unit)).refused);
                    await ok('hold', hold(40, 56, '12:00-14:00'), 'unit');
                    await ok('hold', hold(42, 57, '12:00-13:00'), 'unit');
                    await ok('hold', hold(44, 58, '13:00-14:00'), 'unit');
                    const rotating = await one(55, utc('12:00-14:00'));
                    strict_1.default.equal(rotating.available, '0');
                    strict_1.default.equal(rotating.rotating, true);
                    strict_1.default.deepEqual(rotating.freeUnits.map((s) => s.free), ['1']);
                })();
            if (only ===
                'two dispatchers serialize on the class row; a due claim releases its places')
                await (async () => {
                    for (const unit of [61, 62])
                        strict_1.default.ok(!(await member('addMember', 60, unit)).refused);
                    const a = await ok('hold', hold(50, 60, '15:00-16:00'));
                    const b = await ok('hold', hold(52, 60, '15:00-16:00'));
                    const rightPid = (await right.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
                    await left.query('BEGIN');
                    let contender;
                    try {
                        await ok('assignUnit', assign(50, a, 61));
                        contender = apply('assignUnit', assign(52, b, 61), 'class', right).catch((error) => error);
                        const deadline = performance.now() + 10000;
                        let waiting = false;
                        while (!waiting && performance.now() < deadline) {
                            waiting = (await admin.query('SELECT cardinality(pg_blocking_pids($1))>0 AS waiting', [rightPid])).rows[0].waiting;
                            if (!waiting)
                                await new Promise((r) => setTimeout(r, 10));
                        }
                        strict_1.default.ok(waiting, 'dispatchers did not serialize on the class row');
                        await left.query('COMMIT');
                    }
                    finally {
                        await left.query('ROLLBACK');
                    }
                    const lost = await contender;
                    strict_1.default.equal(lost.refused, 'booking.classUnitTaken');
                    strict_1.default.equal((await places(a.bookingId)).length, 1);
                    strict_1.default.equal((await places(b.bookingId)).length, 0);
                    // The hold lapses: the next writer on the member expires the claim and its place.
                    await clock('2030-02-10T19:00Z');
                    await ok('hold', hold(54, 61, '15:00-16:00'), 'unit');
                    strict_1.default.equal((await places(a.bookingId))[0].state, 'cancelled');
                })();
            if (only ===
                'a named place moves, releases, hands over and returns with its claim, and a plain shortfall is proven')
                await (async () => {
                    for (const unit of [46, 47, 48])
                        strict_1.default.ok(!(await member('addMember', 45, unit)).refused);
                    const claim = await ok('holdTracked', hold(60, 45, '09:00-11:00', '2'));
                    let at = await ok('assignUnit', assign(60, claim, 46));
                    // Move the place from 46 to 47, then release it.
                    at = await ok('assignUnit', assign(60, at, 47, 46));
                    strict_1.default.equal(at.unitId, resource(47));
                    strict_1.default.deepEqual((await places(claim.bookingId)).map((p) => p.state).sort(), ['cancelled', 'hold']);
                    at = await ok('releaseUnit', {
                        ...terms(60, at),
                        resourceId: resource(47),
                        reason: 'reassign',
                    });
                    strict_1.default.equal((await places(claim.bookingId)).filter((p) => p.state !== 'cancelled').length, 0, 'a released place stayed on its unit');
                    at = await ok('assignUnit', assign(60, at, 46));
                    at = await ok('assignUnit', assign(60, at, 48));
                    // Lengthening the claim carries its named units with it.
                    at = await ok('changeInterval', {
                        ...terms(60, at),
                        interval: local('09:00-12:00'),
                    });
                    strict_1.default.equal((await apply('hold', hold(62, 46, '11:00-12:00'), 'unit')).refused, 'booking.noLongerAvailable', 'a lengthened claim left its named unit free');
                    at = await ok('confirm', terms(60, at));
                    // Hand over both named units at 09:30 and take them back at 10:30.
                    await clock('2030-02-12T16:30Z');
                    at = await ok('start', terms(60, at));
                    strict_1.default.deepEqual((await places(claim.bookingId))
                        .filter((p) => p.state !== 'cancelled')
                        .map((p) => p.state), ['inUse', 'inUse']);
                    await clock('2030-02-12T17:30Z');
                    at = await ok('return', { ...terms(60, at), reason: 'back' });
                    strict_1.default.equal(at.state, 'returned');
                    const { rows } = await left.query('SELECT platform.booking_owner_usage($1,1,$2,$3,$4,$5,NULL,NULL,128) AS usage', [
                        release,
                        'example.booking:query.usage',
                        owner(60),
                        '2030-02-12T00:00Z',
                        '2030-02-13T00:00Z',
                    ]);
                    const snapshot = (0, booking_js_1.bookingServiceUse)(rows[0].usage);
                    strict_1.default.equal(snapshot.engagements.length, 1);
                    strict_1.default.deepEqual(snapshot.engagements[0].legs.map((l) => l.quantity), ['2'], 'a class handover was billed per named unit');
                    // Nine interchangeable members: the tenth place is proven missing, not a search limit.
                    const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9];
                    for (const unit of nine)
                        strict_1.default.ok(!(await member('addMember', 20, unit)).refused);
                    await ok('hold', hold(64, 20, '13:00-14:00', '5'));
                    const answer = await one(20, utc('13:00-14:00'));
                    strict_1.default.equal(answer.available, '4', 'unnamed places were read as free in a large class');
                    strict_1.default.equal(answer.limit, false);
                    strict_1.default.equal((await apply('hold', hold(66, 20, '13:00-14:00', '5'))).refused, 'booking.classCapacityTaken');
                })();
        }
        finally {
            issuer.release();
            right.release();
            left.release();
            admin.release();
        }
    });
};
for (const name of [
    classEligibilityWait,
    namedEligibility,
    scopedEligibility,
    relatedEligibility,
    classEligibility,
    statusRace,
    blockedMember,
    snapshotRace,
    blockedConfirm,
    blockedWrites,
    blockedHandover,
    blockedKit,
    blockedImport,
    stalePick,
    blockedRead,
    'overdue possession blocks a named promise and conflicts with an existing pin',
    'a reschedule cannot move an overdue shortfall to another promise',
    'an outage persists across a direct booking and blocks the rest of its window',
    'the outage witness identifies both named and anonymous unserviceable places',
    'outage authorizes each affected owner and emits one scoped notification per owner',
    'a held place kept through an outage cannot be confirmed onto the broken unit',
    'a corrected direct use cannot overlap prior possession of a class unit',
    'class capacity requires both member reads in the member company',
    'automatic assignment replay rechecks the unit named in its receipt',
    'an exhausted member search returns zero and an explicit limit',
    'shared segment capacity accounts for company-dedicated units',
    'first registration orders class and member by endpoint identity',
    'one declaration cannot enroll a different member entity',
    'a quantity decrease preserves the previous short place in history',
    'class places consume member capacity once, and a pinned unit is taken on its own diary',
    'company rule: a class picks and counts only members the owner may use',
    'an outage records, releases the places on its unit and marks the unhomed one short',
    'admission closes the component over places and reports rotating segments',
    'two dispatchers serialize on the class row; a due claim releases its places',
    'a named place moves, releases, hands over and returns with its claim, and a plain shortfall is proven',
])
    (0, node_test_1.default)(name, () => run(name));
