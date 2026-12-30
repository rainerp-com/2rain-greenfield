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
// postgres-suite: postgres-246 (estimate 82 s)
/**
 * HOLD-WRITERS-1 review M1, at the provider level: a linked move re-derives
 * the lines of the record it moves exactly as the by-hand press does. A
 * linked move carries no values, so the only way its prepared patch carries
 * one is a calculation that reads the moved record's step, which Customize
 * refuses to save (test/postgres/hold-writers.test.ts, "M1 cannot happen
 * through Customize"). This release is built by hand: a contract's
 * calculation reads its step and sets the contract's Quantity, its lines
 * need Quantity per x the contract's Quantity (G16-LINKED-READS-S2), and a
 * Dispatch's Go moves the contract through a linked step.
 *
 * Claim with an expected-red control (test/evidence/HOLD-WRITERS-1.
 * expected-red.json, hold-writers-linked-move-rederives): the lines show
 * the quantity the calculation set, never the one before it.
 * Rental is a test case only: every block is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const linked_calculation_fixture_js_1 = require("../helpers/linked-calculation-fixture.js");
const linked_reads_s2_fixture_js_1 = require("../helpers/linked-reads-s2-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('review M1: a linked move whose calculation sets a header value re-derives the lines as the by-hand press does', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('hold-writers-linked-calculation', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = (0, linked_calculation_fixture_js_1.linkedCalculationAuthored)();
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'hold-writers-linked-calculation', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored)),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const succeeded = (result) => strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            const contractId = (0, node_crypto_1.randomUUID)();
            const contract = await world.invoke('custom_rental_contract_create', {
                recordId: contractId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_totals_fixture_js_1.h)('name')]: 'Work order',
                    [(0, line_totals_fixture_js_1.h)('currency')]: 'USD',
                    [linked_reads_s2_fixture_js_1.QUANTITY]: '1',
                },
            });
            succeeded(contract);
            const lineId = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke('custom_rental_contract_lines_create', {
                recordId: lineId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_totals_fixture_js_1.l)('line_number')]: '1',
                    [(0, line_totals_fixture_js_1.l)('item')]: 'Steel',
                    [linked_reads_s2_fixture_js_1.QUANTITY_PER]: '2',
                },
                relations: { [linked_reads_s2_fixture_js_1.PARENT]: contractId },
            }));
            const required = async () => String((await world.read('custom_rental_contract_lines', lineId)).values[linked_reads_s2_fixture_js_1.REQUIRED]).replace(/\.0+$/u, '');
            strict_1.default.equal(await required(), '2');
            const dispatchId = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke('custom_dispatch_create', {
                recordId: dispatchId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [`${NS}:field.custom_dispatch_name`]: 'D' },
                relations: { [`${NS}:relation.custom_dispatch_job`]: contractId },
            }));
            const operationId = `${NS}:operation.custom_dispatch_action_go`;
            const result = await runtime.entry.run(MANAGER, async (view) => {
                const prepared = (await runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), operationId, dispatchId, agent_world_js_1.COMPANY));
                return runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: (prepared.input ?? null),
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: prepared.grant ?? null,
                }, runtime.operationMediation.issueInvocation(view, 'UI'));
            });
            succeeded(result);
            const moved = await world.read('custom_rental_contract', contractId);
            strict_1.default.equal(String(moved.values[linked_reads_s2_fixture_js_1.QUANTITY]).replace(/\.0+$/u, ''), '4', 'the calculation did not run on the linked move');
            strict_1.default.equal(await required(), '8', 'the linked move left the lines at the quantity before the calculation');
        }
        finally {
            await runtime.close();
        }
    });
});
