import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { bindRecordTrees } from './record-tree.js';

/**
 * RECORD-TREE-4 as others may list it: which records stood in this one and
 * when, and where this one has stood. Offered for every type a tree of the
 * design names, and for no other; no page shows it until a company places it.
 */
const N = 'northstar.recordtree';
export const STOOD_HERE_SOURCE = `${N}:source.stood_here`;
export const WHERE_IT_WAS_SOURCE = `${N}:source.where_it_was`;
export const OLDER_STAYS_WAY = `${N}:way.older`;
const WHEN = [
  ['from', 'From', 'instant'],
  ['until', 'Until', 'instant'],
  ['tree', 'Tree'],
] as const;
export const STOOD_HERE_COLUMNS = toldColumns(N, [
  ['record', 'What was here'],
  ['type', 'Type'],
  ...WHEN,
]);
export const WHERE_IT_WAS_COLUMNS = toldColumns(N, [
  ['place', 'Where it was'],
  ['type', 'Type'],
  ...WHEN,
]);

registerEngineSourceProvider({
  provider: N,
  sources: (revision) => {
    const links = bindRecordTrees(revision).flatMap((tree) => tree.links);
    const stand = links.map(({ from }) => from);
    const hold = links.map(({ to }) => to);
    const ways = [{ wayId: OLDER_STAYS_WAY, label: 'Show older ones' }];
    return [
      ...sourceOfOneRecord(revision, {
        sourceId: STOOD_HERE_SOURCE,
        label: 'What was in it',
        row: 'One stay of a record in this one, from when to when.',
        columns: STOOD_HERE_COLUMNS,
        ways,
        typeIds: hold,
        restsOn: stand,
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: WHERE_IT_WAS_SOURCE,
        label: 'Where it was',
        row: 'One place this record stood in, from when to when.',
        columns: WHERE_IT_WAS_COLUMNS,
        ways,
        typeIds: stand,
        restsOn: hold,
      }),
    ];
  },
});
