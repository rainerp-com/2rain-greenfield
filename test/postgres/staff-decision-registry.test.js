"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-191 (estimate 7 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const staff_decision_checks_js_1 = require("../helpers/staff-decision-checks.js");
(0, node_test_1.default)('staff decision registry', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('decision-registry', async ({ pool, connection }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            admin.release();
        }
        const register = `INSERT INTO platform.staff_decision_kinds
      (kind,outcomes,company_mode,max_targets,label,terms_reader,consume_function)
      VALUES($1,'{accept,decline}',$2,$3,'Review fixture','fixture_review_target','fixture_consume')`;
        for (const role of [
            'north_star_runtime',
            'north_star_workflow_worker',
            'north_star_identity',
            'north_star_card_verifier',
            'north_star_card_settlement',
        ]) {
            await t.test(role + ' cannot register a decision', async () => {
                const login = new pg_1.default.Client({ ...connection, user: role });
                await login.connect();
                try {
                    await login.query('BEGIN');
                    await strict_1.default.rejects(login.query(register, ['unreviewed', 'required', null]), { code: '42501' }, role + ' registered a decision kind');
                }
                finally {
                    await login.query('ROLLBACK');
                    await login.end();
                }
            });
        }
        const f = {
            tenantId: (0, node_crypto_1.randomUUID)(),
            environmentId: (0, node_crypto_1.randomUUID)(),
            principal: (0, node_crypto_1.randomUUID)(),
            company: (0, node_crypto_1.randomUUID)(),
        };
        const target = (0, node_crypto_1.randomUUID)();
        const secondTarget = (0, node_crypto_1.randomUUID)();
        const foreignCompany = (0, node_crypto_1.randomUUID)();
        const foreignTarget = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)', [f.tenantId]);
        await pool.query('INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)', [f.tenantId, f.environmentId]);
        await pool.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [f.tenantId, f.principal, (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()]);
        // A later migration supplies the registration and its private callbacks.
        await pool.query(`CREATE TABLE north_star_internal.fixture_decisions(proof_id uuid PRIMARY KEY,answer text NOT NULL);
      CREATE TABLE north_star_internal.fixture_targets(t uuid,e uuid,company uuid,id uuid);
      CREATE TABLE north_star_internal.fixture_permissions(t uuid,e uuid,p uuid,company uuid,kind text,answer text,ids uuid[],allowed boolean);
      CREATE FUNCTION north_star_internal.fixture_authority(uuid,uuid,uuid,uuid,text,text,uuid[])
      RETURNS boolean LANGUAGE sql AS $$
        SELECT north_star_internal.staff_release_approver_authority($1,$2,$3,$4,$5,$6,$7) AND
          (SELECT allowed FROM north_star_internal.fixture_permissions
            WHERE (t,e,p,company,kind,answer,ids)=($1,$2,$3,$4,$5,$6,$7) FOR SHARE) $$;
      CREATE FUNCTION north_star_internal.fixture_review_target(uuid,uuid,uuid,uuid,text,text,uuid)
      RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('id',id) FROM north_star_internal.fixture_targets
        WHERE (t,e,id)=($1,$2,$7) AND company IS NOT DISTINCT FROM $4 $$;
      CREATE FUNCTION north_star_internal.fixture_consume(proof platform.staff_decision_proofs,facts jsonb)
      RETURNS text LANGUAGE plpgsql AS $$ BEGIN
        INSERT INTO north_star_internal.fixture_decisions VALUES(proof.proof_id,proof.outcome);
        RETURN 'complete'; END $$;
      REVOKE ALL ON FUNCTION north_star_internal.fixture_review_target(uuid,uuid,uuid,uuid,text,text,uuid),
        north_star_internal.fixture_authority(uuid,uuid,uuid,uuid,text,text,uuid[]),
        north_star_internal.fixture_consume(platform.staff_decision_proofs,jsonb) FROM PUBLIC;`);
        await pool.query(`INSERT INTO north_star_internal.fixture_targets VALUES
          ($1,$2,$3,$4),($1,$2,NULL,$4),($1,$2,$3,$5),($1,$2,$6,$7)`, [
            f.tenantId,
            f.environmentId,
            f.company,
            target,
            secondTarget,
            foreignCompany,
            foreignTarget,
        ]);
        await pool.query(register, ['fixture', 'required', null]);
        await pool.query(register, ['fixture-single', 'required', 1]);
        await pool.query(register, ['fixture-either', 'either', null]);
        await pool.query(register, ['fixture-none', 'none', null]);
        await pool.query(`INSERT INTO platform.staff_decision_kinds
        (kind,outcomes,company_mode,label,terms_reader,consume_function,authority_function)
        VALUES('fixture-strict','{accept,decline}','required','Restricted fixture',
          'fixture_review_target','fixture_consume','fixture_authority')`);
        const unscoped = { ...f, company: null };
        await (0, staff_decision_checks_js_1.withDecisionAccount)(pool, connection, unscoped, async (a) => {
            const selection = {
                kind: 'fixture',
                outcome: 'decline',
                targets: [target],
                company: f.company,
            };
            const review = (changes) => a.identity.review({ ...selection, ...changes }, a.handle);
            const issue = (binding, outcome, choices = selection) => (0, staff_identity_js_1.scoped)(a.identity.pool, a.realm, async (client) => (await client.query(`SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,
          clock_timestamp()+interval '5 minutes',$9) AS proof`, [
                f.tenantId,
                f.environmentId,
                (0, staff_protocol_js_1.digest)(a.handle),
                f.principal,
                choices.company,
                choices.kind,
                choices.targets,
                binding,
                outcome,
            ])).rows[0].proof);
            const refused = { code: 'P0001', message: 'decision scope refused' };
            const authorityRefused = {
                code: 'P0001',
                message: 'decision authority refused',
            };
            const apply = (proof, kind, company = f.company) => (0, staff_decisions_js_1.applyStaffDecision)(a.verifier, a.realm, {
                proof_id: proof,
                company_id: company,
                decision_kind: kind,
            });
            strict_1.default.deepEqual((await a.identity.decisionKinds()).map((k) => [k.kind, k.outcomes]), [
                ['release', ['approve']],
                ['customize', ['approve']],
                ['retry', ['retry']],
                ['grant', ['grant']],
                ['revoke', ['revoke']],
                ['reviewer', ['appoint', 'remove']],
                ['approver', ['appoint', 'remove']],
                ['cardCollection', ['collect']],
                ['cardMerchant', ['enable']],
                ['connectionActivate', ['activate']],
                ['fixture', ['accept', 'decline']],
                ['fixture-either', ['accept', 'decline']],
                ['fixture-none', ['accept', 'decline']],
                ['fixture-single', ['accept', 'decline']],
                ['fixture-strict', ['accept', 'decline']],
            ]);
            await strict_1.default.rejects(review({ kind: 'unregistered' }), staff_protocol_js_1.StaffAccessRefused);
            await strict_1.default.rejects(review({ outcome: 'unregistered' }), refused);
            await strict_1.default.rejects(review({ outcome: undefined }), refused);
            await strict_1.default.rejects(review({ company: null }), refused);
            await t.test('company mode admits only the registered forms', async () => {
                await review({ kind: 'fixture-none', company: null });
                await strict_1.default.rejects(review({ kind: 'fixture-none' }), refused);
                const kind = 'fixture-either';
                const scopedReview = await review({ kind });
                const environmentReview = await review({ kind, company: null });
                strict_1.default.notEqual(scopedReview.digest, environmentReview.digest);
                await review({
                    kind,
                    company: foreignCompany,
                    targets: [foreignTarget],
                });
                for (const id of [foreignTarget, (0, node_crypto_1.randomUUID)()]) {
                    await strict_1.default.rejects(review({ kind, targets: [id] }), {
                        code: 'P0001',
                        message: 'decision target unavailable',
                    });
                }
                const proof = await issue(scopedReview.digest, selection.outcome, {
                    ...selection,
                    kind,
                });
                const wrongScope = {
                    code: 'P0001',
                    message: 'decision proof scope changed',
                };
                for (const company of [null, foreignCompany, (0, node_crypto_1.randomUUID)()]) {
                    await strict_1.default.rejects(apply(proof, kind, company), wrongScope);
                }
                strict_1.default.deepEqual(await apply(proof, kind), []);
                const environmentProof = await issue(environmentReview.digest, selection.outcome, { ...selection, kind, company: null });
                await strict_1.default.rejects(apply(environmentProof, kind), wrongScope);
                strict_1.default.deepEqual(await apply(environmentProof, kind, null), []);
            });
            await t.test('a single-target kind refuses a batch at review', async () => {
                const kind = 'fixture-single';
                await review({ kind });
                const batch = {
                    ...selection,
                    kind,
                    targets: [target, secondTarget],
                };
                await strict_1.default.rejects(review(batch), refused, 'single-target review admitted two targets');
                const setLimit = (limit) => pool.query('UPDATE platform.staff_decision_kinds SET max_targets=$1 WHERE kind=$2', [limit, kind]);
                await setLimit(null);
                const { digest } = await review(batch);
                await setLimit(1);
                await strict_1.default.rejects(issue(digest, batch.outcome, batch), refused);
                await setLimit(null);
                const proof = await issue(digest, batch.outcome, batch);
                await setLimit(1);
                await strict_1.default.rejects(apply(proof, kind), refused);
                await setLimit(null);
                strict_1.default.deepEqual(await apply(proof, kind), []);
                await setLimit(1);
                await strict_1.default.rejects(apply(proof, kind), refused);
            });
            await t.test('a kind can require authority beyond release approval', async () => {
                const strict = { ...selection, kind: 'fixture-strict' };
                await review(selection);
                await strict_1.default.rejects(review(strict), authorityRefused, 'review ignored the registered authority');
                await pool.query('INSERT INTO north_star_internal.fixture_permissions VALUES($1,$2,$3,$4,$5,$6,$7,true)', [
                    f.tenantId,
                    f.environmentId,
                    f.principal,
                    f.company,
                    strict.kind,
                    strict.outcome,
                    strict.targets,
                ]);
                const { digest } = await review(strict);
                const permit = (allowed) => pool.query('UPDATE north_star_internal.fixture_permissions SET allowed=$1', [allowed]);
                await permit(false);
                await strict_1.default.rejects(issue(digest, strict.outcome, strict), authorityRefused);
                await permit(true);
                const proof = await issue(digest, strict.outcome, strict);
                await permit(false);
                await strict_1.default.rejects(apply(proof, strict.kind), authorityRefused);
                await permit(true);
                strict_1.default.deepEqual(await apply(proof, strict.kind), []);
                strict_1.default.ok(await a.identity.receipt(proof, a.handle));
                await permit(false);
                await strict_1.default.rejects(apply(proof, strict.kind), authorityRefused);
                await strict_1.default.rejects(a.identity.receipt(proof, a.handle), authorityRefused);
            });
            const { digest: binding, terms } = await review({});
            strict_1.default.equal(terms.outcome, 'decline');
            const accept = await review({ outcome: 'accept' });
            strict_1.default.notEqual(accept.digest, binding);
            const targetDigest = (terms) => terms.targets[0]
                .targetDigest;
            strict_1.default.match(targetDigest(terms), /^[0-9a-f]{64}$/u);
            strict_1.default.equal(targetDigest(accept.terms), targetDigest(terms));
            await strict_1.default.rejects(issue(binding, 'unregistered'), refused);
            await strict_1.default.rejects(issue(binding, 'accept'), {
                message: 'reviewed decision changed',
            });
            await t.test('release and Retry consumers refuse a decline proof', async () => {
                const declined = await issue(binding, 'decline');
                const setConsumer = (name) => pool.query("UPDATE platform.staff_decision_kinds SET consume_function=$1 WHERE kind='fixture'", [name]);
                try {
                    for (const name of [
                        'staff_consume_release',
                        'staff_consume_retry',
                    ]) {
                        await setConsumer(name);
                        await strict_1.default.rejects(apply(declined, selection.kind), refused);
                    }
                }
                finally {
                    await setConsumer('fixture_consume');
                }
            });
            const proof = await issue(binding, selection.outcome);
            await t.test('an unregistered kind cannot consume a pending proof', async () => {
                await strict_1.default.rejects(apply(proof, 'unregistered'), { code: 'P0001', message: 'decision proof scope changed' }, 'an unregistered kind consumed a pending proof');
                strict_1.default.equal((await pool.query('SELECT FROM platform.staff_decision_receipts WHERE proof_id=$1', [proof])).rowCount, 0);
            });
            // Removing an outcome between issue and consume refuses even the original kind.
            await pool.query("UPDATE platform.staff_decision_kinds SET outcomes='{accept}' WHERE kind='fixture'");
            await strict_1.default.rejects(apply(proof, 'fixture'), refused);
            await pool.query("UPDATE platform.staff_decision_kinds SET outcomes='{accept,decline}' WHERE kind='fixture'");
            strict_1.default.deepEqual(await apply(proof, 'fixture'), []);
            strict_1.default.deepEqual(await apply(proof, 'fixture'), []);
            const acceptedProof = await issue(accept.digest, 'accept');
            strict_1.default.deepEqual(await apply(acceptedProof, 'fixture'), []);
            await pool.query("UPDATE platform.staff_decision_kinds SET outcomes='{accept}' WHERE kind='fixture'");
            await strict_1.default.rejects(apply(proof, 'fixture'), refused);
            strict_1.default.deepEqual((await pool.query('SELECT * FROM north_star_internal.fixture_decisions WHERE proof_id=ANY($1) ORDER BY answer', [[proof, acceptedProof]])).rows, [
                { proof_id: acceptedProof, answer: 'accept' },
                { proof_id: proof, answer: 'decline' },
            ]);
        });
    });
});
