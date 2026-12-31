import { registerEngineSourceProvider } from './engine-sources.js';
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { rows, target } from './record-fact.js';
import { recordTreesOf } from './record-tree.js';

/**
 * RECORD-TREE-3: each tree of records a company declared, as others may show it:
 * what stands under one record, a level at a time. One source for each tree, on
 * the page of every type something can stand under.
 */
const P = 'northstar.tree';
export const TREE_PROVIDER = P;
export const TREE_COLUMNS = toldColumns(P, [
  ['name', 'Name'],
  ['kind', 'What it is'],
  ['link', 'Stands there as'],
]);
export const [TREE_NAME, TREE_KIND, TREE_LINK] = TREE_COLUMNS.map(
  ({ columnId }) => columnId,
) as [string, string, string];
export const TREE_WAYS = {
  add: `${P}:way.add`,
  move: `${P}:way.move`,
  under: `${P}:way.under`,
  naming: `${P}:way.naming`,
  archived: `${P}:way.archived`,
} as const;
/** The source of a tree, by the tree's own ID. */
export const treeSourceId = (treeId: string): string =>
  `${P}:source.${(treeId.split(':')[1] ?? treeId).replace(/^record_tree\./u, '')}`;
export const isTreeSource = (sourceId: string): boolean =>
  sourceId.startsWith(`${P}:source.`);

registerEngineSourceProvider({
  provider: P,
  formed: true,
  sources: (revision) => {
    const trees = recordTreesOf(revision);
    if (!trees.length) return [];
    const relations = new Map(
      rows(revision, 'relations').map((one) => [String(one.relationId), one]),
    );
    return trees.flatMap(({ treeId, label, links }) => {
      const ends = (side: 'sourceEntity' | 'targetEntity') =>
        links.flatMap((id) => {
          const link = relations.get(id);
          return link ? [target(link[side])] : [];
        });
      return sourceOfOneRecord(revision, {
        sourceId: treeSourceId(treeId),
        label,
        row: `One record that stands under this one in “${label}”.`,
        columns: TREE_COLUMNS,
        typeIds: ends('targetEntity'),
        restsOn: ends('sourceEntity'),
        form: { kind: 'tree', name: { columnId: TREE_NAME }, takes: [] },
        ways: [
          { wayId: TREE_WAYS.add, label: 'Add below' },
          { wayId: TREE_WAYS.move, label: 'Move' },
          { wayId: TREE_WAYS.under, label: 'Everything under this' },
          {
            wayId: TREE_WAYS.naming,
            label: 'What names something under this',
          },
          { wayId: TREE_WAYS.archived, label: 'Show archived ones too' },
        ],
      });
    });
  },
});
