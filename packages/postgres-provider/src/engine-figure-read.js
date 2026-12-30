import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import { restsAsker } from '../../runtime/src/engine-rests.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { companyDays } from './condition-sql.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { columnText, engineRelationSql } from './engine-relation-sql.js';
import { personOf } from './engine-read-common.js';
import { engineSourceReader, } from './engine-source-reads.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { withoutReadSnapshot } from './request-context.js';
export function figuresOfRecord(options) {
    const { pool, queryGateway: gateway, mayDo } = options;
    return async (view, { company, recordId, figureIds }) => {
        const figures = (view.engines?.figures ?? []).filter(({ figureId }) => figureIds.includes(figureId));
        if (!figures.length)
            return [];
        const ask = restsAsker({ gateway, policy: await options.policy(view), ...(mayDo && { mayDo }) }, view, company);
        const allowed = [];
        for (const figure of figures) {
            const may = await ask(figure.rests);
            // Its currency or unit goes with it: an amount without one is half told.
            let whole = true;
            for (const { rests } of figure.beside ?? [])
                if (rests && !(await ask(rests)))
                    whole = false;
            if (may && whole)
                allowed.push({ figure, ...may });
        }
        const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
        const remaining = () => Math.max(1, Math.floor(end - performance.now()));
        const storage = allowed.length
            ? await options.storage(view.release.releaseId)
            : null;
        const told = new Map();
        if (storage)
            // The page may hold a connection of its own: it is given back first.
            await withoutReadSnapshot(() => withReportReadSnapshot(pool, trustedContextForRequestRuntimeView(view), async (client, held) => {
                if (currentPolicyVersionOf(held.policyVersion) !==
                    view.entryPolicyVersion)
                    return;
                await client.query("SELECT set_config('statement_timeout',$1,true)", [String(Math.min(REPORT_READER_POLICY.statementMs, remaining()))]);
                await withModuleRuntimeRole(client, async () => {
                    const companies = await companyDays(client, [company]);
                    const person = await personOf(client);
                    for (const { figure, own, hidden } of allowed) {
                        const at = {
                            client,
                            view,
                            storage,
                            companies,
                            person,
                            own,
                            hidden,
                            remaining,
                        };
                        const relation = await engineSourceReader(figure.provider)
                            .figure(at, figure.figureId, [recordId]);
                        // Told as not read, never as none.
                        if (relation.kind === 'tooMany' || relation.kind === 'refused')
                            continue;
                        const columns = [
                            {
                                columnId: figure.figureId,
                                label: figure.label,
                                value: figure.value,
                            },
                            ...(figure.beside ?? []),
                        ];
                        const values = [];
                        const { text, columnName } = engineRelationSql(relation, columns, (value) => `$${String(values.push(value))}`);
                        const { rows } = await client.query(`SELECT ${columns.map((column) => `${columnText(`r.${columnName(column.columnId)}`, column)} AS ${columnName(column.columnId)}`).join(', ')} FROM (${text}) r WHERE r.row_id = $${String(values.push(recordId))}`, values);
                        told.set(figure.figureId, Object.fromEntries(columns.map(({ columnId }) => [
                            columnId,
                            rows[0]?.[columnName(columnId)] ?? null,
                        ])));
                    }
                });
            })).catch(() => told.clear());
        return figures.map((figure) => {
            const values = told.get(figure.figureId);
            return values
                ? { figure, values }
                : {
                    figure,
                    values: {},
                    state: allowed.some((one) => one.figure === figure)
                        ? 'unread'
                        : 'withheld',
                };
        });
    };
}
