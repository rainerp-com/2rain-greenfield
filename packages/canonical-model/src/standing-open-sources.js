/**
 * BOOKS-GAPS-1: what still stands open before a month is closed, as rows that any
 * list, report or part of a page can show: papers that are not in the books yet,
 * lines of the bank that nobody matched, and the figures that are kept twice (what
 * customers owe, what suppliers are owed, what stock is worth) beside the one the
 * books hold. Each engine says its own; none knows another, and none knows a page.
 * The journals that wait to be turned back have a source already
 * (`REVERSALS_SOURCE`). A company puts together what it wants to see.
 */
import { listsOf, statementOf } from './books-sources.js';
import { registerEngineSourceProvider, wholeLists, } from './engine-sources.js';
import { isMovementEntity } from './item-costs.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { active, rows } from './record-fact.js';
export const UNPOSTED_PROVIDER = 'northstar.unposted';
export const UNPOSTED_SOURCE = `${UNPOSTED_PROVIDER}:source.papers`;
export const UNPOSTED = {
    record: `${UNPOSTED_PROVIDER}:column.paper`,
    title: `${UNPOSTED_PROVIDER}:column.name`,
    kind: `${UNPOSTED_PROVIDER}:column.kind`,
    day: `${UNPOSTED_PROVIDER}:column.dated`,
    company: `${UNPOSTED_PROVIDER}:column.company`,
};
export const BANK_PROVIDER = 'northstar.bank';
export const BANK_LEFT_SOURCE = `${BANK_PROVIDER}:source.not_matched`;
export const BANK_LEFT = {
    company: `${BANK_PROVIDER}:column.company`,
    account: `${BANK_PROVIDER}:column.account`,
    where: `${BANK_PROVIDER}:column.where`,
    day: `${BANK_PROVIDER}:column.day`,
    words: `${BANK_PROVIDER}:column.words`,
    amount: `${BANK_PROVIDER}:column.amount`,
    currency: `${BANK_PROVIDER}:column.currency`,
};
/** On which side a line of a bank account stands alone. */
export const BANK_LEFT_WHERE = {
    statement: 'On the statement, not matched with the books',
    books: 'In the books, on no statement yet',
};
/** A figure kept twice: the same columns, whichever engine keeps it. */
const beside = (provider) => ({
    company: `${provider}:column.company`,
    what: `${provider}:column.what`,
    own: `${provider}:column.own_figure`,
    books: `${provider}:column.in_the_books`,
    difference: `${provider}:column.difference`,
    currency: `${provider}:column.currency`,
    cure: `${provider}:column.where_to_look`,
});
export const OWED_PROVIDER = 'northstar.owed';
export const OWED_BESIDE_SOURCE = `${OWED_PROVIDER}:source.beside_the_books`;
export const OWED_BESIDE = beside(OWED_PROVIDER);
export const STOCK_BESIDE_PROVIDER = 'northstar.stockworth';
export const STOCK_BESIDE_SOURCE = `${STOCK_BESIDE_PROVIDER}:source.beside_the_books`;
export const STOCK_BESIDE = {
    ...beside(STOCK_BESIDE_PROVIDER),
    held: `${STOCK_BESIDE_PROVIDER}:column.waits_to_be_booked`,
};
const choice = (of) => ({
    kind: 'choice',
    options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const text = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'text' },
});
const money = (columnId, label, currency) => ({
    columnId,
    label,
    value: { kind: 'money', currency: { columnId: currency } },
    adds: true,
});
/** The type of our own companies, whose page a row leads to. */
const companyType = (definition) => rows(definition, 'entities').flatMap((one) => active(one) && String(one.entityId).endsWith(':entity.legal_entity')
    ? [String(one.entityId)]
    : []);
