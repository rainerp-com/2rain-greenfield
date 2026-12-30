/**
 * GREEN-TAG-1: a confirmed step that also opens a record
 * (`opened-record-schema.ts`). The step, the new record's create, each of its
 * lines and its first move are ordinary invocations of this gateway, made one
 * after another inside one host transaction: each is decided for the person
 * who confirmed, each writes its own history, and a refusal of any of them
 * rolls all of them back, the step included.
 *
 * Once by construction: the step itself can be made once (a booking is
 * returned once, a stage is left once), the same request answers its stored
 * receipts, and every key below is derived from the step's own key.
 */
import { ruleReadSentence } from './refusal-sentences.js';
import { createHash } from 'node:crypto';
export const openingOf = (opens) => ({
    entityId: opens.entityId,
    moves: opens.moves ?? [],
});
export const sameOpening = (opens, confirmed) => confirmed !== undefined &&
    confirmed.entityId === opens.entityId &&
    JSON.stringify(confirmed.moves) === JSON.stringify(opens.moves ?? []);
/** What a confirmation opens besides its own step, and the first move it
 * makes there, in words: on the page and in the assistant's plan alike. */
export function openedRecordSentence(catalog, operationIds, label) {
    const step = catalog.find((op) => op.opens && operationIds.includes(op.operationId));
    const opens = step?.opens;
    if (!opens)
        return null;
    const { booking: booked } = step;
    const exchange = booked?.operation === 'swap';
    // MADE-UNIT-1: a finished piece; only one with a number of its own.
    const piece = finishesPiece(step);
    const find = (operationId) => catalog.find((op) => op.operationId === operationId);
    const moves = (opens.moves ?? []).map((operationId) => {
        const { effect, label: name } = find(operationId) ?? {};
        const linked = effect?.kind === 'transitionStateEffect'
            ? (effect.linkedSteps ?? []).map((step) => `“${find(step.operationId)?.label ?? 'a step'}” on the linked ${label(step.targetEntityId)}`)
            : [];
        return `“${name ?? 'a move'}”${linked.length ? ` (which also does ${linked.join(' and ')})` : ''}`;
    });
    const alone = piece ? ' and its goods stay out of stock' : '';
    return `${exchange ? 'For the one that comes back, if it was handed over, the' : piece ? 'For an item followed by unit, the' : 'The'} same confirmation also opens one ${label(opens.entityId)} record${opens.lines ? ', with its lines' : ''}. If it cannot be opened, nothing is recorded${alone}.${moves.length
        ? ` Its first move is made at once: ${moves.join(', or if that is not possible ')}.`
        : ''}`;
}
/** A refusal in words, as the page and the assistant already show one. */
export function openedRecordRefusal(message) {
    return Object.assign(new Error(message), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    });
}
/** A UUID fixed by the step's request and the part it is for. */
export function openedRecordKey(requestKey, part) {
    const hex = createHash('sha256')
        .update(`northstar.opened-record/v1\u0000${requestKey}\u0000${part}`)
        .digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((Number.parseInt(hex[16], 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
/**
 * Why none of the listed first moves could be made, one true sentence for each
 * kind of reason. The nearest one is said: what stops a move whose linked
 * record is where it starts, and the stage only when every move fails by it.
 */
export function firstMoveRefusal(label, tried) {
    const steps = (outcome) => [
        ...new Set(tried
            .filter((one) => one.outcome === outcome)
            .map(({ linked }) => (linked ? `“${linked}”` : 'its linked step'))),
    ].join(' or ');
    const has = (outcome) => tried.some((one) => one.outcome === outcome);
    if (has('notNamed'))
        return "Its first move also moves a linked record, which a person confirms on the record's page.";
    if (has('permission'))
        return `You need permission for ${steps('permission')} on the record it links to.`;
    if (has('needsApproval'))
        return `The record it links to needs an approval for ${steps('needsApproval')} first, and none covers it as it is now. Ask for that approval on that record, then do this again.`;
    if (has('unavailable'))
        return 'The record it links to cannot be found, or you may not see it.';
    if (has('linkEmpty'))
        return `Its first move also moves a linked record, and the new ${label} record has none.`;
    const other = tried.find((one) => one.outcome !== 'wrongState');
    if (tried.length && !other)
        return `The record it links to is in a stage none of the first moves of ${label} can start from.`;
    return other?.linked
        ? `Its first move also does “${other.linked}” on the record it links to, which is not possible there now. Open that record to see why.`
        : `None of the first moves of ${label} can be made now.`;
}
/** Refusals of a part that carry a sentence a person may read. */
export const WORDED = new Set([
    'MODULE_TRANSITION_GUARD_REFUSED',
    // SMALL-CURES-1: why it stays as it is, where the engine says it in words.
    'MODULE_OPERATION_PRECONDITION_REFUSED',
    // LOOKUP-KEEP-1: a field that starts from another record; names no amount.
    'MODULE_STARTING_VALUE_REFUSED',
    // SERVICE-DUE-1: a lower reading, in the meter's words.
    'MODULE_METER_READING_REFUSED',
    'MODULE_POSTING_RULE_REFUSED',
    'MODULE_POSTED_VALUE_FROZEN',
    // APPROVED-AMOUNT-1: names the approver, and the figure only to who may read it.
    'MODULE_APPROVED_AMOUNT_KEPT',
    // BILLED-CHARGE-1: the record is on an invoice; says which, and the way out.
    'DOCGEN_LINE_INVOICED',
    'MODULE_NAMED_RECORD_MERGED',
    'MODULE_MERGE_STOCK_MOVED',
    'MODULE_DIRECT_ORDER_REFUSED',
    'ORDERED_FOR_EXTRA',
    'INVENTORY_STOCK_BOOKED',
    'LINE_STOCK_SLIP_WAITING',
    'LINE_STOCK_HOLD_REFUSED',
    'LINE_STOCK_DRAFT_REFUSED',
    // TAKEN-LINE-1: parts are out for the line; says how many and the way back.
    'LINE_STOCK_PARTS_OUT',
    // PARTS-BY-SECTION-1: the line names what belongs to another record.
    'LINE_COST_OTHER_RECORD',
    // LINES-FOLLOW-1: another person made the line; what stands in the way of an
    // item that is chosen later.
    'MODULE_NOT_OWN_LINE',
    'MODULE_LINK_SET_LINE',
    'MODULE_LINK_SET_STATE',
    'MODULE_LINK_SET_TARGET_UNAVAILABLE',
    'MODULE_RECORD_STILL_HELD',
    // HAS-NOW-1: the opened record would finish with something still out.
    'MODULE_RECORD_STILL_HAS',
    // JOB-RIGHT-1: it stays as it was agreed.
    'MODULE_RECORD_KEPT',
    // HIRE-RIGHT-1: a date that is a booking's, and what is booked.
    'MODULE_BOOKED_DATE_KEPT',
    'MODULE_ARCHIVE_BOOKED',
    // MADE-UNIT-1: what still stands on the piece.
    'MODULE_PIECE_STAYS',
    'MODULE_MOVE_BOOKINGS_OPEN',
    // APPROVE-BY-AMOUNT-1: nobody can approve it yet, or nobody has to.
    'MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN',
    'MODULE_MOVE_APPROVAL_NOT_NEEDED',
    'MODULE_MOVE_APPROVAL_REASON_REQUIRED',
    'MODULE_FIELD_VALUE_NOT_ALLOWED',
    'MODULE_UNIQUE_VIOLATION',
    'MODULE_VALIDATION_REFUSED',
    'SEMANTIC_OPERATION_INPUT_INVALID',
]);
/**
 * The refusal of one part, said as the refusal of the step: nothing was
 * recorded, and why. A fault that is no refusal (a deadlock to try again, a
 * lost connection) is null and keeps its own identity.
 */
export function partRefusal(step, label, part, error, 
/** The label of the first move that was refused, when there is one. */
move) {
    if (!(error instanceof Error))
        return null;
    const code = String(error.code ?? '');
    const start = `${step} was not recorded, because it also ${part === 'day' ? `starts your day on a new ${label} record` : part === 'undo' ? `calls off the ${label} record of the last exchange` : `opens a ${label} record`} and that was refused.`;
    if (code === 'SEMANTIC_OPERATION_POLICY_DENIED')
        return openedRecordRefusal(`${start} You need permission to ${part === 'day' ? 'add one and to start the day' : part === 'undo' ? `press “${move ?? 'its action'}” on it` : part === 'move' ? `make its first move${move ? `, “${move}”` : ''}` : part === 'line' ? 'add its lines' : 'add one'}. Nothing was changed.`);
    if (code === 'MODULE_LINKED_STEP_REFUSED')
        return openedRecordRefusal(['stale', 'tryAgain'].includes(String(error.reason))
            ? `${start} The record it moves changed meanwhile. Nothing was changed; try again.`
            : `${start} The record its first move also moves could not be moved. Nothing was changed.`);
    if (!(WORDED.has(code) || ruleReadSentence(error)) ||
        !/[.!?]\)?$/u.test(error.message.trim()))
        return null;
    return openedRecordRefusal(`${start} ${error.message.trim().slice(0, 360)}${/Nothing was changed\.$/u.test(error.message.trim()) ? '' : ' Nothing was changed.'}`);
}
/** NUMBERS-MANY-1: the lines of a finish as their records are known: the
 * document alone where it has one line, else the document and the line. */
export const pieceLines = (finishId, lineIds) => lineIds.length < 2
    ? [{ key: finishId }]
    : lineIds.map((lineId) => ({ key: `${finishId}:${lineId}`, lineId }));
/** MADE-UNIT-1: a finished piece is put into stock by its document once, so its
 * record is found, and never made twice, by that document (and its line). */
export const pieceKey = (key, part) => openedRecordKey(key, part);
/** Puts finished goods into stock; its record is the piece it makes. */
export const finishesPiece = (operation) => postingOf(operation)?.gathers !== undefined;
/** Takes the goods of a finish out of stock again. */
export function undoesFinish(catalog, operation) {
    const posting = postingOf(operation);
    if (posting?.effect !== 'sendBack')
        return false;
    const finish = catalog.find((one) => one.operationId === posting.receiveOperation);
    return finish !== undefined && finishesPiece(finish);
}
const postingOf = (operation) => operation.documentPosting;
/** Before the yes to a finish: the record of its piece, or why there is none. */
export const pieceComes = (label, made, pieces = 1) => made && pieces > 1
    ? `The same confirmation makes ${String(pieces)} ${label} records, one of each piece, with its number. If that is not possible for one of them, nothing goes into stock.`
    : made
        ? `The same confirmation makes one ${label} record of this piece, with its number. If that is not possible, nothing goes into stock.`
        : `No ${label} record is made, because this item is not followed by unit.`;
/** Before the yes to an undo: what goes with the goods. */
export const pieceGoes = ({ words }) => `${words} was made of this piece and is archived with it.`;
export const pieceNotAllowed = (step, { words }) => openedRecordRefusal(`${step} was not recorded, because it also archives ${words} and you have no permission for that. Nothing was changed.`);
/** What the page is told: the record that was opened. */
export function withOpened(result, opened) {
    return Object.freeze({ ...result, opened: Object.freeze({ ...opened }) });
}
/** EXCHANGE-ASKS-1: the request of the record an exchange is written down as,
 * beside another record the same press may open; and that record's ID, by which
 * alone it is known again: never by its type, its links or its day. */
export const exchangeRecordKey = (pressKey) => openedRecordKey(pressKey, 'exchange');
export const exchangeRecordId = (pressKey) => openedRecordKey(exchangeRecordKey(pressKey), 'record');
