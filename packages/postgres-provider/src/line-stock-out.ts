/**
 * TAKEN-LINE-1 (a): a line whose parts are out keeps asking for them. A write
 * that leaves a line below what was taken for it and not put back is refused,
 * whichever door it came through: every line write, a line's own move and the
 * lines a changed header calculates again run in this one place. It is decided
 * on the stored line, before and after the write, in its own transaction, so a
 * calculated quantity counts as a typed one does.
 *
 * Only the write that takes something away is refused: a line that was below
 * already (from before this rule, or a part that is no longer kept in stock)
 * can be corrected, raised and moved on.
 *
 * The slip of the record cannot be confirmed beside it: while one waits, the
 * lines cannot be written (`requireNothingWaiting`, under the record's lock),
 * and a put-back that is confirmed at this moment only lowers what is out.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  decimalUnits,
  lineStockPosition,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { readLinesOf, slipLinesOf, type HoldLine } from './line-stock-hold.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';

export const LINE_STOCK_PARTS_OUT = 'LINE_STOCK_PARTS_OUT';

type View = Pick<RequestRuntimeView, 'projections'>;
type Row = Record<string, unknown>;

/** A line with parts out, as it stood before the write. */
interface LineOut {
  readonly take: string;
  readonly binding: LineStockBinding;
  readonly line: HoldLine;
  readonly out: bigint;
  /** The slips they are out on. */
  readonly slips: readonly string[];
}

const WRITES: ReadonlySet<string> = new Set([
  'updateRecordEffect',
  'archiveRecordEffect',
  'setRelationEffect',
  'transitionStateEffect',
]);

const lineNow = async (
  client: PoolClient,
  target: StorageTargetPayloadV1,
  binding: LineStockBinding,
  company: string,
  lineId: string,
): Promise<HoldLine | undefined> =>
  (
    await readLinesOf(
      client,
      target,
      new LineStockStorage(target),
      binding,
      company,
      { lineIds: [lineId] },
    )
  )[0];

/** Before the write: what is out for this line, by each way it takes stock. */
export async function linePartsOut(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: {
    readonly effectKind: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly company: () => Promise<string>;
  },
): Promise<readonly LineOut[]> {
  if (!WRITES.has(write.effectKind)) return [];
  const bindings = frozenLineStockBindings(catalog).filter(
    ({ binding }) => binding.host.lineEntity === write.entityId,
  );
  if (!bindings.length) return [];
  const company = await write.company();
  const storage = new LineStockStorage(target);
  const found: LineOut[] = [];
  for (const { operationId: take, binding } of bindings) {
    const line = await lineNow(
      client,
      target,
      binding,
      company,
      write.recordId,
    );
    if (!line || line.archived) continue;
    const taken = (
      await slipLinesOf(
        client,
        target,
        storage,
        catalog,
        take,
        binding,
        lineStockMachines(catalog, take, binding),
        line.hostId,
        company,
      )
    ).filter((s) => s.slipState === 'taken' && s.hostLineId === line.id);
    const position = (of: typeof taken) =>
      lineStockPosition(
        [
          {
            lineId: line.id,
            lineNumber: Number(line.number),
            itemId: line.item,
            stocked: line.stocked,
            inParts: line.inParts,
            direct: line.direct,
            quantity: line.quantity,
          },
        ],
        of,
      ).lines[0]!.out;
    const out = decimalUnits(position(taken));
    if (out > 0n)
      found.push({
        take,
        binding,
        line,
        out,
        slips: [
          ...new Set(
            taken.filter((s) => position([s]) !== '0').map((s) => s.slipName),
          ),
        ],
      });
  }
  return found;
}

/** After the write: the refusal of a line that now asks for less than is out. */
export async function linePartsOutRefusal(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: View,
  before: readonly LineOut[],
  company: () => Promise<string>,
): Promise<string | null> {
  for (const was of before) {
    const now = await lineNow(
      client,
      target,
      was.binding,
      await company(),
      was.line.id,
    );
    const asks = decimalUnits(now?.quantity ?? '0');
    const cannot =
      !now || now.archived
        ? 'be removed'
        : now.hostId !== was.line.hostId
          ? 'go to another record'
          : now.item !== was.line.item
            ? 'ask for another item'
            : asks < was.out && asks < decimalUnits(was.line.quantity ?? '0')
              ? `be lowered to ${unitsDecimal(asks)}`
              : null;
    if (cannot)
      return partsOutSentence({
        lineNumber: was.line.number,
        item: was.line.sku,
        out: `${unitsDecimal(was.out)}${was.line.baseUnit ? ` ${was.line.baseUnit}` : ''}`,
        cannot,
        slips: was.slips,
        direct: was.line.direct,
        button: putBackButton(
          view,
          lineStockMachines(
            view.projections.operation.payload,
            was.take,
            was.binding,
          ).back,
        ),
      });
  }
  return null;
}

/** The number that is out, and the button that puts it back. */
export const partsOutSentence = (said: {
  readonly lineNumber: string;
  readonly item: string | null;
  readonly out: string;
  readonly cannot: string;
  readonly slips: readonly string[];
  readonly button: string;
  /** DROP-SHIP-1: the supplier delivered it; no shelf gave it. */
  readonly direct?: boolean;
}): string =>
  `Line ${said.lineNumber}${said.item ? ` · ${said.item}` : ''}: ${said.out} ${said.direct ? 'delivered to the customer and not brought back' : 'taken from stock and not put back'}, so this line cannot ${said.cannot}. First ${said.direct ? 'send it back to the supplier from its arrival, or, where the customer brought it back to you, ' : ''}press “${said.button}” on ${
    said.slips.length > 1 ? 'the slips' : 'the slip'
  } ${said.slips.join(', ')}. Nothing was changed on this line.`;

/** The button on the slip's page, by its own label there. */
function putBackButton(
  view: View,
  back: { readonly entityId: string; readonly ready: string },
): string {
  const { operations } = view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
  const draft = (operations ?? []).find((o) =>
    ((o.effect as Row | undefined)?.moves as readonly Row[] | undefined)?.some(
      (move) =>
        move.entityId === back.entityId && move.toStateId === back.ready,
    ),
  );
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: readonly Row[];
  };
  const actionId = String(draft?.operationId).replace(
    ':operation.',
    ':action.',
  );
  const shown = (surfaces ?? [])
    .flatMap(
      (surface) =>
        ((surface.composition as Row | undefined)?.actions as
          readonly Row[] | undefined) ?? [],
    )
    .find((action) => action.actionId === actionId);
  return String(shown?.label ?? draft?.label ?? 'Put back');
}
