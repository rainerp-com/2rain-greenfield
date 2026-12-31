import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import type { EngineSourceDeclaration } from './engine-sources.js';
import { clockAsksOf } from './clock-asks.js';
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
/** TIME-RULES-1: told only of time that has one of them. */
export const TIME_RULE_COLUMNS = toldColumns('northstar.time', [
  ['break', 'Break'],
  ['answers', 'What was answered'],
  ['owed', 'To be filled in'],
  ['approved', 'Approved'],
]);
export const CORRECTED_COLUMNS = toldColumns('northstar.time', [
  ['who', 'Who'],
  ['what', 'What happened'],
  ['time', 'Time'],
  ['by', 'By'],
  ['when', 'When', 'instant'],
  ['reason', 'Reason'],
]);

/** LABOUR-COST-2: the rates of a company, told on the records whose time they
 * value, and only to who may read them. */
export const PAY_RATES_SOURCE = 'northstar.time:source.pay_rates';
export const PAY_RATE_COLUMNS = toldColumns('northstar.time', [
  ['person', 'Person'],
  ['for', 'For'],
  ['starts', 'From', 'date'],
  ['rate', 'Rate per hour', 'money'],
  ['currency', 'Currency'],
  ['added_by', 'Added by'],
  ['today', 'Today'],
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
  const asking = new Set(
    typeIds.filter((id) => clockAsksOf(revision, id) !== null),
  );
  return [
    ...sourceOfOneRecord(revision, {
      sourceId: TIME_SOURCE,
      label: 'Time',
      row: 'One time entry on this record.',
      columns: TIME_COLUMNS,
      typeIds: typeIds.filter((id) => !asking.has(id)),
    }),
    // A type whose clock asks nothing keeps the columns it had.
    ...sourceOfOneRecord(revision, {
      sourceId: TIME_SOURCE,
      label: 'Time',
      row: 'One time entry on this record.',
      columns: [...TIME_COLUMNS, ...TIME_RULE_COLUMNS],
      typeIds: typeIds.filter((id) => asking.has(id)),
    }),
    ...sourceOfOneRecord(revision, {
      sourceId: CORRECTED_SOURCE,
      label: 'Time that was put right',
      row: 'One version of an entry that was corrected, added or removed.',
      columns: CORRECTED_COLUMNS,
      typeIds,
    }),
    ...sourceOfOneRecord(revision, {
      sourceId: PAY_RATES_SOURCE,
      label: 'Pay rates',
      row: 'One pay rate of this company, and the day it starts.',
      columns: PAY_RATE_COLUMNS,
      typeIds: rows(revision, 'operations').flatMap((operation) => {
        const clock = operation.timeClock as Json | undefined;
        return active(operation) && clock?.operation === 'setRate'
          ? [String(clock.entityId)]
          : [];
      }),
    }),
  ];
};
