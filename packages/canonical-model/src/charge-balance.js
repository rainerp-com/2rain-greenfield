/**
 * HIRE-CORRECT-1: what one price rule is owed for one booking after a hand-over
 * or a return was corrected. One sum, which does not know in which order
 * anything was done:
 *
 *   what stands = every issued line for this booking, by the charges or by hand,
 *                 less every issued credit on those lines;
 *   what is owed = what the use costs as it is recorded now, less what stands.
 *
 * The charges bill by themselves what of the cost they have no line for; they
 * count no line made by hand, and of the credits those of their own button and
 * those on a line of a hand-over that was taken back. The rest is a person's.
 */
import { nothingToCredit } from './let-go.js';
const sum = (rows) => rows.reduce((total, row) => total + BigInt(row.cents), 0n);
/** What is owed in all, and what of it no charge bills: above zero a person
 * bills it, below zero a person credits it. */
export function owedOf(b) {
    const stands = BigInt(b.issued) + BigInt(b.byHand) - sum(b.credits);
    const owed = BigInt(b.cost) - stands;
    const left = owed - BigInt(b.letGo?.cents ?? '0');
    return { stands, owed: left, byHand: left - BigInt(b.next) };
}
/** Whether the record drafts the whole credit for what is too much itself. */
export const draftsAll = (b) => b.unknown === undefined &&
    b.drafts !== undefined &&
    owedOf(b).byHand + BigInt(b.drafts) >= 0n;
const LISTED = 6;
const amount = (cents) => {
    const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
    return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
};
const wordsIn = (currency) => {
    const money = (cents) => `${currency} ${amount(cents)}`;
    return {
        money,
        listed: (rows) => rows
            .slice(0, LISTED)
            .map((row) => `${row.number} ${money(BigInt(row.cents))}`)
            .join(', ') +
            (rows.length > LISTED ? ` and ${String(rows.length - LISTED)} more` : ''),
    };
};
/** The invoices something still stands on. */
const standingOn = (invoices) => invoices
    .filter((one) => BigInt(one.cents) > 0n)
    .slice(0, LISTED)
    .map((one) => one.number)
    .join(' or ');
/** What a person credits of `cents`, and where. A credit already used on those
 * invoices that names no line may have been for this, so it is named and never
 * asked for a second time beside it; nor is one that is drafted, not issued. */
export function creditWords(cents, { invoices, loose, drafted = [], taxed, over, }, currency) {
    const { money, listed } = wordsIn(currency);
    if (drafted.length) {
        const on = sum(drafted);
        const said = `${drafted.length === 1 ? 'A credit' : 'Credits'} for ${money(on)} ${drafted.length === 1 ? 'is' : 'are'} drafted, not issued yet`;
        if (on < cents)
            return `${said}; ${creditWords(cents - on, { invoices, loose, ...(taxed && { taxed }) }, currency)}`;
        return (said +
            (on > cents
                ? `: ${money(on - cents)} more than there is to credit, so lower that before it is issued.`
                : '.') +
            (loose.length
                ? ` ${listed(loose)} ${loose.length === 1 ? 'was used on those invoices already and names' : 'were used on those invoices already and name'} no line: if that was for this, that much less is to be credited.`
                : ''));
    }
    // LOST-UNIT-2: never "one or the other" where each has an amount of its own.
    const each = new Map();
    for (const one of over ?? [])
        each.set(one.number, (each.get(one.number) ?? 0n) + BigInt(one.cents));
    if (!loose.length && each.size > 1)
        return `give a credit for ${[...each].map(([number, part]) => `${money(part)} on ${number}`).join(' and ')}${taxed ? ', before sales tax' : ''}.`;
    const on = each.size ? [...each.keys()].join(' and ') : standingOn(invoices);
    if (!loose.length)
        return `give a credit for ${money(cents)}${taxed ? ' before sales tax' : ''} on ${on}.`;
    const rest = cents - sum(loose);
    const [was, names] = loose.length === 1 ? ['was', 'names'] : ['were', 'name'];
    if (taxed)
        return `${money(cents)} before sales tax is to be credited on ${on}. ${listed(loose)}, sales tax included, ${was} used there already and ${names} no line. If that was for this, credit only what is left beside it: compare them with the tax on both.`;
    return `${listed(loose)} ${was} used on ${on} already and ${names} no line. If that was for this, ${rest > 0n ? `give a credit for the rest, ${money(rest)}, on ${on}` : 'nothing is left to credit'}; if it was for something else, that much is to be credited too.`;
}
/** The same in words, with every amount and the number of every document that
 * is counted. `then`: as it will be once a correction is confirmed. */
