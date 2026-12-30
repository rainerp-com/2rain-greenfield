import { DocumentPostingBinding } from './document-posting-schema.js';
import { DOCUMENT_POSTING_ENGINES } from './document-posting-engines.js';
import { LINE_STOCK_DRAFT_CAPABILITY } from './line-stock.js';
import { ENGINE_HAPPENED_TRIGGER_READER } from './workflows.js';
import { isOpenItemCarryIn, isOpenItemIssue, isOpenItemIssueApply, isOpenItemTargetIssue, OpenItemOperationBinding, OPEN_ITEM_BINDING_CAPABILITY, } from './open-item.js';
function itemMoves(operationId, item, pairs) {
    return pairs.map(([from, to]) => ({
        operationId,
        recordTypeId: item.entityId,
        fieldId: item.stateFieldId,
        from: item.states[from],
        to: item.states[to],
        via: 'command',
    }));
}
/**
 * HAPPENED-1: the moves the slip draft step makes on a slip or a return
 * ("Ready", and discarding a stale one), read from the moves its operation
 * declares. Its writer (line-stock-draft.ts, `moveState`) records each one as a
 * transition and refuses any move not declared here. No other capability's
 * declared moves are read: a writer that records nothing must stay unknown, or
 * an automation would wait for an event that never comes.
 */
function slipDraftMoves(operationId, declared) {
    if (!Array.isArray(declared))
        return [];
    return declared.map((move) => ({
        operationId,
        recordTypeId: move.entityId,
        fieldId: move.stateFieldId,
        from: move.fromStateId,
        to: move.toStateId,
        via: 'command',
        reader: ENGINE_HAPPENED_TRIGGER_READER,
    }));
}
/** Moves of each active writer, derived from the same validated catalog binding it executes. */
export function engineTransitionMoves(catalog) {
    const operations = catalog?.operations;
    if (!Array.isArray(operations))
        return [];
    const moves = [];
    for (const operation of operations) {
        if (operation.lifecycle !== 'active' ||
            operation.effect?.kind !== 'registeredCapabilityEffect')
            continue;
        const capability = operation.effect.capability?.targetId;
        if (capability === LINE_STOCK_DRAFT_CAPABILITY)
            moves.push(...slipDraftMoves(operation.operationId, operation.effect.moves));
        if (operation.documentPosting) {
            const block = DocumentPostingBinding.parse(operation.documentPosting);
            if ('state' in block &&
                block.engine === capability &&
                DOCUMENT_POSTING_ENGINES.some((engine) => engine.capabilityId === capability &&
                    engine.bindingVersion === block.bindingVersion &&
                    engine.recordsTransitions))
                moves.push({
                    operationId: operation.operationId,
                    recordTypeId: block.header.entity,
                    fieldId: block.state.field,
                    from: block.state.from,
                    to: block.state.to,
                    via: 'command',
                });
        }
        if (!operation.openItem)
            continue;
        const binding = OpenItemOperationBinding.parse(operation.openItem);
        if (OPEN_ITEM_BINDING_CAPABILITY[binding.bindingVersion] !== capability)
            continue;
        // MOVE-IN-1: a carry-in does take its draft to Open, but it tells no
        // workflow so (the executor names no transition for it): the document was
        // issued in the old system, and what follows an issue followed it there.
        if (isOpenItemCarryIn(binding))
            continue;
        if (isOpenItemIssue(binding))
            moves.push(...itemMoves(operation.operationId, binding.item, [
                ['draft', 'open'],
                ['draft', 'settled'],
            ]));
        else if (binding.bindingVersion === 'openItem.void/v1')
            moves.push(...itemMoves(operation.operationId, binding.item, [
                ['open', 'void'],
                // ACCT-DOC-CORE: a zero-total item with nothing applied.
                ['settled', 'void'],
            ]));
        else if (isOpenItemIssueApply(binding))
            moves.push(
            // The source never stays open: one confirmation records the one
            // move it performs, draft -> settled (netMoves in the executor).
            ...itemMoves(operation.operationId, binding.apply.source, [
                ['draft', 'settled'],
            ]), ...itemMoves(operation.operationId, binding.apply.target, [
                ['open', 'partiallySettled'],
                ['open', 'settled'],
                ['partiallySettled', 'settled'],
            ]));
        else if (isOpenItemTargetIssue(binding))
            moves.push(
            // OPEN-ITEM-TARGET-CONTRACT-1: the target never stays open; the
            // posted source is settled down by the target's whole total.
            ...itemMoves(operation.operationId, binding.apply.target, [
                ['draft', 'settled'],
            ]), ...itemMoves(operation.operationId, binding.apply.source, [
                ['open', 'partiallySettled'],
                ['open', 'settled'],
                ['partiallySettled', 'settled'],
            ]));
        else {
            const pairs = binding.bindingVersion === 'openItem.apply/v1'
                ? [
                    ['open', 'partiallySettled'],
                    ['open', 'settled'],
                    ['partiallySettled', 'settled'],
                ]
                : [
                    ['partiallySettled', 'open'],
                    ['settled', 'open'],
                    ['settled', 'partiallySettled'],
                ];
            for (const item of [binding.source, binding.target])
                moves.push(...itemMoves(operation.operationId, item, pairs));
        }
    }
    return moves;
}
