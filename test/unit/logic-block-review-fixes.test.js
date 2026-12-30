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
 * SANDBOXED-LOGIC-2 review fixes, host side: an empty optional input gives
 * the block null (owner ruling 1); a value the field already stores is not
 * added to the change (S3); -0 is 0 (S4); a use whose ports cannot meet
 * their fields is refused when it is applied (S5); a field the platform
 * computes, numbers, moves or writes is never a target (S2, owner ruling 2);
 * a block that fails its own examples is not admitted (owner ruling 3); the
 * instruction budget itself stops a loop; and evaluations are capped per
 * tenant. Each silent-harm claim names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const workflow_js_1 = require("../../packages/customization/src/apply/workflow.js");
const logic_block_binding_js_1 = require("../../packages/postgres-provider/src/logic-block-binding.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const logic_block_runtime_js_1 = require("../../packages/postgres-provider/src/logic-block-runtime.js");
const module_write_invariants_js_1 = require("../../packages/postgres-provider/src/module-write-invariants.js");
const ENTITY = 'northstar.app:entity.custom_rental';
const f = (slug) => `northstar.app:field.custom_rental_${slug}`;
const field = (slug, label, fieldType, presence = 'optional') => ({
    fieldId: f(slug),
    label,
    presence,
    classification: 'internal',
    entity: { targetId: ENTITY },
    lifecycle: 'active',
    fieldType,
});
const money = { kind: 'moneyFieldType', precision: 12, scale: 2 };
const FIELDS = [
    field('days', 'Days', { kind: 'integerFieldType' }),
    field('day_rate', 'Day rate', money),
    field('discount', 'Discount', { kind: 'integerFieldType' }),
    field('charge', 'Charge', money),
    field('first_day', 'First day', { kind: 'dateFieldType' }),
    field('paid', 'Paid', { kind: 'booleanFieldType' }),
];
/** Days x rate, less an optional percentage; empty discount is none. */
const PRICE = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'rental-price',
    label: 'Rental price',
    description: 'Days times the day rate, less the discount when one is set.',
    inputs: [
        { key: 'days', label: 'Days', type: 'integer' },
        { key: 'rate', label: 'Day rate (cents)', type: 'integer' },
        { key: 'discount', label: 'Discount %', type: 'integer', optional: true },
    ],
    outputs: [{ key: 'charge', label: 'Charge (cents)', type: 'integer' }],
    body: 'const gross = input.days * input.rate;\nreturn { charge: input.discount === null ? gross : gross - Math.floor((gross * input.discount + 50) / 100) };',
    examples: [
        {
            label: 'No discount set',
            input: { days: 3, rate: 10000, discount: null },
            output: { charge: 30000 },
        },
        {
            label: 'Ten percent',
            input: { days: 3, rate: 10000, discount: 10 },
            output: { charge: 27000 },
        },
    ],
    uses: [
        {
            entityId: ENTITY,
            inputs: [
                { port: 'days', fieldId: f('days') },
                { port: 'rate', fieldId: f('day_rate'), decimals: 2 },
                { port: 'discount', fieldId: f('discount') },
            ],
            sets: [
                { port: 'charge', fieldId: f('charge'), when: 'always', decimals: 2 },
            ],
            guards: [],
        },
    ],
});
const compiled = (block) => ({
    ...block,
    compiled: (0, logic_block_compile_js_1.compileLogicBlock)(block),
});
function write(block, values, options = {}) {
    const prior = options.prior ?? null;
    return (0, logic_block_binding_js_1.applyLogicBlockUses)({
        bound: (0, logic_block_binding_js_1.logicBlocksUsedOn)({ logicBlocks: [compiled(block)], fields: FIELDS }, ENTITY),
        create: prior === null,
        values: { ...(prior ?? {}), ...values },
        submitted: options.submitted ?? values,
        prior,
        hasColumn: () => true,
        targetProblem: options.targetProblem ?? (() => null),
        evaluate: (candidate, readable) => (0, logic_block_runtime_js_1.evaluateApprovedLogicBlock)(candidate, readable),
    });
}
(0, node_test_1.default)('an empty optional input gives the block null and its declared answer; an empty required input still refuses', async () => {
    strict_1.default.deepEqual(await write(PRICE, {
        [f('days')]: '3',
        [f('day_rate')]: '100.00',
        [f('discount')]: null,
    }), { [f('charge')]: '300' }, 'an empty optional input refused the save instead of giving null');
    strict_1.default.deepEqual(await write(PRICE, {
        [f('days')]: '3',
        [f('day_rate')]: '100',
        [f('discount')]: '10',
    }), { [f('charge')]: '270' });
    await strict_1.default.rejects(() => write(PRICE, {
        [f('days')]: null,
        [f('day_rate')]: '100',
        [f('discount')]: '10',
    }), (error) => error.code === 'MODULE_LOGIC_BLOCK_REFUSED' &&
        /Days needs a value/u.test(error.message));
    // The block must say what it gives for an empty optional input.
    const withoutNull = index_js_1.LogicBlockDefinitionSchema.safeParse({
        ...PRICE,
        examples: [PRICE.examples[1]],
    });
    strict_1.default.equal(withoutNull.success, false, 'an optional input without a null example was accepted');
    strict_1.default.match(String(withoutNull.error?.issues[0]?.message), /discount is optional, so an example must show what the calculation gives when it is empty/u, 'an optional input without a null example was accepted');
    // Only an input can be optional.
    strict_1.default.equal(index_js_1.LogicBlockDefinitionSchema.safeParse({
        ...PRICE,
        outputs: [
            { key: 'charge', label: 'Charge', type: 'integer', optional: true },
        ],
    }).success, false);
    // The form writes `integer?`, and the reviewer reads what empty means.
    const form = customization.logicBlockForm(PRICE);
    strict_1.default.match(form.inputs, /discount \| integer\? \| Discount %/u);
    const round = customization.logicBlockFromForm(form);
    strict_1.default.notEqual(typeof round, 'string', String(round));
    strict_1.default.equal(typeof round !== 'string' &&
        round.block.inputs[2]?.type !== 'rows' &&
        round.block.inputs[2]?.optional, true);
    const lines = customization.logicBlockReviewLines(undefined, [PRICE]);
    strict_1.default.ok(lines.some((line) => line.includes('Discount % (discount, whole number, optional: empty is null)')));
    strict_1.default.ok(lines.some((line) => line.includes('Example “No discount set”: days 3, rate 10000, discount null gives charge 30000.')));
});
(0, node_test_1.default)('a value the field already stores is not added to the change', async () => {
    const record = {
        [f('days')]: '3',
        [f('day_rate')]: '100.00',
        [f('discount')]: '0',
    };
    strict_1.default.deepEqual(await write(PRICE, { [f('first_day')]: '2027-01-02' }, { prior: { ...record, [f('charge')]: '300.00' } }), {}, 'an unchanged calculated value joined the change');
    // A changed value joins it; so does one the person typed over.
    strict_1.default.deepEqual(await write(PRICE, { [f('days')]: '4' }, { prior: { ...record, [f('charge')]: '300.00' } }), { [f('charge')]: '400' });
    strict_1.default.deepEqual(await write(PRICE, { [f('charge')]: '1' }, { prior: { ...record, [f('charge')]: '300.00' } }), { [f('charge')]: '300' });
});
(0, node_test_1.default)('-0 from a block is stored as 0', async () => {
    strict_1.default.deepEqual(await (0, logic_block_runtime_js_1.runLogicBlockIsolate)('function compute(input) { return { charge: -0, other: 0 * -1 }; }', '{}'), { kind: 'done', output: '{"charge":0,"other":0}' }, 'a block returning -0 was refused');
    const rounding = compiled(index_js_1.LogicBlockDefinitionSchema.parse({
        logicBlockId: 'rounding',
        label: 'Rounding',
        description: 'Rounds a small negative to zero.',
        inputs: [{ key: 'tenths', label: 'Tenths', type: 'integer' }],
        outputs: [{ key: 'charge', label: 'Charge', type: 'integer' }],
        body: 'return { charge: Math.round(input.tenths / 10) };',
        examples: [
            { label: 'Minus 0.4', input: { tenths: -4 }, output: { charge: 0 } },
        ],
    }));
    const evaluated = await (0, logic_block_runtime_js_1.evaluateApprovedLogicBlock)(rounding, { tenths: -4 });
    strict_1.default.equal(evaluated.status, 'evaluated');
    strict_1.default.ok(evaluated.status === 'evaluated' && Object.is(evaluated.values.charge, 0));
});
(0, node_test_1.default)('a use whose ports cannot meet their fields is refused when it is applied', () => {
    const fieldOf = (id) => FIELDS.find(({ fieldId }) => fieldId === id);
    const use = PRICE.uses[0];
    strict_1.default.equal((0, index_js_1.logicBlockUseFieldProblem)(PRICE, use, fieldOf), null);
    const cases = [
        [
            {
                ...use,
                inputs: [
                    ...use.inputs.slice(0, 1),
                    { port: 'rate', fieldId: f('day_rate') },
                    use.inputs[2],
                ],
            },
            /Day rate \(cents\) reads “Day rate” with 0 decimal places, but the field holds 2/u,
        ],
        [
            {
                ...use,
                inputs: [
                    { port: 'days', fieldId: f('first_day') },
                    ...use.inputs.slice(1),
                ],
            },
            /Days is a number, but “First day” is not a number field/u,
        ],
        [
            {
                ...use,
                sets: [{ port: 'charge', fieldId: f('paid'), when: 'always' }],
            },
            /Charge \(cents\) is a number, but “Paid” is not a number field/u,
        ],
        [
            {
                ...use,
                sets: [
                    { port: 'charge', fieldId: f('charge'), when: 'always', decimals: 3 },
                ],
            },
            /fills “Charge” with 3 decimal places, but the field holds 2/u,
        ],
    ];
    const authored = () => ({
        entities: [{ entityId: ENTITY, label: 'Rental' }],
        fields: FIELDS.map((entry) => ({ ...entry })),
    });
    for (const [candidate, pattern] of cases) {
        const block = index_js_1.LogicBlockDefinitionSchema.parse({
            ...PRICE,
            uses: [candidate],
        });
        strict_1.default.match(String((0, index_js_1.logicBlockUseFieldProblem)(block, block.uses[0], fieldOf)), pattern);
        const outcome = (0, workflow_js_1.saveLogicBlock)(authored(), {
            kind: 'saveLogicBlock',
            block,
        });
        strict_1.default.equal(outcome?.status === 'refused' && outcome.code, 'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED', 'a use whose port cannot meet its field was applied');
    }
    strict_1.default.equal((0, workflow_js_1.saveLogicBlock)(authored(), {
        kind: 'saveLogicBlock',
        block: PRICE,
    }), null);
    // A numbered field is refused at apply, by its label.
    const numbered = authored();
    numbered.fields[3].numbering = { prefix: 'R' };
    const refused = (0, workflow_js_1.saveLogicBlock)(numbered, {
        kind: 'saveLogicBlock',
        block: PRICE,
    });
    strict_1.default.match(refused?.status === 'refused' ? refused.message : '', /cannot set “Charge”: it is a number the platform assigns/u);
});
const op = (kind, contract = {}, extra = {}) => ({
    lifecycle: 'active',
    effect: { kind, entity: { targetId: ENTITY }, ...extra },
    inputContract: contract,
});
const writable = (...ids) => ids.map((fieldId) => ({ fieldId, classification: 'PUBLIC' }));
const CATALOG = [
    op('createRecordEffect', {
        fields: writable(f('charge'), f('days'), f('opened')),
        assignedFields: [{ fieldId: f('number') }],
        derivedFields: [{ fieldId: f('extended') }],
        resolvedValues: [{ fieldId: f('price') }],
        quantityEntries: [
            {
                baseCodeId: f('base_quantity'),
                evidence: { unit: f('unit') },
            },
        ],
    }),
    op('updateRecordEffect', {
        fields: writable(f('charge'), f('days')),
        createOnlyFieldIds: [f('opened')],
    }),
    // A narrow edit of two other fields does not make Charge unwritable.
    op('updateRecordEffect', { fields: writable(f('note'), f('days')) }),
    op('transitionStateEffect', { fields: writable(f('days')) }, { stateFieldId: f('stage') }),
];
(0, node_test_1.default)('a field the platform computes, numbers, moves or writes is never a block’s target', async () => {
    const problem = (fieldId, when = 'always') => (0, index_js_1.logicBlockTargetProblem)(CATALOG, ENTITY, { fieldId, when });
    strict_1.default.equal(problem(f('charge')), null);
    strict_1.default.equal(problem(f('stage')), 'is the record’s state, which only its moves change', 'the state field was a target');
    strict_1.default.equal(problem(f('number')), 'is a number the platform assigns', 'an assigned number was a target');
    strict_1.default.equal(problem(f('extended')), 'is calculated by the platform from other fields', 'a derived field was a target');
    strict_1.default.equal(problem(f('price')), 'is filled in by the platform (a resolved price or value)', 'a resolved field was a target');
    strict_1.default.equal(problem(f('base_quantity')), 'is written by the platform from a quantity entry', 'a quantity-entry output was a target');
    strict_1.default.equal(problem(f('system')), 'is not a field the record’s create or edit actions write (the platform writes it)', 'a field no action writes was a target');
    strict_1.default.equal(problem(f('opened')), 'can only be set when a record is created, so it can only be a default (when left empty)', 'a create-only field was recalculated on later writes');
    strict_1.default.equal(problem(f('opened'), 'whenEmpty'), null);
    // The write hook refuses by the field's label, before anything is stored.
    await strict_1.default.rejects(() => write(PRICE, { [f('days')]: '3', [f('day_rate')]: '100', [f('discount')]: '0' }, {
        targetProblem: () => 'is calculated by the platform from other fields',
    }), (error) => {
        strict_1.default.equal(error.code, 'MODULE_LOGIC_BLOCK_REFUSED');
        strict_1.default.match(error.message, /cannot set “Charge”: it is calculated by the platform from other fields/u, 'the write hook stored a value into a platform-owned field');
        return true;
    });
    // A value a block set is classified as the actions that write its field.
    strict_1.default.equal((0, index_js_1.logicBlockSetClassification)(CATALOG, undefined, f('charge')), 'PUBLIC');
    strict_1.default.equal((0, index_js_1.logicBlockSetClassification)([], { fieldId: f('x'), classification: 'public' }, f('x')), 'PUBLIC');
});
(0, node_test_1.default)('a block that fails its own examples is not admitted with its release', async () => {
    strict_1.default.deepEqual(await (0, logic_block_runtime_js_1.releaseLogicBlockIssues)({ logicBlocks: [compiled(PRICE)] }), []);
    const good = compiled(PRICE);
    const forged = {
        ...good,
        compiled: {
            executable: good.compiled.executable.replace('gross - ', 'gross + '),
        },
    };
    const issues = await (0, logic_block_runtime_js_1.releaseLogicBlockIssues)({ logicBlocks: [forged] });
    strict_1.default.match(issues.join(' '), /“Rental price”, example “Ten percent”: gave \{"charge":33000\}, expected \{"charge":27000\}/u, 'a block that fails its own example was admitted');
    strict_1.default.equal((await (0, logic_block_runtime_js_1.releaseLogicBlockIssues)({ logicBlocks: [PRICE] })).length, PRICE.examples.length, 'a block without a stored program was admitted');
});
(0, node_test_1.default)('the instruction budget itself stops an endless loop, with the watchdog far away', async () => {
    const { executable } = (0, logic_block_compile_js_1.compileLogicBlock)(index_js_1.LogicBlockDefinitionSchema.parse({
        ...PRICE,
        uses: undefined,
        body: 'while (true) {}',
        examples: [
            {
                label: 'x',
                input: { days: 1, rate: 1, discount: null },
                output: { charge: 1 },
            },
        ],
    }));
    const run = await (0, logic_block_runtime_js_1.runLogicBlockIsolate)(executable, '{"days":1,"rate":1,"discount":null}', {
        wallMs: 60_000,
    });
    strict_1.default.deepEqual(run, { kind: 'cpu-limit' }, 'the endless loop ran past the instruction budget');
});
(0, node_test_1.default)('trivial blocks under the production watchdog all finish when twenty run at once', async () => {
    const runs = await Promise.all(Array.from({ length: 20 }, () => (0, logic_block_runtime_js_1.runLogicBlockIsolate)('function compute(input) { return { a: 1 }; }', '{}')));
    strict_1.default.deepEqual(runs.map(({ kind }) => kind), Array.from({ length: 20 }, () => 'done'));
});
(0, node_test_1.default)('evaluations are capped per tenant: a full tenant waits, then is refused; another tenant is not held back', async () => {
    const slots = new logic_block_runtime_js_1.LogicBlockEvaluationSlots({
        perTenant: 1,
        process: 3,
        waiting: 1,
        waitMs: 200,
    });
    const first = await slots.acquire('a');
    strict_1.default.ok(first);
    const waiting = slots.acquire('a');
    strict_1.default.equal(await slots.acquire('a'), null, 'a third evaluation was queued past the cap');
    const other = await slots.acquire('b');
    strict_1.default.ok(other, 'another tenant was held back');
    first();
    const second = await waiting;
    strict_1.default.ok(second, 'a waiting evaluation never got its slot');
    strict_1.default.equal(slots.active('a'), 1);
    // A waiter past the wait is refused, not queued without bound.
    const late = await slots.acquire('a');
    strict_1.default.equal(late, null);
    second();
    other();
    // A full tenant's block is refused as busy, before any isolate starts.
    const busy = new logic_block_runtime_js_1.LogicBlockEvaluationSlots({
        perTenant: 1,
        process: 1,
        waiting: 0,
        waitMs: 10,
    });
    const held = await busy.acquire('t');
    const evaluated = await (0, logic_block_runtime_js_1.evaluateApprovedLogicBlock)(compiled(PRICE), { days: 1, rate: 1, discount: null }, { tenant: 't', slots: busy });
    strict_1.default.equal(evaluated.status === 'refused' && evaluated.code, 'LOGIC_BLOCK_BUSY', 'an evaluation ran past its tenant’s cap');
    held();
    strict_1.default.equal((await (0, logic_block_runtime_js_1.evaluateApprovedLogicBlock)(compiled(PRICE), { days: 1, rate: 1, discount: null }, { tenant: 't', slots: busy })).status, 'evaluated');
});
/** Charge = Days x Day rate; Deposit = Charge x 2 (a formula on a formula). */
const FORMULA_CATALOG = [
    op('createRecordEffect', {
        fields: writable(f('days'), f('day_rate'), f('note')),
        derivedFields: [
            {
                fieldId: f('charge'),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: f('days') },
                    right: { kind: 'field', fieldId: f('day_rate') },
                },
            },
            {
                fieldId: f('deposit'),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: f('charge') },
                    right: { kind: 'decimalLiteral', value: '2' },
                },
            },
        ],
        resolvedValues: [
            {
                fieldId: f('price'),
                referenceFieldId: f('item'),
                rows: { quantityFieldId: f('quantity') },
            },
        ],
    }),
    op('updateRecordEffect', {
        fields: writable(f('days'), f('day_rate'), f('note'), f('item')),
    }),
];
const RATE_USE = (inputFieldId) => index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'tiered-rate',
    label: 'Tiered day rate',
    description: 'From seven days the day rate is 80.00, otherwise 100.00.',
    inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
    outputs: [{ key: 'rate', label: 'Day rate (cents)', type: 'integer' }],
    body: 'return { rate: input.days >= 7 ? 8000 : 10000 };',
    examples: [
        { label: 'Short', input: { days: 3 }, output: { rate: 10000 } },
        { label: 'Long', input: { days: 10 }, output: { rate: 8000 } },
    ],
    uses: [
        {
            entityId: ENTITY,
            inputs: [{ port: 'days', fieldId: inputFieldId }],
            sets: [
                {
                    port: 'rate',
                    fieldId: f('day_rate'),
                    when: 'always',
                    decimals: 2,
                },
            ],
            guards: [],
        },
    ],
});
(0, node_test_1.default)('a calculation may set a field a formula reads, but never read a value calculated from a calculation’s own result', () => {
    // Review N1 (orchestrator ruling): Day rate feeds the platform's Charge
    // formula; a block may set it (the write re-derives Charge after it).
    strict_1.default.equal((0, index_js_1.logicBlockTargetProblem)(FORMULA_CATALOG, ENTITY, {
        fieldId: f('day_rate'),
        when: 'always',
    }), null);
    const fieldOf = (id) => [...FIELDS, field('deposit', 'Deposit', money)].find((candidate) => candidate.fieldId === id);
    const uses = (block) => (block.uses ?? []).map((use) => ({ block, use }));
    strict_1.default.deepEqual((0, index_js_1.logicBlockCycleProblems)(FORMULA_CATALOG, uses(RATE_USE(f('days'))), fieldOf), []);
    // Reading Charge (or Deposit, through two formulas) while setting Day rate
    // would read the value before it is re-derived: refused, by label.
    for (const [read, label] of [
        [f('charge'), '“Charge”'],
        [f('deposit'), '“Deposit”'],
    ]) {
        const problems = (0, index_js_1.logicBlockCycleProblems)(FORMULA_CATALOG, uses(RATE_USE(read)), fieldOf);
        strict_1.default.equal(problems.length, 1, 'a calculation reading a value calculated from its own result was accepted');
        strict_1.default.match(problems[0], new RegExp(`^“Tiered day rate” reads ${label}, which the platform calculates from “Day rate”, a field “Tiered day rate” sets`, 'u'));
    }
    // Across two calculations on the same record type, too.
    const reader = index_js_1.LogicBlockDefinitionSchema.parse({
        ...PRICE,
        logicBlockId: 'charge-reader',
        label: 'Charge reader',
        uses: [
            {
                entityId: ENTITY,
                inputs: [
                    { port: 'days', fieldId: f('days') },
                    { port: 'rate', fieldId: f('charge'), decimals: 2 },
                    { port: 'discount', fieldId: f('discount') },
                ],
                sets: [{ port: 'charge', fieldId: f('paid_days'), when: 'always' }],
                guards: [],
            },
        ],
    });
    strict_1.default.equal((0, index_js_1.logicBlockCycleProblems)(FORMULA_CATALOG, [...uses(RATE_USE(f('days'))), ...uses(reader)], fieldOf).length, 1);
});
(0, node_test_1.default)('a field a price lookup reads, or one an approved-change amendment does not write, is never a target', () => {
    strict_1.default.equal((0, index_js_1.logicBlockTargetProblem)(FORMULA_CATALOG, ENTITY, {
        fieldId: f('item'),
        when: 'always',
    }), 'is read by the platform’s price or value lookup, which runs before a calculation; set the looked-up field’s inputs another way', 'a field the price lookup reads was a target');
    // Review L1: an edit under change approval is applied by its amendment
    // writer, which declares Days only.
    const approved = [
        op('createRecordEffect', { fields: writable(f('days'), f('day_rate')) }),
        {
            ...op('updateRecordEffect', {
                fields: writable(f('days'), f('day_rate')),
            }),
            changeApproval: { writer: { fieldIds: [f('days')] } },
        },
    ];
    strict_1.default.equal((0, index_js_1.logicBlockTargetProblem)(approved, ENTITY, {
        fieldId: f('day_rate'),
        when: 'always',
    }), 'is not one of the fields its approved-change amendment writes; declare it in what the amendment writes first', 'a calculation set a field the amendment writer does not declare');
    strict_1.default.equal((0, index_js_1.logicBlockTargetProblem)(approved, ENTITY, {
        fieldId: f('days'),
        when: 'always',
    }), null);
});
(0, node_test_1.default)('the reviewer is told stored records keep their values until next written', () => {
    const lines = customization.logicBlockReviewLines(undefined, [PRICE]);
    strict_1.default.ok(lines.some((line) => /records already stored keep their values until each is next written\.$/u.test(line)), 'the review does not say stored records are not recalculated');
});
(0, node_test_1.default)('a locked-state edit of another field passes the state’s frozen-field check', async () => {
    // Review S3 (announce item): Charge is frozen in the Closed state. An edit
    // of Discount that leaves Charge unchanged adds nothing to the change, so
    // the state's invariant does not refuse it; an edit that changes Charge is
    // refused by the same invariant.
    const stage = f('stage');
    const invariants = [
        {
            entityId: ENTITY,
            stateFieldId: stage,
            guardedStateId: 'closed',
            appliesToRecordsWithFieldId: f('charge'),
            frozenFields: [{ fieldId: f('charge'), refusal: 'Charge is frozen.' }],
        },
    ];
    const prior = {
        [f('days')]: '3',
        [f('day_rate')]: '100.00',
        [f('discount')]: null,
        [f('charge')]: '300.00',
        [stage]: 'closed',
    };
    const note = { [f('discount')]: '0' };
    const added = await write(PRICE, note, { prior, submitted: note });
    strict_1.default.deepEqual(added, {});
    strict_1.default.equal((0, module_write_invariants_js_1.stateWriteInvariantRefusal)(invariants, prior, { ...note, ...added }), null, 'a locked-state edit of another field was refused');
    const longer = { [f('days')]: '4' };
    const changed = await write(PRICE, longer, { prior, submitted: longer });
    strict_1.default.equal((0, module_write_invariants_js_1.stateWriteInvariantRefusal)(invariants, prior, { ...longer, ...changed }), 'Charge is frozen.');
});
