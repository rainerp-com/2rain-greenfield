/**
 * BATCH-283 point 54, the list's half: one general test instead of one hole at a
 * time. For every engine source and every figure the lists of a design use, and
 * every column of them: somebody who may read everything but one list, each taken
 * away in turn, reads it. Either a value is the same as ever, or the column is
 * "not shown to you", or the row is left out and the answer says that it is only
 * a part. Never another value, and never "not shown" written into a row whose
 * column does not declare that right. A new source is in it by itself.
 */
import assert from 'node:assert/strict';
import type { Pool } from 'pg';

import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
} from '../../packages/runtime/src/semantic-query-gateway.js';

interface PinnedQuery {
  readonly queryId: string;
  readonly permissionId: string;
  readonly queryType: string;
  readonly lifecycle: string;
  readonly sourceEntityId: string;
  readonly legalEntityScope?: { operand: { parameterId: string } } | null;
}
interface PinnedSurface {
  readonly dataSourceQueryId: string;
  readonly lifecycle: string;
  readonly list?: { readonly source?: { readonly sourceId: string } };
}

const payloadOf = <T>(view: RequestRuntimeView, of: 'query' | 'surface') =>
  view.projections[of].payload as unknown as T;

type Rows = ReadonlyMap<string, Readonly<Record<string, unknown>>>;
const rowsOf = ({ records }: SemanticQueryResultEnvelope): Rows =>
  new Map(records.map(({ recordId, values }) => [recordId, values]));

/** What one person is told of one source, or of the figures of one type. */
interface Told {
  readonly rows: Rows;
  readonly partly: boolean;
  readonly withheld: ReadonlySet<string>;
}

