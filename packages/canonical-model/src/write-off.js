import { WRITTEN_OFF_ROLES } from './record-members.js';
/**
 * BOOKS-GAPS-1: a credit of a customer that goes against a COST account writes
 * off what will never be paid. It is an ordinary credit note a company makes in
 * Customize and names the account of; nothing else marks it. A credit that takes
 * back income, and money received, are none.
 * MADE-COST-1: whatever kind of cost it is.
 */
/** It goes there alone (`declareOpenItemPosting`); were there more beside it,
 * the stricter rules would still hold. */
const costs = (roles) => Array.isArray(roles) &&
    WRITTEN_OFF_ROLES.some((role) => roles.includes(role));
/** Whether a credit role a company picks writes off what a customer owes. */
export const writesOffRole = (direction, role) => direction === 'receivable' && costs([role]);
export const isWriteOff = (item) => item.direction === 'receivable' &&
    item.side === 'credit' &&
    item.credits === undefined &&
    costs(item.posting?.counterRole.allowedRoleIds);
/** The same of a type in a design, before it is compiled. */
export const writesOffIn = (definition, entityId) => {
    const rows = (key) => (definition[key] ?? []);
    return (rows('openItems').some((item) => item.entityId === entityId &&
        item.direction === 'receivable' &&
        item.side === 'credit' &&
        item.credits === undefined) &&
        rows('openItemPostings').some((rule) => rule.openItemEntityId === entityId &&
            costs(rule.counterRole?.allowedRoleIds)));
};
const refer = (of) => String(of?.targetId);
/** The fields and links of a write-off and its one line that an act fills in;
 * where a design wants more of either, a person writes it on its own page. */
export const WRITE_OFF_LINE = {
    number: '_line_number',
    words: '_item',
};
/** The invoice types of a design something can write off, each with what the
 * act rests on: the write-off, its line, its Issue and its use. */
export function writeOffOffers(index) {
    const { part, operationsOf, fieldsOf } = index;
    const items = new Map(part('openItems').map((item) => [String(item.entityId), item]));
    const ends = new Map(part('relations').map((one) => [
        String(one.relationId),
        { from: refer(one.sourceEntity), to: refer(one.targetEntity) },
    ]));
    const field = (id) => id.replace(':entity.', ':field.');
    const offers = new Map();
    const uses = [...part('openItemApplications')].sort((a, b) => String(a.applyOperationId) < String(b.applyOperationId) ? -1 : 1);
    for (const use of uses) {
        const credit = ends.get(String(use.sourceRelationId))?.to ?? '';
        const invoice = ends.get(String(use.targetRelationId))?.to ?? '';
        const [item, billed] = [items.get(credit), items.get(invoice)];
        const rule = part('openItemPostings').find((one) => one.openItemEntityId === credit);
        const roles = rule?.counterRole?.allowedRoleIds;
        const relation = String(item?.lines?.relationId);
        const line = ends.get(relation)?.from;
        if (offers.has(invoice) ||
            item?.direction !== 'receivable' ||
            item.side !== 'credit' ||
            item.credits !== undefined ||
            billed?.side !== 'debit' ||
            !costs(roles) ||
            part('documentTaxes').some(({ entityId }) => entityId === credit) ||
            !line)
            continue;
        const filled = new Set([
            `${field(credit)}_name`,
            String(item.currencyFieldId),
            String(item.documentDateFieldId),
            String(item.counterpartyRelationId),
            `${field(line)}${WRITE_OFF_LINE.number}`,
            `${field(line)}${WRITE_OFF_LINE.words}`,
            String(item.lines.amountFieldId),
            relation,
        ]);
        const wantsMore = [credit, line].some((type) => fieldsOf(type).some((one) => one.presence === 'required' &&
            !filled.has(String(one.fieldId)) &&
            !String(one.fieldId).includes(':derived_state_field.'))) ||
            part('relations').some((one) => one.required === true &&
                one.lifecycle !== 'retired' &&
                [credit, line].includes(refer(one.sourceEntity)) &&
                !filled.has(String(one.relationId)));
        const all = [
            operationsOf(credit, 'createRecordEffect')[0]?.operationId,
            operationsOf(line, 'createRecordEffect')[0]?.operationId,
            item.issue?.operationId,
            use.applyOperationId,
        ];
        if (!wantsMore && all.every((id) => id !== undefined))
            offers.set(invoice, {
                entityId: invoice,
                operationIds: all.map(String),
            });
    }
    return [...offers.values()];
}
