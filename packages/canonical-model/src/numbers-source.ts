import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';
import { isCompanyEntity } from './role-choices.js';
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
/** SHOP-STOCK-1 and LOT-EXPIRY-1: the lots of an item and the day each is good
 * to, the yeses that let an expired one go, and who entered each day. */
export const LOTS_SOURCE = `${N}:source.lots`;
export const EXPIRED_ALLOWED_SOURCE = `${N}:source.expired_allowed`;
export const LOT_DAYS_SOURCE = `${N}:source.lot_days`;
export const LOTS_COLUMNS = toldColumns(N, [
  ['company', 'Company'],
  ['lot', 'Lot'],
  ['on_hand', 'On hand'],
  ['expires', 'Expires', 'date'],
  ['state', 'Is it good'],
]);
export const EXPIRED_ALLOWED_COLUMNS = toldColumns(N, [
  ['company', 'Company'],
  ['lot', 'Lot'],
  ['expired', 'Expired', 'date'],
  ['allowed', 'Allowed'],
  ['by', 'By'],
  ['when', 'When', 'instant'],
  ['why', 'Why'],
  ['taken', 'Taken'],
]);
export const LOT_DAYS_COLUMNS = toldColumns(N, [
  ['company', 'Company'],
  ['lot', 'Lot'],
  ['expires', 'Expires'],
  ['by', 'By'],
  ['when', 'When', 'instant'],
  ['why', 'Why'],
]);
/** PICK-LIST-1: which records of a company take goods from stock. */
export const TAKES_FROM_STOCK_SOURCE = `${N}:source.takes_from_stock`;
export const TAKES_FROM_STOCK_COLUMNS = toldColumns(N, [
  ['kind', 'Kind of record'],
  ['stages', 'Picked in these stages'],
  ['by', 'By this date'],
  ['units', 'Where booked units are kept'],
]);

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
        sourceId: LOTS_SOURCE,
        label: 'Lots on hand and their expiry dates',
        row: 'One lot of this item that is on hand, and the last day it is good.',
        columns: LOTS_COLUMNS,
        typeIds: things,
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: EXPIRED_ALLOWED_SOURCE,
        label: 'Expired lots that were allowed',
        row: 'One yes that let an expired lot of this item go.',
        columns: EXPIRED_ALLOWED_COLUMNS,
        typeIds: things,
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: LOT_DAYS_SOURCE,
        label: 'Who entered the expiry dates',
        row: 'One day that was entered for a lot of this item, or taken off.',
        columns: LOT_DAYS_COLUMNS,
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
      ...sourceOfOneRecord(revision, {
        sourceId: TAKES_FROM_STOCK_SOURCE,
        label: 'What is to be taken from stock',
        row: 'One kind of record whose open lines take goods from the stock of this company.',
        columns: TAKES_FROM_STOCK_COLUMNS,
        typeIds: things.length ? entities.filter(isCompanyEntity) : [],
      }),
    ];
  },
});
