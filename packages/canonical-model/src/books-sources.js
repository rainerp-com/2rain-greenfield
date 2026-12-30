/**
 * BOOKS-REPORT-1: what the ledger lists, in its own words: the lines it posted
 * and what its accounts hold. It knows no report and no page.
 */
import { registerEngineSourceProvider, wholeLists, } from './engine-sources.js';
import { JOURNAL_INQUIRY_BINDING } from './ledger-report.js';
import { active, rows, target } from './record-fact.js';
import { ACCOUNT_KINDS } from './account-kinds.js';
export { ACCOUNT_KINDS };
export const BOOKS_LINES_SOURCE = 'northstar.ledger:source.posted_lines';
export const BOOKS_BALANCES_SOURCE = 'northstar.ledger:source.account_balances';
export const BOOKS_WHEN_PAID_SOURCE = 'northstar.ledger:source.when_paid';
export const BOOKS_WHY_PAID_SOURCE = 'northstar.ledger:source.why_when_paid';
export const ACCOUNT_GROUPS = {
    income: 'Income',
    costOfSales: 'Cost of sales',
    operating: 'Operating expenses',
    otherIncome: 'Other income',
    otherCosts: 'Other costs',
    currentAssets: 'Current assets',
    fixedAssets: 'Fixed assets',
    currentLiabilities: 'Current liabilities',
    loans: 'Loans',
    equity: 'Equity',
};
const JOURNALS = {
    posting: 'From a record',
    manual: 'By hand',
    opening: 'Opening',
    recognition: 'Spread over months',
    reclass: 'Moved between accounts',
    repost: 'Posted again',
    reversal: 'Turned back',
};
export const BOOKS_PROVIDER = 'northstar.ledger';
const NS = 'northstar.ledger:column.';
/** The columns of both sources, by a short name. */
export const BOOKS_COLUMNS = {
    day: `${NS}day`,
    entry: `${NS}entry`,
    code: `${NS}account_number`,
    account: `${NS}account`,
    kind: `${NS}account_kind`,
    group: `${NS}account_group`,
    currency: `${NS}currency`,
    debit: `${NS}debit`,
    credit: `${NS}credit`,
    net: `${NS}net`,
    how: `${NS}how_posted`,
    from: `${NS}came_from`,
    party: `${NS}party`,
    job: `${NS}job`,
    takesBack: `${NS}takes_back`,
    undoneAt: `${NS}undone_at`,
    thisYear: `${NS}this_fiscal_year`,
    // CASH-BASIS-1: of the two sources by when it was paid.
    paidAmount: `${NS}when_paid_amount`,
    what: `${NS}what_it_is`,
    counts: `${NS}in_the_profit`,
    paper: `${NS}paper`,
    paidByType: `${NS}settled_by`,
    paidBy: `${NS}settled_with`,
    reason: `${NS}reason`,
};
/** CASH-BASIS-1: what a part of money, or of a settlement, is. The first seven
 * are the profit when paid; no other one is income or cost. */
export const WHEN_PAID = {
    income: 'Income',
    goods: 'Cost of goods',
    cost: 'Costs',
    earlier: 'Costs booked earlier, paid now',
    ahead: 'Paid now for other months',
    hand: 'Written without money',
    moved: 'Costs moved into stock',
    unmatched: 'Not matched to a paper yet',
    held: 'Deposits of customers and money paid ahead',
    tax: 'Sales tax',
    stock: 'Goods bought for stock',
    apart: 'No income and no cost',
    before: 'Papers from before these books',
    mixed: 'Not sorted',
    by_hand: 'Owed or spread by hand, no money',
    not_explained: 'Not explained',
};
/** Why the profit when paid differs from the profit in the books. The first is
 * where it starts; the last two are no step, but accounts that do not agree. */
