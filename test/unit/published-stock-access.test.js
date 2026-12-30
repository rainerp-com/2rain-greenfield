"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-STAFF-ACCESS-1: the read-only access preflight for an owner-built
 * stock choice. Designs are built the way the signed-in builder builds them
 * (`draftLinkedDocument`), saved, applied and normalized; nothing here is a
 * supplied catalog. A dispatch order and a source request are test cases only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const item_flow_js_1 = require("../../packages/canonical-model/src/item-flow.js");
const document_stock_dependencies_js_1 = require("../../packages/compiler/src/document-stock-dependencies.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const published_stock_access_js_1 = require("../../packages/customization/src/published-stock-access.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const ns = 'northstar.app:';
const base = (0, line_stock_fixture_js_1.base)();
/** The company says how goods come in at a cost; then lines can take at it. */
const costed = (0, line_stock_fixture_js_1.baseWithArrivals)();
const product = { target: ns + 'entity.item', label: 'Product' };
function apply(authored, draft) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(draft);
    strict_1.default.equal(parsed.status, 'parsed', 'the builder offered no change');
    const saved = (0, index_js_2.preparePatchForRecording)(parsed.patch);
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [saved], undefined, true);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result).slice(0, 600));
    return result.authored;
}
function outgoing(authored, stock, label = 'Dispatch orders') {
    return apply(authored, (0, index_js_2.draftLinkedDocument)(authored, ns + 'entity.location', label, 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: product,
        headerReference: { label: 'Customer', target: ns + 'entity.party' },
        stock,
    }));
}
function incoming(authored, stock) {
    const planned = apply(authored, (0, index_js_2.draftLinkedDocument)(authored, ns + 'entity.location', 'Source requests', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: product,
        columns: [{ label: 'Unit', format: 'shortCode' }],
        stock: 'supply',
    }));
    return apply(planned, (0, index_js_2.draftLinkedDocument)(planned, ns + 'entity.location', 'Arrivals', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        reference: product,
        headerReference: {
            target: ns + 'entity.custom_source_requests',
            label: 'Source',
        },
        stock,
    }));
}
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
const settledActions = (model) => (0, item_flow_js_1.itemFlowsOf)(model).flatMap((f) => f.settledStockOperationId ? [f.settledStockOperationId] : []);
const p = (local) => ns + 'permission.' + local;
const TAKE = ns + 'operation.custom_dispatch_orders_lines_stock_draft_take';
const RECEIVE = ns + 'operation.custom_arrivals_action_receive_stock';
const OUT_READ = [
    'custom_dispatch_orders_lines_read',
    'custom_dispatch_orders_lines_stock_return_read',
    'custom_dispatch_orders_lines_stock_slip_lines_read',
    'custom_dispatch_orders_lines_stock_slip_read',
    'custom_dispatch_orders_read',
    'item_read',
    'location_read',
].map(p);
const OUT_EXECUTE = [
    'custom_dispatch_orders_lines_stock_draft',
    'custom_dispatch_orders_lines_stock_slip_take',
].map(p);
const OUT_RETURN = [
    'custom_dispatch_orders_lines_stock_draft',
    'custom_dispatch_orders_lines_stock_return_put_back',
].map(p);
const IN_READ = [
    'custom_arrivals_lines_read',
    'custom_arrivals_read',
    'custom_source_requests_lines_read',
    'custom_source_requests_read',
    'item_read',
    'location_read',
].map(p);
const IN_EXECUTE = [
    'custom_arrivals_action_mark_ready',
    'custom_arrivals_action_receive_stock',
].map(p);
const outModel = normalized(outgoing(base, 'demandAndTake'));
const inModel = normalized(incoming(base, 'receiveAgainstSupply'));
function listed(result) {
    strict_1.default.equal(result.status, 'listed', JSON.stringify(result.status === 'listed' ? null : result));
    return result;
}
const ids = (list) => (list ?? []).map((r) => r.permissionId);
const all = (r) => [
    ...r.requirements.read,
    ...r.requirements.execute,
    ...(r.requirements.return ?? []),
];
const allowAll = (r, version = 'policy-1') => {
    const seen = new Map();
    for (const q of all(r))
        seen.set(q.permissionId + ' ' + q.resourceId, {
            permissionId: q.permissionId,
            resourceId: q.resourceId,
            decision: 'ALLOW',
            policyVersion: version,
        });
    return [...seen.values()];
};
/** Every requirement is backed by the released node it names. */
function assertProvenance(model, r) {
    const byId = (list, key, id) => list.find((x) => x[key] === id);
    for (const group of ['read', 'execute', 'return'])
        for (const q of r.requirements[group] ?? []) {
            const permission = byId(model.permissions, 'permissionId', q.permissionId);
            strict_1.default.equal(permission.lifecycle, 'active');
            strict_1.default.equal(permission.resource.targetId, q.resourceId);
            strict_1.default.equal(permission.action, q.action);
            if (group === 'read')
                strict_1.default.equal(q.action, 'read');
            for (const node of q.because) {
                if (node.includes(':operation.')) {
                    strict_1.default.notEqual(group, 'read');
                    const op = byId(model.operations, 'operationId', node);
                    strict_1.default.equal(op.lifecycle, 'active');
                    strict_1.default.equal(op.permission.targetId, q.permissionId);
                }
                else if (node.includes(':query.')) {
                    strict_1.default.equal(group, 'read');
                    const query = byId(model.queries, 'queryId', node);
                    strict_1.default.equal(query.lifecycle, 'active');
                    strict_1.default.equal(query.permission.targetId, q.permissionId);
                    strict_1.default.equal(query.sourceEntity.targetId, q.resourceId);
                }
                else {
                    strict_1.default.equal(group, 'read');
                    const relation = byId(model.relations, 'relationId', node);
                    strict_1.default.equal(relation.targetEntity.targetId, q.resourceId);
                }
            }
        }
}
(0, node_test_1.default)('an owner-built outgoing stock action lists exactly its own access by group', () => {
    strict_1.default.deepEqual(settledActions(outModel), [TAKE]);
    const r = listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, []));
    strict_1.default.equal(r.direction, 'demand');
    strict_1.default.equal(r.policyVersion, null);
    strict_1.default.deepEqual(ids(r.requirements.read), OUT_READ, 'outgoing reads differ');
    strict_1.default.deepEqual(ids(r.requirements.execute), OUT_EXECUTE, 'outgoing actions differ');
    strict_1.default.deepEqual(ids(r.requirements.return), OUT_RETURN, 'outgoing return actions differ');
    strict_1.default.deepEqual(r.missing, {
        read: OUT_READ,
        execute: OUT_EXECUTE,
        return: OUT_RETURN,
    });
    strict_1.default.ok(all(r).every((q) => q.decision === 'notEvaluated'));
    assertProvenance(outModel, r);
    // Coverage of what the hand-assembled staff grants supplied
    // (test/helpers/staff-fulfilled-sale.ts grantStock and the record reads).
    const stock = (0, index_js_2.deriveLineStockIds)(ns + 'entity.custom_dispatch_orders_lines');
    const listedIds = new Set(ids(all(r)));
    for (const id of [
        stock.draftPermissionId,
        stock.issuePermissionId,
        stock.returnPermissionId,
        p('custom_dispatch_orders_read'),
        p('custom_dispatch_orders_lines_read'),
    ])
        strict_1.default.ok(listedIds.has(id), 'missed a hand-assembled grant ' + id);
    // Record authoring and every other action stay out.
    for (const local of [
        'create',
        'lines_create',
        'action_open',
        'action_close',
        'action_cancel',
        'update',
        'archive',
    ])
        strict_1.default.ok(!listedIds.has(p('custom_dispatch_orders_' + local)));
    strict_1.default.ok(ids(all(r)).every((id) => id.startsWith(p('custom_dispatch_orders')) ||
        id === p('item_read') ||
        id === p('location_read')), 'an unrelated permission was listed');
});
(0, node_test_1.default)('an owner-built incoming stock action lists its receipt access and no return', () => {
    strict_1.default.deepEqual(settledActions(inModel), [RECEIVE]);
    const r = listed((0, published_stock_access_js_1.publishedStockAccess)(inModel, RECEIVE, []));
    strict_1.default.equal(r.direction, 'supply');
    strict_1.default.deepEqual(ids(r.requirements.read), IN_READ, 'incoming reads differ');
    strict_1.default.deepEqual(ids(r.requirements.execute), IN_EXECUTE, 'incoming actions differ');
    strict_1.default.equal('return' in r.requirements, false);
    strict_1.default.equal('return' in r.missing, false);
    assertProvenance(inModel, r);
    const listedIds = new Set(ids(all(r)));
    for (const local of [
        'custom_arrivals_create',
        'custom_arrivals_lines_create',
        'custom_arrivals_action_reopen',
        'custom_source_requests_create',
        'custom_source_requests_action_open',
    ])
        strict_1.default.ok(!listedIds.has(p(local)), 'listed authoring ' + local);
});
(0, node_test_1.default)('valued choices add exactly the posting engine cost inputs', () => {
    for (const [model, action, plain] of [
        [normalized(outgoing(costed, 'demandAndTakeWithCost')), TAKE, OUT_READ],
        [
            normalized(incoming(base, 'receiveAgainstSupplyWithCost')),
            RECEIVE,
            IN_READ,
        ],
    ]) {
        const r = listed((0, published_stock_access_js_1.publishedStockAccess)(model, action, []));
        const costs = (0, document_stock_dependencies_js_1.costReads)(model).map((c) => c.permissionId);
        strict_1.default.ok(costs.length > 0 && costs.every(Boolean));
        strict_1.default.deepEqual(ids(r.requirements.read), [...new Set([...plain, ...costs])].sort());
        assertProvenance(model, r);
    }
});
(0, node_test_1.default)('nothing is taken from labels: a renamed design lists the renamed nodes', () => {
    const kits = normalized(outgoing(base, 'demandAndTake', 'Field kits'));
    const [action] = settledActions(kits);
    strict_1.default.ok(action && action !== TAKE);
    const renamed = listed((0, published_stock_access_js_1.publishedStockAccess)(kits, action, []));
    const original = listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, []));
    const swap = (value) => JSON.parse(JSON.stringify(value).replaceAll('dispatch_orders', 'field_kits'));
    strict_1.default.deepEqual(renamed, swap(original));
    strict_1.default.equal((0, published_stock_access_js_1.publishedStockAccess)(kits, TAKE, []).status, 'refused', 'an action from another design was accepted');
});
(0, node_test_1.default)('two published choices in one release each list only their own access', () => {
    const both = normalized(outgoing(incoming(base, 'receiveAgainstSupply'), 'demandAndTake'));
    strict_1.default.deepEqual(settledActions(both).sort(), [RECEIVE, TAKE].sort());
    const out = listed((0, published_stock_access_js_1.publishedStockAccess)(both, TAKE, []));
    const into = listed((0, published_stock_access_js_1.publishedStockAccess)(both, RECEIVE, []));
    strict_1.default.deepEqual(out, listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, [])));
    strict_1.default.deepEqual(into, listed((0, published_stock_access_js_1.publishedStockAccess)(inModel, RECEIVE, [])));
});
(0, node_test_1.default)('unrelated, missing, retired and mismatched bindings refuse instead of listing', () => {
    const refused = (model, action, why = action) => {
        const r = (0, published_stock_access_js_1.publishedStockAccess)(model, action, []);
        strict_1.default.equal(r.status, 'refused', 'listed despite ' + why);
        return r.status === 'refused' ? `${r.reason} ${r.nodeId}` : '';
    };
    const edit = (model, change) => {
        const copy = structuredClone(model);
        change(copy);
        return copy;
    };
    const find = (m, list, key, id) => m[list].find((x) => x[key] === id);
    const op = (local) => ns + 'operation.' + local;
    const issue = op('custom_dispatch_orders_lines_stock_slip_take');
    const back = op('custom_dispatch_orders_lines_stock_return_put_back');
    // Unrelated or unknown choices.
    for (const action of [
        op('custom_dispatch_orders_action_open'),
        issue,
        back,
        op('custom_arrivals_action_mark_ready'),
    ])
        strict_1.default.match(refused(action.includes('arrivals') ? inModel : outModel, action), /^choice\.notStockAction /u);
    strict_1.default.equal(refused(outModel, op('custom_nothing')), 'operation.missing ' + op('custom_nothing'));
    strict_1.default.equal(refused(outModel, RECEIVE), 'operation.missing ' + RECEIVE);
    // Retired nodes.
    const retire = (list, key, id) => (m) => {
        find(m, list, key, id).lifecycle = 'retired';
    };
    strict_1.default.equal(refused(edit(outModel, retire('operations', 'operationId', TAKE)), TAKE), 'operation.retired ' + TAKE);
    strict_1.default.match(refused(edit(outModel, retire('operations', 'operationId', issue)), TAKE), /^binding\.unreadable /u);
    strict_1.default.match(refused(edit(inModel, retire('operations', 'operationId', RECEIVE)), RECEIVE), /^operation\.retired /u);
    const slipRead = p('custom_dispatch_orders_lines_stock_slip_read');
    strict_1.default.equal(refused(edit(outModel, retire('permissions', 'permissionId', slipRead)), TAKE), 'permission.retired ' + slipRead);
    const receiptGet = ns + 'query.custom_arrivals_get';
    strict_1.default.equal(refused(edit(inModel, retire('queries', 'queryId', receiptGet)), RECEIVE), 'query.unbound ' + receiptGet);
    const returnRead = p('custom_dispatch_orders_lines_stock_return_read');
    strict_1.default.equal(refused(edit(outModel, (m) => {
        m.permissions = m.permissions.filter((x) => x.permissionId !== returnRead);
    }), TAKE), 'permission.missing ' + returnRead);
    // A retired link or type the stock views need.
    const hostLine = outModel.operations.find((o) => o.operationId === TAKE).lineStock.slip.hostLine;
    strict_1.default.equal(refused(edit(outModel, retire('relations', 'relationId', hostLine)), TAKE), 'binding.mismatch ' + hostLine);
    const returned = ns + 'entity.custom_dispatch_orders_lines_stock_return';
    strict_1.default.equal(refused(edit(outModel, retire('entities', 'entityId', returned)), TAKE, 'a retired return type'), 'entity.retired ' + returned);
    // A preparation move that reads back another type.
    const otherGet = ns + 'query.custom_source_requests_get';
    strict_1.default.equal(refused(edit(inModel, (m) => {
        find(m, 'operations', 'operationId', op('custom_arrivals_action_mark_ready')).readBack.targetId = otherGet;
    }), RECEIVE, 'a preparation move reading back another type'), 'query.unbound ' + otherGet, 'a preparation read-back on another type was not refused as unbound');
    // Mismatched bindings.
    strict_1.default.equal(refused(edit(outModel, (m) => {
        find(m, 'permissions', 'permissionId', slipRead).resource.targetId =
            ns + 'entity.custom_dispatch_orders';
    }), TAKE, 'a read permission on another resource'), 'permission.mismatch ' + slipRead);
    strict_1.default.match(refused(edit(outModel, (m) => {
        const block = find(m, 'operations', 'operationId', issue).documentPosting;
        block.roles.costObject = block.roles.location;
    }), TAKE), /^binding\.unreadable /u);
    strict_1.default.match(refused(edit(outModel, (m) => {
        find(m, 'operations', 'operationId', back).documentPosting.issueOperation = op('custom_dispatch_orders_action_close');
    }), TAKE), /^binding\.unreadable /u);
    strict_1.default.equal(refused(edit(outModel, (m) => {
        find(m, 'operations', 'operationId', TAKE).lineStock.host.quantity =
            ns + 'field.custom_dispatch_orders_lines_line_number';
    }), TAKE, 'a stock action counting another quantity than its plan'), 'binding.mismatch ' + (0, item_flow_js_1.itemFlowsOf)(outModel)[0].figureId);
    strict_1.default.match(refused(edit(inModel, (m) => {
        const block = find(m, 'operations', 'operationId', RECEIVE).documentPosting;
        block.roles.item = block.roles.location;
    }), RECEIVE), /^binding\.unreadable /u);
    strict_1.default.equal(refused(edit(outModel, (m) => {
        find(m, 'operations', 'operationId', TAKE).permission.targetId = p('custom_dispatch_orders_create');
    }), TAKE, 'a draft running under the record permission'), 'permission.mismatch ' + p('custom_dispatch_orders_create'), 'a draft under the record permission was refused for another reason');
    // A second put-back draft on the same return is ambiguous, never merged.
    strict_1.default.match(refused(edit(outModel, (m) => {
        const twin = structuredClone(find(m, 'operations', 'operationId', op('custom_dispatch_orders_lines_stock_draft_put_back')));
        twin.operationId = op('custom_dispatch_orders_lines_stock_draft_put_back_2');
        m.operations.push(twin);
    }), TAKE), /^operation\.ambiguous /u);
    // The return needs its one put-back draft under the take's permission.
    const putBack = op('custom_dispatch_orders_lines_stock_draft_put_back');
    strict_1.default.equal(refused(edit(outModel, (m) => {
        m.operations = m.operations.filter((o) => o.operationId !== putBack);
    }), TAKE, 'a removed put-back draft'), 'operation.missing ' + returned);
    strict_1.default.equal(refused(edit(outModel, retire('operations', 'operationId', putBack)), TAKE, 'a retired put-back draft'), 'operation.retired ' + putBack);
    const slipCreate = p('custom_dispatch_orders_lines_stock_slip_create');
    strict_1.default.equal(refused(edit(outModel, (m) => {
        find(m, 'operations', 'operationId', putBack).permission.targetId =
            slipCreate;
    }), TAKE, 'a put-back draft under another permission'), 'permission.mismatch ' + slipCreate);
});
(0, node_test_1.default)('a settlement list read under its own permission is listed and decided', () => {
    for (const [model, action, queryLocal] of [
        [outModel, TAKE, 'custom_dispatch_orders_lines_stock_slip_list'],
        [outModel, TAKE, 'custom_dispatch_orders_lines_stock_slip_lines_list'],
        [outModel, TAKE, 'custom_dispatch_orders_lines_stock_return_list'],
        [inModel, RECEIVE, 'custom_arrivals_list'],
        [inModel, RECEIVE, 'custom_arrivals_lines_list'],
    ]) {
        const before = listed((0, published_stock_access_js_1.publishedStockAccess)(model, action, []));
        const queryId = ns + 'query.' + queryLocal;
        const changed = structuredClone(model);
        const query = changed.queries.find((q) => q.queryId === queryId);
        const own = structuredClone(changed.permissions.find((x) => x.permissionId === query.permission.targetId));
        own.permissionId = p(queryLocal + '_read');
        changed.permissions.push(own);
        query.permission.targetId = own.permissionId;
        const after = listed((0, published_stock_access_js_1.publishedStockAccess)(changed, action, []));
        const listedOwn = after.requirements.read.find((q) => q.permissionId === own.permissionId);
        strict_1.default.deepEqual(listedOwn?.because, [queryId], 'a distinct settlement list permission was omitted');
        const r = listed((0, published_stock_access_js_1.publishedStockAccess)(changed, action, allowAll(before)));
        strict_1.default.deepEqual(r.missing.read, [own.permissionId], 'a distinct settlement list permission was not missing');
        const denied = listed((0, published_stock_access_js_1.publishedStockAccess)(changed, action, [
            ...allowAll(before),
            {
                permissionId: own.permissionId,
                resourceId: listedOwn.resourceId,
                decision: 'DENY',
                policyVersion: 'policy-1',
            },
        ]));
        strict_1.default.deepEqual(denied.missing.read, [own.permissionId], 'a DENY on a distinct settlement list was allowed');
    }
});
(0, node_test_1.default)('owner choices without a planning flow list the same access', () => {
    for (const [stock, on] of [
        [true, base],
        ['withCost', costed],
    ]) {
        const model = normalized(outgoing(on, stock, 'Work orders'));
        const action = ns + 'operation.custom_work_orders_lines_stock_draft_take';
        // Only the company's own deliveries settle what was asked for.
        strict_1.default.deepEqual(settledActions(model).filter((id) => id.includes('work_orders')), []);
        const r = listed((0, published_stock_access_js_1.publishedStockAccess)(model, action, []));
        const swap = (list) => list.map((id) => id.replace('dispatch_orders', 'work_orders'));
        const costs = stock === 'withCost' ? (0, document_stock_dependencies_js_1.costReads)(model).map((c) => c.permissionId) : [];
        strict_1.default.deepEqual(ids(r.requirements.read), [...new Set([...swap(OUT_READ), ...costs])].sort(), 'flow-less outgoing reads differ');
        strict_1.default.deepEqual(ids(r.requirements.execute), swap(OUT_EXECUTE), 'flow-less outgoing actions differ');
        strict_1.default.deepEqual(ids(r.requirements.return), swap(OUT_RETURN), 'flow-less outgoing return actions differ');
        assertProvenance(model, r);
        // The record lines are reached only through the slip line's link, so
        // their one read permission must be unambiguous.
        const lines = ns + 'entity.custom_work_orders_lines';
        const twin = structuredClone(model.queries.find((q) => q.queryId === ns + 'query.custom_work_orders_lines_get'));
        twin.queryId = ns + 'query.custom_work_orders_lines_get_2';
        twin.permission.targetId = p('custom_work_orders_read');
        const ambiguous = structuredClone(model);
        ambiguous.queries.push(twin);
        strict_1.default.deepEqual((0, published_stock_access_js_1.publishedStockAccess)(ambiguous, action, []), { status: 'refused', reason: 'read.ambiguous', nodeId: lines }, 'an ambiguous record line read was listed');
    }
    const matched = normalized(incoming(base, 'receiveAgainstLines'));
    strict_1.default.deepEqual(settledActions(matched), []);
    const r = listed((0, published_stock_access_js_1.publishedStockAccess)(matched, RECEIVE, []));
    strict_1.default.deepEqual(ids(r.requirements.read), IN_READ, 'flow-less incoming reads differ');
    strict_1.default.deepEqual(ids(r.requirements.execute), IN_EXECUTE, 'flow-less incoming actions differ');
    strict_1.default.equal('return' in r.requirements, false);
    assertProvenance(matched, r);
});
(0, node_test_1.default)('a record get under its own permission is refused, not missed', () => {
    // An earlier-sorting get keeps the usual read; the original get, which
    // the drafts use, moves to its own permission.
    const hostGet = ns + 'query.custom_dispatch_orders_get';
    const split = outgoing(base, 'demandAndTake');
    const original = split.queries.find((q) => q.queryId === hostGet);
    const earlier = structuredClone(original);
    earlier.queryId = ns + 'query.custom_dispatch_orders_aaa_get';
    for (const selection of earlier.selections)
        selection.selectionId = selection.selectionId.replace('_get_', '_aaa_get_');
    split.queries.push(earlier);
    const own = structuredClone(split.permissions.find((x) => x.permissionId === p('custom_dispatch_orders_read')));
    own.permissionId = p('custom_dispatch_orders_get_read');
    split.permissions.push(own);
    original.permission.targetId = own.permissionId;
    const model = normalized(split);
    const engine = (0, document_stock_dependencies_js_1.documentStockDependencies)(model).operations.find((o) => o.operationId ===
        ns + 'operation.custom_dispatch_orders_lines_stock_slip_take');
    strict_1.default.ok(engine.reads.some((r) => r.queryId === earlier.queryId), 'the posting engine no longer reads the earlier get');
    const decisions = [
        ...allowAll(listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, []))),
        {
            permissionId: own.permissionId,
            resourceId: ns + 'entity.custom_dispatch_orders',
            decision: 'DENY',
            policyVersion: 'policy-1',
        },
    ];
    strict_1.default.deepEqual((0, published_stock_access_js_1.publishedStockAccess)(model, TAKE, decisions), {
        status: 'refused',
        reason: 'read.ambiguous',
        nodeId: ns + 'entity.custom_dispatch_orders',
    }, 'a denied record get the drafts use was missed');
});
(0, node_test_1.default)('removing each permission one by one reports exactly that one missing', () => {
    for (const [model, action] of [
        [outModel, TAKE],
        [inModel, RECEIVE],
    ]) {
        const full = listed((0, published_stock_access_js_1.publishedStockAccess)(model, action, []));
        const decisions = allowAll(full);
        const allowed = listed((0, published_stock_access_js_1.publishedStockAccess)(model, action, decisions));
        strict_1.default.equal(allowed.policyVersion, 'policy-1');
        strict_1.default.deepEqual(allowed.missing, {
            read: [],
            execute: [],
            ...(full.requirements.return ? { return: [] } : {}),
        });
        strict_1.default.ok(all(allowed).every((q) => q.decision === 'allowed'));
        strict_1.default.deepEqual(allowed.unrelatedDecisions, []);
        for (const removed of decisions) {
            const expected = (group) => ids(full.requirements[group]).filter((id) => id === removed.permissionId);
            for (const [rest, state] of [
                [decisions.filter((d) => d !== removed), 'notEvaluated'],
                [
                    decisions.map((d) => d === removed ? { ...d, decision: 'DENY' } : d),
                    'denied',
                ],
            ]) {
                const r = listed((0, published_stock_access_js_1.publishedStockAccess)(model, action, rest));
                strict_1.default.deepEqual(r.missing, {
                    read: expected('read'),
                    execute: expected('execute'),
                    ...(full.requirements.return ? { return: expected('return') } : {}),
                }, 'missing was not exactly the removed ' + removed.permissionId);
                for (const q of all(r))
                    strict_1.default.equal(q.decision, q.permissionId === removed.permissionId ? state : 'allowed', 'wrong decision on ' + q.permissionId);
            }
        }
    }
});
(0, node_test_1.default)('decisions are only read: unrelated, mismatched, conflicting and mixed ones', () => {
    const full = listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, []));
    const decisions = allowAll(full);
    const admin = {
        permissionId: 'northstar.runtime:permission.current-policy-admin',
        resourceId: 'northstar.runtime:policy.current',
        decision: 'ALLOW',
        policyVersion: 'policy-1',
    };
    const slipRead = p('custom_dispatch_orders_lines_stock_slip_read');
    const elsewhere = decisions.map((d) => d.permissionId === slipRead
        ? { ...d, resourceId: ns + 'entity.custom_dispatch_orders' }
        : d);
    const r = listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, [...elsewhere, admin]));
    strict_1.default.deepEqual(r.missing.read, [slipRead], 'a decision for another resource counted');
    strict_1.default.deepEqual(r.unrelatedDecisions, [
        {
            permissionId: slipRead,
            resourceId: ns + 'entity.custom_dispatch_orders',
        },
        { permissionId: admin.permissionId, resourceId: admin.resourceId },
    ]);
    strict_1.default.ok(!ids(all(r)).includes(admin.permissionId), 'an admin decision became a requirement');
    const conflict = listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, [
        ...decisions,
        { ...decisions[0], decision: 'DENY' },
    ]));
    strict_1.default.ok(all(conflict).some((q) => q.permissionId === decisions[0].permissionId &&
        q.decision === 'denied'), 'a conflicting DENY did not win');
    strict_1.default.deepEqual((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, [
        ...decisions,
        { ...admin, policyVersion: 'policy-2' },
    ]), {
        status: 'refused',
        reason: 'decisions.mixedPolicy',
        nodeId: 'policy-1 policy-2',
    }, 'decisions from two policy versions were combined');
    strict_1.default.equal((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, [
        { ...admin, decision: 'GRANT' },
    ]).status, 'refused');
});
(0, node_test_1.default)('the preflight changes nothing and claims no grant', () => {
    const before = JSON.stringify(outModel);
    const decisions = allowAll(listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, [])));
    const frozen = JSON.stringify(decisions);
    const r = listed((0, published_stock_access_js_1.publishedStockAccess)(outModel, TAKE, decisions));
    strict_1.default.equal(JSON.stringify(outModel), before);
    strict_1.default.equal(JSON.stringify(decisions), frozen);
    strict_1.default.ok(Object.isFrozen(r) && Object.isFrozen(r.requirements.read[0]));
    strict_1.default.deepEqual(Object.keys(r).sort(), [
        'direction',
        'missing',
        'operationId',
        'policyVersion',
        'requirements',
        'status',
        'unrelatedDecisions',
    ]);
    strict_1.default.doesNotMatch(JSON.stringify(r), /effective|granted|roleId|role_key/iu);
});
