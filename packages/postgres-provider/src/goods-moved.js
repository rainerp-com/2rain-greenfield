import { goodsSourceOf } from '../../canonical-model/src/goods-source.js';
import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { documentStockBinding, readDocumentStock } from './document-stock.js';
import { exactQuantity } from './exact-quantity.js';
import { quotedIdentifier as identifier, recordTable } from './record-table.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { generationsOf, } from './step-locks.js';
import { givingHosts, waitingHosts } from './waiting-stock.js';
/** Where the paper does not say how much: whoever waits is locked. */
const ALL_OF_THEM = exactQuantity('1000000000');
export async function goodsMoved({ client, storage, view, context, company, under }, steps) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const moved = [];
    for (const { compiled, reviewed } of steps) {
        if (compiled.acts !== 'moveGoods')
            continue;
        const operation = catalog.find(({ operationId }) => operationId === compiled.operationId);
        if (operation?.effect.kind !== 'registeredCapabilityEffect')
            continue;
        const effect = operation.documentPosting?.effect;
        const leaves = effect === 'sendBack';
        if (compiled.madeBy === undefined) {
            // What refuses it is said by its own step, in its own words.
            const image = await under(() => readDocumentStock(client, context, documentStockBinding(storage, operation), company, reviewed.targetRecordId, false)).catch((error) => {
                if (error instanceof InventoryPostingError)
                    return null;
                throw error;
            });
            moved.push(...(image?.lines ?? []).map((line) => ({
                item: line.itemId,
                location: line.locationId,
                quantity: exactQuantity(line.quantity),
                leaves,
            })));
            continue;
        }
        const source = goodsSourceOf({
            operations: catalog,
            documentGenerations: generationsOf(view),
            sourceOf: (id) => storage.relations.find(({ relationId }) => relationId === id)
                ?.sourceEntityId,
        }, steps.map((one) => one.compiled), compiled);
        const from = steps.find((one) => one.compiled.stepId === source?.makerStepId)?.reviewed.targetRecordId;
        const parent = storage.relations.find(({ relationId }) => relationId === source?.linesRelationId);
        const lines = storage.entities.find(({ entityId }) => entityId === parent?.sourceEntityId);
        const header = storage.entities.find(({ entityId }) => entityId === parent?.targetEntityId);
        if (!source || !from || !parent || !lines || !header)
            throw new Error('The goods of this list come from nowhere');
        const column = ({ relationId, on }) => `${on === 'line' ? 'l' : 'h'}.${identifier(storage.relations.find((one) => one.relationId === relationId)
            .relationColumn.physicalName)}::text`;
        const quantity = lines.columns.find(({ canonicalFieldId }) => canonicalFieldId === source.quantityFieldId)?.physicalName;
        const { rows } = await under(() => client.query(`SELECT ${column(source.item)} AS item, ${column(source.place)} AS location,
                ${quantity ? `l.${identifier(quantity)}::text` : 'NULL'} AS quantity
           FROM ${recordTable(lines)} l JOIN ${recordTable(header)} h
             ON (h.tenant_id,h.environment_id,h.record_id)=(l.tenant_id,l.environment_id,l.${identifier(parent.relationColumn.physicalName)})
          WHERE l.tenant_id=$1 AND l.environment_id=$2 AND h.record_id=$3 AND l.archived_at IS NULL`, [context.tenantId, context.environmentId, from]));
        for (const row of rows)
            if (row.item && row.location)
                moved.push({
                    item: row.item,
                    location: row.location,
                    quantity: row.quantity ? exactQuantity(row.quantity) : ALL_OF_THEM,
                    leaves,
                });
    }
    return moved;
}
export const goodsIdentities = ({ tenantId, environmentId }, company, goods) => goods.map(({ item, location }) => ({
    tenantId,
    environmentId,
    legalEntityId: company,
    itemId: item,
    locationId: location,
}));
/** Whose lines wait for what comes in, and whose holds give way to what goes:
 * the posting locks them behind the books, so the list does before the plan. */
export async function goodsHosts({ client, storage, view, context, company }, goods) {
    const comes = goods.filter(({ leaves }) => !leaves);
    const goes = goods.filter(({ leaves }) => leaves);
    return [
        ...(comes.length
            ? await waitingHosts({ client, target: storage, view, scope: context, company }, comes)
            : []),
        ...(goes.length
            ? await givingHosts({
                client,
                target: storage,
                catalog: view.projections.operation.payload,
                scope: context,
                company,
            }, goes)
            : []),
    ];
}