export const WHY_PAID = {
    books: 'Profit in the books',
    not_yet: 'Not paid yet, or written off',
    earlier: 'Paid or taken back now, in the books before',
    spread: 'Spread over months in the books, counted when paid',
    goods_sold: 'Cost of goods in the books, counted when paid for',
    goods_billed: 'Goods billed or bought, no cost in the books yet',
    by_hand: 'Owed or spread by hand, counted when paid',
    mixed: 'Money that is not sorted',
    not_explained: 'Not explained',
    tie_money: 'Does not agree with the money accounts',
    tie_owed: 'Does not agree with what is owed',
};
/** Goods count once: when they are paid for, or when they are sold or used. */
export const GOODS_CHOICE = 'northstar.ledger:choice.goods_count';
export const GOODS_COUNT = { paid: 'when paid for', sold: 'when sold or used' };
const GOODS = {
    choiceId: GOODS_CHOICE,
    label: 'Goods count',
    words: 'Ask your accountant which one your business uses.',
    options: Object.entries(GOODS_COUNT).map(([optionId, label]) => ({
        optionId,
        label,
    })),
};
export const OTHER_RECORD = 'other';
/** BOOKS-GAPS-1: where an entry is taken back, if it can be. */
const UNDONE_AT = {
    journal: 'On the journal: turn it back there',
    paper: 'On the record it came from: void or undo it there',
    nowhere: 'With a new journal',
};
const choice = (of) => ({
    kind: 'choice',
    options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const money = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'money', currency: { columnId: BOOKS_COLUMNS.currency } },
    adds: true,
});
const ACCOUNT = [
    {
        columnId: BOOKS_COLUMNS.code,
        label: 'Account number',
        value: { kind: 'text' },
    },
    {
        columnId: BOOKS_COLUMNS.account,
        label: 'Account',
        value: { kind: 'text' },
    },
    {
        columnId: BOOKS_COLUMNS.kind,
        label: 'Kind of account',
        value: choice(ACCOUNT_KINDS),
    },
    {
        columnId: BOOKS_COLUMNS.group,
        label: 'Group of accounts',
        value: choice(ACCOUNT_GROUPS),
    },
    {
        columnId: BOOKS_COLUMNS.currency,
        label: 'Currency',
        value: { kind: 'text' },
    },
    money(BOOKS_COLUMNS.debit, 'Debit'),
    money(BOOKS_COLUMNS.credit, 'Credit'),
    money(BOOKS_COLUMNS.net, 'Debit less credit'),
];
/** The record types whose papers post to the books, with their customer or
 * supplier where the design names one. */
export function postingTypes(definition) {
    const ids = new Map();
    const links = new Map(rows(definition, 'relations').map((r) => [
        r.relationId,
        target(r.targetEntity),
    ]));
    for (const item of rows(definition, 'openItems'))
        ids.set(String(item.entityId), links.get(item.counterpartyRelationId));
    for (const operation of rows(definition, 'operations')) {
        const header = operation.documentPosting?.header?.entity;
        if (active(operation) && typeof header === 'string' && !ids.has(header))
            ids.set(header, undefined);
    }
    return rows(definition, 'entities').flatMap((entity) => {
        const id = String(entity.entityId);
        if (!active(entity) || !ids.has(id))
            return [];
        const partyTypeId = ids.get(id);
        return [
            { id, label: String(entity.label), ...(partyTypeId && { partyTypeId }) },
        ];
    });
}
/** The application's own right to the statements: its income statement. The
 * engine's right alone also comes with closing the books. */
