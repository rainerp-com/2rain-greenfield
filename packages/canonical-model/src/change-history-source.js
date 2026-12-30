import { changeHistoriesOf } from './change-history.js';
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
/** HISTORY-1 as others may list it: the changes of a record and its lines. */
export const CHANGES_SOURCE = 'northstar.history:source.changes';
export const OLDER_WAY = 'northstar.history:way.older';
export const CHANGES_COLUMNS = toldColumns('northstar.history', [
    ['when', 'When', 'instant'],
    ['who', 'Who'],
    ['what', 'What'],
    ['from', 'From'],
    ['to', 'To'],
]);
registerEngineSourceProvider({
    provider: 'northstar.history',
    sources: (revision) => sourceOfOneRecord(revision, {
        sourceId: CHANGES_SOURCE,
        label: 'Changes',
        row: 'One change of this record or of a line of it.',
        columns: CHANGES_COLUMNS,
        ways: [{ wayId: OLDER_WAY, label: 'Show older changes' }],
        typeIds: changeHistoriesOf(revision),
    }),
});
