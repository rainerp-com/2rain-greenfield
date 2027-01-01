/**
 * RECORD-TREE-3: what stands directly under one record of a tree, as one person
 * may know it: a page of it, never the whole tree.
 *
 * The walk (`record-tree-walk.ts`) says which records stand there; whether this
 * person may be told of one is said by the list of its own type and by nothing
 * else, so own records only, hidden records and companies hold here as they do
 * in that list. Where one is kept from them, what they may open below it is
 * told under a line without a name, a type or an ID; that there may be more is
 * for whoever shows this to say each time, not only when it is so.
 */
import type { Pool, PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  pinnedRecordTrees,
  RECORD_TREE_LEVELS,
  type BoundRecordTree,
} from '../../canonical-model/src/record-tree.js';
import { isCompanyEntity } from '../../canonical-model/src/role-choices.js';
import type { CurrentPolicyGateway } from '../../runtime/src/request-runtime-view.js';
import { fullRight } from '../../runtime/src/tree-asked.js';
import {
  encodeSharedListCursor,
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
  type SharedListQueryRequest,
} from '../../runtime/src/list-behavior/index.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { fieldsHiddenFromRoles } from '../../runtime/src/role-reads.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { listOfType, type ListQuery } from './record-choices.js';
import { recordLabelFields } from './record-labels.js';
import {
  RECORD_TREE_READ_LIMIT,
  stepBelow,
  treeTypes,
  type RecordBelow,
  type TreeType,
} from './record-tree-walk.js';
import { withTrustedRequestRead } from './request-context.js';

/** What one level shows at a time. */
export const TREE_PAGE = 50;
/** Of records kept from a person, one page looks past at most so many. */
export const TREE_KEPT_AT_MOST = 1_000;
/** A list is asked for at most so many records by their IDs. */
const BY_ID = 100;

export interface TreeRecord {
  readonly record: SemanticRecordDto;
  /** The link it stands there by. */
  readonly relationId: string;
  /** Null where all companies share it. */
  readonly company: string | null;
}
export interface TreeLevel {
  readonly rows: readonly TreeRecord[];
  /** There are more after these. */
  readonly more: boolean;
  /** Archived ones this person may open, that were not asked for. */
  readonly archived: number;
  /** What they may open under records that are kept from them; the first ones. */
  readonly behind: {
    readonly rows: readonly TreeRecord[];
    readonly more: boolean;
  };
}
export interface TreeAsk {
  readonly treeId: string;
  readonly entityId: string;
  readonly recordId: string;
  /** Of the record; a page of one that all companies share may say one too, so
   * whose it is goes by its type. */
  readonly company: string | null;
  /** So many are left out before the first one. */
  readonly from: number;
  readonly archived: boolean;
}
export interface RecordTreeLevels {
  /** `withheld`: where a record stands is told of it, so this person has to have
   * the full right to its type. A name or a tick of it is not enough. */
  level(
    view: RequestRuntimeView,
    /** One that this person was shown: it is not asked again here. */
    ask: TreeAsk,
  ): Promise<TreeLevel | 'withheld' | null>;
  /** The types and links by which a list can be kept to what stands under a
   * record of this type (`treeScope`), of those this person may list. */
  listsUnder(
    view: RequestRuntimeView,
    ask: Pick<TreeAsk, 'treeId' | 'entityId' | 'company'>,
  ): Promise<readonly TreeList[]>;
}
/** `by`: its records do not stand there, but this link of theirs names one. */
export interface TreeList {
  readonly entityId: string;
  readonly by?: string;
}

export const treeOfView = (
  view: RequestRuntimeView,
  treeId: string,
): BoundRecordTree | undefined =>
  pinnedRecordTrees(view.projections.surface.payload).find(
    (one) => one.treeId === treeId,
  );