export function balanceWords(b, then = false) {
    const { money, listed } = wordsIn(b.currency);
    const loose = b.loose.length
        ? ` Not counted, because ${b.loose.length === 1 ? 'it names' : 'they name'} no line: ${listed(b.loose)}. Look whether ${b.loose.length === 1 ? 'it was' : 'they were'} for this.`
        : '';
    const credited = sum(b.credits);
    const invoiced = `${money(BigInt(b.issued) + BigInt(b.byHand))} is invoiced (${listed(b.invoices)} still stands)${credited > 0n ? ` and ${money(credited)} of it was credited (${listed(b.credits)})` : ''}.`;
    if (b.unknown !== undefined)
        return {
            kind: 'unknown',
            words: `${invoiced} What is still owed, or too much, cannot be worked out here: ${b.unknown} Compare them by hand.${loose}`,
        };
    const { byHand, stands } = owedOf(b);
    const next = BigInt(b.next);
    const letGo = b.letGo
        ? ` ${BigInt(b.letGo.cents) > 0n ? `${money(BigInt(b.letGo.cents))} of the cost` : 'What was billed for it'} is not to be billed: its invoice was voided and ${nothingToCredit(b.letGo.lines)}.`
        : '';
    const costs = `It costs ${money(BigInt(b.cost))}${b.goesOn ? ' by now' : ''}, and ${money(stands)} stands billed.${letGo}`;
    // Time paid ahead: the next charge asks more than what it costs by now.
    const ahead = b.goesOn && b.drafts !== undefined;
    const later = next > 0n
        ? ` The next charge bills ${ahead ? 'the rest' : money(next)} by itself.`
        : '';
    if (byHand > 0n)
        return {
            kind: 'owed',
            words: `${invoiced} ${costs}${later} No charge bills what was credited again: bill ${money(byHand)} by hand${then ? '' : `, and write “${b.mark}” in the text of that invoice line, so that it is counted here`}.${credited > 0n ? ' If a credit was given for another reason, leave that much out.' : ''}${loose}`,
        };
    if (byHand < 0n) {
        const drafts = BigInt(b.drafts ?? '0');
        const rest = -byHand - drafts;
        const draft = 'this record drafts the credit for it';
        return {
            kind: 'tooMuch',
            words: `${invoiced} ${costs}${later} That is ${money(-byHand)} too much${b.over?.length
                ? `: ${b.over
                    .slice(0, LISTED)
                    .map((one) => `${one.number}, ${one.days}, ${amount(BigInt(one.cents))} too much`)
                    .join('; ')}. For it, `
                : ': '}${b.goesOn ? 'time still to come may use it up; once it is back, for what is left ' : ''}${!drafts
                ? creditWords(-byHand, b, b.currency)
                : rest <= 0n
                    ? `${draft}.${loose}`
                    : `for ${money(drafts)} of it ${draft}; for the other ${money(rest)}: ${creditWords(rest, b, b.currency)}`}`,
        };
    }
    return {
        kind: 'even',
        words: `${invoiced}${letGo} ${next > 0n ? `The next charge bills the ${ahead ? 'rest' : `other ${money(next)}`}.` : 'Nothing more is owed.'}${loose}`,
    };
}
