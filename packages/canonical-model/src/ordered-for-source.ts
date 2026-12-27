import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';

/** PART-FOR-JOB-1 and TAKEN-LINE-1 as others may list them: what is ordered
 * for a record's lines, and what its lines hold less of than they need. */
export const ORDERED_FOR_SOURCE = 'northstar.supply:source.ordered_for';
export const HELD_IN_PART_SOURCE = 'northstar.supply:source.held_in_part';
export const ORDERED_FOR_COLUMNS = toldColumns('northstar.supply', [
  ['line', 'Line'],
  ['order', 'Order'],
  ['ordered', 'Ordered'],
  ['expected', 'Expected on'],
  ['received', 'Received'],
  ['open', 'Still to deliver or bill'],
]);
export const HELD_IN_PART_COLUMNS = toldColumns('northstar.supply', [
  ['said', 'In words'],
  ['line', 'Line'],
  ['needs', 'Still needed'],
  ['held', 'Held'],
  ['open', 'Held by nobody'],
]);
export const WITHOUT_ITEM_SOURCE = 'northstar.supply:source.without_item';
export const WITHOUT_ITEM_COLUMNS = toldColumns('northstar.supply', [
  ['said', 'In words'],
]);
export const PURPOSES_SOURCE = 'northstar.supply:source.purposes';
export const GIVEN_SOURCE = 'northstar.supply:source.given';
export const PURPOSES_COLUMNS = toldColumns('northstar.supply', [
  ['line', 'Line'],
  ['for', 'For'],
  ['said', 'In words'],
]);
export const GIVEN_COLUMNS = toldColumns('northstar.supply', [
  ['what', 'What'],
  ['for', 'For'],
  ['said', 'In words'],
]);

const hosts = (revision: unknown) =>
  rows(revision, 'operations').flatMap((operation) => {
    const host = (operation.lineStock as Json | undefined)?.host as
      Json | undefined;
    return active(operation) && host ? [host] : [];
  });

/** The record a line belongs to; itself where it is no line. */
const headerOf = (revision: unknown, typeId: string) =>
  rows(revision, 'relations').flatMap((one) =>
    active(one) &&
    one.ownership === 'parentScopedChild' &&
    target(one.sourceEntity) === typeId
      ? [target(one.targetEntity)]
      : [],
  )[0] ?? typeId;
const arrivals = (revision: unknown) =>
  rows(revision, 'operations').flatMap((operation) => {
    const posting = operation.documentPosting as Json | undefined;
    return active(operation) && posting?.effect === 'receipt'
      ? [String((posting.header as Json | undefined)?.entity)]
      : [];
  });

registerEngineSourceProvider({
  provider: 'northstar.supply',
  sources: (revision) => {
    const orderedFor = hosts(revision).filter((host) => host.orderedOn);
    const orders = rows(revision, 'relations').flatMap((one) =>
      orderedFor.some(
        (host) => (host.orderedOn as Json).relation === one.relationId,
      )
        ? [target(one.sourceEntity)]
        : [],
    );
    return [
      ...sourceOfOneRecord(revision, {
        sourceId: ORDERED_FOR_SOURCE,
        label: 'Ordered for this record',
        row: 'One order line that brings something for a line of this record.',
        columns: ORDERED_FOR_COLUMNS,
        typeIds: orderedFor.map((host) => String(host.entity)),
        restsOn: orders,
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: HELD_IN_PART_SOURCE,
        label: 'Held for this record',
        row: 'One line of this record that holds less than it still needs.',
        columns: HELD_IN_PART_COLUMNS,
        typeIds: hosts(revision)
          .filter(
            (host) =>
              !host.orderedOn && rows(host.hold, 'placeMoves').length > 0,
          )
          .map((host) => String(host.entity)),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: WITHOUT_ITEM_SOURCE,
        label: 'Lines that have no item yet',
        row: 'One line of this record whose item is still to be chosen.',
        columns: WITHOUT_ITEM_COLUMNS,
        typeIds: hosts(revision).map((host) => String(host.entity)),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: PURPOSES_SOURCE,
        label: 'What these lines are for',
        row: 'One line of this order, and the record it is bought for.',
        columns: PURPOSES_COLUMNS,
        typeIds: orders.map((line) => headerOf(revision, line)),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: GIVEN_SOURCE,
        label: 'Held from what came here',
        row: 'One line that waited and got something of this arrival.',
        columns: GIVEN_COLUMNS,
        typeIds: orders.length
          ? [
              ...arrivals(revision),
              // A hold that was let go tells who has the goods now.
              ...rows(revision, 'entities').flatMap((one) =>
                String(one.entityId).endsWith(':entity.reservation')
                  ? [String(one.entityId)]
                  : [],
              ),
            ]
          : [],
      }),
    ];
  },
});
