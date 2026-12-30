"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AMOUNT_LOOP = exports.JOB_LINES = exports.laneClient = exports.laneParent = exports.laneField = exports.clientField = exports.LANE_UNIT = void 0;
exports.lanesAuthored = lanesAuthored;
/**
 * CALCULATIONS-JOINT-1 round 2: the writes of the Order fixture that were
 * still unproven, and the lanes merged after it (priced lines).
 *
 *   job    Linked percent  = [Client].[Discount percent]   (no line reads it)
 *          Lines total     = sum([Lines].[Net])
 *          Pieces          (entered quantity) set by a block from Lines total
 *   line   Net             = Count x Unit price
 *          Amount          = Count x List price, less Percent off (pricing)
 *          Percent off     set by a block from Tier
 *   kit    Linked pieces   = Pieces (base) + [Client].[Discount percent]
 *          Lines total, Pieces and the block as on the job
 *
 * Approval refuses the kit's calculation (a line write would read the linked
 * record again); the fixture installs it to prove the write refuses it too.
 * Jobs and kits are test cases only; every block is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const calculations_joint_fixture_js_1 = require("./calculations-joint-fixture.js");
const linked_reads_s2_fixture_js_1 = require("./linked-reads-s2-fixture.js");
const measured_entry_fixture_js_1 = require("./measured-entry-fixture.js");
exports.LANE_UNIT = calculations_joint_fixture_js_1.ORDER_UNIT;
const CLIENT = `${calculations_joint_fixture_js_1.NS}:entity.custom_joint_client`;
const clientField = (slug) => `${calculations_joint_fixture_js_1.NS}:field.custom_joint_client_${slug}`;
exports.clientField = clientField;
const entity = (type) => `${calculations_joint_fixture_js_1.NS}:entity.custom_${type}`;
const laneField = (type, slug) => `${calculations_joint_fixture_js_1.NS}:field.custom_${type}_${slug}`;
exports.laneField = laneField;
const laneParent = (type) => `${calculations_joint_fixture_js_1.NS}:relation.custom_${type}_lines_parent`;
exports.laneParent = laneParent;
const laneClient = (type) => `${calculations_joint_fixture_js_1.NS}:relation.custom_${type}_joint_client`;
exports.laneClient = laneClient;
exports.JOB_LINES = entity('joint_job_lines');
const decimal = (label, scale = 2) => ({
    label,
    type: 'decimal',
    scale,
});
const money = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'USD' },
});
const field = (fieldId) => ({ kind: 'field', fieldId });
const arithmetic = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const typeOf = (type, label, linked) => [
    {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            decimal('Lines total'),
            decimal(linked, 9),
        ],
    },
    {
        kind: 'addLink',
        entity: entity(type),
        label: 'Joint client',
        target: CLIENT,
        required: false,
    },
    {
        kind: 'addLineTable',
        entity: entity(type),
        label: 'Lines',
        fields: [
            { label: 'Name', type: 'text' },
            decimal('Count', 0),
            decimal('Unit price'),
            decimal('Net'),
            ...(type === 'joint_job'
                ? [
                    decimal('Tier', 0),
                    decimal('Percent off'),
                    money('List price'),
                    money('Amount'),
                ]
                : []),
        ],
    },
    ...(0, measured_entry_fixture_js_1.fixedEntryFields)().map((entry) => ({
        kind: 'addField',
        entity: entity(type),
        field: entry,
    })),
];
const formulasOf = (type) => {
    const lines = `${type}_lines`;
    return [
        (0, linked_reads_s2_fixture_js_1.derived)(entity(lines), (0, exports.laneField)(lines, 'net'), arithmetic('multiply', field((0, exports.laneField)(lines, 'count')), field((0, exports.laneField)(lines, 'unit_price')))),
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: entity(type),
            value: {
                kind: 'total',
                label: 'Sum of Net (Lines)',
                relationId: (0, exports.laneParent)(type),
                operator: 'sum',
                aggregandFieldId: (0, exports.laneField)(lines, 'net'),
            },
        },
        (0, linked_reads_s2_fixture_js_1.derived)(entity(type), (0, exports.laneField)(type, 'lines_total'), {
            kind: 'value',
            label: 'Sum of Net (Lines)',
        }),
    ];
};
/** Pieces 2 from 1000.00 of lines, else 1, entered in the type's unit. */
const piecesBlock = (type, enteredFieldId) => index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: `${type.replace('_', '-')}-pieces`,
    label: `${type === 'joint_job' ? 'Job' : 'Kit'} pieces`,
    description: 'One piece, or two from a thousand of lines.',
    inputs: [{ key: 'from', label: 'Lines total', type: 'integer' }],
    outputs: [{ key: 'value', label: 'Pieces', type: 'integer' }],
    body: 'return { value: input.from >= 100000 ? 2 : 1 };',
    examples: [
        { label: 'Small', input: { from: 0 }, output: { value: 1 } },
        { label: 'Large', input: { from: 100000 }, output: { value: 2 } },
    ],
    uses: [
        {
            entityId: entity(type),
            inputs: [
                {
                    port: 'from',
                    fieldId: (0, exports.laneField)(type, 'lines_total'),
                    decimals: 2,
                },
            ],
            sets: [{ port: 'value', fieldId: enteredFieldId, when: 'always' }],
            guards: [],
        },
    ],
});
/** Percent off 50 for tier 2, 150 (no price) for tier 3, else none. */
const TIER_PERCENT = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'joint-tier-percent',
    label: 'Tier percent',
    description: 'The percent off of a tier.',
    inputs: [{ key: 'tier', label: 'Tier', type: 'integer' }],
    outputs: [{ key: 'percent', label: 'Percent off', type: 'integer' }],
    body: 'return { percent: input.tier === 2 ? 50 : input.tier === 3 ? 150 : 0 };',
    examples: [
        { label: 'Tier 1', input: { tier: 1 }, output: { percent: 0 } },
        { label: 'Tier 2', input: { tier: 2 }, output: { percent: 50 } },
    ],
    uses: [
        {
            entityId: exports.JOB_LINES,
            inputs: [{ port: 'tier', fieldId: (0, exports.laneField)('joint_job_lines', 'tier') }],
            sets: [
                {
                    port: 'percent',
                    fieldId: (0, exports.laneField)('joint_job_lines', 'percent_off'),
                    when: 'always',
                },
            ],
            guards: [],
        },
    ],
});
/** A loop: the percent off from the amount it prices. Approval refuses it. */
exports.AMOUNT_LOOP = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'joint-amount-loop',
    label: 'Amount loop',
    description: 'The percent off from the amount.',
    inputs: [{ key: 'amount', label: 'Amount', type: 'integer' }],
    outputs: [{ key: 'percent', label: 'Percent off', type: 'integer' }],
    body: 'return { percent: input.amount > 100 ? 10 : 0 };',
    examples: [{ label: 'None', input: { amount: 0 }, output: { percent: 0 } }],
    uses: [
        {
            entityId: exports.JOB_LINES,
            inputs: [
                {
                    port: 'amount',
                    fieldId: (0, exports.laneField)('joint_job_lines', 'amount'),
                    decimals: 2,
                },
            ],
            sets: [
                {
                    port: 'percent',
                    fieldId: (0, exports.laneField)('joint_job_lines', 'percent_off'),
                    when: 'always',
                },
            ],
            guards: [],
        },
    ],
});
/**
 * The job and kit types, their quantity entries in stones, and the blocks
 * (or `only` the ones named instead).
 */
