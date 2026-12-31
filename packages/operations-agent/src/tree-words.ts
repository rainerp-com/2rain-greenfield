/**
 * RECORD-TREE-1: how the assistant asks for everything under one record. The
 * map says which trees there are only where the design has one, so a company
 * without a tree pays no word for it. A list is kept to what stands under a
 * record by the same request a page makes (`treeScope`), with the same rights.
 */
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { SharedListTreeScope } from '../../runtime/src/list-behavior/index.js';
import type { BoundRecordTree } from '../../canonical-model/src/record-tree.js';

const localName = (id: string) => id.slice(id.lastIndexOf('.') + 1);
/** An ID as the assistant writes it: whole, or its last part. */
const same = (id: string, asked: string) =>
  id === asked || localName(id) === asked;

type ListOf = (entityId: string) => string | undefined;
/** The links of a tree whose both ends this person may list. */
const open = (tree: BoundRecordTree, listOf: ListOf) =>
  tree.links.filter(({ from, to }) => listOf(from) && listOf(to));

/** The trees of the design, by the types this person may list; '' for none. */
export function treeMap(
  trees: readonly BoundRecordTree[],
  listOf: ListOf,
): string {
  const lines = trees.flatMap((tree) => {
    const links = open(tree, listOf);
    return links.length
      ? [
          `- ${localName(tree.treeId)} "${tree.label}": ${links
            .map(({ from, to }) => `${localName(from)} in ${localName(to)}`)
            .join(', ')}`,
        ]
      : [];
  });
  return lines.length
    ? [
        '## trees: what stands in what. For everything under one record, at any depth, a list takes "under": {"type": record type of that record, "recordId"}; also a list whose rows link to such a record (the jobs of every part of one machine). "tree" and "link" (relation id of the rows) only where it answers that it needs them. A change to many records does not take it: list them first and give their ids',
        ...lines,
      ].join('\n')
    : '';
}

/** What the assistant asked for, as a list takes it; a text says what is missing. */
export function askedUnder(
  trees: readonly BoundRecordTree[],
  listOf: ListOf,
  rows: {
    readonly entityId: string;
    /** The links the list names, with the type each leads to. */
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
    ...new Set(open(tree, listOf).flatMap(({ from, to }) => [from, to])),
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
    if (link === undefined && types.includes(rows.entityId))
      return [{ tree, top }];
    return rows.links
      .filter(
        ({ relationId, to }) =>
          types.includes(to) &&
          (typeof link !== 'string' || same(relationId, link)),
      )
      .map(({ relationId }) => ({ tree, top, relationId }));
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
