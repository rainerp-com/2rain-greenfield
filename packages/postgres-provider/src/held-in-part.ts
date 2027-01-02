/**
 * TAKEN-LINE-1: the lines of a record that hold less than they still need. A
 * save holds what is free and is never refused for the rest, so the page says
 * what is not held. Where lines can be ordered for, "Ordered for this record"
 * says it already (`supplyWords`). It decides nothing and takes no lock.
 */
import type { Pool } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  decimalUnits,
  lineStockPosition,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import {
  stillNeeded,
  type HeldInPart,
} from '../../canonical-model/src/ordered-for.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';
import { needsNoItem, standingOf } from './bill-rules-read.js';
import { linesWithoutItem, lineWithoutItemName } from './line-item-later.js';
import {
  heldForLines,
  holdsForSavedLines,
  readLinesOf,
  slipLinesOf,
} from './line-stock-hold.js';
import { getOf, queryOf } from './line-stock-position-read.js';
import { moduleRead } from './stock-numbers-read.js';

export async function heldInPart(
  pool: Pool,
  storageOf: () => Promise<StorageTargetPayloadV1>,
  /** Whether the person may read every one of these lists in the company. */
  mayRead: (queryIds: readonly string[]) => Promise<boolean>,
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<readonly HeldInPart[] | 'withheld'> {
  const catalog = view.projections.operation.payload;
  const found: HeldInPart[] = [];
  for (const { operationId, binding } of frozenLineStockBindings(catalog)) {
    const { host } = binding;
    if (
      host.entity !== record.entityId ||
      host.orderedOn !== undefined ||
      !host.hold?.placeMoves.length
    )
      continue;
    const machines = lineStockMachines(catalog, operationId, binding);
    const { slip, back } = machines;
    const ns = host.entity.split(':')[0]!;
    if (
      !(await mayRead([
        getOf(host.entity),
        queryOf(host.lineEntity),
        getOf(`${ns}:entity.item`),
        queryOf(slip.entityId),
        queryOf(`${slip.entityId}_lines`),
        queryOf(back.entityId),
        ...(back.lines ? [queryOf(back.lines.entityId)] : []),
        queryOf(`${ns}:entity.reservation`),
      ]))
    )
      return 'withheld';
    const target = await storageOf();
    const storage = new LineStockStorage(target);
    const scope = {
      tenantId: view.tenantId,
      environmentId: view.environmentId,
    };
    found.push(
      ...(await moduleRead(pool, view, async (client) => {
        const { recordId } = record;
        if (
          !(await holdsForSavedLines(
            client,
            target,
            catalog,
            binding,
            scope,
            company,
            recordId,
          ))
        )
          return [];
        const lines = await readLinesOf(
          client,
          target,
          storage,
          binding,
          company,
          { hostIds: [recordId] },
        );
        const held = await heldForLines(
          client,
          target,
          scope,
          company,
          lines.map(({ id }) => id),
        );
        const taken = (
          await slipLinesOf(
            client,
            target,
            storage,
            catalog,
            operationId,
            binding,
            machines,
            recordId,
            company,
          )
        ).filter((s) => s.slipState === 'taken');
        const { lines: standing } = lineStockPosition(
          lines.map((line) => ({
            lineId: line.id,
            lineNumber: Number(line.number),
            itemId: line.item,
            stocked: line.stocked,
            inParts: line.inParts,
            direct: line.direct,
            quantity: line.quantity,
          })),
          taken,
        );
        return standing.flatMap(({ lineId, status }): HeldInPart[] => {
          const line = lines.find(({ id }) => id === lineId)!;
          // What a save does not hold at all is another matter, and older.
          if (
            status.kind !== 'toTake' ||
            line.followed ||
            !line.location ||
            (line.unit !== null && line.unit !== line.baseUnit)
          )
            return [];
          const mine = unitsDecimal(
            (held.get(lineId) ?? []).reduce(
              (sum, hold) => sum + decimalUnits(hold.quantity),
              0n,
            ),
          );
          const open = stillNeeded({ owed: status.quantity, held: mine });
          return open > 0n
            ? [
                {
                  lineNumber: Number(line.number),
                  item: line.name ?? line.sku,
                  unit: line.baseUnit,
                  needs: status.quantity,
                  held: mine,
                  open: unitsDecimal(open),
                },
              ]
            : [];
        });
      })),
    );
  }
  return found;
}

/** LINES-FOLLOW-1: the lines of a record in words alone, by name: nothing is
 * held for them, and no bill takes them, until their item is chosen. Not one
 * that no bill is to take: an agreed total, what it stands for, never billed. */
export async function namesWithoutItem(
  pool: Pool,
  storageOf: () => Promise<StorageTargetPayloadV1>,
  mayRead: (queryIds: readonly string[]) => Promise<boolean>,
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<readonly string[] | 'withheld'> {
  const catalog = view.projections.operation.payload;
  const tables = new Set(
    frozenLineStockBindings(catalog).flatMap(({ binding: { host } }) =>
      host.entity === record.entityId && host.itemLater
        ? [host.lineEntity]
        : [],
    ),
  );
  const names: string[] = [];
  for (const lineEntityId of tables)
    if (!(await mayRead([getOf(record.entityId), queryOf(lineEntityId)])))
      return 'withheld';
    else {
      const target = await storageOf();
      const lines = await moduleRead(pool, view, async (client) => {
        const found = await linesWithoutItem(
          client,
          target,
          catalog,
          lineEntityId,
          company,
          record.recordId,
        );
        if (!found.length) return found;
        const standing = await standingOf(
          { client, storage: target, view, company },
          record,
        );
        return found.filter(
          ({ id }) => !needsNoItem(standing.line(lineEntityId, id)),
        );
      });
      names.push(...lines.map(lineWithoutItemName));
    }
  return names;
}
