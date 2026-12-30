import { documentStockDependencies } from '../../compiler/src/document-stock-dependencies.js';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting-schema.js';
import { itemFlowsOf, stockSettlementRead, } from '../../canonical-model/src/item-flow.js';
import { LINE_STOCK_DRAFT_CAPABILITY, LineStockBinding, } from '../../canonical-model/src/line-stock.js';
const isRow = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value, key) => isRow(value) && Array.isArray(value[key]) ? value[key].filter(isRow) : [];
const target = (value) => isRow(value) && typeof value.targetId === 'string' ? value.targetId : '';
class Refused extends Error {
    reason;
    nodeId;
    constructor(reason, nodeId) {
        super(reason + ' ' + nodeId);
        this.reason = reason;
        this.nodeId = nodeId;
    }
}
const refuse = (reason, nodeId) => {
    throw new Refused(reason, nodeId);
};
export function publishedStockAccess(application, operationId, decisions) {
    try {
        return listAccess(application, operationId, decisions);
    }
    catch (error) {
        if (error instanceof Refused)
            return Object.freeze({
                status: 'refused',
                reason: error.reason,
                nodeId: error.nodeId,
            });
        throw error;
    }
}
function listAccess(application, operationId, decisions) {
    const policyVersion = checkDecisions(decisions);
    const operations = rows(application, 'operations');
    const queries = rows(application, 'queries');
    const permissions = rows(application, 'permissions');
    const relations = rows(application, 'relations');
    const machines = rows(application, 'stateMachines');
    const entities = rows(application, 'entities');
    const one = (list, key, id, kind) => {
        const found = list.filter((row) => row[key] === id);
        if (found.length === 0)
            refuse(`${kind}.missing`, id);
        if (found.length > 1)
            refuse(`${kind}.ambiguous`, id);
        const row = found[0];
        if (row.lifecycle !== 'active')
            refuse(`${kind}.retired`, id);
        return row;
    };
    const operation = (id) => one(operations, 'operationId', id, 'operation');
    const relation = (id) => {
        const found = relations.filter((r) => r.relationId === id);
        if (found.length !== 1 || found[0].lifecycle !== 'active')
            refuse('binding.mismatch', id);
        return found[0];
    };
    const linkTo = (id, from) => {
        const r = relation(id);
        if (target(r.sourceEntity) !== from)
            refuse('binding.mismatch', id);
        return target(r.targetEntity);
    };
    const posting = (op) => {
        const parsed = DocumentPostingBinding.safeParse(op.documentPosting);
        if (!parsed.success ||
            !('effect' in parsed.data) ||
            'custody' in parsed.data)
            return refuse('binding.unreadable', String(op.operationId));
        return parsed.data;
    };
    // The chosen action is a released stock button on a record's lines (the
    // draft that fills an issue slip) or a receipt's receive action.
    const selected = operation(operationId);
    const read = stockSettlementRead(application, operationId);
    if (!read) {
        const block = isRow(selected.documentPosting)
            ? selected.documentPosting
            : {};
        return refuse(Object.hasOwn(selected, 'lineStock') || block.effect === 'receive'
            ? 'binding.unreadable'
            : 'choice.notStockAction', operationId);
    }
    // A planning flow that settles on the action must count the same lines.
    const flows = itemFlowsOf(application).filter((flow) => flow.settledStockOperationId === operationId);
    if (flows.length > 1)
        refuse('binding.mismatch', operationId);
    const flow = flows[0];
    if (flow &&
        (flow.direction !== read.direction ||
            flow.parentRelationId !== read.hostParentRelationId ||
            flow.itemRelationId !== read.hostItemRelationId ||
            flow.quantityFieldId !== read.hostQuantityFieldId))
        refuse('binding.mismatch', flow.figureId);
    const host = read.hostEntityId;
    const hostLines = read.hostLineEntityId;
    const parent = relation(read.hostParentRelationId);
    if (parent.ownership !== 'parentScopedChild' ||
        target(parent.sourceEntity) !== hostLines ||
        target(parent.targetEntity) !== host)
        refuse('binding.mismatch', read.hostParentRelationId);
    const requirements = new Map();
    const add = (group, permissionId, resourceId, action, because) => {
        const entity = entities.filter((e) => e.entityId === resourceId);
        if (entity.length !== 1 || entity[0].lifecycle !== 'active')
            refuse('entity.retired', resourceId);
        const found = permissions.filter((p) => p.permissionId === permissionId);
        if (found.length !== 1)
            refuse('permission.missing', permissionId || because);
        const p = found[0];
        if (p.lifecycle !== 'active')
            refuse('permission.retired', permissionId);
        if (target(p.resource) !== resourceId ||
            (action !== null && p.action !== action))
            refuse('permission.mismatch', permissionId);
        const byId = requirements.get(group) ?? new Map();
        requirements.set(group, byId);
        const entry = byId.get(permissionId) ?? {
            permissionId,
            action: String(p.action),
            resourceId,
            because: new Set(),
        };
        entry.because.add(because);
        byId.set(permissionId, entry);
    };
    // A view is a released query whose source is exactly the expected entity.
    const readable = new Map();
    const view = (queryId, entityId) => {
        const found = queries.filter((q) => q.queryId === queryId);
        const q = found[0];
        if (found.length !== 1 ||
            q.lifecycle !== 'active' ||
            target(q.sourceEntity) !== entityId)
            return refuse('query.unbound', queryId);
        const permissionId = target(q.permission);
        add('read', permissionId, entityId, 'read', queryId);
        if (!readable.has(entityId))
            readable.set(entityId, permissionId);
    };
    // An operation runs under its permission and reads back one known type.
    const runs = (group, op, resourceId, readsEntity) => {
        add(group, target(op.permission), resourceId, null, String(op.operationId));
        view(target(op.readBack), readsEntity);
    };
    // A type reached only by a link: the one read permission of its queries.
    const entityRead = (entityId) => {
        const found = new Set(queries
            .filter((q) => q.lifecycle === 'active' && target(q.sourceEntity) === entityId)
            .map((q) => target(q.permission)));
        if (found.size === 0)
            refuse('read.unbound', entityId);
        if (found.size > 1)
            refuse('read.ambiguous', entityId);
        return [...found][0];
    };
    // Moves into the posting's starting state, on the document's own machine.
    const preparation = (group, entityId, from) => {
        const machine = machines.filter((m) => m.lifecycle === 'active' && target(m.entity) === entityId);
        if (machine.length !== 1)
            refuse('binding.mismatch', entityId);
        const into = new Set(rows(machine[0], 'transitions')
            .filter((t) => target(t.toState) === from)
            .map((t) => String(t.transitionId)));
        for (const op of operations) {
            const effect = isRow(op.effect) ? op.effect : {};
            if (op.lifecycle === 'active' &&
                effect.kind === 'transitionStateEffect' &&
                into.has(target(effect.transition)))
                runs(group, op, entityId, entityId);
        }
    };
    // The posting engine's own read set for one posting operation.
    const dependencies = documentStockDependencies(application);
    const engineReads = (postingOperationId) => {
        const found = dependencies?.operations.filter((o) => o.operationId === postingOperationId);
        if (!found || found.length !== 1)
            return refuse('binding.unreadable', postingOperationId);
        for (const r of found[0].reads) {
            if (!r.entityId || !r.queryId || !r.permissionId || !r.resourceId)
                return refuse('read.unbound', r.entityId ?? postingOperationId);
            if (r.resourceId !== r.entityId)
                refuse('permission.mismatch', r.permissionId);
            add('read', r.permissionId, r.entityId, 'read', r.queryId);
            if (!readable.has(r.entityId))
                readable.set(r.entityId, r.permissionId);
        }
    };
    const lineEntity = (block, rel) => {
        const r = relation(rel);
        if (r.ownership !== 'parentScopedChild' ||
            target(r.targetEntity) !== block.header.entity)
            refuse('binding.mismatch', rel);
        return target(r.sourceEntity);
    };
    const links = [];
    if (read.direction === 'demand') {
        const parsed = LineStockBinding.safeParse(selected.lineStock);
        if (!parsed.success)
            return refuse('binding.unreadable', operationId);
        const binding = parsed.data;
        const issueOp = operation(binding.slip.issueOperation);
        const returnOp = operation(binding.return.returnOperation);
        const issue = posting(issueOp);
        const back = posting(returnOp);
        if (issue.effect !== 'issue' ||
            back.effect !== 'return' ||
            !('lines' in issue) ||
            issue.header.entity !== read.slipEntityId ||
            back.header.entity !== read.returnEntityId ||
            lineEntity(issue, issue.lines.relation) !== read.lineEntityId ||
            binding.host.entity !== host ||
            binding.host.lineEntity !== hostLines ||
            ('lines' in back ? lineEntity(back, back.lines.relation) : undefined) !==
                read.returnLine?.entityId)
            refuse('binding.mismatch', operationId);
        const slip = issue.header.entity;
        const returned = back.header.entity;
        // Both drafts run on the line-stock capability and fill a slip.
        const draft = (op, readsEntity) => {
            const effect = isRow(op.effect) ? op.effect : {};
            if (effect.kind !== 'registeredCapabilityEffect' ||
                target(effect.capability) !== LINE_STOCK_DRAFT_CAPABILITY)
                refuse('binding.mismatch', String(op.operationId));
            runs(op === selected ? 'execute' : 'return', op, slip, readsEntity);
        };
        draft(selected, slip);
        runs('execute', issueOp, slip, slip);
        preparation('execute', slip, issue.state.from);
        runs('return', returnOp, returned, returned);
        preparation('return', returned, back.state.from);
        // The return needs exactly one active put-back draft, and the runtime
        // pairs it with this take only under the take's own permission.
        const drafts = operations.filter((op) => {
            const effect = isRow(op.effect) ? op.effect : {};
            const q = queries.find((x) => x.queryId === target(op.readBack));
            return (op !== selected &&
                effect.kind === 'registeredCapabilityEffect' &&
                target(effect.capability) === LINE_STOCK_DRAFT_CAPABILITY &&
                target(q?.sourceEntity) === returned);
        });
        const putBack = drafts.filter((op) => op.lifecycle === 'active');
        if (putBack.length === 0)
            refuse(drafts.length ? 'operation.retired' : 'operation.missing', drafts.length ? String(drafts[0].operationId) : returned);
        if (putBack.length > 1)
            refuse('operation.ambiguous', String(putBack[1].operationId));
        if (target(putBack[0].permission) !== target(selected.permission))
            refuse('permission.mismatch', target(putBack[0].permission));
        draft(putBack[0], returned);
        engineReads(issueOp.operationId);
        engineReads(returnOp.operationId);
        // Both drafts read the record through one of its gets, which the
        // binding does not name, so every active get must need the same read.
        const hostGets = queries.filter((q) => q.lifecycle === 'active' &&
            q.queryType === 'get' &&
            target(q.sourceEntity) === host);
        const hostReads = new Set(hostGets.map((q) => target(q.permission)));
        if (hostReads.size === 0)
            refuse('read.unbound', host);
        if (hostReads.size > 1)
            refuse('read.ambiguous', host);
        for (const q of hostGets)
            view(String(q.queryId), host);
        links.push([binding.slip.host, slip, host], [binding.slip.hostLine, read.lineEntityId, hostLines], [binding.return.host, returned, host], [read.returnSlipRelationId, returned, slip], 
        // RETURN-PART-1: reading return lines goes with reading the return.
        ...(read.returnLine
            ? [
                [
                    read.returnLine.originalLineRelationId,
                    read.returnLine.entityId,
                    read.lineEntityId,
                ],
            ]
            : []), ...('lines' in back && 'place' in back.lines && back.lines.place
            ? [
                [back.lines.place, back.lines.entity, ''],
            ]
            : []), [binding.host.item, hostLines, ''], [
            binding.host.location.relation,
            binding.host.location.on === 'line' ? hostLines : host,
            '',
        ]);
    }
    else {
        const receipt = posting(selected);
        if (receipt.effect !== 'receive' ||
            !('lines' in receipt) ||
            receipt.header.entity !== read.slipEntityId ||
            lineEntity(receipt, receipt.lines.relation) !== read.lineEntityId)
            refuse('binding.mismatch', operationId);
        runs('execute', selected, receipt.header.entity, receipt.header.entity);
        preparation('execute', receipt.header.entity, receipt.state.from);
        engineReads(operationId);
        links.push([read.slipHostRelationId, receipt.header.entity, host], [read.lineOriginRelationId, read.lineEntityId, hostLines], [read.hostItemRelationId, hostLines, '']);
    }
    // The planning flow's own record and lines views, when one is published.
    if (flow) {
        view(flow.recordQueryId, host);
        view(flow.lineQueryId, hostLines);
    }
    // The settlement list reads the query gateway checks on their own.
    view(read.lineQueryId, read.lineEntityId);
    view(read.slipQueryId, read.slipEntityId);
    if (read.direction === 'demand')
        view(read.returnQueryId, read.returnEntityId);
    if (read.direction === 'demand' && read.returnLine)
        view(read.returnLine.queryId, read.returnLine.entityId);
    // SUPPLIER-CREDIT-1: what went back of an arrival, and came in again.
    if (read.direction === 'supply')
        for (const back of [read.sentBack, read.takenBack])
            if (back) {
                view(back.queryId, back.entityId);
                view(back.lineQueryId, back.lineEntityId);
            }
    // Every link a stock view follows must reach a listed, readable type.
    const item = linkTo(read.lineItemRelationId, read.lineEntityId);
    for (const [relationId, from, expected] of links) {
        const to = linkTo(relationId, from);
        if (expected && to !== expected)
            refuse('binding.mismatch', relationId);
        if (relationId === read.hostItemRelationId && to !== item)
            refuse('binding.mismatch', relationId);
        const permissionId = readable.get(to) ?? entityRead(to);
        add('read', permissionId, to, 'read', relationId);
        readable.set(to, permissionId);
    }
    return decide(read.direction, operationId, requirements, decisions, policyVersion);
}
function checkDecisions(decisions) {
    if (!Array.isArray(decisions))
        return refuse('decisions.shape', '');
    const versions = new Set();
    for (const d of decisions) {
        if (!isRow(d) ||
            typeof d.permissionId !== 'string' ||
            typeof d.resourceId !== 'string' ||
            typeof d.policyVersion !== 'string' ||
            !d.policyVersion ||
            (d.decision !== 'ALLOW' && d.decision !== 'DENY'))
            return refuse('decisions.shape', isRow(d) ? String(d.permissionId) : '');
        versions.add(d.policyVersion);
    }
    if (versions.size > 1)
        return refuse('decisions.mixedPolicy', [...versions].sort().join(' '));
    return versions.size ? [...versions][0] : null;
}
function decide(direction, operationId, requirements, decisions, policyVersion) {
    const used = new Set();
    const group = (name) => Object.freeze([...(requirements.get(name)?.values() ?? [])]
        .sort((a, b) => (a.permissionId < b.permissionId ? -1 : 1))
        .map((r) => {
        const applies = decisions.filter((d) => d.permissionId === r.permissionId &&
            d.resourceId === r.resourceId);
        for (const d of applies)
            used.add(d);
        return Object.freeze({
            permissionId: r.permissionId,
            action: r.action,
            resourceId: r.resourceId,
            because: Object.freeze([...r.because].sort()),
            decision: applies.some((d) => d.decision === 'DENY')
                ? 'denied'
                : applies.length
                    ? 'allowed'
                    : 'notEvaluated',
        });
    }));
    const read = group('read');
    const execute = group('execute');
    const back = direction === 'demand' ? group('return') : undefined;
    const missing = (list) => Object.freeze(list.filter((r) => r.decision !== 'allowed').map((r) => r.permissionId));
    return Object.freeze({
        status: 'listed',
        direction,
        operationId,
        policyVersion,
        requirements: Object.freeze({
            read,
            execute,
            ...(back ? { return: back } : {}),
        }),
        missing: Object.freeze({
            read: missing(read),
            execute: missing(execute),
            ...(back ? { return: missing(back) } : {}),
        }),
        unrelatedDecisions: Object.freeze(decisions
            .filter((d) => !used.has(d))
            .map((d) => Object.freeze({
            permissionId: d.permissionId,
            resourceId: d.resourceId,
        }))),
    });
}
