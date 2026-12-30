import { BANK_CAPABILITY_IDS, bankArgumentsFromPage, } from '../../canonical-model/src/ledger-bank.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { bankDecimal, bankStepInputs, typedMinor, } from './bank-completion-review.js';
import { withTrustedRequestTransaction } from './request-context.js';
/** The ledger takes at most this many payments in one deposit. */
const MOST_PAYMENTS = 200;
const refused = (message) => ({
    kind: 'refused',
    message,
});
const paymentKey = (line) => String(line.entryNumber) +
    (line.lineNumber === 1 ? '' : ':' + String(line.lineNumber));
const payments = (count) => `${String(count)} payment${count === 1 ? '' : 's'}`;
const shownPayment = (p) => `${p.number ?? p.reference?.replaceAll('_', ' ') ?? 'Payment'} · ${p.date} · ${p.currency} ${bankDecimal(p.amount, p.minorUnit)}`;
/** Whether what waits to be banked is what undeposited funds holds. */
export function waitingWords(review) {
    if (!review.balances.length)
        return 'No payment is waiting to be banked, and undeposited funds is zero.';
    return review.balances
        .map((b) => {
        const waiting = `${b.currency} ${bankDecimal(b.waiting, b.minorUnit)}`;
        const balance = `${b.currency} ${bankDecimal(b.balance, b.minorUnit)}`;
        if (!review.complete)
            return `The first ${String(review.waiting.length)} waiting payments are read here, so their total cannot be compared with undeposited funds (${balance}). Deposit some, then look again.`;
        const list = `Waiting to be banked: ${payments(b.count)}, ${waiting}.`;
        if (BigInt(b.waiting) === BigInt(b.balance))
            return `${list} Undeposited funds in the books is the same.`;
        const gap = BigInt(b.balance) - BigInt(b.waiting);
        return `${list} Undeposited funds in the books is ${balance}: ${b.currency} ${bankDecimal(String(gap), b.minorUnit)} different. Something other than a waiting payment was posted to that account, such as a journal entered by hand. Ask your bookkeeper to check it.`;
    })
        .join(' ');
}
/**
 * A deposit that takes more than undeposited funds holds is said, not refused:
 * a payment moved to the bank by a journal still waits here, and banking it
 * again would put the same money in the bank twice.
 */
