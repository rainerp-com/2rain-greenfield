import { dueRulesOf } from './due-again.js';
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';

/** SERVICE-DUE-1 as others may list it: what is due on, or about, a record. */
export const REMINDERS_SOURCE = 'northstar.reminders:source.due';
export const REMINDERS_COLUMNS = toldColumns('northstar.reminders', [
  ['due', 'Due'],
  ['record', 'Record'],
  ['about', 'About'],
  ['status', 'Status'],
  ['next', 'Next'],
  ['last_done', 'Last done'],
  ['in_progress', 'In progress'],
]);
export const REMINDERS_BOOKED_SOURCE =
  'northstar.reminders:source.before_booking_ends';

registerEngineSourceProvider({
  provider: 'northstar.reminders',
  sources: (revision) => {
    const relations = new Map(
      rows(revision, 'relations').map((one) => [
        String(one.relationId),
        target(one.targetEntity),
      ]),
    );
    const due = new Set(
      dueRulesOf(revision).flatMap((rule) => [
        rule.entityId,
        ...(rule.aboutRelationId
          ? [relations.get(rule.aboutRelationId) ?? '']
          : []),
      ]),
    );
    return [
      ...sourceOfOneRecord(revision, {
        sourceId: REMINDERS_BOOKED_SOURCE,
        label: 'Due before this booking ends',
        row: 'One thing that falls due on what this record booked.',
        stays:
          'It stays on this page: nothing else tells that something falls due on the booked unit before it is back.',
        columns: REMINDERS_COLUMNS,
        typeIds: rows(revision, 'operations').flatMap((one) => {
          const booking = one.booking as Json | undefined;
          return active(one) &&
            booking &&
            due.has(String(booking.memberEntity ?? booking.resourceEntity))
            ? [String(booking.ownerEntity)]
            : [];
        }),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: REMINDERS_SOURCE,
        label: 'Due',
        row: 'One thing that is due again on this record, or about it.',
        columns: REMINDERS_COLUMNS,
        typeIds: dueRulesOf(revision).flatMap((rule) => {
          const about =
            rule.aboutRelationId && relations.get(rule.aboutRelationId);
          return [rule.entityId, ...(about ? [about] : [])];
        }),
      }),
    ];
  },
});
