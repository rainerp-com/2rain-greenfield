/**
 * SMART-LIST-1: the list over any engine's source. It names no engine: it takes
 * the declaration out of the release, asks the person's rights to everything it
 * rests on, lets the provider's reader answer in one read-only snapshot, and
 * does the rest in the database: condition, search, order, page, the count of
 * each tab and the totals, all over the same rows, before a page is cut.
 */
import {
  onlyNewestWords,
  untoldWords,
} from '../../canonical-model/src/engine-sources.js';
import type { Pool, PoolClient } from 'pg';

import type { WorkedOutMark } from '../../canonical-model/src/company-code.js';
import {
  operandKey,
  type BoundCondition,
  type ConditionValue,
} from '../../canonical-model/src/condition.js';
import {
  keptWithTheirUnits,
  type EngineColumnDeclaration,
  type ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import { narrowsTo } from '../../canonical-model/src/engine-sources.js';
import { knownForAll } from '../../canonical-model/src/source-list.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import {
  requestDeadline,
  withinTime,
} from '../../runtime/src/request-deadline.js';
import { isAway } from '../../runtime/src/part-reads.js';
import { restsAsker, type RestsAsker } from '../../runtime/src/engine-rests.js';
import { SharedListContractError } from '../../runtime/src/list-behavior/contract.js';
import {
  encodeSharedListCursor,
  SHARED_LIST_RESULT_VERSION,
  type SharedListCoverage,
  type SharedListQueryRequest,
  type SharedListTotal,
} from '../../runtime/src/list-behavior/index.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_RESULT_VERSION,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
  type SourceListReader,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  companyDays,
  conditionSql,
  notComparedSql,
  type ConditionColumn,
} from './condition-sql.js';
import { currentPolicyVersionOf } from './current-policy.js';
import {
  columnText,
  conditionKind,
  engineRelationSql,
} from './engine-relation-sql.js';
import { personOf, SourceListRefusal } from './engine-read-common.js';
import {
  engineSourceReader,
  shownFigureValues,
  type EngineReadAt,
  type EngineRelation,
  type EngineRow,
  type EngineShownAt,
} from './engine-source-reads.js';
import { activeReportCompany } from './grouped-report.js';
import { namedUnder, namedUnderSql } from './record-tree-rows.js';
import { rowsUnder, type RowsUnder } from '../../runtime/src/tree-asked.js';
import {
  verifyReportAuthority,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import {
  readsAreLent,
  withTrustedRequestCheck,
  withTrustedRequestTransaction,
  withoutReadSnapshot,
} from './request-context.js';

const refuse = (subject: string, message: string): never => {
  throw new SharedListContractError(
    'LIST_FIELD_NOT_AUTHORIZED',
    message,
    subject,
  );
};

/** RECORD-PARTS-1: the rows of a source that are about ONE record, for a part
 * of its page; null: a right is missing. The same rights, reader and snapshot
 * as the list over the source. */
export type SourceRowsOfRecord = (
  view: RequestRuntimeView,
  asked: {
    readonly sourceId: string;
    readonly company: string;
    /** Which record; without it all the source's rows (CODE-FLOW-1). */
    readonly entityId?: string;
    readonly recordId?: string;
    /** BANK-RULES-1: these rows alone, by their own IDs. */
    readonly rowIds?: readonly string[];
    /** EXPLAIN-1: of so many days back, where a source goes back by its day. */
    readonly days?: number;
    /** BANK-RULES-1: how it stood at the end of this day, for a source of a day. */
    readonly day?: string;
    /** BANK-RULES-1: the rows of these days alone, first and last with them, and
     * without those that have this value. A column kept from the person: null. */
    readonly among?: {
      readonly dayColumnId: string;
      readonly from?: string;
      readonly to: string;
      readonly but?: { readonly columnId: string; readonly value: string };
    };
    /** BANK-RULES-1: the source as a change says it that nobody agreed to yet,
     * where no list or rule of the running release reads it. The server worked
     * it out; everything it rests on is asked of this person all the same. */
    readonly proposed?: ProvidedSource;
    readonly most: number;
    /** CHAT-BLOCK-1: the last of them in the source's own order, not the first;
     * `before`: the last of those that stand before this row. They are given in
     * the source's order all the same. */
    readonly last?: { readonly before?: string };
  },
) => Promise<{
  readonly columns: readonly EngineColumnDeclaration[];
  /** Columns that are kept from this person. */
  readonly withheld: readonly EngineColumnDeclaration[];
  readonly rows: readonly {
    readonly rowId: string;
    readonly values: EngineRow;
  }[];
  readonly more: boolean;
  /** A part of the source is kept from this person: that is said, never what. */
  readonly leftOut: boolean;
  /** There is something of it in this company that this person may not see; how
   * much stands in `beside`. */
  readonly untold?: true;
  /** BOOKS-EASE-1: what the engine says of these rows. */
  readonly said?: readonly string[];
  /** SOURCES-MORE-1: how far back the rows go, where the source grows for good:
   * as far as it can, because they are of one record alone. */
  readonly reaches?: { readonly days: number; readonly since: string };
  /** CHAT-BLOCK-1: what is this person's and no row here, in the source's own
   * words; only where it is asked about no record, as a list is. */
  readonly beside?: readonly string[];
  /** CODE-READ-1: a company's program gave the rows. It stays beside them. */
  readonly workedOut?: WorkedOutMark;
} | null>;

/** Whether a source has any row in a company, also one this person may not see.
 * Null: that cannot be told, for they may not ask or a part of it is kept. */
export type SourceAny = (
  view: RequestRuntimeView,
  asked: { readonly sourceId: string; readonly company: string },
) => Promise<boolean | null>;

/** The first of so many days, today with them. */
const firstDay = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** What this person may have of one source in one company. */
interface AllowedSource {
  readonly source: ProvidedSource;
  readonly columns: readonly EngineColumnDeclaration[];
  readonly withheld: ReadonlySet<string>;
  readonly partIds: readonly string[];
  readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
  readonly hidden: ReadonlySet<string>;
  /** What is no row here, as it is now; asked only by who says it. */
  readonly beside: () => Promise<{
    readonly untold: number;
    readonly elsewhere: number;
  }>;
}

/** Whether something of a source is not told to this person, as far as its parts
 * and its engine know. A part they have not may hold something, unless the engine
 * looked there and says that it does not. */
const leavesOut = (
  relation: EngineRelation,
  { partIds, source }: Pick<AllowedSource, 'partIds' | 'source'>,
): boolean =>
  relation.kind === 'rows' && relation.whole
    ? false
    : partIds.length < source.parts.length ||
      (relation.kind === 'rows' && relation.partly === true);

export function createSourceListReader(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly policy: (view: RequestRuntimeView) => Promise<CurrentPolicyGateway>;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
  readonly mayDo?: RestsAsker['mayDo'];
  /** Asks the rights of one source in one read, all of them again where one of
   * them changed meanwhile. */
  readonly together?: <T>(
    view: RequestRuntimeView,
    rights: () => Promise<T>,
    /** What is left of the read's time, where it has any. */
    remaining?: () => number,
  ) => Promise<T>;
  /** By a source that says `untold` or `elsewhere`: how many there are of each
   * for this person beside the rows of these parts in the company. */
  readonly beside?: Readonly<
    Record<
      string,
      (
        view: RequestRuntimeView,
        company: string,
        partIds: readonly string[],
      ) => Promise<{ readonly untold: number; readonly elsewhere: number }>
    >
  >;
  /** The acts of this process (`EngineShownAt.acts`). */
  readonly acts?: EngineShownAt['acts'];
  /** The monotonic clock the read is held to. */
  readonly now?: () => number;
}): SourceListReader & {
  readonly rowsOfRecord: SourceRowsOfRecord;
  readonly anyOf: SourceAny;
} {
  const {
    pool,
    queryGateway,
    mayDo,
    acts,
    now = () => performance.now(),
  } = options;
  /** The time of one read, the step before its snapshot (`prepare`) with it. */
  const clock = () => {
    const end = now() + REPORT_READER_POLICY.deadlineMs;
    // Whoever asks may have less time than that.
    const outer = requestDeadline.getStore();
    return () =>
      Math.max(1, Math.floor(Math.min(end - now(), outer?.() ?? Infinity)));
  };

  // One page asks for its menu, its companies, its columns and its rows. What is
  // kept lives as long as the request's view, and tells nothing by itself: the
  // read compares the policy's version in its own snapshot, and asks for the
  // person's authority again after it.
  const asked = new WeakMap<
    RequestRuntimeView,
    Map<string, Promise<AllowedSource | null>>
  >();
  const allowed = async (
    view: RequestRuntimeView,
    sourceId: string,
    company: string,
    /** What is left of the read's time: the questions about rights take of it. */
    remaining: () => number = () => Infinity,
    proposed?: ProvidedSource,
  ): Promise<AllowedSource | null> => {
    const known = asked.get(view) ?? new Map<string, never>();
    asked.set(view, known);
    // What the running release says wins; only what it does not have is proposed.
    const live = declaredSource(view, sourceId);
    const question = JSON.stringify([sourceId, company, !live && !!proposed]);
    let answer = known.get(question);
    if (!answer) {
      answer = askRights(view, live ?? proposed, company, remaining);
      known.set(question, answer);
      // A fault is not an answer: the next one asks again.
      answer.catch(() => known.delete(question));
    }
    const may = await answer;
    if (remaining() <= 1) throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
    return may;
  };
  const declaredSource = (view: RequestRuntimeView, sourceId: string) =>
    (view.engines?.sources ?? []).find((one) => one.sourceId === sourceId);
  const asker = async (view: RequestRuntimeView, company: string) =>
    restsAsker(
      {
        gateway: queryGateway,
        policy: await options.policy(view),
        ...(mayDo && { mayDo }),
      },
      view,
      company,
    );
  /** What each part and column rests on, asked with a memory of its own, so that
   * a second time every question is asked again. */
  const rightsOf = async (
    view: RequestRuntimeView,
    source: ProvidedSource,
    company: string,
    remaining: () => number,
  ) => {
    const ask = await asker(view, company);
    const own = new Map<string, readonly OwnRecordsPlan[]>();
    const hidden = new Set<string>();
    const partIds: string[] = [];
    for (const { partId, rests } of source.parts) {
      if (remaining() <= 1) throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
      const may = await ask(rests);
      if (!may) continue;
      partIds.push(partId);
      may.own.forEach((plans, queryId) => own.set(queryId, plans));
      may.hidden.forEach((fieldId) => hidden.add(fieldId));
    }
    const asked = new Set<string>();
    for (const { columnId, rests } of source.columns)
      if (rests && !(await ask(rests))) asked.add(columnId);
    return { own, hidden, partIds, asked };
  };
  const askRights = async (
    view: RequestRuntimeView,
    source: ProvidedSource | undefined,
    company: string,
    remaining: () => number,
  ): Promise<AllowedSource | null> => {
    if (!source || isAway(view, 'reads', source.sourceId, [company]))
      return null;
    const { sourceId } = source;
    const rights = () => rightsOf(view, source, company, remaining);
    // A source may have a part for every type there is: its questions are asked
    // together. Whether somebody may do an act is asked live, each by itself.
    const acting = [...source.parts, ...source.columns].some(
      ({ rests }) => rests?.operationIds?.length,
    );
    const { own, hidden, partIds, asked } = await (acting || !options.together
      ? rights()
      : options
          .together(
            view,
            rights,
            Number.isFinite(remaining()) ? remaining : undefined,
          )
          .catch((error: unknown) => {
            // One question waited for longer than there was: said as such.
            throw error instanceof Error &&
              'code' in error &&
              error.code === '57014'
              ? new SourceListRefusal('SOURCE_LIST_TOO_MANY')
              : error;
          }));
    const beside = () =>
      options.beside?.[sourceId]?.(view, company, partIds) ??
      Promise.resolve({ untold: 0, elsewhere: 0 });
    // Without a list of its records there is nothing to open, unless something
    // waits here that the person may answer and not see.
    if (partIds.length === 0 && !(source.untold && (await beside()).untold > 0))
      return null;
    const withheld = keptWithTheirUnits(source.columns, asked);
    return {
      source,
      columns: source.columns.filter(({ columnId }) => !withheld.has(columnId)),
      withheld,
      partIds,
      own,
      hidden,
      beside,
    };
  };

  const rowsOfRecord: SourceRowsOfRecord = (view, asked) =>
    withoutReadSnapshot(async () => {
      const { company, sourceId, most } = asked;
      let remaining = clock();
      const may = await allowed(
        view,
        sourceId,
        company,
        remaining,
        asked.proposed,
      );
      if (!may) return null;
      const { source, columns, partIds, own, hidden } = may;
      const { among } = asked;
      if (
        among &&
        [among.dayColumnId, among.but?.columnId].some(
          (id) =>
            id !== undefined &&
            !columns.some(({ columnId }) => columnId === id),
        )
      )
        return null;
      const by =
        asked.entityId === undefined
          ? undefined
          : narrowsTo(source, asked.entityId);
      let leftOut = false as boolean;
      let said: readonly string[] | undefined;
      const storage = await options.storage(view.release.releaseId);
      if ((!by && asked.entityId !== undefined) || !storage)
        throw new SourceListRefusal('SOURCE_LIST_CHANGED');
      const only = by
        ? {
            by: {
              columnId: by,
              values: [`${asked.entityId!} ${asked.recordId!}`],
            },
          }
        : asked.rowIds && { rowIds: asked.rowIds };
      const at = {
        view,
        company,
        pool,
        queryGateway,
        rowsOf: rowsOfRecord,
        ...(acts && { acts }),
      };
      const reader = engineSourceReader(source.provider);
      const before = await once(
        view,
        JSON.stringify([sourceId, company, partIds, only]),
        async () =>
          (await reader.prepare?.({
            ...at,
            declared: { ...source, columns },
            sourceId,
            partIds,
            own,
            hidden,
            remaining,
            ...(only && { only }),
          })) ?? null,
      );
      let reaches: { days: number; since: string } | undefined;
      // A company's own program has a time limit of its own (`company-code.ts`).
      // So has what was read in portions.
      if (before?.kind === 'rows' && (before.workedOut || before.ownTime))
        remaining = clock();
      const rows = await withReportReadSnapshot(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client, held) => {
          if (
            currentPolicyVersionOf(held.policyVersion) !==
            view.entryPolicyVersion
          )
            throw new SourceListRefusal('SOURCE_LIST_CHANGED');
          await client.query("SELECT set_config('statement_timeout',$1,true)", [
            String(Math.min(REPORT_READER_POLICY.statementMs, remaining())),
          ]);
          return withModuleRuntimeRole(client, async () => {
            const days = await companyDays(client, [company]);
            const today = days[0]!.day;
            reaches = source.reaches && {
              days: asked.days ?? source.reaches.most,
              since: firstDay(today, asked.days ?? source.reaches.most),
            };
            const relation =
              before ??
              (await reader.source!(
                {
                  client,
                  view,
                  storage,
                  companies: days,
                  // Only what this person may read is worked out, and the list of
                  // a company says in its columns what is read.
                  declared: { ...source, columns },
                  ...(reaches && {
                    period: { from: reaches.since, to: today },
                  }),
                  ...(source.speaksOf === 'day' && {
                    day: asked.day ?? today,
                  }),
                  person: await personOf(client),
                  own,
                  hidden,
                  remaining,
                },
                sourceId,
                partIds,
                only || undefined,
              ));
            if (relation.kind === 'tooMany')
              throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
            // The engine's own gate says no, or it keeps nothing here yet.
            if (relation.kind === 'refused') {
              if (relation.why === undefined) return null;
              throw new SourceListRefusal('SOURCE_LIST_REFUSED', relation.why);
            }
            said = relation.said;
            leftOut =
              leavesOut(relation, may) ||
              // The engine itself could not tell a part of it.
              (relation.kind === 'rows' &&
                (relation.onlyNewest === true || !!relation.unread?.length));
            const values: unknown[] = [];
            const bind = (value: unknown) => `$${String(values.push(value))}`;
            const { text, columnName } = engineRelationSql(
              relation,
              columns,
              bind,
            );
            const order = source.order
              .filter(({ columnId }) =>
                columns.some((one) => one.columnId === columnId),
              )
              .map(
                ({ columnId, direction }) =>
                  `r.${columnName(columnId)} ${direction === 'descending' ? 'DESC' : 'ASC'} NULLS LAST, `,
              )
              .join('');
            // Narrowed again here, so that a reader that gives more than it was
            // asked for tells nothing of another record.
            const told = `r.row_id${columns
              .map(
                (column) =>
                  `, ${columnText(`r.${columnName(column.columnId)}`, column)} AS ${columnName(column.columnId)}`,
              )
              .join('')}`;
            const from = `FROM (${text}) r ${
              by && only && 'by' in only
                ? `WHERE r.${columnName(by)} = ${bind(only.by.values[0])}`
                : asked.rowIds
                  ? `WHERE r.row_id = ANY(${bind(asked.rowIds)}::text[])`
                  : among
                    ? `WHERE r.${columnName(among.dayColumnId)} <= ${bind(among.to)}::date${among.from ? ` AND r.${columnName(among.dayColumnId)} >= ${bind(among.from)}::date` : ''}${among.but ? ` AND r.${columnName(among.but.columnId)}::text IS DISTINCT FROM ${bind(among.but.value)}` : ''}`
                    : ''
            }`;
            const { last } = asked;
            const found = await client.query<Record<string, string | null>>(
              last
                ? `WITH list_all AS (SELECT ${told}, row_number() OVER (ORDER BY ${order}r.row_id) AS list_no ${from})
                   SELECT * FROM list_all ${last.before === undefined ? '' : `WHERE list_no < (SELECT list_no FROM list_all WHERE row_id = ${bind(last.before)})`}
                    ORDER BY list_no DESC LIMIT ${bind(most + 1)}::int`
                : `SELECT ${told} ${from}
                    ORDER BY ${order}r.row_id LIMIT ${bind(most + 1)}::int`,
              values,
            );
            return found.rows.map((row) => ({
              rowId: row.row_id!,
              values: Object.fromEntries(
                columns.map(({ columnId }) => [
                  columnId,
                  row[columnName(columnId)] ?? null,
                ]),
              ) as EngineRow,
            }));
          });
        },
      );
      if (!rows) return null;
      const page = rows.slice(0, most);
      if (asked.last) page.reverse();
      const late =
        reader.shown &&
        page.length &&
        columns.some(({ known }) => known === 'shown')
          ? await reader.shown(at, sourceId, page)
          : new Map<string, EngineRow>();
      const outside =
        asked.entityId === undefined && (source.untold || source.elsewhere)
          ? await may.beside()
          : null;
      const beside = outside
        ? [
            source.untold && untoldWords(source.untold, outside.untold),
            source.elsewhere &&
              untoldWords(source.elsewhere, outside.elsewhere),
          ].filter((one) => typeof one === 'string')
        : [];
      return {
        columns,
        withheld: source.columns.filter(({ columnId }) =>
          may.withheld.has(columnId),
        ),
        rows: page.map((one) => ({
          ...one,
          values: { ...one.values, ...late.get(one.rowId) },
        })),
        more: rows.length > most,
        leftOut,
        ...(outside && outside.untold > 0 && { untold: true as const }),
        ...(said?.length && { said }),
        ...(reaches && { reaches }),
        ...(beside.length && { beside }),
        ...(before?.kind === 'rows' &&
          before.workedOut && { workedOut: before.workedOut }),
      };
    });

  const anyOf: SourceAny = (view, { sourceId, company }) =>
    withoutReadSnapshot(async () => {
      const remaining = clock();
      const may = await allowed(view, sourceId, company, remaining);
      if (!may) return null;
      const reader = engineSourceReader(may.source.provider);
      if (reader.any) {
        const there = await withReportReadSnapshot(
          pool,
          trustedContextForRequestRuntimeView(view),
          async (client, held) => {
            if (
              currentPolicyVersionOf(held.policyVersion) !==
              view.entryPolicyVersion
            )
              throw new SourceListRefusal('SOURCE_LIST_CHANGED');
            await client.query(
              "SELECT set_config('statement_timeout',$1,true)",
              [String(Math.min(REPORT_READER_POLICY.statementMs, remaining()))],
            );
            return withModuleRuntimeRole(client, () =>
              reader.any!({ client, view, company }, sourceId),
            );
          },
        );
        if (there !== null) return there;
      }
      const read = await rowsOfRecord(view, { sourceId, company, most: 1 });
      // That something is there is known, also where this person may not see it.
      if (read?.rows.length || read?.untold) return true;
      return !read || read.leftOut ? null : false;
    });

  return {
    rowsOfRecord,
    anyOf,
    ...(mayDo && { mayDo }),
    mayFigure: (view, { figureId, provider }, company) =>
      withoutReadSnapshot(
        async () =>
          (await engineSourceReader(provider).mayFigure?.(
            { view, company, pool, queryGateway },
            figureId,
          )) ?? false,
      ),
    shownFigures: (view, { company, figures }, records) =>
      withoutReadSnapshot(async () => {
        const at = {
          view,
          company,
          pool,
          queryGateway,
          rowsOf: rowsOfRecord,
          ...(acts && { acts }),
        };
        const found = new Map<string, EngineRow>();
        for (const { figure } of figures)
          for (const [recordId, row] of await shownFigureValues(
            at,
            figure,
            records,
          ))
            found.set(recordId, { ...found.get(recordId), ...row });
        return found;
      }),
    withheldColumns: async (view, sourceId, company) =>
      (await allowed(view, sourceId, company))?.withheld ?? null,
    opens: async (view, sourceId, company) => {
      const known = asked.get(view)?.get(JSON.stringify([sourceId, company]));
      if (known) return (await known) !== null;
      const source = declaredSource(view, sourceId);
      if (!source || isAway(view, 'reads', sourceId, [company])) return false;
      const ask = await asker(view, company);
      for (const { rests } of source.parts) if (await ask(rests)) return true;
      return false;
    },
    count: async (view, sourceId, company, withinMs) => {
      const soFar: Counted = { count: null, partly: false, waiting: 0 };
      await withoutReadSnapshot(() =>
        withinTime(withinMs, async (remaining) => {
          const may = await allowed(view, sourceId, company, remaining);
          const count =
            may && engineSourceReader(may.source.provider).count?.bind(null);
          if (!may || !count) return;
          if (may.partIds.length < may.source.parts.length) soFar.partly = true;
          const waiting = [...may.partIds];
          soFar.waiting = waiting.length;
          const one = async () => {
            for (
              let partId = waiting.shift();
              partId;
              partId = waiting.shift()
            ) {
              if (remaining() <= 1) return;
              try {
                const found = await count(
                  { view, company, pool, queryGateway, sourceId },
                  partId,
                );
                if (found === null) soFar.partly = true;
                else soFar.count = (soFar.count ?? 0) + found;
                soFar.waiting -= 1;
              } catch {
                // It stays among those that are waited for: the number is not
                // whole, and says so.
              }
            }
          };
          await Promise.all(Array.from({ length: COUNTED_AT_ONCE }, one));
          // Every part answered, and each goes by what is kept from them.
          if (soFar.waiting === 0) soFar.count ??= 0;
        }),
      );
      // What was counted when the work ended or its time was over.
      const { count, partly, waiting } = soFar;
      return count === null ? null : { count, whole: !partly && waiting === 0 };
    },
    read: (view, request) =>
      // The page that shows this may hold a connection of its own; it is given
      // back first, so that nobody waits for a second one while holding one.
      withoutReadSnapshot(async () => {
        const { company, query } = request;
        let remaining = clock();
        const may = await allowed(view, query.source!, company, remaining);
        if (!may) return null;
        // RECORD-TREE-1: rows that name what stands under one record.
        const scope = query.treeScope;
        const under =
          scope &&
          (await rowsUnder(await asker(view, company), view, may.columns, {
            ...scope,
            columnId: scope.relationId ?? '',
          }));
        if (under === null) return null;
        const storage = await options.storage(view.release.releaseId);
        if (!storage) throw new SourceListRefusal('SOURCE_LIST_CHANGED');
        const context = trustedContextForRequestRuntimeView(view);
        const at = {
          view,
          company,
          pool,
          queryGateway,
          rowsOf: rowsOfRecord,
          ...(acts && { acts }),
        };
        const reader = engineSourceReader(may.source.provider);
        // Counted beside the rows, on a connection of its own.
        const { untold, elsewhere } = may.source;
        const besides =
          (untold || elsewhere) && !request.rowsAlone ? may.beside() : null;
        besides?.catch(() => undefined);
        try {
          const text = may.source.answersText ? query.search.trim() : undefined;
          const prepared = await once(
            view,
            JSON.stringify([query.source, company, may.partIds, text]),
            async () =>
              (await reader.prepare?.({
                ...at,
                sourceId: may.source.sourceId,
                partIds: may.partIds,
                own: may.own,
                hidden: may.hidden,
                remaining,
                declared: { ...may.source, columns: may.columns },
                ...(text !== undefined && { text }),
              })) ?? null,
          );
          // A company's own program has a time limit of its own, and what was
          // read in portions took what it needed.
          if (
            prepared?.kind === 'rows' &&
            (prepared.workedOut || prepared.ownTime)
          )
            remaining = clock();
          const answer = await withReportReadSnapshot(
            pool,
            context,
            async (client, held) => {
              if (
                currentPolicyVersionOf(held.policyVersion) !==
                view.entryPolicyVersion
              )
                return null;
              await client.query(
                // A statement of an engine is never compiled, as its own reads
                // are not: a page is read once.
                "SELECT set_config('statement_timeout',$1,true), set_config('jit','off',true)",
                [
                  String(
                    Math.min(REPORT_READER_POLICY.statementMs, remaining()),
                  ),
                ],
              );
              return withModuleRuntimeRole(client, async () =>
                (await activeReportCompany(
                  client,
                  storage.entities,
                  view.tenantId,
                  view.environmentId,
                  company,
                ))
                  ? listRows(
                      client,
                      view,
                      storage,
                      request,
                      may,
                      remaining,
                      prepared,
                      under,
                    )
                  : null,
              );
            },
          );
          // Nothing is shown to a person whose right ended while it was read,
          // nor why there is nothing.
          if (answer)
            await (readsAreLent(pool, context)
              ? withTrustedRequestCheck(pool, context, (client) =>
                  verifyReportAuthority(client, view as never, remaining),
                )
              : withTrustedRequestTransaction(
                  pool,
                  context,
                  (client) =>
                    verifyReportAuthority(client, view as never, remaining),
                  remaining,
                ));
          if (answer && 'why' in answer)
            throw new SourceListRefusal('SOURCE_LIST_REFUSED', answer.why);
          const result = answer;
          const counted = result && (await besides);
          const outside = [
            // That only the newest of too many are here.
            counted && result.listCoverage?.untold,
            counted && untold && untoldWords(untold, counted.untold),
            counted && elsewhere && untoldWords(elsewhere, counted.elsewhere),
            // LOT-TRACE-1: what it says of the words that were typed, such as
            // that it is not all: on the page, in the file and to the assistant.
            // FILE-SEARCH-3: of every source that answers typed words.
            ...((may.source.answersText &&
              prepared?.kind === 'rows' &&
              prepared.said) ||
              []),
          ]
            .filter(Boolean)
            .join(' ');
          const said =
            result && outside
              ? Object.freeze({
                  ...result,
                  listCoverage: Object.freeze({
                    ...result.listCoverage!,
                    untold: outside,
                  }),
                })
              : result;
          return said && reader.shown
            ? await withShown(said, may, (rows) =>
                reader.shown!(at, may.source.sourceId, rows),
              )
            : said;
        } catch (error) {
          if (
            error instanceof Error &&
            'code' in error &&
            error.code === '57014'
          )
            throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
          throw error;
        }
      }),
  };
}

