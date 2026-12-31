import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { bindOtherNames } from './other-names.js';

/** OTHER-NAMES-1 as a page may show it: what else a record is called. */
export const OTHER_NAMES_SOURCE = 'northstar.names:source.other';
export const ADD_NAME_WAY = 'northstar.names:way.add';
export const OTHER_NAMES_COLUMNS = toldColumns('northstar.names', [
  ['name', 'Other name'],
]);

registerEngineSourceProvider({
  provider: 'northstar.names',
  sources: (revision) => {
    const all = bindOtherNames(revision).filter(({ thing }) => thing !== null);
    return sourceOfOneRecord(revision, {
      sourceId: OTHER_NAMES_SOURCE,
      label: 'Other names',
      row: 'One name this record is also found by.',
      columns: OTHER_NAMES_COLUMNS,
      typeIds: all.map(({ thing }) => thing!.entityId),
      restsOn: all.map(({ entityId }) => entityId),
      ways: [{ wayId: ADD_NAME_WAY, label: 'Add another name' }],
    });
  },
});
