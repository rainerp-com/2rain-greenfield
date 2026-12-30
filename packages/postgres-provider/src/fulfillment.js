import { exactQuantity, QUANTITY_SCALE } from './exact-quantity.js';
import { quotedIdentifier, recordTable } from './record-table.js';
import { bindStockLineFields, stockLineColumn, } from './stock-line-fields.js';
import { createHash } from 'node:crypto';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { stockDocumentMembers } from '../../canonical-model/src/inventory-document-posting.js';
import { InventoryPostingError } from './inventory-posting-error.js';
export const FULFILLMENT_CAPABILITY_ID = 'northstar.sales:capability.fulfillment';
export const FULFILLMENT_CAPABILITY_VERSION = 1;
const outbound = 'shipment';
const detailFamily = 'shipment_line';
const coverageFamily = 'reservation_balance';
const roleFamily = 'party_role';
function invalidBinding(detail) {
    throw fulfillmentError('INVENTORY_POSTING_STORAGE_INVALID', detail);
}
function exactRelation(target, relationId) {
    const matches = target.relations.filter((r) => r.relationId === relationId);
    if (matches.length !== 1)
        invalidBinding(`Expected one relation ${relationId}`);
    return matches[0];
}
const stockNamespaces = [
    'northstar.app',
    FULFILLMENT_CAPABILITY_ID.split(':')[0],
];
function suppliedNamespace(target) {
    // Match the posting roster's presence test even for an unregistered
    // namespace. Only an absent family may skip reservation reconciliation.
    const documents = target.entities.filter((entry) => entry.entityId.endsWith(`:entity.${outbound}`));
    const namespaces = stockNamespaces.filter((ns) => documents.some((e) => e.entityId === `${ns}:entity.${outbound}`) ||
        target.relations.some((r) => r.relationId === `${ns}:relation.${outbound}_order`));
    if (!documents.length && !namespaces.length)
        return null;
    if (documents.length !== 1 || namespaces.length !== 1)
        invalidBinding('Expected one registered document family');
    return namespaces[0];
}
/** One table of its own for each record type a binding names. */
function entityResolver(target, namespace) {
    const tables = new Set();
    const resolve = (id, company = true) => {
        const matches = target.entities.filter((entry) => entry.entityId === id);
        const entity = matches[0];
        if (!id.startsWith(`${namespace}:entity.`) ||
            !entity ||
            matches.length !== 1 ||
            Boolean(entity.legalEntity) !== company ||
            tables.has(entity.physicalTableName) ||
            target.entities.some((other) => other !== entity &&
                other.physicalTableName === entity.physicalTableName))
            invalidBinding(`Invalid storage for ${id}`);
        tables.add(entity.physicalTableName);
        return entity;
    };
    const projection = (id) => {
        const entity = resolve(id);
        if (entity.consumerWriterRoots.writerOperationIds.length !== 0)
            invalidBinding('A mutable record cannot be a stock projection');
        return entity;
    };
    return { resolve, projection };
}
/** The part of a binding that a hold needs, for one hold and its balance. */
function holdParts({ resolve, projection }, namespace, holdId, balanceId) {
    return {
        reservation: resolve(holdId),
        reservationBalance: projection(balanceId),
        movement: resolve(stockDocumentMembers(namespace).movementEntity),
        balance: resolve(`${namespace}:entity.posted_stock_balance`),
        item: resolve(`${namespace}:entity.item`, false),
        location: resolve(`${namespace}:entity.location`, false),
    };
}
/**
 * HOLDS-HOME-1: the holds of a release, with or without shipments. Null only
 * where the release has neither the hold nor its balance; one without the
 * other, or two of one, is refused and never read as "nothing is held". With
 * shipments it is `fulfillmentBinding`, so what they shipped of a hold counts.
 */
export function stockHoldBinding(target) {
    const shipping = fulfillmentBinding(target);
    if (shipping)
        return shipping;
    const named = (local) => target.entities.filter((e) => e.entityId.endsWith(`:entity.${local}`));
    const holds = named('reservation');
    const balances = named(coverageFamily);
    const covers = target.relations.filter((r) => r.relationId.endsWith(`:relation.${coverageFamily}_reservation`));
    if (!holds.length && !balances.length && !covers.length)
        return null;
    const [hold, balance, cover] = [holds[0], balances[0], covers[0]];
    if (holds.length !== 1 ||
        balances.length !== 1 ||
        covers.length !== 1 ||
        !hold ||
        !balance ||
        !cover)
        return invalidBinding('Expected one stock hold with its one balance');
    const namespace = hold.entityId.split(':')[0];
    if (!stockNamespaces.includes(namespace) ||
        cover.relationId !==
            `${namespace}:relation.${coverageFamily}_reservation` ||
        cover.ownership !== 'reference' ||
        cover.relationColumn.nullable !== false ||
        cover.sourceEntityId !== balance.entityId ||
        cover.targetEntityId !== hold.entityId)
        invalidBinding('The balance of a stock hold does not name its hold');
    const binding = {
        target,
        ...holdParts(entityResolver(target, namespace), namespace, hold.entityId, balance.entityId),
    };
    holdOrderLineColumn(binding);
    return binding;
}
/**
 * The hold's link to a sales order line, where the release has one. Without it
 * every hold is one an owner-built record holds.
 */
