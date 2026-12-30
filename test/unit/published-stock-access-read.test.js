"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-STAFF-ACCESS-READ-1: the stock setup plan decided for the current
 * caller. The database-backed evaluator is not run here: these tests pin
 * that an unissued view is refused before any read, and drive the decision
 * core with a recording evaluator over normalized owner-built designs, so
 * the exact checks asked and how their answers combine are fixed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const published_stock_access_js_1 = require("../../packages/customization/src/published-stock-access.js");
const published_stock_access_read_js_1 = require("../../packages/postgres-provider/src/published-stock-access-read.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const ns = 'northstar.app:';
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const product = { target: ns + 'entity.item', label: 'Product' };
const COMPANY = '7b0f3f1e-8f6a-4d3c-9a51-2f4b7e9c1d20';
const VERSION = 'northstar.current-policy/7';
function apply(authored, draft) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(draft);
    strict_1.default.equal(parsed.status, 'parsed');
    const saved = (0, index_js_2.preparePatchForRecording)(parsed.patch);
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [saved], undefined, true);
    strict_1.default.equal(result.status, 'applied');
    return result.authored;
}
const outModel = (0, index_js_1.normalizeApplicationPackage)(apply(base, (0, index_js_2.draftLinkedDocument)(base, ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    reference: product,
    headerReference: { label: 'Customer', target: ns + 'entity.party' },
    stock: 'demandAndTake',
})));
const planned = apply(base, (0, index_js_2.draftLinkedDocument)(base, ns + 'entity.location', 'Source requests', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    reference: product,
    columns: [{ label: 'Unit', format: 'shortCode' }],
    stock: 'supply',
}));
const inModel = (0, index_js_1.normalizeApplicationPackage)(apply(planned, (0, index_js_2.draftLinkedDocument)(planned, ns + 'entity.location', 'Arrivals', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Arrived',
    reference: product,
    headerReference: {
        target: ns + 'entity.custom_source_requests',
        label: 'Source',
    },
    stock: 'receiveAgainstSupply',
})));
const TAKE = ns + 'operation.custom_dispatch_orders_lines_stock_draft_take';
const RECEIVE = ns + 'operation.custom_arrivals_action_receive_stock';
/**
 * A recording stand-in for the evaluator: it answers from a table of held
 * permissions and records every check asked, nothing more.
 */
