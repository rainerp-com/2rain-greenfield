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
 * SANDBOXED-LOGIC-1: a logic block is a pure calculation with its own
 * examples, written in Customize or proposed by the assistant through the
 * same `saveLogicBlock` member. Each silent-harm claim below names the check
 * whose removal reds it (test/evidence/SANDBOXED-LOGIC-1.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const logic_block_js_1 = require("../../packages/postgres-provider/src/logic-block.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const logic_block_fixture_js_1 = require("../helpers/logic-block-fixture.js");
const scalar = (body) => index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'probe',
    label: 'Probe',
    description: 'A test calculation.',
    inputs: [{ key: 'rate', label: 'Rate', type: 'integer' }],
    outputs: [{ key: 'charge', label: 'Charge', type: 'integer' }],
    body,
    examples: [{ label: 'One', input: { rate: 1 }, output: { charge: 1 } }],
});
(0, node_test_1.default)('a rental charge with weekend rates, a minimum length and a customer discount passes its examples and proposes lines', async () => {
    const check = await (0, logic_block_js_1.checkLogicBlock)(logic_block_fixture_js_1.RENTAL_CHARGE);
    strict_1.default.equal(check.status, 'passed', (0, logic_block_js_1.logicBlockCheckIssues)(check).join(' '));
    const evaluated = await (0, logic_block_js_1.evaluateLogicBlock)(logic_block_fixture_js_1.RENTAL_CHARGE, {
        start: '2027-12-31',
        days: 2,
        dayRate: 100,
        weekendRate: 300,
        minimumDays: 1,
        discountPercent: 0,
    });
    strict_1.default.deepEqual(evaluated, {
        status: 'evaluated',
        values: {
            charge: 400,
            billedDays: 2,
            lines: [
                { day: '2027-12-31', amount: 100 },
                { day: '2028-01-01', amount: 300 },
            ],
        },
    });
    // Plain, frozen values: nothing the platform could call or that could change.
    strict_1.default.ok(Object.isFrozen(evaluated));
    strict_1.default.ok(evaluated.status === 'evaluated' &&
        Object.isFrozen(evaluated.values.lines[0]));
    strict_1.default.match((0, logic_block_compile_js_1.logicBlockDeclarations)(logic_block_fixture_js_1.RENTAL_CHARGE), /readonly start: string;/u);
});
(0, node_test_1.default)('a block reads only its declared inputs: an undeclared field the caller holds never reaches it', async () => {
    // A dynamic read past the types: only the projection keeps the value out.
    const block = scalar("const peek = (input as unknown as Record<string, number | undefined>)['sec' + 'ret'];\nreturn { charge: peek ?? -1 };");
    const evaluated = await (0, logic_block_js_1.evaluateLogicBlock)(block, { rate: 5, secret: 99 });
    strict_1.default.deepEqual(evaluated, { status: 'evaluated', values: { charge: -1 } }, 'the block read a field it did not declare');
    const nested = index_js_1.LogicBlockDefinitionSchema.parse({
        ...logic_block_fixture_js_1.RENTAL_CHARGE,
        logicBlockId: 'nested',
        inputs: [
            {
                key: 'rows',
                label: 'Rows',
                type: 'rows',
                columns: [{ key: 'qty', label: 'Qty', type: 'integer' }],
            },
        ],
        outputs: [{ key: 'charge', label: 'Charge', type: 'integer' }],
        body: "return { charge: input.rows.reduce((sum, row) => sum + ((row as unknown as Record<string, number | undefined>)['cost'] ?? 0), 0) };",
        examples: [
            { label: 'One', input: { rows: [{ qty: 1 }] }, output: { charge: 0 } },
        ],
    });
    strict_1.default.deepEqual(await (0, logic_block_js_1.evaluateLogicBlock)(nested, { rows: [{ qty: 2, cost: 40 }] }), { status: 'evaluated', values: { charge: 0 } }, 'the block read a column it did not declare');
    const missing = await (0, logic_block_js_1.evaluateLogicBlock)(block, {});
    strict_1.default.equal(missing.status, 'refused');
    strict_1.default.equal(missing.status === 'refused' && missing.code, 'LOGIC_BLOCK_INPUT_INVALID');
});
(0, node_test_1.default)('the same inputs must give the same outputs: a differing second run is refused', async () => {
    let call = 0;
    const execute = () => Promise.resolve({
        kind: 'done',
        output: (0, index_js_1.canonicalize)({ charge: (call += 1) }),
    });
    const evaluated = await (0, logic_block_js_1.evaluateLogicBlock)(scalar('return { charge: input.rate };'), { rate: 1 }, { execute });
    strict_1.default.equal(call, 2, 'the block was not run twice');
    strict_1.default.deepEqual(evaluated.status === 'refused' ? evaluated.code : evaluated, 'LOGIC_BLOCK_NONDETERMINISTIC', 'a non-deterministic result was accepted');
    const check = await (0, logic_block_js_1.checkLogicBlock)(scalar('return { charge: input.rate };'), {
        execute,
    });
    strict_1.default.equal(check.status, 'failed');
});
(0, node_test_1.default)('the isolate deadline stops an endless loop', async () => {
    const { executable } = (0, logic_block_compile_js_1.compileLogicBlock)(scalar('while (true) {}'));
    const started = performance.now();
    const run = await (0, logic_block_js_1.runLogicBlockIsolate)(executable, '{"rate":1}', {
        wallMs: 5_000,
    });
    strict_1.default.deepEqual(run, { kind: 'cpu-limit' }, 'the endless loop was not stopped by the isolate deadline');
    strict_1.default.ok(performance.now() - started < 4_000);
    const evaluated = await (0, logic_block_js_1.evaluateLogicBlock)(scalar('for (;;) {}'), {
        rate: 1,
    });
    strict_1.default.equal(evaluated.status === 'refused' && evaluated.code, 'LOGIC_BLOCK_LIMIT_EXCEEDED');
});
(0, node_test_1.default)('the watchdog stops a worker whose isolate never answers', async () => {
    const { executable } = (0, logic_block_compile_js_1.compileLogicBlock)(scalar('while (true) {}'));
    const started = performance.now();
    const run = await (0, logic_block_js_1.runLogicBlockIsolate)(executable, '{"rate":1}', {
        instructionBudget: 1_000_000_000,
        wallMs: 300,
    });
    strict_1.default.deepEqual(run, { kind: 'time-limit' });
    strict_1.default.ok(performance.now() - started < 5_000);
});
(0, node_test_1.default)('the guest holds only pure language globals: no clock, randomness or host handle', async () => {
    // A raw executable, past the compiler: the isolate alone is checked.
    const run = await (0, logic_block_js_1.runLogicBlockIsolate)("function compute(input) { return { names: Reflect.ownKeys(globalThis).map(String).sort().join(','), random: typeof Math.random, clock: typeof Date, make: typeof (function () {}).constructor, frozen: Object.isFrozen(input) }; }", '{"rate":1}');
    strict_1.default.equal(run.kind, 'done');
    const output = JSON.parse(run.kind === 'done' ? run.output : '{}');
    strict_1.default.deepEqual(output, {
        names: 'AggregateError,Array,BigInt,Boolean,Error,EvalError,Infinity,Iterator,JSON,Map,Math,NaN,Number,Object,RangeError,ReferenceError,Reflect,RegExp,Set,String,Symbol,SyntaxError,TypeError,URIError,globalThis,isFinite,isNaN,parseFloat,parseInt,undefined',
        random: 'undefined',
        clock: 'undefined',
        make: 'function',
        frozen: true,
    });
    // `make` is Object's constructor through the prototype chain, never Function.
    const escape = await (0, logic_block_js_1.runLogicBlockIsolate)('function compute(input) { const F = (function () {}).constructor; return { charge: F === Object ? 1 : 0 }; }', '{}');
    strict_1.default.deepEqual(escape, { kind: 'done', output: '{"charge":1}' });
    const thrown = await (0, logic_block_js_1.runLogicBlockIsolate)('function compute(input) { throw new Error("no"); }', '{}');
    strict_1.default.deepEqual(thrown, { kind: 'execution-failed' });
    const callable = await (0, logic_block_js_1.runLogicBlockIsolate)('function compute(input) { return { f: () => 1 }; }', '{}');
    strict_1.default.deepEqual(callable, { kind: 'invalid-output' });
});
(0, node_test_1.default)('an engine abort and an output over the byte limit come back typed, and a loaded host never refuses a trivial block', async () => {
    // SANDBOXED-LOGIC-2: deep nesting can abort the WASM runtime; the parent
    // sees a typed failure, never a rejected promise.
    const nested = await (0, logic_block_js_1.runLogicBlockIsolate)("function compute(input) { return JSON.parse('['.repeat(200000) + ']'.repeat(200000)); }", '{}');
    strict_1.default.ok(nested.kind === 'execution-failed' || nested.kind === 'invalid-output', JSON.stringify(nested));
    // Under 64 Ki UTF-16 units but over 64 KiB of UTF-8.
    const wide = await (0, logic_block_js_1.runLogicBlockIsolate)("function compute(input) { return { text: '\u20ac'.repeat(30000) }; }", '{}');
    strict_1.default.deepEqual(wide, { kind: 'invalid-output' });
    // The limit counts guest work, not time: twenty trivial blocks at once
    // (a loaded host) all finish, and a budget of nothing still runs one.
    const busy = await Promise.all(Array.from({ length: 20 }, () => (0, logic_block_js_1.runLogicBlockIsolate)('function compute(input) { return { a: 1 }; }', '{}', {
        wallMs: 30_000,
    })));
    strict_1.default.ok(busy.every((run) => run.kind === 'done'), JSON.stringify(busy));
    strict_1.default.equal((await (0, logic_block_js_1.runLogicBlockIsolate)('function compute(input) { return { a: 1 }; }', '{}', { instructionBudget: 0 })).kind, 'done');
});
(0, node_test_1.default)('compiling refuses the clock, randomness, globals, I/O, suppression and undeclared inputs', () => {
    for (const name of workflow_compile_js_1.WORKFLOW_FORBIDDEN_NAMES)
        strict_1.default.ok(logic_block_compile_js_1.LOGIC_BLOCK_FORBIDDEN_NAMES.has(name), name);
    for (const body of [
        'return { charge: Date.now() };',
        'return { charge: Math.random() };',
        "return { charge: Math['random']() };",
        'return { charge: (globalThis as never as number) };',
        'return { charge: eval("1") };',
        "return { charge: new Function('return 1')() };",
        'fetch("x"); return { charge: 1 };',
        '// @ts-ignore\nreturn { charge: input.missing };',
        'return { charge: input.missing };',
        'return { charge: "one" };',
        'return { charge: 1 }; }\nfunction other() {',
        "import('x'); return { charge: 1 };",
        'sdk.operation("x", {}); return { charge: 1 };',
    ])
        strict_1.default.throws(() => (0, logic_block_compile_js_1.compileLogicBlock)(scalar(body)), body);
});
(0, node_test_1.default)('a failing example refuses the check and names the example', async () => {
    const wrong = index_js_1.LogicBlockDefinitionSchema.parse({
        ...logic_block_fixture_js_1.RENTAL_CHARGE,
        examples: [
            logic_block_fixture_js_1.RENTAL_CHARGE.examples[0],
            {
                ...logic_block_fixture_js_1.RENTAL_CHARGE.examples[1],
                output: { ...logic_block_fixture_js_1.RENTAL_CHARGE.examples[1].output, charge: 7084 },
            },
        ],
    });
    const check = await (0, logic_block_js_1.checkLogicBlock)(wrong);
    strict_1.default.equal(check.status, 'failed');
    strict_1.default.deepEqual(check.status === 'failed' && check.examples.map(({ passed }) => passed), [true, false]);
    strict_1.default.match((0, logic_block_js_1.logicBlockCheckIssues)(check).join(' '), /two-day minimum with 15% off” expected .*7084.* but got .*7083/u);
    const refused = await (0, logic_block_js_1.checkLogicBlock)(scalar('return { charge: Date.now() };'));
    strict_1.default.equal(refused.status, 'refused');
    // An example whose values do not match the declared ports is not a block.
    strict_1.default.equal(index_js_1.LogicBlockDefinitionSchema.safeParse({
        ...logic_block_fixture_js_1.RENTAL_CHARGE,
        examples: [{ label: 'Bad', input: { days: 1.5 }, output: {} }],
    }).success, false);
});
(0, node_test_1.default)('the assistant and the Customize form propose the same calculation, through the same member', async () => {
    const member = { kind: 'saveLogicBlock', block: logic_block_fixture_js_1.RENTAL_CHARGE };
    const drafted = await customization.draftPatchFromRequest((0, drafting_kind_choice_js_1.scriptedDrafter)([
        () => ({
            text: '',
            toolCalls: [
                { name: customization.DRAFT_CUSTOMIZATION_TOOL, input: member },
            ],
        }),
    ]), 'Calculate rental charges using our weekend rates, a two-day minimum and customer discounts.', { choiceFields: [], lists: [], recordTypes: [] }, { maximumRepairs: 0 });
    strict_1.default.ok(drafted.status === 'parsed', JSON.stringify(drafted));
    const form = customization.logicBlockForm(logic_block_fixture_js_1.RENTAL_CHARGE);
    const fromForm = customization.logicBlockFromForm(form);
    strict_1.default.equal((0, index_js_1.canonicalize)(drafted.patch), (0, index_js_1.canonicalize)(fromForm));
    strict_1.default.equal((0, index_js_1.canonicalize)(customization.CustomizationPatchSchema.parse(member)), (0, index_js_1.canonicalize)(drafted.patch));
    strict_1.default.ok(customization.DRAFTER_KIND_NAMES.includes('saveLogicBlock'));
    strict_1.default.ok(!('saveLogicBlock' in customization.DRAFTER_EXCEPTIONS));
    // COMPANY-RULES-1 added `removeCompanyRule`; MOVE-IN-1 took the carry-in off
    // the list: the drafter proposes it like the form does.
    strict_1.default.equal(Object.keys(customization.DRAFTER_EXCEPTIONS).length, 6);
    // The owner edits an example in the same form; a bad line is named.
    strict_1.default.match(String(customization.logicBlockFromForm({ ...form, examples: 'Just a label' })), /Example 1/u);
    strict_1.default.match(String(customization.logicBlockFromForm({
        ...form,
        inputs: 'days | number | Days',
    })), /type is one of/u);
});
(0, node_test_1.default)('the reviewer reads the description, inputs, outputs, every example and the code', () => {
    const lines = customization.logicBlockReviewLines(undefined, [logic_block_fixture_js_1.RENTAL_CHARGE]);
    const text = lines.join('\n');
    strict_1.default.match(text, /Adds calculation “Rental charge” \(rental-charge\)\./u);
    strict_1.default.match(text, /Saturdays and Sundays at the weekend rate/u);
    strict_1.default.match(text, /Reads only: First day \(start, date\);/u);
    strict_1.default.match(text, /Proposed lines \(lines, list of Day \(day, date\)/u);
    strict_1.default.match(text, /cannot read other records, post, approve or call anything/u);
    strict_1.default.match(text, /Example “Friday to Sunday, no discount”: .* gives charge 40000/u);
    strict_1.default.match(text, /\| const billedDays = Math\.max/u);
    strict_1.default.deepEqual(customization.logicBlockReviewLines([logic_block_fixture_js_1.RENTAL_CHARGE], [logic_block_fixture_js_1.RENTAL_CHARGE]), []);
    strict_1.default.match(customization
        .logicBlockReviewLines([logic_block_fixture_js_1.RENTAL_CHARGE], [{ ...logic_block_fixture_js_1.RENTAL_CHARGE, body: 'return x;' }])
        .join('\n'), /^Updates calculation/u);
});
(0, node_test_1.default)('the Customize editor shows the inputs, outputs, examples and each example result', () => {
    const form = customization.logicBlockForm(logic_block_fixture_js_1.RENTAL_CHARGE);
    const html = (0, customize_screen_js_1.logicBlockEditor)(form, {
        status: 'failed',
        examples: [
            {
                label: 'Friday',
                passed: false,
                expected: { charge: 1 },
                actual: { values: { charge: 2 } },
            },
        ],
    });
    strict_1.default.match(html, /name="kind" value="saveLogicBlock"/u);
    strict_1.default.match(html, /name="intent" value="check">Run examples/u);
    strict_1.default.match(html, /data-example-passed="false"/u);
    strict_1.default.match(html, /a failing example cannot be drafted or approved/u);
    strict_1.default.match(html, /start \| date \| First day/u);
    strict_1.default.match(html, /lines \| rows \| Proposed lines\n {2}day \| date \| Day/u);
});
