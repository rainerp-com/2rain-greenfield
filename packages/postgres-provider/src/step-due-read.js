import { boundStepDeadlines, daysBetween, stepDueDay, } from '../../canonical-model/src/step-deadline.js';
import { STEP_DUE, STEP_DUE_LIMIT, STEP_DUE_PROVIDER, STEP_GAPS, stepFigureOf, stepPartId, } from '../../canonical-model/src/step-deadline-source.js';
import { bookingPlacesRead, placedRoles } from './booking-places.js';
import { NAME_KEPT } from './engine-read-common.js';
import { dueStorage } from './meter-readings.js';
import { registerEngineSourceReader, } from './engine-source-reads.js';
import { auditFieldId, ownRecordsCondition, } from './module-runtime-interpreter.js';
import { asRuntime } from './record-holds.js';
const CLOSED_DAYS = 5_000;
class TooMany extends Error {
}
/** The records of one stage, with the date they are due by where one is typed. */
async function waitingIn(client, storage, rule, own, 
/** What the person may see of the record's names. */
titles, company, 
/** These records alone, when only some are asked for. */
recordIds, 
/** How many more records may be looked at. */
room) {
    const at = dueStorage(storage, rule.entityId);
    const day = rule.by.kind === 'field'
        ? `r.${at.column(rule.by.fieldId)}::date`
        : 'NULL::date';
    const title = titles.length
        ? `COALESCE(${titles.map((id) => `nullif(r.${at.column(id)}::text, '')`).join(', ')})`
        : 'NULL::text';
    const values = [company, rule.stateId];
    const conditions = own.map((plan) => ` AND ${ownRecordsCondition(storage, plan, values, 'r')}`);
    if (recordIds) {
        values.push(recordIds);
        conditions.push(` AND r.${at.id} = ANY($${String(values.length)}::uuid[])`);
    }
    const { rows } = await client.query(`SELECT r.${at.id}::text AS id, ${title} AS title,
            to_char(${day}, 'YYYY-MM-DD') AS day
       FROM ${at.table} r
      WHERE ${at.live('r')} AND r.${at.column(rule.stateFieldId)} = $2${conditions.join('')}
      LIMIT ${String(room + 1)}`, values);
    if (rows.length > room)
        throw new TooMany();
    return rows;
}
/** The days the company is closed. */
async function closedDays(client, storage, closed, company) {
    const at = dueStorage(storage, closed.entityId);
    const text = (id) => `to_char(r.${at.column(id)}::date, 'YYYY-MM-DD')`;
    const { rows } = await client.query(`SELECT ${text(closed.fromFieldId)} AS "from", ${closed.toFieldId === undefined ? 'NULL' : text(closed.toFieldId)} AS "to"
       FROM ${at.table} r
      WHERE ${at.live('r')} AND r.${at.column(closed.fromFieldId)} IS NOT NULL
      LIMIT ${String(CLOSED_DAYS + 1)}`, [company]);
    if (rows.length > CLOSED_DAYS)
        throw new TooMany();
    return rows;
}
/** The company's day on which each record came into the stage it is in. */
async function beganOn(client, view, rule, recordIds, calendar) {
    const { rows } = await client.query(`SELECT asked.id,
            to_char(((CASE WHEN moved.state = $5 THEN moved.at
                           WHEN moved.at IS NULL AND $9 THEN made.at END)
                     AT TIME ZONE $6 - $7::time)::date, 'YYYY-MM-DD') AS day
       FROM unnest($4::text[]) asked(id)
       LEFT JOIN LATERAL (
         SELECT d.recorded_at AS at, c#>>'{newState,value}' AS state
           FROM platform.trust_business_change_documents d
          CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
          WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.record_type = $3
            AND d.record_id = asked.id AND d.invocation_outcome = 'SUCCEEDED'
            AND c->>'fieldId' = $8
            AND c#>>'{newState,value}' IS DISTINCT FROM c#>>'{oldState,value}'
          ORDER BY d.revision DESC LIMIT 1) moved ON true
       LEFT JOIN LATERAL (
         SELECT d.recorded_at AS at
           FROM platform.trust_business_change_documents d
          WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.record_type = $3
            AND d.record_id = asked.id AND d.invocation_outcome = 'SUCCEEDED'
            AND d.revision = 1
          LIMIT 1) made ON true`, [
        view.tenantId,
        view.environmentId,
        rule.entityId,
        recordIds,
        rule.stateId,
        calendar.zone,
        calendar.boundary,
        auditFieldId(rule.stateFieldId),
        rule.startsHere,
    ]);
    return new Map(rows.flatMap(({ id, day }) => (day === null ? [] : [[id, day]])));
}
/** Every record of these rules, with the day it is due by. */
async function stepRows(at, rules, recordIds) {
    const { client, view, storage, own, hidden, remaining } = at;
    const { company, day: today, ...calendar } = at.companies[0];
    const found = [];
    let room = STEP_DUE_LIMIT;
    for (const rule of rules) {
        const { by } = rule;
        if (remaining() <= 1)
            throw new TooMany();
        const waiting = await waitingIn(client, storage, rule, own.get(rule.listQueryId) ?? [], rule.titleFieldIds.filter((id) => !hidden.has(id)), company, recordIds, room);
        room -= waiting.length;
        const kept = rule.titleFieldIds.some((id) => hidden.has(id));
        if (waiting.length === 0)
            continue;
        const closed = by.kind === 'workingDays' && by.closed
            ? await closedDays(client, storage, by.closed, company)
            : [];
        const began = by.kind === 'field'
            ? new Map()
            : // The changes are platform records, which the module role may not read.
                await asRuntime(client, () => beganOn(client, view, rule, waiting.map(({ id }) => id), calendar));
        // Records that began on one day are due on one day.
        const due = new Map();
        for (const { id, title, day } of waiting) {
            const start = began.get(id) ?? null;
            if (by.kind !== 'field' && start !== null && !due.has(start))
                due.set(start, stepDueDay(start, by, closed));
            const dueOn = by.kind === 'field' ? day : start === null ? null : due.get(start);
            found.push({
                rowId: id,
                values: {
                    [STEP_DUE.record]: `${rule.entityId} ${id}`,
                    [STEP_DUE.title]: title || (kept ? NAME_KEPT : title),
                    [STEP_DUE.type]: rule.entityId,
                    [STEP_DUE.stage]: rule.stateId,
                    [STEP_DUE.since]: start,
                    [STEP_DUE.due]: dueOn,
                    [STEP_DUE.late]: dueOn === null ? null : String(daysBetween(dueOn, today)),
                    [STEP_DUE.gap]: dueOn !== null
                        ? null
                        : by.kind === 'field'
                            ? STEP_GAPS.noDate(by.fieldId)
                            : start === null
                                ? STEP_GAPS.noBegin
                                : STEP_GAPS.noDay,
                },
            });
        }
    }
    return found;
}
const answer = async (work) => {
    try {
        return { kind: 'rows', rows: await work() };
    }
    catch (error) {
        if (error instanceof TooMany)
            return { kind: 'tooMany' };
        throw error;
    }
};
registerEngineSourceReader({
    provider: STEP_DUE_PROVIDER,
    source: (at, _sourceId, partIds, only) => {
        const records = only?.rowIds ?? only?.by?.values.map((one) => one.split(' ').at(-1));
        return answer(() => stepRows(at, boundStepDeadlines(at.view.projections.surface.payload).filter((_, rule) => partIds.includes(stepPartId(rule))), records ?? null));
    },
    // Where it is now, for records whose place is followed; it changes no day.
    shown: async ({ view, company, pool, queryGateway }, _sourceId, rows) => {
        const places = bookingPlacesRead(pool, queryGateway);
        const found = new Map();
        for (const entityId of new Set(placedRoles(view).map(({ ownerEntity }) => ownerEntity))) {
            const ids = rows.flatMap(({ rowId, values }) => values[STEP_DUE.type] === entityId ? [rowId] : []);
            if (ids.length)
                for (const [id, words] of (await places(view, company, entityId, ids)) ?? [])
                    found.set(id, { [STEP_DUE.place]: words });
        }
        return found;
    },
    figure: async (at, figureId, recordIds) => {
        const which = stepFigureOf(figureId);
        const found = await answer(() => stepRows(at, boundStepDeadlines(at.view.projections.surface.payload).filter(({ entityId }) => figureId.endsWith(`_${entityId.split(':entity.')[1]}`)), recordIds ?? null));
        return found.kind === 'tooMany'
            ? found
            : {
                kind: 'rows',
                rows: found.rows.map(({ rowId, values }) => ({
                    rowId,
                    values: { [figureId]: values[STEP_DUE[which]] ?? null },
                })),
            };
    },
});