/** Parts counted at a time. */
const COUNTED_AT_ONCE = 4;
interface Counted {
  count: number | null;
  partly: boolean;
  /** Parts that have not answered. */
  waiting: number;
}
/** The answers a page has prepared, for as long as its view lives: the same
 * person, rights and release. */
const prepared = new WeakMap<
  RequestRuntimeView,
  Map<string, Promise<EngineRelation | null>>
>();
function once(
  view: RequestRuntimeView,
  question: string,
  work: () => Promise<EngineRelation | null>,
): Promise<EngineRelation | null> {
  const asked = prepared.get(view) ?? new Map<string, never>();
  prepared.set(view, asked);
  const known = asked.get(question);
  // It may have had less time than this one has: a number on the page is given a
  // second, its list five. What it could not do is no answer for anybody else.
  const again = () => {
    if (asked.get(question) === known) asked.delete(question);
    return once(view, question, work);
  };
  if (known)
    return known.then(
      (answer) => (answer?.kind === 'tooMany' ? again() : answer),
      again,
    );
  const answer = work();
  asked.set(question, answer);
  // A failed step may be asked again.
  answer.catch(() => asked.delete(question));
  return answer;
}

/** The rows of a page with the columns that are known for shown rows only. */
async function withShown(
  result: SemanticQueryResultEnvelope,
  { columns }: AllowedSource,
  shown: (
    rows: readonly { readonly rowId: string; readonly values: EngineRow }[],
  ) => Promise<ReadonlyMap<string, EngineRow>>,
): Promise<SemanticQueryResultEnvelope> {
  const late = new Set(
    columns.flatMap(({ columnId, known }) =>
      known === 'shown' ? [columnId] : [],
    ),
  );
  if (!late.size || !result.records.length) return result;
  const found = await shown(
    result.records.map(({ recordId, values }) => ({
      rowId: recordId,
      values: values as EngineRow,
    })),
  );
  return Object.freeze({
    ...result,
    records: Object.freeze(
      result.records.map((record) =>
        Object.freeze({
          ...record,
          values: Object.freeze({
            ...record.values,
            ...Object.fromEntries(
              Object.entries(found.get(record.recordId) ?? {}).filter(([id]) =>
                late.has(id),
              ),
            ),
          }),
        }),
      ),
    ),
  });
}

