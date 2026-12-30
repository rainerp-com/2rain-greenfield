import { z } from 'zod';
import { taxLineFieldIds } from './document-tax.js';
import { active, rows, target } from './record-fact.js';
/**
 * INTERCO-BILL-1: an invoice to one of your own companies becomes a draft bill
 * there. One entry says which bill type an invoice type becomes, and which
 * cells of a line are copied. A company without the entry has nothing of it, and
 * its release keeps every byte it had. Nothing here posts, sends, gives a right
 * or guesses which customer is a company: a person says that.
 *
 * RULE ZERO: this is the engine alone. It knows no page, list or button; what it
 * can do and what it knows are for the shared catalogues to offer to them.
 */
/** A lower runtime does not know the key and would do nothing with it. */
export const OWN_COMPANY_BILLS_OPERATION_READER = 274;
export const ownCompanyBillSchemas = (id) => ({
    ownCompanyBills: z
        .array(z.strictObject({
        invoiceEntityId: id,
        billEntityId: id,
        copies: z.array(z.strictObject({ from: id, to: id })).max(24),
    }))
        .min(1)
        .max(16)
        .refine((all) => new Set(all.map((one) => one.invoiceEntityId)).size === all.length, 'ownCompanyBills: one entry for each invoice type')
        .optional(),
});
/** In an authored or normalized package, and in a pinned surface payload. */
export const ownCompanyBillsOf = (def) => rows(def, 'ownCompanyBills');
export const declaresOwnCompanyBills = (def) => ownCompanyBillsOf(def).length > 0;
const itemOf = (def, entityId) => rows(def, 'openItems').find((item) => item.entityId === entityId);
const datesOf = (item) => ({
    documentDateFieldId: String(item?.documentDateFieldId),
    ...(item?.dueDateFieldId !== undefined && {
        dueDateFieldId: String(item.dueDateFieldId),
    }),
});
/** What the review says of a bill beside what it names itself. A total that is
 * worked out when it is read stands in no draft. */
function shownCells(def, billEntityId) {
    const bill = itemOf(def, billEntityId);
    const line = lineEntity(def, bill);
    const own = new Set([
        ...idsIn(def, 'rollups', 'derivedTotals'),
        `${billEntityId.replace(':entity.', ':field.')}_name`,
        `${line.replace(':entity.', ':field.')}_line_number`,
        bill.lines.amountFieldId,
        bill.lines.relationId,
        bill.counterpartyRelationId,
        bill.currencyFieldId,
        bill.numberFieldId,
        bill.documentDateFieldId,
        bill.dueDateFieldId,
        bill.subtotalFieldId,
        bill.totalFieldId,
        bill.appliedFieldId,
        bill.balanceFieldId,
        ...rows(def, 'stateMachines').map((m) => m.stateField?.fieldId),
    ]);
    const label = (entityId) => String(rows(def, 'entities').find((e) => e.entityId === entityId)?.label);
    const cells = (entityId) => [
        ...fieldsOf(def, entityId)
            .filter((f) => !own.has(f.fieldId) &&
            !String(f.fieldId).includes(':derived_state_field.'))
            .map((f) => {
            const { options } = f.fieldType;
            return {
                id: String(f.fieldId),
                label: String(f.label),
                ...(options && {
                    options: options.map((o) => ({ id: o.optionId, label: o.label })),
                }),
            };
        }),
        ...linksOf(def, entityId)
            .filter((r) => !own.has(r.relationId))
            .map((r) => ({
            id: String(r.relationId),
            label: label(target(r.targetEntity)),
            link: target(r.targetEntity),
        })),
    ];
    return { head: cells(billEntityId), line: cells(line) };
}
/**
 * Cells of a line that are never offered: how it is taxed (what stands for a
 * customer is no answer for a supplier's bill), and which account, shop or job
 * it is booked for. Those are the other company's own to say.
 */
