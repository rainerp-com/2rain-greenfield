import { BANK_CAPABILITY_IDS, bankArgumentsFromPage, } from '../../canonical-model/src/ledger-bank.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';
const ARGUMENTS = ['bankAccountId', 'currency', 'outstanding'];
/** At most this many items are named one by one; the rest are counted. */
export const SHOWN_ITEMS = 50;
const refused = (message) => ({
    kind: 'refused',
    message,
});
/** Minor units as a decimal in the currency's minor unit, sign first. */
export function bankDecimal(minor, minorUnit) {
    const value = BigInt(minor);
    const negative = value < 0n;
    const digits = (negative ? -value : value)
        .toString()
        .padStart(minorUnit + 1, '0');
    const whole = digits.slice(0, digits.length - minorUnit);
    const fraction = minorUnit > 0 ? '.' + digits.slice(-minorUnit) : '';
    return (negative ? '-' : '') + whole + fraction;
}
/** The decimal the person typed, as minor units, or null when malformed. */
export function typedMinor(text, minorUnit) {
    const match = /^([+-]?)(\d{1,15})(?:\.(\d+))?$/u.exec(text.trim());
    if (!match || (match[3] ?? '').length > minorUnit)
        return null;
    const minor = BigInt(match[2] + (match[3] ?? '').padEnd(minorUnit, '0'));
    return match[1] === '-' ? -minor : minor;
}
/** How many pages of SHOWN_ITEMS the items take (at least one). */
export const itemPages = (count) => Math.max(1, Math.ceil(count / SHOWN_ITEMS));
/** The page the person asked for (1 when empty), or null when malformed. */
export function requestedPage(text) {
    const trimmed = (text ?? '').trim();
    if (trimmed === '')
        return 1;
    return /^[1-9]\d{0,5}$/u.test(trimmed) ? Number(trimmed) : null;
}
/** The plain sentence the review shows for one page of the items. */
export function shownItems(items, minorUnit, currency, page = 1) {
    if (items.length === 0)
        return 'No outstanding items';
    const first = (page - 1) * SHOWN_ITEMS;
    const named = items
        .slice(first, first + SHOWN_ITEMS)
        .map((item) => `entry ${String(item.entryNumber)}${item.lineNumber === 1 ? '' : ':' + String(item.lineNumber)} · ${item.date} · ${bankDecimal(item.amount, minorUnit)} ${currency}`);
    const pages = itemPages(items.length);
    const where = pages === 1
        ? ''
        : ` (page ${String(page)} of ${String(pages)}, items ${String(first + 1)} to ${String(first + named.length)}${page < pages ? `; Edit inputs and type page ${String(page + 1)} for the next` : ''})`;
    return `${String(items.length)} outstanding ${items.length === 1 ? 'item' : 'items'}${where}: ${named.join('; ')}`;
}
/**
 * Review fix L2 (ruling C): what Confirm covers, in words: every item, and
 * how many of them this page does not show.
 */
export function coverage(count, page) {
    const pageStart = (page - 1) * SHOWN_ITEMS;
    const notShown = count - Math.max(0, Math.min(SHOWN_ITEMS, count - pageStart));
    return (`Confirming completes the month with all ${String(count)} outstanding ${count === 1 ? 'item' : 'items'}` +
        (notShown > 0
            ? `, including ${String(notShown)} not shown on this page.`
            : '.'));
}
/** A refusal of the review read, in plain words with what it names. */
export function refusalWords(code, detail) {
    const named = detail ? ` (${detail})` : '';
    if (code === 'bank.outstandingRefused')
        return `Entry ${detail ?? ''} is not an older outstanding item of this bank account. Check the entry number (entry:line when not line 1).`;
    if (code === 'bank.entryUnknown')
        return `Entry ${detail ?? ''} is not a journal entry of this company. Check the entry number (entry:line when not line 1).`;
    if (code === 'bank.accountUnknown')
        return `There is no account with code ${detail ?? ''} in this company.`;
    if (code === 'bank.reconciliationUnavailable')
        return 'This bank account has no reconciliation in progress. Start one from a statement first.';
    return `This reconciliation cannot be reviewed (${code}${named}).`;
}
/**
 * The page inputs of the single step of `action` when that step runs the bank
 * capability `capability` (argument name to input id), or null.
 */
