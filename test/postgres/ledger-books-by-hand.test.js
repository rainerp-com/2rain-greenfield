"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-294 (estimate 108 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const record_writer_transaction_js_1 = require("../../packages/postgres-provider/src/record-writer-transaction.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
// ACCOUNTING-1 slice 1a-ii, ruling A: a ledger operation is confirmed through
// the Semantic Operation gateway; the executor attests the verified grant as
// north_star_approval_issuer and the apply definer consumes it once. Here the
// thinnest path, books start, in a composed application, so a company is a
// live record of the released legal-entity master. Two companies share ONE
// tenant and environment. The SQL reds attest a grant themselves and call the
// apply as north_star_runtime, so each refusal dies alone in SQL; the gateway
// tests drive the whole path with the permissions the product install grants.
// Only some tests commit: the SQL reds roll back, the gateway tests commit on
// company A, and the receipt tests commit on company B, each reading the books
// start it replaces, so an admission under a control never changes what a
// later test expects.
const NS = 'northstar.app:';
const BOOKS_START = `${NS}operation.bookkeeping_books_start_set`;
const BOOKS_START_PERMISSION = `${NS}permission.bookkeeping_books_start_set`;
const CAPABILITY = 'northstar.ledger:capability.ledger_books_start';
const BOOKS = [
    'northstar.ledger:permission.books_configure',
    'northstar.ledger:capability.books',
];
const READ = [
    'northstar.ledger:permission.journal_read',
    'northstar.ledger:capability.journal',
];
(0, node_test_1.default)('ledger books by hand: books start through the gateway, attested and consumed once', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('ledger-books', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const tenantSlug = 'ledger-books';
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            tenantSlug,
        });
        const runtime = new pg_1.default.Pool({
            ...c,
            user: 'north_star_runtime',
            max: 3,
        });
        const issuer = new pg_1.default.Pool({
            ...c,
            user: 'north_star_approval_issuer',
            max: 1,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, tenantSlug, databaseUrl, tenantSlug);
            const companyB = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('legal_entity_create', {
                recordId: companyB,
                relations: {},
                values: {
                    [NS + 'field.legal_entity_name']: 'Second company',
                    [NS + 'field.legal_entity_code']: 'LEDGERB',
                    [NS + 'field.legal_entity_is_default']: false,
                    [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const { tenant, environment } = (await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS environment
                 FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
                WHERE tn.slug = $1`, [tenantSlug])).rows[0];
            const pointer = async () => (await pool.query('SELECT release_id AS release, fence::text AS fence FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1,$2)', [tenant, environment])).rows[0];
            /** The policy version the gateway would decide under now. */
            const policyVersion = async () => (await pool.query(`SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
                   FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS version`, [tenant, environment])).rows[0].version;
            // The released legal-entity master's table and revision column, read
            // from the storage plan as the ledger reads them.
            const master = (await pool.query(`SELECT v->>'physicalTableName' AS "tableName", v#>>'{optimisticRevision,column}' AS column
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                   AND blob.artifact_kind = 'projectionChunk'
                 CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
                WHERE (p.tenant_id, p.environment_id) = ($1,$2)
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
                  AND v ? 'legalEntityMaster'`, [tenant, environment])).rows;
            strict_1.default.equal(master.length, 1, 'one released legal-entity master');
            const quoted = (name) => `"${name.replaceAll('"', '""')}"`;
            /** The company record's stored revision. */
            const revisionOf = async (company) => Number((await pool.query(`SELECT ${quoted(master[0].column)}::text AS revision
                     FROM north_star_module.${quoted(master[0].tableName)}
                    WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, company])).rows[0].revision);
            const policyRole = async (grants) => {
                const id = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenant, environment, id, `ledger_${id.slice(0, 8)}`]);
                for (const [permission, resource] of grants)
                    await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenant, environment, id, permission, resource]);
                return id;
            };
            const member = async (principal, role, company) => pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [tenant, environment, principal, role, company]);
            const books = await policyRole([BOOKS]);
            const reading = await policyRole([READ]);
            const scopedA = (0, node_crypto_1.randomUUID)(), unscoped = (0, node_crypto_1.randomUUID)(), reader = (0, node_crypto_1.randomUUID)();
            await member(scopedA, books, agent_world_js_1.COMPANY);
            await member(unscoped, books, null);
            await member(reader, reading, null);
            const inputOf = async (call) => ({
                arguments: {
                    date: call.date ?? '2026-01-01',
                    expectedPrior: call.expectedPrior ?? null,
                },
                expectedRevision: call.revision ?? (await revisionOf(call.company)),
                recordId: call.company,
            });
            const factsOf = async (call) => {
                const current = await pointer();
                return {
                    capability: CAPABILITY,
                    principal: call.who,
                    human: call.who,
                    release: current.release,
                    fence: call.fence ?? current.fence,
                    operation: BOOKS_START,
                    key: (0, node_crypto_1.randomUUID)(),
                    channel: 'UI',
                    policy: await policyVersion(),
                };
            };
            /** Attests a grant as the issuer role, saying exactly `facts`. */
            const attest = (grant, facts, input) => issuer.query('SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [
                grant,
                facts.capability,
                tenant,
                environment,
                facts.principal,
                facts.human,
                facts.release,
                facts.fence,
                facts.operation,
                facts.key,
                JSON.stringify(input),
                facts.channel,
            ]);
            const apply = (client, grant, facts, input) => client.query('SELECT platform.ledger_apply_books_start($1,$2,$3,$4,$5,$6,$7,$8) AS result', [
                grant,
                facts.release,
                facts.fence,
                facts.operation,
                facts.key,
                facts.channel,
                facts.policy,
                JSON.stringify(input),
            ]);
            const as = async (who, work) => {
                const client = await runtime.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [tenant, environment, who]);
                    return await work(client);
                }
                finally {
                    await client.query('ROLLBACK').catch(() => undefined);
                    client.release();
                }
            };
            /** The refusal text, or "admitted", so a red names what happened. */
            const settled = (pending) => pending.then(() => 'admitted', (error) => String(error.message));
            /**
             * One attested apply as `call.who`, in a transaction that is rolled
             * back. `attested` changes what the grant says and `applied` what
             * the apply presents; `input` is the applied input and
             * `attestedInput` the grant's (the same unless given); `between`
             * runs after the attestation.
             */
            const tryApply = async (call, change = {}) => {
                const facts = await factsOf(call);
                const input = change.input ?? (await inputOf(call));
                const grant = (0, node_crypto_1.randomUUID)();
                await attest(grant, { ...facts, ...change.attested }, change.attestedInput ?? input);
                await change.between?.();
                return as(call.who, async (client) => {
                    await client.query('BEGIN');
                    return settled(apply(client, grant, { ...facts, ...change.applied }, input));
                });
            };
            const booksStart = async (company) => (await pool.query("SELECT to_char(books_start,'YYYY-MM-DD') AS day FROM platform.ledger_companies WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)", [tenant, environment, company])).rows[0]?.day ?? null;
            await t.test('a forced COMMIT cannot persist a rehearsal marker', async () => {
                const attempt = (0, node_crypto_1.randomUUID)();
                const outcome = await as(scopedA, async (client) => {
                    await client.query('BEGIN');
                    await client.query("SELECT platform.begin_record_writer_attempt($1,'rehearsal')", [attempt]);
                    return settled(client.query('COMMIT'));
                });
                strict_1.default.equal((await pool.query('SELECT 1 FROM platform.record_writer_attempts WHERE attempt_id=$1', [attempt])).rowCount, 0, 'a forced COMMIT persisted a rehearsal');
                strict_1.default.equal(outcome, 'import.rehearsalCannotCommit');
            });
            await t.test('only the matching transaction can spend an attested attempt grant', async () => {
                const call = { who: scopedA, company: agent_world_js_1.COMPANY };
                const facts = await factsOf(call);
                const input = await inputOf(call);
                const attempt = (0, node_crypto_1.randomUUID)();
                const grant = (0, node_crypto_1.randomUUID)();
                await issuer.query('SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', [
                    grant,
                    facts.capability,
                    tenant,
                    environment,
                    facts.principal,
                    facts.human,
                    facts.release,
                    facts.fence,
                    facts.operation,
                    facts.key,
                    JSON.stringify(input),
                    facts.channel,
                    'rehearsal',
                    attempt,
                ]);
                const request = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                    tenantId: tenant,
                    environmentId: environment,
                    principalId: scopedA,
                })).enter({});
                const deferred = await settled((0, record_writer_transaction_js_1.rehearseRecordWrites)(runtime, request, attempt, (client) => apply(client, grant, facts, input)));
                strict_1.default.equal(deferred, 'ledger.receiptUnverified', 'rehearsal missed the deferred writer refusal');
                const spend = (mode, id = attempt, selectedGrant = grant) => as(scopedA, async (client) => {
                    await client.query('BEGIN');
                    if (mode)
                        await client.query('SELECT platform.begin_record_writer_attempt($1,$2)', [id, mode]);
                    return settled(apply(client, selectedGrant, facts, input));
                });
                strict_1.default.equal(await spend('rehearsal'), 'admitted', 'the matching rehearsal could not run the real apply');
                strict_1.default.equal(await spend(), 'import.grantAttemptMismatch', 'an unmarked transaction spent a rehearsal grant');
                strict_1.default.equal(await spend('commit'), 'import.grantAttemptMismatch', 'a commit spent a rehearsal grant');
                strict_1.default.equal(await spend('rehearsal', (0, node_crypto_1.randomUUID)()), 'import.grantAttemptMismatch', 'another attempt spent the rehearsal grant');
                const interactive = (0, node_crypto_1.randomUUID)();
                await attest(interactive, facts, input);
                strict_1.default.equal(await spend('rehearsal', attempt, interactive), 'import.grantAttemptMismatch', 'a rehearsal spent an interactive grant');
                strict_1.default.equal(await spend(undefined, attempt, interactive), 'admitted');
                strict_1.default.equal(await booksStart(agent_world_js_1.COMPANY), null);
            });
            await t.test('an attested request applies, and only the exact request it was attested for', async () => {
                const call = { who: scopedA, company: agent_world_js_1.COMPANY };
                strict_1.default.equal(await tryApply(call), 'admitted');
                const attestedInput = await inputOf(call);
                const other = await tryApply(call, {
                    attestedInput,
                    input: {
                        ...attestedInput,
                        arguments: { date: '2026-02-01', expectedPrior: null },
                    },
                });
                strict_1.default.match(other, /ledger\.approvalRequired/u, `an apply ran on a grant attested for another input: ${other}`);
            });
            const mismatches = [
                ['principal', unscoped, 'another principal'],
                [
                    'operation',
                    `${NS}operation.legal_entity_update`,
                    'another operation',
                ],
                ['key', (0, node_crypto_1.randomUUID)(), 'another request key'],
                ['channel', 'API', 'another channel'],
                ['release', (0, node_crypto_1.randomUUID)(), 'another release'],
            ];
            for (const [fact, other, label] of mismatches)
                await t.test(`a grant attested for ${label} never applies`, async () => {
                    const attested = {};
                    attested[fact] = other;
                    // The principal's grant names that principal as its human.
                    if (fact === 'principal')
                        attested.human = other;
                    const outcome = await tryApply({ who: scopedA, company: agent_world_js_1.COMPANY }, { attested });
                    strict_1.default.match(outcome, /ledger\.approvalRequired/u, `a grant attested for ${label} applied: ${outcome}`);
                });
            await t.test('a grant attested for another ledger capability never applies in books start', async () => {
                const outcome = await tryApply({ who: scopedA, company: agent_world_js_1.COMPANY }, {
                    attested: {
                        capability: 'northstar.ledger:capability.general_ledger',
                    },
                });
                strict_1.default.match(outcome, /ledger\.approvalRequired/u, `books start consumed a grant attested for the post: ${outcome}`);
            });
            await t.test('an attested grant is consumed once', async () => {
                const call = { who: scopedA, company: agent_world_js_1.COMPANY };
                const facts = await factsOf(call);
                const input = await inputOf(call);
                const grant = (0, node_crypto_1.randomUUID)();
                await attest(grant, facts, input);
                const second = await as(scopedA, async (client) => {
                    await client.query('BEGIN');
                    await apply(client, grant, facts, input);
                    return settled(apply(client, grant, facts, input));
                });
                strict_1.default.match(second, /ledger\.approvalSpent/u, `a consumed grant applied again: ${second}`);
            });
            await t.test('an unconsumed grant expires 15 minutes after its attestation', async () => {
                const call = { who: scopedA, company: agent_world_js_1.COMPANY };
                const facts = await factsOf(call);
                const input = await inputOf(call);
                const grant = (0, node_crypto_1.randomUUID)();
                // Attested 16 minutes ago, written directly: an UPDATE of
                // attested_at is refused (ledger.grantImmutable).
                await pool.query(`INSERT INTO platform.ledger_approval_grants (tenant_id, environment_id, grant_id, capability_id,
                   principal_id, human_id, release_id, fence, operation_id, request_key, input, channel, attested_at)
                 VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11, clock_timestamp() - interval '16 minutes')`, [
                    tenant,
                    environment,
                    grant,
                    facts.capability,
                    facts.principal,
                    facts.release,
                    facts.fence,
                    facts.operation,
                    facts.key,
                    JSON.stringify(input),
                    facts.channel,
                ]);
                const outcome = await as(scopedA, async (client) => {
                    await client.query('BEGIN');
                    return settled(apply(client, grant, facts, input));
                });
                strict_1.default.match(outcome, /ledger\.approvalExpired/u, `a grant attested 16 minutes ago applied: ${outcome}`);
            });
            await t.test('a principal scoped to one company is refused on another company of the tenant', async () => {
                const outcome = await tryApply({
                    who: scopedA,
                    company: companyB,
                });
                strict_1.default.match(outcome, /ledger\.unavailable/u, `a principal scoped to company A started company B's books: ${outcome}`);
            });
            await t.test('a company must be a live record of the released legal-entity master', async () => {
                const outcome = await tryApply({
                    who: unscoped,
                    company: (0, node_crypto_1.randomUUID)(),
                    revision: 1,
                });
                strict_1.default.match(outcome, /ledger\.unavailable/u, `an unscoped member started books for a company that does not exist: ${outcome}`);
            });
            await t.test('a read permission never authorizes a books change', async () => {
                const outcome = await tryApply({ who: reader, company: agent_world_js_1.COMPANY });
                strict_1.default.match(outcome, /ledger\.unavailable/u, `a journal reader started books: ${outcome}`);
            });
            await t.test('a grant attested under an earlier release fence never applies', async () => {
                const stale = String(BigInt((await pointer()).fence) - 1n);
                const outcome = await tryApply({
                    who: scopedA,
                    company: agent_world_js_1.COMPANY,
                    fence: stale,
                });
                strict_1.default.match(outcome, /ledger\.staleRelease/u, `a grant applied under a moved release fence: ${outcome}`);
            });
            await t.test('a confirmation against another company revision never applies', async () => {
                const outcome = await tryApply({
                    who: scopedA,
                    company: agent_world_js_1.COMPANY,
                    revision: (await revisionOf(agent_world_js_1.COMPANY)) + 1,
                });
                strict_1.default.match(outcome, /ledger\.staleRevision/u, `books start applied against a company revision it was not confirmed on: ${outcome}`);
            });
            await t.test('a decision under a policy version that has since moved never applies', async () => {
                const outcome = await tryApply({ who: scopedA, company: agent_world_js_1.COMPANY }, 
                // A grant written after the decision moves the epoch.
                { between: () => policyRole([READ]) });
                strict_1.default.match(outcome, /ledger\.stalePolicy/u, `books start applied under a policy version that had moved: ${outcome}`);
            });
            await t.test('books start replaces only the value the person expected', async () => {
                const outcome = await tryApply({
                    who: scopedA,
                    company: agent_world_js_1.COMPANY,
                    expectedPrior: '2025-01-01',
                });
                strict_1.default.match(outcome, /ledger\.priorChanged/u, `books start replaced a value the person did not see: ${outcome}`);
            });
            await t.test('a blank or missing expectedPrior means no books start yet, as a Task left blank sends', async () => {
                const call = { who: scopedA, company: agent_world_js_1.COMPANY };
                for (const args of [
                    { date: '2026-01-01', expectedPrior: '' },
                    { date: '2026-01-01' },
                ]) {
                    const input = { ...(await inputOf(call)), arguments: args };
                    strict_1.default.equal(await tryApply(call, { input }), 'admitted', JSON.stringify(args));
                }
            });
            await t.test('only the issuer attests and only north_star_runtime applies', async () => {
                const { rows } = await pool.query(`SELECT r.rolname || ' ' || f AS entry FROM pg_roles r CROSS JOIN unnest($1::text[]) f
                  WHERE NOT r.rolsuper AND r.oid <> (SELECT proowner FROM pg_proc WHERE oid = f::regprocedure)
                    AND has_function_privilege(r.oid, f::regprocedure, 'EXECUTE') ORDER BY 1`, [
                    [
                        'platform.ledger_attest_approval(uuid,text,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text)',
                        'platform.ledger_apply_books_start(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                        'platform.ledger_apply_account_put(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                        'platform.ledger_apply_chart_setup(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                        'north_star_internal.ledger_consume_grant(uuid,text,uuid,bigint,text,uuid,jsonb,text)',
                        'north_star_internal.ledger_operation_access(uuid,uuid,bigint,boolean)',
                        'north_star_internal.ledger_company_live(uuid,boolean)',
                        'north_star_internal.ledger_may(uuid,text,text)',
                        'north_star_internal.ledger_release_storage()',
                        'north_star_internal.ledger_grant_immutable()',
                        'north_star_internal.ledger_grant_receipt()',
                    ],
                ]);
                strict_1.default.deepEqual(rows.map((row) => row.entry), [
                    'north_star_approval_issuer platform.ledger_attest_approval(uuid,text,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text)',
                    'north_star_runtime platform.ledger_apply_account_put(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                    'north_star_runtime platform.ledger_apply_books_start(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                    'north_star_runtime platform.ledger_apply_chart_setup(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                ], 'a ledger operation function is executable beyond its grant');
            });
            // The gateway, with the grants the product install wrote: no test
            // seeds a ledger permission for the local principal.
            const local = { headers: { authorization: 'local' } };
            const principal = await app.runtime.entry.run(local, (view) => Promise.resolve(view.principalId));
            /** Books start on company A through the gateway: 'succeeded' or the refusal. */
            const viaGateway = async (date) => {
                const input = {
                    arguments: { date, expectedPrior: await booksStart(agent_world_js_1.COMPANY) },
                    expectedRevision: await revisionOf(agent_world_js_1.COMPANY),
                    recordId: agent_world_js_1.COMPANY,
                };
                return app.runtime.entry
                    .run(local, (view) => app.runtime.operationGateway.invoke(view, {
                    confirmationGrant: app.runtime.operationMediation.issueConfirmationGrant(view, BOOKS_START, input),
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    input,
                    operationId: BOOKS_START,
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                }, app.runtime.operationMediation.issueInvocation(view, 'UI')))
                    .then((result) => result.outcome === 'succeeded'
                    ? 'succeeded'
                    : `${result.outcome} ${String(result.unsupportedReason)}`, (error) => `${String(error.message)} ${String(error.code)}`);
            };
            /** The latest books-start trust receipt's change and policy version. */
            const lastReceipt = async () => (await pool.query(`SELECT i.policy_version AS policy, d.changes->0->>'fieldId' AS field,
                        d.changes->0->'oldState'->>'state' AS old, d.changes->0->'oldState'->>'value' AS "oldValue",
                        d.changes->0->'newState'->>'value' AS value
                   FROM platform.ledger_approval_grants g
                   JOIN platform.trust_action_invocations i
                     ON (i.tenant_id, i.environment_id, i.invocation_id) = (g.tenant_id, g.environment_id, g.invocation_id)
                   JOIN platform.trust_business_change_documents d
                     ON (d.tenant_id, d.environment_id, d.change_document_id) = (i.tenant_id, i.environment_id, i.change_document_id)
                  WHERE (g.tenant_id, g.environment_id) = ($1,$2) AND g.operation_id = $3 AND i.outcome = 'SUCCEEDED'
                    AND d.record_id = $4
                  ORDER BY g.consumed_at DESC LIMIT 1`, [tenant, environment, BOOKS_START, agent_world_js_1.COMPANY])).rows[0];
            /** Revokes `permission` on the local principal's roles for `work`. */
            const withoutGrant = async (permission, work) => {
                const revoked = (await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
                  WHERE (g.tenant_id, g.environment_id, g.permission_id) = ($1,$2,$3) AND g.revoked_at IS NULL
                    AND g.role_id IN (SELECT m.role_id FROM platform.current_policy_memberships m
                      WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1,$2,$4) AND m.revoked_at IS NULL)
                  RETURNING g.role_id AS role`, [tenant, environment, permission, principal])).rows.map((row) => row.role);
                try {
                    return await work();
                }
                finally {
                    await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                  WHERE (tenant_id, environment_id, permission_id) = ($1,$2,$3) AND role_id = ANY($4::uuid[])`, [tenant, environment, permission, revoked]);
                }
            };
            await t.test('a role granted books start receives the ledger permission it needs, and books start commits with its evidence', async () => {
                const first = await viaGateway('2026-01-01');
                strict_1.default.equal(first, 'succeeded', `books start through the gateway was refused: ${first}`);
                strict_1.default.equal(await booksStart(agent_world_js_1.COMPANY), '2026-01-01');
                strict_1.default.deepEqual(await lastReceipt(), {
                    policy: await policyVersion(),
                    field: 'northstar.ledger.fact.booksStart',
                    old: 'ABSENT',
                    oldValue: null,
                    value: '2026-01-01',
                }, 'the first books start receipt does not record its change and policy version');
                const second = await viaGateway('2026-02-01');
                strict_1.default.equal(second, 'succeeded', second);
                strict_1.default.deepEqual(await lastReceipt(), {
                    policy: await policyVersion(),
                    field: 'northstar.ledger.fact.booksStart',
                    old: 'VALUE',
                    oldValue: '2026-01-01',
                    value: '2026-02-01',
                }, 'the change document did not record the books start it replaced');
            });
            await t.test('the books-start permission without the ledger grant is refused by the ledger', async () => {
                const outcome = await withoutGrant(BOOKS[0], () => viaGateway('2026-03-01'));
                strict_1.default.match(outcome, /ledger\.unavailable/u, `a role without the ledger grant started books: ${outcome}`);
            });
            await t.test('the ledger grant without the books-start permission is refused by the gateway', async () => {
                const outcome = await withoutGrant(BOOKS_START_PERMISSION, () => viaGateway('2026-03-01'));
                strict_1.default.match(outcome, /SEMANTIC_OPERATION_POLICY_DENIED/u, `a role without the books-start permission started books: ${outcome}`);
            });
            // Putting an account (1a-ii). Company C's books are started by a
            // fixture row, not by books start, so no books-start control can
            // change what these tests see; one account (code 1000) is seeded the
            // same way. Every SQL test rolls back; only the gateway test commits
            // (code 1200).
            const companyC = (0, node_crypto_1.randomUUID)();
            const createdC = await world.invoke('legal_entity_create', {
                recordId: companyC,
                relations: {},
                values: {
                    [NS + 'field.legal_entity_name']: 'Third company',
                    [NS + 'field.legal_entity_code']: 'LEDGERC',
                    [NS + 'field.legal_entity_is_default']: false,
                    [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(createdC.outcome, 'succeeded', JSON.stringify(createdC));
            await pool.query(`INSERT INTO platform.ledger_companies (tenant_id, environment_id, company_id, books_start)
               VALUES ($1,$2,$3,'2026-01-01');
             INSERT INTO platform.ledger_entry_counters (tenant_id, environment_id, company_id) VALUES ($1,$2,$3);
             INSERT INTO platform.ledger_accounts (tenant_id, environment_id, company_id, account_id, account_code, kind_role_id, active, label)
               VALUES ($1,$2,$3,gen_random_uuid(),'1000','northstar.ledger:role.cash',true,'Bank');`.replaceAll(/\$([123])/gu, (_, n) => `'${[tenant, environment, companyC][Number(n) - 1]}'::uuid`));
            const ACCOUNT_PUT = `${NS}operation.bookkeeping_account_put`;
            const ACCOUNT_PUT_CAPABILITY = 'northstar.ledger:capability.ledger_account_put';
            const putInputOf = async (call) => ({
                arguments: {
                    code: call.code ?? '1100',
                    kind: 'cash',
                    label: call.label ?? 'Petty cash',
                    active: call.active ?? 'yes',
                    expectedLabel: call.expectedLabel ?? null,
                    expectedActive: call.expectedActive ?? null,
                },
                expectedRevision: call.revision ?? (await revisionOf(call.company)),
                recordId: call.company,
            });
            const applyPut = (client, grant, facts, input) => client.query('SELECT platform.ledger_apply_account_put($1,$2,$3,$4,$5,$6,$7,$8) AS result', [
                grant,
                facts.release,
                facts.fence,
                facts.operation,
                facts.key,
                facts.channel,
                facts.policy,
                JSON.stringify(input),
            ]);
            /** One attested account put, rolled back: the result or the refusal. */
            const tryPut = async (call, change = {}) => {
                const facts = {
                    ...(await factsOf({ who: call.who, company: call.company })),
                    capability: ACCOUNT_PUT_CAPABILITY,
                    operation: ACCOUNT_PUT,
                };
                const input = await putInputOf(call);
                const grant = (0, node_crypto_1.randomUUID)();
                await attest(grant, { ...facts, ...change.attested }, input);
                return as(call.who, async (client) => {
                    await client.query('BEGIN');
                    return applyPut(client, grant, { ...facts, ...change.applied }, input).then((result) => result.rows[0].result, (error) => String(error.message));
                });
            };
            const outcomeOf = (result) => typeof result === 'string' ? result : 'admitted';
            await t.test('an account put creates an account under a generated ID and changes the account the person expected', async () => {
                const created = await tryPut({
                    who: unscoped,
                    company: companyC,
                });
                strict_1.default.equal(typeof created, 'object', String(created));
                const changes = created.changes;
                const fact = (name) => changes.find((c) => c.fact === name);
                strict_1.default.equal(fact('accountId')?.old, null);
                strict_1.default.match(String(fact('accountId')?.new), /^[0-9a-f-]{36}$/u);
                strict_1.default.deepEqual(fact('accountKind'), {
                    fact: 'accountKind',
                    old: null,
                    new: 'northstar.ledger:role.cash',
                });
                const renamed = await tryPut({
                    who: unscoped,
                    company: companyC,
                    code: '1000',
                    label: 'Main bank',
                    active: 'no',
                    expectedLabel: 'Bank',
                    expectedActive: 'yes',
                });
                strict_1.default.equal(typeof renamed, 'object', String(renamed));
                const renamedChanges = renamed.changes;
                strict_1.default.deepEqual(renamedChanges.filter((c) => ['accountLabel', 'accountActive'].includes(c.fact)), [
                    { fact: 'accountLabel', old: 'Bank', new: 'Main bank' },
                    { fact: 'accountActive', old: 'yes', new: 'no' },
                ]);
            });
            await t.test('an account put replaces only the account the person expected', async () => {
                const outcome = outcomeOf(await tryPut({
                    who: unscoped,
                    company: companyC,
                    code: '1000',
                    label: 'Main bank',
                    expectedLabel: 'Cash box',
                    expectedActive: 'yes',
                }));
                strict_1.default.match(outcome, /ledger\.priorChanged/u, `an account put replaced an account the person did not expect: ${outcome}`);
            });
            await t.test('a grant attested for another ledger capability never applies in an account put', async () => {
                const outcome = outcomeOf(await tryPut({ who: unscoped, company: companyC }, { attested: { capability: CAPABILITY } }));
                strict_1.default.match(outcome, /ledger\.approvalRequired/u, `an account put consumed a grant attested for books start: ${outcome}`);
            });
            await t.test('a read permission never authorizes an account put', async () => {
                const outcome = outcomeOf(await tryPut({ who: reader, company: companyC }));
                strict_1.default.match(outcome, /ledger\.unavailable/u, `a journal reader put an account: ${outcome}`);
            });
            await t.test('an account put against another company revision never applies', async () => {
                const outcome = outcomeOf(await tryPut({
                    who: unscoped,
                    company: companyC,
                    revision: (await revisionOf(companyC)) + 1,
                }));
                strict_1.default.match(outcome, /ledger\.staleRevision/u, `an account put applied against a company revision it was not confirmed on: ${outcome}`);
            });
            await t.test('an account put decided under a policy version that has since moved never applies', async () => {
                const outcome = outcomeOf(await tryPut({ who: unscoped, company: companyC }, { applied: { policy: 'northstar.current-policy/987654321' } }));
                strict_1.default.match(outcome, /ledger\.stalePolicy/u, `an account put applied under a policy version that had moved: ${outcome}`);
            });
            await t.test('an account put before books start refuses by name', async () => {
                const outcome = outcomeOf(await tryPut({ who: unscoped, company: companyB }));
                strict_1.default.match(outcome, /ledger\.booksNotStarted/u, `an account put before books start was not refused by name: ${outcome}`);
            });
            await t.test('an account put of an unknown kind refuses by name', async () => {
                const facts = {
                    ...(await factsOf({ who: unscoped, company: companyC })),
                    capability: ACCOUNT_PUT_CAPABILITY,
                    operation: ACCOUNT_PUT,
                };
                const input = await putInputOf({
                    who: unscoped,
                    company: companyC,
                });
                input.arguments.kind = 'no_such_kind';
                const grant = (0, node_crypto_1.randomUUID)();
                await attest(grant, facts, input);
                const outcome = await as(unscoped, async (client) => {
                    await client.query('BEGIN');
                    return settled(applyPut(client, grant, facts, input));
                });
                strict_1.default.match(outcome, /ledger\.unknownAccountKind/u, `an account of an unknown kind was not refused by name: ${outcome}`);
            });
            await t.test('a role granted account put receives the ledger permission it needs, and an account put commits with its evidence', async () => {
                const input = {
                    arguments: {
                        code: '1200',
                        kind: 'cash',
                        label: 'Savings',
                        active: 'yes',
                        expectedLabel: null,
                        expectedActive: null,
                    },
                    expectedRevision: await revisionOf(companyC),
                    recordId: companyC,
                };
                const outcome = await app.runtime.entry
                    .run(local, (view) => app.runtime.operationGateway.invoke(view, {
                    confirmationGrant: app.runtime.operationMediation.issueConfirmationGrant(view, ACCOUNT_PUT, input),
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    input,
                    operationId: ACCOUNT_PUT,
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                }, app.runtime.operationMediation.issueInvocation(view, 'UI')))
                    .then((result) => result.outcome === 'succeeded'
                    ? 'succeeded'
                    : `${result.outcome} ${String(result.unsupportedReason)}`, (error) => `${String(error.message)} ${String(error.code)}`);
                strict_1.default.equal(outcome, 'succeeded', `an account put through the gateway was refused: ${outcome}`);
                const { rows } = await pool.query(`SELECT jsonb_object_agg(c->>'fieldId', c->'newState'->>'value') AS facts
                   FROM platform.ledger_approval_grants g
                   JOIN platform.trust_action_invocations i
                     ON (i.tenant_id, i.environment_id, i.invocation_id) = (g.tenant_id, g.environment_id, g.invocation_id)
                   JOIN platform.trust_business_change_documents d
                     ON (d.tenant_id, d.environment_id, d.change_document_id) = (i.tenant_id, i.environment_id, i.change_document_id)
                   CROSS JOIN jsonb_array_elements(d.changes) c
                  WHERE (g.tenant_id, g.environment_id, g.operation_id) = ($1,$2,$3) AND d.record_id = $4`, [tenant, environment, ACCOUNT_PUT, companyC]);
                strict_1.default.deepEqual([
                    rows[0]?.facts['northstar.ledger.fact.accountCode'],
                    rows[0]?.facts['northstar.ledger.fact.accountLabel'],
                ], ['1200', 'Savings'], 'the account put receipt does not record the account it created');
            });
            // Last of the account puts: under its control the commit succeeds.
            await t.test('a consumed account-put grant never commits without its trust receipt', async () => {
                const facts = {
                    ...(await factsOf({ who: unscoped, company: companyC })),
                    capability: ACCOUNT_PUT_CAPABILITY,
                    operation: ACCOUNT_PUT,
                };
                const input = await putInputOf({
                    who: unscoped,
                    company: companyC,
                    code: '1900',
                });
                const grant = (0, node_crypto_1.randomUUID)();
                await attest(grant, facts, input);
                const outcome = await as(unscoped, async (client) => {
                    await client.query('BEGIN');
                    await applyPut(client, grant, facts, input);
                    return settled(client.query('COMMIT'));
                });
                strict_1.default.match(outcome, /ledger\.receiptUnverified/u, `a consumed account-put grant committed with no trust receipt: ${outcome}`);
            });
            // Setting up a chart (1a-ii). Companies D and E have books started by
            // a fixture row and no accounts; company C's seeded account 1000 is
            // a starter code. SQL tests on D roll back, the gateway test commits
            // on E, and the receipt test on D runs last.
            const startedCompany = async (name, code) => {
                const id = (0, node_crypto_1.randomUUID)();
                const made = await world.invoke('legal_entity_create', {
                    recordId: id,
                    relations: {},
                    values: {
                        [NS + 'field.legal_entity_name']: name,
                        [NS + 'field.legal_entity_code']: code,
                        [NS + 'field.legal_entity_is_default']: false,
                        [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                await pool.query("INSERT INTO platform.ledger_companies (tenant_id, environment_id, company_id, books_start) VALUES ($1,$2,$3,'2026-01-01')", [tenant, environment, id]);
                await pool.query('INSERT INTO platform.ledger_entry_counters (tenant_id, environment_id, company_id) VALUES ($1,$2,$3)', [tenant, environment, id]);
                return id;
            };
            const companyD = await startedCompany('Fourth company', 'LEDGERD');
            const companyE = await startedCompany('Fifth company', 'LEDGERE');
            const CHART_SETUP = `${NS}operation.bookkeeping_chart_setup`;
            const CHART_CAPABILITY = 'northstar.ledger:capability.ledger_chart_setup';
            const chartInputOf = async (call) => ({
                arguments: {
                    starter: call.starter ?? 'canada',
                    version: call.version ?? '1',
                    jurisdiction: call.jurisdiction ?? 'CA-BC',
                },
                expectedRevision: call.revision ?? (await revisionOf(call.company)),
                recordId: call.company,
            });
            const applyChart = (client, grant, facts, input) => client.query('SELECT platform.ledger_apply_chart_setup($1,$2,$3,$4,$5,$6,$7,$8) AS result', [
                grant,
                facts.release,
                facts.fence,
                facts.operation,
                facts.key,
                facts.channel,
                facts.policy,
                JSON.stringify(input),
            ]);
            const chartFacts = async (call) => ({
                ...(await factsOf({ who: call.who, company: call.company })),
                capability: CHART_CAPABILITY,
                operation: CHART_SETUP,
            });
            /** One attested chart setup, rolled back: the fact names or the refusal. */
            const tryChart = async (call, change = {}) => {
                const facts = await chartFacts(call);
                const input = await chartInputOf(call);
                const grant = (0, node_crypto_1.randomUUID)();
                await attest(grant, { ...facts, ...change.attested }, input);
                return as(call.who, async (client) => {
                    await client.query('BEGIN');
                    return applyChart(client, grant, { ...facts, ...change.applied }, input).then((result) => result.rows[0].result.changes.map((c) => c.fact), (error) => String(error.message));
                });
            };
            const chartOutcome = (result) => typeof result === 'string' ? result : 'admitted';
            await t.test('a chart setup adds the starter accounts of the chosen province', async () => {
                const facts = await tryChart({
                    who: unscoped,
                    company: companyD,
                });
                strict_1.default.ok(Array.isArray(facts), String(facts));
                strict_1.default.equal(facts[0], 'chartStarter');
                strict_1.default.ok(facts.includes('account1000'), 'the country rows');
                strict_1.default.ok(facts.includes('account2110'), 'the BC row');
                strict_1.default.ok(!facts.includes('account2120'), 'not the SK row');
                strict_1.default.ok(!facts.includes('account2130'), 'not the MB row');
                strict_1.default.ok(!facts.includes('account1200') &&
                    !facts.includes('account2350'));
                const v2 = await tryChart({
                    who: unscoped,
                    company: companyD,
                    version: '2',
                });
                strict_1.default.ok(Array.isArray(v2), String(v2));
                strict_1.default.deepEqual(v2.sort(), [...facts, 'account1200', 'account2350'].sort());
            });
            await t.test('a chart setup never overwrites an account: a starter code in use refuses the whole chart', async () => {
                const outcome = chartOutcome(await tryChart({ who: unscoped, company: companyC }));
                strict_1.default.match(outcome, /ledger\.chartCodeTaken/u, `a chart setup over an account in use was not refused by name: ${outcome}`);
            });
            await t.test('a grant attested for another ledger capability never applies in a chart setup', async () => {
                const outcome = chartOutcome(await tryChart({ who: unscoped, company: companyD }, { attested: { capability: ACCOUNT_PUT_CAPABILITY } }));
                strict_1.default.match(outcome, /ledger\.approvalRequired/u, `a chart setup consumed a grant attested for account put: ${outcome}`);
            });
            await t.test('a read permission never authorizes a chart setup', async () => {
                const outcome = chartOutcome(await tryChart({ who: reader, company: companyD }));
                strict_1.default.match(outcome, /ledger\.unavailable/u, `a journal reader set up a chart: ${outcome}`);
            });
            await t.test('a chart setup against another company revision never applies', async () => {
                const outcome = chartOutcome(await tryChart({
                    who: unscoped,
                    company: companyD,
                    revision: (await revisionOf(companyD)) + 1,
                }));
                strict_1.default.match(outcome, /ledger\.staleRevision/u, `a chart setup applied against a company revision it was not confirmed on: ${outcome}`);
            });
            await t.test('a chart setup decided under a policy version that has since moved never applies', async () => {
                const outcome = chartOutcome(await tryChart({ who: unscoped, company: companyD }, { applied: { policy: 'northstar.current-policy/987654321' } }));
                strict_1.default.match(outcome, /ledger\.stalePolicy/u, `a chart setup applied under a policy version that had moved: ${outcome}`);
            });
            await t.test('a chart setup before books start refuses by name', async () => {
                const outcome = chartOutcome(await tryChart({ who: unscoped, company: companyB }));
                strict_1.default.match(outcome, /ledger\.chartBeforeBooksStart/u, `a chart setup before books start was not refused by name: ${outcome}`);
            });
            await t.test('an unknown starter or jurisdiction refuses by name', async () => {
                const outcome = chartOutcome(await tryChart({
                    who: unscoped,
                    company: companyD,
                    jurisdiction: 'ZZ',
                }));
                strict_1.default.match(outcome, /ledger\.unknownStarter/u, `an unknown starter was not refused by name: ${outcome}`);
            });
            await t.test('a role granted chart setup receives the ledger permission it needs, and a chart setup commits with its evidence', async () => {
                const input = await chartInputOf({
                    who: unscoped,
                    company: companyE,
                    jurisdiction: 'CA',
                });
                const outcome = await app.runtime.entry
                    .run(local, (view) => app.runtime.operationGateway.invoke(view, {
                    confirmationGrant: app.runtime.operationMediation.issueConfirmationGrant(view, CHART_SETUP, input),
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    input,
                    operationId: CHART_SETUP,
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                }, app.runtime.operationMediation.issueInvocation(view, 'UI')))
                    .then((result) => result.outcome === 'succeeded'
                    ? 'succeeded'
                    : `${result.outcome} ${String(result.unsupportedReason)}`, (error) => `${String(error.message)} ${String(error.code)}`);
                strict_1.default.equal(outcome, 'succeeded', `a chart setup through the gateway was refused: ${outcome}`);
                const { rows } = await pool.query(`SELECT (SELECT c->'newState'->>'value' FROM jsonb_array_elements(d.changes) c
                          WHERE c->>'fieldId' = 'northstar.ledger.fact.chartStarter') AS starter,
                        (SELECT count(*) FROM platform.ledger_accounts a
                          WHERE (a.tenant_id, a.environment_id, a.company_id) = ($1,$2,$4))::text AS accounts
                   FROM platform.ledger_approval_grants g
                   JOIN platform.trust_action_invocations i
                     ON (i.tenant_id, i.environment_id, i.invocation_id) = (g.tenant_id, g.environment_id, g.invocation_id)
                   JOIN platform.trust_business_change_documents d
                     ON (d.tenant_id, d.environment_id, d.change_document_id) = (i.tenant_id, i.environment_id, i.change_document_id)
                  WHERE (g.tenant_id, g.environment_id, g.operation_id) = ($1,$2,$3) AND d.record_id = $5`, [tenant, environment, CHART_SETUP, companyE, companyE]);
                strict_1.default.deepEqual(rows[0], {
                    starter: 'northstar.ledger:starter.canada@1 CA',
                    accounts: '29',
                }, 'the chart setup receipt does not record the starter it applied');
            });
            // Last of the chart setups: under its control the commit succeeds.
            await t.test('a consumed chart-setup grant never commits without its trust receipt', async () => {
                const call = { who: unscoped, company: companyD };
                const facts = await chartFacts(call);
                const input = await chartInputOf(call);
                const grant = (0, node_crypto_1.randomUUID)();
                await attest(grant, facts, input);
                const outcome = await as(unscoped, async (client) => {
                    await client.query('BEGIN');
                    await applyChart(client, grant, facts, input);
                    return settled(client.query('COMMIT'));
                });
                strict_1.default.match(outcome, /ledger\.receiptUnverified/u, `a consumed chart-setup grant committed with no trust receipt: ${outcome}`);
            });
            // The receipt the deferred check reads at commit. The runtime role
            // can insert trust rows, so these tests write a complete receipt
            // themselves (company B's creation receipt, re-keyed) with one fact
            // changed. The trust tables' deferred keys and checks all hold, so
            // only the ledger's check can refuse it.
            const template = (await pool.query(`SELECT invocation_id AS invocation FROM platform.trust_action_invocations
                WHERE (tenant_id, environment_id, action_id, outcome) = ($1,$2,$3,'SUCCEEDED')
                ORDER BY recorded_at LIMIT 1`, [tenant, environment, `${NS}operation.legal_entity_create`])).rows[0].invocation;
            const forge = async (client, invocation, who, release, receipt) => {
                const request = (0, node_crypto_1.randomUUID)();
                const ids = {
                    invocation_id: invocation,
                    request_id: request,
                    correlation_id: (0, node_crypto_1.randomUUID)(),
                    action_id: receipt.action,
                    release_id: release,
                    change_document_id: (0, node_crypto_1.randomUUID)(),
                    domain_event_id: (0, node_crypto_1.randomUUID)(),
                    outbox_id: (0, node_crypto_1.randomUUID)(),
                };
                const actor = {
                    execution_principal_kind: 'HUMAN',
                    execution_principal_id: who,
                    subject_principal_kind: null,
                    subject_principal_id: null,
                    initiating_human_id: who,
                    approving_human_id: receipt.approver,
                    delegation_id: null,
                    delegating_principal_kind: null,
                    delegating_principal_id: null,
                    delegated_to_principal_kind: null,
                    delegated_to_principal_id: null,
                };
                await client.query("SELECT set_config('north_star.request_id',$1,true)", [request]);
                const copy = async (table, change) => {
                    const inserted = await client.query(`INSERT INTO platform.${table} OVERRIDING USER VALUE
                 SELECT (jsonb_populate_record(NULL::platform.${table}, to_jsonb(t) || $4::jsonb)).*
                   FROM platform.${table} t
                  WHERE (t.tenant_id, t.environment_id, t.invocation_id) = ($1,$2,$3)`, [tenant, environment, template, JSON.stringify(change)]);
                    strict_1.default.equal(inserted.rowCount, 1, `one ${table} row copied`);
                };
                await copy('trust_action_invocations', {
                    ...ids,
                    ...actor,
                    channel: receipt.channel,
                });
                await copy('trust_business_change_documents', {
                    ...ids,
                    ...actor,
                    record_id: receipt.record,
                });
                await copy('trust_domain_events', ids);
                await copy('trust_outbox', {
                    ...ids,
                    deduplication_key: `ledger-receipt-test:${request}`,
                });
            };
            /** Applies books start on company B and commits with `receipt`. */
            const commitWith = async (receipt) => {
                const call = {
                    who: unscoped,
                    company: companyB,
                    expectedPrior: await booksStart(companyB),
                };
                const facts = await factsOf(call);
                const input = await inputOf(call);
                const grant = (0, node_crypto_1.randomUUID)();
                await attest(grant, facts, input);
                return as(unscoped, async (client) => {
                    await client.query('BEGIN');
                    const applied = await apply(client, grant, facts, input);
                    if (receipt)
                        await forge(client, applied.rows[0].result.invocationId, unscoped, facts.release, receipt);
                    return settled(client.query('COMMIT'));
                });
            };
            const exact = {
                action: BOOKS_START,
                channel: 'UI',
                approver: null,
                record: companyB,
            };
            await t.test('a receipt naming every fact of the grant verifies it at commit', async () => {
                const outcome = await commitWith(exact);
                strict_1.default.equal(outcome, 'admitted', outcome);
            });
            const wrongReceipts = [
                [
                    'another operation',
                    { action: `${NS}operation.legal_entity_update` },
                ],
                ['another channel', { channel: 'API' }],
                ['another approving human', { approver: (0, node_crypto_1.randomUUID)() }],
                ['another company record', { record: agent_world_js_1.COMPANY }],
            ];
            for (const [label, wrong] of wrongReceipts)
                await t.test(`a receipt of ${label} never verifies the grant`, async () => {
                    const outcome = await commitWith({ ...exact, ...wrong });
                    strict_1.default.match(outcome, /ledger\.receiptUnverified/u, `a receipt of ${label} verified the grant: ${outcome}`);
                });
            // Last: under its control a commit without a receipt would succeed.
            await t.test('a consumed grant never commits without its trust receipt', async () => {
                const outcome = await commitWith(null);
                strict_1.default.match(outcome, /ledger\.receiptUnverified/u, `a consumed grant committed with no trust receipt: ${outcome}`);
            });
        }
        finally {
            await issuer.end();
            await runtime.end();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
