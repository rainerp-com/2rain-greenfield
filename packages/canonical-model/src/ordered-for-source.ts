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

const hosts = (revision: unknown) =>
  rows(revision, 'operations').flatMap((operation) => {
    const host = (operation.lineStock as Json | undefined)?.host as
      Json | undefined;
    return active(operation) && host ? [host] : [];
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
    ];
  },
});
