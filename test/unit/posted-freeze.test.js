"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * POSTED-FREEZE-1 (rulings 1 to 3): the values an issued or posted document
 * was computed from are derived once, from the published declarations of a
 * release the compiler really emits; a total nothing posts adds no rule; and
 * no calculation may read a record's state (review F3).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const logic_block_use_js_1 = require("../../packages/canonical-model/src/logic-block-use.js");
const document_posting_schema_js_1 = require("../../packages/canonical-model/src/document-posting-schema.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const posted_amounts_js_1 = require("../../packages/canonical-model/src/posted-amounts.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const line_pricing_fixture_js_1 = require("../helpers/line-pricing-fixture.js");
const catalogOf = (compiledApplication) => (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)((0, helpers_js_1.projectionPayload)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application
    .compiled, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog));
const INVOICE = (0, line_pricing_fixture_js_1.entity)('priced_invoice');
const line = (name) => (0, line_pricing_fixture_js_1.field)(`priced_invoice_lines_${name}`);
(0, node_test_1.default)('the frozen values of an issued document come from its declarations and what computes them', () => {
    const catalog = catalogOf((0, line_pricing_fixture_js_1.pricedApplication)(['priced_invoice']));
    const frozen = (0, posted_amounts_js_1.frozenValueIds)(catalog);
    // Declared: the line amount the item totals, and the item's own figures
    // and counterparty.
    for (const id of [
        line('amount'),
        (0, line_pricing_fixture_js_1.field)('priced_invoice_currency'),
        (0, line_pricing_fixture_js_1.field)('priced_invoice_number'),
        (0, line_pricing_fixture_js_1.field)('priced_invoice_total'),
        (0, line_pricing_fixture_js_1.field)('priced_invoice_balance'),
        (0, line_pricing_fixture_js_1.relation)('priced_invoice_account'),
    ])
        strict_1.default.ok(frozen.has(id), `${id} is not frozen`);
    // Closed over the formula that computes the amount: its operands and its
    // pricing inputs.
    for (const name of [
        'quantity',
        'unit_price',
        'percent_off',
        'amount_off',
        'no_charge',
    ])
        strict_1.default.ok(frozen.has(line(name)), `POSTED-FREEZE-1 closure: ${name} is not frozen`);
    // A value nothing posts or bills stays editable.
    strict_1.default.equal(frozen.has(line('item')), false, 'an unbilled value is frozen');
    strict_1.default.equal(frozen.has((0, line_pricing_fixture_js_1.field)('priced_invoice_name')), false);
    // A calculation that sets a frozen value freezes what it reads; one that
    // sets an unbilled value freezes nothing.
    const withCalculation = (0, posted_amounts_js_1.frozenValueIds)(catalog, [
        {
            entityId: (0, line_pricing_fixture_js_1.entity)('priced_invoice_lines'),
            inputs: [{ fieldId: 'x.y:field.rate' }],
            sets: [{ fieldId: line('amount') }],
        },
        {
            entityId: (0, line_pricing_fixture_js_1.entity)('priced_invoice_lines'),
            inputs: [{ fieldId: 'x.y:field.note_source' }],
            sets: [{ fieldId: line('item') }],
        },
    ]);
    strict_1.default.ok(withCalculation.has('x.y:field.rate'));
    strict_1.default.equal(withCalculation.has('x.y:field.note_source'), false);
});
(0, node_test_1.default)("a posted document's lines and the records its frozen total reads follow it; a total nothing posts adds no rule", () => {
    const catalog = catalogOf((0, line_pricing_fixture_js_1.pricedApplication)(['priced_invoice']));
    const totalOver = (fieldId) => ({
        effect: { kind: 'updateRecordEffect', entity: { targetId: INVOICE } },
        inputContract: {
            derivedFields: [
                {
                    fieldId,
                    totals: [
                        {
                            fieldId: 'x.y:field.sum_of_value',
                            lineEntityId: 'x.y:entity.piece',
                            relationId: 'x.y:relation.piece_parent',
                            aggregandFieldId: 'x.y:field.piece_value',
                        },
                    ],
                },
            ],
        },
    });
    // The billed total reads the pieces: a piece follows the document, and
    // the piece value it sums is frozen.
    const billed = [...catalog, totalOver((0, line_pricing_fixture_js_1.field)('priced_invoice_total'))];
    const pieceRules = (catalog) => (0, posted_amounts_js_1.postedAmountRules)(catalog, 'x.y:entity.piece').filter((rule) => rule.relationId === 'x.y:relation.piece_parent');
    strict_1.default.equal(pieceRules(billed).length, 1, 'POSTED-FREEZE-1 totals refresh: a line under a frozen total is not frozen');
    strict_1.default.ok((0, posted_amounts_js_1.frozenValueIds)(billed).has('x.y:field.piece_value'), 'POSTED-FREEZE-1 closure: a value a frozen total sums is not frozen');
    // A total nothing posts or bills.
    const unbilled = [...catalog, totalOver('x.y:field.lines_note')];
    strict_1.default.deepEqual(pieceRules(unbilled), []);
    strict_1.default.equal((0, posted_amounts_js_1.frozenValueIds)(unbilled).has('x.y:field.piece_value'), false);
});
(0, node_test_1.default)('a document posting freezes what its roles and options name', () => {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const documents = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)((0, helpers_js_1.projectionPayload)(application.compiled, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog));
    const posting = documents.find((op) => op.documentPosting !== undefined);
    strict_1.default.ok(posting?.documentPosting);
    const frozen = (0, posted_amounts_js_1.frozenValueIds)(documents);
    for (const id of Object.values(posting.documentPosting.roles))
        strict_1.default.ok(frozen.has(id), `${id} is not frozen`);
});
(0, node_test_1.default)('no calculation reads a record state (review F3)', () => {
    const operations = [
        {
            effect: {
                kind: 'transitionStateEffect',
                entity: { targetId: 'x.y:entity.job' },
                stateFieldId: 'x.y:field.job_state',
            },
        },
    ];
    const block = (fieldId) => ({
        label: 'Rate',
        uses: [
            {
                entityId: 'x.y:entity.job',
                inputs: [{ port: 'from', fieldId }],
                sets: [],
                guards: [],
            },
        ],
    });
    strict_1.default.deepEqual((0, logic_block_use_js_1.logicBlockStateInputProblems)(operations, block('x.y:field.job_state'), () => undefined).length, 1, 'POSTED-FREEZE-1 F3: a calculation reads the record state');
    strict_1.default.deepEqual((0, logic_block_use_js_1.logicBlockStateInputProblems)(operations, block('x.y:field.job_hours'), () => undefined), []);
});
(0, node_test_1.default)('every value an issued line posts from is frozen: account role, recognition dates, stock flag and quantity (review R1)', () => {
    const catalog = catalogOf((0, line_pricing_fixture_js_1.pricedApplication)(['priced_invoice'])).map((op) => structuredClone(op));
    const issue = catalog.find((op) => op.openItem
        ?.bindingVersion === 'openItem.issue/v2');
    strict_1.default.ok(issue, 'the invoice has a posted issue');
    const id = (name) => `x.y:field.line_${name}`;
    const posting = issue.openItem.item.posting;
    posting.counterRole = {
        ...posting.counterRole,
        lineRoleFieldId: id('role'),
        stockLineFieldId: id('stock'),
        stockLines: {
            itemFieldId: id('product'),
            quantityFieldId: id('stock_quantity'),
            receiptLink: 'x.y:relation.line_receipt',
        },
        costObjectLink: 'x.y:relation.line_job',
        dimensionLinks: [
            {
                dimensionId: 'shop',
                lineRelationId: 'x.y:relation.line_shop',
                headerRelationId: 'x.y:relation.bill_shop',
            },
        ],
        recognition: {
            startFieldId: id('start'),
            endFieldId: id('end'),
        },
    };
    const frozen = (0, posted_amounts_js_1.frozenValueIds)(catalog);
    for (const fieldId of [
        id('role'),
        id('stock'),
        id('product'),
        id('stock_quantity'),
        'x.y:relation.line_receipt',
        'x.y:relation.line_job',
        'x.y:relation.line_shop',
        'x.y:relation.bill_shop',
        id('start'),
        id('end'),
    ])
        strict_1.default.ok(frozen.has(fieldId), `POSTED-FREEZE-1 R1: ${fieldId} (read by the issue) is not frozen`);
    // Periods instead of an end date, and a credit note's invoice link.
    posting.counterRole = {
        ...posting.counterRole,
        recognition: { startFieldId: id('start'), periodsFieldId: id('periods') },
    };
    strict_1.default.ok((0, posted_amounts_js_1.frozenValueIds)(catalog).has(id('periods')), 'POSTED-FREEZE-1 R1: the recognition periods are not frozen');
    posting.counterRole = {
        ...posting.counterRole,
        recognition: { creditsRelationId: 'x.y:relation.credits' },
    };
    strict_1.default.ok((0, posted_amounts_js_1.frozenValueIds)(catalog).has('x.y:relation.credits'));
    // The state the cores move stays out; a line value nothing posts too.
    strict_1.default.equal(frozen.has(line('item')), false);
});
/**
 * Review R1 (orchestrator ruling 1): every key of the posting and open-item
 * schemas that holds an ID is classified frozen, free or structural, so a
 * field reference a later schema adds cannot be forgotten.
 */