export function bankStepInputs(view, action, capability) {
    const step = action.steps.length === 1 ? action.steps[0] : undefined;
    if (!step)
        return null;
    const payload = view.projections.operation.payload;
    const operations = Array.isArray(payload?.operations)
        ? payload.operations
        : [];
    const operation = operations.find((op) => op.operationId === step.operation.targetId);
    const effect = operation?.effect;
    if (effect?.capability?.targetId !== capability)
        return null;
    const inputOf = new Map();
    for (const binding of step.bindings)
        if (binding.path.length === 2 &&
            binding.path[0] === 'arguments' &&
            binding.value.source === 'input' &&
            binding.value.inputId)
            inputOf.set(binding.path[1], binding.value.inputId);
    return inputOf;
}
const entryName = (entry) => `${String(entry.entryNumber)}${entry.lineNumber === 1 ? '' : ':' + String(entry.lineNumber)}`;
/**
 * The words the Match review shows for each unmatched statement line and its
 * candidate journal lines (date, amount, reference), so a match is chosen from
 * what is listed rather than typed blind.
 */
export function shownCandidates(review) {
    const minorUnit = Number(review.minorUnit ?? 2);
    const open = (review.lines ?? []).filter((line) => !line.match);
    if (open.length === 0)
        return 'Every statement line is matched.';
    return open
        .map((line) => `Statement line ${String(line.line)} · ${line.date} · ${bankDecimal(line.amount, minorUnit)} · ${line.description}: ` +
        (line.candidates.length === 0
            ? 'no journal line with this amount (post it as a fee or interest, or record the payment)'
            : line.candidates
                .map((c) => `entry ${entryName(c)} · ${c.date} · ${bankDecimal(c.amount, minorUnit)}${c.reference ? ' · ' + c.reference : ''}${c.returnedWith != null ? ` · returned with entry ${String(c.returnedWith)} (match both)` : ''}`)
                .join(' or ') + moreCandidates(line)))
        .join('; ');
}
/** Review fix L7: the candidates past the 5 listed are counted, not hidden. */
function moreCandidates(line) {
    const more = Number(line.candidateCount ?? 0) - line.candidates.length;
    return more > 0
        ? ` and ${String(more)} more with this amount (type the entry number)`
        : '';
}
/** The pairs to type for the lines that have exactly one candidate. */
export function singleCandidatePairs(review) {
    return (review.lines ?? [])
        .filter((line) => !line.match &&
        line.candidates.length === 1 &&
        Number(line.candidateCount ?? 1) === 1)
        .map((line) => `${String(line.line)}=${entryName(line.candidates[0])}`)
        .join(', ');
}
/**
 * ACCOUNTING-WIRING-2 (1e): the review step of "Match statement lines". It
 * reads, as the signed-in person (`bank_match_review`, reconcile permission),
 * every unmatched statement line with its candidate journal lines, and shows
 * each typed pair with both sides (date, amount, reference); with nothing
 * typed it lists the candidates and the pairs to type.
 */
