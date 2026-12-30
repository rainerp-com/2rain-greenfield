import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { storageOf } from './charge-so-far.js';
import { fulfillmentColumn, fulfillmentTable, quoteFulfillmentIdentifier as q, } from './fulfillment.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { mayReadMovements, moduleRead } from './stock-numbers-read.js';
/** One page reads this many movements of a number in one company. */
export const TRACE_LIMIT = 500;
const DOCUMENTS = {
    goodsReceipt: 'goods_receipt',
    shipment: 'shipment',
    stockCount: 'stock_count',
};
/** What happened, in the words of the person who did it. */
function whatHappened(role, delta, source) {
    const out = delta.startsWith('-');
    const kind = role.split('_').slice(-1)[0];
    if (role.endsWith('supplier_return'))
        return 'Sent back to the supplier';
    if (kind === 'receipt')
        return out ? 'Receipt corrected' : 'Received from the supplier';
    if (kind === 'shipment')
        return out ? 'Shipped' : 'Shipment came back';
    if (kind === 'transfer')
        return out ? 'Moved out' : 'Moved in';
    if (kind === 'count')
        return 'Counted';
    if (kind === 'issue')
        return 'Taken from stock';
    if (kind === 'return')
        return 'Put back in stock';
    if (kind === 'receive')
        return 'Received into stock';
    if (kind === 'correction')
        return source === 'stockCount' ? 'Count corrected' : 'Corrected';
    return out ? 'Taken out by an adjustment' : 'Added by an adjustment';
}
export function stockNumberTraceRead(pool, queries) {
    return async (view, asked) => {
        const number = canonicalStockTrackingNumber(asked.number);
        const storage = await storageOf(pool, view);
        const movement = storage.entities.find((e) => e.factStorage);
        const column = movement?.columns.find((c) => c.canonicalFieldId?.endsWith(':field.inventory_movement_tracking_number'))?.physicalName;
        const found = [];
        const withheld = [];
        let more = false;
        if (!movement || !column || !number)
            return { found, withheld, more };
        for (const company of asked.companies) {
            if (!(await mayReadMovements(queries, view, storage, company))) {
                withheld.push(company);
                continue;
            }
            const read = await moduleRead(pool, view, async (client) => {
                const rows = await movementsOf(client, movement, column, {
                    company,
                    number,
                    itemId: asked.itemId,
                });
                const documents = await documentsOf(client, storage, rows);
                const links = new Map();
                for (const document of new Map([...documents.values()].map((d) => [key(d), d])).values())
                    links.set(key(document), await linksOf(client, storage, document, company));
                return { rows, documents, links };
            });
            if (read.rows.length > TRACE_LIMIT)
                more = true;
            const rows = read.rows.slice(0, TRACE_LIMIT);
            const name = labeller(queries, view, company);
            const ns = movement.entityId.split(':')[0];
            for (const itemId of new Set(rows.map((r) => r.item))) {
                const mine = rows.filter((r) => r.item === itemId);
                const movements = [];
                const held = new Map();
                for (const row of mine) {
                    const document = read.documents.get(row.id) ?? null;
                    const link = document && read.links.get(key(document));
                    const place = (await name({
                        entityId: `${ns}:entity.location`,
                        recordId: row.location,
                    })).label;
                    // By the place itself: two places a reader may not open share words.
                    held.set(row.location, {
                        place,
                        quantity: (held.get(row.location)?.quantity ?? 0n) + scaled(row.quantity),
                    });
                    movements.push({
                        day: row.day,
                        what: whatHappened(row.role, row.quantity, row.source_type),
                        quantity: row.quantity,
                        place,
                        document: document && (await name(document)),
                        about: link?.about ? await name(link.about) : null,
                        party: link?.party ? await name(link.party) : null,
                    });
                }
                found.push({
                    company,
                    item: await name({
                        entityId: `${ns}:entity.item`,
                        recordId: itemId,
                    }),
                    number,
                    movements,
                    onHand: [...held.values()]
                        .filter(({ quantity }) => quantity !== 0n)
                        .map(({ place, quantity }) => ({
                        place,
                        quantity: text(quantity),
                    })),
                });
            }
        }
        return { found, withheld, more };
    };
}
const key = (record) => `${record.entityId}|${record.recordId}`;
function labeller(queries, view, company) {
    const read = new Map();
    return (record) => {
        const known = read.get(key(record));
        if (known)
            return known;
        const label = readRecordLabels(queries, view, record.entityId, [record.recordId], company, true).then((labels) => {
            const text = labels.get(record.recordId) ?? UNOPENABLE_RECORD;
            return { ...record, label: text, open: text !== UNOPENABLE_RECORD };
        });
        read.set(key(record), label);
        return label;
    };
}
async function movementsOf(client, movement, column, where) {
    const m = (name) => q(fulfillmentColumn(movement, `inventory_movement_${name}`));
    const { rows } = await client.query(`SELECT record_id::text AS id, ${m('item_id')}::text AS item, ${m('location_id')}::text AS location,
            trim_scale(${m('quantity_delta')})::text AS quantity,
            north_star_internal.inventory_business_period(tenant_id, ${m('effective_at')})::text AS day,
            ${m('recorded_at')} AS recorded, ${m('posting_role')}::text AS role,
            ${m('source_type')}::text AS source_type, ${m('source_id')}::text AS source_id
       FROM ${fulfillmentTable(movement)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${q(movement.legalEntity.column)} = $1::uuid
        AND ${q(column)} = $2
        AND ($3::text IS NULL OR ${m('item_id')}::text = $3)
        AND archived_at IS NULL
      ORDER BY ${m('effective_at')}, ${m('recorded_at')}, ${m('quantity_delta')}, record_id
      LIMIT ${String(TRACE_LIMIT + 1)}`, [where.company, where.number, where.itemId]);
    return rows;
}
/** The record a person knows each movement by. */
async function documentsOf(client, storage, rows) {
    const documents = new Map();
    const ns = storage.entities[0].entityId.split(':')[0];
    const built = rows.filter((row) => row.source_type === 'documentStock');
    for (const row of rows)
        if (row.source_type !== 'documentStock')
            documents.set(row.id, {
                entityId: `${ns}:entity.${DOCUMENTS[row.source_type] ?? 'inventory_transaction'}`,
                recordId: row.source_id,
            });
    const headers = [
        ...new Set((storage.documentStock?.operations ?? []).map((operation) => operation.block.header.entity)),
    ];
    if (!built.length || !headers.length)
        return documents;
    // An owner's document is named by the change its posting recorded, in the
    // same transaction and at the same instant as the movement.
    const { rows: posted } = await client.query(`SELECT i.metadata#>>'{transactionId,value}' AS transaction, d.record_type AS entity, d.record_id::text AS record
       FROM platform.trust_business_change_documents d
       JOIN platform.trust_action_invocations i USING (tenant_id, environment_id, invocation_id)
      WHERE d.tenant_id = north_star_internal.trusted_tenant_id()
        AND d.environment_id = north_star_internal.trusted_environment_id()
        AND d.record_type = ANY($1::text[]) AND d.recorded_at = ANY($2::timestamptz[])
        AND i.metadata#>>'{transactionId,value}' = ANY($3::text[])`, [
        headers,
        [...new Set(built.map((row) => row.recorded.toISOString()))],
        [...new Set(built.map((row) => row.source_id))],
    ]);
    for (const row of built) {
        const source = posted.find((p) => p.transaction === row.source_id);
        if (source)
            documents.set(row.id, {
                entityId: source.entity,
                recordId: source.record,
            });
    }
    return documents;
}
/** A document's own party, or that of the record it belongs to. */
async function linksOf(client, storage, document, company) {
    const own = await targetsOf(client, storage, document, company);
    const about = own.about[0] ?? null;
    if (own.party || !about)
        return { about, party: own.party };
    return {
        about,
        party: (await targetsOf(client, storage, about, company)).party,
    };
}
/** The records one stored record names: a party, and what it belongs to. */
async function targetsOf(client, storage, record, company) {
    const entity = storage.entities.find((e) => e.entityId === record.entityId);
    if (!entity)
        return { party: null, about: [] };
    const ns = entity.entityId.split(':')[0];
    const party = `${ns}:entity.party`;
    // Item, place, company and a record of the same kind say nothing about whom
    // or what the document is for.
    const plain = new Set([
        ...['item', 'location', 'legal_entity', 'inventory_transaction'].map((local) => `${ns}:entity.${local}`),
        entity.entityId,
    ]);
    const named = [
        ...storage.relations
            .filter((r) => r.sourceEntityId === entity.entityId && !plain.has(r.targetEntityId))
            .map((r) => ({
            column: r.relationColumn.physicalName,
            entityId: r.targetEntityId,
        })),
        // The supplied orders name their supplier or customer in a field.
        ...entity.columns
            .filter((c) => /_(?:supplier|customer)_party_id$/u.test(c.canonicalFieldId ?? ''))
            .map((c) => ({ column: c.physicalName, entityId: party })),
    ];
    if (!named.length)
        return { party: null, about: [] };
    const { rows } = await client.query(`SELECT ${named.map((n, index) => `${q(n.column)}::text AS "c${String(index)}"`).join(', ')}
       FROM ${fulfillmentTable(entity)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${q(entity.recordIdentity.column)} = $1::uuid
        ${entity.legalEntity ? `AND ${q(entity.legalEntity.column)} = $2::uuid` : 'AND $2::text IS NOT NULL'}`, [record.recordId, company]);
    const targets = named.flatMap(({ entityId }, index) => {
        const recordId = rows[0]?.[`c${String(index)}`];
        return recordId ? [{ entityId, recordId }] : [];
    });
    return {
        party: targets.find((t) => t.entityId === party) ?? null,
        about: targets.filter((t) => t.entityId !== party),
    };
}
function scaled(value) {
    const negative = value.startsWith('-');
    const [whole, fraction = ''] = value.replace('-', '').split('.');
    const units = BigInt(whole + fraction.padEnd(18, '0'));
    return negative ? -units : units;
}
function text(value) {
    const digits = (value < 0n ? -value : value).toString().padStart(19, '0');
    const fraction = digits.slice(-18).replace(/0+$/u, '');
    return `${value < 0n ? '-' : ''}${digits.slice(0, -18)}${fraction ? `.${fraction}` : ''}`;
}
