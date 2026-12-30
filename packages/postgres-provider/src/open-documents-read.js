/**
 * The reading half of `open-document-source.ts`: one statement over every type
 * of open document this person may read. Who is kept to their own records gets
 * those documents alone, and no name of a party that is not theirs to see.
 */
import { OPEN_DOCUMENT, OPEN_DOCUMENTS_PROVIDER, } from '../../canonical-model/src/open-document-source.js';
import { NAME_KEPT } from './engine-read-common.js';
import { registerEngineSourceReader, } from './engine-source-reads.js';
import { LineStockStorage } from './line-stock-guard.js';
import { dueStorage } from './meter-readings.js';
import { ownRecordsCondition } from './module-runtime-interpreter.js';
const COLUMNS = {
    record: OPEN_DOCUMENT.record,
    title: OPEN_DOCUMENT.title,
    number: OPEN_DOCUMENT.number,
    type: OPEN_DOCUMENT.type,
    what: OPEN_DOCUMENT.what,
    party: OPEN_DOCUMENT.party,
    party_name: OPEN_DOCUMENT.partyName,
    dated: OPEN_DOCUMENT.date,
    due: OPEN_DOCUMENT.due,
    late: OPEN_DOCUMENT.late,
    total: OPEN_DOCUMENT.total,
    balance: OPEN_DOCUMENT.left,
    currency: OPEN_DOCUMENT.currency,
};
export function openDocumentStatement({ storage, own, hidden }, one, values, only, 
/** The party's own address, where the caller lists it. */
addressFieldId) {
    const bind = (value) => `$${String(values.push(value))}`;
    const at = dueStorage(storage, one.entityId);
    const entities = new LineStockStorage(storage);
    // A party may belong to every company; its table is found as any other.
    const party = storage.entities.find(({ entityId }) => entityId === one.partyEntityId);
    const partyId = `p.${entities.id(party)}`;
    const kept = (queryId, alias) => (own.get(queryId) ?? [])
        .map((plan) => ` AND ${ownRecordsCondition(storage, plan, values, alias)}`)
        .join('');
    const link = `r.${at.column(one.partyRelationId)}`;
    const column = (fieldId, as) => fieldId === null ? `NULL::${as}` : `r.${at.column(fieldId)}::${as}`;
    const name = (fieldId, sql) => fieldId === null || hidden.has(fieldId) ? 'NULL::text' : sql();
    /** What stands on the party: kept from this person it says so, and never
     * reads as if there were none (ruling 36). */
    const ofParty = (fieldId, sql) => `CASE WHEN ${link} IS NULL THEN NULL WHEN ${hidden.has(fieldId) ? 'true' : `${partyId} IS NULL`} THEN '${NAME_KEPT}' ELSE ${sql} END`;
    const due = column(one.dueFieldId, 'date');
    return `SELECT r.${at.id}::text AS row_id, r.${entities.revision(entities.entity(one.entityId))}::text AS version,
       ${bind(one.entityId)}::text || ' ' || r.${at.id}::text AS record,
       coalesce(nullif(${name(one.nameFieldId, () => column(one.nameFieldId, 'text'))}, ''), ${column(one.numberFieldId, 'text')}) AS title,
       ${column(one.numberFieldId, 'text')} AS number, ${bind(one.entityId)}::text AS type, ${bind(one.what)}::text AS what,
       CASE WHEN ${partyId} IS NULL THEN NULL ELSE ${bind(one.partyEntityId)}::text || ' ' || ${partyId}::text END AS party,
       ${ofParty(one.partyNameFieldId, `p.${entities.column(party, one.partyNameFieldId)}::text`)} AS party_name,
       ${column(one.dateFieldId, 'date')} AS dated, ${due} AS due,
       CASE WHEN ${due} IS NULL THEN NULL ELSE $2::date - ${due} END AS late,
       ${column(one.totalFieldId, 'numeric')} AS total, ${column(one.balanceFieldId, 'numeric')} AS balance,
       ${column(one.currencyFieldId, 'text')} AS currency${addressFieldId === undefined
        ? ''
        : `, ${addressFieldId === null ? 'NULL::text' : ofParty(addressFieldId, `nullif(p.${entities.column(party, addressFieldId)}::text, '')`)} AS address`}
  FROM ${at.table} r
  LEFT JOIN ${entities.table(party)} p
    ON p.tenant_id = r.tenant_id AND p.environment_id = r.environment_id
   ${party.legalEntity ? `AND p.${entities.company(party)} = r.legal_entity_id` : ''}
   AND ${partyId} = ${link}${kept(one.partyListQueryId, 'p')}
 WHERE ${at.live('r')} AND ${column(one.stateFieldId, 'text')} = ANY(${bind(one.openStateIds)}::text[])
   AND r.${at.column(one.balanceFieldId)} > 0${kept(one.listQueryId, 'r')}${only
        ? ` AND ${only.column === 'document' ? `r.${at.id}` : link}::text = ANY(${only.ids}::text[])`
        : ''}`;
}
registerEngineSourceReader({
    provider: OPEN_DOCUMENTS_PROVIDER,
    source: (at, _sourceId, partIds, only) => {
        const { company, day } = at.companies[0];
        const values = [company, day];
        const wanted = only?.rowIds ?? only?.by?.values.map((one) => one.split(' ').at(-1));
        const narrowed = wanted
            ? {
                column: only?.by?.columnId === OPEN_DOCUMENT.party
                    ? 'party'
                    : 'document',
                ids: `$${String(values.push(wanted))}`,
            }
            : null;
        const types = (at.view.engines?.openDocuments ?? []).filter(({ partId }) => partIds.includes(partId));
        return Promise.resolve(types.length
            ? {
                kind: 'statement',
                text: types
                    .map((one) => openDocumentStatement(at, one, values, narrowed))
                    .join('\nUNION ALL\n'),
                values,
                columns: COLUMNS,
                versioned: true,
            }
            : { kind: 'rows', rows: [] });
    },
});
