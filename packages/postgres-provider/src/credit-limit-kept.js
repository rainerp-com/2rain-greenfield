import { creditLimitRules, ownAmount, } from './credit-exposure.js';
const text = (value) => value === null || value === undefined || value === '' ? null : String(value);
export async function requireAgreedWithinLimit(client, storage, catalog, write, asks) {
    for (const rule of creditLimitRules(catalog))
        for (const work of rule.works) {
            const change = write.entityId === work.entityId
                ? recordChange(work, write)
                : write.entityId === work.amount.lineEntityId
                    ? await lineChange(client, storage, work, write)
                    : null;
            if (!change)
                continue;
            const { recordId, after, entering } = change;
            const company = await write.company();
            const read = (as, id = recordId) => ownAmount(client, storage, rule, work.entityId, { id, company }, as);
            // A line between two records that both count for one customer raises
            // nothing: the old one lets go of what the new one takes.
            if (write.moved) {
                const [left, there] = [
                    await read({}, write.moved.from),
                    await read({}),
                ];
                if (left.agreed &&
                    left.customer === there.customer &&
                    left.currency === there.currency)
                    continue;
            }
            const now = await read({});
            // One that is brought back begins to count only where its stage does.
            const begins = entering === 'move' || (entering === 'back' && now.counts);
            if (!begins && !now.agreed)
                continue;
            if (begins || raises(now, await read(after)))
                await asks(rule, work.entityId, recordId, after);
        }
}
/** LINK-SET-LATER S3: what this record counts for as it is stored now. */
export async function countedWork(client, storage, catalog, record) {
    const { entityId, recordId: id, company } = record;
    const found = [];
    for (const rule of creditLimitRules(catalog))
        for (const work of rule.works)
            if (work.entityId === entityId)
                found.push({
                    rule,
                    entityId,
                    amount: await ownAmount(client, storage, rule, entityId, { id, company }, {}),
                });
    return found;
}
/**
 * LINK-SET-LATER S3: whatever link was changed, and all that followed it, is
 * written: the limit is asked once, of what stands, where the customer is
 * another one or the record counts for more than before. Never line by line on
 * the way there, and never of the old prices.
 */
export async function requireCountedWithinLimit(client, storage, catalog, record, before, asks) {
    const now = await countedWork(client, storage, catalog, record);
    for (const [at, { rule, entityId, amount }] of now.entries())
        if (amount.agreed && raises(before[at].amount, amount))
            await asks(rule, entityId, record.recordId, {});
}
/** Whether what will stand counts for more than what stands. */
function raises(now, next) {
    if (next.customer !== now.customer || next.currency !== now.currency)
        return true;
    if (now.amount !== null && next.amount !== null)
        return next.amount > now.amount;
    // Something is not filled in: each part is compared by itself.
    return [...next.rests].some(([id, rest]) => {
        const before = now.rests.get(id);
        if (before === undefined)
            return rest === null || rest > 0n;
        return rest === null ? before !== null : before === null || rest > before;
    });
}
/** A write of the record itself. */
function recordChange(work, write) {
    const { effectKind, patch, linkSet, move, recordId } = write;
    // A new record stands in the first stage, which never counts.
    if (effectKind === 'createRecordEffect' ||
        effectKind === 'archiveRecordEffect')
        return null;
    const counts = (state) => work.stateIds.includes(state);
    if (move && (!counts(move.to) || (!counts(move.from) && move.asks)))
        return null;
    const { fieldId, relationId } = work.amount;
    const customer = linkSet?.relationId === work.customerRelationId
        ? { customer: linkSet.target }
        : {};
    const currency = 'fieldId' in work.currency && Object.hasOwn(patch, work.currency.fieldId)
        ? { currency: text(patch[work.currency.fieldId]) }
        : {};
    const parts = relationId === undefined && Object.hasOwn(patch, fieldId)
        ? { parts: new Map([[recordId, text(patch[fieldId])]]) }
        : {};
    return {
        recordId,
        after: { ...customer, ...currency, ...parts },
        entering: effectKind === 'restoreRecordEffect'
            ? 'back'
            : move && !counts(move.from)
                ? 'move'
                : null,
    };
}
/** A write of one of the lines its amount is added up over. */
async function lineChange(client, storage, work, write) {
    const { fieldId, relationId } = work.amount;
    const { effectKind, patch, recordId: lineId } = write;
    const company = await write.company();
    const creating = effectKind === 'createRecordEffect';
    const written = Object.hasOwn(patch, fieldId);
    // STAGE-BILLS-1: what a line says it is decides what is owed as well.
    const markField = work.marks?.fieldId;
    const marked = markField !== undefined && Object.hasOwn(patch, markField);
    const back = effectKind === 'restoreRecordEffect';
    const gone = effectKind === 'archiveRecordEffect';
    if (!creating && !written && !marked && !back && !gone && !write.moved)
        return null;
    const stored = creating
        ? {
            parent: write.relations[relationId] ?? null,
            amount: null,
            mark: null,
        }
        : await storedLine(client, storage, work, lineId, company);
    const line = (stored && write.moved && { ...stored, parent: write.moved.to }) || stored;
    if (!line?.parent)
        return null;
    // The record is held still before its stage is read, as a kept record is: an
    // action that is agreeing it at this moment is waited for, and then the line
    // is asked by the stage that action left. The line's own row is held already
    // and the record comes next, as in every write of a line.
    await holdRecord(client, storage, work, line.parent, company);
    return {
        recordId: line.parent,
        after: {
            parts: new Map([
                [
                    lineId,
                    gone ? undefined : written ? text(patch[fieldId]) : line.amount,
                ],
            ]),
            ...(markField !== undefined && {
                marks: new Map([[lineId, marked ? text(patch[markField]) : line.mark]]),
            }),
        },
        entering: null,
    };
}
async function storedLine(client, storage, work, lineId, company) {
    const { lineEntityId, relationId, fieldId } = work.amount;
    const entity = storage.entities.find((e) => e.entityId === lineEntityId);
    const link = storage.relations.find((r) => r.relationId === relationId && r.sourceEntityId === lineEntityId).relationColumn.physicalName;
    const columnOf = (id) => entity.columns.find((c) => c.canonicalFieldId === id).physicalName;
    return (await client.query(`SELECT "${link}"::text AS parent, "${columnOf(fieldId)}"::text AS amount,
              ${work.marks ? `"${columnOf(work.marks.fieldId)}"::text` : 'NULL::text'} AS mark
         FROM north_star_module."${entity.physicalTableName}"
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND "${entity.recordIdentity.column}" = $1::uuid
          AND "${entity.legalEntity.column}" = $2::uuid`, [lineId, company])).rows[0];
}
async function holdRecord(client, storage, work, recordId, company) {
    const entity = storage.entities.find((e) => e.entityId === work.entityId);
    await client.query(`SELECT 1 FROM north_star_module."${entity.physicalTableName}"
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND "${entity.recordIdentity.column}" = $1::uuid
        AND "${entity.legalEntity.column}" = $2::uuid
      FOR SHARE`, [recordId, company]);
}