function belowZero(review, first, total) {
    const books = review.balances.find((b) => b.currency === first.currency);
    const balance = BigInt(books?.balance ?? 0);
    if (balance >= total)
        return '';
    const shown = (amount) => `${first.currency} ${bankDecimal(String(amount), first.minorUnit)}`;
    return `. Check this first: undeposited funds holds ${shown(balance)} in the books, and this deposit would leave it at ${shown(balance - total)}. Some of this money may already be in the bank, moved there by a journal.`;
}
/** The deposit a person picked, checked in words before the ledger does. */
export function reviewDeposit(review, typed) {
    const waiting = new Map(review.waiting.map((p) => [paymentKey(p), p]));
    const chosen = [];
    const seen = new Set();
    for (const line of typed.picked) {
        const key = paymentKey(line);
        const payment = waiting.get(key);
        if (!payment)
            return {
                refusal: `Entry ${key} is not a payment waiting to be banked in this company. It may already be in a deposit. Nothing was posted.`,
            };
        if (seen.has(key))
            return { refusal: `Entry ${key} is named twice. Name it once.` };
        seen.add(key);
        chosen.push(payment);
    }
    const [first] = chosen;
    if (!first)
        return { refusal: 'Choose at least one payment.' };
    if (chosen.length > MOST_PAYMENTS)
        return {
            refusal: `One deposit takes at most ${String(MOST_PAYMENTS)} payments. Choose fewer.`,
        };
    if (chosen.some((p) => p.currency !== first.currency))
        return {
            refusal: 'The chosen payments are in more than one currency. Make one deposit for each currency.',
        };
    const bank = review.accounts.find((a) => a.code === typed.bank.trim());
    if (!bank)
        return {
            refusal: `There is no active cash account with code ${typed.bank} in this company.`,
        };
    const total = chosen.reduce((sum, p) => sum + BigInt(p.amount), 0n);
    const shownTotal = `${first.currency} ${bankDecimal(String(total), first.minorUnit)}`;
    if (typedMinor(typed.total, first.minorUnit) !== total)
        return {
            refusal: `The chosen payments add up to ${shownTotal}, not ${typed.total}. Check them against your deposit slip.`,
        };
    return {
        receipts: `${payments(chosen.length)}: ${chosen.map(shownPayment).join('; ')}`,
        bank: `${bank.code} ${bank.label}`,
        total: shownTotal + belowZero(review, first, total),
    };
}
export function bankDepositTaskInputReview(pool) {
    const read = (view, company, asked) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.bank_deposit_review($1,$2,$3,$4) AS r', [
        company.toLowerCase(),
        view.release.releaseId.toLowerCase(),
        view.pointer.fence,
        asked ?? null,
    ])).rows[0]?.r ?? null);
    return {
        suggestions: async () => null,
        async offers(view, action, company) {
            const deposit = bankStepInputs(view, action, BANK_CAPABILITY_IDS.deposit);
            const undo = bankStepInputs(view, action, BANK_CAPABILITY_IDS.depositVoid);
            if (!deposit && !undo)
                return null;
            const review = await read(view, company);
            if (!review)
                return null;
            const inputs = {};
            const receipts = deposit?.get('receipts');
            const bank = deposit?.get('bankAccountId');
            const voided = undo?.get('depositId');
            if (receipts)
                inputs[receipts] = {
                    many: true,
                    options: review.waiting.slice(0, MOST_PAYMENTS).map((p) => ({
                        value: paymentKey(p),
                        label: shownPayment(p),
                    })),
                };
            if (bank)
                inputs[bank] = {
                    many: false,
                    options: review.accounts.map((a) => ({
                        value: a.code,
                        label: `${a.code} ${a.label}`,
                    })),
                };
            if (voided)
                inputs[voided] = {
                    many: false,
                    typed: review.moreDeposits,
                    options: review.deposits.map((d) => ({
                        value: String(d.entryNumber),
                        label: `Entry ${String(d.entryNumber)} · ${d.date} · ${d.currency} ${bankDecimal(d.total, d.minorUnit)} into ${d.account} · ${payments(d.payments)}`,
                    })),
                };
            const more = deposit && review.waiting.length > MOST_PAYMENTS
                ? ` The oldest ${String(MOST_PAYMENTS)} are listed; one deposit takes no more.`
                : '';
            const older = undo && review.moreDeposits
                ? ` The last ${String(review.deposits.length)} deposits are listed. For an older one, type its journal entry number.`
                : '';
            return { note: waitingWords(review) + more + older, inputs };
        },
        async review(view, action, company, inputs) {
            const undo = bankStepInputs(view, action, BANK_CAPABILITY_IDS.depositVoid);
            const deposit = bankStepInputs(view, action, BANK_CAPABILITY_IDS.deposit);
            if (!undo && !deposit)
                return null;
            const unread = refused('The payments waiting to be banked could not be read. You may not hold the deposit permission for this company.');
            const input = undo?.get('depositId');
            const entry = input ? (inputs[input] ?? '').trim() : '';
            const review = await read(view, company, entry).catch(() => null);
            if (!review)
                return unread;
            if (undo) {
                const found = review.deposits.find((d) => String(d.entryNumber) === entry);
                if (!input)
                    return null;
                if (!found)
                    return refused(`Journal entry ${entry} is not a deposit of this company that can be undone. It may be another kind of entry, or a deposit already undone. Nothing was posted.`);
                return {
                    kind: 'reviewed',
                    inputs: {},
                    shown: {
                        [input]: `Entry ${entry}: ${found.currency} ${bankDecimal(found.total, found.minorUnit)} leaves ${found.account} and returns to undeposited funds; its ${payments(found.payments)} can be banked again`,
                    },
                };
            }
            const at = (argument) => {
                const input = deposit.get(argument);
                return { input, value: input ? (inputs[input] ?? '') : '' };
            };
            const receipts = at('receipts');
            const bank = at('bankAccountId');
            const total = at('expectedTotal');
            if (!receipts.input || !bank.input || !total.input)
                return null;
            const parsed = bankArgumentsFromPage('deposit', { receipts: receipts.value }, () => []);
            if ('refusal' in parsed)
                return refused('The payments are not journal entry numbers (entry:line when not line 1), comma-separated.');
            const checked = reviewDeposit(review, {
                picked: (parsed.arguments.receipts ?? []),
                bank: bank.value,
                total: total.value,
            });
            if ('refusal' in checked)
                return refused(checked.refusal);
            return {
                kind: 'reviewed',
                inputs: {},
                shown: {
                    [receipts.input]: checked.receipts,
                    [bank.input]: checked.bank,
                    [total.input]: checked.total,
                },
            };
        },
    };
}
