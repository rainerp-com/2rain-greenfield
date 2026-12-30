import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { fulfillmentTable, quoteFulfillmentIdentifier as q, } from './fulfillment.js';
import { moduleRead } from './stock-numbers-read.js';
const suffixed = (entity, suffix) => entity.columns.find(({ canonicalFieldId }) => canonicalFieldId?.endsWith(`:field.${suffix}`));
/** The supplied documents, by the name of their lines. */
const SUPPLIED = {
    inventory_transaction_line: 'inventory_transaction',
    stock_count_line: 'stock_count',
    goods_receipt_line: 'goods_receipt',
    shipment_line: 'shipment',
};
function suppliedLines(storage, local) {
    const line = storage.entities.find(({ entityId }) => entityId.endsWith(`:entity.${local}`));
    const number = line && suffixed(line, `${local}_tracking_number`);
    const item = line && suffixed(line, `${local}_item_id`);
    const parent = line &&
        storage.relations.find((one) => one.sourceEntityId === line.entityId &&
            one.targetEntityId.endsWith(`:entity.${SUPPLIED[local]}`) &&
            one.relationColumn.origin !== 'field');
    if (!line?.legalEntity || !number || !item || !parent)
        return null;
    const column = (name) => {
        const found = suffixed(line, `${local}_${name}`);
        return found ? `l.${q(found.physicalName)}` : 'NULL';
    };
    return {
        line,
        numberFieldId: number.canonicalFieldId,
        number: number.physicalName,
        item: item.physicalName,
        parent: parent.relationColumn.physicalName,
        headerEntityId: parent.targetEntityId,
        arrives: local === 'inventory_transaction_line'
            ? `${column('to_location_id')} IS NOT NULL AND ${column('from_location_id')} IS NULL`
            : local === 'stock_count_line'
                ? `${column('variance_quantity')} > 0`
                : 'true',
    };
}
/** An owner's own stock document whose lines have a place for a number. */
function ownLines(storage, operation) {
    const block = 'documentPosting' in operation ? operation.documentPosting : undefined;
    if (!block ||
        !('effect' in block) ||
        (block.effect !== 'receive' && block.effect !== 'issue') ||
        !('lines' in block))
        return null;
    const roles = block.roles;
    const relation = (id) => storage.relations.find(({ relationId }) => relationId === id);
    const parent = relation(block.lines.relation);
    const item = relation(roles.item);
    const line = storage.entities.find(({ entityId }) => entityId === parent?.sourceEntityId);
    const number = line?.columns.find(({ canonicalFieldId }) => canonicalFieldId !== undefined &&
        canonicalFieldId === roles.trackingNumber);
    return line?.legalEntity && parent && item && number
        ? {
            line,
            numberFieldId: number.canonicalFieldId,
            number: number.physicalName,
            item: item.relationColumn.physicalName,
            parent: parent.relationColumn.physicalName,
            headerEntityId: parent.targetEntityId,
            arrives: block.effect === 'receive' ? 'true' : 'false',
        }
        : null;
}
/** Every kind of line of the release that names a lot. */
export function lotLines(view, storage) {
    return [
        ...Object.keys(SUPPLIED).map((local) => suppliedLines(storage, local)),
        ...parsePinnedOperationCatalog(view.projections.operation.payload)
            .filter(({ lifecycle }) => lifecycle === 'active')
            .map((operation) => ownLines(storage, operation)),
    ].filter((one) => one !== null);
}
/** The document type an operation posts. */
export const postedEntity = (view, operationId) => {
    const operation = parsePinnedOperationCatalog(view.projections.operation.payload).find((one) => one.operationId === operationId);
    return (operation &&
        registeredSemanticQueryFromPinnedView(view, operation.readBackQueryId)
            ?.sourceEntityId);
};
/** The lots a stored document brings in, each once, in the canonical form. */
export async function arrivingLots(client, lines, company, recordId, itemIds) {
    const { rows } = await client.query(`SELECT DISTINCT l.${q(lines.item)}::text AS item, l.${q(lines.number)} AS lot
       FROM ${fulfillmentTable(lines.line)} l
      WHERE l.tenant_id=north_star_internal.trusted_tenant_id()
        AND l.environment_id=north_star_internal.trusted_environment_id()
        AND l.${q(lines.line.legalEntity.column)}=$1::uuid
        AND l.${q(lines.parent)}=$2::uuid AND l.archived_at IS NULL
        AND btrim(l.${q(lines.number)})<>'' AND l.${q(lines.item)}::text=ANY($3::text[])
        AND ${lines.arrives}`, [company, recordId, itemIds]);
    return rows.map(({ item, lot }) => ({
        itemId: item,
        lot: canonicalStockTrackingNumber(lot),
    }));
}
/**
 * The day of the lot each of these lines names, by line. Nothing where no
 * printed field is a lot's number, and nothing the company did not turn on.
 */
export async function lotDaysOfLines(pool, view, storage, company, entityId, fieldIds, lineIds) {
    if (!company || !lineIds.length)
        return null;
    const lines = lotLines(view, storage).find(({ line, numberFieldId }) => line.entityId === entityId && fieldIds.includes(numberFieldId));
    if (!lines)
        return null;
    const days = await moduleRead(pool, view, async (client) => {
        const { rows } = await client.query(`SELECT l.${q(lines.line.recordIdentity.column)}::text AS id, l.${q(lines.item)}::text AS item, l.${q(lines.number)} AS lot
         FROM ${fulfillmentTable(lines.line)} l
        WHERE l.tenant_id=north_star_internal.trusted_tenant_id()
          AND l.environment_id=north_star_internal.trusted_environment_id()
          AND l.${q(lines.line.legalEntity.column)}=$1::uuid
          AND l.${q(lines.line.recordIdentity.column)}=ANY($2::uuid[])
          AND btrim(l.${q(lines.number)})<>'' AND l.${q(lines.item)} IS NOT NULL`, [company, lineIds]);
        if (!rows.length)
            return new Map();
        const dated = await client.query(`SELECT item_id::text AS item,lot,expires_on::text AS expires
         FROM north_star_internal.stock_lot_dates_of($1::uuid,$2::uuid[],NULL)`, [company, [...new Set(rows.map(({ item }) => item))]]);
        const byLot = new Map(dated.rows.map((one) => [`${one.item}/${one.lot}`, one.expires]));
        return new Map(rows.flatMap(({ id, item, lot }) => {
            const day = byLot.get(`${item}/${canonicalStockTrackingNumber(lot)}`);
            return day ? [[id, day]] : [];
        }));
    });
    return days.size ? { fieldId: lines.numberFieldId, days } : null;
}
