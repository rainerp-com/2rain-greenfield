import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { LIVE_CODES_SOURCE, recordCodesOf } from './record-codes.js';
/** SCAN-1 as a page may show it: the codes a record has, and the ones it had.
 * Apart, because an act stands only beside a code that is still on. */
export const TAKEN_OFF_CODES_SOURCE = 'northstar.codes:source.taken_off';
export const LIVE_CODES_COLUMNS = toldColumns('northstar.codes', [
    ['code', 'Code'],
    ['came', 'Where it is from'],
    ['part', 'Batch or unit'],
    ['added', 'Added', 'instant'],
]);
export const TAKEN_OFF_CODES_COLUMNS = toldColumns('northstar.codes', [
    ['code', 'Code'],
    ['added', 'Added', 'instant'],
    ['off', 'Taken off', 'instant'],
]);
registerEngineSourceProvider({
    provider: 'northstar.codes',
    sources: (revision) => {
        const typeIds = recordCodesOf(revision).map(({ entityId }) => entityId);
        return [
            ...sourceOfOneRecord(revision, {
                sourceId: LIVE_CODES_SOURCE,
                label: 'Codes',
                row: 'One code this record is found by.',
                columns: LIVE_CODES_COLUMNS,
                typeIds,
            }),
            ...sourceOfOneRecord(revision, {
                sourceId: TAKEN_OFF_CODES_SOURCE,
                label: 'Codes that were taken off',
                row: 'One code this record had.',
                columns: TAKEN_OFF_CODES_COLUMNS,
                typeIds,
            }),
        ];
    },
});
