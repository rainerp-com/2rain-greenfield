import { roundHalfAwayFromZero } from '../../../packages/canonical-model/src/line-totals.js';
import { decimalDisplayCoefficient, decimalDisplayText, } from '../../../packages/canonical-model/src/calculated-display.js';
// A reading aid for the saved lines already in view. Never prorate a
// journal, apply a tolerance or imply that another bill has been checked.
export function savedChargeDifferences({ charge, receipt, order, otherQuantities = [], issuedElsewhere, uncountedBills = [], returned = '0', }) {
    const messages = [];
    const read = (value, scale) => decimalDisplayCoefficient(value, {
        precision: 38,
        scale,
        currency: null,
        unit: null,
    });
    // These editable lines have a stored amount at scale two, no discount
    // and no tax. Check their own arithmetic even if receipt units differ.
    if (charge.amount !== undefined) {
        const amount = read(charge.amount, 2);
        const quantity = read(charge.quantity, 9);
        const price = read(charge.price, 18);
        if (amount !== null && quantity !== null && price !== null) {
            const expected = roundHalfAwayFromZero({ coefficient: quantity * price, scale: 9 + 18 }, 2);
            if (expected !== amount)
                messages.push(`The saved amount is ${charge.currency} ${decimalDisplayText(amount, 2)}. Quantity times unit price gives ${charge.currency} ${decimalDisplayText(expected, 2)}.`);
        }
    }
    if (charge.unit !== receipt.unit)
        return [
            ...messages,
            'The units differ. Check both lines before comparing them.',
        ];
    if (charge.currency !== receipt.currency) {
        messages.push('The currencies differ. Check both lines before comparing prices.');
    }
    else {
        const billed = read(charge.price, 18);
        const received = read(receipt.price, 18);
        if (billed !== null && received !== null && billed !== received) {
            const more = billed > received;
            const difference = decimalDisplayText(more ? billed - received : received - billed, 18);
            messages.push('The charge is ' +
                charge.currency +
                ' ' +
                difference +
                (more ? ' higher' : ' lower') +
                ' per unit than the receipt.');
        }
    }
    // OWNER-PURCHASE-2: goods received at another price than was ordered.
    if (order.price !== undefined &&
        order.currency === receipt.currency &&
        order.unit === receipt.unit) {
        const ordered = read(order.price, 18);
        const cost = read(receipt.price, 18);
        if (ordered !== null && cost !== null && ordered !== cost)
            messages.push('The receipt is ' +
                receipt.currency +
                ' ' +
                decimalDisplayText(cost > ordered ? cost - ordered : ordered - cost, 18) +
                (cost > ordered ? ' higher' : ' lower') +
                ' per unit than the original request.');
    }
    const arrived = read(receipt.quantity, 9);
    if (arrived === null || arrived < 0n)
        return messages;
    // BATCH-254: goods that went back are not billed (SUPPLIER-RETURN-1).
    const back = returned === null ? null : read(returned, 9);
    const received = back === null || back < 0n ? arrived : arrived > back ? arrived - back : 0n;
    if (back !== null && back > 0n)
        messages.push(decimalDisplayText(back, 9) +
            ' ' +
            charge.unit +
            ' of this receipt line was sent back and is not to be billed.');
    const counted = !uncountedBills.length && back !== null && back >= 0n;
    let total = 0n;
    for (const value of [charge.quantity, ...otherQuantities]) {
        const quantity = read(value, 9);
        if (quantity === null || quantity < 0n)
            return messages;
        total += quantity;
    }
    if (total > received) {
        messages.push('Visible charge lines total ' +
            decimalDisplayText(total, 9) +
            ' ' +
            charge.unit +
            ' for this receipt line, ' +
            decimalDisplayText(total - received, 9) +
            ' ' +
            charge.unit +
            (back ? ' above what was kept of it.' : ' above its saved quantity.'));
    }
    // OWNER-PURCHASE-2: the same arrival billed twice.
    let issued = 0n;
    for (const other of issuedElsewhere ?? []) {
        const quantity = read(other.quantity, 9);
        if (quantity === null || quantity < 0n)
            return messages;
        issued += quantity;
    }
    if (issued > 0n) {
        const left = received > issued ? received - issued : 0n;
        messages.push('Already billed on ' +
            [...new Set(issuedElsewhere.map((other) => other.number))].join(', ') +
            ': ' +
            decimalDisplayText(issued, 9) +
            ' ' +
            charge.unit +
            ' of this receipt line.' +
            // What is left is known only when every type of bill was counted.
            (counted
                ? ' ' +
                    decimalDisplayText(left, 9) +
                    ' ' +
                    charge.unit +
                    ' left to bill.'
                : ''));
    }
    const named = uncountedBills.filter((label) => label !== null);
    if (named.length)
        messages.push('Not counted here: ' +
            named.join(', ') +
            '. More of this receipt line may already be billed there.');
    if (uncountedBills.includes(null))
        messages.push('Bills you cannot read are not counted here. More of this receipt line may already be billed.');
    if ((back === null || back < 0n) &&
        (issued > 0n || (issuedElsewhere && total + issued < received)))
        messages.push('Whether any of this receipt line was sent back could not be read, so what is left to bill is not stated.');
    // Said only when every other issued bill of this line could be read.
    if (issuedElsewhere && counted && total + issued < received)
        messages.push('This charge leaves ' +
            decimalDisplayText(received - issued - total, 9) +
            ' ' +
            charge.unit +
            ' of this receipt line unbilled.');
    return messages;
}