export function recordTreeLevels(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly policy: CurrentPolicyGateway;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}): RecordTreeLevels {
  const { pool, queryGateway } = options;

  /** One page of a type's own list, in one company where it has one. */
  const listed = async (
    view: RequestRuntimeView,
    query: ListQuery,
    company: string | null,
    narrowed: Pick<SharedListQueryRequest, 'referenceScope' | 'recordIds'>,
    page: {
      readonly from: number;
      readonly size: number;
      readonly archived: boolean;
    },
  ) => {
    const { title, code } = recordLabelFields(view, query.sourceEntityId);
    const name = [title, code].find((field) =>
      query.selections?.some(({ fieldId }) => fieldId === field),
    );
    const base = {
      matchMode: 'substring' as const,
      relationLabels: [],
      search: '',
      sort: name ? [{ fieldId: name, direction: 'ascending' as const }] : [],
      ...narrowed,
    };
    const size = Math.min(page.size, query.maximumResultCount);
    const scope = query.legalEntityScope;
    const { records, listCoverage } = requireSharedListResult(
      await queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          includeArchived: page.archived,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            ...base,
            pageSize: size,
            cursor: page.from
              ? encodeSharedListCursor(
                  query.queryId,
                  {
                    schemaVersion: SHARED_LIST_QUERY_VERSION,
                    ...base,
                    cursor: null,
                    includeArchived: page.archived,
                    pageOffset: page.from,
                    parentScope: null,
                    effectivePageSize: size,
                    requestedPageSize: size,
                    truncatedByMaximum: false,
                  },
                  page.from,
                )
              : null,
          },
        },
      } as never),
    );
    const asked = narrowed.referenceScope;
    if (
      asked &&
      (listCoverage.referenceScope?.recordId !== asked.recordId ||
        listCoverage.referenceScope.relationId !== asked.relationId)
    )
      throw new Error('The list was not kept to what stands in the record.');
    return {
      records: records as readonly SemanticRecordDto[],
      total: listCoverage.totalCount,
    };
  };

  /** The list of a type this person may read as a whole in a company, else
   * null; asked once for a page. */
  const lists = new WeakMap<object, Map<string, Promise<ListQuery | null>>>();
  const listFor = (
    view: RequestRuntimeView,
    entityId: string,
    company: string | null,
  ): Promise<ListQuery | null> => {
    const known =
      lists.get(view) ?? new Map<string, Promise<ListQuery | null>>();
    lists.set(view, known);
    const key = `${entityId} ${company ?? ''}`;
    let found = known.get(key);
    if (!found) {
      const query = listOfType(view, entityId);
      found =
        !query || (query.legalEntityScope && company === null)
          ? Promise.resolve(null)
          : fullRight(
              queryGateway.askRests(view as never, company ?? ''),
              view,
              entityId,
            ).then((own) => (own ? query : null));
      known.set(key, found);
    }
    return found;
  };
  /** Of a record all companies share: each company this person may read one of
   * these types in. What another one has there is theirs. */
  const companiesOf = async (
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    types: readonly TreeType[],
  ): Promise<readonly string[]> => {
    const entity = storage.entities.find(({ entityId }) =>
      isCompanyEntity(entityId),
    );
    if (!entity) return [];
    const all = await read(view, (client) => everyRecord(client, entity));
    const may = await Promise.all(
      all.map(async (company) => {
        for (const type of types)
          if (
            type.company !== null &&
            (await listFor(view, type.entityId, company))
          )
            return company;
        return null;
      }),
    );
    return may.flatMap((one) => one ?? []);
  };
  const read = <T>(
    view: RequestRuntimeView,
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client, snapshot) =>
        snapshot
          ? work(client)
          : withModuleRuntimeRole(client, () => work(client)),
      MODULE_RUNTIME_READ_ROLE,
    );

  const hiddenLinks = async (
    view: RequestRuntimeView,
    links: readonly string[],
    companies: readonly string[],
  ) =>
    new Set(
      await fieldsHiddenFromRoles(options.policy, view, links, companies),
    );

  const level: RecordTreeLevels['level'] = async (view, ask) => {
    const tree = treeOfView(view, ask.treeId);
    const storage = await options.storage(view.release.releaseId);
    if (!tree || !storage) return null;
    const types = treeTypes(storage, tree);
    const at = types.findIndex(({ entityId }) => entityId === ask.entityId);
    if (at < 0 || !types.some(({ links }) => links.some(({ to }) => to === at)))
      return null;
    const company = types[at]!.company === null ? null : ask.company;
    if (!(await listFor(view, ask.entityId, company))) return 'withheld';
    const companies =
      company === null ? await companiesOf(view, storage, types) : [company];
    // A link that is hidden from this person tells nothing here either.
    const hidden = await hiddenLinks(
      view,
      tree.links.map(({ relationId }) => relationId),
      companies,
    );
    const open = new Set(
      tree.links.flatMap(({ relationId }) =>
        hidden.has(relationId) ? [] : [relationId],
      ),
    );
    const below = (level: readonly RecordBelow[], atMost: number) =>
      read(view, (client) =>
        stepBelow(client, types, level, atMost, { companies, by: open }),
      );
    const listOf = (t: number, of: string | null) =>
      listFor(view, types[t]!.entityId, of);

    const direct = await below(
      [{ t: at, id: ask.recordId, company, d: 0 }],
      RECORD_TREE_READ_LIMIT,
    );

    const rows: TreeRecord[] = [];
    let seen = 0;
    let archived = 0;
    /** Those that are there and that no list of this person answers with. */
    const kept: RecordBelow[] = [];
    for (const [t, type] of types.entries())
      for (const { relationId, to } of type.links) {
        if (to !== at || !open.has(relationId)) continue;
        for (const company of type.company === null ? [null] : companies) {
          const there = direct.filter(
            (one) =>
              one.t === t &&
              one.relationId === relationId &&
              one.company === company,
          );
          if (!there.length) continue;
          const query = await listOf(t, company);
          if (!query) {
            kept.push(...there);
            continue;
          }
          const narrowed = {
            referenceScope: { relationId, recordId: ask.recordId },
          };
          const wanted = TREE_PAGE - rows.length;
          const page = await listed(view, query, company, narrowed, {
            from: wanted ? Math.max(0, ask.from - seen) : 0,
            size: wanted || 1,
            archived: ask.archived,
          });
          if (wanted)
            for (const record of page.records.slice(0, wanted))
              rows.push({ record, relationId, company });
          seen += page.total;
          if (page.total === there.length) continue;
          const all = ask.archived
            ? page.total
            : (
                await listed(view, query, company, narrowed, {
                  from: 0,
                  size: 1,
                  archived: true,
                })
              ).total;
          archived += all - page.total;
          if (all < there.length) kept.push(...there);
        }
      }

    /** Of these, the ones this person may open, by the list of their type. */
    const mayOpen = async (
      level: readonly Pick<RecordBelow, 't' | 'id' | 'company'>[],
    ) => {
      const found = new Map<string, SemanticRecordDto>();
      for (const [t] of types.entries())
        for (const company of [
          ...new Set(
            level.flatMap((one) => (one.t === t ? [one.company] : [])),
          ),
        ]) {
          const query = await listOf(t, company);
          if (!query) continue;
          const ids = [
            ...new Set(
              level.flatMap((one) =>
                one.t === t && one.company === company ? [one.id] : [],
              ),
            ),
          ];
          const most = Math.min(BY_ID, query.maximumResultCount);
          for (let k = 0; k < ids.length; k += most)
            for (const record of (
              await listed(
                view,
                query,
                company,
                { recordIds: ids.slice(k, k + most) },
                { from: 0, size: most, archived: true },
              )
            ).records)
              found.set(keyOf({ t, company, id: record.recordId }), record);
        }
      return found;
    };

    const behind: TreeRecord[] = [];
    let looked = 0;
    let level: readonly RecordBelow[] = kept;
    for (let d = 0; level.length && d < RECORD_TREE_LEVELS; d += 1) {
      // Only one with something under it can hide anything.
      const under = await below(level, RECORD_TREE_READ_LIMIT);
      const above = [
        ...new Map(under.map((one) => [keyOf(one.above), one.above])).values(),
      ];
      looked += above.length;
      // Nothing is told as the whole: that there may be more is always said.
      if (looked > TREE_KEPT_AT_MOST) break;
      // Those below the first level were found to be kept already.
      const theirs = d === 0 ? await mayOpen(above) : new Map();
      const next = under.filter((one) => !theirs.has(keyOf(one.above)));
      looked += next.length;
      if (looked > TREE_KEPT_AT_MOST) break;
      const told = await mayOpen(next);
      for (const one of next) {
        const record = told.get(keyOf(one));
        if (!record) continue;
        if (record.archived && !ask.archived) archived += 1;
        else
          behind.push({
            record,
            relationId: one.relationId,
            company: one.company,
          });
      }
      level = next.filter((one) => !told.has(keyOf(one)));
    }
    return {
      rows,
      more: seen > ask.from + rows.length,
      archived,
      behind: {
        rows: behind.slice(0, TREE_PAGE),
        more: behind.length > TREE_PAGE,
      },
    };
  };

  const listsUnder: RecordTreeLevels['listsUnder'] = async (
    view,
    { treeId, entityId, company },
  ) => {
    const tree = treeOfView(view, treeId);
    const storage = await options.storage(view.release.releaseId);
    if (!tree || !storage) return [];
    // What can stand under a record of this type, at any depth.
    const below = new Set<string>();
    for (let to = [entityId]; to.length;) {
      const next = tree.links.flatMap((link) =>
        to.includes(link.to) && !below.has(link.from) ? [link.from] : [],
      );
      for (const one of next) below.add(one);
      to = next;
    }
    const leads = new Set(tree.links.map(({ relationId }) => relationId));
    const lines = new Set(
      storage.relations.flatMap((one) =>
        one.ownership === 'parentScopedChild' ? [one.sourceEntityId] : [],
      ),
    );
    const naming = storage.relations.filter(
      (one) =>
        one.ownership === 'reference' &&
        !leads.has(one.relationId) &&
        !lines.has(one.sourceEntityId) &&
        (one.targetEntityId === entityId || below.has(one.targetEntityId)),
    );
    const hidden = await hiddenLinks(
      view,
      naming.map(({ relationId }) => relationId),
      company === null ? [] : [company],
    );
    const asked: TreeList[] = [
      ...[...below].sort().map((one) => ({ entityId: one })),
      ...naming
        .filter(({ relationId }) => !hidden.has(relationId))
        .map(({ relationId, sourceEntityId }) => ({
          entityId: sourceEntityId,
          by: relationId,
        })),
    ];
    // A list by a link tells where the linked record stands, and any of them
    // where the one at the top does: each takes the right to those lists too.
    const linkedType = new Map(
      naming.map((one) => [one.relationId, one.targetEntityId]),
    );
    const may = new Map<string, boolean>();
    for (const type of new Set([
      entityId,
      ...asked.map((one) => one.entityId),
      ...linkedType.values(),
    ]))
      may.set(
        type,
        (await listFor(
          view,
          type,
          listOfType(view, type)?.legalEntityScope ? company : null,
        )) !== null,
      );
    return may.get(entityId)
      ? asked.filter(
          ({ entityId: type, by }) =>
            may.get(type) && (by === undefined || may.get(linkedType.get(by)!)),
        )
      : [];
  };
  return { level, listsUnder };
}

async function everyRecord(
  client: PoolClient,
  entity: StorageTargetPayloadV1['entities'][number],
): Promise<readonly string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT c."${entity.recordIdentity.column}"::text AS id
       FROM north_star_module."${entity.physicalTableName}" c
      WHERE c.tenant_id = north_star_internal.trusted_tenant_id()
        AND c.environment_id = north_star_internal.trusted_environment_id()
      ORDER BY 1`,
  );
  return rows.map(({ id }) => id);
}
const keyOf = ({
  t,
  company,
  id,
}: Pick<RecordBelow, 't' | 'id' | 'company'>): string =>
  `${String(t)} ${company ?? ''} ${id}`;