function neverCopied(def, item) {
    const rule = (rows(def, 'openItemPostings').find((r) => r.openItemEntityId === item.entityId)?.counterRole ?? {});
    return new Set([
        ...rows(def, 'documentTaxes')
            .filter((tax) => tax.entityId === item.entityId)
            .flatMap((tax) => taxLineFieldIds(tax)),
        rule.lineRoleFieldId,
        rule.stockLineFieldId,
        rule.costObjectLink,
        ...(rule.dimensionLinks ?? []).map((one) => one.lineRelationId),
    ]);
}
export const bindOwnCompanyBills = (def) => ({
    ownCompanyBills: ownCompanyBillsOf(def).map((one) => ({
        ...one,
        invoiceDates: datesOf(itemOf(def, one.invoiceEntityId)),
        billDates: datesOf(itemOf(def, one.billEntityId)),
        billCells: shownCells(def, one.billEntityId),
    })),
});
/** The entries of the pinned release. */
export const boundOwnCompanyBills = (surfacePayload) => rows(surfacePayload, 'ownCompanyBills');
const idsIn = (def, ...keys) => keys.flatMap((key) => rows(def, key).map((one) => one.fieldId));
/** What an engine fills in, which nobody may write. */
const written = (def) => new Set([
    ...idsIn(def, 'derivedDecimals', 'rollups', 'derivedTotals'),
    ...rows(def, 'stateMachines').map((m) => m.stateField?.fieldId),
    ...rows(def, 'fields')
        .filter((f) => f.numbering !== undefined)
        .map((f) => f.fieldId),
]);
const lineEntity = (def, item) => {
    const relationId = item.lines.relationId;
    const relation = rows(def, 'relations').find((r) => r.relationId === relationId);
    return target(relation?.sourceEntity);
};
const fieldsOf = (def, entityId) => rows(def, 'fields').filter((f) => active(f) && target(f.entity) === entityId);
const linksOf = (def, entityId) => rows(def, 'relations').filter((r) => active(r) && target(r.sourceEntity) === entityId);
/** A record every company has, so that a paper of another one may name it. */
const shared = (def, entityId) => active(rows(def, 'entities').find((e) => e.entityId === entityId)) &&
    rows(def, 'entities').find((e) => e.entityId === entityId)
        ?.companyOwnership !== 'entityOwned';
/** Whether whatever stands in `from` always fits in `to`, unchanged. */
function fits(from, to) {
    const [a, b] = [from.fieldType, to.fieldType];
    if (a.kind !== b.kind)
        return false;
    if (a.kind === 'textFieldType')
        return Number(a.maximumLength) <= Number(b.maximumLength);
    if (a.kind === 'exactDecimalFieldType')
        return (Number(a.scale) <= Number(b.scale) &&
            Number(a.precision) - Number(a.scale) <=
                Number(b.precision) - Number(b.scale));
    return a.kind === 'integerFieldType' || a.kind === 'dateFieldType';
}
/** An invoice or a bill with lines that an owner built and that is issued. */
const papers = (def, direction) => rows(def, 'openItems').filter((item) => active(rows(def, 'entities').find((e) => e.entityId === item.entityId)) &&
    item.direction === direction &&
    item.side === 'debit' &&
    item.lines !== undefined &&
    item.issue !== undefined &&
    item.documentDateFieldId !== undefined &&
    // Issued only together with what pays it: it would stand alone.
    !rows(def, 'openItemApplications').some((a) => a.targetIssue?.operationId ===
        item.issue.operationId));
