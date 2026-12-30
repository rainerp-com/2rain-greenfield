"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.oneListAway = oneListAway;
/**
 * BATCH-283 point 54, the list's half: one general test instead of one hole at a
 * time. For every engine source and every figure the lists of a design use, and
 * every column of them: somebody who may read everything but one list, each taken
 * away in turn, reads it. Either a value is the same as ever, or the column is
 * "not shown to you", or the row is left out and the answer says that it is only
 * a part. Never another value, and never "not shown" written into a row whose
 * column does not declare that right. A new source is in it by itself.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const payloadOf = (view, of) => view.projections[of].payload;
const rowsOf = ({ records }) => new Map(records.map(({ recordId, values }) => [recordId, values]));
async function oneListAway({ admin, gateway, run, company, roleKeys = null, typed = '', emptied = [], }) {
    const { asked, queries } = await run(async (view) => {
        const { queries: all } = payloadOf(view, 'query');
        const { surfaces } = payloadOf(view, 'surface');
        const lists = all.filter(({ queryType, lifecycle }) => queryType === 'list' && lifecycle === 'active');
        const engines = view.engines;
        strict_1.default.ok(engines, 'no list of this design uses an engine');
        return {
            queries: lists,
            asked: [
                // One that answers for the record of its page stands in no list; what a
                // caller expects to be asked is compared by the caller.
                ...engines.sources.flatMap((source) => {
                    const list = surfaces.find(({ list: shown, lifecycle }) => lifecycle === 'active' &&
                        shown?.source?.sourceId === source.sourceId);
                    return list
                        ? [
                            {
                                what: source.sourceId,
                                columns: source.columns.map(({ columnId }) => columnId),
                                figures: null,
                                search: source.answersText ? typed : '',
                                queryId: list.dataSourceQueryId,
                            },
                        ]
                        : [];
                }),
                ...engines.figures.map((figure) => ({
                    what: figure.figureId,
                    columns: [
                        figure.figureId,
                        ...(figure.beside ?? []).map(({ columnId }) => columnId),
                    ],
                    figures: [figure.figureId],
                    search: '',
                    queryId: lists.find(({ sourceEntityId, queryId }) => sourceEntityId === figure.ofTypeId && queryId.endsWith('_list')).queryId,
                })),
            ],
        };
    });
    const scopeOf = (queryId) => queries.find((query) => query.queryId === queryId)?.legalEntityScope
        ?.operand.parameterId;
    /** One read, once more where a busy machine took the time it may have: that is
     * an answer of its own and says nothing of a right. */
    const read = async (one) => {
        for (let tries = 1;; tries += 1)
            try {
                return await readOnce(one);
            }
            catch (error) {
                if (tries === 3 ||
                    error.code !== 'SOURCE_LIST_TOO_MANY')
                    throw error;
            }
    };
    /** Null: the list is not this person's to open. */
    const readOnce = (one) => run(async (view) => {
        const withheld = one.figures
            ? await gateway.previewFigures(view, one.figures, company)
            : await gateway.previewSourceColumns(view, one.what, company);
        if (withheld === null)
            return null;
        if (one.figures?.every((id) => withheld.has(id)))
            return {
                rows: new Map(),
                partly: true,
                withheld: new Set(one.columns),
            };
        const scope = scopeOf(one.queryId);
        const result = await gateway
            .invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: one.queryId,
            arguments: {
                ...(scope && { [scope]: company }),
                includeArchived: false,
                list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: one.figures ? 25 : 100,
                    relationLabels: [],
                    schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                    search: one.search,
                    sort: [],
                    ...(one.figures
                        ? { engine: one.figures }
                        : { source: one.what }),
                },
            },
        })
            .catch((error) => {
            if (error.name === 'SemanticQueryPolicyDeniedError')
                return null;
            throw error;
        });
        if (result?.listCoverage?.unread)
            throw Object.assign(new Error('a part took too long'), {
                code: 'SOURCE_LIST_TOO_MANY',
            });
        return (result && {
            rows: rowsOf(result),
            partly: result.listCoverage?.partly === true,
            withheld,
        });
    });
    /** The right to one list goes, and comes back. */
    const without = async (permissionId, work) => {
        const { rows } = await admin.query(`DELETE FROM platform.current_policy_permission_grants g
         WHERE permission_id = $1 AND revoked_at IS NULL
           AND ($2::text[] IS NULL OR role_id IN (
             SELECT role_id FROM platform.current_policy_roles WHERE role_key = ANY($2)))
           -- A version of a role of the company is never changed; the reader holds none.
           AND ($2::text[] IS NOT NULL OR NOT EXISTS (
             SELECT FROM platform.current_policy_roles r WHERE r.role_id = g.role_id AND r.role_key LIKE 'staff-business:%'))
         RETURNING *`, [permissionId, roleKeys]);
        try {
            return await work();
        }
        finally {
            await admin.query('INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_recordset(NULL::platform.current_policy_permission_grants,$1)', [JSON.stringify(rows)]);
        }
    };
    const problems = [];
    const permissions = [
        ...new Set(queries.map(({ permissionId }) => permissionId)),
    ];
    const whole = new Map();
    for (const one of asked) {
        const told = await read(one);
        strict_1.default.ok(told && !told.partly && told.withheld.size === 0, one.what);
        strict_1.default.ok(told.rows.size > 0, `${one.what} has no row to compare`);
        whole.set(one.what, told);
    }
    for (const permissionId of permissions)
        await without(permissionId, async () => {
            for (const one of asked) {
                const all = whole.get(one.what);
                const told = await read(one);
                if (!told)
                    continue;
                const say = (words) => problems.push(`${one.what} without ${permissionId}: ${words}`);
                const missing = [...all.rows.keys()].filter((id) => !told.rows.has(id));
                if (missing.length && !told.partly)
                    say(`${String(missing.length)} rows are gone without a word`);
                for (const [rowId, values] of told.rows) {
                    const before = all.rows.get(rowId);
                    if (!before) {
                        say(`a row that is not there otherwise: ${rowId}`);
                        continue;
                    }
                    for (const columnId of one.columns)
                        if (told.withheld.has(columnId)) {
                            if ((values[columnId] ?? null) !== null)
                                say(`${columnId} is kept back and told`);
                        }
                        else if (!((values[columnId] ?? null) === null &&
                            emptied.includes(columnId)) &&
                            JSON.stringify(values[columnId] ?? null) !==
                                JSON.stringify(before[columnId] ?? null))
                            say(`${columnId} was ${JSON.stringify(before[columnId] ?? null)} and is ${JSON.stringify(values[columnId] ?? null)}`);
                }
            }
        });
    strict_1.default.deepEqual([...new Set(problems)], []);
    // And with every right back it is what it was.
    for (const one of asked)
        strict_1.default.deepEqual((await read(one))?.rows, whole.get(one.what).rows);
    return { asked: asked.map(({ what }) => what), away: permissions.length };
}
