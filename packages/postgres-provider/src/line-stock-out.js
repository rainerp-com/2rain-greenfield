import { decimalUnits, lineStockPosition, unitsDecimal, } from '../../canonical-model/src/line-stock.js';
import { readLinesOf, slipLinesOf } from './line-stock-hold.js';
import { frozenLineStockBindings, lineStockMachines, LineStockStorage, } from './line-stock-guard.js';
export const LINE_STOCK_PARTS_OUT = 'LINE_STOCK_PARTS_OUT';
const WRITES = new Set([
    'updateRecordEffect',
    'archiveRecordEffect',
    'setRelationEffect',
    'transitionStateEffect',
]);
const lineNow = async (client, target, binding, company, lineId) => (await readLinesOf(client, target, new LineStockStorage(target), binding, company, { lineIds: [lineId] }))[0];
/** Before the write: what is out for this line, by each way it takes stock. */
export async function linePartsOut(client, target, catalog, write) {
    if (!WRITES.has(write.effectKind))
        return [];
    const bindings = frozenLineStockBindings(catalog).filter(({ binding }) => binding.host.lineEntity === write.entityId);
    if (!bindings.length)
        return [];
    const company = await write.company();
    const storage = new LineStockStorage(target);
    const found = [];
    for (const { operationId: take, binding } of bindings) {
        const line = await lineNow(client, target, binding, company, write.recordId);
        if (!line || line.archived)
            continue;
        const taken = (await slipLinesOf(client, target, storage, catalog, take, binding, lineStockMachines(catalog, take, binding), line.hostId, company)).filter((s) => s.slipState === 'taken' && s.hostLineId === line.id);
        const position = (of) => lineStockPosition([
            {
                lineId: line.id,
                lineNumber: Number(line.number),
                itemId: line.item,
                stocked: line.stocked,
                direct: line.direct,
                quantity: line.quantity,
            },
        ], of).lines[0].out;
        const out = decimalUnits(position(taken));
        if (out > 0n)
            found.push({
                take,
                binding,
                line,
                out,
                slips: [
                    ...new Set(taken.filter((s) => position([s]) !== '0').map((s) => s.slipName)),
                ],
            });
    }
    return found;
}
/** After the write: the refusal of a line that now asks for less than is out. */
export async function linePartsOutRefusal(client, target, view, before, company) {
    for (const was of before) {
        const now = await lineNow(client, target, was.binding, await company(), was.line.id);
        const asks = decimalUnits(now?.quantity ?? '0');
        const cannot = !now || now.archived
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
                button: putBackButton(view, lineStockMachines(view.projections.operation.payload, was.take, was.binding).back),
            });
    }
    return null;
}
/** The number that is out, and the button that puts it back. */
export const partsOutSentence = (said) => `Line ${said.lineNumber}${said.item ? ` · ${said.item}` : ''}: ${said.out} ${said.direct ? 'delivered to the customer and not brought back' : 'taken from stock and not put back'}, so this line cannot ${said.cannot}. First ${said.direct ? 'send it back to the supplier from its arrival, or, where the customer brought it back to you, ' : ''}press “${said.button}” on ${said.slips.length > 1 ? 'the slips' : 'the slip'} ${said.slips.join(', ')}. Nothing was changed on this line.`;
/** The button on the slip's page, by its own label there. */
function putBackButton(view, back) {
    const { operations } = view.projections.operation.payload;
    const draft = (operations ?? []).find((o) => o.effect?.moves?.some((move) => move.entityId === back.entityId && move.toStateId === back.ready));
    const { surfaces } = view.projections.surface.payload;
    const actionId = String(draft?.operationId).replace(':operation.', ':action.');
    const shown = (surfaces ?? [])
        .flatMap((surface) => surface.composition?.actions ?? [])
        .find((action) => action.actionId === actionId);
    return String(shown?.label ?? draft?.label ?? 'Put back');
}
