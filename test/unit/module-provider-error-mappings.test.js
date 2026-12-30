"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const run_then_cleanup_js_1 = require("../../packages/postgres-provider/src/run-then-cleanup.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const entityId = 'northstar.control:entity.subject';
const storage = {
    entities: [
        {
            entityId,
            indexes: [],
            physicalTableName: 'nsm_t_control_subject',
            uniqueKeys: [],
        },
    ],
    relations: [],
};
(0, node_test_1.default)('a second module can register a typed mapping for the same SQLSTATE', () => {
    const secondModuleMapping = Object.freeze({
        providerMessage: 'PARTY_REFERENCE_IMMUTABLE',
        sqlstate: 'P0001',
        translate(input) {
            const match = /^partyId=(\S+)$/u.exec(input.detail ?? '');
            if (!match?.[1])
                return null;
            return Object.freeze({
                code: 'PARTY_REFERENCE_IMMUTABLE',
                details: Object.freeze({ partyId: match[1] }),
                message: 'party reference cannot change',
                subjectId: input.subjectId,
            });
        },
    });
    const translated = (0, module_runtime_interpreter_js_1.translateModuleProviderError)({
        code: 'P0001',
        detail: 'partyId=party-control-17',
        message: 'PARTY_REFERENCE_IMMUTABLE',
    }, storage, entityId, [...inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS, secondModuleMapping]);
    strict_1.default.equal(translated.code, 'PARTY_REFERENCE_IMMUTABLE');
    strict_1.default.equal(translated.subjectId, entityId);
    strict_1.default.deepEqual(translated.details, { partyId: 'party-control-17' });
    strict_1.default.equal(translated.providerMetadata, null);
});
(0, node_test_1.default)('an unregistered provider failure keeps only exact schema metadata', () => {
    const rowValue = 'Customer Rowan / account 8472';
    const parameterValue = 'private-parameter-9921';
    const translated = (0, module_runtime_interpreter_js_1.translateModuleProviderError)({
        code: 'P7701',
        column: 'nsm_c_control_column',
        constraint: 'nsm_k_control_constraint',
        detail: `Key (customer_name)=(${rowValue}) was rejected`,
        message: `provider rejected row ${rowValue}`,
        parameters: [parameterValue],
        query: `UPDATE control SET value = '${parameterValue}'`,
        table: 'nsm_t_control_relation',
    }, storage, entityId, inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS);
    strict_1.default.ok(translated instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
    strict_1.default.equal(translated.code, 'MODULE_PROVIDER_FAILURE');
    strict_1.default.equal(translated.subjectId, entityId);
    strict_1.default.equal(translated.message, 'module provider rejected the operation (sqlstate=P7701 relation=nsm_t_control_relation constraint=nsm_k_control_constraint column=nsm_c_control_column)');
    strict_1.default.deepEqual(translated.details, {});
    strict_1.default.deepEqual(translated.providerMetadata, {
        columnName: 'nsm_c_control_column',
        constraintName: 'nsm_k_control_constraint',
        relationName: 'nsm_t_control_relation',
        sqlstate: 'P7701',
    });
    strict_1.default.equal(Object.hasOwn(translated, 'cause'), false);
    const renderedError = [
        translated.message,
        JSON.stringify(translated),
        (0, node_util_1.format)('%o', translated),
    ].join('\n');
    strict_1.default.doesNotMatch(renderedError, /Customer Rowan|account 8472/u);
    strict_1.default.doesNotMatch(renderedError, /private-parameter-9921/u);
    strict_1.default.doesNotMatch(renderedError, /customer_name/u);
    strict_1.default.doesNotMatch(renderedError, /UPDATE control/u);
});
// ERROR-SURFACE-1: first error and SQLSTATE must reach the caller.
const pgError = (code, message) => Object.assign(new Error(message), { code });
(0, node_test_1.default)('runThenCleanup keeps the first error and attaches the cleanup error', async () => {
    const first = pgError('53100', 'could not extend file');
    const second = new Error('archive failed');
    await strict_1.default.rejects((0, run_then_cleanup_js_1.runThenCleanup)(() => Promise.reject(first), () => Promise.reject(second)), (error) => {
        strict_1.default.equal(error, first);
        strict_1.default.equal(error.cleanupError, second);
        return true;
    });
});
(0, node_test_1.default)('runThenCleanup makes the cleanup failure visible in the rendered error', async () => {
    const first = pgError('53100', 'could not extend file');
    const second = new Error('archive failed: probe records p1,p2 not archived');
    await strict_1.default.rejects((0, run_then_cleanup_js_1.runThenCleanup)(() => Promise.reject(first), () => Promise.reject(second)), (error) => {
        strict_1.default.equal(error.code, '53100');
        strict_1.default.ok(Object.keys(error).includes('cleanupError'));
        for (const text of [String(error), error.message]) {
            strict_1.default.match(text, /could not extend file/);
            strict_1.default.match(text, /cleanup also failed: archive failed/);
            strict_1.default.match(text, /probe records p1,p2 not archived/);
        }
        return true;
    });
});
(0, node_test_1.default)('runThenCleanup wraps a non-object first error with the cleanup error', async () => {
    const second = new Error('archive failed');
    await strict_1.default.rejects((0, run_then_cleanup_js_1.runThenCleanup)(() => Promise.reject('boom'), () => Promise.reject(second)), (error) => {
        strict_1.default.ok(error instanceof AggregateError);
        strict_1.default.deepEqual(error.errors, ['boom', second]);
        return true;
    });
});
(0, node_test_1.default)('runThenCleanup throws the cleanup error when only cleanup fails', async () => {
    const second = new Error('archive failed');
    await strict_1.default.rejects((0, run_then_cleanup_js_1.runThenCleanup)(async () => 1, () => Promise.reject(second)), (error) => error === second);
});
(0, node_test_1.default)('runThenCleanup returns the result and always runs cleanup', async () => {
    let cleaned = 0;
    strict_1.default.equal(await (0, run_then_cleanup_js_1.runThenCleanup)(async () => 7, async () => void cleaned++), 7);
    strict_1.default.equal(cleaned, 1);
});
for (const code of ['53100', '53200', '53300', '57P01', '57P02', '57P03']) {
    (0, node_test_1.default)(`typedOperationFailure carries SQLSTATE ${code}`, () => {
        const error = (0, semantic_operation_gateway_js_1.typedOperationFailure)(pgError(code, 'No space left on device'));
        strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.SemanticOperationExecutionFailedError);
        strict_1.default.equal(error.code, 'SEMANTIC_OPERATION_EXECUTION_FAILED');
        strict_1.default.equal(error.sqlState, code);
        strict_1.default.equal(error.detail, 'No space left on device');
        strict_1.default.match(error.message, new RegExp(code));
    });
}
(0, node_test_1.default)('typedOperationFailure finds the SQLSTATE in an AggregateError and a cause', () => {
    const inner = pgError('53100', 'disk full');
    const agg = (0, semantic_operation_gateway_js_1.typedOperationFailure)(new AggregateError([inner], 'x'));
    strict_1.default.equal(agg.sqlState, '53100');
    const caused = (0, semantic_operation_gateway_js_1.typedOperationFailure)(new Error('wrap', { cause: inner }));
    strict_1.default.equal(caused.sqlState, '53100');
});
(0, node_test_1.default)('business refusals and other faults keep their classification', () => {
    const refusal = pgError('PURCHASE_ORDER_CLOSED', 'closed');
    strict_1.default.equal((0, semantic_operation_gateway_js_1.typedOperationFailure)(refusal), refusal);
    const unique = (0, semantic_operation_gateway_js_1.typedOperationFailure)(pgError('23505', 'duplicate key'));
    strict_1.default.ok(unique instanceof semantic_operation_gateway_js_1.SemanticOperationExecutionFailedError);
    strict_1.default.equal(unique.sqlState, null);
    strict_1.default.equal(unique.message, 'semantic operation execution failed');
});
