import routes from '../../canonical-model/src/order-action-routes.json' with { type: 'json' };
import { canonicalize } from '@north-star/canonical-model';
import { orderStockLines, orderReceiptOrigins, } from '../../canonical-model/src/order-action.js';
import { physicalNameFor } from './storage.js';
const keys = ['item_id', 'quantity', 'unit_id'];
/** Compile, activate and bind against one definition of a usable column. */
export function resolveStockLineColumns(target, line, chosen) {
    if (!chosen)
        return null;
    const priced = Object.hasOwn(chosen, 'unit_cost');
    if (Object.keys(chosen).length !== keys.length + Number(priced))
        return null;
    if (priced &&
        (!target.orderStockLines ||
            !Object.hasOwn(target.orderStockLines, line.entityId) ||
            line.entityId.split(':entity.')[1] !== routes.inbound.members.post.line))
        return null;
    const prefix = line.entityId.split(':')[0] + ':field.';
    const resolve = (key) => {
        const id = chosen[key];
        if (!Object.hasOwn(chosen, key) ||
            typeof id !== 'string' ||
            !id.startsWith(prefix) ||
            !/^[a-z][a-z0-9_]*$/u.test(id.slice(prefix.length)))
            return null;
        const original = prefix + line.entityId.split(':entity.')[1] + '_' + key;
        if (target.orderStockLines &&
            original !== id &&
            line.columns.some((col) => col.canonicalFieldId === original))
            return null;
        const selected = line.columns.filter((c) => c.canonicalFieldId === id);
        const c = selected[0];
        if (!c ||
            selected.length !== 1 ||
            target.entities.some((other) => other !== line &&
                other.columns.some((col) => col.canonicalFieldId === id)))
            return null;
        const contract = c.fieldContract;
        const length = key === 'item_id' ? 80 : key === 'unit_id' ? 32 : null;
        if (contract?.fieldId !== id ||
            (key === 'unit_cost'
                ? contract.required !== false || c.nullable !== true
                : contract.required !== true || c.nullable !== false) ||
            contract.writable !== true ||
            contract.normalization !== 'none' ||
            c.collation !== 'binary' ||
            contract.fieldKind !==
                (length === null ? 'exactDecimalFieldType' : 'textFieldType') ||
            contract.bounds?.maximumLength !== length ||
            contract.bounds.precision !== (length === null ? 38 : null) ||
            contract.bounds.scale !== (length === null ? 18 : null) ||
            c.postgresqlType !==
                (length === null ? 'numeric(38,18)' : 'varchar(' + length + ')') ||
            c.physicalName !== physicalNameFor('column', id) ||
            line.columns.some((other) => other !== c && other.physicalName === c.physicalName) ||
            target.relations.some((edge) => edge.sourceEntityId === line.entityId &&
                edge.relationColumn.physicalName === c.physicalName))
            return null;
        return c.physicalName;
    };
    const item_id = resolve('item_id');
    const unit_id = resolve('unit_id');
    const quantity = resolve('quantity');
    if (!item_id || !unit_id || !quantity)
        return null;
    const columns = { item_id, unit_id, quantity };
    if (!priced)
        return Object.freeze(columns);
    // A separate, nullable cost preserves the distinction between absent and zero.
    const unit_cost = resolve('unit_cost');
    return unit_cost ? Object.freeze({ ...columns, unit_cost }) : null;
}
// A receipt consumes one order line in its own company. Pin both the
// declared relation and its physical reference, including the company key.
function receiptOriginMatches(target) {
    if (!Object.hasOwn(target, 'orderReceiptOrigins'))
        return true;
    const origins = target.orderReceiptOrigins;
    if (!origins ||
        typeof origins !== 'object' ||
        Array.isArray(origins) ||
        Object.keys(origins).length !== 1)
        return false;
    const [id, selected] = Object.entries(origins)[0];
    const ns = id.split(':')[0];
    const prefix = ns + ':relation.';
    const { post, amend } = routes.inbound.members;
    const fields = target.orderStockLines?.[id];
    if (!fields ||
        !Object.hasOwn(fields, 'unit_cost') ||
        id !== ns + ':entity.' + post.line ||
        typeof selected !== 'string' ||
        !selected.startsWith(prefix) ||
        !/^[a-z][a-z0-9_]*$/u.test(selected.slice(prefix.length)))
        return false;
    const lines = target.entities.filter((e) => e.entityId === id);
    const sources = target.entities.filter((e) => e.entityId === ns + ':entity.' + amend.entity);
    const line = lines[0];
    const source = sources[0];
    const links = target.relations.filter((r) => r.relationId === selected);
    const edge = links[0];
    if (!line?.legalEntity ||
        lines.length !== 1 ||
        !source?.legalEntity ||
        sources.length !== 1 ||
        !edge ||
        links.length !== 1 ||
        edge.sourceEntityId !== id ||
        edge.targetEntityId !== source.entityId ||
        edge.ownership !== 'reference' ||
        edge.relationColumn.nullable !== false ||
        edge.relationColumn.origin !== undefined ||
        edge.relationColumn.postgresqlType !== 'uuid')
        return false;
    const column = physicalNameFor('column', selected + '/target-record-id');
    const scope = ['tenant_id', 'environment_id', 'legal_entity_id'];
    const fk = edge.foreignKey;
    return (edge.relationColumn.physicalName === column &&
        fk.physicalName ===
            physicalNameFor('constraint', selected + '/foreign-key') &&
        fk.onDelete === 'restrict' &&
        fk.onUpdate === 'restrict' &&
        canonicalize(fk.sourceColumns) === canonicalize([...scope, column]) &&
        canonicalize(fk.targetColumns) ===
            canonicalize([...scope, source.recordIdentity.column]) &&
        !line.columns.some((c) => c.physicalName === column) &&
        !target.relations.some((other) => edge !== other &&
            (other.relationId === prefix + post.lineOrigin ||
                (other.sourceEntityId === id &&
                    other.relationColumn.physicalName === column))));
}
// The stock writer follows a specific parent link. Another link to the
// same header cannot stand in for it, even if both record shapes match.
export function orderStockLinksMatch(target) {
    if (!receiptOriginMatches(target))
        return false;
    if (!Object.hasOwn(target, 'orderStockLines'))
        return true;
    if (!target.orderStockLines || !Object.keys(target.orderStockLines).length)
        return false;
    return Object.keys(target.orderStockLines).every((id) => {
        const ns = id.split(':')[0];
        const post = Object.values(routes)
            .map((r) => r.members.post)
            .find((p) => id === ns + ':entity.' + p.line);
        if (!post)
            return false;
        const edges = target.relations.filter((r) => r.relationId === ns + ':relation.' + post.lineDocument);
        const edge = edges[0];
        return (edges.length === 1 &&
            edge?.sourceEntityId === id &&
            edge.ownership === 'parentScopedChild' &&
            edge.relationColumn.physicalName ===
                physicalNameFor('column', edge.relationId + '/target-record-id') &&
            !target.relations.some((other) => other !== edge &&
                other.sourceEntityId === id &&
                other.relationColumn.physicalName ===
                    edge.relationColumn.physicalName) &&
            edge.targetEntityId === ns + ':entity.' + post.entity);
    });
}
export function orderStockLinesMatch(declarations, storage) {
    const origins = orderReceiptOrigins(declarations);
    if (Boolean(origins) !==
        (!!storage &&
            typeof storage === 'object' &&
            Object.hasOwn(storage, 'orderReceiptOrigins')))
        return false;
    const expected = orderStockLines(declarations);
    if (!storage ||
        typeof storage !== 'object' ||
        !Object.hasOwn(storage, 'orderStockLines'))
        return !expected;
    if (!expected)
        return false;
    // The projection may be untrusted at activation. Malformed storage is a
    // contract failure, never permission to fall back to inferred fields.
    try {
        const target = storage;
        if (origins &&
            canonicalize(origins) !== canonicalize(target.orderReceiptOrigins))
            return false;
        if (canonicalize(expected) !== canonicalize(target.orderStockLines))
            return false;
        if (!orderStockLinksMatch(target))
            return false;
        return Object.entries(expected).every(([id, fields]) => {
            const lines = target.entities.filter((e) => e.entityId === id);
            const line = lines[0];
            if (!line || lines.length !== 1 || !line.legalEntity)
                return false;
            return !!resolveStockLineColumns(target, line, fields);
        });
    }
    catch {
        return false;
    }
}