export function bankMatchTaskInputReview(pool) {
    const read = (view, company, args) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.bank_match_review($1,$2,$3,$4) AS r', [
        company.toLowerCase(),
        view.release.releaseId.toLowerCase(),
        view.pointer.fence,
        JSON.stringify(args),
    ])).rows[0]?.r ?? null).catch(() => undefined);
    return {
        // The candidates need the bank account typed first: the review lists them.
        suggestions: async () => null,
        async review(view, action, company, inputs) {
            const inputOf = bankStepInputs(view, action, BANK_CAPABILITY_IDS.match);
            if (!inputOf)
                return null;
            const pairsInput = inputOf.get('pairs');
            const typed = {};
            for (const argument of ['bankAccountId', 'currency', 'pairs']) {
                const input = inputOf.get(argument);
                if (input && inputs[input] !== undefined)
                    typed[argument] = inputs[input];
            }
            const page = bankArgumentsFromPage('match', typed, () => []);
            if ('refusal' in page)
                return refused('The matches are not written as statement line = journal entry number (entry:line when not line 1), comma-separated.');
            const review = await read(view, company, page.arguments);
            if (review === undefined)
                return refused('The statement lines could not be read. Try again.');
            if (review === null)
                return refused('The statement lines could not be read. You may not hold the reconcile permission for this company.');
            if (review.refused)
                return refused(refusalWords(review.refused, review.detail));
            const unmatchInput = inputOf.get('unmatch');
            const undoing = unmatchInput && (inputs[unmatchInput] ?? '').trim();
            const pairs = review.typed ?? [];
            if (pairs.length === 0 && !undoing) {
                const ready = singleCandidatePairs(review);
                return refused(`Type the matches to confirm. ${shownCandidates(review)}.` +
                    (ready ? ` Lines with one candidate: ${ready}.` : ''));
            }
            const minorUnit = Number(review.minorUnit ?? 2);
            const lineOf = new Map((review.lines ?? []).map((l) => [l.line, l]));
            const described = [];
            // Ruling B (i): a returned deposit is matched only with its return.
            const typedNumbers = new Set(pairs.map((pair) => String(pair.entry?.entryNumber ?? '')));
            for (const pair of pairs)
                if (pair.entry?.returnedWith != null &&
                    !typedNumbers.has(String(pair.entry.returnedWith)))
                    return refused(`Entry ${entryName(pair.entry)} and entry ${String(pair.entry.returnedWith)} are a deposit and its return. Match both in this step, each to its own statement line, or neither.`);
            for (const pair of pairs) {
                const line = lineOf.get(pair.statementLine);
                if (!line)
                    return refused(`Statement line ${String(pair.statementLine)} is not on this statement.`);
                if (!pair.entry)
                    return refused(`The journal line paired with statement line ${String(pair.statementLine)} is not on this bank account.`);
                if (BigInt(pair.entry.amount) !== BigInt(line.amount))
                    return refused(`Statement line ${String(line.line)} is ${bankDecimal(line.amount, minorUnit)} but entry ${entryName(pair.entry)} is ${bankDecimal(pair.entry.amount, minorUnit)}.`);
                described.push(`line ${String(line.line)} (${line.date}, ${bankDecimal(line.amount, minorUnit)}, ${line.description}) = entry ${entryName(pair.entry)} (${pair.entry.date}, ${bankDecimal(pair.entry.amount, minorUnit)}${pair.entry.reference ? ', ' + pair.entry.reference : ''})`);
            }
            if (!pairsInput)
                return null;
            return {
                kind: 'reviewed',
                inputs: {},
                shown: {
                    [pairsInput]: described.length === 0 ? 'None' : described.join('; '),
                },
            };
        },
    };
}
export function bankCompletionTaskInputReview(pool) {
    const completeStep = (view, action) => bankStepInputs(view, action, BANK_CAPABILITY_IDS.complete);
    return {
        suggestions: async () => null,
        async review(view, action, company, inputs) {
            const inputOf = completeStep(view, action);
            if (!inputOf)
                return null;
            const countInput = inputOf.get('expectedOutstandingCount');
            const totalInput = inputOf.get('expectedOutstandingTotal');
            const reviewInput = inputOf.get('expectedReview');
            const pageInput = inputOf.get('reviewPage');
            // A release whose Complete Task cannot carry the confirmation is not
            // reviewable: the ledger would refuse it anyway.
            if (!countInput || !totalInput || !reviewInput)
                return refused('This Complete step cannot carry the confirmed outstanding items. Update the application first.');
            const typed = {};
            for (const argument of ARGUMENTS) {
                const input = inputOf.get(argument);
                if (input && inputs[input] !== undefined)
                    typed[argument] = inputs[input];
            }
            const page = bankArgumentsFromPage('complete', typed, () => []);
            if ('refusal' in page)
                return refused('The older outstanding items are not journal entry numbers (entry:line when not line 1), comma-separated.');
            const review = await withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.bank_completion_review($1,$2,$3,$4) AS r', [
                company.toLowerCase(),
                view.release.releaseId.toLowerCase(),
                view.pointer.fence,
                JSON.stringify(page.arguments),
            ])).rows[0]?.r ?? null).catch(() => undefined);
            if (review === undefined)
                return refused('The outstanding items could not be read. Try again.');
            if (review === null)
                return refused('The outstanding items could not be read. You may not hold the reconcile permission for this company.');
            if (review.refused)
                return refused(refusalWords(review.refused, review.detail));
            const minorUnit = Number(review.minorUnit ?? 2);
            const currency = String(review.currency ?? '');
            const items = review.items ?? [];
            const shownPage = requestedPage(pageInput ? inputs[pageInput] : undefined);
            if (shownPage === null || shownPage > itemPages(items.length))
                return refused(`There ${itemPages(items.length) === 1 ? 'is 1 page' : `are ${String(itemPages(items.length))} pages`} of outstanding items (${String(items.length)} items, ${String(SHOWN_ITEMS)} per page). Type a page from 1 to ${String(itemPages(items.length))}.`);
            // Review fix L4 (ruling D): no Confirm when the month cannot complete
            // yet; the items stay reviewable page by page. BATCH-247A (review N1):
            // checked before the page references, so pages 2 and up open in this
            // state too (a refused review is never bound, so nothing can mix).
            if (BigInt(review.difference ?? 0) !== 0n ||
                Number(review.unmatchedLines ?? 0) !== 0)
                return refused(`This month cannot be completed yet: difference ${bankDecimal(review.difference ?? 0, minorUnit)} ${currency}, ${String(review.unmatchedLines ?? 0)} unmatched statement ${Number(review.unmatchedLines ?? 0) === 1 ? 'line' : 'lines'}. Match or post the remaining lines first. ${shownItems(items, minorUnit, currency, shownPage)}.`);
            // Review fix L1 (ruling C): every page of one review comes from the
            // same items. Page 1 starts a review; a later page must carry the
            // reference of the page before it (kept through Edit inputs).
            const token = String(review.reviewToken ?? '');
            const carriedReference = (inputs[reviewInput] ?? '').trim();
            if (shownPage > 1 && carriedReference === '')
                return refused('Open page 1 first: every page of one review must come from the same outstanding items.');
            if (shownPage > 1 && carriedReference !== token)
                return refused('The outstanding items changed since the page you saw, so this page would mix two different lists. Type page 1 to start the review again.');
            const count = String(review.outstandingItems ?? items.length);
            const total = bankDecimal(review.outstanding ?? 0, minorUnit);
            const typedCount = (inputs[countInput] ?? '').trim();
            const typedTotal = (inputs[totalInput] ?? '').trim();
            const found = `The month completes with ${count} outstanding ${count === '1' ? 'item' : 'items'} totalling ${total} ${currency}.`;
            if (typedCount !== '' && typedCount !== count)
                return refused(`You confirmed ${typedCount} items. ${found}`);
            if (typedTotal !== '') {
                const minor = typedMinor(typedTotal, minorUnit);
                if (minor === null || minor !== BigInt(review.outstanding ?? 0))
                    return refused(`You confirmed a total of ${typedTotal}. ${found}`);
            }
            const bound = {
                [countInput]: count,
                [totalInput]: total,
                [reviewInput]: token,
                ...(pageInput && { [pageInput]: String(shownPage) }),
            };
            const shown = {
                [countInput]: shownItems(items, minorUnit, currency, shownPage),
                [reviewInput]: `Revision ${String(review.revision ?? '')} of this reconciliation. ${coverage(items.length, shownPage)} If anything changes before you confirm, the month is not completed: review again.`,
                ...(pageInput && {
                    [pageInput]: `${String(shownPage)} of ${String(itemPages(items.length))}`,
                }),
                [totalInput]: `${total} ${currency} (statement ${String(review.periodStart)} to ${String(review.periodEnd)})`,
            };
            return {
                kind: 'reviewed',
                inputs: bound,
                shown,
                carried: { [reviewInput]: token },
            };
        },
    };
}
/**
 * The composed review step: each gateway answers only for its own action
 * (null otherwise); the first answer is the review.
 */
export function composedTaskInputReview(...gateways) {
    return {
        async offers(view, action, company) {
            for (const gateway of gateways) {
                const found = await gateway.offers?.(view, action, company);
                if (found)
                    return found;
            }
            return null;
        },
        async suggestions(view, action, company) {
            for (const gateway of gateways) {
                const found = await gateway.suggestions(view, action, company);
                if (found)
                    return found;
            }
            return null;
        },
        async review(view, action, company, inputs, context) {
            for (const gateway of gateways) {
                const found = await gateway.review(view, action, company, inputs, context);
                if (found)
                    return found;
            }
            return null;
        },
        /** What a person is told before confirming one operation on a record. */
        async operationNotice(view, operationId, recordId, company) {
            for (const gateway of gateways) {
                const said = await gateway.operationNotice?.(view, operationId, recordId, company);
                if (said)
                    return said;
            }
            return undefined;
        },
    };
}