async function listRows(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  {
    queryId,
    company,
    query,
  }: {
    readonly queryId: string;
    readonly company: string;
    readonly query: SharedListQueryRequest;
  },
  { source, columns: allowed, partIds, own, hidden }: AllowedSource,
  remaining: () => number,
  prepared: EngineRelation | null,
  under: RowsUnder | undefined,
): Promise<SemanticQueryResultEnvelope | { readonly why: string } | null> {
  const reader = engineSourceReader(source.provider);
  const days = await companyDays(client, [company], query.asOf ?? null);
  const instant =
    query.asOf ??
    (
      await client.query<{ now: Date }>('SELECT transaction_timestamp() AS now')
    ).rows[0]!.now.toISOString();
  // A source that grows for good is asked for its last days, and says so.
  const back = source.reaches && (query.sourceDays ?? source.reaches.days);
  if (
    (query.sourceDays !== undefined && !source.reaches) ||
    (back !== undefined && back > source.reaches!.most)
  )
    refuse(source.sourceId, 'a list goes back as far as its source does');
  const today = days[0]!.day;
  const since = back && firstDay(today, back);
  const at: EngineReadAt = {
    client,
    view,
    storage,
    companies: days,
    ...(since && { period: { from: since, to: today } }),
    person: await personOf(client),
    own,
    hidden,
    remaining,
  };
  // CLOSE-LIST-1: only the rows that name one record, by a column the engine can
  // be narrowed by. They are narrowed again below, whatever it gives.
  const of = query.referenceScope;
  const link =
    of &&
    (source.columns.find(
      ({ columnId, value }) =>
        columnId === of.relationId &&
        value.kind === 'record' &&
        source.narrowedBy?.includes(columnId) &&
        allowed.some((one) => one.columnId === columnId),
    ) ??
      refuse(of.relationId, 'the rows do not name a record by this column'));
  const named =
    link?.value.kind === 'record'
      ? link.value.typeIds.map((typeId) => `${typeId} ${of!.recordId}`)
      : [];
  const only = link && { by: { columnId: link.columnId, values: named } };
  const there = under && (await namedUnder(client, storage, company, under));
  if (there && 'why' in there) return there;
  const relation =
    prepared ?? (await reader.source!(at, source.sourceId, partIds, only));
  if (
    relation.kind === 'tooMany' ||
    (relation.kind === 'rows' && relation.rows.length > source.limits.rows)
  )
    throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
  // The engine's own gate says no, or it keeps nothing here yet.
  if (relation.kind === 'refused')
    return relation.why === undefined ? null : { why: relation.why };

  // What is told of shown rows only is not worked out for the others.
  const late = allowed.filter(
    ({ columnId, known }) =>
      known === 'shown' &&
      relation.kind === 'statement' &&
      Object.values(relation.columns).includes(columnId),
  );
  const columns = allowed.filter((column) => !late.includes(column));
  const values: unknown[] = [];
  const bindTo = (into: unknown[]) => (value: unknown) =>
    `$${String(into.push(value))}`;
  const { text, columnName, apart } = engineRelationSql(
    relation,
    columns,
    bindTo(values),
    late,
  );
  const rowsOf = apart?.rows ?? text;
  const byId = new Map(allowed.map((column) => [column.columnId, column]));
  const columnFor = (fieldId: string): EngineColumnDeclaration => {
    const column = byId.get(fieldId);
    return column && knownForAll(column)
      ? column
      : refuse(fieldId, 'a list goes by a column its source declares');
  };
  const sqlOf = (fieldId: string) =>
    `r.${columnName(columnFor(fieldId).columnId)}`;
  /** The unit or currency beside a value: SQL, or null when there is none. */
  const besideOf = ({ value }: EngineColumnDeclaration, bind: Bind) => {
    const beside =
      value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity' || value.kind === 'count'
          ? value.unit
          : null;
    if (beside === null) return null;
    return typeof beside === 'string'
      ? `${bind(beside)}::text`
      : `r.${columnName(beside.columnId)}`;
  };
  const conditionColumn =
    ({ currencies = [] }: BoundCondition) =>
    (operand: ConditionValue['operand']): ConditionColumn => {
      if (operand.kind !== 'engine')
        return refuse(
          operandKey(operand),
          'a list goes by a column its source declares',
        );
      // Whether a row has a record at all may be asked of its record column.
      const column =
        byId.get(operand.valueId) ??
        refuse(operand.valueId, 'a list goes by a column its source declares');
      if (column.known === 'shown') return columnFor(operand.valueId) as never;
      const by = currencies.find(({ of }) => of === operand.valueId)?.by;
      return {
        sql: `r.${columnName(column.columnId)}`,
        as: conditionKind(column),
        ...(by !== undefined && { currency: sqlOf(by) }),
      };
    };
  const kept = (condition: BoundCondition | undefined, bind: Bind) =>
    condition
      ? conditionSql(condition.where, {
          column: conditionColumn(condition),
          bind,
          days,
          refuse: (message) => refuse(source.sourceId, message),
        })
      : 'true';
  const searched = (bind: Bind): string => {
    const wanted = query.search.trim();
    if (wanted === '' || source.answersText) return 'true';
    const like = bind(
      `${query.matchMode !== 'prefix' ? '%' : ''}${wanted.replaceAll(/[\\%_]/gu, '\\$&')}%`,
    );
    const found = columns.flatMap((column) => {
      if (!knownForAll(column)) return [];
      const sql = `r.${columnName(column.columnId)}`;
      if (column.value.kind === 'text') return [`${sql} ILIKE ${like}`];
      if (column.value.kind !== 'choice') return [];
      // A person searches for what they read, not for an option's ID.
      const options = column.value.options.filter(({ label }) =>
        query.matchMode !== 'prefix'
          ? label.toLowerCase().includes(wanted.toLowerCase())
          : label.toLowerCase().startsWith(wanted.toLowerCase()),
      );
      return options.length
        ? [`${sql} = ANY(${bind(options.map((one) => one.optionId))}::text[])`]
        : [];
    });
    return found.length ? `(${found.join(' OR ')})` : 'false';
  };
  const order = (
    query.sort.length
      ? query.sort
      : source.order.flatMap(({ columnId, direction }) =>
          byId.has(columnId) ? [{ fieldId: columnId, direction }] : [],
        )
  )
    .map(
      ({ fieldId, direction }) =>
        `${sqlOf(fieldId)} ${direction === 'descending' ? 'DESC' : 'ASC'} NULLS LAST, `,
    )
    .join('');
  const bind = bindTo(values);
  const words = searched(bind);
  const kinds = [
    ...(words === 'true' ? [] : [words]),
    ...(link
      ? [`r.${columnName(link.columnId)} = ANY(${bind(named)}::text[])`]
      : []),
    ...(there
      ? [namedUnderSql(there, `r.${columnName(there.columnId)}`, bind)]
      : []),
  ];
  const wanted = kinds.join(' AND ') || 'true';
  const isKept = kept(query.conditions, bind);
  const elsewhere = query.conditions
    ? notComparedSql(query.conditions.where, {
        column: conditionColumn(query.conditions),
        bind,
      })
    : null;
  const totals = (query.totals ?? []).map((fieldId) => {
    const column = columnFor(fieldId);
    return column.adds
      ? column
      : refuse(fieldId, 'a column that cannot be added up');
  });
  // The engine's rows are worked out once: the page, how many there are, each
  // tab and the totals all read the same ones, in this one statement.
  const counted = await client.query<{
    every: string;
    total: string;
    elsewhere: string;
    views: string[];
    sums: { at: number; in: string | null; value: string }[] | null;
    page: Record<string, string | null>[] | null;
    later: Record<string, string | null>[] | null;
  }>(
    // Copied once: a search alone needs the rows before it as well. A page is
    // cut first and written out after, so that no other row is.
    `WITH ${apart ? `${apart.steps},` : ''} ${
      wanted === 'true'
        ? `list_kept AS MATERIALIZED (SELECT r.*, ${isKept} AS is_kept FROM (${rowsOf}) r)`
        : `list_rows AS MATERIALIZED (${rowsOf}),
          list_kept AS MATERIALIZED (SELECT r.*, ${isKept} AS is_kept FROM list_rows r WHERE ${wanted})`
    },
          list_page AS MATERIALIZED (SELECT r.row_id, r.version${columns
            .map(
              (column) =>
                `, ${columnText(`r.${columnName(column.columnId)}`, column)} AS ${columnName(column.columnId)}`,
            )
            .join('')}, row_number() OVER (ORDER BY ${order}r.row_id) AS row_at
             FROM (SELECT * FROM list_kept r WHERE r.is_kept
                    ORDER BY ${order}r.row_id
                    LIMIT ${bind(query.effectivePageSize + 1)}::int OFFSET ${bind(query.pageOffset)}::int) r)
     SELECT (SELECT count(*) FROM (SELECT 1 FROM ${wanted === 'true' ? 'list_kept' : 'list_rows'} LIMIT ${bind(source.limits.rows + 1)}::int) limited)::text AS every,
            count(*) FILTER (WHERE r.is_kept)::text AS total,
            count(*) FILTER (WHERE NOT r.is_kept AND ${elsewhere ?? 'false'})::text AS elsewhere,
            ARRAY[${(query.viewCounts ?? [])
              .map(
                ({ conditions }) =>
                  `count(*) FILTER (WHERE ${kept(conditions, bind)})::text`,
              )
              .join(', ')}]::text[] AS views,
            ${
              totals.length
                ? `(SELECT jsonb_agg(to_jsonb(added)) FROM (${totals
                    .map(
                      (column, index) =>
                        `SELECT ${String(index)} AS at, ${besideOf(column, bind) ?? 'NULL::text'} AS "in", trim_scale(sum(r.${columnName(column.columnId)}))::text AS value FROM list_kept r WHERE r.is_kept AND r.${columnName(column.columnId)} IS NOT NULL GROUP BY 2`,
                    )
                    .join(' UNION ALL ')} ORDER BY 1, 2) added)`
                : 'NULL::jsonb'
            } AS sums,
            (SELECT jsonb_agg(to_jsonb(p) ORDER BY row_at) FROM list_page p) AS page,
            ${
              apart && late.length
                ? `(SELECT jsonb_agg(to_jsonb(l)) FROM (SELECT t.row_id${late
                    .map(
                      (column) =>
                        `, ${columnText(`t.${columnName(column.columnId)}`, column)} AS ${columnName(column.columnId)}`,
                    )
                    .join(
                      '',
                    )} FROM (${apart.later}) t WHERE t.row_id IN (SELECT row_id FROM list_page)) l)`
                : 'NULL::jsonb'
            } AS later
       FROM list_kept r`,
    values,
  );
  const count = counted.rows[0]!;
  if (Number(count.every) > source.limits.rows)
    throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
  const totalCount = Number(count.total);
  const page = count.page ?? [];
  const hasMore = page.length > query.effectivePageSize;
  const shownRows = page.slice(0, query.effectivePageSize).map((row) => ({
    rowId: row.row_id!,
    version: row.version,
    values: Object.fromEntries(
      columns.map(({ columnId }) => [
        columnId,
        row[columnName(columnId)] ?? null,
      ]),
    ) as EngineRow,
  }));
  const afterwards = new Map<string, EngineRow>();
  const add = (
    rows: readonly Record<string, string | null>[],
    nameOf: (columnId: string) => string,
  ) => {
    for (const row of rows)
      afterwards.set(
        row.row_id!,
        Object.fromEntries(
          late.map(({ columnId }) => [columnId, row[nameOf(columnId)] ?? null]),
        ),
      );
  };
  if (apart) add(count.later ?? [], columnName);
  else if (late.length && shownRows.length) {
    const rowIds = shownRows.map(({ rowId }) => rowId);
    // Asked again for these rows alone, in the same snapshot.
    const these = await reader.source!(at, source.sourceId, partIds, {
      rowIds,
    });
    if (these.kind === 'tooMany')
      throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
    // It answered a moment ago, in this snapshot.
    if (these.kind === 'refused')
      throw new SourceListRefusal('SOURCE_LIST_CHANGED');
    const lateValues: unknown[] = [];
    const lateBind = bindTo(lateValues);
    const told = engineRelationSql(these, late, lateBind);
    const { rows } = await client.query<Record<string, string | null>>(
      `SELECT l.row_id${late
        .map(
          (column) =>
            `, ${columnText(`l.${told.columnName(column.columnId)}`, column)} AS ${told.columnName(column.columnId)}`,
        )
        .join('')} FROM (${told.text}) l
        WHERE l.row_id = ANY(${lateBind(rowIds)}::text[])`,
      lateValues,
    );
    add(rows, told.columnName);
  }
  const records = shownRows.map(({ rowId, version, values: before }) => {
    const known = { ...before, ...afterwards.get(rowId) };
    return Object.freeze({
      archived: false,
      entityId: source.sourceId,
      recordId: rowId,
      revision: 1,
      ...(typeof version === 'string' && { rowVersion: version }),
      values: Object.freeze(known),
    });
  });
  const listCoverage: SharedListCoverage = Object.freeze({
    effectivePageSize: query.effectivePageSize,
    hasMore,
    includeArchived: query.includeArchived,
    matchMode: query.matchMode,
    nextCursor: hasMore
      ? encodeSharedListCursor(
          queryId,
          query,
          query.pageOffset + records.length,
          instant,
        )
      : null,
    pageOffset: query.pageOffset,
    parentScope: query.parentScope,
    ...(of && { referenceScope: of }),
    ...(query.treeScope && { treeScope: query.treeScope }),
    source: source.sourceId,
    on: { day: days[0]!.day, zone: days[0]!.zone },
    ...(query.conditions ? { conditions: query.conditions } : {}),
    ...(Number(count.elsewhere)
      ? { notCompared: Number(count.elsewhere) }
      : {}),
    ...(leavesOut(relation, { partIds, source }) || under?.partly
      ? { partly: true as const }
      : {}),
    ...(relation.kind === 'rows' && relation.onlyNewest
      ? { untold: onlyNewestWords(source.limits.rows) }
      : {}),
    ...(relation.kind === 'rows' && relation.more
      ? { more: true as const }
      : {}),
    ...(relation.kind === 'rows' && relation.sure && totalCount === 1
      ? { sure: true as const }
      : {}),
    // By name, and only of what this person may read.
    ...(relation.kind === 'rows' && relation.unread?.length
      ? {
          unread: source.parts.flatMap(({ partId, label }) =>
            partIds.includes(partId) && relation.unread!.includes(partId)
              ? [label]
              : [],
          ),
        }
      : {}),
    ...(relation.kind === 'rows' && relation.notYet?.length
      ? {
          notYet: source.parts.flatMap(({ partId, label }) =>
            partIds.includes(partId) && relation.notYet!.includes(partId)
              ? [label]
              : [],
          ),
        }
      : {}),
    ...(back && since ? { reaches: { days: back, since } } : {}),
    ...(relation.kind === 'rows' && relation.workedOut
      ? { workedOut: relation.workedOut }
      : {}),
    ...(query.viewCounts
      ? {
          viewCounts: query.viewCounts.map((one, index) => ({
            ...one,
            totalCount: Number(count.views[index]),
          })),
        }
      : {}),
    ...(query.totals
      ? {
          totals: query.totals.map((fieldId, index): SharedListTotal => ({
            fieldId,
            sums: (count.sums ?? [])
              .filter((sum) => sum.at === index)
              .map(({ in: unit, value }) => ({ in: unit, value })),
          })),
        }
      : {}),
    ...(query.outputMode ? { outputMode: query.outputMode } : {}),
    projectedSearchValueCount: 0,
    requestedPageSize: query.requestedPageSize,
    returnedCount: records.length,
    schemaVersion: SHARED_LIST_RESULT_VERSION,
    search: query.search,
    sort: query.sort,
    totalCount,
    truncatedByMaximum: query.truncatedByMaximum,
  });
  return Object.freeze({
    kind: 'semanticQueryResult',
    outcome: 'exact',
    queryId,
    records: Object.freeze(records),
    schemaVersion: SEMANTIC_QUERY_RESULT_VERSION,
    listCoverage,
    unsupportedReason: null,
  });
}
type Bind = (value: unknown) => string;
