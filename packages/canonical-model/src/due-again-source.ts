import { dueRulesOf } from './due-again.js';
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';

/** SERVICE-DUE-1 as others may list it: what is due on, or about, a record. */
export const DUE_SOURCE = 'northstar.due:source.due';
export const DUE_COLUMNS = toldColumns('northstar.due', [
  ['due', 'Due'],
  ['record', 'Record'],
  ['about', 'About'],
  ['status', 'Status'],
  ['next', 'Next'],
  ['last_done', 'Last done'],
  ['in_progress', 'In progress'],
]);
export const DUE_BOOKED_SOURCE = 'northstar.due:source.before_booking_ends';

registerEngineSourceProvider({
  provider: 'northstar.due',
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
        sourceId: DUE_BOOKED_SOURCE,
        label: 'Due before this booking ends',
        row: 'One thing that falls due on what this record booked.',
        columns: DUE_COLUMNS,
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
        sourceId: DUE_SOURCE,
        label: 'Due',
        row: 'One thing that is due again on this record, or about it.',
        columns: DUE_COLUMNS,
        typeIds: dueRulesOf(revision).flatMap((rule) => {
          const about =
            rule.aboutRelationId && relations.get(rule.aboutRelationId);
          return [rule.entityId, ...(about ? [about] : [])];
        }),
      }),
    ];
  },
});
