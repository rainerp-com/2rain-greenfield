import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';
import { STOCK_PART } from './stock-part-ids.js';
import { heldTypes } from './stock-sources.js';

/** LOT-SERIAL-2 and LOT-TRACE-1 as a record page may show them: how an item is
 * followed, every movement of one of its numbers, what the mark of a place does
 * not stop, and how much of what is kept for a record is on hold. */
const N = 'northstar.numbers';
export const HOW_FOLLOWED_SOURCE = `${N}:source.how_followed`;
export const NUMBER_MOVES_SOURCE = `${N}:source.moves`;
export const MARKED_PLACE_SOURCE = `${N}:source.marked_place`;
export const KEPT_ON_HOLD_SOURCE = `${N}:source.kept_on_hold`;
export const NUMBER_SAID_COLUMNS = toldColumns(N, [['said', 'In words']]);
export const NUMBER_MOVES_COLUMNS = toldColumns(N, [
  ['day', 'Day', 'date'],
  ['company', 'Company'],
  ['what', 'What happened'],
  ['quantity', 'Quantity'],
  ['place', 'Place'],
  ['document', 'Document'],
  ['for', 'For'],
  ['party', 'Supplier or customer'],
]);
export const LOT_DAYS_WAY = `${N}:way.lot_days`;

/** The record types stock can be kept for: those whose lines hold it, and those
 * a reservation names, itself or by a line. */
function keptFor(revision: unknown): readonly string[] {
  const links = rows(revision, 'relations').filter(active);
  const holding = new Set(heldTypes(revision));
  const named = links.flatMap((one) =>
    holding.has(target(one.sourceEntity)) ? [target(one.targetEntity)] : [],
  );
  const heads = links.flatMap((one) =>
    one.ownership === 'parentScopedChild' &&
    named.includes(target(one.sourceEntity))
      ? [target(one.targetEntity)]
      : [],
  );
  const hosts = rows(revision, 'operations').flatMap((operation) => {
    const host = (operation.lineStock as Json | undefined)?.host as
      Json | undefined;
    return active(operation) && host ? [String(host.entity)] : [];
  });
  return [...named, ...heads, ...hosts].filter(
    (one) => !STOCK_PART.thing.is(one) && !STOCK_PART.place.is(one),
  );
}

registerEngineSourceProvider({
  provider: N,
  sources: (revision) => {
    const entities = rows(revision, 'entities').flatMap((one) =>
      active(one) ? [String(one.entityId)] : [],
    );
    const things = entities.filter(STOCK_PART.thing.is);
    return [
      ...sourceOfOneRecord(revision, {
        sourceId: HOW_FOLLOWED_SOURCE,
        label: 'How it is followed',
        row: 'Whether this item is followed by lot or serial number, and whether that can still change.',
        columns: NUMBER_SAID_COLUMNS,
        ways: [{ wayId: LOT_DAYS_WAY, label: 'Expiry dates of its lots' }],
        typeIds: things,
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: NUMBER_MOVES_SOURCE,
        label: 'Where did a number go',
        row: 'One movement of the lot or serial number that somebody types.',
        columns: NUMBER_MOVES_COLUMNS,
        typeIds: things,
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: MARKED_PLACE_SOURCE,
        label: 'What the status of a place does not stop',
        row: 'What is still possible at a place that is not marked as usable.',
        columns: NUMBER_SAID_COLUMNS,
        typeIds: entities.filter(STOCK_PART.place.is),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: KEPT_ON_HOLD_SOURCE,
        label: 'Kept for this and on hold',
        row: 'How much of the stock that is kept for this record is on hold.',
        columns: NUMBER_SAID_COLUMNS,
        typeIds: keptFor(revision),
      }),
    ];
  },
});
