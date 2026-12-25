/**
 * BOOKS-MONTH-1, part 3: the cash flow statement, read from the entries of the
 * company's own money accounts (`platform.ledger_cash_flow_page`, 0304). It has
 * the income statement's reader: who may read that one in this company may read
 * this one, and the database asks the same gate again. It writes nothing.
 */
import type { Pool } from 'pg';
import { z } from 'zod';
import { hasMonthlyBook } from '../../canonical-model/src/monthly-books.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestRead } from './request-context.js';

const units = z.string().regex(/^-?\d+$/u);
const day = z.iso.date();
const unit = z.int().min(0).max(4);
const cashFlowPage = z.object({
  kind: z.literal('cashFlow'),
  from: day,
  through: day,
  booksStart: day,
  closedThrough: day.nullable(),
  accounts: z.array(
    z.object({
      currency: z.string(),
      minorUnit: unit,
      code: z.string(),
      label: z.string(),
      opening: units,
      debits: units,
      credits: units,
      closing: units,
    }),
  ),
  kinds: z.array(
    z.object({
      currency: z.string(),
      minorUnit: unit,
      kind: z.string(),
      came: units,
      went: units,
    }),
  ),
  mixed: z.array(
    z.object({
      entry: units,
      day,
      currency: z.string(),
      minorUnit: unit,
      amount: units,
    }),
  ),
  /** All there are; the first 50 are listed. */
  mixedTotal: z.int().min(0),
});
export type CashFlow = z.infer<typeof cashFlowPage>;

interface ReadQuery {
  readonly queryId: string;
  readonly sourceEntityId: string;
  readonly lifecycle: string;
  readonly readModel?: {
    readonly resultFields?: { readonly incomeStatement?: unknown };
  };
}

export function cashFlowRead(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
) {
  /** The income statement of the record type the part stands beside. */
  const statementOf = (view: RequestRuntimeView, entityId: string) =>
    hasMonthlyBook(view.projections.surface.payload, 'cashFlow', entityId)
      ? (
          view.projections.query.payload as {
            readonly queries?: readonly ReadQuery[];
          }
        ).queries?.find(
          (q) =>
            q.lifecycle === 'active' &&
            q.sourceEntityId === entityId &&
            q.readModel?.resultFields?.incomeStatement !== undefined,
        )?.queryId
      : undefined;
  const mayRead = async (
    view: RequestRuntimeView,
    entityId: string,
    company: string,
  ) => {
    const queryId = statementOf(view, entityId);
    return (
      queryId !== undefined &&
      (await queries.previewEligibility(
        view as Parameters<typeof queries.previewEligibility>[0],
        queryId,
        company,
      )) === 'eligible'
    );
  };
  return {
    mayRead,
    /** Null for whoever may not read the books, and where there are none. */
    async read(
      view: RequestRuntimeView,
      entityId: string,
      company: string,
      period: { readonly from?: string; readonly through?: string },
    ): Promise<CashFlow | 'narrow' | null> {
      if (!(await mayRead(view, entityId, company))) return null;
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ answer: unknown }>(
            'SELECT platform.ledger_cash_flow_page($1,$2,$3,$4,$5::date,$6::date) AS answer',
            [
              company,
              view.release.releaseId,
              view.pointer.fence,
              view.entryPolicyVersion,
              period.from ?? null,
              period.through ?? null,
            ],
          ),
      );
      const answer = rows[0]?.answer;
      if ((answer as { kind?: unknown } | null)?.kind === 'narrow')
        return 'narrow';
      const page = cashFlowPage.safeParse(answer);
      return page.success ? page.data : null;
    },
  };
}
