import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows } from './record-fact.js';
import { isCompanyEntity } from './role-choices.js';
import { BULK_JOBS_SOURCE } from './step-catalog.js';
/** BULK-1 as others may list it: which changes to many records run in one
 * company. Whose, on what, how many and how far; never a value. */
export const BULK_JOBS_COLUMNS = toldColumns('northstar.bulkjobs', [
    ['who', 'Who'],
    ['records', 'Records'],
    ['many', 'How many'],
    ['far', 'How far'],
    ['state', 'Now'],
]);
registerEngineSourceProvider({
    provider: 'northstar.bulkjobs',
    sources: (revision) => sourceOfOneRecord(revision, {
        sourceId: BULK_JOBS_SOURCE,
        label: 'Changes to many records',
        row: 'One change to many records that runs or waits in this company.',
        columns: BULK_JOBS_COLUMNS,
        typeIds: rows(revision, 'entities')
            .filter(active)
            .map(({ entityId }) => String(entityId))
            .filter(isCompanyEntity),
    }),
});
