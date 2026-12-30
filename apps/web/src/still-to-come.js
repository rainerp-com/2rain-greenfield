import { randomUUID } from 'node:crypto';
import { afterTheEnd, } from '../../../packages/canonical-model/src/ordered-for.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { refusalSentence } from './plain-refusals.js';
/**
 * TAKEN-LINE-1 (d): what is still on order for a record that a move is about to
 * end. The confirmation asks: keep it, and what arrives is free stock (chosen
 * beforehand, as it always was), or take it off the order. Taking off is the
 * order line's own Update, down to what is here of it, or its Remove when nothing
 * ever came:
 * an ordinary change by the same person, after the move, as far as the order's
 * stage lets its lines be changed. What could not be done is said by name.
 */
export const STILL_TO_COME = 'stillToCome';
/** What the page showed, so a yes is to that and to nothing newer. */
export const STILL_TO_COME_SEEN = 'stillToComeSeen';
const place = (line) => `${line.order}, line ${String(line.orderLineNumber)}`;
const count = (line, quantity) => `${quantity}${line.unit ? ` ${line.unit}` : ''}`;
const seenOf = (line) => `${line.orderLineId}~${line.coming}`;
/** How each line can be taken off, by this person and as its order stands. */
async function waysOf(view, gateways, company, atEnd) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const allowed = new Map();
    const ways = [];
    for (const line of atEnd.lines) {
        // A line that a receipt stands for is never removed: it orders what is here.
        const removes = line.received === '0' && !line.receipted;
        const kind = removes ? 'archiveRecordEffect' : 'updateRecordEffect';
        const operation = catalog.find(({ lifecycle, effect }) => lifecycle === 'active' &&
            effect.kind === kind &&
            effect.entity.targetId === atEnd.lineEntityId);
        const id = operation?.operationId ?? null;
        if (id !== null && !allowed.has(id))
            allowed.set(id, (await gateways.operationGateway
                .previewTaskEligibility(view, [id], company)
                .catch(() => 'ineligible')) === 'eligible');
        const actions = line.closedTo?.actions ?? [];
        ways.push({
            line,
            operationId: id,
            humanRequired: operation?.confirmation === 'humanRequired',
            removes,
            why: line.closedTo
                ? `the order is ${line.closedTo.state}, and its lines cannot be changed there.${actions.length ? ` “${actions.join('” or “')}” on the order opens them.` : ''}`
                : id === null || !allowed.get(id)
                    ? 'you may not change lines of this order.'
                    : line.received === '0' && !removes
                        ? 'what came on it went back, and its receipt stands. Change it on the order.'
                        : null,
        });
    }
    return ways;
}
const read = async (view, gateways, move) => move.recordId && move.company
    ? ((await gateways.orderedFor
        ?.endsWith(view, move.company, move.operationId, move.recordId)
        .catch(() => null)) ?? null)
    : null;
const keptMeans = (lines) => {
    const said = afterTheEnd(lines, 'what arrives is free stock');
    return said.charAt(0).toUpperCase() + said.slice(1);
};
/** Null when nothing is still to come. */
export async function stillToComeQuestion(view, gateways, move) {
    const atEnd = await read(view, gateways, move);
    if (!atEnd)
        return null;
    const ways = await waysOf(view, gateways, move.company, atEnd);
    const can = ways.filter(({ why }) => why === null);
    const off = can
        .map(({ line, removes }) => removes
        ? `${place(line)} is removed`
        : `${place(line)} goes from ${count(line, line.ordered)} to ${count(line, line.received)}, what is here of it`)
        .join('; ');
    return {
        choice: can.length
            ? {
                keep: `Keep it on the order. ${keptMeans(can.map(({ line }) => line))}.`,
                off: `Take it off the order: ${off}.`,
                typed: atEnd.typedMoney && can.some(({ removes }) => !removes)
                    ? 'A price or an amount typed on that order line stays as it is. Check it on the order.'
                    : null,
                seen: can.map(({ line }) => seenOf(line)).join(' '),
            }
            : null,
        stays: ways.flatMap(({ line, why }) => why === null ? [] : [`${place(line)} stays on the order: ${why}`]),
    };
}
/** After the move: the lines the person chose to take off, and what became of
 * each. Only what the page showed, and only while it still stands so. */
export async function takeOffOrders(view, gateways, move, chosen) {
    if (chosen[STILL_TO_COME] !== 'off')
        return [];
    const seen = new Set((chosen[STILL_TO_COME_SEEN] ?? '').split(' '));
    const atEnd = await read(view, gateways, move);
    if (!atEnd)
        return [
            'Nothing was taken off an order now: nothing is still to come, or it could not be read. Look at the order.',
        ];
    const notes = [];
    for (const { line, operationId, humanRequired, removes, why } of await waysOf(view, gateways, move.company, atEnd)) {
        if (why !== null || operationId === null) {
            if (seen.has(seenOf(line)))
                notes.push(`${place(line)} stays on the order: ${why ?? ''}`);
            continue;
        }
        if (!seen.has(seenOf(line))) {
            notes.push(`${place(line)} was not changed: it is not as it was when you confirmed. Look at the order.`);
            continue;
        }
        const input = {
            recordId: line.orderLineId,
            expectedRevision: line.revision,
            ...(removes ? {} : { patch: { [atEnd.quantity]: line.received } }),
        };
        try {
            const result = await gateways.operationGateway.invoke(view, {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: humanRequired
                    ? gateways.operationMediation.issueOrdinaryGrant(view, operationId, input)
                    : null,
            }, gateways.operationMediation.issueInvocation(view, 'UI'));
            if (result.outcome !== 'succeeded')
                throw new Error(result.outcome);
            notes.push(removes
                ? `${place(line)} was taken off the order.`
                : `${place(line)} now orders ${count(line, line.received)}, what is here of it. ${count(line, line.coming)} taken off.`);
        }
        catch (error) {
            notes.push(`${place(line)} stays on the order, and ${afterTheEnd([line], 'what arrives is free stock')}. ${refusalSentence(error) ?? 'The order did not take the change; open it to see why.'}`);
        }
    }
    return notes;
}
