/**
 * RECORD-TREE-1: what "everything under this record" asks for, before any row is
 * read: which tree and which way is meant, and whether this person may be told.
 * One place for a list, for the rows of an engine and for a report over them; it
 * reads no record.
 */
import type { EngineColumnDeclaration } from '../../canonical-model/src/engine-sources.js';
import {
  pinnedRecordTrees,
  type BoundRecordTree,
} from '../../canonical-model/src/record-tree.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { SourceUnder } from '../../canonical-model/src/source-ask.js';
import type { restsAsker } from './engine-rests.js';
import { SharedListContractError } from './list-behavior/contract.js';
import type { SharedListTreeScope } from './list-behavior/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';
import { registeredQueryFromPinnedView } from './semantic-query-gateway.js';

const localName = (id: string) => id.slice(id.lastIndexOf('.') + 1);
/** An ID as the assistant writes it: whole, or its last part. */
const same = (id: string, asked: string) =>
  id === asked || localName(id) === asked;

type ListOf = (entityId: string) => string | undefined;
/** The links of a tree whose both ends this person may list. */
export const openLinks = (tree: BoundRecordTree, listOf: ListOf) =>
  tree.links.filter(({ from, to }) => listOf(from) && listOf(to));

/** What was asked for in words, as a list takes it; a text says what is missing. */
export function askedUnder(
  trees: readonly BoundRecordTree[],
  listOf: ListOf,
  rows: {
    /** The type of the rows; null where they are no records of one type. */
    readonly entityId: string | null;
    /** What the rows name, with the type each leads to. */
    readonly links: readonly {
      readonly relationId: string;
      readonly to: string;
    }[];
  },
  asked: Readonly<Record<string, ImmutableJsonValue>>,
): SharedListTreeScope | string {
  const { recordId, type, tree: named, link } = asked;
  if (typeof recordId !== 'string' || typeof type !== 'string')
    return 'under is {"type", "recordId"}: the record type and the id of the record at the top';
  const typesOf = (tree: BoundRecordTree) => [
    ...new Set(openLinks(tree, listOf).flatMap(({ from, to }) => [from, to])),
  ];
  interface Fit {
    readonly tree: BoundRecordTree;
    readonly top: string;
    readonly relationId?: string;
  }
  const fits = trees.flatMap((tree): readonly Fit[] => {
    if (typeof named === 'string' && !same(tree.treeId, named)) return [];
    const types = typesOf(tree);
    const top = types.find((one) => same(one, type));
    if (top === undefined) return [];
    if (
      link === undefined &&
      rows.entityId !== null &&
      types.includes(rows.entityId)
    )
      return [{ tree, top }];
    // A column that names records of several types is one way, not several.
    return [
      ...new Set(
        rows.links
          .filter(
            ({ relationId, to }) =>
              types.includes(to) &&
              (typeof link !== 'string' || same(relationId, link)),
          )
          .map(({ relationId }) => relationId),
      ),
    ].map((relationId) => ({ tree, top, relationId }));
  });
  if (fits.length === 0)
    return `no tree has records of ${type} above the rows of this list`;
  if (fits.length > 1)
    return `more than one way leads there; say which: ${fits
      .map(({ tree, relationId }) =>
        JSON.stringify({
          tree: localName(tree.treeId),
          ...(relationId && { link: localName(relationId) }),
        }),
      )
      .join(' or ')}`;
  const { tree, top, relationId } = fits[0]!;
  const queryId = listOf(top);
  if (!queryId) return `the list of ${type} is not open to this person`;
  return {
    treeId: tree.treeId,
    queryId,
    recordId: recordId.toLowerCase(),
    ...(relationId && { relationId }),
  };
}

