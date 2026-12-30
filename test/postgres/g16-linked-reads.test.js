"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-489 (estimate 270 s)
/**
 * G16-LINKED-READS skeleton: a validation rule reads a field THROUGH a to-one
 * link to a company-owned record type, always in the writer's company. Two
 * companies in one tenant: a Job in company A is checked against its linked
 * Account's credit limit in A; a link to company B's Account (with a larger
 * limit) never lets B's value admit the write, and an archived Account is
 * never read. Both refuse with the same code, whatever B's value is (no value
 * oracle). A plain link (no rule) answers B's id exactly as an unknown id (no
 * existence oracle), and a user whose Account read is scoped to company A
 * reads it for A's jobs only (the grant is checked in the source company).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const job = `${NS}:entity.custom_job`;
const jobName = `${NS}:field.custom_job_name`;
const jobAmount = `${NS}:field.custom_job_amount`;
const accountName = `${NS}:field.custom_account_name`;
const creditLimit = `${NS}:field.custom_account_credit_limit`;
const message = 'The job amount is over the account credit limit.';
const UNREADABLE = 'MODULE_VALIDATION_OPERAND_UNREADABLE';
const NOT_FOUND = 'MODULE_RELATION_TARGET_NOT_FOUND';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The refusal code of an invocation, or `accepted` when it was admitted. */
async function outcomeOf(run) {
    try {
        const result = await run();
        return `accepted:${result.outcome}`;
    }
    catch (error) {
        return String(error.code ?? error);
    }
}
(0, node_test_1.default)('a rule reads the linked record in the writer company only (G16)', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('g16-linked-reads', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'g16-linked-reads',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const { service } = opened;
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const types = await service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Account',
                        companyOwnership: 'entityOwned',
                        fields: [
                            { label: 'Name', type: 'text' },
                            { label: 'Credit limit', type: 'number' },
                        ],
                    },
                    {
                        kind: 'addRecordType',
                        label: 'Job',
                        companyOwnership: 'entityOwned',
                        fields: [
                            { label: 'Name', type: 'text' },
                            { label: 'Amount', type: 'number' },
                        ],
                    },
                    {
                        kind: 'addLink',
                        entity: job,
                        label: 'Account',
                        target: `${NS}:entity.custom_account`,
                        required: false,
                    },
                    {
                        kind: 'addLink',
                        entity: job,
                        label: 'Billing account',
                        target: `${NS}:entity.custom_account`,
                        required: false,
                    },
                ],
            }, 'declarativeEditor');
            strict_1.default.ok(types.status === 'drafted', JSON.stringify(types));
            await service.approve(types.patchId);
            await service.activate(types.patchId);
            // Compile half: the company-owned target is now offered through
            // its company-scoped get, and the drafted rule compiles.
            const target = (await service.targets()).validationTargets?.find((candidate) => candidate.entityId === job);
            const related = target?.relatedFields?.find(({ fieldId }) => fieldId === creditLimit);
            strict_1.default.ok(target && related, JSON.stringify(target));
            const rule = await service.draft((0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
                fieldId: jobAmount,
                operator: 'lessThanOrEqual',
                otherFieldId: creditLimit,
                relationId: related.relationId,
                message,
            }), 'visualBuilder');
            strict_1.default.ok(rule.status === 'drafted', JSON.stringify(rule));
            await service.approve(rule.patchId);
            await service.activate(rule.patchId);
            const otherCompany = (0, node_crypto_1.randomUUID)();
            const company = await world.invoke('legal_entity_create', {
                recordId: otherCompany,
                values: {
                    [`${NS}:field.legal_entity_code`]: 'G16-B',
                    [`${NS}:field.legal_entity_name`]: 'Second company',
                    [`${NS}:field.legal_entity_is_default`]: false,
                    [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
            const account = async (legalEntityId, limit) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const result = await world.invoke('custom_account_create', {
                    recordId,
                    legalEntityId,
                    values: {
                        [accountName]: `Account ${limit}`,
                        [creditLimit]: String(limit),
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return recordId;
            };
            const createJob = (legalEntityId, accountId, amount, recordId = (0, node_crypto_1.randomUUID)(), extra = {}) => world.invoke('custom_job_create', {
                recordId,
                legalEntityId,
                values: {
                    [jobName]: `Job ${amount}`,
                    [jobAmount]: String(amount),
                },
                relations: { [related.relationId]: accountId, ...extra },
            });
            const absent = (recordId) => strict_1.default.rejects(() => world.read('custom_job', recordId), /no custom_job/u);
            const homeAccount = await account(agent_world_js_1.COMPANY, 100);
            const foreignAccount = await account(otherCompany, 1000);
            await t.test('the linked limit is read in the same company and decides', async () => {
                const within = await createJob(agent_world_js_1.COMPANY, homeAccount, 50);
                strict_1.default.equal(within.outcome, 'succeeded', JSON.stringify(within));
                await strict_1.default.rejects(() => createJob(agent_world_js_1.COMPANY, homeAccount, 150), {
                    code: 'MODULE_VALIDATION_REFUSED',
                    message,
                });
                // And B's own job reads B's account in B.
                const inB = await createJob(otherCompany, foreignAccount, 500);
                strict_1.default.equal(inB.outcome, 'succeeded', JSON.stringify(inB));
            });
            await t.test('another company account is never read, whatever its value', async () => {
                // Under B's limit and over it: one refusal, so A's user cannot
                // search B's credit limit by trying amounts.
                for (const amount of [500, 1500]) {
                    const crossed = (0, node_crypto_1.randomUUID)();
                    strict_1.default.equal(await outcomeOf(() => createJob(agent_world_js_1.COMPANY, foreignAccount, amount, crossed)), UNREADABLE, `G16 crossed company: a job in A read B's account (amount ${amount})`);
                    await absent(crossed);
                }
            });
            await t.test('an archived account is never read', async () => {
                const archivedAccount = await account(agent_world_js_1.COMPANY, 10_000);
                const archived = await world.invoke('custom_account_archive', {
                    recordId: archivedAccount,
                    expectedRevision: 1,
                });
                strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
                const late = (0, node_crypto_1.randomUUID)();
                strict_1.default.equal(await outcomeOf(() => createJob(agent_world_js_1.COMPANY, archivedAccount, 500, late)), UNREADABLE, 'G16 archived target: the archived account was read');
                await absent(late);
            });
            await t.test('a plain link answers another company id as an unknown id', async () => {
                // The Billing account link carries no rule; the rule's own link
                // points at A's account and passes.
                const billing = target.relatedFields?.find(({ fieldId, relationId }) => fieldId === creditLimit && relationId !== related.relationId);
                strict_1.default.ok(billing, JSON.stringify(target.relatedFields));
                const refusal = async (accountId) => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    const error = await createJob(agent_world_js_1.COMPANY, homeAccount, 50, recordId, {
                        [billing.relationId]: accountId,
                    }).then((result) => ({
                        code: `accepted:${result.outcome}`,
                        message: '',
                    }), (caught) => caught);
                    await absent(recordId);
                    // The whole refusal, serialized: byte-identical or not.
                    return JSON.stringify([
                        error.code,
                        error.subjectId ?? null,
                        error.message,
                        error.details ?? null,
                    ]);
                };
                const unknown = await refusal((0, node_crypto_1.randomUUID)());
                const crossed = await refusal(foreignAccount);
                // Fix round: the refusal names the writer's own link.
                strict_1.default.deepEqual(JSON.parse(unknown).slice(0, 3), [
                    NOT_FOUND,
                    billing.relationId,
                    'relation target was not found',
                ], unknown);
                strict_1.default.equal(crossed, unknown, 'G16 existence oracle: another company id is told apart from an unknown id');
            });
            await t.test('an account read scoped to company A decides A jobs only', async () => {
                const [tenantId, environmentId, principalId] = await app.runtime.entry.run(MANAGER, async (view) => [
                    view.tenantId,
                    view.environmentId,
                    view.principalId,
                ]);
                const accountEntity = `${NS}:entity.custom_account`;
                // Move the manager's Account permissions to a role held in A only;
                // Job write stays tenant-wide (A and B).
                const moved = await pool.query(`UPDATE platform.current_policy_permission_grants AS g
                  SET revoked_at = transaction_timestamp()
                 FROM platform.current_policy_memberships AS m
                WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                  AND m.revoked_at IS NULL
                  AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
                  AND g.resource_id = $4 AND g.revoked_at IS NULL
                RETURNING g.permission_id`, [tenantId, environmentId, principalId, accountEntity]);
                strict_1.default.ok(moved.rowCount, 'the manager held Account permissions');
                const roleId = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, $3, 'g16-account-reader-a')`, [tenantId, environmentId, roleId]);
                for (const { permission_id } of moved.rows)
                    await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                 VALUES ($1, $2, $3, $4, $5)`, [
                        tenantId,
                        environmentId,
                        roleId,
                        permission_id,
                        accountEntity,
                    ]);
                await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
               VALUES ($1, $2, $3, $4, $5, $6)`, [
                    tenantId,
                    environmentId,
                    (0, node_crypto_1.randomUUID)(),
                    principalId,
                    roleId,
                    agent_world_js_1.COMPANY,
                ]);
                // Create in A: the scoped grant reads A's account and decides.
                const inA = await createJob(agent_world_js_1.COMPANY, homeAccount, 60);
                strict_1.default.equal(inA.outcome, 'succeeded', JSON.stringify(inA));
                await strict_1.default.rejects(() => createJob(agent_world_js_1.COMPANY, homeAccount, 160), {
                    code: 'MODULE_VALIDATION_REFUSED',
                    message,
                });
                // Update in A: checked in the stored (locked) owner's company.
                strict_1.default.ok(inA.readBack, JSON.stringify(inA));
                const raised = await outcomeOf(() => world.invoke('custom_job_update', {
                    recordId: inA.readBack.recordId,
                    expectedRevision: inA.readBack.revision,
                    patch: { [jobAmount]: '170' },
                }));
                strict_1.default.equal(raised, 'MODULE_VALIDATION_REFUSED');
                // N2: with no read snapshot held, each update decides its
                // deferred grant on its own locked client. More concurrent
                // updates than the runtime pool's six connections all finish;
                // a second checkout per update would wedge the pool.
                const jobs = [];
                for (let index = 0; index < 8; index += 1) {
                    const created = await createJob(agent_world_js_1.COMPANY, homeAccount, 10);
                    strict_1.default.ok(created.readBack, JSON.stringify(created));
                    jobs.push(created.readBack);
                }
                let timer;
                const updates = await Promise.race([
                    Promise.all(jobs.map((record) => outcomeOf(() => world.invoke('custom_job_update', {
                        recordId: record.recordId,
                        expectedRevision: record.revision,
                        patch: { [jobAmount]: '20' },
                    })))),
                    new Promise((resolve) => {
                        timer = setTimeout(() => resolve('wedged'), 120_000);
                    }),
                ]);
                clearTimeout(timer);
                strict_1.default.deepEqual(updates, jobs.map(() => 'accepted:succeeded'), 'G16 pool wedge: concurrent updates did not all finish');
                // In B the user holds no Account read: unreadable, never admitted.
                const inB = (0, node_crypto_1.randomUUID)();
                strict_1.default.equal(await outcomeOf(() => createJob(otherCompany, foreignAccount, 500, inB)), UNREADABLE, 'G16 scoped grant: a job in B read an account without a B grant');
                await absent(inB);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
