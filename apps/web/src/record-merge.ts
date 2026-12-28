import type {
  RecordMergeGateway,
  SameNameAnswer,
} from '../../../packages/postgres-provider/src/record-merge.js';
import { companyDayWords } from '../../../packages/runtime/src/company-time.js';
/**
 * MERGE-RECORDS-1: "Merge duplicate", the page's address and words. Its markup
 * is in the component registry (`recordMergeBody`); what may be merged is the
 * server's decision (`record-merge.ts` of the provider).
 */
export const RECORD_MERGE_PARAMETER = 'merge';

export interface MergeSide {
  readonly recordId: string;
  readonly label: string;
}
export interface RecordMergeStanding {
  readonly typeLabel: string;
  readonly record: MergeSide & { readonly archived: boolean };
  readonly company: string | null;
  /** LOST-SAYS-1: the zone of that company's own calendar. */
  readonly zone?: string | null;
  readonly into:
    (MergeSide & { readonly at: string; readonly stockMoved: boolean }) | null;
  readonly from: readonly (MergeSide & { readonly at: string })[];
  readonly mayMerge: boolean;
  /** Records with almost the same code or name; this record's own group first. */
  readonly alike: readonly (readonly MergeSide[])[];
}
export interface MergeBlockerGroup {
  readonly typeLabel: string;
  readonly entityId: string;
  readonly count: number;
  readonly shown: readonly (MergeSide & {
    readonly why?: readonly {
      readonly kind: string;
      readonly day?: string | null;
      readonly say?: string;
    }[];
  })[];
}
/** What moves with the duplicate. */
export interface MergeStockPreview {
  readonly quantity: string;
  readonly unitId: string;
  readonly locations: number;
  readonly values: readonly string[];
  readonly uncosted: string;
}
/** Billed goods that came back and are not credited; null: not told. */
interface CreditOwed {
  readonly recordId: string;
  readonly label: string | null;
  /** False: only that something is open. */
  readonly told: boolean;
  readonly amount: string | null;
}
/** What becomes of goods returned later on the duplicate's documents. */
interface LaterReturns {
  readonly land: boolean;
  readonly refused: boolean;
  readonly sendBack: boolean;
  readonly inBooks: boolean;
}
interface MergeSides {
  readonly typeLabel: string;
  readonly company: string | null;
  readonly duplicate: MergeSide;
  readonly keep: MergeSide;
}
export type RecordMergeAnswer =
  | { readonly kind: 'refused'; readonly reason: string }
  | (MergeSides & {
      readonly kind: 'preview';
      readonly blockers: readonly MergeBlockerGroup[];
      readonly guards: readonly string[];
      readonly stock: MergeStockPreview | null;
      readonly laterReturns: LaterReturns | null;
      readonly receivedWithoutBill: boolean;
      /** Goods received from it can still go back, in a company where the
       * supplier's credit for them has to name it. */
      readonly creditNeedsRestore: boolean;
      readonly creditsOwed: readonly CreditOwed[];
      readonly lines: readonly {
        readonly typeLabel: string;
        readonly count: number;
      }[];
      readonly confirmation: {
        readonly token: string;
        readonly digest: string;
        readonly stockToken: string | null;
      } | null;
    })
  | (MergeSides & { readonly kind: 'merged'; readonly stockMoved: boolean });

interface MergePair {
  readonly entityId: string;
  readonly duplicateId: string;
  readonly keepId: string;
}
/** Goods to be put back that come in as the part theirs was merged into. */
export interface LandingPart {
  readonly from: string;
  readonly into: string;
}
export const landingWords = (parts: readonly LandingPart[]): string =>
  parts
    .map(
      ({ from, into }) =>
        `${from} was merged into ${into} after these goods went out. When they are put back, they come in as ${into}.`,
    )
    .join(' ');