export function holdOrderLineColumn(binding) {
    const suffix = 'reservation_order_line';
    const namespace = binding.reservation.entityId.split(':')[0];
    return binding.shipmentLine ||
        binding.target.relations.some((r) => r.relationId === `${namespace}:relation.${suffix}`)
        ? fulfillmentRelation(binding, binding.reservation, suffix)
        : null;
}
/** The shipping half of a hold's binding, in a release that has shipments. */
export function shippingOf(binding) {
    return 'shipped' in binding ? binding : null;
}
/** The released edges identify the connected graph. Historical releases
 * still use the registered writer families and their exact relation IDs. */
export function fulfillmentBinding(target, roles) {
    if (roles !== undefined && typeof roles?.documentOrder !== 'string')
        invalidBinding('Expected a document link');
    const namespace = roles === undefined
        ? suppliedNamespace(target)
        : roles.documentOrder.split(':')[0];
    if (namespace === null)
        return null;
    if (!namespace ||
        !stockNamespaces.includes(namespace) ||
        (roles !== undefined &&
            roles.movement !== stockDocumentMembers(namespace).movementEntity))
        invalidBinding('Expected a complete binding with the registered stock movement');
    const entities = entityResolver(target, namespace);
    const { resolve, projection } = entities;
    const entityId = (local) => `${namespace}:entity.${local}`;
    const relations = new Map();
    const link = (key, local, parent = false, nullable = false) => {
        const id = roles === undefined ? `${namespace}:relation.${local}` : roles[key];
        if (typeof id !== 'string' || !id.startsWith(`${namespace}:relation.`))
            invalidBinding(`Invalid link identity for ${key}`);
        const edge = exactRelation(target, id);
        if (edge.ownership !== (parent ? 'parentScopedChild' : 'reference') ||
            (nullable !== 'either' && edge.relationColumn.nullable !== nullable))
            invalidBinding(`Invalid link contract for ${edge.relationId}`);
        if (roles) {
            for (const other of relations.values())
                if (other.sourceEntityId === edge.sourceEntityId &&
                    other.relationColumn.physicalName === edge.relationColumn.physicalName)
                    invalidBinding('Two links share a physical column');
            relations.set(local, edge);
        }
        return edge;
    };
    const reference = (key, family, member, parent = false, nullable = false) => {
        const edge = link(key, `${family}_${member}`, parent, nullable);
        if (!roles && edge.sourceEntityId !== entityId(family))
            invalidBinding(`Wrong source for ${edge.relationId}`);
        return edge;
    };
    const header = reference('documentOrder', outbound, 'order');
    const line = reference('lineOrderLine', detailFamily, 'order_line');
    const owns = link('orderLineOrder', 'sales_order_line_order', true);
    // CUSTOM-RESERVATION-SOURCE-1: optional from this release on, so an
    // owner-built record's hold shares these rows; the reserve and ship paths
    // still require it. Earlier releases keep it required.
    const reserved = reference('reservationOrderLine', 'reservation', 'order_line', false, 'either');
    const counted = reference('shippedOrderLine', 'sales_order_shipped', 'order_line');
    const coverage = reference('balanceReservation', coverageFamily, 'reservation');
    const detail = reference('lineDocument', detailFamily, outbound, true);
    const use = reference('lineReservation', detailFamily, 'reservation');
    if (owns.targetEntityId !== header.targetEntityId ||
        owns.sourceEntityId !== line.targetEntityId ||
        reserved.targetEntityId !== line.targetEntityId ||
        counted.targetEntityId !== line.targetEntityId ||
        coverage.targetEntityId !== reserved.sourceEntityId ||
        detail.sourceEntityId !== line.sourceEntityId ||
        detail.targetEntityId !== header.sourceEntityId ||
        use.sourceEntityId !== line.sourceEntityId ||
        use.targetEntityId !== reserved.sourceEntityId)
        invalidBinding('Order, line and stock references disagree');
    if (roles) {
        const previous = link('documentSupersedes', `${outbound}_supersedes`, false, true);
        if (previous.sourceEntityId !== header.sourceEntityId ||
            previous.targetEntityId !== header.sourceEntityId)
            invalidBinding('A correction must refer to the same document family');
    }
    const selectedLine = resolve(line.sourceEntityId);
    return {
        ...bindStockLineFields(target, selectedLine, roles),
        target,
        ...(roles ? { relations } : {}),
        ...holdParts(entities, namespace, reserved.sourceEntityId, coverage.sourceEntityId),
        shipment: resolve(header.sourceEntityId),
        shipmentLine: selectedLine,
        order: resolve(header.targetEntityId),
        orderLine: resolve(line.targetEntityId),
        shipped: projection(counted.sourceEntityId),
        party: resolve(entityId('party'), false),
        partyRole: resolve(entityId(roleFamily), false),
    };
}
export const fulfillmentTable = recordTable;
export const quoteFulfillmentIdentifier = quotedIdentifier;
export function fulfillmentLineColumn(binding, name) {
    return (stockLineColumn(binding, name) ??
        fulfillmentColumn(binding.shipmentLine, 'shipment_line_' + name));
}
export function fulfillmentColumn(entity, suffix) {
    const namespace = entity.entityId.split(':')[0];
    const found = entity.columns.filter((entry) => entry.canonicalFieldId === `${namespace}:field.${suffix}` ||
        entry.canonicalFieldId === `${namespace}:${suffix}`);
    if (found.length !== 1)
        invalidBinding(`Missing field ${suffix}`);
    return found[0].physicalName;
}
/** LOT-SERIAL-2: a field a release may not declare yet; null when absent. */
export function optionalColumn(entity, suffix) {
    const namespace = entity.entityId.split(':')[0];
    return (entity.columns.find((entry) => entry.canonicalFieldId === `${namespace}:field.${suffix}`)?.physicalName ?? null);
}
export function optionalFulfillmentLineColumn(binding, name) {
    return binding.stockLineColumns
        ? null
        : optionalColumn(binding.shipmentLine, `shipment_line_${name}`);
}
/** A stored number as typed; empty, blank and absent all read as none. */
export function storedNumber(row, column) {
    const value = column === null ? null : row[column];
    return value === null || value === undefined || String(value).trim() === ''
        ? null
        : String(value);
}
/** The key a stored number is kept under; null when there is none. */
export function canonicalNumber(value) {
    return typeof value === 'string' && value.trim() !== ''
        ? canonicalStockTrackingNumber(value)
        : null;
}
/** LOT-SERIAL-2: the number a hold names, or null when it holds a quantity. */
export function heldNumberOf(binding, reservation) {
    const column = optionalColumn(binding.reservation, 'reservation_tracking_number');
    return column === null ? null : canonicalNumber(reservation[column]);
}
export function fulfillmentRelation(binding, entity, suffix) {
    const namespace = binding.reservation.entityId.split(':')[0];
    if (binding.relations) {
        const edge = binding.relations.get(suffix);
        if (edge) {
            if (edge.sourceEntityId !== entity.entityId)
                invalidBinding(`Wrong source for ${suffix}`);
            return edge.relationColumn.physicalName;
        }
        // Only the shared party lookup lives outside the selected graph.
        if (entity.entityId !== `${namespace}:entity.${roleFamily}`)
            invalidBinding(`Missing bound relation ${suffix}`);
    }
    const relation = exactRelation(binding.target, `${namespace}:relation.${suffix}`);
    if (relation.sourceEntityId !== entity.entityId ||
        (binding.relations && relation.targetEntityId !== binding.party?.entityId))
        invalidBinding(`Missing relation ${suffix}`);
    return relation.relationColumn.physicalName;
}
export function fulfillmentOption(entity, suffix, option) {
    const namespace = entity.entityId.split(':')[0];
    const column = entity.columns.find((entry) => entry.canonicalFieldId === `${namespace}:field.${suffix}`);
    const found = column?.fieldContract.enumOptionIds.find((entry) => entry.endsWith(`_${option}`) || entry.endsWith(`.${option}`));
    if (!found)
        invalidBinding(`Missing option ${suffix}/${option}`);
    return found;
}
export function fulfillmentError(code, message, details = {}) {
    return new InventoryPostingError(code, message, details);
}
export const fulfillmentQuantity = exactQuantity;
export function fulfillmentDecimal(value) {
    const magnitude = value < 0n ? -value : value;
    const fraction = (magnitude % QUANTITY_SCALE)
        .toString()
        .padStart(18, '0')
        .replace(/0+$/, '');
    return `${value < 0n ? '-' : ''}${magnitude / QUANTITY_SCALE}${fraction ? `.${fraction}` : ''}`;
}
export function fulfillmentProjectionIdentity(context, legalEntityId, family, sourceId) {
    const hex = createHash('sha256')
        .update(JSON.stringify([
        'northstar.fulfillment-projection/v1',
        context.tenantId,
        context.environmentId,
        legalEntityId,
        family,
        sourceId,
    ]))
        .digest('hex')
        .slice(0, 32);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}
export async function fulfillmentRow(client, entity, context, legalEntityId, id, lock = false) {
    const result = await client.query(`SELECT row.*, (SELECT relname FROM pg_class WHERE oid=row.tableoid) AS "__relation"
       FROM ${fulfillmentTable(entity)} row
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(entity.legalEntity.column)}=$3
        AND record_id=$4
      ${lock ? 'FOR NO KEY UPDATE OF row' : ''}`, [context.tenantId, context.environmentId, legalEntityId, id]);
    if (result.rows.length !== 1)
        throw fulfillmentError('INVENTORY_POSTING_INPUT_INVALID', 'Record is absent from the requested entity and scope', { recordId: id });
    return result.rows[0];
}
