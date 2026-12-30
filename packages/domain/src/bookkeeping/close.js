/**
 * CLOSE-1: close and reopen the books of a company (GL-CLOSE-FX design
 * section 6). Two confirmation-class operations on the company record, each
 * run by its own ledger capability under its own permission: "Close books
 * through" moves the books' closed-through date forward after the ledger's
 * checks, "Reopen books to" moves it back with a typed reason. "Close year" is
 * the close operation with span `year`: its date must be a fiscal year end.
 * The ledger's SQL (migration `ledger_books_close`) holds every check and
 * writes one audit row per move. The books lock stays separate from the stock
 * lock (Inventory's period lock): the wording matches, the labels differ.
 */
export const LEDGER_BOOKS_CLOSE_CAPABILITY_ID = 'northstar.ledger:capability.ledger_books_close';
export const LEDGER_BOOKS_REOPEN_CAPABILITY_ID = 'northstar.ledger:capability.ledger_books_reopen';
export function bookkeepingCloseIds(namespace) {
    return {
        operationIds: {
            close: `${namespace}:operation.bookkeeping_books_close`,
            reopen: `${namespace}:operation.bookkeeping_books_reopen`,
        },
        permissionIds: {
            close: `${namespace}:permission.bookkeeping_books_close`,
            reopen: `${namespace}:permission.bookkeeping_books_reopen`,
        },
    };
}
const bound = (path, value) => ({
    path,
    value,
});
const recordBindings = [
    bound(['recordId'], { source: 'record', field: 'recordId' }),
    bound(['expectedRevision'], { source: 'record', field: 'revision' }),
];
/**
 * The company page's books-lock Tasks, in the stock lock's Task shape: one
 * Task per move, a date input, the date the person expects to replace, and
 * each confirmed before it changes anything.
 */
export function bookkeepingCloseActions(id) {
    const input = (name, label, orderKey, required) => ({
        inputId: id('input', `bookkeeping_books_${name}`),
        label,
        orderKey,
        type: 'text',
        required,
    });
    const fromInput = (name) => ({
        source: 'input',
        inputId: id('input', `bookkeeping_books_${name}`),
    });
    const close = (span, label, description, orderKey) => {
        const name = span === 'year' ? 'close_year' : 'close';
        return {
            actionId: id('action', `bookkeeping_books_${name}`),
            label,
            description,
            orderKey,
            conditions: [],
            inputs: [
                input(`${name}_date`, span === 'year'
                    ? 'Fiscal year end (YYYY-MM-DD)'
                    : 'Close books through (YYYY-MM-DD)', 10, true),
                input(`${name}_prior`, 'Books closed through now (empty if never closed)', 20, false),
                input(`${name}_acknowledged`, 'Acknowledged missing documents (the digest from the close review; empty if none)', 30, false),
            ],
            steps: [
                {
                    stepId: id('step', `bookkeeping_books_${name}`),
                    operation: {
                        kind: 'operationReference',
                        schemaVersion: 'v6',
                        targetId: id('operation', 'bookkeeping_books_close'),
                    },
                    bindings: [
                        ...recordBindings,
                        bound(['arguments', 'date'], fromInput(`${name}_date`)),
                        bound(['arguments', 'expectedPrior'], fromInput(`${name}_prior`)),
                        bound(['arguments', 'span'], { source: 'literal', value: span }),
                        bound(['arguments', 'acknowledged'], fromInput(`${name}_acknowledged`)),
                    ],
                },
            ],
        };
    };
    return [
        close('period', 'Close books through', 'Journal entries dated on or before this day will be refused in this company. Nothing already posted changes. Books closed through is separate from Stock closed through.', 40),
        close('year', 'Close year', 'Close the books through the last day of a fiscal year. The year stays closed while the books stay closed through that day; prior years’ earnings are then fixed.', 50),
        {
            actionId: id('action', 'bookkeeping_books_reopen'),
            label: 'Reopen books to',
            description: 'Journal entries dated after this day will be accepted again in this company. Nothing already posted changes. A reason is required and kept with the change.',
            orderKey: 60,
            conditions: [],
            inputs: [
                input('reopen_date', 'Reopen books to (YYYY-MM-DD)', 10, true),
                input('reopen_prior', 'Books closed through now', 20, true),
                input('reopen_reason', 'Reason', 30, true),
            ],
            steps: [
                {
                    stepId: id('step', 'bookkeeping_books_reopen'),
                    operation: {
                        kind: 'operationReference',
                        schemaVersion: 'v6',
                        targetId: id('operation', 'bookkeeping_books_reopen'),
                    },
                    bindings: [
                        ...recordBindings,
                        bound(['arguments', 'date'], fromInput('reopen_date')),
                        bound(['arguments', 'expectedPrior'], fromInput('reopen_prior')),
                        bound(['arguments', 'reason'], fromInput('reopen_reason')),
                    ],
                },
            ],
        },
    ];
}