const companyColumn = (columnId, typeIds) => ({
    columnId,
    label: 'Company',
    value: { kind: 'record', typeIds },
});
/** The types whose papers a person posts, by the actions that post them. */
export const unpostedPartId = (entityId) => `${UNPOSTED_PROVIDER}:part.${entityId.split(':')[1].replaceAll('.', '_')}`;
/** The list of a type that is read for one company, never for all at once. */
const ofOneCompany = (definition, entityId) => listsOf(definition, [entityId]).find((id) => rows(definition, 'queries').some((q) => q.queryId === id &&
    q.legalEntityScope?.cardinality === 'exactlyOne'));
function unpostedTypes(definition) {
    const posting = new Set(rows(definition, 'openItemPostings').map((one) => String(one.openItemEntityId)));
    const dated = new Map();
    for (const item of rows(definition, 'openItems'))
        if (posting.has(String(item.entityId)) && item.documentDateFieldId)
            dated.set(String(item.entityId), {
                date: String(item.documentDateFieldId),
            });
    for (const operation of rows(definition, 'operations')) {
        const binding = operation.documentPosting;
        if (!active(operation) || binding?.engine !== JOURNAL_ENGINE)
            continue;
        const roles = binding.roles;
        dated.set(String(binding.header.entity), {
            date: roles.date,
            ...(roles.memo && { name: roles.memo }),
        });
    }
    const names = new Set(rows(definition, 'fields').flatMap((field) => active(field) &&
        field.fieldType?.kind === 'textFieldType'
        ? [String(field.fieldId)]
        : []));
    return rows(definition, 'entities').flatMap((entity) => {
        const entityId = String(entity.entityId);
        const found = dated.get(entityId);
        const listQueryId = found && ofOneCompany(definition, entityId);
        if (!found || !listQueryId)
            return [];
        const name = found.name ?? `${entityId.replace(':entity.', ':field.')}_name`;
        return [
            {
                entityId,
                label: String(entity.label ?? entityId),
                listQueryId,
                nameFieldId: names.has(name) ? name : null,
                dateFieldId: found.date,
            },
        ];
    });
}
/** Which types the list covers and which not, so that an empty one says no more
 * than it can. */
