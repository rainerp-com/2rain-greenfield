"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-706 (estimate 240 s)
/**
 * CODE-FLOW-1: every door that tells of a company's own workflow, walked with
 * one table of what is kept from a person. The doors are whatever the server
 * offers: each method of the answers, each engine behind a button and each
 * source of a list. One that is added is walked by itself, or stops the test.
 *
 * Only what the database holds of the workflow is made up. The reads, the
 * rights, the acts and the doors are the ones that serve.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const workflowSources = __importStar(require("../../packages/canonical-model/src/workflow-sources.js"));
const workflow_acts_js_1 = require("../../packages/postgres-provider/src/workflow-acts.js");
const workflow_source_reads_js_1 = require("../../packages/postgres-provider/src/workflow-source-reads.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const N = 'northstar.app:';
const J = JSON.stringify;
const ORDER = 'custom_orders';
const ORDER_LINE = `${ORDER}_lines`;
const BILL = 'custom_bills';
const BILL_LINE = `${BILL}_lines`;
const act = (local) => `${N}operation.${local}`;
const get = (local) => `${N}query.${local}_get`;
const list = (local) => `${N}query.${local}_list`;
const pair = (from, to) => ({
    from: (0, role_reads_fixture_js_1.field)(from),
    to: (0, role_reads_fixture_js_1.field)(to),
});
const type = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
});
const lines = (local) => ({
    kind: 'addLineTable',
    entity: (0, role_reads_fixture_js_1.entity)(local),
    label: 'Lines',
    fields: [
        { label: 'What', type: 'text', required: true },
        { label: 'Hours', type: 'decimal', scale: 2 },
        { label: 'Rate', type: 'decimal', scale: 2 },
    ],
});
/** A bill that a button makes of an order, line by line. */
const bills = [
    type('Orders'),
    lines(ORDER),
    type('Bills'),
    lines(BILL),
    {
        kind: 'addLink',
        entity: (0, role_reads_fixture_js_1.entity)(BILL),
        label: 'Order',
        target: (0, role_reads_fixture_js_1.entity)(ORDER),
        required: false,
    },
    {
        kind: 'addField',
        entity: (0, role_reads_fixture_js_1.entity)(BILL_LINE),
        field: { label: 'Price', type: 'decimal', scale: 2 },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, role_reads_fixture_js_1.entity)(BILL_LINE),
        value: {
            kind: 'derived',
            fieldId: (0, role_reads_fixture_js_1.field)(`${BILL_LINE}_price`),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: (0, role_reads_fixture_js_1.field)(`${BILL_LINE}_hours`) },
                right: { kind: 'field', fieldId: (0, role_reads_fixture_js_1.field)(`${BILL_LINE}_rate`) },
            },
        },
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make bill',
        source: (0, role_reads_fixture_js_1.entity)(ORDER),
        target: {
            kind: 'create',
            entity: (0, role_reads_fixture_js_1.entity)(BILL),
            backLink: (0, role_reads_fixture_js_1.relation)(`${BILL}_order`),
            header: [pair(`${ORDER}_name`, `${BILL}_name`)],
            lines: {
                from: (0, role_reads_fixture_js_1.relation)(`${ORDER_LINE}_parent`),
                to: (0, role_reads_fixture_js_1.relation)(`${BILL_LINE}_parent`),
                map: [
                    pair(`${ORDER_LINE}_what`, `${BILL_LINE}_what`),
                    pair(`${ORDER_LINE}_hours`, `${BILL_LINE}_hours`),
                    pair(`${ORDER_LINE}_rate`, `${BILL_LINE}_rate`),
                ],
            },
            repeat: 'once',
        },
    },
];
const runId = (0, node_crypto_1.randomUUID)();
const proposalId = (0, node_crypto_1.randomUUID)();
const askedId = `${runId}.8`;
const at = '2026-12-01T10:00:00Z';
const digest = 'a'.repeat(64);
/** What the database says of the workflow, by the function that says it. */
const heldOf = (one, release) => {
    const reads = one.reads.map((id) => ({ call: { kind: 'query', id } }));
    const step = {
        at,
        id: one.act,
        says: one.says,
        note: `No: ${one.says}`,
        answer: 'declined',
        finished: true,
        input: one.input,
    };
    const row = {
        run_id: runId,
        release_id: release,
        workflow_id: 'made-up',
        company_id: role_reads_world_js_1.COMPANY,
        record_type: (0, role_reads_fixture_js_1.entity)(one.type),
        record_id: one.record,
    };
    return {
        workflow_unanswerable: [],
        workflow_proposal_rows: [
            {
                ...row,
                proposal_id: proposalId,
                cursor: 7,
                act: one.act,
                plan: { release, input: one.input, says: one.says, seen: [] },
                digest,
                status: 'open',
                proposed_at: at,
                seen_now: [],
                reads: reads.map((read) => ({ ...read, result: { records: [] } })),
            },
        ],
        workflow_run_rows: [
            {
                ...row,
                status: 'SUSPENDED',
                reason: 'stale-release-pin',
                began_at: at,
                steps: [
                    ...one.reads.map((id, cursor) => ({
                        ...{ cursor, at, kind: 'query', id, finished: true, input: {} },
                    })),
                    {
                        ...step,
                        cursor: 7,
                        kind: 'propose',
                        about: { recordTypeId: (0, role_reads_fixture_js_1.entity)(one.type), recordId: one.record },
                    },
                    ...(one.onlyWhenDone
                        ? []
                        : [{ ...step, cursor: 8, kind: 'requestApproval' }]),
                ],
            },
        ],
        // What a workflow does itself makes or changes a record; no button.
        workflow_asked_rows: one.onlyWhenDone
            ? []
            : [
                {
                    ...{ ...row, cursor: 8, fence: 7, digest, act: one.act },
                    ...{ input: one.input, says: one.says, status: 'open' },
                    ...{ asked_at: at, reads },
                },
            ],
        workflow_waiting_rows: [
            {
                ...{ ...row, instance_id: (0, node_crypto_1.randomUUID)() },
                ...{ dropped: false, not_before: at },
            },
        ],
        workflow_take_proposal: [{ answer: 'taken', seen: [] }],
    };
};
async function shop() {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('workflow-told-doors', (0, role_reads_fixture_js_1.roleReadsRelease)(...bills, { ...role_reads_fixture_js_1.ownJobs, hiddenFields: [role_reads_fixture_js_1.ESTIMATE] }, (0, role_reads_fixture_js_1.hide)(BILL_LINE, (0, role_reads_fixture_js_1.field)(`${BILL_LINE}_price`))));
    await w.holdsOnly(w.ben, {
        key: role_reads_fixture_js_1.TECHNICIAN,
        may: (id) => id !== (0, role_reads_fixture_js_1.permission)(`${role_reads_fixture_js_1.VISIT}_read`),
    });
    const machine = await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Loader' });
    const job = (name, value, technician) => w.made(role_reads_fixture_js_1.JOB, { name, value }, { technician, machine });
    const mine = await job('Alpha', '10', w.ben.worker);
    await job('Bravo', '8402.25', w.ana.worker);
    const order = await w.made(ORDER, { name: 'Delta' });
    await w.made(ORDER_LINE, { line_number: '1', what: 'Weld', hours: '3', rate: '95.25' }, { parent: order });
    const visit = await w.made(role_reads_fixture_js_1.VISIT, { name: 'First' }, { job: mine });
    // The database's half, made up; what each act of it would do is written down.
    const { rows: functions } = await w.admin.query(`SELECT proname AS name, pg_get_function_arguments(oid) AS asks, pg_get_function_result(oid) AS gives
       FROM pg_proc WHERE pronamespace='platform'::regnamespace AND proname=ANY($1)`, [
        [
            ...['workflow_unanswerable', 'workflow_proposal_rows'],
            ...['workflow_run_rows', 'workflow_asked_rows'],
            ...['workflow_waiting_rows', 'workflow_take_proposal'],
            ...['workflow_may_stop', 'workflow_stop_run', 'workflow_try_again'],
            ...['workflow_decide_approval', 'workflow_decline_proposal'],
        ],
    ]);
    strict_1.default.equal(functions.length, 11);
    await w.admin.query(`CREATE TABLE public.held (name text PRIMARY KEY, rows jsonb NOT NULL);
     CREATE TABLE public.done (what text NOT NULL)`);
    for (const { name, asks, gives } of functions) {
        const columns = /^TABLE\((.*)\)$/su.exec(gives)?.[1];
        const tells = `SELECT * FROM jsonb_to_recordset((SELECT h.rows FROM public.held h WHERE h.name='${name}')) AS x(${columns ?? ''})`;
        const body = columns
            ? name === 'workflow_take_proposal'
                ? `INSERT INTO public.done VALUES ('${name}'); ${tells}`
                : tells
            : name === 'workflow_may_stop'
                ? 'SELECT true'
                : `INSERT INTO public.done VALUES ('${name}'); SELECT ${gives === 'text' ? "'declined'" : 'true'}`;
        await w.admin.query(`CREATE OR REPLACE FUNCTION platform.${name}(${asks}) RETURNS ${gives} LANGUAGE sql VOLATILE SECURITY DEFINER
         SET search_path = pg_catalog, pg_temp AS $held$ ${body} $held$`);
    }
    const hold = async (one) => {
        await w.admin.query('TRUNCATE public.held, public.done');
        const { rows: live } = await w.admin.query('SELECT release_id AS id FROM platform.active_release_pointers WHERE tenant_id=$1', [w.tenant]);
        for (const [name, rows] of Object.entries(heldOf(one, live[0].id)))
            await w.admin.query('INSERT INTO public.held VALUES ($1,$2)', [
                name,
                J(rows),
            ]);
    };
    const done = async () => (await w.admin.query('SELECT what FROM public.done ORDER BY 1')).rows.map(({ what }) => what);
    const billsMade = async () => (await w.list(w.ana, BILL)).records.length;
    return { ...w, mine, order, visit, hold, done, billsMade };
}
const each = (ask) => Promise.all([proposalId, askedId].map(ask));
const DOORS = {
    open: (answers, view) => answers.open(view),
    told: (answers, view) => each((id) => answers.told(view, id)),
    read: (answers, view) => each((id) => answers.read(view, id)),
    yes: (answers, view) => each((id) => answers.yes(view, id, digest)),
    no: (answers, view) => each((id) => answers.no(view, id, 'Not mine')),
    runs: (answers, view) => answers.runs(view),
    waiting: (answers, view) => answers.waiting(view),
    title: (answers, view, one) => answers.title(view, { recordTypeId: (0, role_reads_fixture_js_1.entity)(one.type), recordId: one.record }, role_reads_world_js_1.COMPANY),
    mayStop: (answers, view) => answers.mayStop(view),
    stop: (answers, view) => answers.stop(view, runId),
    tryAgain: (answers, view) => answers.tryAgain(view, runId),
};
const SOURCES = Object.entries(workflowSources).flatMap(([name, id]) => name.endsWith('_SOURCE') ? [String(id)] : []);
/** All that a person is told at every door, by the door. */
const walked = (w, who, one) => w.run(who.actor, async (view) => {
    const answers = w.world.runtime.workflowAnswers;
    const told = {};
    const said = (work) => work.catch((error) => `${error.name}: ${error.message}`);
    strict_1.default.deepEqual(Object.keys(answers).sort(), Object.keys(DOORS).sort());
    for (const [name, door] of Object.entries(DOORS))
        told[name] = await said(door(answers, view, one));
    for (const engine of (0, workflow_acts_js_1.workflowEngines)(answers))
        for (const rowId of [proposalId, askedId]) {
            const thing = {
                ...{ entityId: (0, role_reads_fixture_js_1.entity)(one.type), recordId: one.record },
                ...{ company: role_reads_world_js_1.COMPANY, rowId },
            };
            const given = { reason: 'Not mine' };
            const filled = { filled: true, search: {} };
            told[`${engine.kind} ${rowId === askedId ? 'asked' : 'proposed'}`] = [
                await said(engine.may(view, thing, given)),
                await said(engine.read(view, thing, given, filled)),
                await said(engine.did?.(view, thing, 'key') ?? Promise.resolve(null)),
            ];
        }
    for (const sourceId of SOURCES)
        told[sourceId] = await said((0, workflow_source_reads_js_1.workflowSourceRows)(answers, {
            ...{ view, company: role_reads_world_js_1.COMPANY, sourceId },
            partIds: [(0, role_reads_fixture_js_1.entity)(one.type)],
        }));
    return told;
});
const stands = (told, door) => told[door].map((one) => one?.status ?? null);
(0, node_test_1.default)('no door tells what is kept from a person, or takes their yes', async (t) => {
    const w = await shop();
    const rename = {
        ...{ type: role_reads_fixture_js_1.JOB, record: w.mine, act: act(`${role_reads_fixture_js_1.JOB}_update`) },
        input: { recordId: w.mine, patch: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`)]: 'Alpha two' } },
    };
    const cases = [
        {
            ...rename,
            kept: 'records of others, where they see only their own',
            secret: '8402.25',
            says: 'Bravo pays 8402.25, so rename it.',
            reads: [list(role_reads_fixture_js_1.TASK)],
        },
        {
            ...rename,
            kept: 'a field that the act writes',
            secret: '74.31',
            says: 'Set the estimate to 74.31.',
            reads: [],
            input: { recordId: w.mine, patch: { [role_reads_fixture_js_1.ESTIMATE]: '74.31' } },
        },
        {
            ...rename,
            kept: 'a total over records of others',
            secret: '8412.25',
            says: 'The loader has brought in 8412.25, so rename it.',
            reads: [get(role_reads_fixture_js_1.MACHINE)],
        },
        {
            type: ORDER,
            record: w.order,
            kept: 'a price on the lines that a button makes',
            secret: '285.75',
            says: 'All is done, so make the bill.',
            reads: [],
            act: act(`${ORDER}_bills_generate`),
            input: { recordId: w.order },
            onlyWhenDone: true,
        },
        {
            ...rename,
            kept: 'a type they may not read',
            secret: 'visit First',
            says: 'After visit First, rename it.',
            reads: [list(role_reads_fixture_js_1.VISIT)],
        },
        {
            kept: 'the record it stands on',
            secret: 'visit First',
            says: 'Call visit First done.',
            reads: [],
            type: role_reads_fixture_js_1.VISIT,
            record: w.visit,
            act: act(`${role_reads_fixture_js_1.VISIT}_update`),
            input: { recordId: w.visit, patch: { [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_name`)]: 'Over' } },
            notThere: true,
        },
    ];
    for (const one of cases)
        await t.test(one.kept, async () => {
            await w.hold(one);
            const his = await walked(w, w.ben, one);
            for (const [door, told] of Object.entries(his))
                strict_1.default.ok(!J(told ?? null).includes(one.secret), `${door} tells it`);
            const open = one.notThere ? null : 'withheld';
            const asked = one.onlyWhenDone ? null : open;
            for (const door of ['read', 'yes'])
                strict_1.default.deepEqual(stands(his, door), [open, asked], door);
            strict_1.default.doesNotMatch(J(his['sayYes proposed']), /"review"/u);
            strict_1.default.doesNotMatch(J(his['sayYes asked']), /"review"/u);
            // A no is theirs to give, and so is stopping what they are told of.
            strict_1.default.deepEqual(await w.done(), one.notThere
                ? []
                : [
                    ...(one.onlyWhenDone ? [] : ['workflow_decide_approval']),
                    'workflow_decline_proposal',
                    'workflow_stop_run',
                    'workflow_try_again',
                ]);
            strict_1.default.deepEqual([his.stop, his.tryAgain], one.notThere ? [false, false] : [true, true]);
            strict_1.default.equal(await w.billsMade(), 0);
            // Whoever sees all of it is told it at the same doors, and may say yes.
            await w.hold(one);
            const hers = await w.run(w.ana.actor, async (view) => {
                const answers = w.world.runtime.workflowAnswers;
                const [run] = (await answers.runs(view)).runs;
                return {
                    open: (await answers.open(view)).rows.map(({ says }) => says),
                    steps: run.steps
                        .filter(({ kind }) => kind !== 'query')
                        .map(({ says, note }) => [says, note]),
                    read: (await each((id) => answers.read(view, id))).map((found) => found?.status ?? null),
                };
            });
            const both = (value) => one.onlyWhenDone ? [value] : [value, value];
            strict_1.default.deepEqual(hers, {
                open: both(one.says),
                steps: both([one.says, `No: ${one.says}`]),
                read: ['review', one.onlyWhenDone ? null : 'review'],
            });
        });
});
