/**
 * WAITING-STOCK-1: before the yes to a return to the supplier or a count, which
 * holds of free stock would give way. It is worked out by the posting's own
 * plan, without its locks, so the posting may find another line younger; it
 * works it out again. A record is named as the person's own read shows it, and
 * one they may not open is told as another record, without its quantity.
 */
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { RequestRuntimeView as IssuedRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
import { planLineStockSentBack, type FreedStock } from './line-stock-hold.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { mayGiveWay, planGivingWay } from './waiting-stock.js';

/** Nothing is locked for a review, so every record counts as if it were. */
const EVERY_RECORD = {
  has: () => true,
  size: 1,
} as unknown as ReadonlySet<string>;

export async function givingWayWords(
  service: { readonly pool: Pool; readonly queryGateway: SemanticQueryGateway },
  view: IssuedRequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
  /** What leaves, each a positive quantity. */
  leaving: readonly FreedStock[],
  /** The return to the supplier, whose own lines' holds go with their goods. */
  sent?: {
    readonly operationId: string;
    readonly lines: Parameters<typeof planLineStockSentBack>[7];
  },
): Promise<{ readonly words: string; readonly digest: string } | null> {
  const catalog = view.projections.operation.payload;
  if (!mayGiveWay(catalog)) return null;
  const context = trustedContextForRequestRuntimeView(view);
  const { giving: plans } = await withRecordWrite(
    service.pool,
    context,
    (client) =>
      withModuleRuntimeRole(client, async () => {
        const named = sent
          ? await planLineStockSentBack(
              client,
              target,
              catalog,
              sent.operationId,
              context,
              company,
              EVERY_RECORD,
              sent.lines,
            )
          : [];
        return planGivingWay(
          { client, target, catalog, scope: context, company },
          leaving,
          named,
          '',
          EVERY_RECORD,
        );
      }),
  );
  if (!plans.length) return null;
  const said: string[] = [];
  for (const { hostEntityId, hostId, rows } of plans) {
    const name = (
      await readRecordLabels(
        service.queryGateway,
        view,
        hostEntityId!,
        [hostId],
        company,
        true,
      )
    ).get(hostId)!;
    if (name === UNOPENABLE_RECORD) {
      said.push('another record');
      continue;
    }
    for (const row of rows)
      said.push(
        `${name}, line ${row.lineNumber}: ${fulfillmentDecimal(row.relief)} of the ${fulfillmentDecimal(row.quantity)} ${row.unit} held`,
      );
  }
  return {
    words: ` Free stock that is held for lines that wait gives way, the youngest line first: ${said.join('; ')}.`,
    // What the yes to a return is bound to: the same lines, by as much.
    digest: createHash('sha256')
      .update(
        JSON.stringify(
          plans.flatMap(({ rows }) =>
            rows.map((r) => [r.line, String(r.relief), String(r.quantity)]),
          ),
        ),
      )
      .digest('hex'),
  };
}

/** What leaves, of lines whose quantity says it with a minus. */
export const leavingOf = (
  lines: readonly {
    readonly itemId: string;
    readonly locationId: string;
    readonly quantity: string;
  }[],
): FreedStock[] =>
  lines.map(({ itemId, locationId, quantity }) => ({
    item: itemId,
    location: locationId,
    quantity: -fulfillmentQuantity(quantity),
  }));
