import type {
  RecordMergeGateway,
  SameNameAnswer,
} from '../../../packages/postgres-provider/src/record-merge.js';
import { companyDayWords } from '../../../packages/runtime/src/company-time.js';
/**
 * MERGE-RECORDS-1: what a record's page says of a merge that was made. The merge
 * itself is an act of the catalogue (`record-merge-action.ts` of the provider).
 */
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
}

/** "22 December 2026", in the record's company; one that all companies share
 * has none, and says so. */
export const mergeDay = (at: string, zone: string | null) =>
  companyDayWords(at, zone);
