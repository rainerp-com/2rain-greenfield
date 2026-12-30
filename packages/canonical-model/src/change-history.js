import { z } from 'zod';
import { active, rows, stateFieldIdOf, target } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';
/**
 * HISTORY-1: the record types whose page lists its changes: who changed what,
 * when, from which value to which. Nothing is stored for it: every accepted
 * change has left its change document since the platform's first release. A
 * type that is not named here compiles to the bytes it had.
 */
/** A lower runtime does not know the key and would show no list. */
export const CHANGE_HISTORY_OPERATION_READER = 225;
export const MAX_CHANGE_HISTORIES = 128;
export const changeHistorySchemas = (id) => ({
    changeHistories: z
        .array(z.strictObject({ entityId: id }))
        .min(1)
        .max(MAX_CHANGE_HISTORIES)
        .refine((all) => new Set(all.map((one) => one.entityId)).size === all.length, 'changeHistories: one entry per record type')
        .optional(),
});
export const changeHistoriesOf = (def) => rows(def, 'changeHistories').map((row) => String(row.entityId));
export const declaresChangeHistory = (def) => changeHistoriesOf(def).length > 0;
const COMPARED = {
    integerFieldType: 'number',
    exactDecimalFieldType: 'number',
    moneyFieldType: 'number',
    quantityFieldType: 'number',
    dateFieldType: 'moment',
    timeFieldType: 'moment',
    dateTimeFieldType: 'moment',
};
function typeOf(def, entityId) {
    const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
    const read = recordReadQuery({ operations: rows(def, 'operations'), queries: rows(def, 'queries') }, entityId);
    if (!active(entity) || !read)
        return null;
    const machine = rows(def, 'stateMachines').find((m) => active(m) && target(m.entity) === entityId);
    const stateFieldId = machine ? stateFieldIdOf(machine) : null;
    const states = rows(machine, 'states').map((state) => ({
        id: String(state.stateId),
        label: String(state.label),
    }));
    const fields = new Map();
    for (const field of rows(def, 'fields')) {
        if (target(field.entity) !== entityId)
            continue;
        const options = rows(field.fieldType, 'options');
        const compare = COMPARED[String(field.fieldType?.kind)];
        fields.set(String(field.fieldId), {
            id: String(field.fieldId),
            label: String(field.label),
            ...(compare && { compare }),
            ...(options.length && {
                options: options.map((option) => ({
                    id: String(option.optionId),
                    label: String(option.label),
                })),
            }),
        });
    }
    if (stateFieldId !== null)
        fields.set(stateFieldId, {
            id: stateFieldId,
            label: fields.get(stateFieldId)?.label ?? 'State',
            options: states,
        });
    for (const relation of rows(def, 'relations'))
        if (target(relation.sourceEntity) === entityId &&
            relation.ownership !== 'parentScopedChild') {
            const to = target(relation.targetEntity);
            fields.set(String(relation.relationId), {
                id: String(relation.relationId),
                label: linkLabel(def, String(relation.relationId), to),
                target: to,
            });
        }
    const parents = rows(def, 'relations')
        .filter((r) => target(r.sourceEntity) === entityId &&
        r.ownership === 'parentScopedChild')
        .map((r) => String(r.relationId))
        .sort();
    return {
        entityId,
        label: String(entity.label),
        readQueryId: String(read.queryId),
        permissionId: target(read.permission),
        fields: [...fields.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
        stateFieldId,
        ...(parents.length && { parents }),
    };
}
/** The name a form gives the link; without one, the type it names. */
function linkLabel(def, relationId, to) {
    const named = (value) => {
        if (Array.isArray(value)) {
            for (const entry of value) {
                const found = named(entry);
                if (found)
                    return found;
            }
            return undefined;
        }
        if (typeof value !== 'object' || value === null)
            return undefined;
        const row = value;
        if (typeof row.label === 'string' &&
            [row.field, row.fieldId, row.relation, row.relationId].some((at) => at === relationId || target(at) === relationId))
            return row.label;
        return named(Object.values(row));
    };
    return (named(rows(def, 'surfaces')) ??
        String(rows(def, 'entities').find((e) => e.entityId === to)?.label ?? 'Link'));
}
const isLine = (def, entityId) => rows(def, 'relations').some((r) => active(r) &&
    r.ownership === 'parentScopedChild' &&
    target(r.sourceEntity) === entityId);
/** A record type with a page of its own that one plain read answers. */
export function canShowChanges(def, entityId) {
    return (!isLine(def, entityId) &&
        typeOf(def, entityId) !== null &&
        rows(def, 'surfaces').some((surface) => active(surface) &&
            surface.surfaceRole === 'record' &&
            surface.archetype === 'record' &&
            rows(def, 'queries').some((query) => query.queryId === target(surface.dataSource) &&
                target(query.sourceEntity) === entityId)));
}
/** What does not hold together, in words, or null. */
export function changeHistoryProblem(def) {
    for (const entityId of changeHistoriesOf(def))
        if (!canShowChanges(def, entityId))
            return {
                entityId,
                message: 'Changes can be listed on a record type that is in use and has a page of its own; the changes of lines stand on the record they belong to.',
            };
    return null;
}
export const bindChangeHistories = (def) => bindHistoryTypes(def, changeHistoriesOf(def));
/**
 * LINK-SET-LATER S3: the same reading of a type for what a change of its link
 * will do, whether or not its changes are listed on its page.
 */
export const bindLinkChangeTypes = (def, entityIds) => bindHistoryTypes(def, [...new Set(entityIds)]
    .filter((entityId) => typeOf(def, entityId) !== null)
    .sort());
export const linkChangeTypeOf = (surfacePayload, entityId) => surfacePayload?.linkChangeTypes?.find((one) => one.entityId === entityId);
function bindHistoryTypes(def, entityIds) {
    return entityIds.map((entityId) => ({
        ...typeOf(def, entityId),
        lines: rows(def, 'relations')
            .filter((r) => active(r) &&
            r.ownership === 'parentScopedChild' &&
            target(r.targetEntity) === entityId)
            .flatMap((r) => {
            const line = typeOf(def, target(r.sourceEntity));
            return line ? [{ ...line, relationId: String(r.relationId) }] : [];
        })
            .sort((a, b) => (a.entityId < b.entityId ? -1 : 1)),
    }));
}
/** The declaration of one type in a pinned surface payload. */
export const changeHistoryOf = (surfacePayload, entityId) => surfacePayload?.changeHistories?.find((one) => one.entityId === entityId);
