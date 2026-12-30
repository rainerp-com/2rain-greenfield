import { MOVE_CONDITION_SENTENCES } from '../../canonical-model/src/move-condition.js';
const typeOf = (condition) => condition.kind === 'linkedHereIn'
    ? condition.sourceEntityId
    : condition.lineEntityId;
/** A catalog never changes, and most of them hold no such rule. */
const kept = new WeakMap();
/** The rules that keep records of this type so, each once. */
export function staysOf(operations, entityId) {
    const known = kept.get(operations)?.get(entityId);
    if (known)
        return known;
    const found = new Map();
    for (const { lifecycle, effect } of operations)
        if (lifecycle !== 'retired')
            for (const condition of effect.conditions ?? [])
                if ((condition.kind === 'linkedHereIn' || condition.kind === 'linesIn') &&
                    condition.stays &&
                    typeOf(condition) === entityId)
                    found.set(JSON.stringify(condition), condition);
    const rules = [...found.values()];
    const of = kept.get(operations) ?? new Map();
    kept.set(operations, of.set(entityId, rules));
    return rules;
}
/** Whether the pressed action itself takes that record out of its finished
 * stages: a step that may stay undone brings nothing about. */
function takesItOut(operations, pressed, { relationId, stays }) {
    const all = operations;
    const own = all.find((one) => one.operationId === pressed);
    return (own?.effect.linkedSteps ?? []).some((step) => {
        if (step.operationKind !== 'move' ||
            step.relationId !== relationId ||
            step.whenRefused === 'goOn')
            return false;
        const to = all.find((one) => one.operationId === step.operationId)?.effect
            .toStateId;
        return to !== undefined && !stays.stateIds.includes(to);
    });
}
const q = (name) => {
    if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
        throw new Error('stays storage name is not an identifier');
    return `"${name}"`;
};
const here = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;
const column = (of, fieldId) => {
    const found = of.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!found)
        throw new Error(`stays ${fieldId} has no storage`);
    return q(found.physicalName);
};
/** Of the rules on this type, those the record as it is stored now does not
 * meet, each with the record it hangs on. It locks nothing. */
async function outsideNow(client, storage, rules, written) {
    const found = [];
    for (const rule of rules) {
        const link = storage.relations.find((r) => r.relationId === rule.relationId &&
            r.sourceEntityId === written.entityId);
        const child = storage.entities.find((e) => e.entityId === written.entityId);
        if (!link || !child)
            throw new Error(`stays ${rule.relationId} has no storage`);
        const asks = rule.kind === 'linkedHereIn'
            ? { field: rule.sourceStateFieldId, good: rule.stateIds, when: null }
            : {
                field: rule.fieldId,
                good: rule.values,
                when: rule.whenFieldId ?? null,
            };
        const { rows } = await client.query(`SELECT ${q(link.relationColumn.physicalName)}::text AS parent
         FROM north_star_module.${q(child.physicalTableName)}
        WHERE ${here} AND ${q(child.recordIdentity.column)} = $1
          AND ${q(child.archive.archivedAtColumn)} IS NULL
          AND COALESCE(${column(child, asks.field)}::text <> ALL($2::text[]), true)
          ${asks.when ? `AND ${column(child, asks.when)} IS TRUE` : ''}`, [written.recordId, asks.good]);
        if (rows[0]?.parent)
            found.push({
                rule,
                parentEntityId: link.targetEntityId,
                parentId: rows[0].parent,
            });
    }
    return found;
}
const sameAs = (one) => (other) => one.rule === other.rule && one.parentId === other.parentId;
/**
 * What of it was outside before the write: a record that was open already when
 * its record was finished, or when the rule came, is not trapped. It can be
 * corrected, moved on and finished. Asked by the writer before it writes.
 */
export const outsideBefore = (client, storage, operations, written) => outsideNow(client, storage, staysOf(operations, written.entityId), written);
/** Null when the written record may stand; else why not, in words that name
 * no record: the person may not be allowed to read the finished one. */
export async function notWhileFinished(client, storage, operations, written, names, before = []) {
    const brought = (await outsideNow(client, storage, staysOf(operations, written.entityId), written))
        .filter((one) => !before.some(sameAs(one)))
        .filter(({ rule }) => !takesItOut(operations, written.operationId, rule))
        // Several records are locked in one order, whoever comes.
        .sort((a, b) => a.parentId < b.parentId ? -1 : a.parentId > b.parentId ? 1 : 0);
    for (const { rule, parentEntityId, parentId } of brought) {
        const parent = storage.entities.find((e) => e.entityId === parentEntityId);
        if (!parent)
            throw new Error(`stays ${rule.relationId} has no storage`);
        // An action whose own step moves that record writes it next: it takes the
        // lock it will need, so two of them never raise a shared one. A total on
        // the record took that lock before the write (ADR-0094, point 9).
        const writes = operations
            .find((one) => one.operationId === written.operationId)
            ?.effect.linkedSteps?.some((step) => step.relationId === rule.relationId);
        const finished = await client.query(`SELECT ${column(parent, rule.stays.stateFieldId)}::text AS state
         FROM north_star_module.${q(parent.physicalTableName)}
        WHERE ${here} AND ${q(parent.recordIdentity.column)} = $1
        ${writes ? 'FOR NO KEY UPDATE' : 'FOR SHARE'}`, [parentId]);
        const state = finished.rows[0]?.state;
        if (state == null || !rule.stays.stateIds.includes(state))
            continue;
        return MOVE_CONDITION_SENTENCES.staysFinished(names.type(written.entityId), names.type(parentEntityId), rule.kind === 'linkedHereIn'
            ? rule.stateIds.map((id) => names.state(rule.sourceEntityId, id))
            : rule.values.map((id) => rule.options.find((o) => o.id === id)?.label ?? id));
    }
    return null;
}