export interface RecordMergePageGateway {
  /** ROLE-SHARED-2: whether a record of this name is there already. */
  readonly sameName?: (
    view: never,
    asked: Parameters<RecordMergeGateway['sameName']>[1],
  ) => Promise<SameNameAnswer>;
  landing(
    view: never,
    documents: readonly {
      readonly entityId: string;
      readonly recordId: string;
      readonly company: string | null;
    }[],
  ): Promise<ReadonlyMap<string, readonly LandingPart[]>>;
  standing(
    view: never,
    entityId: string,
    recordId: string,
  ): Promise<RecordMergeStanding | null>;
  preview(view: never, pair: MergePair): Promise<RecordMergeAnswer>;
  confirm(
    view: never,
    pair: MergePair & {
      readonly token: string;
      readonly digest: string;
      readonly stockToken?: string | null;
      readonly requestKey: string;
    },
  ): Promise<RecordMergeAnswer>;
}

export interface RecordMergeAsk {
  readonly entityId: string;
  readonly duplicateId: string;
  readonly keepId: string | null;
  readonly search: string;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

/** The page's own address; each value may be given once. */
export function readRecordMergeAsk(url: URL): RecordMergeAsk | null {
  const names = [RECORD_MERGE_PARAMETER, 'type', 'keep', 'find'];
  if (names.some((name) => url.searchParams.getAll(name).length > 1))
    return null;
  const duplicateId = url.searchParams.get(RECORD_MERGE_PARAMETER) ?? '';
  const entityId = url.searchParams.get('type') ?? '';
  const keepId = url.searchParams.get('keep') || null;
  if (
    !UUID.test(duplicateId) ||
    !/^[a-z0-9_.-]{1,120}:entity\.[a-z0-9_.-]{1,120}$/u.test(entityId) ||
    (keepId !== null && !UUID.test(keepId))
  )
    return null;
  return {
    entityId,
    duplicateId,
    keepId,
    search: (url.searchParams.get('find') ?? '').trim().slice(0, 64),
  };
}

export function recordMergeHref(ask: {
  readonly entityId: string;
  readonly duplicateId: string;
  readonly keepId?: string | null;
}): string {
  const query = new URLSearchParams({
    [RECORD_MERGE_PARAMETER]: ask.duplicateId,
    type: ask.entityId,
  });
  if (ask.keepId) query.set('keep', ask.keepId);
  return '/?' + query.toString();
}

export const RECORD_MERGE_REFUSALS: Readonly<Record<string, string>> = {
  unavailable: 'Records of this type cannot be merged.',
  notFound: 'That record does not exist, or you cannot open it.',
  sameRecord: 'Choose another record: this is the same one.',
  otherCompany:
    'These records belong to different companies, so they cannot be merged.',
  archived:
    'This record is archived. Restore it first if it still has to be merged.',
  keepArchived:
    'The record that would stay is archived. Restore it or choose another one.',
  mergedElsewhere: 'This record was already merged into another record.',
  notAllowed:
    'You need the right to edit and to archive records of this type to merge them.',
  changed:
    'Something changed since you looked. Nothing was merged. Check the preview again.',
  stockPeriod:
    'Today is in a closed stock period, so no stock can move. Nothing was merged.',
  stockReserved:
    'Some of this stock is held for something else. Release it first. Nothing was merged.',
  stockBooks:
    "This company's books do not accept the stock move today. Check that the books are open and that every receipt of both items is posted. Nothing was merged.",
  stockApproval:
    'This much stock may only be moved with an approval, which a merge cannot ask for. Nothing was merged.',
  stage:
    'A record of this type cannot be archived at its present stage, so it cannot be merged. Nothing was merged.',
  stockRefused: 'The stock could not be moved. Nothing was merged.',
};

export const RECORD_MERGE_GUARDS: Readonly<Record<string, string>> = {
  booking:
    'It has a booking that is held, confirmed or out. Finish or cancel the booking.',
  staffLink:
    "A colleague's sign-in is linked to it. Unlink it on the Staff page first.",
  runningClock: 'Somebody is clocked in on it. Clock out first.',
  contactAccount:
    'This contact has a customer sign-in, and a sign-in cannot move to another contact.',
  connection:
    'A connected system keeps this record up to date. Disconnect it there first.',
  agreedPrices:
    'It has prices agreed for it, and agreed prices cannot move to another record.',
  ownCompany:
    'This record is named in the set-up of your books, and that cannot move to another record. Keep this one, and merge the other one into it.',
  taxProof:
    'Your company holds a proof that this customer is not charged a tax, and a proof cannot move to another record. Enter its last day on the page Sales tax, and enter it for the one that stays. The merge works from the day after the last day.',
  fixedAsset:
    'It is a fixed asset that is still in the books, and its cost cannot move to another record. Dispose of it there first.',
  held: 'Another record has it now, or it has another record itself, as a job has the unit it took. Finish or cancel the record that has the other one first.',
  stockUnit:
    'The two items are kept in different units, so one cannot stand in for the other.',
  stockNumbered:
    'One of the two items is kept by lot or serial number, and a merge cannot move numbers from one item to another.',
  stockNotStocked:
    'It has stock, and the item that would stay is not a stocked item.',
  stockCompanies:
    'It has stock in more than one company. Move or use up the stock until only one company has any.',
  stockNegative:
    'Its stock is below zero at a location. Correct the stock first.',
  stockCost:
    'It has stock, and what that stock cost cannot be read here: no stock action with a cost is switched on, or you may not see what it cost.',
  stockValue:
    'The value of the stock of one of the two items is not known exactly. Correct its receipts or counts first.',
  stockCurrency:
    'The stock of the two items was bought in different currencies, and this company keeps stock in its books.',
  chargesUnread:
    'It is on finished records that are charged by time, and you may not see whether all of that time was billed. Ask somebody who may see their prices and invoices to merge it.',
  stockReviewed:
    'It has stock, and in this design stock moved by hand has a review of its own that a merge cannot show. Use up or move its stock first.',
  dueHistory:
    'Work that is due again, or a meter, counts on its records, and they would not come along: the one that stays would read as not due, or as due too late. Do that work first on the one that stays (where nothing is due, enter the newer reading there), or keep the one whose records are newer.',
  stockRight: 'It has stock, and you do not have the right to post stock.',
};

/** "12 January 2027" of a civil day. */
const longDay = (day: string) =>
  new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(day + 'T00:00:00Z'));

