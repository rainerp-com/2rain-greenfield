/** Whose books a release keeps, read off its own trial balance. */
import { JOURNAL_INQUIRY_BINDING } from '../../canonical-model/src/ledger-report.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

export interface PinnedQuery {
  readonly queryId: string;
  readonly sourceEntityId: string;
  readonly queryType: string;
  readonly tier: string;
  readonly lifecycle: string;
  readonly readModel?: {
    readonly binding: string;
    readonly resultFields?: { readonly trialBalance?: unknown };
  };
  readonly legalEntityScope?: { readonly cardinality: string };
  readonly filter?: { readonly kind: string; readonly value?: unknown };
}
export const pinnedQueries = (view: RequestRuntimeView) =>
  (
    view.projections.query.payload as unknown as {
      readonly queries: readonly PinnedQuery[];
    }
  ).queries.filter((query) => query.lifecycle === 'active');

export const trialBalanceOf = (view: RequestRuntimeView) =>
  pinnedQueries(view).find(
    (query) =>
      query.readModel?.binding === JOURNAL_INQUIRY_BINDING &&
      query.readModel.resultFields?.trialBalance !== undefined,
  );
/** The record type whose books they are; null where this release has none. It is
 * the ledger's, whether or not a statement of it is placed on a page. */
export const ledgerOwnerType = (view: RequestRuntimeView): string | null =>
  (
    view.projections.query.payload as unknown as {
      readonly queries: readonly PinnedQuery[];
    }
  ).queries.find(
    ({ readModel }) => readModel?.binding === JOURNAL_INQUIRY_BINDING,
  )?.sourceEntityId ?? null;
