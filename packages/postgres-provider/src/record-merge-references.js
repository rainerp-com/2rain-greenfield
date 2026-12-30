import { FINISHED_DOCUMENT_STATES } from './finished-documents.js';
import { columnOf, holdsMoney, owedTerms, quoted, tableOf, } from './record-merge-owed.js';
/** Each record once, with every reason found for it. */
export function eachOnce(open) {
    const found = new Map();
    for (const one of open) {
        const key = one.entityId + '/' + one.recordId;
        const known = found.get(key);
        const why = [...(known?.why ?? [])];
        for (const reason of one.why ?? [])
            if (!why.some((w) => w.kind === reason.kind &&
                // Every due rule and meter that counts on it is named.
                (w.kind !== 'due' || w.say === reason.say)))
                why.push(reason);
        found.set(key, { ...one, ...(why.length && { why }) });
    }
    return [...found.values()];
}
const local = (entityId) => entityId.split(':entity.')[1] ?? '';
/** How a stored row of this type says it is finished; null when it cannot. */
export function finishOf(release, entity) {
    const definition = release.definition;
    const machine = definition.stateMachines.find((m) => m.lifecycle === 'active' && m.entity.targetId === entity.entityId);
    const builtIn = FINISHED_DOCUMENT_STATES[local(entity.entityId)];
    if (machine) {
        const column = columnOf(release.storage, entity, machine.stateField.fieldId);
        if (!column)
            return null;
        const item = definition.openItems?.find((one) => one.entityId === entity.entityId);
        const balance = item && columnOf(release.storage, entity, item.balanceFieldId);
        return {
            column,
            // An amounts-owed type whose balance cannot be read is never finished,
            // and money held for somebody is owed until its document is void.
            states: item && !balance
                ? []
                : item && holdsMoney(release, entity.entityId)
                    ? [item.states.void]
                    : machine.states
                        .filter((state) => state.terminal ||
                        builtIn?.some((end) => state.stateId.endsWith('_' + end)))
                        .map((state) => state.stateId),
            ...(item && balance
                ? { balance: { column: balance, voided: item.states.void } }
                : {}),
        };
    }
    if (!builtIn)
        return null;
    const field = entity.columns.find((c) => c.canonicalFieldId.endsWith(':field.' + local(entity.entityId) + '_state'));
    return field
        ? {
            column: field.physicalName,
            states: field.fieldContract.enumOptionIds.filter((id) => builtIn.some((end) => id.endsWith('_state_' + end))),
        }
        : null;
}
/** Figures and facts no operation touches: no person can finish them. */
function writtenByTheProduct(release, entity) {
    return !release.definition.operations.some(({ effect }) => 'entity' in effect && effect.entity.targetId === entity.entityId);
}
/** The record's own lines, aliases and addresses, at any depth. */
function childrenOf(storage, entityId) {
    return storage.relations.flatMap((r) => {
        const entity = r.ownership === 'parentScopedChild' && r.targetEntityId === entityId
            ? storage.entities.find((e) => e.entityId === r.sourceEntityId)
            : undefined;
        return entity ? [{ entity, column: r.relationColumn.physicalName }] : [];
    });
}
function familyOf(storage, entityId) {
    const types = new Set([entityId]);
    for (const type of types)
        for (const child of childrenOf(storage, type))
            types.add(child.entity.entityId);
    return types;
}
/** Every column of `entity` that can hold the id of a record of `targets`. */
export function namingColumns(storage, entity, targets) {
    const links = storage.relations.filter((r) => r.sourceEntityId === entity.entityId);
    const linked = new Set(links.map((l) => l.relationColumn.physicalName));
    return [
        // The duplicate's own lines, aliases and addresses stay with it.
        ...links
            .filter((l) => targets.has(l.targetEntityId) && l.ownership !== 'parentScopedChild')
            .map((l) => ({
            name: l.relationColumn.physicalName,
            uuid: l.relationColumn.postgresqlType === 'uuid',
        })),
        ...entity.columns
            .filter((column) => {
            if (column.fieldContract.fieldKind !== 'textFieldType' ||
                linked.has(column.physicalName))
                return false;
            const width = /^varchar\((\d+)\)$/u.exec(column.postgresqlType);
            return !width || Number(width[1]) >= 36;
        })
            .map((column) => ({
            name: column.physicalName,
            uuid: column.postgresqlType === 'uuid',
        })),
    ];
}
/** True when the row's stage says it is finished. */
function finishedSql(finish, alias, bind) {
    const at = (column) => alias + '.' + quoted(column);
    return [
        at(finish.column) + '::text = ANY(' + bind(finish.states) + '::text[])',
        ...(finish.balance
            ? [
                '(' +
                    at(finish.balance.column) +
                    ' = 0 OR ' +
                    at(finish.column) +
                    '::text = ' +
                    bind(finish.balance.voided) +
                    '::text)',
            ]
            : []),
    ].join(' AND ');
}
export function parentOf(storage, entity) {
    const link = storage.relations.find((r) => r.sourceEntityId === entity.entityId &&
        r.ownership === 'parentScopedChild');
    const parent = link && storage.entities.find((e) => e.entityId === link.targetEntityId);
    return link && parent ? { link, parent } : null;
}
/** The statement for one record type, or null when it cannot name the target. */
export function openReferenceSql(release, source, target, 
/** The record, then the lines, aliases and addresses that are its own. */
ids, limit, 
/** The records that are finished instead of those that are not. */
finished = false) {
    const { storage } = release;
    if (source.lifecycle !== 'active' || writtenByTheProduct(release, source))
        return null;
    const family = familyOf(storage, target);
    const columns = namingColumns(storage, source, family);
    if (!columns.length)
        return null;
    const values = [ids];
    const bind = (value) => '$' + String(values.push(value));
    // Climb to the record a person opens. A line's own stage never speaks for
    // the document it is on: every level that has a stage is judged, and a
    // document without one cannot say that it is finished.
    const joins = [];
    let holder = source;
    let alias = 'r0';
    let finish = finishOf(release, holder);
    const judged = (type, name, end) => [
        ...(end ? ['(' + finishedSql(end, name, bind) + ') IS NOT TRUE'] : []),
        ...owedTerms(release, type, name, bind),
    ];
    const open = judged(holder, alias, finish);
    for (let depth = 1; depth < 5; depth++) {
        const up = parentOf(storage, holder);
        if (!up)
            break;
        const next = 'r' + String(depth);
        joins.push([
            'JOIN',
            tableOf(up.parent),
            next,
            'ON',
            next + '.' + quoted(up.parent.recordIdentity.column),
            '=',
            alias + '.' + quoted(up.link.relationColumn.physicalName),
            'AND',
            next + '.' + quoted(up.parent.archive.archivedAtColumn),
            'IS NULL',
        ].join(' '));
        holder = up.parent;
        alias = next;
        finish = finishOf(release, holder);
        open.push(...judged(holder, alias, finish));
    }
    if (!finish)
        open.push('true');
    const at = (column) => alias + '.' + quoted(column);
    const names = columns
        .map((c) => 'r0.' +
        quoted(c.name) +
        ' = ANY($1::' +
        (c.uuid ? 'uuid[])' : 'text[])'))
        .join(' OR ');
    const text = [
        'SELECT DISTINCT',
        at(holder.recordIdentity.column) + '::text AS id,',
        holder.legalEntity
            ? at(holder.legalEntity.column) + '::text AS company,'
            : 'NULL::text AS company,',
        at(holder.optimisticRevision.column) + '::int AS revision',
        'FROM',
        tableOf(source),
        'r0',
        ...joins,
        'WHERE r0.' + quoted(source.archive.archivedAtColumn) + ' IS NULL',
        'AND r0.' + quoted(source.recordIdentity.column) + '<>ALL($1::uuid[])',
        'AND (' +
            names +
            ') AND ' +
            (finished ? 'NOT ' : '') +
            '(' +
            open.join(' OR ') +
            ')',
        'ORDER BY 1 LIMIT ' + bind(limit),
    ].join(' ');
    return { holder: holder.entityId, text, values };
}
/**
 * The duplicate judged by the same rule as any record that names it: its own
 * stage, what is still to bill on it, and the stage of each of its lines. A
 * type without a stage (a customer, a part) is only asked for the last two.
 */