/** Why a record that is finished by its stage still stands in the way. */
export function mergeReason(
  why: readonly {
    readonly kind: string;
    readonly day?: string | null;
    readonly say?: string;
  }[],
): string {
  return why
    .map(({ kind, day, say }) =>
      kind === 'runs'
        ? day
          ? `its time still runs, and it is billed again on ${longDay(day)}`
          : 'its time still runs, and more of it is still to be billed'
        : kind === 'due'
          ? `“${say ?? 'What is due'}” counts on it, and it would stay behind`
          : ({
              unbilled: 'something on it is not billed yet',
              overBilled:
                'the customer was billed more than its time costs, and has to be credited',
              time: 'time clocked on it is not on an issued invoice yet',
              timeUnapproved:
                'its history does not show when it was approved, so its button may never bill the time clocked on it: press that button once, bill by hand what it leaves, then archive this record',
              credit: 'the supplier still has to credit goods that went back',
              out: 'what it booked is still out',
              booked: 'it has a booking that is held or confirmed',
              clock: 'somebody is clocked in on it',
              link: 'a customer link for it is still open',
              held: 'it still has another record, or another record has it',
            }[kind] ??
            `whether all of it was billed could not be worked out${say ? ` (${say.replace(/\.$/u, '')})` : ''}, so open it and settle that first`),
    )
    .join('; ');
}

/** "22 December 2026", in the record's company; one that all companies share
 * has none, and says so. */
export const mergeDay = (at: string, zone: string | null) =>
  companyDayWords(at, zone);

/** The records named one by one; the rest are counted. */
const OWED_SHOWN = 5;

