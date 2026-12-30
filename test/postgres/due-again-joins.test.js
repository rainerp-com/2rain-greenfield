"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-206 (estimate 421 s)
/**
 * SERVICE-DUE-1 beside other blocks, on PostgreSQL: a duplicate whose
 * readings, finished follow-ups or first figure would stay behind is not
 * merged away; an automation waits for an open follow-up as the button does;
 * a linked step of an approved action that writes a lower reading refuses
 * both records in the meter's own words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const as_saved_js_1 = require("../helpers/as-saved.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const due_fixture_js_1 = require("../helpers/due-fixture.js");
const due_world_js_1 = require("../helpers/due-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
/** One finished job on a machine, for a plan line when one is named. */
const finish = async (w, machine, values, plan) => {
    let job = await w.add('job', values, {
        machine: machine.recordId,
        ...(plan && { plan: plan.recordId }),
    });
    job = await w.press('custom_job_action_start', job);
    return w.press('custom_job_action_finish', job);
};
(0, node_test_1.default)('a duplicate whose history would stay behind is not merged', { timeout: 600_000 }, async (t) => {
    await (0, due_world_js_1.withDueWorld)('due-merge', async (w) => {
        const ago = (n) => (0, due_world_js_1.plusDays)(w.today, -n);
        const pair = (type, duplicate, keep) => ({
            entityId: type,
            duplicateId: duplicate.recordId,
            keepId: keep.recordId,
        });
        const merges = w.app.runtime.recordMerges;
        const look = (p) => w.app.runtime.entry.run(MANAGER, (view) => merges.preview(view, p));
        /** What stands in the way: the guards, and each reason by its record. */
        const blocked = async (p) => {
            const answer = await look(p);
            strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
            return {
                free: answer.confirmation !== null,
                guards: answer.guards,
                due: answer.blockers
                    .flatMap(({ shown }) => shown)
                    .flatMap(({ label, why }) => (why ?? [])
                    .filter(({ kind }) => kind === 'due')
                    .map(({ say }) => `${String(say)}: ${label}`))
                    .sort(),
            };
        };
        const merge = async (p) => {
            const seen = await look(p);
            strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
            const { confirmation } = seen;
            const done = await w.app.runtime.entry.run(MANAGER, (view) => merges.confirm(view, {
                ...p,
                ...confirmation,
                requestKey: (0, node_crypto_1.randomUUID)(),
            }));
            strict_1.default.equal(done.kind, 'merged', JSON.stringify(done));
        };
        /** What the button of the duplicate's page answers. */
        const page = async (p) => {
            const type = p.entityId.split(':entity.')[1];
            const { html } = await (0, engine_press_js_1.engineHttp)(w.app.baseUrl, MANAGER.headers).review(`/?${new URLSearchParams({
                surface: `${engine_press_js_1.N}surface.${type}_detail`,
                record: p.duplicateId,
                [`${engine_press_js_1.N}parameter.${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString()}`, (0, engine_press_js_1.placedButton)('mergeDuplicate', type, 'detail'), { other: p.keepId, stays: 'other' });
            return (0, visible_text_js_1.visibleText)(html).replace(/\s+/gu, ' ');
        };
        const useOf = async (p) => {
            const { rows } = await w.list({
                record: { entityId: due_fixture_js_1.DUE.plan, id: p.recordId },
            });
            return [rows[0]?.status, rows[0]?.use?.used ?? null];
        };
        await t.test('100 on the kept, 500 on the duplicate', async () => {
            const keep = await w.add('machine', { name: 'Loader' });
            const line = await w.add('plan', {
                name: 'Oil',
                every_hours: '250',
                last_done: ago(60),
                last_hours: '100',
            }, { machine: keep.recordId });
            const duplicate = await w.add('machine', { name: 'Loader 1' });
            await finish(w, duplicate, {
                name: 'June',
                done_on: ago(10),
                hours: '500',
            });
            const p = pair(due_fixture_js_1.DUE.machine, duplicate, keep);
            const before = await blocked(p);
            strict_1.default.deepEqual(before, {
                free: false,
                guards: ['dueHistory'],
                due: ['Hours: June', 'Service: June', 'Yearly check: June'],
            }, 'the 400 hours of the duplicate were lost');
            const words = await page(p);
            strict_1.default.match(words, /June.*“Service” counts on it/u);
            strict_1.default.match(words, /Do that work first on the one that stays/u);
            // The way out: the service, on the one that stays, at 510.
            await finish(w, keep, { name: 'July', done_on: ago(1), hours: '510' }, line);
            strict_1.default.deepEqual(await useOf(line), ['later', '0']);
            strict_1.default.deepEqual(await blocked(p), {
                free: true,
                guards: [],
                due: [],
            });
            await merge(p);
            strict_1.default.deepEqual(await useOf(line), ['later', '0']);
        });
        await t.test('finished work without a reading', async () => {
            // The yearly check of the machine itself: any finished job counts.
            const keep = await w.add('machine', {
                name: 'Lift',
                last_checked: ago(300),
            });
            const duplicate = await w.add('machine', { name: 'Lift 1' });
            await finish(w, duplicate, { name: 'Check', done_on: ago(20) });
            const p = pair(due_fixture_js_1.DUE.machine, duplicate, keep);
            strict_1.default.deepEqual((await blocked(p)).due, ['Yearly check: Check']);
            // The other way round nothing newer is left behind.
            const other = await blocked(pair(due_fixture_js_1.DUE.machine, keep, duplicate));
            strict_1.default.deepEqual([other.free, other.due], [true, []]);
        });
        await t.test('a first figure on a plan line', async () => {
            const machine = await w.add('machine', { name: 'Saw' });
            const make = (name, day, hours) => w.add('plan', { name, every_hours: '250', last_done: day, last_hours: hours }, { machine: machine.recordId });
            const older = await make('Blade', ago(90), '10');
            const newer = await make('Blade 1', ago(5), '700');
            strict_1.default.deepEqual(await blocked(pair(due_fixture_js_1.DUE.plan, newer, older)), {
                free: false,
                guards: ['dueHistory'],
                due: ['Service: Blade 1'],
            });
            // The older one's day is before the other's: nothing is lost.
            await merge(pair(due_fixture_js_1.DUE.plan, older, newer));
            // Its machine as a duplicate: the plan line is named too.
            const keep = await w.add('machine', { name: 'Saw 2' });
            const whole = await blocked(pair(due_fixture_js_1.DUE.machine, machine, keep));
            strict_1.default.equal(whole.free, false);
            strict_1.default.ok(whole.due.includes('Hours: Blade 1'), String(whole.due));
        });
        await t.test('no history, no question', async () => {
            const keep = await w.add('machine', { name: 'Pump' });
            const duplicate = await w.add('machine', { name: 'Pump 1' });
            await merge(pair(due_fixture_js_1.DUE.machine, duplicate, keep));
        });
    }, (0, due_fixture_js_1.dueRelease)([...(0, due_fixture_js_1.dueChain)(), (0, due_fixture_js_1.checkDue)()], (0, as_saved_js_1.placeButtons)(['custom_machine', 'mergeDuplicate'])));
});
(0, node_test_1.default)('an automation waits while a follow-up is open', { timeout: 600_000 }, async () => {
    const release = (0, due_fixture_js_1.dueRelease)();
    await (0, due_world_js_1.withDueWorld)('due-automation', async (w) => {
        const customize = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: w.world.databaseUrl,
            tenantSlug: 'due-automation',
            compiledApplication: release,
        });
        const desk = await (0, happened_world_js_1.automationDesk)(w.admin, w.world.databaseUrl, w.app.runtime.identity, customize.service, [w.company], {
            entity: due_fixture_js_1.DUE.job,
            name: due_fixture_js_1.DUE.field('job_name'),
            link: due_fixture_js_1.DUE.relation('job_plan'),
            source: due_fixture_js_1.DUE.plan,
        });
        try {
            // Each gives its job an ID of its own, so nothing but the wait keeps
            // the second one from being made.
            for (const [workflowId, key] of [
                ['first-job', 'eventId'],
                ['second-job', 'recordId'],
            ])
                await desk.automate({
                    workflowId,
                    trigger: {
                        kind: 'recordCreated',
                        triggerVersion: 'v1',
                        recordTypeId: due_fixture_js_1.DUE.plan,
                    },
                    name: 'Made by itself',
                    key,
                    job: true,
                });
            const jobsOf = async (plan) => {
                const { table, column } = await w.tables();
                const { rows } = await w.admin.query(`SELECT record_id AS id FROM ${table(due_fixture_js_1.DUE.job)} WHERE "${column(due_fixture_js_1.DUE.job, due_fixture_js_1.DUE.relation('job_plan'))}" = $1`, [plan.recordId]);
                return rows.map(({ id }) => id);
            };
            const line = () => w.add('plan', { months: '6', last_done: w.today });
            const settle = async () => {
                await desk.work();
                await desk.work();
            };
            const one = await line();
            await settle();
            strict_1.default.equal((await jobsOf(one)).length, 1, 'two automations made two follow-ups');
            // A skip: both runs end well, and one says what is open.
            strict_1.default.deepEqual(await desk.runs(one.recordId), [
                ['first-job', 'COMPLETED', w.company],
                ['second-job', 'COMPLETED', w.company],
            ]);
            strict_1.default.ok((await desk.said(one.recordId)).includes('already open: Made by itself'), 'the run does not say what is open');
            // A person's press and the automations at the same moment.
            const two = await line();
            const [pressed] = await Promise.allSettled([
                w.press('custom_plan_job_generate', two),
                desk.work(),
            ]);
            await settle();
            strict_1.default.equal((await jobsOf(two)).length, 1, `a press (${pressed.status}) and an automation made two`);
        }
        finally {
            await desk.close();
            await customize.close();
        }
    }, release);
});
const DISPATCH = `${due_fixture_js_1.DUE_NS}:entity.custom_dispatch`;
const GO = `${due_fixture_js_1.DUE_NS}:operation.custom_dispatch_action_go`;
/** Customize offers no linked step that writes a value; a calculation on the
 * linked record's own stage is the one way a move can: 500 until the job is
 * started, 3 from then on. Built by hand, as HOLD-WRITERS-1 does. */
const HOURS_AT_START = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'hours-at-start',
    label: 'Hours at start',
    description: 'Sets the hours of a job by its stage.',
    inputs: [{ key: 'step', label: 'Step', type: 'text', optional: true }],
    outputs: [{ key: 'hours', label: 'Hours (tenths)', type: 'integer' }],
    body: `return { hours: input.step === '${due_fixture_js_1.DUE.state('job_working')}' ? 30 : 5000 };`,
    examples: [
        { label: 'Not started', input: { step: null }, output: { hours: 5000 } },
        {
            label: 'Started',
            input: { step: due_fixture_js_1.DUE.state('job_working') },
            output: { hours: 30 },
        },
    ],
    uses: [
        {
            entityId: due_fixture_js_1.DUE.job,
            inputs: [
                {
                    port: 'step',
                    fieldId: `${due_fixture_js_1.DUE_NS}:derived_state_field.machine.custom_job`,
                },
            ],
            sets: [
                {
                    port: 'hours',
                    fieldId: due_fixture_js_1.DUE.field('job_hours'),
                    when: 'always',
                    decimals: 1,
                    minimum: 0,
                },
            ],
            guards: [],
        },
    ],
});
function approvedStepRelease() {
    const authored = {
        ...(0, due_fixture_js_1.dueAuthored)([
            ...(0, due_fixture_js_1.dueChain)(),
            {
                kind: 'addRecordType',
                label: 'Dispatch',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: DISPATCH,
                label: 'Job',
                target: due_fixture_js_1.DUE.job,
                required: false,
            },
            {
                kind: 'declareLifecycle',
                entity: DISPATCH,
                initial: 'Waiting',
                states: [{ label: 'Waiting' }, { label: 'Gone' }],
                transitions: [{ label: 'Go', from: 'Waiting', to: 'Gone' }],
            },
            {
                kind: 'addLinkedStep',
                entity: DISPATCH,
                action: 'Go',
                link: `${due_fixture_js_1.DUE_NS}:relation.custom_dispatch_job`,
                operation: `${due_fixture_js_1.DUE_NS}:operation.custom_job_action_start`,
            },
            { kind: 'requireApproval', entity: DISPATCH, action: 'Go' },
        ]),
        logicBlocks: [
            { ...HOURS_AT_START, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(HOURS_AT_START) },
        ],
    };
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
(0, node_test_1.default)('an approved action whose linked step writes a lower reading does neither', { timeout: 600_000 }, async () => {
    await (0, due_world_js_1.withDueWorld)('due-linked-step', async (w) => {
        const { runtime } = w.app;
        const [tenantId, environmentId, buyerId] = await runtime.entry.run(BUYER, async (v) => [v.tenantId, v.environmentId, v.principalId]);
        const roleId = (0, node_crypto_1.randomUUID)();
        await w.admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,'due-approver')`, [tenantId, environmentId, roleId]);
        for (const [permission, resource] of [
            ['dispatch_approve_go', DISPATCH],
            ['dispatch_read', DISPATCH],
            ['job_read', due_fixture_js_1.DUE.job],
        ])
            await w.admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)`, [
                tenantId,
                environmentId,
                roleId,
                `${due_fixture_js_1.DUE_NS}:permission.custom_${permission}`,
                resource,
            ]);
        await w.admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), buyerId, roleId, w.company]);
        const goes = async (reading) => {
            const machine = await w.add('machine', { name: `At ${reading}` });
            await w.add('reading', { read_on: (0, due_world_js_1.plusDays)(w.today, -9), hours: reading }, { machine: machine.recordId });
            const job = await w.add('job', { name: 'Swap', done_on: w.today }, { machine: machine.recordId });
            const dispatch = await w.add('dispatch', { name: 'Van' }, { job: job.recordId });
            const asked = await runtime.entry.run(MANAGER, (view) => runtime.recordApprovals.submit(view, GO, {
                recordId: dispatch.recordId,
                expectedRevision: dispatch.revision,
            }, w.company));
            strict_1.default.equal(await runtime.entry.run(BUYER, (view) => runtime.recordApprovals.decide(view, asked, 'APPROVED', 'Fine')), 'decided');
            const outcome = await runtime.entry
                .run(MANAGER, async (view) => {
                const prepared = (await runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), GO, dispatch.recordId, w.company));
                return runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: GO,
                    input: (prepared.input ?? null),
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: prepared.grant ?? null,
                }, runtime.operationMediation.issueInvocation(view, 'UI'));
            })
                .then(() => 'done', (error) => `${String(error.code)}:${String(error.details?.reason)} ${error.details?.message ?? error.message}`);
            const stage = async (type, record) => String((await w.world.read(`custom_${type}`, record.recordId)).values[`${due_fixture_js_1.DUE_NS}:derived_state_field.machine.custom_${type}`])
                .split('_')
                .at(-1);
            const { rows } = await w.admin.query('SELECT status FROM platform.record_move_approvals WHERE approval_id=$1', [asked]);
            return {
                stages: [
                    await stage('dispatch', dispatch),
                    await stage('job', job),
                ],
                approval: rows[0]?.status,
                outcome,
            };
        };
        const refused = await goes('100');
        strict_1.default.deepEqual([refused.stages, refused.approval], [['waiting', 'open'], 'APPROVED'], 'one half was done, or the approval was used up');
        strict_1.default.match(refused.outcome, /^MODULE_LINKED_STEP_REFUSED:rule The last reading of Hours is higher than this one/u, 'the refusal is not in the words of the meter');
        // From 2 up to 3 nothing goes backwards: both are done.
        const done = await goes('2');
        strict_1.default.deepEqual([done.outcome, done.stages], ['done', ['gone', 'working']]);
    }, approvedStepRelease());
});
