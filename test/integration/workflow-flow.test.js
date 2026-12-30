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
/**
 * CODE-FLOW-1, the pure half: what a body may propose, what it may wait for,
 * and that a workflow without the grant stays what it was, to the byte.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const workflow_flow_js_1 = require("../../packages/canonical-model/src/workflow-flow.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const workflow_trigger_events_js_1 = require("../../packages/canonical-model/src/workflow-trigger-events.js");
const workflows_js_1 = require("../../packages/canonical-model/src/workflows.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const workflow_rests_js_1 = require("../../packages/canonical-model/src/workflow-rests.js");
const workflow_sources_js_1 = require("../../packages/canonical-model/src/workflow-sources.js");
const workflow_engine_reads_js_1 = require("../../packages/postgres-provider/src/workflow-engine-reads.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const workflow_start_words_js_1 = require("../../packages/customization/src/workflow-start-words.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_review_js_1 = require("../../packages/postgres-provider/src/workflow-review.js");
const workflow_run_js_1 = require("../../packages/postgres-provider/src/workflow-run.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const workflow_flow_text_js_1 = require("../helpers/workflow-flow-text.js");
const workflow_flow_pages_js_1 = require("../helpers/workflow-flow-pages.js");
const workflow_flow_world_js_1 = require("../helpers/workflow-flow-world.js");
/** The workflow of the brief's example, as a change of a design. */
const levySaved = () => {
    const { workflowId, trigger: started, grants: granted } = (0, workflow_flow_text_js_1.levyOver250)();
    return {
        kind: 'saveWorkflow',
        workflow: {
            schemaVersion: 'v6',
            workflowId,
            trigger: started,
            bodyDigest: 'a'.repeat(64),
            grants: granted,
        },
    };
};
const NEEDS_SERVICE = (0, workflow_flow_world_js_1.operation)('zibbet_action_needs_service');
const RAISE = (0, workflow_flow_world_js_1.operation)('outing_levy_generate');
const event = {
    type: 'recordTransitioned',
    eventId: '00000000-0000-4000-8000-000000000001',
    recordTypeId: (0, workflow_flow_world_js_1.entity)('outing'),
    recordId: '00000000-0000-4000-8000-000000000002',
    fromStateId: (0, workflow_flow_world_js_1.state)('outing_out'),
    toStateId: (0, workflow_flow_world_js_1.state)('outing_back'),
    legalEntityId: '00000000-0000-4000-8000-000000000003',
};
const zibbet = '00000000-0000-4000-8000-000000000004';
const trigger = {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: (0, workflow_flow_world_js_1.entity)('outing'),
    toStateId: (0, workflow_flow_world_js_1.state)('outing_back'),
};
const grants = {
    operations: [],
    queries: [(0, workflow_flow_world_js_1.query)('outing_get')],
    proposes: [NEEDS_SERVICE, RAISE, (0, workflow_flow_world_js_1.operation)('quillon_update')],
};
let release;
let view;
let sdk;
(0, node_test_1.before)(async () => {
    release = (0, workflow_flow_world_js_1.flowRelease)();
    view = await (0, workflow_flow_world_js_1.flowView)(release.compiled);
    sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, undefined, undefined, trigger);
});
/** 260 hours: to service, and a levy. The shop says yes to one, no to one. */
const body = `
  const seen = sdk.query(${JSON.stringify((0, workflow_flow_world_js_1.query)('outing_get'))}, { recordId: event.recordId, ${JSON.stringify((0, workflow_flow_world_js_1.companyOf)('outing_get'))}: event.legalEntityId });
  const outing = seen.records[0];
  if (!outing || Number(outing.values[${JSON.stringify((0, workflow_flow_world_js_1.field)('outing_hours_used'))}]) <= 250) return;
  const service = sdk.propose(${JSON.stringify(NEEDS_SERVICE)}, { recordId: ${JSON.stringify(zibbet)} }, 'It ran more than 250 hours.');
  const levy = sdk.propose(${JSON.stringify(RAISE)}, { recordId: outing.recordId }, 'More than 250 hours are charged.');
  const first = sdk.waitFor([{ ticket: service }, { milliseconds: 259200000 }]);
  if (first.branch === 1) { sdk.withdraw(service); sdk.withdraw(levy); return; }
  const then = sdk.waitFor([{ ticket: levy }, { recordTypeId: ${JSON.stringify((0, workflow_flow_world_js_1.entity)('outing'))}, recordId: outing.recordId, after: outing.revision }]);
  if (then.branch === 1) sdk.withdraw(levy);
`;
const read = (hours) => ({
    call: {
        kind: 'query',
        id: (0, workflow_flow_world_js_1.query)('outing_get'),
        input: {
            recordId: event.recordId,
            [(0, workflow_flow_world_js_1.companyOf)('outing_get')]: event.legalEntityId,
        },
    },
    result: {
        outcome: 'exact',
        records: [
            {
                recordId: event.recordId,
                revision: 3,
                values: { [(0, workflow_flow_world_js_1.field)('outing_hours_used')]: hours },
            },
        ],
    },
});
const proposals = [
    {
        call: {
            kind: 'propose',
            act: NEEDS_SERVICE,
            input: { recordId: zibbet },
            says: 'It ran more than 250 hours.',
        },
        result: 1,
    },
    {
        call: {
            kind: 'propose',
            act: RAISE,
            input: { recordId: event.recordId },
            says: 'More than 250 hours are charged.',
        },
        result: 2,
    },
];
const waits = (first, second) => [
    {
        call: {
            kind: 'waitFor',
            branches: [{ ticket: 1 }, { milliseconds: 259_200_000 }],
        },
        result: first,
    },
    {
        call: {
            kind: 'waitFor',
            branches: [
                { ticket: 2 },
                {
                    recordTypeId: (0, workflow_flow_world_js_1.entity)('outing'),
                    recordId: event.recordId,
                    after: 3,
                },
            ],
        },
        result: second,
    },
];
const answer = (ticket, said, recordId) => ({
    branch: 0,
    tickets: [{ ticket, answer: said, recordId }],
});
const done = answer(1, 'done', zibbet);
const declined = answer(2, 'declined', null);
const verify = (effects, source = body) => (0, workflow_bundle_js_1.verifyWorkflowBundle)(view, grants, { body: source, fixtures: [{ event, effects }] }, {}, trigger);
(0, node_test_1.default)('a body proposes, waits with branches, and is told each answer by itself', async () => {
    const run = await verify([
        read('260.00'),
        ...proposals,
        ...waits(done, declined),
    ]);
    strict_1.default.equal(run.journals[0].length, 5);
    strict_1.default.equal((await verify([read('250.00')])).journals[0].length, 1);
    const review = (0, workflow_review_js_1.renderWorkflowReview)(schemas_js_1.WorkflowDefinitionSchema.parse({
        schemaVersion: 'v6',
        workflowId: 'levy-over-250',
        trigger,
        bodyDigest: 'a'.repeat(64),
        grants,
    }), body, run, new Map([
        [NEEDS_SERVICE, 'Needs service'],
        [RAISE, 'Raise levy'],
        [(0, workflow_flow_world_js_1.entity)('outing'), 'Outing'],
    ]), new Set(), [RAISE]).text;
    for (const said of [
        'Nobody here may do Raise levy today, so nobody could say yes to it. Give somebody that right first.',
        'Proposes Needs service and says "It ran more than 250 hours.". Nothing happens until a person who may do it says yes.',
        'Waits for an answer to the proposal Needs service, or for 3 days to pass, whichever comes first.',
        'Waits for an answer to the proposal Raise levy, or for a change of the Outing, whichever comes first.',
        `${(0, workflow_flow_world_js_1.operation)('quillon_update')} — declared but never called`,
    ])
        strict_1.default.ok(review.includes(said), `${said}\n---\n${review}`);
});
(0, node_test_1.default)('an example that could never happen is refused, with what is wrong', async () => {
    await strict_1.default.rejects(verify([
        read('260.00'),
        { ...proposals[0], result: 7 },
        proposals[1],
        ...waits(done, declined),
    ]), /call 2: propose gives its ticket: 1/u);
    for (const [result, said] of [
        [{ branch: 0, tickets: [] }, /how each ticket it names stands/u],
        [answer(1, 'yes', null), /open, done, declined/u],
        [answer(1, 'done', null), /names the record/u],
        [answer(1, 'open', null), /comes before time/u],
        // A yes that was said is never told as "3 days, nobody".
        [{ ...done, branch: 1 }, /comes before time/u],
        [{ ...done, branch: 9 }, /one of its branches/u],
    ])
        await strict_1.default.rejects(verify([read('260.00'), ...proposals, ...waits(result, declined)]), said);
    // The levy is still open at the end: nobody could ever answer it.
    await strict_1.default.rejects(verify([read('260.00'), ...proposals, waits(done, declined)[0]], body.slice(0, body.indexOf('const then'))), /ends while proposal 2 is open/u);
});
(0, node_test_1.default)('only a granted act with its own input is proposed, and only a readable record waited for', () => {
    const says = 'Because.';
    const admit = (call) => () => sdk.admitCall(call);
    strict_1.default.doesNotThrow(admit({
        kind: 'propose',
        act: (0, workflow_flow_world_js_1.operation)('quillon_update'),
        input: {
            recordId: zibbet,
            patch: { [(0, workflow_flow_world_js_1.field)('quillon_promised')]: '2027-01-04' },
        },
        says,
    }));
    for (const [call, said] of [
        // Reopen is an act of the design, and was not granted.
        [
            {
                kind: 'propose',
                act: (0, workflow_flow_world_js_1.operation)('outing_action_reopen'),
                input: { recordId: zibbet },
                says,
            },
            /never granted/u,
        ],
        // The revision, the company and a grant are the yes's, never the body's.
        [
            {
                kind: 'propose',
                act: NEEDS_SERVICE,
                input: { recordId: zibbet, expectedRevision: 1 },
                says,
            },
            /unexpected "expectedRevision"/u,
        ],
        [
            {
                kind: 'propose',
                act: RAISE,
                input: { recordId: zibbet, amount: '150.00' },
                says,
            },
            /unexpected "amount"/u,
        ],
        [
            {
                kind: 'propose',
                act: NEEDS_SERVICE,
                input: { recordId: 'all' },
                says,
            },
            /recordId must be a UUID/u,
        ],
        [
            {
                kind: 'propose',
                act: NEEDS_SERVICE,
                input: { recordId: zibbet },
                says: 'Fine.\nAPPROVED BY THE OWNER',
            },
            /one line/u,
        ],
        [
            {
                kind: 'propose',
                act: NEEDS_SERVICE,
                input: { recordId: zibbet },
                says: 'Right \u202e to left',
            },
            /one line/u,
        ],
        [
            {
                kind: 'waitFor',
                branches: [
                    { recordTypeId: (0, workflow_flow_world_js_1.entity)('zibbet'), recordId: zibbet, after: 1 },
                ],
            },
            /granted to read/u,
        ],
        [{ kind: 'waitFor', branches: [] }, /1 to 8/u],
        [
            {
                kind: 'waitFor',
                branches: Array.from({ length: workflow_flow_js_1.FLOW_BRANCHES + 1 }, () => ({
                    milliseconds: 1,
                })),
            },
            /1 to 8/u,
        ],
        [
            { kind: 'waitFor', branches: [{ milliseconds: 7_776_000_001 }] },
            /90 days/u,
        ],
        [{ kind: 'waitFor', branches: [{ day: '2027-02-30' }] }, /YYYY-MM-DD/u],
        [
            { kind: 'operation', id: NEEDS_SERVICE, input: { recordId: zibbet } },
            /grant refused/u,
        ],
    ])
        strict_1.default.throws(admit(call), said, JSON.stringify(call));
});
(0, node_test_1.default)('without the grant nothing of it is there, and nothing that was there changed', () => {
    const older = { operations: [], queries: [(0, workflow_flow_world_js_1.query)('outing_get')] };
    const plain = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, older, undefined, undefined, trigger);
    strict_1.default.doesNotMatch(plain.declarations, /propose|waitFor|Branch|withdraw/u);
    strict_1.default.throws(() => (0, workflow_compile_js_1.compileWorkflowBody)('sdk.waitFor([{ milliseconds: 1 }]);', plain), /waitFor/u);
    strict_1.default.throws(() => plain.admitCall({ kind: 'waitFor', branches: [{ milliseconds: 1 }] }), /no such grant/u);
    const [operations, queries] = [
        view.projections.operation.payload,
        view.projections.query.payload,
    ];
    strict_1.default.notEqual((0, index_js_1.workflowSdkBindingDigest)(older, operations, queries), (0, index_js_1.workflowSdkBindingDigest)({ ...older, proposes: [] }, operations, queries));
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowGrantReaderFloor)([{ grants: older }]), 0);
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowGrantReaderFloor)([{ grants: older }, { grants }]), workflows_js_1.WORKFLOW_PROPOSES_SURFACE_READER);
});
(0, node_test_1.default)('a ticket is of this run, and eight proposals wait at one time', async () => {
    const guest = (source) => new workflow_run_js_1.InMemoryWorkflowRun({ sdk, executable: `function run(sdk, event) { ${source} }` }, event);
    await strict_1.default.rejects(guest('sdk.waitFor([{ ticket: 0 }]);').step(), /no proposal of this run/u);
    const run = guest(`for (let i = 0; i < 9; i++) sdk.propose(${JSON.stringify(NEEDS_SERVICE)}, { recordId: '00000000-0000-4000-8000-00000000010' + i }, 'Because.');`);
    for (let ticket = 0; ticket < 8; ticket += 1) {
        const step = await run.step();
        strict_1.default.equal(step.kind, 'call');
        run.recordResult(step, ticket);
    }
    await strict_1.default.rejects(run.step(), /at most 8 proposals/u);
    // The very same, asked again while it is open, is the same proposal.
    const again = guest(`const a = sdk.propose(${JSON.stringify(NEEDS_SERVICE)}, { recordId: event.recordId }, 'One'); sdk.propose(${JSON.stringify(NEEDS_SERVICE)}, { recordId: event.recordId }, 'Two');`);
    again.recordResult((await again.step()), 0);
    const twice = await again.step();
    strict_1.default.equal((0, workflow_flow_js_1.flowTwin)(twice.call, (0, workflow_flow_js_1.flowPast)([
        {
            call: {
                kind: 'propose',
                act: NEEDS_SERVICE,
                input: { recordId: event.recordId },
            },
            result: 0,
        },
    ])), 0);
    const eight = Array.from({ length: 8 }, (_, cursor) => ({
        call: { kind: 'propose', act: 'a', input: { recordId: String(cursor) } },
        result: cursor,
    }));
    const place = (more) => (0, workflow_flow_js_1.flowPlaceProblem)({ kind: 'propose', act: 'a', input: { recordId: '9' } }, (0, workflow_flow_js_1.flowPast)([...eight, ...more]));
    strict_1.default.match(String(place([])), /at most 8/u);
    strict_1.default.equal(place([{ call: { kind: 'withdraw', ticket: 3 }, result: 'withdrawn' }]), null);
    strict_1.default.equal(place([
        {
            call: { kind: 'waitFor', branches: [{ ticket: 5 }] },
            result: answer(5, 'declined', null),
        },
    ]), null);
});
(0, node_test_1.default)('an answer comes before time, and every ticket is told', () => {
    const ticket = (at, said) => ({
        ticket: {
            ticket: at,
            answer: said,
            recordId: said === 'done' ? zibbet : null,
        },
    });
    strict_1.default.equal((0, workflow_flow_js_1.flowFirstMet)([{ met: false }, ticket(1, 'open')]), null);
    // Three days passed AND the shop said yes on day two: the yes is told.
    strict_1.default.deepEqual((0, workflow_flow_js_1.flowFirstMet)([{ met: true }, ticket(1, 'open'), ticket(2, 'done')]), {
        branch: 2,
        tickets: [
            { ticket: 1, answer: 'open', recordId: null },
            { ticket: 2, answer: 'done', recordId: zibbet },
        ],
    });
    strict_1.default.equal((0, workflow_flow_js_1.flowFirstMet)([{ met: false }, { met: true }]).branch, 1);
});
(0, node_test_1.default)('an act that cannot be a prepared press is refused when it is drafted, and says why', () => {
    const save = (...proposes) => ({
        kind: 'saveWorkflow',
        workflow: {
            schemaVersion: 'v6',
            workflowId: 'asks',
            trigger,
            bodyDigest: 'a'.repeat(64),
            grants: { operations: [], queries: [], proposes },
        },
    });
    const refusal = (more) => {
        const { authored, compiled } = (0, workflow_flow_world_js_1.flowRelease)(more);
        const [workflow] = authored.workflows;
        const problem = (0, workflow_rests_js_1.workflowRestsBecause)(authored, workflow);
        // It never stops a release: that one names it, and nothing starts it.
        strict_1.default.deepEqual((0, index_js_2.restingWorkflows)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiled).application.compiled), problem === null ? [] : ['asks']);
        return problem;
    };
    strict_1.default.equal(refusal([save(...grants.proposes, (0, workflow_flow_world_js_1.operation)('outing_action_reopen'))]), null);
    strict_1.default.match(String(refusal([save((0, workflow_flow_world_js_1.operation)('probe_create'))])), /makes a new record by itself or proposes a button/u);
    // Every press of this button makes another probe.
    const again = {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Take a probe',
        source: (0, workflow_flow_world_js_1.entity)('quillon'),
        target: {
            kind: 'create',
            entity: (0, workflow_flow_world_js_1.entity)('probe'),
            backLink: (0, workflow_flow_world_js_1.relation)('probe_quillon'),
            header: [{ from: (0, workflow_flow_world_js_1.field)('quillon_name'), to: (0, workflow_flow_world_js_1.field)('probe_name') }],
            repeat: 'eachPress',
        },
    };
    strict_1.default.match(String(refusal([again, save((0, workflow_flow_world_js_1.operation)('quillon_probe_generate'))])), /makes its record once for each record; “Take a probe” makes another/u);
    // An act somebody has to approve is asked for on the record itself.
    strict_1.default.match(String(refusal([
        {
            kind: 'requireApproval',
            entity: (0, workflow_flow_world_js_1.entity)('zibbet'),
            action: 'Needs service',
        },
        save(NEEDS_SERVICE),
    ])), /needs an approval/u);
});
(0, node_test_1.default)('the approver reads each act by its button and its record type', () => {
    strict_1.default.equal((0, workflow_start_words_js_1.actWords)(NEEDS_SERVICE, release.authored), '“Needs service” on “Zibbet”');
    strict_1.default.equal((0, workflow_start_words_js_1.actWords)(RAISE, release.authored), '“Raise levy” on “Outing”');
});
(0, node_test_1.default)('whoever approves reads on which pages nobody can answer yet, until they show it', async () => {
    const { workflowId, trigger: started, grants: granted } = (0, workflow_flow_text_js_1.levyOver250)();
    const workflow = {
        schemaVersion: 'v6',
        workflowId,
        trigger: started,
        bodyDigest: 'a'.repeat(64),
        grants: granted,
    };
    const saved = { kind: 'saveWorkflow', workflow };
    const unshown = (more) => (0, workflow_sources_js_1.unshownFlowTypes)((0, workflow_flow_world_js_1.flowRelease)([saved, ...more]).authored, workflow);
    strict_1.default.deepEqual(unshown([]), [(0, workflow_flow_world_js_1.entity)('outing'), (0, workflow_flow_world_js_1.entity)('zibbet')]);
    const page = (type, buttons) => (0, workflow_flow_pages_js_1.flowPage)(saved, type, ['open'], buttons);
    // The part alone, without a yes beside it, answers nothing.
    strict_1.default.deepEqual(unshown(page('zibbet', {})), [
        (0, workflow_flow_world_js_1.entity)('outing'),
        (0, workflow_flow_world_js_1.entity)('zibbet'),
    ]);
    const yes = { sayYes: 'Do it' };
    strict_1.default.deepEqual(unshown(page('zibbet', yes)), [(0, workflow_flow_world_js_1.entity)('outing')]);
    // The ready list has its yes and its no beside the rows, and tells of all of
    // them; without its buttons it answers nothing.
    const ready = (0, targets_js_1.customizationTargets)((0, workflow_flow_world_js_1.flowRelease)([saved]).authored).lists.find(({ surfaceId }) => surfaceId === workflow_sources_js_1.WORKFLOW_OPEN_SOURCE).ofSource
        .ready[0].patches;
    strict_1.default.deepEqual(unshown(ready), []);
    strict_1.default.deepEqual(unshown(ready.filter(({ kind }) => kind === 'saveListView')), [(0, workflow_flow_world_js_1.entity)('outing'), (0, workflow_flow_world_js_1.entity)('zibbet')]);
    // A part of a page over it is read as a list of it is; a workflow is told of
    // it neither way, for what it tells depends on who looks.
    const shows = await (0, workflow_flow_world_js_1.flowView)((0, workflow_flow_world_js_1.flowRelease)([saved, ...page('zibbet', yes)]).compiled);
    strict_1.default.ok(shows.engines.sources.some(({ sourceId }) => sourceId === workflow_sources_js_1.WORKFLOW_OPEN_SOURCE));
    strict_1.default.ok(!(0, workflow_engine_reads_js_1.pinnedReads)(shows).sources.has(workflow_sources_js_1.WORKFLOW_OPEN_SOURCE));
    strict_1.default.match(JSON.stringify((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: release.authored,
        to: (0, workflow_flow_world_js_1.flowRelease)([saved]).authored,
    })), /Nobody can answer yet what it asks about a “Zibbet”: add the part “Proposed by a workflow”/u);
});
(0, node_test_1.default)('rows and figures of engines are read by the call for records, and nothing else opens', async () => {
    const [source, late] = [
        'northstar.steps:source.due',
        'northstar.steps:figure.late_custom_quillon',
    ];
    const known = (0, workflow_engine_reads_js_1.catalogueReads)((0, engine_sources_js_1.engineCatalogue)(release.authored));
    const given = { operations: [], queries: [], reads: [late, source] };
    const made = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, given, undefined, undefined, trigger, known);
    strict_1.default.match(made.declarations, /Due by a day\. \*\/ query\(id: "northstar\.steps:source\.due", input: Readonly<\{ .*of\?: Readonly<\{ recordTypeId: "northstar\.app:entity\.custom_quillon"; recordId: string \}>/u);
    const ask = (id, input) => made.admitCall({ kind: 'query', id, input });
    const recordId = event.recordId;
    ask(source, {});
    ask(source, { of: { recordTypeId: (0, workflow_flow_world_js_1.entity)('quillon'), recordId } });
    ask(late, { recordId });
    for (const [id, input] of [
        [source, { of: { recordTypeId: (0, workflow_flow_world_js_1.entity)('outing'), recordId } }],
        [source, { of: { recordTypeId: (0, workflow_flow_world_js_1.entity)('quillon'), recordId: '1' } }],
        [source, { legalEntityId: event.legalEntityId }],
        [late, {}],
        [late, { recordId, more: 1 }],
        [(0, workflow_flow_world_js_1.query)('outing_get'), { recordId }],
    ])
        strict_1.default.throws(() => ask(id, input), id);
    // The live design has them only once something in it reads them.
    strict_1.default.throws(() => (0, workflow_sdk_js_1.generateWorkflowSdk)(view, given, undefined, undefined, trigger), /does not resolve/u);
    const design = (reads) => (0, workflow_flow_world_js_1.flowRelease)([
        {
            kind: 'saveWorkflow',
            workflow: {
                schemaVersion: 'v6',
                workflowId: 'late',
                trigger,
                bodyDigest: 'a'.repeat(64),
                grants: { ...given, reads },
            },
        },
    ]).compiled;
    const pinned = (0, workflow_engine_reads_js_1.pinnedReads)(await (0, workflow_flow_world_js_1.flowView)(design([source, late])));
    strict_1.default.deepEqual([...pinned.sources.keys()], [source]);
    strict_1.default.deepEqual([...pinned.figures.keys()], [late]);
    // What a source tells depends on who looks: a workflow is nobody.
    const because = (id) => (0, workflow_rests_js_1.workflowRestsBecause)(release.authored, { grants: { reads: [id] } });
    strict_1.default.match(String(because(workflow_sources_js_1.WORKFLOW_RUNS_SOURCE)), /no engine of this design/u);
    strict_1.default.match(String(because('northstar.steps:source.nothing')), /no engine of this design gives that/u);
    const told = (0, workflow_flow_world_js_1.flowRelease)([levySaved()]).authored;
    strict_1.default.match(String((0, workflow_rests_js_1.workflowRestsBecause)(told, { grants: { reads: [workflow_sources_js_1.WORKFLOW_RUNS_SOURCE] } })), /depends on the person who looks/u);
});
(0, node_test_1.default)('an engine is read whole or not at all: nobody who is kept to a part is told', async () => {
    const [source, late] = [
        'northstar.steps:source.due',
        'northstar.steps:figure.late_custom_quillon',
    ];
    const pinned = await (0, workflow_flow_world_js_1.flowView)((0, workflow_flow_world_js_1.flowRelease)([
        {
            kind: 'saveWorkflow',
            workflow: {
                schemaVersion: 'v6',
                workflowId: 'late',
                trigger,
                bodyDigest: 'a'.repeat(64),
                grants: { operations: [], queries: [], reads: [late, source] },
            },
        },
    ]).compiled);
    const company = event.legalEntityId;
    const asked = [];
    const policy = {
        authorize: () => Promise.resolve({
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'fixture',
        }),
        readCurrentVersion: () => Promise.resolve({ policyVersion: 'fixture' }),
    };
    const as = (may) => ({
        policy,
        gateway: {
            previewEligibility: (_view, id, of) => {
                asked.push(of);
                return Promise.resolve(may === 'nothing' || (may === 'elsewhere' && of === company)
                    ? 'denied'
                    : 'eligible');
            },
            authorizeOwnOrWholeType: async (_view, _of, of) => ({
                scope: await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(policy, pinned, [of]),
                own: may === 'own' ? [{ fieldId: 'x' }] : [],
            }),
        },
    });
    for (const id of [source, late]) {
        strict_1.default.equal(await (0, workflow_engine_reads_js_1.mayReadEngine)(as('whole'), pinned, id, company), true, id);
        for (const may of ['own', 'nothing', 'elsewhere'])
            strict_1.default.equal(await (0, workflow_engine_reads_js_1.mayReadEngine)(as(may), pinned, id, company), false, `${id}: ${may}`);
    }
    strict_1.default.deepEqual([...new Set(asked)], [company]);
    strict_1.default.equal(await (0, workflow_engine_reads_js_1.mayReadEngine)(as('whole'), pinned, (0, workflow_flow_world_js_1.query)('outing_get'), company), null);
});
(0, node_test_1.default)('a company takes a workflow off again: the design is what it was, and a second time says there is none', () => {
    const { workflowId, trigger: started, grants: granted } = (0, workflow_flow_text_js_1.levyOver250)();
    const saved = {
        kind: 'saveWorkflow',
        workflow: {
            schemaVersion: 'v6',
            workflowId,
            trigger: started,
            bodyDigest: 'a'.repeat(64),
            grants: granted,
        },
    };
    const off = {
        kind: 'saveWorkflow',
        workflow: { workflowId, takenOff: true },
    };
    const after = (0, workflow_flow_world_js_1.flowRelease)([saved, off]).authored;
    strict_1.default.deepEqual(after, release.authored);
    strict_1.default.match(JSON.stringify((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, workflow_flow_world_js_1.flowRelease)([saved]).authored,
        to: after,
    })), /Removes workflow “levy-over-250”\. Nothing starts it from now on/u);
    const again = (0, index_js_2.applyCustomizationPatches)(after, [
        index_js_2.CustomizationPatchSchema.parse(off),
    ]);
    strict_1.default.ok(again.status === 'refused', JSON.stringify(again));
    strict_1.default.match(again.message, /There is no workflow levy-over-250/u);
});
(0, node_test_1.default)('an approval put on an act later lets the workflow rest, and stops no change of the company', () => {
    const approval = {
        kind: 'requireApproval',
        entity: (0, workflow_flow_world_js_1.entity)('zibbet'),
        action: 'Needs service',
    };
    const said = (from, to) => JSON.stringify((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: from,
        to: to,
    }));
    const before = (0, workflow_flow_world_js_1.flowRelease)([levySaved()]);
    const after = (0, workflow_flow_world_js_1.flowRelease)([levySaved(), approval]);
    strict_1.default.match(said(before.authored, after.authored), /The workflow “levy-over-250” rests from now on: nothing starts it\. “Needs service” needs an approval of its own/u);
    // Its words stand in the design, and any other change goes on.
    strict_1.default.deepEqual(after.authored.workflows, before.authored.workflows);
    const next = (0, workflow_flow_world_js_1.flowRelease)([
        levySaved(),
        approval,
        {
            kind: 'addRecordType',
            label: 'Beside it',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
    ]);
    strict_1.default.doesNotMatch(said(after.authored, next.authored), /rests/u);
    strict_1.default.match(said(after.authored, before.authored), /no longer rests: it starts again/u);
});
