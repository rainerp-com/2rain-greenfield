"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-287 (estimate 371 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const state = (local) => schemas_js_1.CanonicalIdSchema.parse(ns + 'state.' + local);
const posting = { posting: ['receipt'] };
(0, node_test_1.default)('posting transitions use the verified workflow consumer', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-engine-transition', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const tenantSlug = 'workflow-engine-transition';
        const compiledApplication = (0, open_item_fixture_js_1.openItemApplication)(posting);
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            databaseUrl,
            tenantSlug,
            compiledApplication,
        });
        const worker = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 2);
        const writer = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 2);
        const customization = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl,
            tenantSlug,
            compiledApplication,
            sandboxWallClockMilliseconds: 300_000,
        });
        try {
            const { tenantId, environmentId } = runtime.identity;
            const scope = { tenant_id: tenantId, environment_id: environmentId };
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug);
            const context = await (0, composed_application_runtime_js_1.trustedContext)(runtime.identity);
            const consumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(worker);
            const grants = { operations: [], queries: [] };
            // A no-effect body isolates the start. Each definition still goes through
            // the production SDK, verification, approval and activation watermark.
            for (const [workflowId, entityId, from, to] of [
                [
                    'fee-issued',
                    open_item_fixture_js_1.NOTE,
                    'custom_fee_note_draft',
                    'custom_fee_note_open',
                ],
                [
                    'receipt-issued',
                    open_item_fixture_js_1.RECEIPT,
                    'custom_receipt_draft',
                    'custom_receipt_open',
                ],
                [
                    'journal-posted',
                    ns + 'entity.bookkeeping_draft',
                    'bookkeeping_draft_state_ready',
                    'bookkeeping_draft_state_posted',
                ],
            ]) {
                const recordTypeId = schemas_js_1.CanonicalIdSchema.parse(entityId);
                const trigger = {
                    kind: 'recordTransitioned',
                    triggerVersion: 'v1',
                    recordTypeId: schemas_js_1.CanonicalIdSchema.parse(recordTypeId),
                    fromStateId: schemas_js_1.CanonicalIdSchema.parse(state(from)),
                    toStateId: schemas_js_1.CanonicalIdSchema.parse(state(to)),
                };
                const body = 'return;';
                const executable = await runtime.entry.run({ headers: { authorization: 'local' } }, async (view) => (0, workflow_compile_js_1.compileWorkflowBody)(body, (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, undefined, undefined, trigger)).executable);
                const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(writer, context, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, context, {
                    authoredBy: context.principalId,
                    body,
                    executable,
                    fixtures: [
                        {
                            event: {
                                type: 'recordTransitioned',
                                eventId: (0, node_crypto_1.randomUUID)(),
                                recordId: (0, node_crypto_1.randomUUID)(),
                                legalEntityId: agent_world_js_1.COMPANY,
                                recordTypeId: trigger.recordTypeId,
                                fromStateId: trigger.fromStateId,
                                toStateId: trigger.toStateId,
                            },
                            effects: [],
                        },
                    ],
                }));
                const proposed = await customization.service.draft({
                    kind: 'saveWorkflow',
                    workflow: {
                        schemaVersion: 'v6',
                        workflowId,
                        trigger,
                        grants,
                        bodyDigest,
                    },
                }, 'conversationalAi');
                strict_1.default.ok(proposed.status === 'drafted', JSON.stringify(proposed));
                await customization.service.approve(proposed.patchId, proposed.workflowReviewDigest);
                await customization.service.activate(proposed.patchId);
            }
            const ok = async (promise) => {
                const result = await promise;
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result;
            };
            const otherCompany = (0, node_crypto_1.randomUUID)(), party = (0, node_crypto_1.randomUUID)();
            await ok(world.invoke('legal_entity_create', {
                recordId: otherCompany,
                values: {
                    [ns + 'field.legal_entity_code']: 'X2',
                    [ns + 'field.legal_entity_name']: 'Other office',
                    [ns + 'field.legal_entity_is_default']: false,
                    [ns + 'field.legal_entity_status']: ns + 'option.legal_entity_status_active',
                },
                relations: {},
            }));
            await ok(world.invoke('custom_account_create', {
                recordId: party,
                values: { [ns + 'field.custom_account_name']: 'Client' },
                relations: {},
            }));
            await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", [tenantId, environmentId, agent_world_js_1.COMPANY]);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [tenantId, environmentId, agent_world_js_1.COMPANY]);
            for (const [code, role] of [
                ['1000', 'cash'],
                ['3000', 'owner_equity'],
                ['1100', 'receivable'],
                ['1050', 'undeposited_funds'],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [
                    tenantId,
                    environmentId,
                    agent_world_js_1.COMPANY,
                    code,
                    'northstar.ledger:role.' + role,
                ]);
            const draft = async (kind, total, company = agent_world_js_1.COMPANY) => {
                const id = (0, node_crypto_1.randomUUID)(), lineId = (0, node_crypto_1.randomUUID)();
                const field = (key) => ns + 'field.custom_' + kind + '_' + key;
                await ok(world.invoke('custom_' + kind + '_create', {
                    recordId: id,
                    legalEntityId: company,
                    values: {
                        [field('name')]: 'Follow-up',
                        [field('currency')]: 'CAD',
                        [field('document_date')]: '2026-01-15',
                        ...(kind === 'receipt' && { [field('amount')]: total }),
                    },
                    relations: {
                        [ns + 'relation.custom_' + kind + '_account']: party,
                    },
                }));
                if (kind !== 'receipt')
                    await ok(world.invoke('custom_' + kind + '_lines_create', {
                        recordId: lineId,
                        legalEntityId: company,
                        values: {
                            [field('lines_line_number')]: '1',
                            [field('lines_item')]: 'Service',
                            [field('lines_amount')]: total,
                        },
                        relations: {
                            [ns + 'relation.custom_' + kind + '_lines_parent']: id,
                        },
                    }));
                const operation = 'custom_' + kind + '_action_issue';
                const args = kind !== 'receipt'
                    ? {
                        lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)([
                            { recordId: lineId, revision: 1 },
                        ]),
                    }
                    : {
                        postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, operation, id, company)).postingDigest,
                    };
                const idempotencyKey = (0, node_crypto_1.randomUUID)();
                return {
                    id,
                    issue: () => world.invoke(operation, {
                        recordId: id,
                        expectedRevision: 1,
                        arguments: { total, ...args },
                    }, { idempotencyKey }),
                };
            };
            const starts = async (id) => (await pool.query(`SELECT i.workflow_id, i.legal_entity_id AS company, i.record_type, o.from_state, o.to_state
         FROM platform.workflow_instances i JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id,workflow_id)
         JOIN platform.record_creation_occurrences o ON o.occurrence_id=i.creation_occurrence_id AND o.record_id=i.trigger_record_id
         WHERE (i.tenant_id,i.environment_id,i.trigger_record_id)=($1,$2,$3)`, [tenantId, environmentId, id])).rows;
            const moves = async (id) => (await pool.query("SELECT from_state,to_state FROM platform.record_creation_occurrences WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND kind='transitioned' ORDER BY from_state,to_state", [tenantId, environmentId, id])).rows;
            const issueRun = (kind, company) => ({
                workflow_id: kind === 'fee_note' ? 'fee-issued' : 'receipt-issued',
                company,
                record_type: kind === 'fee_note' ? open_item_fixture_js_1.NOTE : open_item_fixture_js_1.RECEIPT,
                from_state: state('custom_' + kind + '_draft'),
                to_state: state('custom_' + kind + '_open'),
            });
            await t.test('a retried v1 issue starts once in the changed record company', async () => {
                for (const company of [agent_world_js_1.COMPANY, otherCompany]) {
                    const note = await draft('fee_note', '50', company);
                    const first = await ok(note.issue());
                    const replay = await note.issue().then((result) => result.trust, (error) => String(error));
                    strict_1.default.deepEqual(replay, first.trust, 'replay must return the original receipt');
                    await Promise.all([
                        consumer.claim(scope),
                        consumer.claim(scope),
                    ]);
                    strict_1.default.deepEqual(await starts(note.id), [issueRun('fee_note', company)], 'one issue run in the stored company');
                    strict_1.default.equal((await moves(note.id)).length, 1, 'one occurrence after receipt replay');
                }
            });
            await t.test('a v2 posting issue starts its own workflow', async () => {
                const receipt = await draft('receipt', '25');
                await ok(receipt.issue());
                await consumer.claim(scope);
                strict_1.default.deepEqual(await starts(receipt.id), [issueRun('receipt', agent_world_js_1.COMPANY)], 'missing v2 posting start');
                strict_1.default.equal((await pool.query('SELECT FROM platform.ledger_entries WHERE record_id=$1', [receipt.id])).rowCount, 1);
            });
            await t.test('a deferred refusal after the issue rolls back the move and its start', async () => {
                const receipt = await draft('receipt', '15');
                // Lose this posting's disposition after the journal write. The
                // grant's deferred check runs at commit, after the move and seal.
                await pool.query(`CREATE FUNCTION public.x2_skip_disposition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
                CREATE TRIGGER x2_skip_disposition BEFORE INSERT ON platform.open_item_post_dispositions
                FOR EACH ROW WHEN (NEW.record_id=${(0, pg_1.escapeLiteral)(receipt.id)}::uuid) EXECUTE FUNCTION public.x2_skip_disposition()`);
                const outcome = await receipt.issue().then((r) => JSON.stringify(r), (e) => String(e));
                await consumer.claim(scope);
                strict_1.default.deepEqual(await starts(receipt.id), [], 'rolled-back issue started a workflow');
                strict_1.default.deepEqual(await moves(receipt.id), [], 'rolled-back occurrence escaped');
                strict_1.default.match(outcome, /openItemPost\.missingDisposition/u, 'the issue reached the deferred refusal');
                const untouched = await world.read('custom_receipt', receipt.id);
                strict_1.default.equal(untouched.revision, 1);
                strict_1.default.equal(untouched.values[ns + 'derived_state_field.machine.custom_receipt'], state('custom_receipt_draft'));
                strict_1.default.equal((await pool.query('SELECT FROM platform.ledger_entries WHERE record_id=$1', [receipt.id])).rowCount, 0);
            });
            await t.test('void and zero-total issue report their real destinations', async () => {
                const note = await draft('fee_note', '12');
                await ok(note.issue());
                await ok(world.invoke('custom_fee_note_action_void', {
                    recordId: note.id,
                    expectedRevision: 2,
                    arguments: {},
                }));
                const zero = await draft('fee_note', '0');
                await ok(zero.issue());
                await consumer.claim(scope);
                const open = issueRun('fee_note', agent_world_js_1.COMPANY);
                strict_1.default.deepEqual(await starts(note.id), [open], 'void must not start another issue run');
                strict_1.default.deepEqual(await starts(zero.id), [], 'a zero-total issue did not enter Open');
                strict_1.default.deepEqual(await moves(note.id), [
                    { from_state: open.from_state, to_state: open.to_state },
                    {
                        from_state: open.to_state,
                        to_state: state('custom_fee_note_void'),
                    },
                ], 'the actual void edge must be recorded');
                strict_1.default.deepEqual(await moves(zero.id), [
                    {
                        from_state: open.from_state,
                        to_state: state('custom_fee_note_settled'),
                    },
                ]);
            });
            await t.test('a second part-payment commits without an equal-state occurrence', async () => {
                const note = await draft('fee_note', '100'), credit = await draft('credit_note', '60');
                await ok(note.issue());
                await ok(credit.issue());
                const applicationIds = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
                for (const [index, applicationId] of applicationIds.entries()) {
                    const outcome = await world
                        .invoke('custom_credit_application_create', {
                        recordId: credit.id,
                        expectedRevision: index + 2,
                        arguments: {
                            lines: [
                                {
                                    applicationId,
                                    target: note.id,
                                    amount: '10',
                                },
                            ],
                        },
                    })
                        .then((r) => r.outcome, (e) => String(e));
                    strict_1.default.equal(outcome, 'succeeded', 'part-payment must commit');
                }
                for (const id of [note.id, credit.id])
                    strict_1.default.equal((await moves(id)).length, 2, 'only issue and the first part-payment changed state');
                await ok(world.invoke('custom_credit_application_archive', {
                    recordId: credit.id,
                    expectedRevision: 4,
                    arguments: { applicationIds },
                }));
                for (const [id, kind] of [
                    [note.id, 'fee_note'],
                    [credit.id, 'credit_note'],
                ])
                    strict_1.default.deepEqual((await moves(id)).filter((move) => move.from_state ===
                        state('custom_' + kind + '_partially_settled')), [
                        {
                            from_state: state('custom_' + kind + '_partially_settled'),
                            to_state: state('custom_' + kind + '_open'),
                        },
                    ], 'unapply reopens each affected item');
                await consumer.claim(scope);
                strict_1.default.deepEqual(await starts(note.id), [issueRun('fee_note', agent_world_js_1.COMPANY)], 'reopening must not match the pinned issue source');
            });
            await t.test('the document posting block starts a workflow from Ready to Posted', async () => {
                const id = (0, node_crypto_1.randomUUID)(), field = (suffix) => ns + 'field.bookkeeping_draft_' + suffix;
                await ok(world.invoke('bookkeeping_draft_create', {
                    recordId: id,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [field('kind')]: ns + 'option.bookkeeping_draft_kind_manual',
                        [field('date')]: '2026-01-15',
                        [field('currency')]: 'CAD',
                    },
                    relations: {},
                }));
                for (const [index, side, code] of [
                    ['1', 'debit', '1000'],
                    ['2', 'credit', '3000'],
                ])
                    await ok(world.invoke('bookkeeping_draft_line_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [field('line_number')]: index,
                            [field('line_side')]: ns + 'option.bookkeeping_draft_line_side_' + side,
                            [field('line_account_code')]: code,
                            [field('line_amount')]: '10',
                        },
                        relations: {
                            [ns + 'relation.bookkeeping_draft_line_draft']: id,
                        },
                    }));
                await ok(world.invoke('bookkeeping_draft_ready', {
                    recordId: id,
                    expectedRevision: 1,
                }));
                await ok(world.invoke('bookkeeping_draft_post', {
                    recordId: id,
                    expectedRevision: 2,
                }));
                await consumer.claim(scope);
                strict_1.default.deepEqual(await starts(id), [
                    {
                        workflow_id: 'journal-posted',
                        company: agent_world_js_1.COMPANY,
                        record_type: ns + 'entity.bookkeeping_draft',
                        from_state: state('bookkeeping_draft_state_ready'),
                        to_state: state('bookkeeping_draft_state_posted'),
                    },
                ], 'missing document posting start');
            });
        }
        finally {
            await Promise.all([
                customization.close(),
                runtime.close(),
                worker.end(),
                writer.end(),
            ]);
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
