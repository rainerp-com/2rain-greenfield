"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-181 (estimate 22 s)
// UNIT-DOWN-1 (docs/design-notes/UNIT-DOWN.md §5.1 G4; confirm read N4): a class
// member is blocked through its class (`memberBlocks`, no unit rule on the type),
// and a company-owned member's status is read in its own company. Every claim goes
// through the released writer (platform.booking_apply).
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
const tenant = fixtureId('tenant'), environment = fixtureId('env'), staff = fixtureId('staff'), release = fixtureId('release');
const owner = (n) => fixtureId('owner' + String(n));
const resource = (n) => fixtureId('resource' + String(n));
// md5('company0') sorts before md5('company1'): company0 is "the other company".
const other = fixtureId('company0'), own = fixtureId('company1');
const local = (time) => ({
    kind: 'time',
    start: '2030-02-12T' + time.slice(0, 5),
    end: '2030-02-12T' + time.slice(6),
});
const memberBlocked = 'a member down by its own status is never picked or assigned, and is bookable again when ready';
const downAfterAssign = 'a member that goes down after it was assigned keeps its place, cannot be confirmed, and can once it is ready';
const ownCompany = "a company-owned member's status is read in its own company, never another company's record with the same ID";
// Only the class bindings carry the predicate: the type has no unit rule.
const memberRelease = (fixture) => {
    const unitRule = "IF kind='unit' AND verb='hold' THEN";
    const member = "'memberReadPermission','example.booking:permission.asset',";
    strict_1.default.equal(fixture.split(unitRule).length, 2);
    strict_1.default.equal(fixture.split(member).length, 2);
    return fixture
        .replace(unitRule, 'IF false THEN')
        .replace(member, member +
        "'memberBlocks',jsonb_build_object('fieldId','example.booking:field.service_state','values',jsonb_build_array('down','inspection')),");
};
const run = async (only) => {
    await (0, postgres_js_1.withEphemeralPostgres)('unit-down-members', async ({ pool }) => {
        const admin = await pool.connect(), left = await pool.connect(), issuer = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            await admin.query(memberRelease(await (0, promises_1.readFile)('test/fixtures/booking-commitments.sql', 'utf8')));
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
                tenantId: tenant,
                timeZone: 'America/Denver',
                boundary: '08:00',
            });
            await issuer.query('SET ROLE north_star_approval_issuer');
            const policy = 'northstar.current-policy/' +
                String((await admin.query('SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1', [tenant])).rows[0].policy_version);
            const requestId = (0, node_crypto_1.randomUUID)();
            await left.query('SET ROLE north_star_runtime');
            await left.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)", [tenant, environment, staff, requestId]);
            const apply = async (verb, args, client = left) => {
                const action = 'example.booking:operation.' + verb.toLowerCase() + '_class';
                const key = (0, node_crypto_1.randomUUID)();
                let grantId = null;
                if (verb !== 'hold') {
                    grantId = (0, node_crypto_1.randomUUID)();
                    await issuer.query('SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10)', [
                        grantId,
                        tenant,
                        environment,
                        staff,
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
                        executionPrincipal: { kind: 'HUMAN', principalId: staff },
                        requestId,
                        channel: 'UI',
                        policyVersion: policy,
                        approvalGrantId: grantId,
                    },
                    1,
                ]);
                return rows[0].result;
            };
            const ok = async (verb, args) => {
                const result = await apply(verb, args);
                strict_1.default.ok(!result.refused, `${verb}: ${String(result.refused)}`);
                return result;
            };
            const hold = (n, cls, time) => ({
                recordId: owner(n),
                expectedOwnerRevision: 1,
                resourceId: resource(cls),
                expectedRevision: 0,
                quantity: '1',
                interval: local(time),
            });
            const assign = (n, b, unit) => ({
                recordId: owner(n),
                expectedOwnerRevision: 1,
                bookingId: b.bookingId,
                expectedRevision: b.revision,
                ...(unit === undefined ? {} : { resourceId: resource(unit) }),
                reason: 'dispatch',
            });
            const revisions = new Map();
            const enroll = async (cls, ...units) => {
                for (const unit of units) {
                    await ok('addMember', {
                        recordId: resource(cls),
                        expectedOwnerRevision: 1,
                        resourceId: resource(unit),
                        expectedRevision: revisions.get(cls) ?? 0,
                        reason: 'fleet change',
                    });
                    revisions.set(cls, (revisions.get(cls) ?? 0) + 1);
                }
            };
            const status = (unit, state, company) => admin.query(`UPDATE north_star_module.test_booking_resources SET service_state=$2
             WHERE record_id=$1 AND ($3::uuid IS NULL OR legal_entity_id=$3)`, [resource(unit), state, company ?? null]);
            if (only === memberBlocked) {
                await enroll(70, 71, 72);
                await status(71, 'down');
                const claim = await ok('hold', hold(2, 70, '09:00-11:00'));
                strict_1.default.equal((await apply('assignUnit', assign(2, claim, 71))).refused, 'booking.resourceBlocked', 'a member marked down was assigned');
                strict_1.default.equal((await ok('assignUnit', assign(2, claim))).unitId, resource(72), 'auto-pick chose the member marked down');
                // Both members down: the class has nothing to promise.
                await status(72, 'inspection');
                strict_1.default.equal((await apply('hold', hold(4, 70, '13:00-14:00'))).refused, 'booking.classCapacityTaken');
                // Marked down twice, made ready once: bookable (nothing is counted).
                await status(71, 'down');
                await status(71, 'ready');
                const later = await ok('hold', hold(4, 70, '13:00-14:00'));
                strict_1.default.equal((await ok('assignUnit', assign(4, later))).unitId, resource(71));
                return;
            }
            if (only === downAfterAssign) {
                await enroll(70, 71);
                const claim = await ok('hold', hold(5, 70, '09:00-11:00'));
                const placed = await ok('assignUnit', assign(5, claim, 71));
                const terms = (b) => ({
                    recordId: owner(5),
                    expectedOwnerRevision: 1,
                    bookingId: b.bookingId,
                    expectedRevision: b.revision,
                });
                const pin = async () => (await admin.query(`SELECT d.record_id,p.state FROM platform.booking_commitments p
                 JOIN platform.booking_resources d USING (resource_key) WHERE p.parent_id=$1`, [claim.bookingId])).rows;
                await status(71, 'down');
                strict_1.default.equal((await apply('confirm', terms(placed))).refused, 'booking.resourceBlocked', 'a place on a member marked down was confirmed');
                strict_1.default.deepEqual(await pin(), [{ record_id: resource(71), state: 'hold' }], 'the refused confirm moved or dropped the pin');
                await status(71, 'ready');
                await ok('confirm', terms(placed));
                strict_1.default.deepEqual(await pin(), [
                    { record_id: resource(71), state: 'confirmed' },
                ]);
                return;
            }
            if (only === ownCompany) {
                // The class, its member and the owner all belong to `own` (the fixture
                // seeds resource1..75 only; 70-72 are the other scenario's).
                await admin.query('UPDATE north_star_module.test_booking_resources SET legal_entity_id=$1 WHERE record_id=ANY($2::uuid[])', [own, [resource(73), resource(74)]]);
                await enroll(73, 74);
                // Another company later holds a record with the same ID (API, import).
                // An index in (record ID, company) order makes a read by ID alone see
                // the other company's row first.
                await admin.query(`ALTER TABLE north_star_module.test_booking_resources DROP CONSTRAINT test_booking_resources_pkey;
          CREATE INDEX test_booking_resources_by_id ON north_star_module.test_booking_resources (record_id,legal_entity_id)`);
                await admin.query(`INSERT INTO north_star_module.test_booking_resources(tenant_id,environment_id,record_id,legal_entity_id,service_state)
             VALUES ($1,$2,$3,$4,'ready')`, [tenant, environment, resource(74), other]);
                await left.query('SET enable_seqscan = off');
                await status(74, 'down', own);
                strict_1.default.equal((await apply('hold', hold(3, 73, '09:00-11:00'))).refused, 'booking.classCapacityTaken', "another company's ready record let a down unit be promised");
                await status(74, 'ready', own);
                await status(74, 'down', other);
                const claim = await ok('hold', hold(3, 73, '09:00-11:00'));
                strict_1.default.equal(claim.refused, undefined);
                return;
            }
            throw new Error('unknown scenario ' + only);
        }
        finally {
            issuer.release();
            left.release();
            admin.release();
        }
    });
};
for (const name of [memberBlocked, downAfterAssign, ownCompany])
    (0, node_test_1.default)(name, () => run(name));