export async function oneListAway({
  admin,
  gateway,
  run,
  company,
  roleKeys = null,
  typed = '',
  emptied = [],
  instead = {},
  sources = null,
  silent = [],
}: {
  readonly admin: Pick<Pool, 'query'>;
  readonly gateway: SemanticQueryGateway;
  /** Runs something as one person who may read every list. */
  readonly run: <T>(
    work: (view: RequestRuntimeView) => Promise<T>,
  ) => Promise<T>;
  readonly company: string;
  /** The roles of that person, where a right taken from everybody would change
   * what happens and not only what is told (a run in somebody's name). */
  readonly roleKeys?: readonly string[] | null;
  /** What is typed into a list whose rows are what typed words find. */
  readonly typed?: string;
  /** Columns that an engine empties row by row for whoever may not read all that
   * the row rests on, and says so when the row is opened. Empty, and never
   * another value. */
  readonly emptied?: readonly string[];
  /** Columns of a source that judges each value by itself, with the words that
   * stand in the place of one that is kept back: those words and no others. */
  readonly instead?: Readonly<Record<string, string>>;
  /** These sources alone, where another list of the design has no row yet. */
  readonly sources?: readonly string[] | null;
  /** Sources whose every row rests on rights of its own and which, by a ruling
   * that their record names, say nothing of what they leave out: a word would
   * tell that there is something. What is still told is the same as ever. */
  readonly silent?: readonly string[];
}): Promise<{ readonly asked: readonly string[]; readonly away: number }> {
  const { asked, queries } = await run(async (view) => {
    const { queries: all } = payloadOf<{ queries: PinnedQuery[] }>(
      view,
      'query',
    );
    const { surfaces } = payloadOf<{ surfaces: PinnedSurface[] }>(
      view,
      'surface',
    );
    const lists = all.filter(
      ({ queryType, lifecycle }) =>
        queryType === 'list' && lifecycle === 'active',
    );
    const engines = view.engines;
    assert.ok(engines, 'no list of this design uses an engine');
    return {
      queries: lists,
      asked: [
        // One that answers for the record of its page stands in no list; what a
        // caller expects to be asked is compared by the caller.
        ...engines.sources.flatMap((source) => {
          if (sources && !sources.includes(source.sourceId)) return [];
          const list = surfaces.find(
            ({ list: shown, lifecycle }) =>
              lifecycle === 'active' &&
              shown?.source?.sourceId === source.sourceId,
          );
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
          queryId: lists.find(
            ({ sourceEntityId, queryId }) =>
              sourceEntityId === figure.ofTypeId && queryId.endsWith('_list'),
          )!.queryId,
        })),
      ],
    };
  });
  const scopeOf = (queryId: string) =>
    queries.find((query) => query.queryId === queryId)?.legalEntityScope
      ?.operand.parameterId;

  /** One read, once more where a busy machine took the time it may have: that is
   * an answer of its own and says nothing of a right. */
  const read = async (one: (typeof asked)[number]) => {
    for (let tries = 1; ; tries += 1)
      try {
        return await readOnce(one);
      } catch (error) {
        if (
          tries === 3 ||
          (error as { code?: unknown }).code !== 'SOURCE_LIST_TOO_MANY'
        )
          throw error;
      }
  };
  /** Null: the list is not this person's to open. */
  const readOnce = (one: (typeof asked)[number]) =>
    run(async (view): Promise<Told | null> => {
      const withheld = one.figures
        ? await gateway.previewFigures(view as never, one.figures, company)
        : await gateway.previewSourceColumns(view as never, one.what, company);
      if (withheld === null) return null;
      if (one.figures?.every((id) => withheld.has(id)))
        return {
          rows: new Map(),
          partly: true,
          withheld: new Set(one.columns),
        };
      const scope = scopeOf(one.queryId);
      const result = await gateway
        .invoke(
          view as never,
          {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: one.queryId,
            arguments: {
              ...(scope && { [scope]: company }),
              includeArchived: false,
              list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: one.figures ? 25 : 100,
                relationLabels: [],
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                search: one.search,
                sort: [],
                ...(one.figures
                  ? { engine: one.figures }
                  : { source: one.what }),
              },
            },
          } as never,
        )
        .catch((error: Error) => {
          if (error.name === 'SemanticQueryPolicyDeniedError') return null;
          throw error;
        });
      if (result?.listCoverage?.unread)
        throw Object.assign(new Error('a part took too long'), {
          code: 'SOURCE_LIST_TOO_MANY',
        });
      return (
        result && {
          rows: rowsOf(result),
          partly: result.listCoverage?.partly === true,
          withheld,
        }
      );
    });

  /** The right to one list goes, and comes back. */
  const without = async <T>(permissionId: string, work: () => Promise<T>) => {
    const { rows } = await admin.query<Record<string, unknown>>(
      `DELETE FROM platform.current_policy_permission_grants g
         WHERE permission_id = $1 AND revoked_at IS NULL
           AND ($2::text[] IS NULL OR role_id IN (
             SELECT role_id FROM platform.current_policy_roles WHERE role_key = ANY($2)))
           -- A version of a role of the company is never changed; the reader holds none.
           AND ($2::text[] IS NOT NULL OR NOT EXISTS (
             SELECT FROM platform.current_policy_roles r WHERE r.role_id = g.role_id AND r.role_key LIKE 'staff-business:%'))
         RETURNING *`,
      [permissionId, roleKeys],
    );
    try {
      return await work();
    } finally {
      await admin.query(
        'INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_recordset(NULL::platform.current_policy_permission_grants,$1)',
        [JSON.stringify(rows)],
      );
    }
  };

  const problems: string[] = [];
  const permissions = [
    ...new Set(queries.map(({ permissionId }) => permissionId)),
  ];
  const whole = new Map<string, Told>();
  for (const one of asked) {
    const told = await read(one);
    assert.ok(told && !told.partly && told.withheld.size === 0, one.what);
    assert.ok(told.rows.size > 0, `${one.what} has no row to compare`);
    whole.set(one.what, told);
  }
  for (const permissionId of permissions)
    await without(permissionId, async () => {
      for (const one of asked) {
        const all = whole.get(one.what)!;
        const told = await read(one);
        if (!told) continue;
        const say = (words: string) =>
          problems.push(`${one.what} without ${permissionId}: ${words}`);
        const missing = [...all.rows.keys()].filter((id) => !told.rows.has(id));
        if (missing.length && !told.partly && !silent.includes(one.what))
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
            } else if (
              !(
                (values[columnId] ?? null) === null &&
                emptied.includes(columnId)
              ) &&
              !(
                Object.hasOwn(instead, columnId) &&
                values[columnId] === instead[columnId]
              ) &&
              JSON.stringify(values[columnId] ?? null) !==
                JSON.stringify(before[columnId] ?? null)
            )
              say(
                `${columnId} was ${JSON.stringify(before[columnId] ?? null)} and is ${JSON.stringify(values[columnId] ?? null)}`,
              );
        }
      }
    });
  assert.deepEqual([...new Set(problems)], []);
  // And with every right back it is what it was.
  for (const one of asked)
    assert.deepEqual((await read(one))?.rows, whole.get(one.what)!.rows);
  return { asked: asked.map(({ what }) => what), away: permissions.length };
}
