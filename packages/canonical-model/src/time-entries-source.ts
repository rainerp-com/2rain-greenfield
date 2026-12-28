import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import type { EngineSourceDeclaration } from './engine-sources.js';
import { active, rows, type Json } from './record-fact.js';

/** TIME-CLOCK as others may list it: the time recorded on one record, and
 * what was put right of it. */
export const TIME_SOURCE = 'northstar.time:source.entries';
export const CORRECTED_SOURCE = 'northstar.time:source.corrected';
export const TIME_COLUMNS = toldColumns('northstar.time', [
  ['who', 'Who'],
  ['day', 'Day', 'date'],
  ['from', 'From', 'instant'],
  ['to', 'To', 'instant'],
  ['hours', 'Hours'],
  ['status', 'Status'],
  ['marks', 'Marks'],
  ['note', 'Note'],
]);
export const CORRECTED_COLUMNS = toldColumns('northstar.time', [
  ['who', 'Who'],
  ['what', 'What happened'],
  ['time', 'Time'],
  ['by', 'By'],
  ['when', 'When', 'instant'],
  ['reason', 'Reason'],
]);

/** SOURCES-MORE-1: the time engine declares these beside its lists of the whole
 * company, in `time-source.ts`: one engine, one provider. */
export const recordTimeSources = (
  revision: unknown,
): readonly EngineSourceDeclaration[] => {
  const typeIds = rows(revision, 'operations').flatMap((operation) => {
    const clock = operation.timeClock as Json | undefined;
    return active(operation) && clock?.operation === 'clockIn'
      ? [String(clock.entityId)]
      : [];
  });
  return [
    ...sourceOfOneRecord(revision, {
      sourceId: TIME_SOURCE,
      label: 'Time',
      row: 'One time entry on this record.',
      columns: TIME_COLUMNS,
      typeIds,
    }),
    ...sourceOfOneRecord(revision, {
      sourceId: CORRECTED_SOURCE,
      label: 'Time that was put right',
      row: 'One version of an entry that was corrected, added or removed.',
      columns: CORRECTED_COLUMNS,
      typeIds,
    }),
  ];
};