/** RETURN-CREDIT-1: goods came back and their customer is merged away. */
export function creditsOwedWords(
  owed: readonly CreditOwed[],
  duplicate: string,
): readonly string[] {
  const named = (some: readonly CreditOwed[]) => {
    const names = some
      .slice(0, OWED_SHOWN)
      .map(
        ({ label, amount }) =>
          `${label ?? 'a record you cannot open'}${amount === null ? '' : ` (${amount})`}`,
      );
    const more = some.length - names.length;
    return [...names, ...(more ? [`${String(more)} more`] : [])].join(', ');
  };
  const told = owed.filter((one) => one.told);
  const withheld = owed.filter((one) => !one.told);
  const sentences: string[] = [];
  if (told.length)
    sentences.push(
      `Billed goods came back and are not credited yet on ${named(told)}. Credit them first: once ${duplicate} is merged, no credit can be drafted for it until it is restored. Go on only if they were settled another way.`,
    );
  if (withheld.length)
    sentences.push(
      `Something is still open on ${named(withheld)} that you may not see. Ask someone who may see all of it before you go on: once ${duplicate} is merged, it may not be possible to settle it until ${duplicate} is restored.`,
    );
  return sentences;
}

/** What the merge does, every effect in one sentence. */
export function mergeEffects(sides: {
  readonly duplicate: MergeSide;
  readonly keep: MergeSide;
  readonly stock: MergeStockPreview | null;
  readonly laterReturns: LaterReturns | null;
  readonly receivedWithoutBill: boolean;
  readonly creditNeedsRestore: boolean;
  readonly creditsOwed: readonly CreditOwed[];
  readonly lines: readonly {
    readonly typeLabel: string;
    readonly count: number;
  }[];
}): readonly string[] {
  const { duplicate, keep, stock, laterReturns, lines } = sides;
  const value = stock?.values.length
    ? `, worth ${stock.values.join(' and ')}`
    : '';
  const uncosted =
    stock && stock.uncosted !== '0'
      ? ` ${stock.uncosted} ${stock.unitId} of it has no known cost and arrives without one.`
      : '';
  return [
    ...(stock
      ? [
          `All stock of ${duplicate.label} moves to ${keep.label}: ${stock.quantity} ${stock.unitId}${stock.locations > 1 ? ` at ${String(stock.locations)} locations` : ''}${value}. Each location keeps its quantity, and the total value of your stock does not change.${uncosted}`,
        ]
      : []),
    `${duplicate.label} is archived and marked as merged into ${keep.label}. It is not deleted.`,
    `Finished documents, postings and stock movements that name ${duplicate.label} keep that name. Lists, statements and sales history of ${keep.label} do not include them.`,
    ...(lines.length
      ? [
          `What belongs to ${duplicate.label} stays with it and is not copied: ${lines.map(({ typeLabel, count }) => `${typeLabel} (${String(count)})`).join(', ')}.`,
        ]
      : []),
    ...(laterReturns?.land
      ? [
          `Goods that were taken as ${duplicate.label} and are put back later come in as ${keep.label}, at exactly what they cost when they were taken.`,
        ]
      : []),
    ...(laterReturns?.refused
      ? [
          `Goods of ${duplicate.label} that already came in on a receipt or went out on a shipment can no longer be returned on it. ` +
            (laterReturns.inBooks
              ? 'This company keeps its stock in the books, which accept no stock adjustment, so such goods cannot be recorded in stock again here.'
              : `If some come back or go back later, record them on ${keep.label} with a stock adjustment. What they cost before is not restored.`),
        ]
      : []),
    ...(laterReturns?.sendBack
      ? [
          `Goods that were received as ${duplicate.label} can no longer be sent back to the supplier on their receipt. Send back first what has to go back.`,
        ]
      : []),
    ...(sides.receivedWithoutBill
      ? [
          `If some goods of ${duplicate.label} came in without a supplier bill, a bill made later has to name ${keep.label}: this design has no supplier bill that takes up what was received.`,
        ]
      : []),
    ...creditsOwedWords(sides.creditsOwed, duplicate.label),
    ...(sides.creditNeedsRestore
      ? [
          `If goods that were received from ${duplicate.label} go back later, its credit for them has to name ${duplicate.label}: restore it before you enter that credit.`,
        ]
      : []),
    `Lists and pickers no longer offer ${duplicate.label}. Searching for its old name or code finds ${keep.label}.`,
    `Nothing on ${keep.label} is changed: its own fields stay as they are.`,
    stock
      ? `This cannot be taken back: ${duplicate.label} cannot be restored once its stock has moved.`
      : `You can take the merge back by restoring ${duplicate.label}.`,
  ];
}
