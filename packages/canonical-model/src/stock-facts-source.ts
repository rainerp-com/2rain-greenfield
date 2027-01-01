import { givesTimeBack } from './document-generation-schema.js';
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, stockOfType, target, type Json } from './record-fact.js';

/** LINE-OWED-1, RETURN-PART-2, BOOKED-STOCK-1 and SUPPLIER-CREDIT-1 as others
 * may list them: what stock a record took, still has and waits to be credited
 * for, and what bookings hold of an item. */
const N = 'northstar.outstanding';
export const TAKEN_SOURCE = `${N}:source.taken_and_owed`;
export const SLIP_SOURCE = `${N}:source.slip_still_out`;
export const BOOKED_SOURCE = `${N}:source.held_by_bookings`;
export const CREDIT_EXPECTED_SOURCE = `${N}:source.credit_expected`;
/** BILL-TWICE-1: an arrival of which more is billed than is there. */
export const BILLED_BEYOND_SOURCE = `${N}:source.billed_beyond`;
export const BILLED_BEYOND_COLUMNS = toldColumns(N, [
  ['line', 'Line'],
  ['came', 'What came'],
  ['billed', 'Billed'],
  ['bills', 'On'],
]);
export const TAKEN_COLUMNS = toldColumns(N, [
  ['line', 'Line'],
  ['unit', 'Unit'],
  ['ordered', 'Ordered'],
  ['taken', 'Taken'],
  ['put_back', 'Put back'],
  ['not_again', 'Not sent again'],
  ['owed', 'Still owed'],
  ['billed', 'Billed by button'],
  ['to_bill', 'Still to bill by button'],
]);
export const SLIP_COLUMNS = toldColumns(N, [
  ['line', 'Line'],
  ['unit', 'Unit'],
  ['taken', 'Taken'],
  ['put_back', 'Put back'],
  ['not_again', 'Not sent again'],
  ['out', 'Still out'],
]);
export const BOOKED_COLUMNS = toldColumns(N, [
  ['item', 'Item'],
  ['place', 'Place'],
  ['on_hand', 'On hand'],
  ['booked', 'Booked'],
  ['reserved', 'Reserved for orders'],
  ['free', 'Free to take'],
  ['units', 'Units'],
]);
export const CREDIT_EXPECTED_COLUMNS = toldColumns(N, [
  ['return', 'Return'],
  ['open', 'Not credited yet'],
  ['went_back', 'Went back'],
  ['amount', 'Credit expected'],
]);
/** RETURN-CREDIT-1 and CREDIT-AHEAD-1: what a button drafts a credit for. */
export const CREDIT_TO_GIVE_SOURCE = `${N}:source.credit_to_give`;
export const UNUSED_TIME_SOURCE = `${N}:source.unused_time`;
export const DRAFT_CREDIT_WAY = `${N}:way.draft_credit`;
export const CREDIT_SAID_COLUMNS = toldColumns(N, [
  ['said', 'In words'],
  ['record', 'Record'],
]);

registerEngineSourceProvider({
  provider: N,
  sources: (revision) => {
    const operations = rows(revision, 'operations').filter(active);
    const taking = operations.flatMap((one) => {
      const line = one.lineStock as Json | undefined;
      return line ? [line] : [];
    });
    /** The record type an operation acts on. */
    const actsOn = (operationId: unknown) =>
      operations.flatMap((one) =>
        one.operationId === operationId
          ? [target((one.effect as Json | undefined)?.entity)]
          : [],
      );
    const items = rows(revision, 'entities').flatMap((one) => {
      const entityId = String(one.entityId);
      return entityId.endsWith(':entity.item') ? [entityId] : [];
    });
    const bookedStock = operations.some((one) => {
      const booking = one.booking as Json | undefined;
      return (
        booking &&
        stockOfType(
          operations,
          String(booking.memberEntity ?? booking.resourceEntity),
        ) !== null
      );
    });
    const back = operations.flatMap((one) => {
      const block = one.documentPosting as Json | undefined;
      return block?.effect === 'sendBack'
        ? [String((block.header as Json | undefined)?.entity)]
        : [];
    });
    // Told on the return, and on the supplier that owes the credit.
    const sentBack = back.length
      ? [
          ...back,
          ...rows(revision, 'entities').flatMap((one) =>
            String(one.entityId).endsWith(':entity.party')
              ? [String(one.entityId)]
              : [],
          ),
        ]
      : [];
    // The record a line belongs to, for each line type that goods bills name.
    const relations = rows(revision, 'relations').filter(active);
    const billed = rows(revision, 'openItemPostings').flatMap((rule) => {
      const stock = (rule.counterRole as Json | undefined)?.stockLines as
        Json | undefined;
      const line = target(
        relations.find((one) => one.relationId === stock?.receiptLink)
          ?.targetEntity,
      );
      return stock && line
        ? relations.flatMap((one) =>
            one.ownership === 'parentScopedChild' &&
            target(one.sourceEntity) === line
              ? [target(one.targetEntity)]
              : [],
          )
        : [];
    });
    const buttons = rows(revision, 'documentGenerations').map((one) => ({
      on: String(one.sourceEntityId),
      kind: String((one.target as Json | undefined)?.kind),
    }));
    const credited = new Set(
      buttons.flatMap(({ on, kind }) => (kind === 'credit' ? [on] : [])),
    );
    return [
      ...sourceOfOneRecord(revision, {
        sourceId: CREDIT_TO_GIVE_SOURCE,
        label: 'Credit for what came back',
        row: 'What a button of the record the goods came back from would credit.',
        columns: CREDIT_SAID_COLUMNS,
        ways: [{ wayId: DRAFT_CREDIT_WAY, label: 'Draft the credit' }],
        // Told on the slips and returns; on the record the button stands itself.
        typeIds: taking
          .filter((one) => credited.has(String((one.host as Json).entity)))
          .flatMap((one) => [
            ...actsOn((one.slip as Json).issueOperation),
            ...actsOn((one.return as Json | undefined)?.returnOperation),
          ])
          .filter(Boolean),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: UNUSED_TIME_SOURCE,
        label: 'Credit for time not used',
        row: 'What was billed ahead and not used, and what is left out.',
        columns: CREDIT_SAID_COLUMNS,
        typeIds: buttons.flatMap(({ on, kind }) =>
          givesTimeBack({ kind }) ? [on] : [],
        ),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: TAKEN_SOURCE,
        label: 'Taken and still owed',
        row: 'One line of this record that takes from stock.',
        columns: TAKEN_COLUMNS,
        typeIds: taking.map((one) => String((one.host as Json).entity)),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: SLIP_SOURCE,
        label: 'Taken with this slip and still out',
        row: 'One line of this slip.',
        columns: SLIP_COLUMNS,
        typeIds: taking
          .flatMap((one) => actsOn((one.slip as Json).issueOperation))
          .filter(Boolean),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: BOOKED_SOURCE,
        label: 'Held by bookings',
        row: 'One item at one place, with what bookings hold of it.',
        columns: BOOKED_COLUMNS,
        typeIds: bookedStock ? items : [],
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: CREDIT_EXPECTED_SOURCE,
        label: 'Returned, credit expected',
        row: 'One return of billed goods the supplier has not credited yet.',
        columns: CREDIT_EXPECTED_COLUMNS,
        typeIds: sentBack,
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: BILLED_BEYOND_SOURCE,
        label: 'More is billed than is here',
        row: 'One line of this delivery of which more is billed than came in and stayed.',
        columns: BILLED_BEYOND_COLUMNS,
        typeIds: billed,
      }),
    ];
  },
});
