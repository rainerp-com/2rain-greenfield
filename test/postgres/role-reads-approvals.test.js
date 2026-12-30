"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-736 (estimate 260 s)
/**
 * READ-SCOPE-1 on PostgreSQL (full review, round 1): the right that says who
 * reads a type is the one that reads its records, not its calendar; and an
 * approval tells nobody a hidden value or another person's record: not its
 * list, not the record's history, not the answer to a request or a decision.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const workflow_answers_js_1 = require("../../packages/postgres-provider/src/workflow-answers.js");
const workflow_asked_js_1 = require("../../packages/postgres-provider/src/workflow-asked.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const N = 'northstar.app:';
let shared;
const world = () => (shared ??= shop());
async function shop() {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('role-reads-approvals', (0, role_reads_fixture_js_1.releaseWithGiving)(...role_reads_fixture_js_1.visitCalendar, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.VISIT, role_reads_fixture_js_1.FEE), ...role_reads_fixture_js_1.jobApprovals, {
        ...role_reads_fixture_js_1.ownJobs,
        hiddenFields: [role_reads_fixture_js_1.ESTIMATE],
    }));
    const visit = await w.made(role_reads_fixture_js_1.VISIT, { name: 'First', fee: '731.25' });
    const job = (name, technician) => w.made(role_reads_fixture_js_1.JOB, { name, value: '10', estimate: '55' }, { technician });
    const [mine, hers, given] = [
        await job('Alpha', w.ben.worker),
        await job('Bravo', w.ana.worker),
        await job('Charlie', w.ben.worker),
    ];
    const approvals = (who, body) => w.run(who.actor, (view) => body(w.world.runtime.recordApprovals, view));
    const ask = async (who, verb, recordId, more = {}, expectedRevision = 1) => approvals(who, (gateway, view) => gateway.submit(view, `${N}operation.${role_reads_fixture_js_1.JOB}_${verb}`, { recordId, expectedRevision, ...more }, role_reads_world_js_1.COMPANY));
    /** What a door answers, without the ID that was sent to it. */
    const answer = (work, id) => work.then((value) => JSON.stringify(value).replaceAll(id, 'ID'), (error) => `${error.name} ${String(error.code)} ${error.message}`.replaceAll(id, 'ID'));
    /** Ana's own yes is not enough, so Ben's or a second one is asked: here the
     * test takes the job to its last stage as the approver would. */
    const revision = async (id) => (await w.get(w.ana, role_reads_fixture_js_1.JOB, id)).revision;
    return { ...w, visit, mine, hers, given, approvals, ask, answer, revision };
}
const READS = (0, role_reads_fixture_js_1.permission)(`${role_reads_fixture_js_1.VISIT}_read`);
(0, node_test_1.default)('who reads a type with a calendar is asked by the right to read its records', async () => {
    const w = await world();
    const gets = await w.run(w.ana.actor, async (view) => view.projections.query.payload.queries.filter((one) => one.queryType === 'get' &&
        one.sourceEntityId === (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT) &&
        !one.readModel));
    const [calendar, record] = gets;
    strict_1.default.equal(gets.length, 2);
    strict_1.default.equal(record.queryId, `${N}query.${role_reads_fixture_js_1.VISIT}_get`);
    const bookings = calendar.permissionId;
    strict_1.default.notEqual(bookings, record.permissionId);
    strict_1.default.equal(record.permissionId, READS);
    const fee = async () => (await w.get(w.ben, role_reads_fixture_js_1.VISIT, w.visit)).values[role_reads_fixture_js_1.FEE];
    // A technician, and a planner who does not read visits.
    await w.holdsOnly(w.ben, { key: role_reads_fixture_js_1.TECHNICIAN, may: (id) => id !== bookings }, { key: 'planner', may: (id) => id === bookings });
    strict_1.default.equal(await fee(), undefined, 'a planner lifts nothing');
    // A manager without the bookings: nobody hid it from them.
    await w.holdsOnly(w.ben, { key: 'manager', may: (id) => id !== bookings });
    strict_1.default.equal(Number(await fee()), 731.25);
    await w.holdsOnly(w.ben, { key: role_reads_fixture_js_1.TECHNICIAN, may: () => true });
});
(0, node_test_1.default)('another person’s job and one that does not exist answer the same on every door', async () => {
    const w = await world();
    const asked = await w.ask(w.ana, 'action_finish', w.hers);
    const none = (0, node_crypto_1.randomUUID)();
    const patch = { patch: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Mine now' } };
    for (const [door, body] of [
        ['a move', (id) => w.ask(w.ben, 'action_finish', id)],
        [
            'a move of an old version',
            (id) => w.ask(w.ben, 'action_finish', id, {}, 9),
        ],
        [
            'a move of another stage',
            (id) => w.ask(w.ben, 'action_reopen', id),
        ],
        ['a change', (id) => w.ask(w.ben, 'update', id, patch)],
        [
            'the history',
            (id) => w.approvals(w.ben, (gateway, view) => gateway.history(view, {
                entityId: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
                recordId: id,
                companyId: role_reads_world_js_1.COMPANY,
            })),
        ],
    ])
        strict_1.default.equal(await w.answer(body(w.hers), w.hers), await w.answer(body(none), none), door);
    const list = await w.approvals(w.ben, (gateway, view) => gateway.worklist(view));
    strict_1.default.ok(!list.some(({ recordId }) => recordId === w.hers), 'the list');
    for (const decision of ['APPROVED', 'DECLINED']) {
        const decide = (id) => w.approvals(w.ben, (gateway, view) => gateway.decide(view, id, decision, 'Seen'));
        strict_1.default.equal(await decide(asked), 'notDecidable');
        strict_1.default.equal(await decide(none), 'notDecidable');
    }
    // It still waits for whoever may see it.
    strict_1.default.ok((await w.approvals(w.ana, (gateway, view) => gateway.history(view, {
        entityId: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        recordId: w.hers,
        companyId: role_reads_world_js_1.COMPANY,
    }))).some(({ approvalId, status }) => approvalId === asked && status === 'PENDING'));
});
(0, node_test_1.default)('a request tells no hidden value, and who does not see it cannot say yes', async () => {
    const w = await world();
    // His own job: Ana asks, Ben says yes, and it is finished.
    const finish = await w.ask(w.ana, 'action_finish', w.mine);
    strict_1.default.equal(await w.approvals(w.ben, (gateway, view) => gateway.decide(view, finish, 'APPROVED', 'Good')), 'decided');
    strict_1.default.equal((await w.act(w.ana, role_reads_fixture_js_1.JOB, 'action_finish', w.mine)).outcome, 'succeeded');
    const change = await w.ask(w.ana, 'update', w.mine, { patch: { [role_reads_fixture_js_1.ESTIMATE]: '120', [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Alpha two' } }, await w.revision(w.mine));
    const seen = await w.approvals(w.ben, async (gateway, view) => [
        ...(await gateway.worklist(view)),
        ...(await gateway.history(view, {
            entityId: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
            recordId: w.mine,
            companyId: role_reads_world_js_1.COMPANY,
        })),
    ]);
    const cards = seen.filter(({ approvalId }) => approvalId === change);
    strict_1.default.equal(cards.length, 2);
    for (const card of cards) {
        strict_1.default.doesNotMatch(JSON.stringify(card), /"120(?:\.0+)?"/u);
        strict_1.default.match(JSON.stringify(card), /Alpha two/u);
        strict_1.default.deepEqual(card.hiddenFromRole, [role_reads_fixture_js_1.ESTIMATE]);
        const facts = (0, surface_composition_js_1.recordApprovalFacts)(card, new Map([[role_reads_fixture_js_1.ESTIMATE, 'Estimate']]));
        strict_1.default.match(facts, /Estimate<\/dt><dd[^>]*>not shown for your role/u);
        const form = (0, surface_composition_js_1.recordApprovalForm)([], card);
        strict_1.default.doesNotMatch(form, /value="APPROVED"/u);
        strict_1.default.match(form, /value="DECLINED"/u);
        strict_1.default.match(form, /Somebody who may see that value approves it/u);
    }
    const decide = (decision) => w.approvals(w.ben, (gateway, view) => gateway.decide(view, change, decision, 'Seen'));
    strict_1.default.equal(await decide('APPROVED'), 'valueHidden');
    strict_1.default.equal(await decide('DECLINED'), 'decided');
    strict_1.default.equal(Number((await w.get(w.ana, role_reads_fixture_js_1.JOB, w.mine)).values[role_reads_fixture_js_1.ESTIMATE]), 55, 'nothing was written');
    // Nor does he propose one: the same words, right or wrong, as a save.
    const revision = await w.revision(w.mine);
    const propose = (value) => w.answer(w.ask(w.ben, 'update', w.mine, { patch: { [role_reads_fixture_js_1.ESTIMATE]: value } }, revision), '-');
    const words = await propose('55');
    strict_1.default.equal(await propose('56'), words);
    strict_1.default.equal(await w.answer(w.act(w.ben, role_reads_fixture_js_1.JOB, 'update', w.mine, { patch: { [role_reads_fixture_js_1.ESTIMATE]: '55' } }), '-'), words);
    strict_1.default.match(words, /denied/u);
});
(0, node_test_1.default)('a waiting step of a workflow is read as a request is', async () => {
    const w = await world();
    const step = (recordId) => w.approvals(w.ben, (gateway, view) => gateway.readStep(view, {
        operationId: `${N}operation.${role_reads_fixture_js_1.JOB}_update`,
        companyId: role_reads_world_js_1.COMPANY,
        input: {
            recordId,
            patch: { [role_reads_fixture_js_1.ESTIMATE]: '120', [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Alpha two' },
        },
    }));
    strict_1.default.deepEqual(await step(w.mine), {
        input: {
            recordId: w.mine,
            patch: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Alpha two' },
        },
        withheldFieldIds: [role_reads_fixture_js_1.ESTIMATE],
    });
    // Somebody else's is nothing to him, as one that does not exist.
    strict_1.default.equal(await step(w.hers), null);
    strict_1.default.equal(await step((0, node_crypto_1.randomUUID)()), null);
});
/** Only the steps and the decision are made up: the reads, the gateways and the
 * rights are the ones that serve. */
const askedSteps = (w, rows, decided) => (0, workflow_asked_js_1.createAsked)({
    ...(0, workflow_answers_js_1.askedReads)({
        mayReadEngine: () => Promise.resolve(null),
        mayReadThen: () => Promise.resolve(true),
        queries: w.world.runtime.queryGateway,
        readStep: async (view, step) => (await w.world.runtime.recordApprovals.readStep(view, step)) ?? null,
    }),
    rows: (_view, { run }) => Promise.resolve(rows.filter(({ run_id }) => !run || run_id === run)),
    decide: (_view, { run_id }, decision) => {
        decided.push(`${run_id} ${decision}`);
        return Promise.resolve(true);
    },
});
const stepOf = (recordId, act, says, input) => ({
    run_id: (0, node_crypto_1.randomUUID)(),
    release_id: (0, node_crypto_1.randomUUID)(),
    cursor: 0,
    fence: '7',
    digest: 'a'.repeat(64),
    workflow_id: 'made-up',
    company_id: role_reads_world_js_1.COMPANY,
    act: `${N}operation.${act}`,
    record_type: `${N}entity.${role_reads_fixture_js_1.JOB}`,
    record_id: recordId,
    input: input,
    says,
    status: 'open',
    asked_at: new Date('2026-12-01T10:00:00Z'),
    reads: [],
});
const keyOf = ({ run_id }) => `${run_id}.0`;
(0, node_test_1.default)('the list of what workflows ask a yes for asks the same question before it tells of a step or decides one', async () => {
    const w = await world();
    const step = (recordId, name) => stepOf(recordId, `${role_reads_fixture_js_1.JOB}_update`, `Raise the estimate of ${name} to 7431`, {
        recordId,
        patch: { [role_reads_fixture_js_1.ESTIMATE]: '7431', [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: name },
    });
    const [mine, hers] = [step(w.mine, 'Alpha step'), step(w.hers, 'Bravo step')];
    const decided = [];
    const asked = askedSteps(w, [mine, hers], decided);
    /** All that is told of them: the list, and what each opens. */
    const told = (who) => w.run(who.actor, async (view) => JSON.stringify([
        await asked.open(view, {}),
        await asked.read(view, keyOf(mine)),
        await asked.read(view, keyOf(hers)),
    ]));
    const press = (who, row, decision) => w.run(who.actor, (view) => asked.decide(view, keyOf(row), decision, row.digest));
    // Ana sees both whole.
    const whole = await told(w.ana);
    strict_1.default.match(whole, /7431/u);
    strict_1.default.match(whole, /Alpha step/u);
    strict_1.default.match(whole, /Bravo step/u);
    // Ben: that his own waits, nothing it says, and nothing of hers.
    const his = await told(w.ben);
    strict_1.default.ok(his.includes(mine.run_id));
    strict_1.default.ok(!/(?<![0-9a-f-])7431/u.test(his), 'the list shows a hidden value');
    strict_1.default.ok(!his.includes(hers.run_id), 'the list tells of a step on her job');
    strict_1.default.doesNotMatch(his, /Bravo/u);
    await press(w.ben, mine, 'APPROVED');
    await press(w.ben, hers, 'APPROVED');
    await press(w.ben, hers, 'DECLINED');
    strict_1.default.deepEqual(decided, [], 'he decided what he may not see');
    await press(w.ben, mine, 'DECLINED');
    await press(w.ana, hers, 'APPROVED');
    strict_1.default.deepEqual(decided, [
        `${mine.run_id} DECLINED`,
        `${hers.run_id} APPROVED`,
    ]);
});
(0, node_test_1.default)('CODE-FLOW-1: a step of a run that read other people’s records has no words and no yes for who sees only their own', async () => {
    const w = await world();
    // Nothing of a task is hidden from Ben; he sees those of his own jobs.
    const queryId = `${N}query.${role_reads_fixture_js_1.TASK}_list`;
    const row = {
        ...stepOf(w.mine, `${role_reads_fixture_js_1.JOB}_update`, 'Bravo pays 8412, so rename it', {
            recordId: w.mine,
            patch: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Alpha soon' },
        }),
        reads: [{ call: { id: queryId } }],
    };
    const decided = [];
    const asked = askedSteps(w, [row], decided);
    const seen = (who) => w.run(who.actor, async (view) => ({
        kept: [
            await w.world.runtime.queryGateway.previewEligibility(view, queryId, role_reads_world_js_1.COMPANY),
            (await w.world.runtime.queryGateway.previewWithheldFields(view, queryId, [role_reads_world_js_1.COMPANY])).size,
        ],
        says: (await asked.open(view, {})).map(({ says }) => says),
        read: (await asked.read(view, keyOf(row)))?.status,
        yes: (await asked.decide(view, keyOf(row), 'APPROVED', row.digest))
            ?.status,
    }));
    strict_1.default.deepEqual(await seen(w.ben), {
        kept: ['eligible', 0],
        says: [null],
        read: 'withheld',
        yes: 'withheld',
    });
    strict_1.default.deepEqual(decided, [], 'he agreed to what he may not see');
    strict_1.default.deepEqual(await seen(w.ana), {
        kept: ['eligible', 0],
        says: ['Bravo pays 8412, so rename it'],
        read: 'review',
        yes: 'answered',
    });
});
(0, node_test_1.default)('CODE-FLOW-1: nor is he told what a workflow proposes, says or was answered where it read other people’s records, and he cannot say yes', async () => {
    const w = await world();
    const { runtime, databaseUrl } = w.world;
    const [proposal, run] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
    const says = 'Bravo pays 8412, so rename it';
    const note = 'Bravo still owes 40.00';
    const call = { id: `${N}query.${role_reads_fixture_js_1.TASK}_list` };
    const record = { record_type: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB), record_id: w.mine };
    const at = '2026-12-01T10:00:00Z';
    const act = `${N}operation.${role_reads_fixture_js_1.JOB}_update`;
    /** Only what the database holds of the workflow is made up: the reads, the
     * gateways and the rights are the ones that serve. */
    const held = {
        workflow_unanswerable: [],
        workflow_asked_rows: [],
        workflow_proposal_rows: [
            {
                ...record,
                proposal_id: proposal,
                run_id: run,
                workflow_id: 'made-up',
                company_id: role_reads_world_js_1.COMPANY,
                act,
                plan: {
                    input: {
                        recordId: w.mine,
                        patch: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Alpha soon' },
                    },
                    says,
                    seen: [],
                },
                digest: 'a'.repeat(64),
                status: 'open',
                proposed_at: new Date(at),
                answered_by: null,
                made_type: null,
                made_id: null,
                seen_now: [],
                reads: [{ call, result: { records: [] } }],
            },
        ],
        workflow_run_rows: [
            {
                ...record,
                run_id: run,
                workflow_id: 'made-up',
                company_id: role_reads_world_js_1.COMPANY,
                status: 'WAITING',
                reason: null,
                began_at: new Date(at),
                waits_until: null,
                waits_day: null,
                steps: [
                    { cursor: 0, at, kind: 'query', id: call.id, finished: true },
                    {
                        ...{ cursor: 1, at, kind: 'propose', id: act, finished: true },
                        ...{ says, note, answer: 'declined', proposal },
                    },
                ],
            },
        ],
    };
    const pool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 2);
    pool.on('connect', (client) => {
        const asked = client.query.bind(client);
        client.query = ((...all) => {
            const name = Object.keys(held).find((one) => String(all[0]).includes(`platform.${one}(`));
            return name ? Promise.resolve({ rows: held[name] }) : asked(...all);
        });
    });
    try {
        const answers = (0, workflow_answers_js_1.createWorkflowAnswers)({
            pool,
            operations: runtime.operationGateway,
            queries: runtime.queryGateway,
            mediation: {
                issueInvocation: () => strict_1.default.fail('an act was tried'),
                issueConfirmationGrant: () => strict_1.default.fail('an act was tried'),
            },
            readStep: async (view, step) => (await runtime.recordApprovals.readStep(view, step)) ?? null,
            mayReadEngine: () => Promise.resolve(null),
            mayReadThen: () => Promise.resolve(true),
        });
        const seen = (who) => w.run(who.actor, async (view) => ({
            says: (await answers.open(view)).rows.map((one) => one.says),
            steps: (await answers.runs(view)).runs.map(({ steps }) => steps.map((step) => [step.kind, step.says, step.note])),
        }));
        strict_1.default.deepEqual(await seen(w.ben), {
            says: [null],
            steps: [
                [
                    ['query', null, null],
                    ['propose', null, null],
                ],
            ],
        });
        strict_1.default.deepEqual(await seen(w.ana), {
            says: [says],
            steps: [
                [
                    ['query', null, null],
                    ['propose', says, note],
                ],
            ],
        });
        const tried = await w.run(w.ben.actor, async (view) => [
            (await answers.read(view, proposal))?.status,
            (await answers.yes(view, proposal, 'a'.repeat(64)))?.status,
        ]);
        strict_1.default.deepEqual(tried, ['withheld', 'withheld']);
    }
    finally {
        await pool.end();
    }
});
(0, node_test_1.default)('a waiting step that makes a record is nothing to who will not see that record', async () => {
    const w = await world();
    const make = (who, local, relations) => w.approvals(who, (gateway, view) => gateway.readStep(view, {
        operationId: `${N}operation.${local}_create`,
        companyId: role_reads_world_js_1.COMPANY,
        input: {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: role_reads_world_js_1.COMPANY,
            values: { [(0, role_reads_fixture_js_1.field)(`${local}_name`)]: 'New work' },
            ...(relations && { relations }),
        },
    }));
    const technician = `${N}relation.${role_reads_fixture_js_1.JOB}_technician`;
    strict_1.default.ok(await make(w.ben, role_reads_fixture_js_1.JOB, { [technician]: w.ben.worker }));
    strict_1.default.equal(await make(w.ben, role_reads_fixture_js_1.JOB, { [technician]: w.ana.worker }), null, 'a job for somebody else is told');
    strict_1.default.equal(await make(w.ben, role_reads_fixture_js_1.JOB), null, 'a job for nobody is told');
    // A line is whose its job is.
    const parent = `${N}relation.${role_reads_fixture_js_1.TASK}_parent`;
    strict_1.default.ok(await make(w.ben, role_reads_fixture_js_1.TASK, { [parent]: w.mine }));
    strict_1.default.equal(await make(w.ben, role_reads_fixture_js_1.TASK, { [parent]: w.hers }), null, 'a task of somebody else’s job is told');
    strict_1.default.equal(await make(w.ben, role_reads_fixture_js_1.TASK), null);
    // Who sees every job is asked nothing, nor is a type without the choice.
    strict_1.default.ok(await make(w.ana, role_reads_fixture_js_1.JOB, { [technician]: w.ben.worker }));
    strict_1.default.ok(await make(w.ben, role_reads_fixture_js_1.VISIT));
});
(0, node_test_1.default)('the list of waiting steps asks it too: neither shown nor decided', async () => {
    const w = await world();
    const plan = (technician, name) => stepOf(w.mine, `${role_reads_fixture_js_1.JOB}_create`, `Make ${name}`, {
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: role_reads_world_js_1.COMPANY,
        values: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: `Work ${name}` },
        relations: { [`${N}relation.${role_reads_fixture_js_1.JOB}_technician`]: technician },
    });
    const [his, hers] = [plan(w.ben.worker, 'his'), plan(w.ana.worker, 'hers')];
    const decided = [];
    const asked = askedSteps(w, [his, hers], decided);
    await w.run(w.ben.actor, async (view) => {
        strict_1.default.deepEqual((await asked.open(view, {})).map(({ says }) => says), ['Make his'], 'his own is not offered, or another’s new job is told');
        for (const decision of ['APPROVED', 'DECLINED'])
            for (const row of [his, hers])
                await asked.decide(view, keyOf(row), decision, row.digest);
    });
    strict_1.default.deepEqual(decided, [
        `${his.run_id} APPROVED`,
        `${his.run_id} DECLINED`,
    ]);
});
(0, node_test_1.default)('a saved job given to somebody else is gone from the sight of who gave it', async () => {
    const w = await world();
    const operationId = `${N}operation.${role_reads_fixture_js_1.JOB}_set_technician`;
    const input = {
        recordId: w.given,
        expectedRevision: await w.revision(w.given),
        target: w.ana.worker,
    };
    const { operationGateway, operationMediation } = w.world.runtime;
    const done = await w.run(w.ben.actor, (view) => operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: input,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
    }, operationMediation.issueInvocation(view, 'UI', role_reads_world_js_1.COMPANY)));
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    strict_1.default.deepEqual(done.readBack?.values ?? {}, {});
    strict_1.default.equal(await w.get(w.ben, role_reads_fixture_js_1.JOB, w.given), null);
    strict_1.default.ok(await w.get(w.ana, role_reads_fixture_js_1.JOB, w.given));
});
(0, node_test_1.default)('with 100,000 jobs of the company, his list and its count read his own alone', async (t) => {
    const w = await world();
    const { rows } = await w.admin.query(`SELECT c.table_name AS table,
            string_agg(quote_ident(c.column_name), ', ') FILTER (WHERE c.is_generated = 'NEVER') AS columns
       FROM information_schema.columns c
      WHERE c.table_schema = 'north_star_module' GROUP BY 1`);
    // The table of the jobs is the one that holds this job under its own name.
    let jobs = '';
    let columns = '';
    let id = '';
    for (const { table, columns: all } of rows) {
        const { rows: found } = await w.admin.query(`SELECT to_jsonb(r) AS row FROM north_star_module."${table}" r
        WHERE to_jsonb(r)::text LIKE '%' || $1 || '%' LIMIT 1`, [w.hers]);
        const row = found[0]?.row ?? {};
        const at = Object.entries(row).find(([, value]) => value === w.hers);
        if (at && Object.values(row).includes('Bravo'))
            [jobs, columns, id] = [table, all, at[0]];
    }
    strict_1.default.ok(jobs, 'the table of the jobs');
    const client = await w.admin.connect();
    try {
        await client.query("SET session_replication_role = 'replica'");
        await client.query(`INSERT INTO north_star_module."${jobs}" (${columns})
       SELECT ${columns.replace(id, 'gen_random_uuid()')}
         FROM north_star_module."${jobs}", generate_series(1, 100000)
        WHERE "${id}" = $1::uuid`, [w.hers]);
        await client.query(`ANALYZE north_star_module."${jobs}"`);
    }
    finally {
        await client.query("SET session_replication_role = 'origin'");
        client.release();
    }
    const read = async () => {
        // A session that waits tells what it read after ten seconds.
        await new Promise((done) => setTimeout(done, 12_000));
        const { rows: seen } = await w.admin.query(`SELECT seq_tup_read + idx_tup_fetch AS read FROM pg_stat_all_tables
        WHERE schemaname = 'north_star_module' AND relname = $1`, [jobs]);
        return Number(seen[0].read);
    };
    const before = await read();
    const started = performance.now();
    const all = await w.list(w.ben, role_reads_fixture_js_1.JOB);
    const took = performance.now() - started;
    t.diagnostic(`his list: ${took.toFixed(0)} ms`);
    const names = all.records.map((one) => one.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]);
    strict_1.default.ok(names.includes('Alpha') && !names.includes('Bravo'));
    // Their lines ask whose the job is, in the same statement.
    strict_1.default.equal((await w.list(w.ben, role_reads_fixture_js_1.TASK)).records.length, 0);
    const rowsRead = (await read()) - before;
    t.diagnostic(`rows read of the table: ${String(rowsRead)}`);
    strict_1.default.ok(rowsRead < 1_000, `${String(rowsRead)} rows were read`);
});
