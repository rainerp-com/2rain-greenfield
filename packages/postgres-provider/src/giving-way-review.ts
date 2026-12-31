/**
 * WAITING-STOCK-1: before the yes to a return to the supplier or a count, which
 * holds of free stock would give way, and which lines lose what came for them. It is worked out by the posting's own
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
import {
  linesWait,
  planLineStockHoldRelief,
  planLineStockSentBack,
  type FreedStock,
} from './line-stock-hold.js';
import { frozenLineStockBindings } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { mayGiveWay, planGivingWay, wouldServe } from './waiting-stock.js';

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
  /** The return to the supplier, whose own lines' holds go with their goods. */
  sent?: {
    readonly operationId: string;
    readonly lines: Parameters<typeof planLineStockSentBack>[7];
  },
): Promise<{ readonly words: string; readonly digest: string } | null> {
  const catalog = view.projections.operation.payload;
  if (!mayGiveWay(catalog)) return null;
  const context = trustedContextForRequestRuntimeView(view);
  const { giving, goes } = await withRecordWrite(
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
        const { giving } = await planGivingWay(
          { client, target, catalog, scope: context, company },
          leaving,
          named,
          '',
          EVERY_RECORD,
        );
        return { giving, goes: named };
      }),
  );
  if (!giving.length && !goes.length) return null;
  /** Each line that loses some of what is held for it, by how much. */
  const saidOf = async (plans: typeof giving) => {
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
    return said.join('; ');
  };
  return {
    words:
      (goes.length
        ? ` These goods came for lines that wait for them, which lose what is held: ${await saidOf(goes)}.`
        : '') +
      (giving.length
        ? ` Free stock that is held for lines that wait gives way, the youngest line first: ${await saidOf(giving)}.`
        : ''),
    // What the yes to a return is bound to: the same lines, by as much.
    digest: createHash('sha256')
      .update(
        JSON.stringify(
          [...goes, ...giving].flatMap(({ rows }) =>
            rows.map((r) => [r.line, String(r.relief), String(r.quantity)]),
          ),
        ),
      )
      .digest('hex'),
  };
}

/**
 * LINES-FOLLOW-1: before the yes to a slip, which other lines of its own record
 * give some of what they hold beyond their need. The posting's own plan; it
 * works it out again under its locks. The person takes for this very record, so
 * its lines are no news to them.
 */
export async function helpingWords(
  pool: Pool,
  view: IssuedRequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
  slip: {
    readonly operationId: string;
    readonly recordId: string;
    readonly lines: Parameters<typeof planLineStockHoldRelief>[7];
  },
): Promise<{ readonly words: string; readonly digest: string } | null> {
  const catalog = view.projections.operation.payload;
  if (
    !frozenLineStockBindings(catalog).some(
      ({ binding: { host, slip: own } }) =>
        own.issueOperation === slip.operationId && host.linesFollow?.help,
    )
  )
    return null;
  const context = trustedContextForRequestRuntimeView(view);
  const plan = await withRecordWrite(pool, context, (client) =>
    withModuleRuntimeRole(client, () =>
      planLineStockHoldRelief(
        client,
        target,
        catalog,
        slip.operationId,
        context,
        company,
        slip.recordId,
        slip.lines,
      ),
    ),
  );
  const helps = (plan?.rows ?? []).filter((row) => row.helps);
  if (!helps.length) return null;
  return {
    words: ` What is free does not reach, so other lines of this record help with what they hold and do not need: ${helps
      .map(
        (row) =>
          `line ${row.lineNumber} gives ${fulfillmentDecimal(row.helps!)} of the ${fulfillmentDecimal(row.quantity)} ${row.unit} held for it`,
      )
      .join('; ')}.`,
    digest: createHash('sha256')
      .update(
        JSON.stringify(
          helps.map((r) => [r.line, String(r.helps), String(r.quantity)]),
        ),
      )
      .digest('hex'),
  };
}

/**
 * MOVE-IN-1 with WAITING-STOCK-1: before the yes to opening stock, the lines
 * that wait for it, the oldest first. The posting works it out again.
 */
export async function servingWords(
  service: { readonly pool: Pool; readonly queryGateway: SemanticQueryGateway },
  view: IssuedRequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
  /** What comes in, each a positive quantity. */
  coming: readonly FreedStock[],
): Promise<string> {
  if (!linesWait(view.projections.operation.payload)) return '';
  const context = trustedContextForRequestRuntimeView(view);
  const served = await withRecordWrite(service.pool, context, (client) =>
    withModuleRuntimeRole(client, () =>
      wouldServe({ client, target, view, scope: context, company }, coming),
    ),
  );
  if (!served.length) return '';
  const said: string[] = [];
  for (const { hostEntityId, hostId, lineNumber, quantity, unit } of served) {
    const name = (
      await readRecordLabels(
        service.queryGateway,
        view,
        hostEntityId,
        [hostId],
        company,
        true,
      )
    ).get(hostId)!;
    said.push(
      name === UNOPENABLE_RECORD
        ? 'another record'
        : `${name}, line ${lineNumber}: ${quantity} ${unit}`,
    );
  }
  return ` Lines that wait for these goods get them at once, the oldest line first: ${said.join('; ')}.`;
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