export const statementOf = (definition) => {
    const found = rows(definition, 'queries').find((query) => {
        const model = query.readModel;
        return (active(query) &&
            model?.binding === JOURNAL_INQUIRY_BINDING &&
            'incomeStatement' in (model.resultFields ?? {}));
    });
    return found && String(found.queryId);
};
/** The list a name comes out of: its right is the right to the name. */
export const listsOf = (definition, typeIds) => typeIds.flatMap((typeId) => {
    const list = rows(definition, 'queries').find((q) => active(q) &&
        q.queryType === 'list' &&
        q.readModel === undefined &&
        target(q.sourceEntity) === typeId);
    return list ? [String(list.queryId)] : [];
});
export const booksSources = (definition) => {
    const statement = statementOf(definition);
    if (statement === undefined)
        return [];
    // The ledger tells what a line came from only for a type with one plain
    // read; any other stands under "Another kind of record" for everybody.
    const papers = postingTypes(definition).filter(({ id }) => {
        const reads = rows(definition, 'queries').filter((q) => active(q) &&
            q.queryType === 'get' &&
            q.tier === 'q0' &&
            q.readModel === undefined &&
            q.legalEntityScope
                ?.cardinality === 'exactlyOne' &&
            target(q.sourceEntity) === id);
        return reads.length === 1;
    });
    // The name of a customer or supplier is read from the paper, then from the
    // list of its parties: both rights are asked.
    const withParty = papers.filter((p) => p.partyTypeId !== undefined);
    const parties = listsOf(definition, [
        ...new Set(withParty.flatMap((p) => [p.id, p.partyTypeId])),
    ]);
    const jobTypes = rows(definition, 'costObjects').map((one) => String(one.entityId));
    // What a line came from, and its job, are told with the right to the lists
    // that name them: without it a condition on them would find nothing, and
    // their money would stand somewhere else without a word.
    const paperLists = listsOf(definition, papers.map(({ id }) => id));
    const jobLists = listsOf(definition, [...new Set(jobTypes)]);
    const parts = [
        {
            partId: `${BOOKS_PROVIDER}:part.books`,
            label: 'The books',
            rests: wholeLists([statement]),
        },
    ];
    const cameFrom = {
        columnId: BOOKS_COLUMNS.from,
        label: 'What it came from',
        empty: true,
        value: {
            kind: 'choice',
            options: [
                ...papers.map(({ id, label }) => ({ optionId: id, label })),
                { optionId: OTHER_RECORD, label: 'Another kind of record' },
            ],
        },
        ...(paperLists.length && { rests: wholeLists(paperLists) }),
    };
    const party = parties.length
        ? [
            {
                columnId: BOOKS_COLUMNS.party,
                label: 'Customer or supplier',
                empty: true,
                value: { kind: 'text' },
                rests: wholeLists(parties),
            },
        ]
        : [];
    const job = jobTypes.length
        ? [
            {
                columnId: BOOKS_COLUMNS.job,
                label: 'Job',
                empty: true,
                value: { kind: 'text' },
                ...(jobLists.length && { rests: wholeLists(jobLists) }),
            },
        ]
        : [];
    // CASH-BASIS-1: which paper, and what settled it: told with the right to the
    // lists of all of them, as what a line came from.
    const settles = (columnId, label, value = { kind: 'text' }) => paperLists.length
        ? [{ columnId, label, empty: true, value, rests: wholeLists(paperLists) }]
        : [];
    const paidAmount = money(BOOKS_COLUMNS.paidAmount, 'Amount');
    const currency = ACCOUNT.find(({ columnId }) => columnId === BOOKS_COLUMNS.currency);
    return [
        {
            sourceId: BOOKS_LINES_SOURCE,
            label: 'Posted lines of the books',
            row: 'one line of a posted entry',
            columns: [
                { columnId: BOOKS_COLUMNS.day, label: 'Day', value: { kind: 'date' } },
                {
                    columnId: BOOKS_COLUMNS.entry,
                    label: 'Journal entry',
                    value: { kind: 'text' },
                },
                ...ACCOUNT,
                {
                    columnId: BOOKS_COLUMNS.how,
                    label: 'How it was posted',
                    value: choice(JOURNALS),
                },
                cameFrom,
                ...party,
                ...job,
                {
                    columnId: BOOKS_COLUMNS.takesBack,
                    label: 'Takes an earlier entry back',
                    value: { kind: 'yesNo' },
                },
                {
                    columnId: BOOKS_COLUMNS.undoneAt,
                    label: 'Where it is taken back',
                    value: choice(UNDONE_AT),
                },
            ],
            parts,
            companies: 'one',
            speaksOf: 'period',
            stoodAt: BOOKS_BALANCES_SOURCE,
            together: { columnId: BOOKS_COLUMNS.entry },
            takesBack: { columnId: BOOKS_COLUMNS.takesBack },
            order: [
                { columnId: BOOKS_COLUMNS.day, direction: 'ascending' },
                { columnId: BOOKS_COLUMNS.entry, direction: 'ascending' },
            ],
            // Its readers add up in the database; what comes out has its own limit.
            limits: { rows: 1_000_000 },
        },
        {
            sourceId: BOOKS_BALANCES_SOURCE,
            label: 'Balances of the accounts',
            row: 'what one account holds in one currency at the end of a day',
            columns: [
                ...ACCOUNT,
                {
                    columnId: BOOKS_COLUMNS.thisYear,
                    label: 'Of the fiscal year of that day',
                    value: { kind: 'yesNo' },
                },
            ],
            parts,
            companies: 'one',
            speaksOf: 'day',
            order: [{ columnId: BOOKS_COLUMNS.code, direction: 'ascending' }],
            limits: { rows: 20_000 },
        },
        {
            sourceId: BOOKS_WHEN_PAID_SOURCE,
            label: 'Income and costs when paid',
            row: 'one part of money that came or went, or of a settlement, for one line of one paper; money in and income above zero, money out and costs below',
            columns: [
                { columnId: BOOKS_COLUMNS.day, label: 'Day', value: { kind: 'date' } },
                {
                    columnId: BOOKS_COLUMNS.what,
                    label: 'What it is',
                    value: choice(WHEN_PAID),
                },
                {
                    columnId: BOOKS_COLUMNS.counts,
                    label: 'Counts in the profit',
                    value: { kind: 'yesNo' },
                },
                paidAmount,
                // Money that nobody can sort stands on no account.
                ...ACCOUNT.filter(({ value }) => value.kind !== 'money').map((column) => column === currency ? column : { ...column, empty: true }),
                {
                    columnId: BOOKS_COLUMNS.entry,
                    label: 'Journal entry',
                    empty: true,
                    value: { kind: 'text' },
                },
                cameFrom,
                ...settles(BOOKS_COLUMNS.paper, 'Paper'),
                ...settles(BOOKS_COLUMNS.paidByType, 'Kind of payment', cameFrom.value),
                ...settles(BOOKS_COLUMNS.paidBy, 'Payment'),
                ...party,
                ...job,
            ],
            parts,
            companies: 'one',
            speaksOf: 'period',
            chooses: [GOODS],
            order: [
                { columnId: BOOKS_COLUMNS.day, direction: 'ascending' },
                { columnId: BOOKS_COLUMNS.entry, direction: 'ascending' },
            ],
            limits: { rows: 1_000_000 },
        },
        {
            sourceId: BOOKS_WHY_PAID_SOURCE,
            label: 'From the profit in the books to the profit when paid',
            row: 'what one paper or entry adds to the difference, for one reason; it starts at the profit in the books, and all of it together is the profit when paid',
            columns: [
                {
                    columnId: BOOKS_COLUMNS.reason,
                    label: 'Reason',
                    value: choice(WHY_PAID),
                },
                paidAmount,
                currency,
                cameFrom,
                ...settles(BOOKS_COLUMNS.paper, 'Paper'),
                ...party,
            ],
            parts,
            companies: 'one',
            speaksOf: 'period',
            chooses: [GOODS],
            order: [{ columnId: BOOKS_COLUMNS.reason, direction: 'ascending' }],
            limits: { rows: 1_000_000 },
        },
    ];
};
registerEngineSourceProvider({
    provider: BOOKS_PROVIDER,
    sources: booksSources,
});
