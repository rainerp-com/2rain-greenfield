"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// BATCH-249F (R1): a Task step is recorded refused only on a door's certain
// "no". A lock wait that timed out, a cancelled statement, a serialization
// failure, a lost connection, or a code that wraps one says "busy" or "not
// known": an earlier attempt of the step may still commit, so it is never a
// refusal and the journal stays unknown.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const uncertain_failure_js_1 = require("../../packages/runtime/src/uncertain-failure.js");
class Named extends Error {
    name;
    code;
    details;
    providerMetadata;
    constructor(name, code, details = {}, providerMetadata = null) {
        super(`${code}: test`);
        this.name = name;
        this.code = code;
        this.details = details;
        this.providerMetadata = providerMetadata;
    }
}
(0, node_test_1.default)('a business no from a refusal class is a refusal', () => {
    for (const failure of [
        new Named('InventoryPostingError', 'RECEIVABLES_AMOUNT_EXCEEDS_BALANCE'),
        new Named('InventoryPostingError', 'INVENTORY_STOCK_NEGATIVE'),
        new Named('ModuleRuntimeInterpreterError', 'MODULE_VALIDATION_FAILED'),
        new Named('SemanticOperationPolicyDeniedError', 'POLICY_DENIED'),
    ]) {
        strict_1.default.equal((0, uncertain_failure_js_1.uncertainFailure)(failure), false, failure.code);
        strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(failure), true, failure.code);
    }
});
(0, node_test_1.default)('a stock posting lock timeout is never a refusal', () => {
    const failure = new Named('InventoryPostingError', 'INVENTORY_POSTING_LOCK_TIMEOUT', { sqlstate: '55P03', lockTimeoutMilliseconds: '15000' });
    strict_1.default.equal((0, uncertain_failure_js_1.uncertainFailure)(failure), true);
    strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(failure), false);
});
(0, node_test_1.default)('wrapped raw storage, provider, retry and busy codes are never a refusal', () => {
    for (const failure of [
        new Named('InventoryPostingError', 'INVENTORY_POSTING_STORAGE_REJECTED', {
            sqlstate: '23514',
        }),
        new Named('InventoryPostingError', 'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT'),
        new Named('ModuleRuntimeInterpreterError', 'MODULE_PROVIDER_FAILURE', {}, { sqlstate: '23514' }),
        new Named('ModuleRuntimeInterpreterError', 'MODULE_WRITE_RETRYABLE'),
        new Named('ModuleRuntimeInterpreterError', 'MODULE_HEADER_LINES_BUSY'),
        new Named('ModuleRuntimeInterpreterError', 'MODULE_SOMETHING_TIMEOUT'),
    ])
        strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(failure), false, failure.code);
});
(0, node_test_1.default)('a timeout, cancel, serialization, deadlock or connection state is never a refusal, at any depth', () => {
    for (const state of [
        '55P03',
        '57014',
        '57P01',
        '40001',
        '40P01',
        '08006',
        '53300',
        '58030',
        'XX000',
    ]) {
        const direct = Object.assign(new Named('ModuleRuntimeInterpreterError', 'MODULE_X'), { code: state });
        strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(direct), false, `direct ${state}`);
        const wrapped = new Named('BusinessWriteFenceError', 'FENCE');
        wrapped.cause = Object.assign(new Error('pg'), {
            code: state,
        });
        strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(wrapped), false, `cause ${state}`);
    }
});
(0, node_test_1.default)('BILL-TAKEN-1: an engine that says no in words is a refusal; a bare key is not', () => {
    const said = (message, code = 'SEMANTIC_OPERATION_INPUT_INVALID') => (0, surface_composition_js_1.typedRefusal)(Object.assign(new Error(message), { code }));
    strict_1.default.equal(said('Nothing new to bill on Order 1.'), true);
    strict_1.default.equal(said('docgen.unknownKey'), false);
    strict_1.default.equal(said('Nothing new to bill on Order 1.', 'OTHER'), false);
    strict_1.default.equal(said('Nothing new to bill on Order 1.', '40001'), false);
});
(0, node_test_1.default)('an unknown error is never a refusal', () => {
    strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(new Error('connection terminated')), false);
    strict_1.default.equal((0, surface_composition_js_1.typedRefusal)('refused'), false);
});