export async function judgeOwn(client, release, entity, recordId) {
    const { storage } = release;
    const ids = [recordId];
    const lines = [];
    const family = [];
    let holder;
    const judge = async (type, column, parents) => {
        const values = [parents];
        const bind = (value) => '$' + String(values.push(value));
        const finish = finishOf(release, type);
        const terms = [
            ...(finish
                ? ['(' + finishedSql(finish, 'o', bind) + ') IS NOT TRUE']
                : []),
            ...owedTerms(release, type, 'o', bind),
        ];
        const { rows } = await client.query([
            'SELECT o.' + quoted(type.recordIdentity.column) + '::text AS id,',
            'o.' + quoted(type.optimisticRevision.column) + '::int AS revision,',
            (type.legalEntity
                ? 'o.' + quoted(type.legalEntity.column) + '::text'
                : 'NULL::text') + ' AS company,',
            'o.' + quoted(type.archive.archivedAtColumn) + ' IS NULL AS live,',
            '(' + (terms.join(' OR ') || 'false') + ') AS open',
            'FROM ' + tableOf(type) + ' o',
            'WHERE o.' + quoted(column) + '=ANY($1::uuid[])',
        ].join(' '), values);
        for (const row of rows) {
            holder ??= {
                entityId: type.entityId,
                recordId: row.id,
                company: row.company,
            };
            if (row.live)
                family.push({
                    entityId: type.entityId,
                    recordId: row.id,
                    revision: row.revision,
                    holder,
                });
        }
        return rows;
    };
    let open = (await judge(entity, entity.recordIdentity.column, [recordId])).some((row) => row.live && row.open);
    const seen = new Set([entity.entityId]);
    const walk = async (type, parents) => {
        for (const child of childrenOf(storage, type)) {
            // Facts and figures no operation writes are history, not lines.
            if (!parents.length ||
                seen.has(child.entity.entityId) ||
                child.entity.lifecycle !== 'active' ||
                writtenByTheProduct(release, child.entity))
                continue;
            seen.add(child.entity.entityId);
            const rows = await judge(child.entity, child.column, parents);
            const live = rows.filter((row) => row.live);
            open ||= live.some((row) => row.open);
            ids.push(...rows.map((row) => row.id));
            if (live.length)
                lines.push({ entityId: child.entity.entityId, count: live.length });
            await walk(child.entity.entityId, rows.map((row) => row.id));
        }
    };
    await walk(entity.entityId, [recordId]);
    return { open, ids, family, lines };
}
/**
 * The open records that name one of `ids` (the duplicate, then its own
 * lines), each once, the first `limit` of each type, read as the module role
 * inside the caller's transaction.
 */
