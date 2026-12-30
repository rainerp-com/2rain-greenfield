import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { fulfillmentTable, quoteFulfillmentIdentifier as identifier, } from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
/** Bill lines read, newest bill first; `complete` says when there are more. */
const MAXIMUM_LINES = 2000;
/** The Issue of the document type a button bills onto. */
export const issueOf = (operationPayload, documentEntityId) => parsePinnedOperationCatalog(operationPayload)
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .filter(isOpenItemIssue)
    .find((binding) => binding.item.entityId === documentEntityId);
/**
 * BILL-TAKEN-1: bills of the button's own type that a person typed lines on,
 * for the record's customer, company and currency, and not void. A typed line
 * names no slip, so nothing in the database can refuse billing the same goods
 * again: a person is told to look. A bill that names another record of this
 * type is left out; one that names this record is `linked`. Read as stored,
 * so only for a person who may read the bill type.
 */
export async function handTypedBills(client, storage, issue, bill, sourceEntityId, sourceId, company) {
    const { item } = issue;
    const missing = (id) => {
        throw new Error(`hand-typed bills: storage is missing ${id}`);
    };
    const entity = (id) => {
        const found = storage.entities.find((e) => e.entityId === id);
        return found?.legalEntity ? found : missing(id);
    };
    const source = entity(sourceEntityId);
    const header = entity(item.entityId);
    const lines = entity(item.lines?.entityId ?? item.entityId);
    const column = (of, id) => identifier(of.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
        of.derivedStateFields.find((d) => d.fieldId === id)?.physicalName ??
        storage.relations.find((r) => r.relationId === id && r.sourceEntityId === of.entityId)?.relationColumn.physicalName ??
        missing(id));
    const links = storage.relations
        .filter((r) => r.sourceEntityId === item.entityId &&
        r.targetEntityId === sourceEntityId)
        .map((r) => `h.${identifier(r.relationColumn.physicalName)}`);
    const same = links.map((link) => `coalesce(${link} = s.record_id, false)`);
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT h.record_id::text AS bill, h.${column(header, item.numberFieldId)}::text AS number,
              ${same.join(' OR ') || 'false'} AS linked, l.record_id::text AS line,
              round(coalesce(l.${column(lines, item.lines.amountFieldId)}, 0) * 100)::text AS cents
         FROM ${fulfillmentTable(source)} s
         JOIN ${fulfillmentTable(header)} h
           ON (h.tenant_id, h.environment_id) = (s.tenant_id, s.environment_id)
          AND h.${identifier(header.legalEntity.column)} = s.${identifier(source.legalEntity.column)}
          AND h.${column(header, item.counterpartyRelationId)} = s.${column(source, bill.counterpartyRelationId)}
          AND h.${column(header, item.currencyFieldId)}::text = ${'code' in bill.currency ? '$5::text' : `s.${column(source, bill.currency.fieldId)}::text AND $5::text IS NULL`}
         JOIN ${fulfillmentTable(lines)} l
           ON (l.tenant_id, l.environment_id) = (h.tenant_id, h.environment_id)
          AND l.${column(lines, item.lines.relationId)} = h.record_id
        WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
          AND s.record_id = $1 AND s.${identifier(source.legalEntity.column)} = $2::uuid
          AND h.archived_at IS NULL AND l.archived_at IS NULL
          AND h.${column(header, item.stateFieldId)}::text <> $3
          ${links.length ? `AND (${same.join(' OR ')} OR (${links.map((link) => `${link} IS NULL`).join(' AND ')}))` : ''}
        ORDER BY 2 DESC NULLS FIRST, 1, 4 LIMIT $4`, [
        sourceId,
        company,
        item.states.void,
        MAXIMUM_LINES + 1,
        'code' in bill.currency ? bill.currency.code : null,
    ]));
    const complete = rows.length <= MAXIMUM_LINES;
    const read = rows.slice(0, MAXIMUM_LINES);
    if (!read.length)
        return { bills: [], complete };
    // What a button, a plan or time drafted has a live supplied row.
    const supplied = new Set((await client.query(`SELECT f.line_id::text AS line FROM unnest($1::uuid[]) b(id)
          CROSS JOIN LATERAL platform.open_item_supplied_fences(b.id) f`, [[...new Set(read.map((row) => row.bill))]])).rows.map((row) => row.line));
    const bills = new Map();
    for (const row of read) {
        if (supplied.has(row.line))
            continue;
        bills.set(row.bill, {
            number: row.number || null,
            linked: row.linked,
            cents: (bills.get(row.bill)?.cents ?? 0n) + BigInt(row.cents),
        });
    }
    return { bills: [...bills.values()], complete };
}
