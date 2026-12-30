/**
 * The reading half of `approval-source.ts` (SOURCES-MORE-1). The database tells
 * each request to whom the worklist, or the history of its record, tells it, and
 * says whose it is to decide; nothing here decides that again. No proposed value
 * and no amount is told: those are read before the yes, not in a list.
 */
import { APPROVAL_SOURCES, APPROVAL_STATES, APPROVALS, APPROVALS_PROVIDER, approvalFigureId, WAITS_FOR, } from '../../canonical-model/src/approval-source.js';
import { registerEngineSourceReader, } from './engine-source-reads.js';
import { recordsAsked, sqlOptions, sqlText, typedRecords, } from './engine-typed-rows.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { approvalBindings } from './move-approval-service.js';
registerEngineSourceReader({
    provider: APPROVALS_PROVIDER,
    mayFigure: async ({ view, company, pool }, figureId) => {
        const figure = view.engines?.figures.find((one) => one.figureId === figureId);
        const bindings = figure ? approvalBindings(view, figure.ofTypeId) : [];
        if (bindings.length === 0)
            return false;
        return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => withModuleRuntimeRole(client, async () => (await client.query('SELECT north_star_internal.move_approval_told($1::jsonb, $2::uuid) AS told', [JSON.stringify(bindings), company])).rows[0].told));
    },
    source: async (at, sourceId, partIds, only) => {
        const { view, companies } = at;
        const values = [companies[0].company];
        const bind = (value) => `$${String(values.push(value))}`;
        const types = typedRecords(at, sourceId, partIds, APPROVALS_PROVIDER, values);
        const bindings = types.flatMap(({ entityId }) => approvalBindings(view, entityId));
        if (bindings.length === 0)
            return { kind: 'rows', rows: [] };
        const records = recordsAsked(only);
        const asked = records ? bind(records) : null;
        const these = only?.rowIds ? bind(only.rowIds) : null;
        return {
            kind: 'statement',
            steps: `asked AS MATERIALIZED (SELECT * FROM north_star_internal.move_approval_rows(${bind(JSON.stringify(bindings))}::jsonb, $1::uuid, ${bind(view.release.releaseId)}::uuid, ${bind(view.pointer.fence)}::bigint, ${bind(sourceId === APPROVAL_SOURCES.decided ? at.companies[0].zone : null)}::text, ${bind(at.period?.from ?? null)}::date))`,
            // A request on a record that was archived since still waits: it is told.
            text: types
                .map(({ entityId, at: of, title, from, where }) => `
          SELECT a.approval_id::text AS row_id, a.record_type || ' ' || a.record_id::text AS of_record,
                 ${title} AS title, a.record_type AS type, a.operation_id AS what, a.step, a.steps,
                 ${sqlOptions('a.standing', APPROVAL_STATES)} AS state, a.mine, a.can, a.asked,
                 a.requested_by_name AS asked_by, a.requested_at AS since,
                 a.decided_by_name AS decided_by, a.decided_at AS decided_on, a.decision_reason AS reason
            FROM asked a JOIN ${from} ON r.${of.id} = a.record_id
           WHERE a.record_type = ${sqlText(entityId)} AND ${where}
             ${asked ? `AND a.record_id = ANY(${asked}::uuid[])` : ''}
             ${these ? `AND a.approval_id::text = ANY(${these}::text[])` : ''}`)
                .join('\nUNION ALL\n'),
            values,
            columns: {
                of_record: APPROVALS.record,
                title: APPROVALS.title,
                type: APPROVALS.type,
                what: APPROVALS.what,
                step: APPROVALS.step,
                steps: APPROVALS.steps,
                state: APPROVALS.state,
                mine: APPROVALS.mine,
                ...(sourceId === APPROVAL_SOURCES.waiting && { can: APPROVALS.can }),
                asked: APPROVALS.asked,
                asked_by: APPROVALS.by,
                since: APPROVALS.since,
                decided_by: APPROVALS.decidedBy,
                decided_on: APPROVALS.decidedOn,
                reason: APPROVALS.reason,
            },
        };
    },
    figure: async ({ view, companies }, figureId, recordIds) => {
        const { ofTypeId } = view.engines.figures.find((one) => one.figureId === figureId);
        const bindings = approvalBindings(view, ofTypeId);
        if (bindings.length === 0)
            return { kind: 'rows', rows: [] };
        return {
            kind: 'statement',
            text: `SELECT a.record_id::text AS row_id,
                    CASE WHEN bool_or(a.mine) THEN ${sqlText(WAITS_FOR.me)} ELSE ${sqlText(WAITS_FOR.others)} END AS waits
               FROM north_star_internal.move_approval_rows($1::jsonb, $2::uuid, $3::uuid, $4::bigint, NULL, NULL) a
              WHERE ($5::uuid[] IS NULL OR a.record_id = ANY($5::uuid[]))
              GROUP BY a.record_id`,
            values: [
                JSON.stringify(bindings),
                companies[0].company,
                view.release.releaseId,
                view.pointer.fence,
                recordIds ?? null,
            ],
            columns: { waits: approvalFigureId(ofTypeId) },
        };
    },
});
