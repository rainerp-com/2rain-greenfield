"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const capability_operation_executor_factory_js_1 = require("../../packages/postgres-provider/src/capability-operation-executor-factory.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ledger_report_read_model_js_1 = require("../../packages/postgres-provider/src/ledger-report-read-model.js");
(0, node_test_1.default)('stored exponents and wide integers survive display', () => {
    strict_1.default.equal((0, ledger_report_read_model_js_1.formatJournalAmount)('9007199254740993123', 2), '90071992547409931.23');
    strict_1.default.equal((0, ledger_report_read_model_js_1.formatJournalAmount)('-1', 4), '-0.0001');
    strict_1.default.equal((0, ledger_report_read_model_js_1.formatJournalAmount)('10500', 2), '105.00');
    strict_1.default.equal((0, ledger_report_read_model_js_1.formatJournalAmount)('0', 0), '0');
});
(0, node_test_1.default)('a missing required amount withholds the balance and its footer', () => {
    const total = { currency_code: 'CAD', minor_unit: 2, dr: '0', cr: '0' };
    const account = {
        ...total,
        account_id: null,
        code: '',
        label: 'Prior years’ earnings',
        class: 'equity',
    };
    strict_1.default.ok((0, ledger_report_read_model_js_1.trialBalanceFigures)([account], [total]));
    for (const missing of [undefined, null]) {
        strict_1.default.equal((0, ledger_report_read_model_js_1.trialBalanceFigures)([{ ...account, dr: missing }], [total]), null, 'withheld account amount became zero');
        strict_1.default.equal((0, ledger_report_read_model_js_1.trialBalanceFigures)([account], [{ ...total, cr: missing }]), null, 'withheld total became zero');
    }
});
(0, node_test_1.default)('a read permission reaches only its registered reader binding', () => {
    const held = [
        {
            permissionId: 'example.app:permission.read',
            resourceId: 'example.app:entity.owner',
            action: 'read',
        },
    ];
    const grant = {
        permissionId: 'example.engine:permission.facts',
        resourceId: 'example.engine:resource.facts',
        action: 'read',
    };
    const capabilityId = 'example.engine:capability.read';
    const q = {
        lifecycle: 'active',
        permission: { targetId: held[0].permissionId },
        readModel: {
            binding: 'example.engine:protocol.page_v1',
            capability: { targetId: capabilityId },
        },
    };
    const registrations = [
        { capabilityId, binding: q.readModel.binding, engineGrants: [grant] },
    ];
    const grants = (queries) => (0, capability_operation_executor_factory_js_1.capabilityEngineGrants)([], held, [], { queries, registrations });
    strict_1.default.deepEqual(grants([q, q]), [grant]);
    strict_1.default.deepEqual(grants([
        {
            ...q,
            readModel: { ...q.readModel, binding: 'example.engine:protocol.other' },
        },
    ]), []);
    strict_1.default.deepEqual(grants([{ ...q, lifecycle: 'retired' }]), []);
    strict_1.default.deepEqual(grants([
        { ...q, permission: { targetId: 'example.app:permission.other' } },
    ]), []);
});