function recorder(model, held, options = {}) {
    const asked = [];
    const operations = [];
    const decision = (permissionId) => ({
        decision: held.has(permissionId) ? 'ALLOW' : 'DENY',
        decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
        policyVersion: options.version?.(permissionId) ?? VERSION,
        ...(options.narrowed?.has(permissionId)
            ? { companyListLegalEntityIds: [COMPANY] }
            : {}),
    });
    const evaluator = {
        requestId: 'request-1',
        async operationEligible(operationId) {
            operations.push(operationId);
            if (options.eligible)
                return options.eligible(operationId);
            const op = model.operations.find((o) => o.operationId === operationId);
            return held.has(op.permission.targetId);
        },
        async query(permissionId, input) {
            asked.push({ permissionId, input });
            return decision(permissionId);
        },
        async companyScope() {
            return decision(request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID);
        },
        pinnedQuery(queryId) {
            if (options.pinned)
                return options.pinned(queryId);
            const q = model.queries.find((x) => x.queryId === queryId);
            if (!q)
                return null;
            const scope = q.legalEntityScope;
            return {
                permissionId: q.permission.targetId,
                companyParameterId: scope
                    ? scope.operand.parameterId
                    : null,
            };
        },
    };
    return { evaluator, asked, operations };
}
const requirementsOf = (model, action) => {
    const plan = (0, published_stock_access_js_1.publishedStockAccess)(model, action, []);
    strict_1.default.equal(plan.status, 'listed');
    return plan;
};
const everything = (model, action) => {
    const plan = requirementsOf(model, action);
    return new Set([
        semantic_query_gateway_js_1.QUERY_BOUNDARY_PERMISSION_ID,
        request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
        ...[
            ...plan.requirements.read,
            ...plan.requirements.execute,
            ...(plan.requirements.return ?? []),
        ].map((r) => r.permissionId),
    ]);
};
const evaluated = async (model, action, evaluator) => {
    const r = await (0, published_stock_access_read_js_1.evaluateStockAccess)(model, action, COMPANY, VERSION, evaluator);
    strict_1.default.equal(r.status, 'evaluated', JSON.stringify(r));
    return r;
};
(0, node_test_1.default)('an unissued view is refused before the database is touched', async () => {
    const pool = new Proxy({}, {
        get() {
            throw new Error('the pool was used');
        },
    });
    const unused = new Proxy({}, {
        get() {
            throw new Error('an evaluator was used');
        },
    });
    const forged = Object.freeze({
        environmentId: 'e',
        principalId: 'p',
        tenantId: 't',
        requestId: 'r',
        release: { releaseId: 'x', contentHash: 'y' },
        pointer: { pointerId: 'z', fence: 1 },
    });
    await strict_1.default.rejects((0, published_stock_access_read_js_1.readPublishedStockAccess)({
        pool,
        currentPolicy: unused,
        operations: unused,
    }, forged, TAKE, COMPANY), (error) => /must be issued/u.test(error.message) &&
        !/pool was used|evaluator was used/u.test(error.message), 'a forged caller reached the database or the evaluator');
});
(0, node_test_1.default)('every requirement is decided by the evaluator, as the gateways ask', async () => {
    for (const [model, action] of [
        [outModel, TAKE],
        [inModel, RECEIVE],
    ]) {
        const { evaluator, asked, operations } = recorder(model, everything(model, action));
        const r = await evaluated(model, action, evaluator);
        strict_1.default.equal(r.policyVersion, VERSION);
        strict_1.default.equal(r.legalEntityId, COMPANY);
        strict_1.default.equal(r.companyScope, 'ALLOW');
        strict_1.default.equal(r.recordAccess, 'notGuaranteed');
        strict_1.default.deepEqual(r.plan.missing, {
            read: [],
            execute: [],
            ...(r.plan.requirements.return ? { return: [] } : {}),
        });
        // Operations through the advisory eligibility check, once each.
        const plan = requirementsOf(model, action);
        strict_1.default.deepEqual([...new Set(operations)].sort(), [
            ...new Set([...plan.requirements.execute, ...(plan.requirements.return ?? [])]
                .flatMap((q) => q.because)
                .sort()),
        ]);
        // Each read: the query boundary, then the query's own permission, with
        // the gateway's input and the company on the declared operand only.
        for (const requirement of plan.requirements.read) {
            const queries = model.queries.filter((q) => q.lifecycle === 'active' &&
                q.permission.targetId === requirement.permissionId &&
                q.sourceEntity.targetId === requirement.resourceId);
            strict_1.default.ok(queries.length > 0);
            for (const query of queries) {
                const own = asked.filter((a) => a.permissionId === requirement.permissionId &&
                    a.input.queryId === query.queryId);
                const boundary = asked.filter((a) => a.permissionId === semantic_query_gateway_js_1.QUERY_BOUNDARY_PERMISSION_ID &&
                    a.input.queryId === query.queryId);
                strict_1.default.equal(own.length, 1, 'query decided other than once');
                strict_1.default.equal(boundary.length, 1, 'query boundary not decided once');
                const scope = query.legalEntityScope;
                const args = scope
                    ? {
                        [scope.operand.parameterId]: COMPANY,
                    }
                    : {};
                strict_1.default.deepEqual(own[0].input, {
                    arguments: args,
                    kind: 'registeredSemanticQueryPolicyInput',
                    queryId: query.queryId,
                    requestId: 'request-1',
                    schemaVersion: semantic_query_gateway_js_1.QUERY_POLICY_INPUT_VERSION,
                }, 'a query was decided with another input than the gateway sends');
                strict_1.default.deepEqual(boundary[0].input, {
                    ...own[0].input,
                    kind: 'semanticQueryPolicyInput',
                });
            }
        }
    }
});
(0, node_test_1.default)('each permission the caller lacks is reported missing, and only it', async () => {
    for (const [model, action] of [
        [outModel, TAKE],
        [inModel, RECEIVE],
    ]) {
        const all = everything(model, action);
        const plan = requirementsOf(model, action);
        for (const removed of all) {
            if (removed === semantic_query_gateway_js_1.QUERY_BOUNDARY_PERMISSION_ID ||
                removed === request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID)
                continue;
            const held = new Set([...all].filter((id) => id !== removed));
            const r = await evaluated(model, action, recorder(model, held).evaluator);
            const expected = (group) => (plan.requirements[group] ?? [])
                .map((q) => q.permissionId)
                .filter((id) => id === removed);
            strict_1.default.deepEqual(r.plan.missing, {
                read: expected('read'),
                execute: expected('execute'),
                ...(plan.requirements.return ? { return: expected('return') } : {}),
            }, 'missing was not exactly the denied ' + removed);
        }
    }
});
(0, node_test_1.default)('a denied boundary or company scope is never reported as access', async () => {
    const all = everything(outModel, TAKE);
    const plan = requirementsOf(outModel, TAKE);
    const noBoundary = new Set(all);
    noBoundary.delete(semantic_query_gateway_js_1.QUERY_BOUNDARY_PERMISSION_ID);
    const r = await evaluated(outModel, TAKE, recorder(outModel, noBoundary).evaluator);
    strict_1.default.deepEqual(r.plan.missing.read, plan.requirements.read.map((q) => q.permissionId), 'a read was allowed past a denied query boundary');
    const ineligible = await evaluated(outModel, TAKE, recorder(outModel, all, {
        eligible: (id) => !id.endsWith('_stock_slip_take'),
    }).evaluator);
    strict_1.default.deepEqual(ineligible.plan.missing.execute, [ns + 'permission.custom_dispatch_orders_lines_stock_slip_take'], 'an ineligible issue was reported as allowed');
    const noScope = new Set(all);
    noScope.delete(request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID);
    strict_1.default.equal((await evaluated(outModel, TAKE, recorder(outModel, noScope).evaluator))
        .companyScope, 'DENY', 'a denied company scope was reported as allowed');
});
(0, node_test_1.default)('mixed policy versions and a mismatched pinned catalog refuse', async () => {
    const all = everything(outModel, TAKE);
    const slipRead = ns + 'permission.custom_dispatch_orders_lines_stock_slip_read';
    strict_1.default.deepEqual(await (0, published_stock_access_read_js_1.evaluateStockAccess)(outModel, TAKE, COMPANY, VERSION, recorder(outModel, all, {
        version: (id) => id === slipRead ? 'northstar.current-policy/8' : VERSION,
    }).evaluator), {
        status: 'refused',
        reason: 'policy.mixed',
        nodeId: 'northstar.current-policy/7 northstar.current-policy/8',
    }, 'decisions from two policy versions were combined');
    const noBoundary = new Set(all);
    noBoundary.delete(semantic_query_gateway_js_1.QUERY_BOUNDARY_PERMISSION_ID);
    strict_1.default.deepEqual(await (0, published_stock_access_read_js_1.evaluateStockAccess)(outModel, TAKE, COMPANY, VERSION, recorder(outModel, noBoundary, {
        version: (id) => id === slipRead ? 'northstar.current-policy/8' : VERSION,
    }).evaluator), {
        status: 'refused',
        reason: 'policy.mixed',
        nodeId: 'northstar.current-policy/7 northstar.current-policy/8',
    }, 'a denied boundary hid a decision from another policy version');
    const slipGet = ns + 'query.custom_dispatch_orders_lines_stock_slip_get';
    const base = recorder(outModel, all).evaluator;
    strict_1.default.deepEqual(await (0, published_stock_access_read_js_1.evaluateStockAccess)(outModel, TAKE, COMPANY, VERSION, recorder(outModel, all, {
        pinned: (id) => id === slipGet
            ? {
                permissionId: ns + 'permission.custom_dispatch_orders_read',
                companyParameterId: null,
            }
            : base.pinnedQuery(id),
    }).evaluator), { status: 'refused', reason: 'release.mismatch', nodeId: slipGet }, 'a pinned catalog from another release was used');
    strict_1.default.deepEqual(await (0, published_stock_access_read_js_1.evaluateStockAccess)(outModel, TAKE, COMPANY, VERSION, recorder(outModel, all, { pinned: () => null }).evaluator), {
        status: 'refused',
        reason: 'release.mismatch',
        nodeId: ns + 'query.custom_dispatch_orders_lines_get',
    });
    strict_1.default.deepEqual(await (0, published_stock_access_read_js_1.evaluateStockAccess)(outModel, ns + 'operation.custom_dispatch_orders_action_open', COMPANY, VERSION, base), {
        status: 'refused',
        reason: 'choice.notStockAction',
        nodeId: ns + 'operation.custom_dispatch_orders_action_open',
    });
});
(0, node_test_1.default)('a company-restricted read is allowed only conditionally', async () => {
    const all = everything(outModel, TAKE);
    const slipRead = ns + 'permission.custom_dispatch_orders_lines_stock_slip_read';
    const r = await evaluated(outModel, TAKE, recorder(outModel, all, { narrowed: new Set([slipRead]) }).evaluator);
    strict_1.default.ok(r.conditionalReads.includes(slipRead), 'a narrowed read was presented as unconditional');
    strict_1.default.ok(Object.isFrozen(r) && Object.isFrozen(r.conditionalReads));
    strict_1.default.doesNotMatch(JSON.stringify(r), /effective|granted|roleId|role_key|recordId/iu);
});
