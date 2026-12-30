"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COMPANY-RULES-1 slice 2, without a database: what a rule may answer, when it
 * fails and when it only waits, what a yes holds, and that a rule's move never
 * makes the pressed record have the other one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const company_rule_words_js_1 = require("../../apps/web/src/company-rule-words.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const company_rule_press_js_1 = require("../../packages/postgres-provider/src/company-rule-press.js");
const record_hold_js_1 = require("../../packages/canonical-model/src/record-hold.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const logic_block_runtime_js_1 = require("../../packages/postgres-provider/src/logic-block-runtime.js");
const record_holds_js_1 = require("../../packages/postgres-provider/src/record-holds.js");
const company_rules_js_1 = require("../../packages/runtime/src/company-rules.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const fields = (0, company_rule_fixture_js_1.hireAuthored)().fields.filter((field) => field.entity.targetId === company_rule_fixture_js_1.HIRE);
const compiled = (change = {}) => {
    const block = (0, company_rule_fixture_js_1.cleaningRuleBlock)(change);
    return {
        ...block,
        compiled: { executable: (0, logic_block_compile_js_1.compileLogicBlock)(block).executable },
    };
};
const block = compiled();
const rulesOf = (...blocks) => (0, company_rule_press_js_1.rulesOnMove)({ logicBlocks: blocks, fields }, company_rule_fixture_js_1.HIRE, company_rule_fixture_js_1.RETURNED);
const read = (hours, rules = rulesOf(block)) => (0, company_rule_press_js_1.readRules)(rules, { revision: 3, values: { [company_rule_fixture_js_1.HOURS]: hours } });
const steps = ['service', 'charge'].map((port) => `northstar.app:linkedstep.rule_${port}`);
const done = (output) => ({
    kind: 'done',
    output: JSON.stringify(output),
});
(0, node_test_1.default)('249 and 250 hours answer no to both steps and 251 answers yes, from the stored figure', async () => {
    for (const [hours, yes] of [
        ['249.0', false],
        ['250.0', false],
        ['251.0', true],
    ]) {
        const asked = await (0, company_rule_press_js_1.askRules)(read(hours), { tenant: 't' });
        strict_1.default.deepEqual(asked.answers, Object.fromEntries(steps.map((step) => [step, yes])), hours);
        strict_1.default.equal(asked.revision, 3);
        strict_1.default.equal(asked.failed, undefined);
        strict_1.default.deepEqual(asked.rules, [
            {
                logicBlockId: 'cleaning-rule',
                label: 'Cleaning rule',
                read: [{ label: 'Hours used', value: hours.slice(0, 3) }],
            },
        ]);
    }
});
(0, node_test_1.default)('an engine that returns anything but the declared yes or no, breaks, runs on or gives two answers fails, and no step is offered', async () => {
    let turn = 0;
    const engines = [
        ['an amount', async () => done({ service: true, charge: 150 })],
        [
            'one answer more',
            async () => done({ service: true, charge: true, post: true }),
        ],
        ['one answer less', async () => done({ service: true })],
        ['a list of steps', async () => done(['charge'])],
        ['too long', async () => ({ kind: 'time-limit' })],
        ['too much work', async () => ({ kind: 'cpu-limit' })],
        ['broken', async () => ({ kind: 'execution-failed' })],
        [
            'two answers',
            async () => done({ service: true, charge: (turn += 1) % 2 === 0 }),
        ],
    ];
    for (const [what, execute] of engines) {
        const asked = await (0, company_rule_press_js_1.askRules)(read('251'), { tenant: 't', execute });
        strict_1.default.equal(asked.failed, true, what);
        strict_1.default.deepEqual(asked.answers, Object.fromEntries(steps.map((step) => [step, false])), `${what}: a step is offered`);
    }
});
(0, node_test_1.default)('one rule that fails takes every rule’s steps with it; two rules are asked in the order of their positions', async () => {
    const second = {
        ...block,
        logicBlockId: 'a-second-rule',
        label: 'Second',
        uses: [
            {
                ...block.uses[0],
                proposes: {
                    ...block.uses[0].proposes,
                    position: 2,
                    steps: block.uses[0].proposes.steps.map(({ port, step }) => ({
                        port,
                        step: { ...step, stepId: `${step.stepId}_two` },
                    })),
                },
            },
        ],
    };
    const rules = rulesOf(second, block);
    strict_1.default.deepEqual(rules.map((one) => one.block.label), ['Cleaning rule', 'Second']);
    const asked = await (0, company_rule_press_js_1.askRules)(read('251', rules), { tenant: 't' });
    strict_1.default.deepEqual(Object.values(asked.answers), [true, true, true, true]);
    let runs = 0;
    const failed = await (0, company_rule_press_js_1.askRules)(read('251', rules), {
        tenant: 't',
        execute: async () => (runs += 1) > 2
            ? { kind: 'execution-failed' }
            : done({ service: true, charge: true }),
    });
    strict_1.default.equal(failed.failed, true);
    strict_1.default.deepEqual(Object.values(failed.answers), [false, false, false, false]);
});
(0, node_test_1.default)('an empty or unreadable field stops and is named; it is no failure of the rule', () => {
    for (const [value, why] of [
        [null, 'which needs a value'],
        [undefined, 'which needs a value'],
        ['251.55', 'which has more than 1 decimal places'],
    ])
        strict_1.default.throws(() => read(value), (error) => {
            strict_1.default.equal(error.name, 'CompanyRuleStop');
            strict_1.default.ok(error.message.startsWith(`“Cleaning rule” reads Hours used, ${why}. Nothing was done.`), error.message);
            return true;
        });
});
(0, node_test_1.default)('rules have places of their own; a full or slow server says to press again, never to go on without the rule', async () => {
    strict_1.default.deepEqual({ ...company_rule_press_js_1.COMPANY_RULE_LIMITS }, { perTenant: 1, process: 4, waiting: 2, waitMs: 5000 });
    strict_1.default.notEqual(company_rule_press_js_1.COMPANY_RULE_SLOTS, logic_block_runtime_js_1.LOGIC_BLOCK_EVALUATION_SLOTS);
    const busy = { message: company_rules_js_1.COMPANY_RULE_SENTENCES.busy };
    const slots = new logic_block_runtime_js_1.LogicBlockEvaluationSlots({
        perTenant: 1,
        process: 4,
        waiting: 0,
        waitMs: 50,
    });
    const release = await slots.acquire('t');
    await strict_1.default.rejects((0, company_rule_press_js_1.askRules)(read('251'), { tenant: 't', slots }), busy);
    // Another customer is not kept waiting by this one.
    strict_1.default.equal((await (0, company_rule_press_js_1.askRules)(read('251'), { tenant: 'other', slots })).failed, undefined);
    release();
    // An engine that does not start is the server's fault, not the rule's.
    const ended = await (0, logic_block_runtime_js_1.runLogicBlockIsolate)(block.compiled.executable, '{}', {
        engine: 'file:///there/is/no/engine.js',
    });
    strict_1.default.deepEqual(ended, { kind: 'not-started' });
    for (const execute of [
        async () => ended,
        async () => {
            throw new Error('Logic block isolate startup expired');
        },
    ])
        await strict_1.default.rejects((0, company_rule_press_js_1.askRules)(read('251'), { tenant: 't', slots, execute }), busy, 'a server that cannot start the engine offers the action without the rule');
    // A rule that itself runs too long is another thing: it failed.
    const endless = compiled({
        block: {
            body: 'if (input.hours > 90000) { while (true) { /* never ends */ } } const over = input.hours > 2500; return { service: over, charge: over };',
        },
    });
    strict_1.default.equal((await (0, company_rule_press_js_1.askRules)(read('9001', rulesOf(endless)), { tenant: 't', slots }))
        .failed, true);
    strict_1.default.deepEqual(await (0, logic_block_runtime_js_1.runLogicBlockIsolate)(endless.compiled.executable, '{"hours":90010}', {
        instructionBudget: Number.MAX_SAFE_INTEGER,
        wallMs: 50,
    }), { kind: 'time-limit' });
    // Past the time for all rules of one press; the place is held to its end.
    let finish = () => undefined;
    const slow = (0, company_rule_press_js_1.askRules)(read('251'), {
        tenant: 't',
        slots,
        budgetMs: 30,
        execute: () => new Promise((resolve) => {
            finish = resolve;
        }),
    });
    await strict_1.default.rejects(slow, busy);
    strict_1.default.equal(slots.active('t'), 1, 'a run that goes on gave its place back');
    finish({ kind: 'execution-failed' });
    await new Promise((resolve) => setImmediate(resolve));
    finish({ kind: 'execution-failed' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    strict_1.default.equal(slots.active('t'), 0);
});
(0, node_test_1.default)('what the rule read is compared with what is stored after the action’s own write', () => {
    const rules = rulesOf(block);
    const { inputs } = read('249.0', rules);
    strict_1.default.doesNotThrow(() => (0, company_rule_press_js_1.requireSameRuleInputs)(rules, inputs, { [company_rule_fixture_js_1.HOURS]: '249.0' }));
    for (const [stored, bound] of [
        [{ [company_rule_fixture_js_1.HOURS]: '251.0' }, inputs],
        [{}, inputs],
        [{ [company_rule_fixture_js_1.HOURS]: '249.0' }, undefined],
    ])
        strict_1.default.throws(() => (0, company_rule_press_js_1.requireSameRuleInputs)(rules, bound, stored), {
            name: 'CompanyRuleStop',
            message: company_rules_js_1.COMPANY_RULE_SENTENCES.inside('Cleaning rule', 'Hours used'),
        });
});
(0, node_test_1.default)('a yes holds every step of the list in its order, and only a rule’s step may be left out', () => {
    const rule = { logicBlockId: 'cleaning-rule', port: 'service' };
    const step = (stepId, ruled) => ({ stepId, ...(ruled ? { rule } : {}) });
    const [own, asked] = ['northstar.app:step.own', 'northstar.app:step.rule'];
    const list = [step(own, false), step(asked, true)];
    const runs = (stepId) => ({
        stepId,
        targetRecordId: '7f0c3c57-6c5b-4a3e-9d6f-0b8f6f4a1c11',
        targetRevision: 1,
        expect: 'run',
    });
    const no = (stepId) => ({ stepId, expect: 'notProposed' });
    strict_1.default.ok((0, company_rules_js_1.entriesOfList)(list, [runs(own), no(asked)]));
    strict_1.default.ok((0, company_rules_js_1.entriesOfList)(list, [runs(own), runs(asked)]));
    for (const [what, told] of [
        ['an own step left out', [no(own), no(asked)]],
        ['a step that is not told', [runs(own)]],
        ['another order', [no(asked), runs(own)]],
        ['a step twice', [runs(own), runs(own)]],
        ['a step that is not there', [runs(own), no('northstar.app:step.gone')]],
        ['more than a no', [runs(own), { ...no(asked), targetRevision: 1 }]],
    ])
        strict_1.default.equal((0, company_rules_js_1.entriesOfList)(list, told), null, what);
    const definition = { effect: { linkedSteps: list, toStateId: 'x' } };
    strict_1.default.equal((0, company_rules_js_1.withSteps)(definition, () => true), definition);
    strict_1.default.deepEqual((0, company_rules_js_1.withSteps)(definition, () => false), { effect: { toStateId: 'x' } });
});
(0, node_test_1.default)('a rule’s move into a stage that stops bookings never takes the other record, and nothing counts on it', () => {
    const application = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.hireAuthored)([{ kind: 'saveLogicBlock', block }]))).application;
    const payload = application.compiled.stagedArtifacts
        .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
        .filter((text) => text.includes('"operations":['))
        .map((text) => JSON.parse(text))
        .find((one) => one.operations?.some((op) => op.operationId === company_rule_fixture_js_1.RETURNED_OP && op.inputContract));
    strict_1.default.ok(payload, 'the compiled operations were not found');
    const catalog = [...(0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload)];
    const moveOf = (operationId) => catalog.find((op) => op.operationId === operationId);
    const service = moveOf(company_rule_fixture_js_1.NEEDS_SERVICE);
    // The loader can be booked, but not in service.
    catalog.push({
        operationId: 'northstar.app:operation.hold',
        lifecycle: 'active',
        effect: { kind: 'registeredCapabilityEffect', capability: {} },
        booking: {
            resourceEntity: service.effect.entity.targetId,
            resourceBlocks: {
                fieldId: service.effect.stateFieldId,
                values: [service.effect.toStateId],
            },
        },
    });
    const returned = moveOf(company_rule_fixture_js_1.RETURNED_OP);
    const does = (source) => (0, record_holds_js_1.stepOf)(catalog, source, company_rule_fixture_js_1.HIRE_LOADER, service.effect).does;
    strict_1.default.equal(does(returned), 'asked', 'a rule’s move takes the other record');
    strict_1.default.deepEqual((0, record_holds_js_1.holdLinks)(catalog), []);
    // The same step as the action's own takes it, as before.
    const own = {
        ...returned,
        effect: {
            ...returned.effect,
            linkedSteps: returned.effect.linkedSteps.map((step) => {
                const bare = { ...step };
                delete bare.rule;
                return bare;
            }),
        },
    };
    strict_1.default.equal(does(own), 'keeps');
    const other = catalog.map((op) => (op === returned ? own : op));
    strict_1.default.equal((0, record_holds_js_1.holdLinks)(other).length, 1);
    strict_1.default.deepEqual((0, record_holds_js_1.finishedLinks)(catalog, returned.effect), []);
});
(0, node_test_1.default)('a step a rule asks for is its own move or already done, wherever the record stands; an action’s own steps are what they were', () => {
    const stopped = new Set(['service', 'repair']);
    const edge = { from: 'ready', to: 'service' };
    const at = (does, state, has, others) => (0, record_hold_js_1.stepOutcome)(does, edge, stopped, { state, has, had: has, others });
    for (const has of [false, true])
        for (const others of [false, true])
            for (const [state, expected] of [
                ['ready', others ? 'held' : 'move'],
                ['service', 'alreadyMoved'],
                ['hired', 'wrongState'],
                ['repair', 'wrongState'],
            ])
                strict_1.default.equal(at('asked', state, has, others), expected, `${state}, has ${String(has)}, others ${String(others)}`);
    strict_1.default.equal((0, record_hold_js_1.stepDoes)({ ...edge, asked: true }, false, stopped), 'asked');
    strict_1.default.equal((0, record_hold_js_1.stepDoes)({ ...edge, asked: true }, true, stopped), 'asked');
    strict_1.default.equal((0, record_hold_js_1.stepDoes)(edge, false, stopped), 'keeps');
    strict_1.default.equal(at('lets', 'hired', false, false), 'free');
    strict_1.default.equal(at('lets', 'repair', true, false), 'elsewhere');
    // The words name the unit, where it stands, and where the rule wants it.
    strict_1.default.equal((0, linked_step_review_js_1.linkedMoveLine)({
        kind: 'move',
        stepId: 's',
        operationId: 'o',
        targetEntityId: 'e',
        targetRecordId: 'r',
        outcome: 'wrongState',
        asked: true,
        fromStateId: 'Ready',
        toStateId: 'In service',
        currentStateId: 'On hire',
        heldBy: [{ entityId: 'h', recordId: null }],
    }, {
        step: 'Needs service',
        target: 'Loader',
        targetName: '7',
        state: String,
        heldBy: [null],
    }), 'A rule asks to move Loader 7 from Ready to In service (Needs service), but it is On hire, and another record you cannot see still holds it. Nothing is done: finish that first, or ask whoever manages Customize to change the rule.');
});
(0, node_test_1.default)('the words: what the rule read and asks for, and what an earlier press made', () => {
    const asked = {
        revision: 1,
        inputs: {},
        rules: [
            {
                logicBlockId: 'cleaning-rule',
                label: 'Cleaning rule',
                read: [{ label: 'Hours used', value: '251' }],
            },
        ],
        answers: { a: true, b: false },
    };
    const rule = { logicBlockId: 'cleaning-rule' };
    const list = [
        { stepId: 'a', label: 'Needs service', rule },
        { stepId: 'b', label: 'Raise cleaning charge', rule },
        { stepId: 'c', label: 'Make follow up' },
    ];
    strict_1.default.equal((0, company_rule_words_js_1.ruleSentences)({ asked }, list, []), 'Cleaning rule (Hours used 251): asks for “Needs service”.');
    strict_1.default.equal((0, company_rule_words_js_1.ruleSentences)({ asked: { ...asked, answers: {} } }, list, []), 'Cleaning rule (Hours used 251): nothing to add.');
    strict_1.default.equal((0, company_rule_words_js_1.ruleSentences)({}, list, []), '');
    const raised = {
        stepId: 'b',
        button: 'Raise cleaning charge',
        asked: true,
        record: 'Extra charge EC-12',
        figures: [{ label: 'Price', there: '150.00', now: '150.00' }],
    };
    strict_1.default.equal((0, company_rule_words_js_1.raisedSentence)(raised, false), 'Extra charge EC-12 (Price 150.00) from an earlier press still stands. No other one is made.');
    // Somebody who may not open it reads only that one stands.
    strict_1.default.equal((0, company_rule_words_js_1.raisedSentence)({ ...raised, asked: false, record: null, figures: [] }, false), 'The rule does not ask for “Raise cleaning charge” now, but a record that “Raise cleaning charge” made at an earlier press still stands. You may not open it, so its figures are not shown.');
});
(0, node_test_1.default)('a release whose rule asks for a step this server does not list is not admitted, whoever compiled it', async (t) => {
    const { compiled, normalizedDefinitionBytes: bytes } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, company_rule_fixture_js_1.hireRelease)((0, company_rule_fixture_js_1.hireAuthored)([{ kind: 'saveLogicBlock', block }]))).application;
    const tenantId = '10000000-0000-4000-8000-000000000001';
    const environmentId = '20000000-0000-4000-8000-000000000002';
    const principalId = '30000000-0000-4000-8000-000000000003';
    const identity = {
        tenantId,
        environmentId,
        principalId,
        sessionId: '40000000-0000-4000-8000-000000000004',
    };
    const context = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity).enter({ headers: {} });
    const definition = (0, index_js_1.parseNormalizedApplicationPackageJson)(bytes);
    const revision = {
        canonicalizationProfileVersion: index_js_1.CANONICALIZATION_PROFILE_VERSION,
        contentHash: (0, index_js_1.canonicalizeAndHash)(definition).contentHash,
        createdAt: '2026-12-24T00:00:00.000Z',
        createdBy: principalId,
        desiredState: bytes,
        hashAlgorithm: index_js_1.CONTENT_HASH_ALGORITHM,
        languageVersion: definition.languageVersion,
        normalizationProfileVersion: definition.normalizationProfileVersion,
        parentRevisionId: null,
        provenance: 'firstParty',
        revisionId: '50000000-0000-4000-8000-000000000005',
        schemaVersion: definition.schemaVersion,
        tenantId,
    };
    const reached = 'the release was admitted';
    const pool = new pg_1.default.Pool();
    t.after(() => pool.end());
    t.mock.method(pool, 'connect', () => {
        throw new Error(reached);
    });
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(pool);
    t.mock.method(repository, 'getAppPackageRevision', async () => revision);
    const stage = () => repository.stageTenantReleaseCandidate(context, {
        appPackageRevisionId: revision.revisionId,
        compiledRelease: compiled,
        createdBy: principalId,
        environmentId,
        releaseId: '60000000-0000-4000-8000-000000000006',
        tenantId,
    });
    await strict_1.default.rejects(stage(), { message: reached });
    // A server whose list no longer has the kind that this release was made with.
    const entry = index_js_1.STEP_CATALOG.move;
    delete entry.proposable;
    try {
        await strict_1.default.rejects(stage(), {
            code: 'COMPANY_RULE_NOT_ADMITTED',
            message: /A company rule can ask for two kinds of step/u,
        });
    }
    finally {
        entry.proposable = true;
    }
});