/** Every pair of an invoice type and a bill type, from the design itself. */
export function ownCompanyBillHosts(def, 
/** The name people gave a link; without it, the record type it names. */
linkLabel) {
    const label = (entityId) => String(rows(def, 'entities').find((e) => e.entityId === entityId)?.label);
    const linked = (r) => linkLabel?.(String(r.relationId)) ?? label(target(r.targetEntity));
    const filled = written(def);
    // Worked out when it is read: no line holds it.
    const unstored = new Set(idsIn(def, 'rollups', 'derivedTotals'));
    return papers(def, 'receivable').flatMap((invoice) => papers(def, 'payable').flatMap((bill) => {
        const invoiceLine = lineEntity(def, invoice);
        const billLine = lineEntity(def, bill);
        const amount = bill.lines.amountFieldId;
        // A bill that works its amounts out itself cannot take the invoice's.
        if (!invoiceLine || !billLine || filled.has(amount))
            return [];
        const lineSaid = new Set([
            amount,
            bill.lines.relationId,
            `${billLine.replace(':entity.', ':field.')}_line_number`,
        ]);
        const own = new Set([
            invoice.lines.amountFieldId,
            invoice.lines.relationId,
            `${invoiceLine.replace(':entity.', ':field.')}_line_number`,
        ]);
        const theirs = neverCopied(def, invoice);
        const ours = neverCopied(def, bill);
        const to = {
            fields: fieldsOf(def, billLine).filter((f) => !lineSaid.has(f.fieldId) &&
                !filled.has(f.fieldId) &&
                !ours.has(f.fieldId)),
            links: linksOf(def, billLine).filter((r) => !lineSaid.has(r.relationId) &&
                r.ownership === 'reference' &&
                !ours.has(r.relationId)),
        };
        const copies = [
            ...fieldsOf(def, invoiceLine)
                .filter((f) => !own.has(f.fieldId) &&
                !unstored.has(f.fieldId) &&
                !theirs.has(f.fieldId))
                .flatMap((from) => to.fields
                .filter((f) => fits(from, f))
                .map((f) => ({
                from: String(from.fieldId),
                fromLabel: String(from.label),
                to: String(f.fieldId),
                toLabel: String(f.label),
                required: f.presence === 'required',
            }))),
            ...linksOf(def, invoiceLine)
                .filter((r) => !own.has(r.relationId) &&
                !theirs.has(r.relationId) &&
                shared(def, target(r.targetEntity)))
                .flatMap((from) => to.links
                .filter((r) => target(r.targetEntity) === target(from.targetEntity))
                .map((r) => ({
                from: String(from.relationId),
                fromLabel: linked(from),
                to: String(r.relationId),
                toLabel: linked(r),
                required: r.required === true,
            }))),
        ];
        const said = new Set([
            `${String(bill.entityId).replace(':entity.', ':field.')}_name`,
            bill.counterpartyRelationId,
            bill.currencyFieldId,
            bill.numberFieldId,
            bill.documentDateFieldId,
            bill.subtotalFieldId,
            bill.totalFieldId,
            bill.appliedFieldId,
            bill.balanceFieldId,
        ]);
        const asks = (entityId, known) => [
            ...fieldsOf(def, entityId)
                .filter((f) => f.presence === 'required' &&
                !known.has(f.fieldId) &&
                !filled.has(f.fieldId) &&
                !String(f.fieldId).includes(':derived_state_field.'))
                .map((f) => String(f.label)),
            ...linksOf(def, entityId)
                .filter((r) => r.required === true && !known.has(r.relationId))
                .map(linked),
        ];
        const can = new Set([...lineSaid, ...copies.map((c) => c.to)]);
        const named = fieldsOf(def, String(bill.entityId)).some((f) => f.fieldId ===
            `${String(bill.entityId).replace(':entity.', ':field.')}_name`);
        return [
            {
                invoiceEntityId: String(invoice.entityId),
                invoiceLabel: label(invoice.entityId),
                billEntityId: String(bill.entityId),
                billLabel: label(bill.entityId),
                copies,
                unanswered: [
                    ...(named ? [] : ['Name']),
                    ...asks(String(bill.entityId), said),
                    ...asks(billLine, can),
                ],
            },
        ];
    }));
}
/** What does not hold together, in words, or null: asked by Customize, and by
 * the compiler of a design written by hand. */
export function ownCompanyBillProblem(hosts, one) {
    const host = hosts.find((h) => h.invoiceEntityId === one.invoiceEntityId &&
        h.billEntityId === one.billEntityId);
    if (!host)
        return `These two cannot be used together (${one.invoiceEntityId}, ${one.billEntityId}). Choose an invoice type and a bill type you built, both with lines.`;
    if (host.unanswered.length)
        return `“${host.billLabel}” asks for ${host.unanswered.map((l) => `“${l}”`).join(', ')}, and an invoice does not say it. Make it optional first, or choose another bill type.`;
    if (new Set(one.copies.map((c) => c.to)).size !== one.copies.length)
        return `Two cells of a line go into the same one on “${host.billLabel}”. Choose one of them.`;
    const wrong = one.copies.find((c) => !host.copies.some((h) => h.from === c.from && h.to === c.to));
    if (wrong)
        return `A cell that was chosen cannot be copied as it is (${wrong.from}, ${wrong.to}).`;
    const left = [
        ...new Set(host.copies
            .filter((h) => h.required && !one.copies.some((c) => c.to === h.to))
            .map((h) => h.toLabel)),
    ];
    return left.length
        ? `A line of “${host.billLabel}” must have ${left.map((l) => `“${l}”`).join(', ')}. Choose what goes into it.`
        : null;
}
export function ownCompanyBillsProblem(def) {
    if (!declaresOwnCompanyBills(def))
        return null;
    const hosts = ownCompanyBillHosts(def);
    for (const one of ownCompanyBillsOf(def)) {
        const message = ownCompanyBillProblem(hosts, one);
        if (message)
            return { entityId: one.invoiceEntityId, message };
    }
    return null;
}
/** The refusal in words, and the way out. */
export const ownBillStopWords = (why, buyer, most) => ({
    billStands: `This invoice has its bill in ${buyer} already. It is made once.`,
    notIssued: 'Only an issued invoice becomes a bill. Issue it first; one that was voided makes none.',
    taxed: `This invoice was worked out for tax, or one of the two companies is registered for sales tax. How tax between your own companies is treated is for your accountant to say, so no bill is made. Enter the bill in ${buyer} by hand.`,
    otherCurrency: `This invoice is in another currency than the books of the two companies. Nothing is converted, so no bill is made. Enter the bill in ${buyer} by hand.`,
    noLines: `This invoice has no lines to copy. Enter the bill in ${buyer} by hand.`,
    tooManyLines: `This invoice has more than ${String(most)} lines, more than one press copies. Enter the bill in ${buyer} by hand.`,
    supplierMissing: `Nobody has said yet which supplier in ${buyer} stands for this company, so no bill is made.`,
})[why];
const cents = (amount) => {
    const match = /^(-?)(\d+)(?:\.(\d{1,18}))?$/u.exec(amount);
    if (!match)
        throw new RangeError('not an amount');
    const value = BigInt(match[2] + (match[3] ?? '').padEnd(18, '0'));
    return match[1] ? -value : value;
};
/** 1,200.00: two places at least, and no place left out. */
export function paperAmount(value) {
    const digits = String(value < 0n ? -value : value).padStart(19, '0');
    const part = digits.slice(-18).replace(/0+$/u, '').padEnd(2, '0');
    const whole = digits.slice(0, -18).replace(/\B(?=(?:\d{3})+$)/gu, ',');
    return `${value < 0n ? '-' : ''}${whole}.${part}`;
}
export const paperMoney = (currency, amount) => `${currency} ${paperAmount(cents(amount))}`;
/**
 * What does not match between an invoice and the bill it became, and what a
 * person can do about it. The same words hold for both papers; nothing is done
 * by itself in either company. An empty list: they agree.
 */
