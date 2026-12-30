import { staysCalledOff } from '../../canonical-model/src/billed-moves.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { stageBook } from './billed-stands.js';
import { pageBatchedRead, rowRead } from './charge-page.js';
import { cancelledStagesIn } from './first-stage.js';
import { recordTable, quotedIdentifier as identifier } from './record-table.js';
import { auditFieldId, withModuleRuntimeRole, } from './module-runtime-interpreter.js';
import { storageOf } from './release-payload.js';
import { withTrustedRequestRead } from './request-context.js';
/** The time in which a record was cancelled. `now` is where it stands at the
 * moment of the review: for the bill that a cancelling prepares itself, that
 * change is stored only with the rest of the press. */
export function calledOffTimes(changes, now) {
    const times = [];
    for (const { at, to } of [...changes, now]) {
        const last = times.at(-1);
        const open = last?.end === null ? last : undefined;
        if (to === 'off' && !open)
            times.push({ start: at, end: null });
        else if (to === 'on' && open)
            open.end = at;
    }
    return together(times);
}
/** Several such times as one list, in order and apart; empty ones are gone. */
export function together(times) {
    const result = [];
    const at = Date.parse;
    for (const one of [...times].sort((a, b) => at(a.start) - at(b.start))) {
        if (one.end !== null && at(one.end) <= at(one.start))
            continue;
        const last = result.at(-1);
        if (last && (last.end === null || at(last.end) >= at(one.start))) {
            if (last.end !== null && (one.end === null || at(one.end) > at(last.end)))
                last.end = one.end;
        }
        else
            result.push({ ...one });
    }
    return result;
}
/** Of these times what lies while a line stood there. */
export function within(times, { from, until }) {
    const at = Date.parse;
    return times.flatMap(({ start, end }) => {
        const since = from !== undefined && at(from) > at(start) ? from : start;
        const to = until !== undefined && (end === null || at(until) < at(end))
            ? until
            : end;
        return to === null || at(since) < at(to) ? [{ start: since, end: to }] : [];
    });
}
const watched = new WeakMap();
function watchedOf(view, storage, entityId) {
    const known = watched.get(storage) ?? new Map();
    watched.set(storage, known);
    const found = known.get(entityId);
    if (found !== undefined)
        return found;
    const of = (id) => {
        const book = stageBook(view, storage, id);
        return {
            fieldId: book?.stateFieldId ?? '',
            off: cancelledStagesIn(view, storage, id),
            closed: book
                ? [...new Set(book.moves.map(({ to }) => to))].filter((state) => staysCalledOff(book, state))
                : [],
        };
    };
    const own = of(entityId);
    const parents = storage.relations.flatMap((relation) => {
        if (relation.sourceEntityId !== entityId ||
            relation.ownership !== 'parentScopedChild')
            return [];
        const parent = of(relation.targetEntityId);
        return parent.off.length
            ? [
                {
                    ...parent,
                    entityId: relation.targetEntityId,
                    relationId: relation.relationId,
                    column: relation.relationColumn.physicalName,
                },
            ]
            : [];
    });
    const answer = own.off.length || parents.length ? { own, parents } : null;
    known.set(entityId, answer);
    return answer;
}
const UTC = `to_char(d.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
async function changesOf(client, view, entityId, { fieldId, off, closed }, records) {
    const { rows } = await client.query(`SELECT d.record_id AS id, ${UTC} AS at,
            CASE WHEN c#>>'{newState,value}'=ANY($6::text[]) THEN 'off'
                 WHEN c#>>'{newState,value}'=ANY($7::text[]) THEN 'closed' ELSE 'on' END AS "to"
       FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=ANY($4::text[])
        AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=$5
      ORDER BY d.record_id, d.revision, d.recorded_at`, [
        view.tenantId,
        view.environmentId,
        entityId,
        [...records],
        auditFieldId(fieldId),
        [...off],
        [...closed],
    ]);
    const found = new Map();
    for (const { id, at, to } of rows)
        found.set(id, [...(found.get(id) ?? []), { at, to }]);
    return found;
}
const entityOf = (storage, entityId) => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity)
        throw new Error(`The storage misses ${entityId}`);
    return entity;
};
/** The stages of some records of one type, and what each is a line of. */
async function stagesOf(client, view, entity, own, records, links = []) {
    const column = entity.columns.find((c) => c.canonicalFieldId === own.fieldId);
    const stage = own.off.length && column && identifier(column.physicalName);
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT record_id::text AS id, ${stage ? `${stage}::text` : 'NULL'} AS stage,
              ARRAY[${links.map((link) => `${identifier(link)}::text`).join(',')}]::text[] AS links
         FROM ${recordTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[])`, [view.tenantId, view.environmentId, [...records]]));
    const changes = stage
        ? await changesOf(client, view, entity.entityId, own, records)
        : new Map();
    const at = (state) => state !== null && own.off.includes(state)
        ? 'off'
        : state !== null && own.closed.includes(state)
            ? 'closed'
            : 'on';
    return new Map(rows.map((row) => [
        row.id,
        {
            changes: changes.get(row.id) ?? [],
            now: at(row.stage),
            links: row.links,
        },
    ]));
}
/** Which records each line stood on: one that was moved brings its own days
 * along, and never takes those of the record it came to. */