(0, node_test_1.default)('every field reference of the posting and open-item schemas is classified', () => {
    const SAMPLE = 'northstar.app:field.custom_sample';
    const keys = new Set();
    const seen = new Set();
    const visit = (schema, key) => {
        const def = schema._zod.def;
        switch (def.type) {
            case 'string':
                if (schema.safeParse(SAMPLE).success)
                    keys.add(key);
                return;
            case 'object':
                // A shared leaf (one ID schema) is visited under every key; an
                // object once.
                if (seen.has(schema))
                    return;
                seen.add(schema);
                for (const [name, child] of Object.entries(def.shape))
                    visit(child, name);
                return;
            case 'union':
                for (const option of def.options)
                    visit(option, key);
                return;
            case 'optional':
            case 'nullable':
            case 'default':
            case 'readonly':
                visit(def.innerType, key);
                return;
            case 'pipe':
                visit(def.in, key);
                visit(def.out, key);
                return;
            case 'array':
                visit(def.element, key);
                return;
            case 'record':
                // A map's values take the map's class (`roles`, `options`).
                visit(def.valueType, key);
                return;
            default:
                return;
        }
    };
    visit(open_item_js_1.OpenItemOperationBinding, '');
    visit(document_posting_schema_js_1.DocumentPostingBinding, '');
    for (const known of [
        'lineRoleFieldId',
        'startFieldId',
        'endFieldId',
        'periodsFieldId',
        'stockLineFieldId',
        'quantityFieldId',
        'roles',
        'taxTotalFieldId',
    ])
        strict_1.default.ok(keys.has(known), `the schema walk missed ${known}`);
    const unclassified = [...keys].filter((key) => !Object.hasOwn(posted_amounts_js_1.POSTING_REFERENCE_CLASS, key));
    strict_1.default.deepEqual(unclassified, [], 'POSTED-FREEZE-1 R1: a field reference of the posting or open-item schema is neither frozen nor explicitly free');
});
