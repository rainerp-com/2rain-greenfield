import type { CreditsWaiting } from '../../canonical-model/src/credits-waiting.js';
import type { Pool } from 'pg';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { display, fraction } from './inventory-valuation.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestTransaction } from './request-context.js';

interface Waiting {
  readonly entity: string;
  readonly record: string;
  readonly unit: string;
  readonly sentBack: string;
  readonly quantity: string;
  readonly currency: string;
  readonly amountMinor: string;
  readonly minorUnit: number;
}

const QUESTION = 'northstar.stock:question.credits_waiting';
const BILLED_RETURNS = 'northstar.stock:question.billed_returns';

/** Whether this release has a document that sends goods back at all, or one
 * that does so at a cost: only for those is a credit ever expected. */
function sendsBack(view: RequestRuntimeView, atCost = false): boolean {
  const { operations } = view.projections.operation.payload as {
    operations?: readonly {
      documentPosting?: { effect?: unknown; costing?: unknown };
    }[];
  };
  return !!operations?.some(
    ({ documentPosting: does }) =>
      does?.effect === 'sendBack' &&
      !(atCost && does.costing === 'quantityOnly'),
  );
}

/** Units of one arrival line that went back after the bill; null: not readable. */
export async function billedReturns(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  line: { readonly entityId: string; readonly recordId: string },
): Promise<string | null> {
  if (!sendsBack(view)) return '0';
  return withTrustedRequestTransaction(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) =>
      withModuleRuntimeRole(
        client,
        async () =>
          (
            await client.query<{ units: string | null }>(
              'SELECT north_star_internal.inventory_document_cost_read($1,$2,$3,$4,$5,0) AS units',
              [
                line.entityId,
                company,
                view.release.releaseId,
                BILLED_RETURNS,
                line.recordId,
              ],
            )
          ).rows[0]?.units ?? null,
      ),
  );
}

export function supplierCreditsWaiting(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
) {
  return async (
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
    /** Whether whoever asks tells a missing right. The second question unpacks
     * the whole design once more, on nearly every page of such a company. */
    told = true,
  ): Promise<CreditsWaiting | 'withheld' | null> => {
    if (!sendsBack(view, true)) return null;
    const waiting = await withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          // It answers null both for "nothing waits" and for a person who may
          // not read what a return reads. The question of billed returns is
          // null for the second alone, whatever record it is asked of.
          const { rows } = await client.query<{
            waiting: Waiting[] | null;
            withheld: boolean;
          }>(
            `WITH asked AS MATERIALIZED (
               SELECT north_star_internal.inventory_document_cost_read($1,$2,$3,$4,$5,0) AS waiting)
             SELECT waiting,CASE WHEN waiting IS NULL AND $7 THEN
               north_star_internal.inventory_document_cost_read($1,$2,$3,$6,$5,0) IS NULL ELSE false END AS withheld FROM asked`,
            [
              record.entityId,
              company,
              view.release.releaseId,
              QUESTION,
              record.recordId,
              BILLED_RETURNS,
              told,
            ],
          );
          return rows[0]?.withheld ? 'withheld' : (rows[0]?.waiting ?? []);
        }),
    );
    if (waiting === 'withheld') return waiting;
    if (!waiting.length) return null;
    const names = new Map<string, string>();
    for (const entity of new Set(waiting.map((one) => one.entity)))
      for (const [id, name] of await readRecordLabels(
        queries as SemanticQueryGateway,
        view,
        entity,
        [
          ...new Set(
            waiting.flatMap((one) =>
              one.entity === entity ? [one.record] : [],
            ),
          ),
        ],
        company,
      ))
        names.set(id, name);
    const money = (minor: bigint, one: Waiting) =>
      `${one.currency} ${display(fraction(minor, 10n ** BigInt(one.minorUnit)), one.minorUnit)}`;
    const totals = new Map<string, { minor: bigint; one: Waiting }>();
    for (const one of waiting)
      totals.set(one.currency, {
        minor:
          (totals.get(one.currency)?.minor ?? 0n) + BigInt(one.amountMinor),
        one,
      });
    return {
      rows: waiting.map((one) => ({
        name: names.get(one.record) ?? UNOPENABLE_RECORD,
        quantity: one.quantity,
        sentBack: one.sentBack,
        unit: one.unit,
        amount: money(BigInt(one.amountMinor), one),
      })),
      totals: [...totals.values()].map(({ minor, one }) => money(minor, one)),
    };
  };
}