function lanesAuthored(only) {
    const typed = (0, calculations_joint_fixture_js_1.applyJoint)((0, measured_entry_fixture_js_1.measuredFixture)(true).authored, [
        {
            kind: 'addRecordType',
            label: 'Joint client',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }, decimal('Discount percent')],
        },
        ...typeOf('joint_job', 'Joint job', 'Linked percent'),
        ...typeOf('joint_kit', 'Joint kit', 'Linked pieces'),
    ]);
    strict_1.default.ok(typed.status === 'applied', JSON.stringify(typed));
    const types = typed.authored;
    const job = (0, measured_entry_fixture_js_1.fixedEntry)(types, 'joint_job', exports.LANE_UNIT);
    const kit = (0, measured_entry_fixture_js_1.fixedEntry)(types, 'joint_kit', exports.LANE_UNIT);
    const percent = (type) => (0, linked_reads_s2_fixture_js_1.headerPath)((0, exports.clientField)('discount_percent'), (0, exports.laneClient)(type));
    const line = (slug) => field((0, exports.laneField)('joint_job_lines', slug));
    const result = (0, calculations_joint_fixture_js_1.applyJoint)(types, [
        ...formulasOf('joint_job'),
        ...formulasOf('joint_kit'),
        (0, linked_reads_s2_fixture_js_1.derived)(entity('joint_job'), (0, exports.laneField)('joint_job', 'linked_percent'), percent('joint_job')),
        (0, linked_reads_s2_fixture_js_1.derived)(entity('joint_kit'), (0, exports.laneField)('joint_kit', 'linked_pieces'), arithmetic('add', field(kit.fieldId), percent('joint_kit'))),
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: exports.JOB_LINES,
            value: {
                kind: 'derived',
                fieldId: (0, exports.laneField)('joint_job_lines', 'amount'),
                expression: arithmetic('multiply', line('count'), line('list_price')),
                pricing: {
                    percentOffFieldId: (0, exports.laneField)('joint_job_lines', 'percent_off'),
                },
            },
        },
    ]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = result.authored;
    authored.quantityEntries = [job, kit];
    const blocks = only ?? [
        piecesBlock('joint_job', job.enteredFieldId),
        piecesBlock('joint_kit', kit.enteredFieldId),
        TIER_PERCENT,
    ];
    authored.logicBlocks = blocks.map((block) => ({
        ...block,
        compiled: (0, logic_block_compile_js_1.compileLogicBlock)(block),
    }));
    return { authored, job, kit };
}
