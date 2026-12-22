import type { Pool } from 'pg';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { display, fraction } from './inventory-valuation.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * SUPPLIER-CREDIT-1: "Returned, credit expected" on the page of a return, of
 * the arrival it is of, of that arrival's order and of the supplier: each
 * returned line the supplier had billed and not credited yet. The database
 * answers only a person who may read all that the return itself reads (0240).
 */
export interface CreditsWaiting {
  readonly rows: readonly {
    readonly name: string;
    readonly quantity: string;
    readonly sentBack: string;
    readonly unit: string;
    readonly amount: string;
  }[];
  /** One total for each currency. */
  readonly totals: readonly string[];
}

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

/** Whether this release has a document that sends goods back at all. */
function sendsBack(view: RequestRuntimeView): boolean {
  const { operations } = view.projections.operation.payload as {
    operations?: readonly {
      documentPosting?: { effect?: unknown };
    }[];
  };
  return !!operations?.some((op) => op.documentPosting?.effect === 'sendBack');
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
                'northstar.stock:question.billed_returns',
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
  ): Promise<CreditsWaiting | null> => {
    if (!sendsBack(view)) return null;
    const waiting = await withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{ waiting: Waiting[] | null }>(
            'SELECT north_star_internal.inventory_document_cost_read($1,$2,$3,$4,$5,0) AS waiting',
            [
              record.entityId,
              company,
              view.release.releaseId,
              QUESTION,
              record.recordId,
            ],
          );
          return rows[0]?.waiting ?? [];
        }),
    );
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