function coveredWords(definition, types) {
    const names = (labels) => labels.map((label) => `“${label}”`).join(', ');
    const covered = new Set(types.map(({ entityId }) => entityId));
    const posting = new Set(rows(definition, 'openItemPostings').map((one) => String(one.openItemEntityId)));
    const left = rows(definition, 'entities').flatMap((one) => active(one) &&
        posting.has(String(one.entityId)) &&
        !covered.has(String(one.entityId))
        ? [String(one.label ?? one.entityId)]
        : []);
    return `It covers the drafts of ${names(types.map(({ label }) => label))}.${left.length ? ` It does not cover ${names(left)}, which have no list of one company or no day.` : ''} Documents that move stock are not here: what of them waits to be booked stands in “What stock is worth, beside the books”.`;
}
registerEngineSourceProvider({
    provider: UNPOSTED_PROVIDER,
    sources: (definition) => {
        const types = unpostedTypes(definition);
        const own = companyType(definition);
        if (!types.length || !own.length)
            return [];
        return [
            {
                sourceId: UNPOSTED_SOURCE,
                label: 'Papers that are not in the books yet',
                row: 'One draft that posts to the books once a person issues or posts it.',
                explains: coveredWords(definition, types),
                columns: [
                    {
                        columnId: UNPOSTED.record,
                        label: 'Opens',
                        value: {
                            kind: 'record',
                            typeIds: types.map(({ entityId }) => entityId),
                            title: { columnId: UNPOSTED.title },
                        },
                    },
                    { ...text(UNPOSTED.title, 'Paper'), empty: true },
                    {
                        columnId: UNPOSTED.kind,
                        label: 'Kind',
                        value: choice(Object.fromEntries(types.map(({ entityId, label }) => [entityId, label]))),
                    },
                    {
                        columnId: UNPOSTED.day,
                        label: 'Dated',
                        value: { kind: 'date' },
                        empty: true,
                    },
                    companyColumn(UNPOSTED.company, own),
                ],
                standsFor: { columnId: UNPOSTED.record },
                parts: types.map((one) => ({
                    partId: unpostedPartId(one.entityId),
                    label: one.label,
                    rests: {
                        // Of a part of them nobody can say that nothing stands open.
                        ...wholeLists([one.listQueryId]),
                        fieldIds: [one.dateFieldId],
                        ...(one.nameFieldId && { nameFieldIds: [one.nameFieldId] }),
                    },
                })),
                speaksOf: 'now',
                companies: 'one',
                narrowedBy: [UNPOSTED.company],
                order: [{ columnId: UNPOSTED.day, direction: 'ascending' }],
                limits: { rows: 20_000 },
                ready: [
                    {
                        label: 'Not in the books yet',
                        views: [
                            {
                                label: 'All drafts',
                                columns: [UNPOSTED.title, UNPOSTED.kind, UNPOSTED.day],
                            },
                        ],
                    },
                ],
            },
        ];
    },
});
registerEngineSourceProvider({
    provider: BANK_PROVIDER,
    sources: (definition) => {
        const match = rows(definition, 'operations').find((one) => active(one) &&
            one.effect?.capability
                ?.targetId === 'northstar.ledger:capability.bank_match');
        const own = companyType(definition);
        const journals = listsOf(definition, rows(definition, 'operations').flatMap((one) => {
            const binding = one.documentPosting;
            return active(one) && binding?.engine === JOURNAL_ENGINE
                ? [String(binding.header.entity)]
                : [];
        }));
        if (!match || !own.length || !journals.length)
            return [];
        return [
            {
                sourceId: BANK_LEFT_SOURCE,
                label: 'Bank lines that are not matched',
                row: 'One line of a statement that the books do not have, or one of the books that no statement shows yet.',
                explains: 'Of each cash or bank account: the lines of a statement that is being reconciled and has no match, and the lines in the books since the last statement that was completed. They are matched on the page of the company.',
                columns: [
                    text(BANK_LEFT.account, 'Account'),
                    {
                        columnId: BANK_LEFT.where,
                        label: 'Where it stands',
                        value: choice(BANK_LEFT_WHERE),
                    },
                    { columnId: BANK_LEFT.day, label: 'Day', value: { kind: 'date' } },
                    { ...text(BANK_LEFT.words, 'Words'), empty: true },
                    money(BANK_LEFT.amount, 'Amount', BANK_LEFT.currency),
                    text(BANK_LEFT.currency, 'Currency'),
                    companyColumn(BANK_LEFT.company, own),
                ],
                standsFor: { columnId: BANK_LEFT.company },
                parts: [
                    {
                        partId: `${BANK_PROVIDER}:part.bank`,
                        label: 'The bank',
                        // Who may match them, and reads every journal, is told them; the
                        // ledger asks the first again.
                        rests: {
                            ...wholeLists(journals),
                            operationIds: [String(match.operationId)],
                        },
                    },
                ],
                speaksOf: 'now',
                companies: 'one',
                narrowedBy: [BANK_LEFT.company],
                // The gate of the books asks the person who is signed in.
                judged: true,
                order: [
                    { columnId: BANK_LEFT.account, direction: 'ascending' },
                    { columnId: BANK_LEFT.day, direction: 'ascending' },
                ],
                limits: { rows: 20_000 },
                ready: [
                    {
                        label: 'Not matched with the bank',
                        views: [
                            {
                                label: 'All',
                                columns: [
                                    BANK_LEFT.account,
                                    BANK_LEFT.where,
                                    BANK_LEFT.day,
                                    BANK_LEFT.words,
                                    BANK_LEFT.amount,
                                ],
                                totals: [BANK_LEFT.amount],
                            },
                        ],
                    },
                ],
            },
        ];
    },
});
export const OWED_WHAT = {
    receivable: 'What customers owe',
    payable: 'What suppliers are owed',
};
const besideColumns = (C, own, typeIds, more = []) => [
    text(C.what, 'Figure'),
    money(C.own, own, C.currency),
    money(C.books, 'In the books', C.currency),
    ...more,
    money(C.difference, 'Difference', C.currency),
    text(C.currency, 'Currency'),
    text(C.cure, 'Where to look'),
    companyColumn(C.company, typeIds),
];
registerEngineSourceProvider({
    provider: OWED_PROVIDER,
    sources: (definition) => {
        const statement = statementOf(definition);
        const own = companyType(definition);
        const posting = new Set(rows(definition, 'openItemPostings').map((one) => String(one.openItemEntityId)));
        const parts = Object.keys(OWED_WHAT).flatMap((direction) => {
            const types = rows(definition, 'openItems').flatMap((item) => item.direction === direction && posting.has(String(item.entityId))
                ? [String(item.entityId)]
                : []);
            const lists = listsOf(definition, types);
            // A type without a list of its own could not be counted for anybody.
            return types.length && lists.length === types.length && statement
                ? [
                    {
                        partId: `${OWED_PROVIDER}:part.${direction}`,
                        label: OWED_WHAT[direction],
                        rests: wholeLists([...lists, statement]),
                    },
                ]
                : [];
        });
        if (!parts.length || !own.length)
            return [];
        return [
            {
                sourceId: OWED_BESIDE_SOURCE,
                label: 'What is owed, beside the books',
                row: 'What the open papers of customers, or of suppliers, add up to in one currency, and what the books hold.',
                columns: besideColumns(OWED_BESIDE, 'By the open papers', own),
                standsFor: { columnId: OWED_BESIDE.company },
                parts,
                speaksOf: 'now',
                companies: 'one',
                narrowedBy: [OWED_BESIDE.company],
                order: [{ columnId: OWED_BESIDE.what, direction: 'ascending' }],
                limits: { rows: 1_000 },
                ready: [
                    {
                        label: 'Owed, beside the books',
                        views: [
                            {
                                label: 'All',
                                columns: [
                                    OWED_BESIDE.what,
                                    OWED_BESIDE.own,
                                    OWED_BESIDE.books,
                                    OWED_BESIDE.difference,
                                    OWED_BESIDE.cure,
                                ],
                            },
                        ],
                    },
                ],
            },
        ];
    },
});
registerEngineSourceProvider({
    provider: STOCK_BESIDE_PROVIDER,
    sources: (definition) => {
        const statement = statementOf(definition);
        const own = companyType(definition);
        const movements = rows(definition, 'entities').flatMap((one) => active(one) && isMovementEntity(String(one.entityId))
            ? [String(one.entityId)]
            : []);
        const lists = listsOf(definition, movements);
        if (!statement || !own.length || !lists.length)
            return [];
        return [
            {
                sourceId: STOCK_BESIDE_SOURCE,
                label: 'What stock is worth, beside the books',
                row: 'What the goods in stock cost in one currency, and what the books hold.',
                columns: besideColumns(STOCK_BESIDE, 'By the movements of stock', own, [
                    money(STOCK_BESIDE.held, 'Waits to be booked', STOCK_BESIDE.currency),
                ]),
                standsFor: { columnId: STOCK_BESIDE.company },
                parts: [
                    {
                        partId: `${STOCK_BESIDE_PROVIDER}:part.stock`,
                        label: 'Stock',
                        rests: wholeLists([...lists, statement]),
                    },
                ],
                speaksOf: 'now',
                companies: 'one',
                narrowedBy: [STOCK_BESIDE.company],
                // The gate of the books asks the person who is signed in.
                judged: true,
                order: [{ columnId: STOCK_BESIDE.currency, direction: 'ascending' }],
                limits: { rows: 1_000 },
                ready: [
                    {
                        label: 'Stock, beside the books',
                        views: [
                            {
                                label: 'All',
                                columns: [
                                    STOCK_BESIDE.what,
                                    STOCK_BESIDE.own,
                                    STOCK_BESIDE.books,
                                    STOCK_BESIDE.held,
                                    STOCK_BESIDE.difference,
                                    STOCK_BESIDE.cure,
                                ],
                            },
                        ],
                    },
                ],
            },
        ];
    },
});