async function stoodOn(client, view, entityId, relationId, now) {
    const { rows } = await client.query(`SELECT d.record_id AS id, ${UTC} AS at, c#>>'{oldState,value}' AS was
       FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=ANY($4::text[])
        AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=$5
        AND c#>>'{oldState,value}' IS NOT NULL
      ORDER BY d.record_id, d.revision, d.recorded_at`, [
        view.tenantId,
        view.environmentId,
        entityId,
        [...now.keys()],
        auditFieldId(relationId),
    ]);
    return new Map([...now].map(([id, parent]) => {
        const left = rows.filter((row) => row.id === id);
        return [
            id,
            [
                ...left.map((row, k) => ({
                    parent: row.was,
                    from: left[k - 1]?.at,
                    until: row.at,
                })),
                ...(parent ? [{ parent, from: left.at(-1)?.at }] : []),
            ],
        ];
    }));
}
/** Of each record its own stages first, then those of what it is a line of. */
async function movesOf(client, view, storage, entityId, { own, parents }, records) {
    const mine = await stagesOf(client, view, entityOf(storage, entityId), own, records, parents.map(({ column }) => column));
    const found = new Map(records.map((id) => {
        const one = mine.get(id);
        return [id, one ? [one] : []];
    }));
    for (const [k, parent] of parents.entries()) {
        const stood = await stoodOn(client, view, entityId, parent.relationId, new Map([...mine].map(([id, one]) => [id, one.links[k] ?? null])));
        const above = await stagesOf(client, view, entityOf(storage, parent.entityId), parent, [
            ...new Set([...stood.values()].flatMap((all) => all.map((one) => one.parent))),
        ]);
        for (const [id, all] of stood)
            for (const { parent: on, from, until } of all) {
                const of = above.get(on);
                if (of)
                    found.get(id).push({ ...of, from, until });
            }
    }
    return found;
}
/** Since when a record is cancelled that an action into this stage takes up
 * again; null where it takes up nothing, also while the record it is a line of
 * is cancelled itself. */
export async function takenUpSince(client, view, storage, { entityId, recordId, }, stage) {
    const watch = watchedOf(view, storage, entityId);
    if (!watch || [...watch.own.off, ...watch.own.closed].includes(stage))
        return null;
    const [own, ...above] = (await movesOf(client, view, storage, entityId, watch, [recordId])).get(recordId);
    const at = new Date().toISOString();
    const since = (one) => within(calledOffTimes(one.changes, { at, to: one.now }), one).find(({ end }) => end === null)?.start ?? null;
    return own && !above.some((one) => since(one) !== null) ? since(own) : null;
}
/**
 * When this record, or one it is a line of, was cancelled, as a review at the
 * moment `asOf` finds it. What the review reads of the record is of one
 * revision, and the write that follows refuses a record that moved meanwhile.
 * A page asks for all its records in one read.
 */
export async function calledOffOf(pool, view, { entityId, recordId, }, asOf) {
    const storage = await storageOf(pool, view);
    const watch = watchedOf(view, storage, entityId);
    if (!watch)
        return [];
    const scope = `called-off:${view.requestId}:${view.release.releaseId}:${entityId}`;
    const read = (records) => withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => movesOf(client, view, storage, entityId, watch, records));
    const moves = await rowRead(`${scope}:${recordId}`, () => pageBatchedRead(scope, recordId, read, async () => (await read([recordId])).get(recordId)));
    return together(moves.flatMap(({ changes, now, from, until }) => within(calledOffTimes(changes, { at: asOf, to: now }), { from, until })));
}
