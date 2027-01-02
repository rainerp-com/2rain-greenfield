/**
 * OUTSIDE-1-A5: a part of a change stays closed in two ways. Alone, by
 * `staff_member_closed_part` and `STAFF_PARTS_CLOSED`. In a set whose members are
 * all of kinds that ready forms write, nobody asks those: there it is
 * `staff_part_waits` and its twin `partWaits`. This walks every closed part of
 * every such kind, so that a part put on the first list only is found, in the
 * program and in the database.
 */
import {
  STAFF_FORM_KINDS,
  STAFF_PARTS_CLOSED,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';

type Part = Readonly<Record<string, unknown>>;
/** A member that holds one closed part, where its kind has room for it. A form
 * writes three of the kinds in one shape only (`readyFormMember`). */
const holding = (kind: string, field: string, part: Part): object => {
  // OUTSIDE-1-A1: it stands beside what is asked, also beside a signature, the
  // one rule that a ready form writes; what is asked has no room for it.
  if (kind === 'guardMove' && field === 'askedWhen')
    return { kind, requires: { kind: 'signed', field: 'x' }, askedWhen: {} };
  if (kind === 'guardMove')
    return { kind, requires: { kind: 'notBooked', ...part } };
  if (kind === 'addDocumentField') return { kind, type: 'signature', ...part };
  if (kind === 'addBookingSlotTasks')
    return { kind, choices: { stock: {}, ...part } };
  if (kind === 'declareOpenItem') return { kind, creditsLines: part };
  // Said of the kind itself, and nowhere further down.
  if (field === 'billPrice' || field === 'refused') return { kind, ...part };
  return { kind, target: part };
};
const SHAPED = ['guardMove', 'addDocumentField', 'addBookingSlotTasks'];

/** Closed alone and not inside a set, each with the reason. Nothing else. */
export const OPEN_IN_A_SET: Readonly<Record<string, string>> = {
  'addDocumentField type=signature':
    'the contract of a booked record asks for a signature',
  'guardMove kind=signed': 'and its action waits for that signature',
  'addLink recipientScope': 'and its people are shared by all companies',
  'declareLifecycle receiveStock': 'the form of an arrival writes it',
  'declareLifecycle progress': 'the form of an order with progress writes it',
};
/** And those that open by a name of their own (`STAFF_PARTS_OPENABLE`). */
export const OPENS_BY_NAME: Readonly<Record<string, string>> = {
  'declareLifecycle sendStockBack': 'goodsBack',
  'addRatePlanVersion pricedBy': 'pricedBy',
  'addRatePlanVersion gaps': 'fillGaps',
  'bindRatePlan pricedBy': 'pricedBy',
  'bindRatePlan gaps': 'fillGaps',
};
/** One set for each closed part of a kind that ready forms write. */
export const closedInSets = () =>
  [...STAFF_FORM_KINDS, ...SHAPED].flatMap((kind) =>
    Object.values(STAFF_PARTS_CLOSED)
      .flatMap((kinds) => kinds[kind] ?? [])
      .map((part) => {
        const [field, value] = part.split('=');
        return {
          name: `${kind} ${part}`,
          change: {
            kind: 'changeSet',
            patches: [holding(kind, field!, { [field!]: value ?? ['x'] })],
          },
        };
      }),
  );

/** CHANGE-MUST: the same parts, each in a change by itself: of every kind, also
 * of those that are open by themselves with nothing opened. */
export const closedAlone = () =>
  Object.values(STAFF_PARTS_CLOSED)
    .flatMap((kinds) => Object.entries(kinds))
    .flatMap(([kind, parts]) =>
      parts.map((part) => {
        const [field, value] = part.split('=');
        return {
          name: `${kind} ${part}`,
          change: holding(kind, field!, { [field!]: value ?? ['x'] }),
        };
      }),
    );