export async function openReferences(client, release, entity, ids, limit = 200) {
    const found = new Map();
    for (const source of release.storage.entities) {
        const statement = openReferenceSql(release, source, entity.entityId, ids, limit);
        if (!statement)
            continue;
        const { rows } = await client.query(statement.text, statement.values);
        for (const row of rows)
            if (!ids.includes(row.id))
                found.set(statement.holder + '/' + row.id, {
                    entityId: statement.holder,
                    recordId: row.id,
                    company: row.company,
                });
    }
    return [...found.values()];
}
/** Finished records of one type that one look reads; more are not known to
 * have nothing open. */
const FINISHED = 20_000;
/**
 * The finished records that name one of `ids`, each with its live lines: a
 * booking, a clock, a customer link or a price rule may be on either. `more`
 * is a record beyond those one look reads.
 */
export async function finishedFamilies(client, release, entity, ids) {
    const { storage } = release;
    const holders = new Map();
    const more = [];
    for (const source of storage.entities) {
        const statement = openReferenceSql(release, source, entity.entityId, ids, FINISHED + 1, true);
        if (!statement)
            continue;
        const { rows } = await client.query(statement.text, statement.values);
        const found = holders.get(statement.holder) ?? new Map();
        holders.set(statement.holder, found);
        for (const [index, row] of rows.entries()) {
            if (ids.includes(row.id))
                continue;
            const holder = {
                entityId: statement.holder,
                recordId: row.id,
                company: row.company,
            };
            if (index === FINISHED)
                more.push({ ...holder, why: [{ kind: 'unknown' }] });
            else
                found.set(row.id, {
                    entityId: statement.holder,
                    recordId: row.id,
                    revision: row.revision,
                    holder,
                });
        }
    }
    const rows = [];
    const walk = async (type, parents, depth) => {
        if (!parents.size)
            return;
        rows.push(...parents.values());
        if (depth === 5)
            return;
        for (const child of childrenOf(storage, type)) {
            if (child.entity.lifecycle !== 'active' ||
                writtenByTheProduct(release, child.entity))
                continue;
            const { rows: lines } = await client.query([
                'SELECT ' + quoted(child.entity.recordIdentity.column),
                '::text AS id,' + quoted(child.column) + '::text AS parent,',
                quoted(child.entity.optimisticRevision.column) + '::int AS revision',
                'FROM ' + tableOf(child.entity),
                'WHERE ' + quoted(child.column) + '=ANY($1::uuid[])',
                'AND ' + quoted(child.entity.archive.archivedAtColumn) + ' IS NULL',
            ].join(' '), [[...parents.keys()]]);
            await walk(child.entity.entityId, new Map(lines.map((line) => [
                line.id,
                {
                    entityId: child.entity.entityId,
                    recordId: line.id,
                    revision: line.revision,
                    holder: parents.get(line.parent).holder,
                },
            ])), depth + 1);
        }
    };
    for (const [type, found] of holders)
        await walk(type, found, 1);
    return { rows, more };
}
