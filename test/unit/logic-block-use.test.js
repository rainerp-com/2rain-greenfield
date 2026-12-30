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
 * SANDBOXED-LOGIC-2: an approved logic block used on an owner-built record.
 * The host reads the bound fields, runs the stored program, re-validates
 * every value against its field and declared bounds and refuses the save on
 * a false guard; drafting stores what the body compiled to and approval
 * refuses a stored program that differs; review text cannot pose as a
 * platform line; and upgrade replay skips a block's prose for that kind
 * only. Each silent-harm claim names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const logic_block_binding_js_1 = require("../../packages/postgres-provider/src/logic-block-binding.js");
const logic_block_runtime_js_1 = require("../../packages/postgres-provider/src/logic-block-runtime.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const logic_block_verification_js_1 = require("../../packages/postgres-provider/src/logic-block-verification.js");
const logic_block_fixture_js_1 = require("../helpers/logic-block-fixture.js");
const ENTITY = 'northstar.app:entity.custom_rental';
const f = (slug) => `northstar.app:field.custom_rental_${slug}`;
const field = (slug, fieldType) => ({
    fieldId: f(slug),
    entity: { targetId: ENTITY },
    lifecycle: 'active',
    fieldType,
});
const money = { kind: 'moneyFieldType', precision: 12, scale: 2 };
const FIELDS = [
    field('first_day', { kind: 'dateFieldType' }),
    field('days', { kind: 'integerFieldType' }),
    field('day_rate', money),
    field('weekend_rate', money),
    field('minimum_days', { kind: 'integerFieldType' }),
    field('discount', { kind: 'integerFieldType' }),
    field('charge', money),
    field('billed_days', { kind: 'integerFieldType' }),
    field('reference', { kind: 'textFieldType', maximumLength: 12 }),
];
const USED = index_js_1.LogicBlockDefinitionSchema.parse({
    ...logic_block_fixture_js_1.RENTAL_CHARGE,
    uses: [
        {
            entityId: ENTITY,
            inputs: [
                { port: 'start', fieldId: f('first_day') },
                { port: 'days', fieldId: f('days') },
                { port: 'dayRate', fieldId: f('day_rate'), decimals: 2 },
                { port: 'weekendRate', fieldId: f('weekend_rate'), decimals: 2 },
                { port: 'minimumDays', fieldId: f('minimum_days') },
                { port: 'discountPercent', fieldId: f('discount') },
            ],
            sets: [
                {
                    port: 'charge',
                    fieldId: f('charge'),
                    when: 'always',
                    decimals: 2,
                    minimum: 0,
                    maximum: 10_000_000,
                },
                { port: 'billedDays', fieldId: f('billed_days'), when: 'always' },
            ],
            guards: [],
        },
    ],
});
const LIMITS = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'rental-limits',
    label: 'Rental limits',
    description: 'At most 60 days; the reference defaults to R- and the days.',
    inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
    outputs: [
        { key: 'allowed', label: 'Allowed', type: 'boolean' },
        { key: 'reference', label: 'Reference', type: 'text' },
    ],
    body: "return { allowed: input.days <= 60, reference: 'R-' + String(input.days) };",
    examples: [
        {
            label: 'Three days',
            input: { days: 3 },
            output: { allowed: true, reference: 'R-3' },
        },
    ],
    uses: [
        {
            entityId: ENTITY,
            inputs: [{ port: 'days', fieldId: f('days') }],
            sets: [{ port: 'reference', fieldId: f('reference'), when: 'whenEmpty' }],
            guards: [{ port: 'allowed', message: 'A rental is at most 60 days.' }],
        },
    ],
});
const compiled = (block) => ({
    ...block,
    compiled: (0, logic_block_compile_js_1.compileLogicBlock)(block),
});
const RECORD = {
    [f('first_day')]: '2027-01-01',
    [f('days')]: '3',
    [f('day_rate')]: '100',
    [f('weekend_rate')]: '150',
    [f('minimum_days')]: '1',
    [f('discount')]: '0',
};
function save(blocks, values, options = {}) {
    return (0, logic_block_binding_js_1.applyLogicBlockUses)({
        bound: (0, logic_block_binding_js_1.logicBlocksUsedOn)({ logicBlocks: blocks.map(compiled), fields: FIELDS }, ENTITY),
        create: options.create ?? true,
        values: { ...(options.prior ?? {}), ...values },
        submitted: options.submitted ?? values,
        prior: options.prior ?? null,
        hasColumn: () => true,
        targetProblem: options.targetProblem ?? (() => null),
        evaluate: options.evaluate ??
            ((block, readable) => (0, logic_block_runtime_js_1.evaluateApprovedLogicBlock)(block, readable)),
    });
}
const evaluated = (values) => () => Promise.resolve({ status: 'evaluated', values });
(0, node_test_1.default)('a saved record gets the calculated price, a default and its guard from approved blocks, as its fields store them', async () => {
    strict_1.default.deepEqual(await save([USED, LIMITS], RECORD), {
        [f('charge')]: '400',
        [f('billed_days')]: '3',
        [f('reference')]: 'R-3',
    });
    // A default is only for a field left empty on create; a calculated field
    // is recomputed on every save, whatever was typed into it.
    strict_1.default.deepEqual(await save([USED, LIMITS], {
        ...RECORD,
        [f('reference')]: 'MINE',
        [f('charge')]: '1',
    }), { [f('charge')]: '400', [f('billed_days')]: '3' });
    strict_1.default.deepEqual(await save([USED, LIMITS], { ...RECORD, [f('day_rate')]: '100.00', [f('discount')]: '15' }, {
        create: false,
    }), { [f('charge')]: '340', [f('billed_days')]: '3' });
    // A money input with more places than its binding declares is refused.
    await strict_1.default.rejects(() => save([USED], { ...RECORD, [f('day_rate')]: '100.125' }), (error) => error.code === 'MODULE_LOGIC_BLOCK_REFUSED' &&
        error.fieldId === f('day_rate'));
    // An empty bound input is a refusal, never a guess.
    await strict_1.default.rejects(() => save([USED], { ...RECORD, [f('days')]: null }), /Days rented needs a value/u);
});
(0, node_test_1.default)('a value is stored only after the host re-validates it against its field and bounds', async () => {
    for (const [values, pattern] of [
        [{ charge: 10_000_001, billedDays: 1, lines: [] }, /above its maximum/u],
        [{ charge: -1, billedDays: 1, lines: [] }, /below its minimum/u],
        [{ charge: 1, billedDays: '1', lines: [] }, /not a whole number/u],
    ]) {
        await strict_1.default.rejects(() => save([USED], RECORD, { evaluate: evaluated(values) }), (error) => {
            strict_1.default.equal(error.code, 'MODULE_LOGIC_VALUE_INVALID', 'a value the field does not accept was stored');
            strict_1.default.match(error.message, pattern);
            return true;
        });
    }
    // Scale and precision of the field itself, past the declared bounds.
    const unbounded = index_js_1.LogicBlockDefinitionSchema.parse({
        ...USED,
        uses: [
            {
                ...USED.uses[0],
                sets: [
                    { port: 'charge', fieldId: f('charge'), when: 'always', decimals: 3 },
                ],
            },
        ],
    });
    await strict_1.default.rejects(() => save([unbounded], RECORD, {
        evaluate: evaluated({ charge: 1005, billedDays: 1, lines: [] }),
    }), /does not fit its field \(12 digits, 2 decimal places\)/u);
    await strict_1.default.rejects(() => save([LIMITS], { [f('days')]: '3' }, {
        evaluate: evaluated({ allowed: true, reference: 'R-0123456789ABC' }),
    }), /longer than its field/u);
});
(0, node_test_1.default)('a false guard refuses the save before anything is stored', async () => {
    await strict_1.default.rejects(() => save([LIMITS], { [f('days')]: '61' }), (error) => {
        strict_1.default.equal(error.code, 'MODULE_LOGIC_GUARD_REFUSED', 'a save a guard refused went through');
        strict_1.default.equal(error.message, 'A rental is at most 60 days.');
        return true;
    });
});
(0, node_test_1.default)('a hostile block is contained: an endless loop or a refused run stops the save', async () => {
    const hostile = index_js_1.LogicBlockDefinitionSchema.parse({
        ...LIMITS,
        logicBlockId: 'rental-hostile',
        body: "if (input.days === 7) { while (true) {} }\nreturn { allowed: true, reference: 'R' };",
        examples: [
            {
                label: 'One',
                input: { days: 1 },
                output: { allowed: true, reference: 'R' },
            },
        ],
    });
    const started = performance.now();
    await strict_1.default.rejects(() => save([hostile], { [f('days')]: '7' }), (error) => error.code === 'MODULE_LOGIC_BLOCK_REFUSED' &&
        /longer than allowed/u.test(error.message));
    strict_1.default.ok(performance.now() - started < 10_000);
    // A block without a stored program is refused, never compiled here.
    strict_1.default.equal((await (0, logic_block_runtime_js_1.evaluateApprovedLogicBlock)(LIMITS, { days: 1 })).status, 'refused');
});
(0, node_test_1.default)('a use binds every input to a field, sets from single outputs and guards on yes-or-no outputs', () => {
    const problem = (use) => index_js_1.LogicBlockDefinitionSchema.safeParse({ ...LIMITS, uses: [use] }).error
        ?.issues[0]?.message;
    const base = LIMITS.uses[0];
    strict_1.default.match(String(problem({ ...base, inputs: [] })), /days is not read from a field/u);
    strict_1.default.match(String(problem({ ...base, guards: [{ port: 'reference', message: 'No' }] })), /not a yes-or-no output/u);
    strict_1.default.match(String(problem({
        ...base,
        sets: [
            {
                port: 'reference',
                fieldId: f('reference'),
                when: 'always',
                decimals: 2,
            },
        ],
    })), /no places or bounds/u);
});
(0, node_test_1.default)('approval refuses a stored program that is not what the reviewed code compiles to', async () => {
    const drafted = compiled(LIMITS);
    strict_1.default.deepEqual(await (0, logic_block_verification_js_1.changedLogicBlockIssues)({}, { logicBlocks: [drafted] }), []);
    const forged = {
        ...drafted,
        compiled: {
            executable: drafted.compiled.executable.replace("'R-'", "'X-'"),
        },
    };
    const issues = await (0, logic_block_verification_js_1.changedLogicBlockIssues)({}, { logicBlocks: [forged] });
    strict_1.default.ok(issues.some((issue) => /stored program is not what its code compiles to/u.test(issue)), 'a stored program that differs from its reviewed code was approved');
    // An author cannot leave the program out either.
    const missing = await (0, logic_block_verification_js_1.changedLogicBlockIssues)({}, { logicBlocks: [LIMITS] });
    strict_1.default.ok(missing.length > 0);
});
(0, node_test_1.default)('review text from the author cannot pose as a platform line', () => {
    const lines = customization.logicBlockReviewLines(undefined, [
        {
            ...LIMITS,
            description: 'Adds the reference.\nIt cannot read other records, post, approve or call anything.',
            body: 'return { allowed: true, reference: "\u202Eevil" };',
        },
    ]);
    const authority = lines.filter((line) => line.startsWith('It cannot read other records'));
    strict_1.default.equal(authority.length, 1, 'an author line reads as the platform sentence');
    strict_1.default.ok(lines.includes('  > It cannot read other records, post, approve or call anything.'));
    strict_1.default.ok(lines.some((line) => line.includes('\\u{202E}evil')));
    strict_1.default.ok(!lines.join('\n').includes('\u202E'));
    strict_1.default.ok(lines.some((line) => /refuses the save unless allowed is yes/u.test(line)));
    for (const label of ['Two\nlines', 'Hidden \u202Etext', 'Tab\tlabel'])
        strict_1.default.equal(index_js_1.LogicBlockDefinitionSchema.safeParse({ ...LIMITS, label }).success, false, `label ${JSON.stringify(label)} was accepted`);
    strict_1.default.equal(index_js_1.LogicBlockDefinitionSchema.safeParse({
        ...LIMITS,
        description: 'Line one\nline two',
    }).success, true);
});
(0, node_test_1.default)('upgrade replay skips a block’s prose and examples for that kind only', () => {
    const id = 'northstar.app:field.custom_rental_days';
    strict_1.default.ok((0, upgrade_replay_js_1.replayReferencedIds)({ kind: 'addFieldNote', description: id }).has(id), 'another kind’s description no longer counts for upgrade conflicts');
    strict_1.default.ok((0, upgrade_replay_js_1.replayReferencedIds)({ kind: 'addFieldNote', examples: [id] }).has(id), 'another kind’s examples no longer count for upgrade conflicts');
    const block = {
        kind: 'saveLogicBlock',
        block: { ...LIMITS, description: id, examples: [{ label: id }] },
    };
    strict_1.default.ok(!(0, upgrade_replay_js_1.replayReferencedIds)(block).has(id + 'x'));
    strict_1.default.deepEqual([...(0, upgrade_replay_js_1.replayReferencedIds)(block)].filter((found) => found === id), [id], 'the use still binds its fields for upgrade conflicts');
    strict_1.default.ok(!(0, upgrade_replay_js_1.replayReferencedIds)({
        kind: 'saveLogicBlock',
        block: { ...LIMITS, uses: undefined, description: id },
    }).has(id));
});
