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
// postgres-suite: postgres-817 (estimate 90 s)
/**
 * ROLE-LINE-1: a move of one record moves another, whose calculation changes a
 * figure that its lines follow; a calculation of the line sets its days from
 * it. Each line is judged again by the rule on its days, and the rule reads
 * the linked item by the tick of who pressed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const role_choices_js_1 = require("../../packages/canonical-model/src/role-choices.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const targets_js_1 = require("../../packages/customization/src/targets.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const linked_calculation_fixture_js_1 = require("../helpers/linked-calculation-fixture.js");
const linked_reads_s2_fixture_js_1 = require("../helpers/linked-reads-s2-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const ITEM = `${NS}:entity.item`;
const PRODUCT = `${NS}:relation.custom_rental_contract_lines_product`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const WORDS = 'The words of the line are not the name of its product.';
const linkProduct = {
    kind: 'addLink',
    entity: linked_reads_s2_fixture_js_1.LINES,
    label: 'Product',
    target: ITEM,
    required: false,
};
const DAYS_BLOCK = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'line-days',
    label: 'Days of a line',
    description: 'Sets the days of a line to the quantity it requires.',
    inputs: [
        { key: 'required', label: 'Required (hundredths)', type: 'integer' },
    ],
    outputs: [{ key: 'days', label: 'Days (hundredths)', type: 'integer' }],
    body: 'return { days: input.required };',
    examples: [
        { label: 'Two', input: { required: 200 }, output: { days: 200 } },
        { label: 'Eight', input: { required: 800 }, output: { days: 800 } },
    ],
    uses: [
        {
            entityId: linked_reads_s2_fixture_js_1.LINES,
            inputs: [{ port: 'required', fieldId: linked_reads_s2_fixture_js_1.REQUIRED, decimals: 2 }],
            sets: [
                {
                    port: 'days',
                    fieldId: (0, line_totals_fixture_js_1.l)('days'),
                    when: 'always',
                    decimals: 2,
                    minimum: 0,
                },
            ],
            guards: [],
        },
    ],
});
/** The rule looks again whenever the days of the line change. */
function nameRule() {
    const target = (0, targets_js_1.customizationTargets)((0, document_generation_draft_js_1.catalogDefinition)((0, linked_calculation_fixture_js_1.linkedCalculationAuthored)([linkProduct]))).validationTargets.find((one) => one.entityId === linked_reads_s2_fixture_js_1.LINES);
    const named = (0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
        fieldId: (0, line_totals_fixture_js_1.l)('item'),
        operator: 'equal',
        relationId: PRODUCT,
        otherFieldId: `${NS}:field.item_name`,
        message: WORDS,
    });
    const needed = (0, validation_draft_js_1.literalValidationDraft)(target, {
        fieldId: (0, line_totals_fixture_js_1.l)('days'),
        check: 'minimum',
        limit: '0',
        message: WORDS,
    });
    const { schemaVersion } = named.rule;
    return {
        ...named,
        rule: {
            ...named.rule,
            predicate: {
                kind: 'all',
                schemaVersion,
                terms: [named.rule.predicate, needed.rule.predicate],
            },
        },
    };
}
(0, node_test_1.default)('the lines of a record that a linked step moves are judged by the reads of who pressed', () => (0, postgres_js_1.withEphemeralPostgres)('role-line-linked-step', async ({ connection, pool }) => {
    const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    const designed = (0, linked_calculation_fixture_js_1.linkedCalculationAuthored)([linkProduct, nameRule()]);
    const authored = {
        ...designed,
        logicBlocks: [
            ...designed.logicBlocks,
            { ...DAYS_BLOCK, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(DAYS_BLOCK) },
        ],
    };
    const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'role-line-linked-step', {
        compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored)),
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
        const made = async (local, values, relations = {}, company = true) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const result = await world.invoke(`${local}_create`, {
                recordId,
                ...(company && { legalEntityId: agent_world_js_1.COMPANY }),
                values,
                relations,
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
        };
        const steel = await made('item', {
            [`${NS}:field.item_sku`]: 'STEEL-1',
            [`${NS}:field.item_name`]: 'Steel',
            [`${NS}:field.item_base_unit`]: 'EA',
        }, {}, false);
        /** A contract of one line, and the dispatch that will release it. */
        const scene = async () => {
            const contract = await made('custom_rental_contract', {
                [(0, line_totals_fixture_js_1.h)('name')]: 'Work order',
                [(0, line_totals_fixture_js_1.h)('currency')]: 'USD',
                [linked_reads_s2_fixture_js_1.QUANTITY]: '1',
            });
            const line = await made('custom_rental_contract_lines', {
                [(0, line_totals_fixture_js_1.l)('line_number')]: '1',
                [(0, line_totals_fixture_js_1.l)('item')]: 'Steel',
                [linked_reads_s2_fixture_js_1.QUANTITY_PER]: '2',
            }, { [linked_reads_s2_fixture_js_1.PARENT]: contract, [PRODUCT]: steel });
            const dispatch = await made('custom_dispatch', { [`${NS}:field.custom_dispatch_name`]: 'D' }, { [`${NS}:relation.custom_dispatch_job`]: contract });
            return { line, dispatch };
        };
        const go = async (dispatch) => {
            const operationId = `${NS}:operation.custom_dispatch_action_go`;
            try {
                const { outcome } = await runtime.entry.run(MANAGER, async (view) => {
                    const issued = () => runtime.operationMediation.issueInvocation(view, 'UI');
                    const prepared = (await runtime.operationGateway.prepareMoveReview(view, issued(), operationId, dispatch, agent_world_js_1.COMPANY));
                    return runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input: (prepared.input ?? null),
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: prepared.grant ?? null,
                    }, issued());
                });
                return outcome;
            }
            catch (error) {
                return error.message;
            }
        };
        const needs = async (line) => Number((await world.read('custom_rental_contract_lines', line)).values[linked_reads_s2_fixture_js_1.REQUIRED]);
        const first = await scene();
        const second = await scene();
        const third = await scene();
        const { tenantId, environmentId } = runtime.identity;
        const principal = await runtime.entry.run(MANAGER, (view) => Promise.resolve(view.principalId));
        // This person's role no longer reads the list of items.
        await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = now()
             FROM platform.current_policy_memberships m
            WHERE (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
              AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
              AND g.permission_id = $4 AND g.revoked_at IS NULL`, [tenantId, environmentId, principal, `${NS}:permission.item_read`]);
        strict_1.default.match(await go(first.dispatch), /This needs “Item name” of the linked “Product”, which you may not see\./u);
        strict_1.default.equal(await needs(first.line), 2, 'nothing was changed');
        await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           SELECT DISTINCT tenant_id, environment_id, role_id, $4, $5 FROM platform.current_policy_memberships
            WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [
            tenantId,
            environmentId,
            principal,
            (0, role_choices_js_1.sharedRecordPermissionId)(ITEM),
            ITEM,
        ]);
        strict_1.default.equal(await go(second.dispatch), 'succeeded');
        strict_1.default.equal(await needs(second.line), 8);
        // It is read, not waved through: the item has another name by now.
        strict_1.default.equal((await world.invoke('item_update', {
            recordId: steel,
            expectedRevision: 1,
            patch: { [`${NS}:field.item_name`]: 'Iron' },
        })).outcome, 'succeeded');
        strict_1.default.ok((await go(third.dispatch)).includes(WORDS));
        strict_1.default.equal(await needs(third.line), 2);
    }
    finally {
        await runtime.close();
    }
}));
