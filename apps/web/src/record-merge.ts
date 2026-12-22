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
  readonly into:
    (MergeSide & { readonly at: string; readonly stockMoved: boolean }) | null;
  readonly from: readonly (MergeSide & { readonly at: string })[];
  readonly mayMerge: boolean;
}
export interface MergeBlockerGroup {
  readonly typeLabel: string;
  readonly entityId: string;
  readonly count: number;
  readonly shown: readonly MergeSide[];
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
      readonly confirmation: {
        readonly token: string;
        readonly digest: string;
      } | null;
    })
  | (MergeSides & { readonly kind: 'merged'; readonly stockMoved: boolean });

interface MergePair {
  readonly entityId: string;
  readonly duplicateId: string;
  readonly keepId: string;
}
export interface RecordMergePageGateway {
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
};

/** "2026-12-22" of a stored instant. */
export const mergeDay = (at: string) => at.slice(0, 10);

/** What the merge does, every effect in one sentence. */
export function mergeEffects(sides: {
  readonly duplicate: MergeSide;
  readonly keep: MergeSide;
}): readonly string[] {
  const { duplicate, keep } = sides;
  return [
    `${duplicate.label} is archived and marked as merged into ${keep.label}. It is not deleted.`,
    `Finished documents, postings and stock movements that name ${duplicate.label} keep that name.`,
    `Lists and pickers no longer offer ${duplicate.label}. Searching for its old name or code finds ${keep.label}.`,
    `Nothing on ${keep.label} is changed: its own fields stay as they are.`,
    `You can take the merge back by restoring ${duplicate.label}.`,
  ];
}