type Ask = ReturnType<typeof restsAsker>;
/** The type's own whole list, where the design has it. */
function listOfType(view: RequestRuntimeView, entityId: string) {
  const list = registeredQueryFromPinnedView(
    view as never,
    `${entityId.replace(':entity.', ':query.')}_list`,
  );
  return list?.queryType === 'list' &&
    list.sourceEntityId === entityId &&
    list.lifecycle === 'active' &&
    list.tier === 'q0'
    ? list
    : undefined;
}
/** What keeps this person to their own in the type's whole list; null: that list
 * is not open to them. A name or a tick is not enough: where a record stands is
 * told of the record. */
export async function fullRight(
  ask: Ask,
  view: RequestRuntimeView,
  entityId: string,
): Promise<readonly OwnRecordsPlan[] | null> {
  const list = listOfType(view, entityId);
  if (!list) return null;
  const { queryId } = list;
  const may = await ask({
    fieldIds: [],
    ...(list.legalEntityScope
      ? { queryIds: [queryId] }
      : { queryIds: [], sharedQueryIds: [queryId] }),
  });
  return may && (may.own.get(queryId) ?? []);
}

/** The lists of the types in a tree that are open to this person as a whole. */
export async function openTreeLists(
  ask: Ask,
  view: RequestRuntimeView,
): Promise<ListOf> {
  const lists = new Map<string, string>();
  const types = pinnedRecordTrees(view.projections.surface.payload).flatMap(
    ({ links }) => links.flatMap(({ from, to }) => [from, to]),
  );
  for (const entityId of new Set(types))
    if (await fullRight(ask, view, entityId))
      lists.set(entityId, listOfType(view, entityId)!.queryId);
  return (entityId) => lists.get(entityId);
}

/** What may be read to keep rows to one tree. */
export interface RowsUnder {
  readonly columnId: string;
  readonly tree: BoundRecordTree;
  readonly top: {
    readonly recordId: string;
    readonly entityId: string;
    readonly own: readonly OwnRecordsPlan[];
  };
  /** The types the rows name, each with what keeps the person to their own. */
  readonly named: readonly {
    readonly entityId: string;
    readonly own: readonly OwnRecordsPlan[];
  }[];
  /** The rows name records of another type of the tree as well, whose list is
   * not open to this person, or they see only their own: rows may be left out,
   * and that is said. */
  readonly partly: boolean;
}
/**
 * The rights to rows kept to what stands under one record, by a column that
 * names a record: the full right to the list of the type at the top and to that
 * of the type the rows name, as a list by a link takes them. Null: not theirs.
 */
export async function rowsUnder(
  ask: Ask,
  view: RequestRuntimeView,
  columns: readonly EngineColumnDeclaration[],
  { columnId, treeId, queryId, recordId }: SourceUnder,
): Promise<RowsUnder | null> {
  const tree = pinnedRecordTrees(view.projections.surface.payload).find(
    (one) => one.treeId === treeId,
  );
  const stands = new Set(
    tree?.links.flatMap(({ from, to }) => [from, to]) ?? [],
  );
  const column = columns.find((one) => one.columnId === columnId);
  const types =
    column?.value.kind === 'record' && column.known !== 'shown'
      ? column.value.typeIds.filter((one) => stands.has(one))
      : [];
  const top = [...stands].find(
    (one) => listOfType(view, one)?.queryId === queryId,
  );
  if (!tree || top === undefined || types.length === 0)
    throw new SharedListContractError(
      'LIST_FIELD_NOT_AUTHORIZED',
      'rows are kept to a tree by a column that names a record standing in it',
      treeId,
    );
  const own = await fullRight(ask, view, top);
  if (!own) return null;
  const named: { entityId: string; own: readonly OwnRecordsPlan[] }[] = [];
  for (const entityId of types) {
    const theirs = await fullRight(ask, view, entityId);
    if (theirs) named.push({ entityId, own: theirs });
  }
  return named.length
    ? {
        columnId,
        tree,
        top: { recordId, entityId: top, own },
        named,
        partly:
          named.length < types.length ||
          named.some((one) => one.own.length > 0),
      }
    : null;
}
