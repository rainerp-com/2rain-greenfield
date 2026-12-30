import { typePartId } from '../../canonical-model/src/engine-listed-types.js';
import { NAME_KEPT } from './engine-read-common.js';
import { dueStorage } from './meter-readings.js';
import { ownRecordsCondition } from './module-runtime-interpreter.js';
/** The records an engine was asked for, or null for all of them. */
export const recordsAsked = (only) => only?.by?.values.map((one) => one.split(' ').at(-1)) ?? null;
/**
 * The parts of a source this person may read. `values` holds the company first;
 * what a part binds is added to it.
 */
export function typedRecords({ view, storage, own, hidden }, sourceId, partIds, provider, values, 
/** Fields of `nameFieldIds` that are no name. */
others = new Set()) {
    const source = view.engines?.sources.find((one) => one.sourceId === sourceId);
    return (source?.parts ?? []).flatMap(({ partId, rests }) => {
        if (!partIds.includes(partId))
            return [];
        const entityId = storage.entities.find((one) => typePartId(provider, one.entityId) === partId)?.entityId;
        if (entityId === undefined)
            return [];
        const at = dueStorage(storage, entityId);
        const names = (rests.nameFieldIds ?? []).filter((id) => !others.has(id));
        const said = names.filter((id) => !hidden.has(id));
        const called = [
            ...said.map((id) => `nullif(r.${at.column(id)}::text, '')`),
            // What is kept is said to be kept, never left empty.
            ...(said.length < names.length ? [`'${NAME_KEPT}'`] : []),
        ];
        const where = [
            'r.tenant_id = north_star_internal.trusted_tenant_id()',
            'r.environment_id = north_star_internal.trusted_environment_id()',
            'r.legal_entity_id = $1::uuid',
            ...(own.get(rests.queryIds[0]) ?? []).map((plan) => ownRecordsCondition(storage, plan, values, 'r')),
        ].join(' AND ');
        return [
            {
                entityId,
                rests,
                at,
                title: called.length ? `COALESCE(${called.join(', ')})` : 'NULL::text',
                from: `${at.table} r`,
                where,
                live: `r.${at.archived} IS NULL`,
            },
        ];
    });
}
/** A text of ours as SQL; none of them comes from a person. */
export const sqlText = (value) => `'${value.replaceAll("'", "''")}'`;
/** SQL of a choice: the option that goes with each value. */
export const sqlOptions = (of, options) => `CASE ${of} ${Object.entries(options)
    .map(([value, option]) => `WHEN ${sqlText(value)} THEN ${sqlText(option)}`)
    .join(' ')} END`;
