import { hasPartReturns, recordedLineStock } from './apply/line-stock.js';
/**
 * RETURN-CREDIT-1: the one more box of "Add to <record type>": a button that
 * drafts a credit note, already filled in, for billed goods that came back. It
 * is there only where its two halves are: part of a slip of the record can
 * come back, and its lines are billed by a button onto an invoice that a
 * credit note takes back line by line. The members are existing ones: a
 * number on the credit's lines (what came back) and the button.
 */
export const RETURN_CREDIT_LABEL = 'Draft a credit for what came back';
/** The number the button writes on each line of a credit note that has no
 * quantity of its own (one made before BILL-TAKEN-1). */
export const RETURNED_QUANTITY_LABEL = 'Quantity back';
/** Beside a quantity of its own: the words "2 EA of Seal kit came back", apart
 * from the text a person types. Stored, so the box can be sent for review by
 * itself: a change without new storage cannot. */
export const RETURNED_WORDS_LABEL = 'What came back';
/** What the button does, the same to the author, the approver and the page. */
export const RETURN_CREDIT_SENTENCE = 'After a return is confirmed, it drafts one credit note per invoice concerned, with one line per billed line: how many came back and are not credited yet, at the price that line was billed at. A person reads the draft, may lower or remove lines, and issues it. Nothing is issued, refunded or used by itself, and a line never takes back more than was billed less what is credited already.';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const active = (row) => !!row && row.lifecycle !== 'retired';
const targetOf = (value) => value?.targetId;
/** Every pair of a stock-taking line table and a credit note of its invoice. */
function offeredOn(authored, entityId) {
    const relations = rows(authored, 'relations').filter(active);
    const linked = (relationId) => targetOf(relations.find((r) => r.relationId === relationId)?.targetEntity);
    const buttons = rows(authored, 'documentGenerations');
    return relations
        .filter((r) => r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === entityId)
        .flatMap(({ relationId }) => {
        const found = recordedLineStock(authored, String(relationId));
        if (!found || !hasPartReturns(authored, found))
            return [];
        const host = found.take.lineStock.host;
        const invoices = new Map(buttons.flatMap((g) => {
            const target = g.target;
            const lines = target.lines;
            return g.sourceEntityId === entityId &&
                target.kind === 'bill' &&
                (lines?.kind === 'relation' || lines?.kind === 'taken') &&
                lines.relationId === relationId
                ? [[target.documentEntityId, lines.kind]]
                : [];
        }));
        return rows(authored, 'openItems').flatMap((item) => {
            const credits = item.credits;
            const lines = item.lines;
            const creditLines = targetOf(relations.find((r) => r.relationId === lines?.relationId)
                ?.sourceEntity);
            const billed = invoices.get(linked(credits?.invoiceRelationId));
            // What a slip took is freed only by the credit's own Quantity: with
            // another number the billing button would call it an amount.
            return credits &&
                creditLines !== undefined &&
                billed !== undefined &&
                (billed !== 'taken' || credits.quantityFieldId !== undefined)
                ? [
                    {
                        take: String(found.take.operationId),
                        quantity: String(host.quantity),
                        credit: String(item.entityId),
                        creditLines,
                        own: credits.quantityFieldId,
                    },
                ]
                : [];
        });
    });
}
/**
 * The members that add the button; `null` where the two halves are not both
 * there, none when each pair has its button already.
 */
export function returnCreditMembers(authored, entityId) {
    const offered = offeredOn(authored, entityId);
    if (!offered.length)
        return null;
    const buttons = rows(authored, 'documentGenerations').map((g) => g.target);
    const fields = rows(authored, 'fields').filter(active);
    const added = new Set();
    return offered
        .filter((one) => !buttons.some((t) => t.kind === 'credit' &&
        t.documentEntityId === one.credit &&
        t.takeOperationId === one.take))
        .flatMap((one, index) => {
        const own = `${one.creditLines.replace(':entity.', ':field.')}_`;
        const { scale } = (fields.find((f) => f.fieldId === one.quantity)
            ?.fieldType ?? {});
        // Another record billed onto the same invoice already stores it.
        const stored = buttons.find((t) => t.kind === 'credit' && t.documentEntityId === one.credit);
        const words = one.own === undefined ? `${own}item` : `${own}what_came_back`;
        const members = [];
        if (stored === undefined && !added.has(one.creditLines)) {
            added.add(one.creditLines);
            members.push({
                kind: 'addField',
                entity: one.creditLines,
                field: one.own === undefined
                    ? {
                        label: RETURNED_QUANTITY_LABEL,
                        type: 'decimal',
                        scale: Number(scale ?? 0),
                    }
                    : { label: RETURNED_WORDS_LABEL, type: 'text' },
            });
        }
        const describe = stored ? stored.describeFieldId : words;
        members.push({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: index === 0
                ? RETURN_CREDIT_LABEL
                : `${RETURN_CREDIT_LABEL} (${String(index + 1)})`,
            source: entityId,
            target: {
                kind: 'credit',
                document: one.credit,
                take: one.take,
                quantity: stored?.quantityFieldId ?? one.own ?? `${own}quantity_back`,
                ...((stored !== undefined || one.own !== undefined
                    ? describe !== undefined
                    : fields.some((f) => f.fieldId === describe &&
                        f.fieldType.kind === 'textFieldType')) && { describe }),
            },
        });
        return members;
    });
}