export function paperDifferences({ invoice, bill }, seller, buyer) {
    const { currency } = invoice;
    const money = (value) => `${currency} ${paperAmount(value)}`;
    const gone = bill.state === 'void' || bill.state === 'removed';
    if (invoice.state === 'void')
        return gone
            ? []
            : bill.state === 'draft'
                ? [
                    `The invoice was voided in ${seller}. This draft bill is not owed any more: remove it in ${buyer}.`,
                ]
                : [
                    `The invoice was voided in ${seller}, but the bill of ${paperMoney(bill.currency, bill.total)} still stands in ${buyer}. Void it there. If something was paid on it, take the payment off first.`,
                ];
    if (gone)
        return [
            `The bill was ${bill.state === 'void' ? 'voided' : 'removed'} in ${buyer}, but the invoice of ${paperMoney(currency, invoice.total)} still stands in ${seller}. Make the bill again, or void or credit the invoice there.`,
        ];
    if (bill.currency !== currency)
        return [
            `The invoice is in ${currency} and the bill in ${bill.currency}. Correct the bill in ${buyer}.`,
        ];
    const said = [];
    const apart = cents(invoice.total) - cents(bill.total);
    if (apart !== 0n)
        said.push(`The invoice is ${paperMoney(currency, invoice.total)} and the bill is ${paperMoney(currency, bill.total)}: ${money(apart < 0n ? -apart : apart)} does not match. ${bill.state === 'draft'
            ? `Correct the lines of the draft in ${buyer} before it is issued.`
            : `Void the bill in ${buyer} and make it again, or enter a credit there.`}`);
    if (invoice.credited !== null && bill.credited !== null) {
        const more = cents(invoice.credited) - cents(bill.credited);
        if (more > 0n)
            said.push(`${seller} credited ${money(cents(invoice.credited))} of this invoice, and ${buyer} took ${money(cents(bill.credited))} off its bill: ${money(more)} does not match. ${bill.state === 'draft'
                ? `Take it off the draft in ${buyer}, or issue the bill and enter a supplier credit of ${money(more)} there.`
                : `Enter a supplier credit of ${money(more)} in ${buyer}.`}`);
        if (more < 0n)
            said.push(`${buyer} took ${money(cents(bill.credited))} off its bill, and ${seller} credited ${money(cents(invoice.credited))} of this invoice: ${money(-more)} does not match. Credit ${money(-more)} in ${seller}, or take the credit back in ${buyer}.`);
    }
    if (said.length || invoice.owed === null || bill.owed === null)
        return said;
    const owed = cents(invoice.owed) - cents(bill.owed);
    return owed === 0n
        ? []
        : [
            `${seller} is still owed ${paperMoney(currency, invoice.owed)}, and ${buyer} still owes ${paperMoney(currency, bill.owed)}: ${money(owed < 0n ? -owed : owed)} does not match. A payment or a credit is entered in one company only.`,
        ];
}
