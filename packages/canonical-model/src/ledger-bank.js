/**
 * BANK-RECONCILIATION-1: the ledger's bank capabilities (deposits and
 * reconciliation, migration `bank_reconciliation`) and the reading of the
 * page's text arguments into the ledger's, shared by the bookkeeping module
 * that declares the operations and the ledger executor that runs them.
 */
export const BANK_CAPABILITY_IDS = Object.freeze({
    deposit: 'northstar.ledger:capability.bank_deposit',
    depositVoid: 'northstar.ledger:capability.bank_deposit_void',
    statement: 'northstar.ledger:capability.bank_statement',
    match: 'northstar.ledger:capability.bank_match',
    linePost: 'northstar.ledger:capability.bank_line_post',
    complete: 'northstar.ledger:capability.bank_complete',
    reopen: 'northstar.ledger:capability.bank_reopen',
    discard: 'northstar.ledger:capability.bank_discard',
});
export const BANK_STEPS = Object.freeze(Object.keys(BANK_CAPABILITY_IDS));
/**
 * The page's text arguments made into the ledger's arguments: optional empty
 * inputs (empty text or null) dropped, the receipt, match and outstanding-item lists and
 * statement line numbers parsed, the statement CSV read (amounts stay decimal text). Returns a
 * refusal reason instead of throwing. Values the ledger resolves (account
 * codes, entry numbers, decimal amounts) pass through unchanged.
 */
export function bankArgumentsFromPage(step, args, readCsv) {
    const out = {};
    // ACCOUNTING-WIRING-1: the company page sends an optional input left empty
    // as null (not ''); before this, an empty optional currency reached the
    // ledger as null and every step named by bank account was refused
    // `ledger.invalidOperation` from the page.
    for (const [key, value] of Object.entries(args))
        if (!(value === null || (typeof value === 'string' && value.trim() === '')))
            out[key] = value;
    const line = (text) => {
        const match = /^(\d{1,18})(?::(\d{1,9}))?$/u.exec(text.trim());
        return match
            ? { entryNumber: match[1], lineNumber: Number(match[2] ?? '1') }
            : null;
    };
    const list = (text) => text
        .split(/[,;\n]/u)
        .map((part) => part.trim())
        .filter((part) => part !== '');
    try {
        if (step === 'deposit' && typeof out.receipts === 'string') {
            const parsed = list(out.receipts).map(line);
            if (parsed.some((p) => p === null))
                return { refusal: 'bank.receiptsInvalid' };
            out.receipts = parsed;
        }
        // ACCOUNTING-WIRING-2 (1b): which page of items the review shows; never
        // the ledger's.
        if (step === 'complete')
            delete out.reviewPage;
        if (step === 'complete' && typeof out.outstanding === 'string') {
            const parsed = list(out.outstanding).map(line);
            if (parsed.some((p) => p === null))
                return { refusal: 'bank.outstandingInvalid' };
            out.outstanding = parsed;
        }
        if (step === 'match') {
            if (typeof out.pairs === 'string') {
                const parsed = list(out.pairs).map((pair) => {
                    const [statement, entry] = pair.split('=');
                    const target = entry === undefined ? null : line(entry);
                    return statement && /^\d{1,9}$/u.test(statement.trim()) && target
                        ? { statementLine: Number(statement.trim()), ...target }
                        : null;
                });
                if (parsed.some((p) => p === null))
                    return { refusal: 'bank.matchesInvalid' };
                out.match = parsed;
            }
            delete out.pairs;
            if (typeof out.unmatch === 'string') {
                const parsed = list(out.unmatch);
                if (parsed.some((p) => !/^\d{1,9}$/u.test(p)))
                    return { refusal: 'bank.matchesInvalid' };
                out.unmatch = parsed.map(Number);
            }
        }
        if (step === 'linePost' && typeof out.statementLine === 'string') {
            if (!/^\d{1,9}$/u.test(out.statementLine.trim()))
                return { refusal: 'bank.statementLineInvalid' };
            out.statementLine = Number(out.statementLine.trim());
        }
        if (step === 'statement' && typeof out.statementCsv === 'string') {
            out.lines = readCsv(out.statementCsv);
            delete out.statementCsv;
        }
        else if (step === 'statement' && 'statementCsv' in args) {
            out.lines = [];
            delete out.statementCsv;
        }
    }
    catch (error) {
        return {
            refusal: error instanceof Error ? error.message : 'ledger.invalidOperation',
        };
    }
    return { arguments: out };
}
