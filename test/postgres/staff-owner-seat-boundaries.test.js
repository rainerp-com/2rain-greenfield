"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-186 (estimate 12 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const capability_engine_grants_js_1 = require("../../packages/canonical-model/src/capability-engine-grants.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const ledger_report_read_model_js_1 = require("../../packages/postgres-provider/src/ledger-report-read-model.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
// OWNER-SEAT-1 boundaries, without a browser: the install step seats and
// licenses exactly one owner per tenant and environment; nobody assigns a
// role to themself or names themself reviewer; an invited member holds and
// grants nothing; nothing crosses a tenant. The signed-in journey is in
// staff-owner-seat-journey.test.ts.
const ORIGINS = {
    rpId: 'localhost',
    identityOrigin: 'https://localhost:6100',
    erpOrigin: 'https://erp.localhost:6101',
};
async function tenant(pool) {
    const realm = {
        ...ORIGINS,
        tenantId: (0, node_crypto_1.randomUUID)(),
        environmentId: (0, node_crypto_1.randomUUID)(),
    };
    await pool.query('INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)', [realm.tenantId]);
    await pool.query('INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)', [realm.tenantId, realm.environmentId]);
    return realm;
}
async function ownerOf(pool, r) {
    const { rows } = await pool.query('SELECT principal_id::text FROM platform.staff_accounts WHERE tenant_id=$1 AND environment_id=$2', [r.tenantId, r.environmentId]);
    strict_1.default.equal(rows.length, 1, 'exactly one bootstrapped account');
    await pool.query("UPDATE platform.staff_accounts SET status='active' WHERE principal_id=$1", [rows[0].principal_id]);
    return rows[0].principal_id;
}
/** An invited member exactly as enrollment leaves them: the member role. */
async function invitedMember(pool, r, owner) {
    const member = (0, node_crypto_1.randomUUID)();
    await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Invited member','attended','active')`, [r.tenantId, r.environmentId, member, (0, node_crypto_1.randomBytes)(32)]);
    await pool.query('SELECT platform.staff_assign_member($1,$2,$3,$4)', [
        r.tenantId,
        r.environmentId,
        member,
        owner,
    ]);
    return member;
}
/** Every policy and eligibility row `principal` has in tenant `t`. */
async function footprint(pool, t, principal) {
    const { rows } = await pool.query(`SELECT (SELECT count(*)::int FROM platform.current_policy_memberships
              WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL) AS memberships,
            (SELECT count(*)::int FROM platform.current_policy_memberships m
               JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE m.tenant_id=$1 AND m.principal_id=$2 AND m.revoked_at IS NULL AND g.revoked_at IS NULL) AS grants,
            (SELECT count(*)::int FROM platform.release_approver_eligibility_events
              WHERE tenant_id=$1 AND principal_id=$2 AND eligible) AS eligibility`, [t, principal]);
    return rows[0];
}
(0, node_test_1.default)('the install step seats one owner per tenant; self-assignment, self-review, member grants and cross-tenant reach are refused', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('owner-seat', async ({ pool }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            admin.release();
        }
        const a = await tenant(pool), b = await tenant(pool);
        const details = { name: 'Owner', contact: 'attended channel' };
        // Two raced bootstraps: exactly one owner, seated and licensed once.
        const raced = await Promise.allSettled([
            (0, staff_identity_js_1.bootstrapStaff)(pool, a, details),
            (0, staff_identity_js_1.bootstrapStaff)(pool, a, details),
        ]);
        strict_1.default.equal(raced.filter((row) => row.status === 'fulfilled').length, 1);
        await strict_1.default.rejects((0, staff_identity_js_1.bootstrapStaff)(pool, a, details), 'a second bootstrap was admitted');
        await (0, staff_identity_js_1.bootstrapStaff)(pool, b, details);
        const ownerA = await ownerOf(pool, a), ownerB = await ownerOf(pool, b);
        strict_1.default.deepEqual(await footprint(pool, a.tenantId, ownerA), {
            memberships: 1,
            grants: 0, // no verified design yet: the seat is empty until one is
            eligibility: 1,
        });
        // The seat is called once, at bootstrap; never again for the same owner.
        await strict_1.default.rejects(pool.query('SELECT platform.staff_seat_owner($1,$2,$3)', [
            a.tenantId,
            a.environmentId,
            ownerA,
        ]), /owner seat refused/u);
        const member = await invitedMember(pool, a, ownerA);
        const version = (0, node_crypto_1.randomUUID)(), company = (0, node_crypto_1.randomUUID)();
        const assign = (r, actor, subject) => pool
            .query(`SELECT north_star_internal.staff_membership_authority($1,$2,$3,$4,'grant','grant',ARRAY[$5,$6]::uuid[]) AS ok`, [r.tenantId, r.environmentId, actor, company, subject, version])
            .then(({ rows }) => rows[0].ok);
        const nameReviewer = (r, actor, subject) => pool
            .query(`SELECT north_star_internal.staff_reviewer_authority($1,$2,$3,NULL,'reviewer','appoint',ARRAY[$4]::uuid[]) AS ok`, [r.tenantId, r.environmentId, actor, subject])
            .then(({ rows }) => rows[0].ok);
        // The licensed owner may assign a member, never themself (0118:70).
        strict_1.default.equal(await assign(a, ownerA, member), true);
        strict_1.default.equal(await assign(a, ownerA, ownerA), false, 'the owner may assign a role to themself');
        // The owner may name a member reviewer, never themself.
        strict_1.default.equal(await nameReviewer(a, ownerA, member), true);
        strict_1.default.equal(await nameReviewer(a, ownerA, ownerA), false, 'the owner may name themself reviewer');
        await strict_1.default.rejects(pool.query(`SELECT north_star_internal.staff_reviewer_target($1,$2,$3,NULL,'reviewer','appoint',$3)`, [a.tenantId, a.environmentId, ownerA]), /decision requires a separate approver/u);
        // The consume step is the last line: a reviewer proof whose target is
        // its own principal records nothing (called directly, as no path can).
        // The proof removes the decider's own flag, which would change their
        // eligibility, so only the subject check stands between it and a stored
        // event; it runs in a rolled-back transaction and the stored events are
        // counted.
        const selfProof = {
            tenant_id: a.tenantId,
            environment_id: a.environmentId,
            proof_id: (0, node_crypto_1.randomUUID)(),
            principal_id: ownerA,
            decision_kind: 'reviewer',
            outcome: 'remove',
            target_ids: [ownerA],
        };
        const events = async (client) => (await client.query('SELECT count(*)::int AS n FROM platform.release_approver_eligibility_events WHERE tenant_id=$1 AND principal_id=$2', [a.tenantId, ownerA])).rows[0].n;
        const consumer = await pool.connect();
        try {
            await consumer.query('BEGIN');
            const before = await events(consumer);
            const consumed = await consumer
                .query(`SELECT north_star_internal.staff_consume_reviewer(
             jsonb_populate_record(NULL::platform.staff_decision_proofs,$1::jsonb),$2::jsonb)`, [
                JSON.stringify(selfProof),
                JSON.stringify({ targets: [{ staff: ownerA, reviewer: false }] }),
            ])
                .then(() => 'consumed', (error) => error.message);
            if (consumed !== 'consumed')
                strict_1.default.equal(consumed, 'decision target unavailable');
            else
                strict_1.default.equal(await events(consumer), before, 'a reviewer decision recorded its own decider');
            strict_1.default.equal(consumed, 'decision target unavailable');
        }
        finally {
            await consumer.query('ROLLBACK');
            consumer.release();
        }
        // An invited member holds nothing and can neither assign nor name.
        strict_1.default.deepEqual(await footprint(pool, a.tenantId, member), {
            memberships: 1,
            grants: 0,
            eligibility: 0,
        });
        strict_1.default.equal(await assign(a, member, ownerA), false);
        strict_1.default.equal(await nameReviewer(a, member, ownerA), false);
        // Nothing crosses a tenant: A's owner has no row and no authority in B.
        strict_1.default.deepEqual(await footprint(pool, b.tenantId, ownerA), {
            memberships: 0,
            grants: 0,
            eligibility: 0,
        });
        strict_1.default.deepEqual(await footprint(pool, a.tenantId, ownerB), {
            memberships: 0,
            grants: 0,
            eligibility: 0,
        });
        strict_1.default.equal(await assign(b, ownerA, ownerB), false);
        strict_1.default.equal(await nameReviewer(b, ownerA, ownerB), false);
        // The owner can still remove the flag from a deactivated person (LOW).
        await pool.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [a.tenantId, member, ownerA, (0, node_crypto_1.randomUUID)()]);
        await pool.query("UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1", [member]);
        const removable = await pool.query(`SELECT north_star_internal.staff_reviewer_target($1,$2,$3,NULL,'reviewer','remove',$4) AS terms`, [a.tenantId, a.environmentId, ownerA, member]);
        strict_1.default.ok(removable.rows[0].terms, 'the reviewer flag cannot be removed from a deactivated person');
        await pool.query('SELECT platform.set_release_approver_eligibility($1,$2,false,$3,$4)', [a.tenantId, member, ownerA, (0, node_crypto_1.randomUUID)()]);
        await pool.query("UPDATE platform.staff_accounts SET status='active' WHERE principal_id=$1", [member]);
    });
});
(0, node_test_1.default)('the engine grants table mirrors every executor factory and read registration', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('owner-seat-engine', async ({ pool }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            admin.release();
        }
        const expected = [
            ...erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES.flatMap((factory) => (factory.engineGrants ?? []).map((grant) => [
                factory.capabilityId,
                '',
                grant.permissionId,
                grant.resourceId,
                String(factory.explicitRoleOnly === true),
            ])),
            ...ledger_report_read_model_js_1.reportReadRegistration.engineGrants.map((grant) => [
                ledger_report_read_model_js_1.reportReadRegistration.capabilityId,
                ledger_report_read_model_js_1.reportReadRegistration.binding,
                grant.permissionId,
                grant.resourceId,
                'false',
            ]),
        ].sort((x, y) => x.join('\n').localeCompare(y.join('\n')));
        const { rows } = await pool.query(`SELECT ARRAY[capability_id,binding,permission_id,resource_id,explicit_only::text] AS row
         FROM platform.capability_engine_grants`);
        strict_1.default.deepEqual(rows
            .map(({ row }) => row)
            .sort((x, y) => x.join('\n').localeCompare(y.join('\n'))), expected);
        strict_1.default.deepEqual(capability_engine_grants_js_1.CAPABILITY_ENGINE_GRANTS.map((grant) => [
            grant.capabilityId,
            grant.binding,
            grant.permissionId,
            grant.resourceId,
            String(grant.explicitOnly),
        ]).sort((x, y) => x.join('\n').localeCompare(y.join('\n'))), expected, 'the role guide mirror differs from the executor factories');
        // A selection gets an engine grant only through an active operation of
        // a selected permission whose effect is that registered capability.
        const op = (permission, lifecycle = 'active') => ({
            operationId: 'northstar.app:operation.x_' + permission,
            lifecycle,
            permission: { targetId: 'northstar.app:permission.' + permission },
            effect: {
                kind: 'registeredCapabilityEffect',
                capability: {
                    targetId: 'northstar.ledger:capability.ledger_books_start',
                },
            },
        });
        const definition = {
            permissions: ['start', 'old', 'other'].map((name) => ({
                permissionId: 'northstar.app:permission.' + name,
                lifecycle: 'active',
                resource: { targetId: 'northstar.app:entity.books' },
            })),
            operations: [op('start'), op('old', 'retired')],
            queries: [],
        };
        const grantsFor = async (selection) => (await pool.query('SELECT north_star_internal.staff_selected_grants($1::jsonb,$2::jsonb,false) AS grants', [JSON.stringify(definition), JSON.stringify(selection)])).rows[0].grants.map(([permission]) => permission);
        const configure = 'northstar.ledger:permission.books_configure';
        strict_1.default.ok((await grantsFor('all')).includes(configure));
        strict_1.default.ok((await grantsFor(['northstar.app:permission.start'])).includes(configure));
        for (const selection of [
            ['northstar.app:permission.old'],
            ['northstar.app:permission.other'],
        ])
            strict_1.default.ok(!(await grantsFor(selection)).includes(configure), 'an engine grant without an active operation of the selection');
        // Owner ruling 2026-12-18: "all" never includes an explicit-only
        // permission (stock setup) nor its engine grant; naming it does.
        const stock = {
            ...definition,
            permissions: [
                ...definition.permissions,
                {
                    permissionId: 'northstar.app:permission.stock',
                    lifecycle: 'active',
                    resource: { targetId: 'northstar.app:entity.books' },
                },
            ],
            operations: [
                ...definition.operations,
                {
                    operationId: 'northstar.app:operation.x_stock',
                    lifecycle: 'active',
                    permission: { targetId: 'northstar.app:permission.stock' },
                    effect: {
                        kind: 'registeredCapabilityEffect',
                        capability: {
                            targetId: 'northstar.ledger:capability.ledger_stock_setup',
                        },
                    },
                },
            ],
        };
        const stockGrantsFor = async (selection) => (await pool.query('SELECT north_star_internal.staff_selected_grants($1::jsonb,$2::jsonb,false) AS grants', [JSON.stringify(stock), JSON.stringify(selection)])).rows[0].grants.map(([permission]) => permission);
        const all = await stockGrantsFor('all');
        strict_1.default.ok(all.includes(configure), 'all lost an ordinary permission');
        strict_1.default.ok(!all.includes('northstar.app:permission.stock') &&
            !all.includes('northstar.ledger:permission.stock_setup'), 'an all-permissions role received stock setup without naming it');
        strict_1.default.deepEqual((await stockGrantsFor(['northstar.app:permission.stock'])).filter((p) => p.includes('stock')), [
            'northstar.app:permission.stock',
            'northstar.ledger:permission.stock_setup',
        ]);
    });
});
