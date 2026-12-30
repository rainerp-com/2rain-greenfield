import { ownBillStopWords, paperMoney, } from '../../canonical-model/src/own-company-bills.js';
import { MOST_OWN_LINES, } from './own-company-bills.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
const NONE = 'none';
const SIDES = ['customer', 'supplier'];
const AS = [
    { id: 'both', label: 'Customer and supplier' },
    { id: 'customer', label: 'Customer' },
    { id: 'supplier', label: 'Supplier' },
];
/**
 * INTERCO-BILL-1: the engine halves of `makeBillThere` and `nameOwnCompany`
 * (`step-catalog.ts`). They turn answers into what `own-company-bills.ts` does,
 * and what it says into the general parts; they decide nothing. Whoever may not
 * do both sides of it gets the words of "not here", never a reason that tells
 * that there is another company.
 */
export function ownCompanyBillEngines({ bills, queryGateway, }) {
    const labels = (view, entityId, ids, company = '') => readRecordLabels(queryGateway, view, entityId, ids, company);
    /** Our companies by the name this person reads them under. */
    const companiesNamed = (view, entityId, ids) => labels(view, `${entityId.split(':')[0]}:entity.legal_entity`, ids);
    const nameOf = async (view, entityId, company) => (await companiesNamed(view, entityId, [company])).get(company);
    const recordOf = ({ entityId, recordId }) => entityId && recordId ? { entityId, recordId } : null;
    // ---- The bill at the other company --------------------------------------------
    const partsOf = async (view, draft, buyer) => {
        const linked = new Map();
        const cells = [...draft.more, ...draft.lines.flatMap((l) => l.cells)];
        for (const type of new Set(cells.flatMap(({ link }) => link ?? []))) {
            const ids = cells.flatMap(({ link, value }) => link === type && value !== null ? [value] : []);
            for (const [recordId, label] of await labels(view, type, ids, draft.buyer))
                linked.set(`${type} ${recordId}`, {
                    entityId: type,
                    recordId,
                    label,
                    company: draft.buyer,
                });
        }
        const said = ({ value, link }) => value === null
            ? ''
            : link === null
                ? value
                : (linked.get(`${link} ${value}`) ?? '');
        const supplier = {
            entityId: draft.supplierEntity,
            recordId: draft.supplier,
            company: draft.buyer,
            label: (await labels(view, draft.supplierEntity, [draft.supplier], draft.buyer)).get(draft.supplier),
        };
        const { credited } = draft.invoice;
        return [
            {
                kind: 'facts',
                rows: [
                    { label: 'Company', value: buyer },
                    { label: 'Supplier', value: supplier },
                    { label: 'Reference', value: draft.reference },
                    ...(draft.date === null
                        ? []
                        : [{ label: 'Date', value: draft.date }]),
                    ...(draft.due === null ? [] : [{ label: 'Due', value: draft.due }]),
                    ...draft.more.map((cell) => ({
                        label: cell.label,
                        value: said(cell),
                    })),
                ],
            },
            {
                kind: 'table',
                title: 'Lines',
                columns: [
                    ...(draft.lines[0]?.cells ?? []).map(({ label }) => ({ label })),
                    { label: 'Amount', figures: true },
                ],
                rows: draft.lines.map((line) => [
                    ...line.cells.map(said),
                    paperMoney(draft.currency, line.amount),
                ]),
            },
            {
                kind: 'totals',
                rows: [
                    {
                        label: 'Total',
                        amount: paperMoney('', draft.total).trim(),
                        currency: draft.currency,
                    },
                ],
            },
            ...(credited === null
                ? [
                    {
                        kind: 'withheld',
                        says: 'Whether something of this invoice was credited already is not shown to you.',
                    },
                ]
                : []),
            {
                kind: 'follows',
                sentences: [
                    `A draft is made in ${buyer}. Nothing is posted or paid now, and no stock moves. A person there checks it and issues it.`,
                    ...(credited !== null && Number(credited) > 0
                        ? [
                            `${paperMoney(draft.currency, credited)} of this invoice is credited already. The bill is made for the whole ${paperMoney(draft.currency, draft.total)}: enter the credit in ${buyer} too.`,
                        ]
                        : []),
                    `Goods that went to ${buyer} as a move between your own companies are owed there already. Billed here as well, they would be owed twice.`,
                ],
            },
        ];
    };
    const billOf = async (view, { bill, billEntity, buyer }) => ({
        entityId: billEntity,
        recordId: bill,
        company: buyer,
        label: (await labels(view, billEntity, [bill], buyer)).get(bill),
    });
    const doneAs = async (view, did, invoiceEntity) => {
        // It is told to who did it, also when a right went away since: then without
        // the names.
        const name = await nameOf(view, invoiceEntity, did.buyer);
        const buyer = name === UNOPENABLE_RECORD ? 'the other company' : name;
        const bill = did.over ? null : await billOf(view, did);
        return {
            kind: 'done',
            says: [
                did.over
                    ? `The bill that was made in ${buyer} was removed, voided or replaced since.`
                    : `The draft stands in ${buyer}. Nothing was posted.`,
            ],
            ...(bill && bill.label !== UNOPENABLE_RECORD && { made: [bill] }),
        };
    };
    /** What stops it, in words; what the platform itself refused is thrown on. */
    const stoppedAs = async (view, entityId, press) => {
        if (!press)
            return { kind: 'refused', reason: 'notFound' };
        if (press.status === 'changed')
            return { kind: 'refused', reason: 'changed' };
        if (press.status === 'refused')
            throw press.error;
        return {
            kind: 'refused',
            reason: press.why,
            sentence: ownBillStopWords(press.why, await nameOf(view, entityId, press.buyer), MOST_OWN_LINES),
            ...(press.bill && {
                wayOut: await billOf(view, { ...press, bill: press.bill }),
            }),
        };
    };
    const offerOf = (view, thing) => {
        const record = recordOf(thing);
        return record && thing.company
            ? bills.offer(view, thing.company, record)
            : Promise.resolve(null);
    };
    const makeBill = {
        kind: 'makeBillThere',
        // Another company than the one that was named is no company of this act.
        may: async (view, thing, { company }) => {
            const offer = await offerOf(view, thing);
            return offer !== null && (!company || company === offer.buyer);
        },
        there: async (view, thing) => {
            const offer = await offerOf(view, thing);
            return offer?.issued && !offer.stands ? {} : null;
        },
        companies: bills.buyers,
        did: async (view, thing, requestKey) => {
            const record = recordOf(thing);
            const did = record && thing.company
                ? await bills.did(view, thing.company, record, requestKey)
                : null;
            return did && doneAs(view, did, record.entityId);
        },
        read: async (view, thing, _answers, { filled }) => {
            const record = recordOf(thing);
            const offer = await offerOf(view, thing);
            if (!record || !offer)
                return { kind: 'refused', reason: 'notFound' };
            const buyer = await nameOf(view, record.entityId, offer.buyer);
            if (!filled)
                return {
                    kind: 'ask',
                    parts: [],
                    starts: { company: offer.buyer },
                    choices: { company: [{ id: offer.buyer, label: buyer }] },
                    problem: null,
                };
            const seller = thing.company;
            const press = await bills.review(view, seller, record);
            if (press?.status !== 'ready')
                return stoppedAs(view, record.entityId, press);
            const { draft } = press;
            return {
                kind: 'review',
                parts: await partsOf(view, draft, buyer),
                agreed: { digest: draft.digest },
                // As `intercompany_bill_open` (0385) takes them: the key, both companies
                // with the lower ID first, the invoice.
                locks: [
                    {
                        kind: 'key',
                        key: `intercompany-bill:${view.tenantId}:${view.environmentId}:${record.recordId}`,
                    },
                    ...[seller, offer.buyer].sort().map((recordId) => ({
                        kind: 'record',
                        entityId: `${record.entityId.split(':')[0]}:entity.legal_entity`,
                        recordId,
                    })),
                    { kind: 'record', ...record },
                ],
                run: async ({ requestKey }) => {
                    const made = await bills.make(view, seller, record, requestKey, draft.digest);
                    if (made?.status === 'made')
                        return doneAs(view, {
                            bill: made.draft.billId,
                            billEntity: made.draft.billEntity,
                            buyer: made.draft.buyer,
                            over: false,
                        }, record.entityId);
                    return made?.status === 'already'
                        ? doneAs(view, made, record.entityId)
                        : stoppedAs(view, record.entityId, made);
                },
            };
        },
    };
    // ---- Which record is which company ---------------------------------------------
    /** What the answers change, against what stands named; null: not possible. */
    const changesOf = ({ entities, others }, { entityId, recordId }, { is, as }) => {
        const sides = SIDES.filter((side) => (as === 'both' || as === side) && entities[side].includes(entityId));
        if (!sides.length || (is !== NONE && !others.some((o) => o.company === is)))
            return null;
        const shownOf = (company, side) => others
            .find((o) => o.company === company)
            ?.named.find((n) => n.side === side && n.entity === entityId)?.record ??
            null;
        return sides.flatMap((side) => others.flatMap(({ company }) => {
            const shown = shownOf(company, side);
            return is === NONE
                ? shown === recordId
                    ? [{ company, side, entity: entityId, record: null, shown }]
                    : []
                : company === is && shown !== recordId
                    ? [{ company, side, entity: entityId, record: recordId, shown }]
                    : [];
        }));
    };
    const nameCompany = {
        kind: 'nameOwnCompany',
        may: async (view, _thing, { books }) => {
            const own = await bills.namingCompanies(view);
            return books ? own.includes(books) : own.length > 0;
        },
        companies: bills.namingCompanies,
        did: async (view, thing, requestKey) => {
            const record = recordOf(thing);
            return record && (await bills.named(view, record, requestKey))
                ? { kind: 'done', says: ['It was saved.'] }
                : null;
        },
        read: async (view, thing, answers, { filled }) => {
            const record = recordOf(thing);
            if (!record)
                return { kind: 'refused', reason: 'notFound' };
            const own = await bills.namingCompanies(view);
            const books = answers.books ||
                (thing.company && own.includes(thing.company)
                    ? thing.company
                    : (own[0] ?? ''));
            const now = own.includes(books)
                ? await bills.companies(view, books)
                : null;
            if (!now)
                return { kind: 'refused', reason: 'notFound' };
            const names = await companiesNamed(view, record.entityId, [
                ...new Set([...own, ...now.others.map((o) => o.company)]),
            ]);
            const stands = now.others.find((o) => o.named.some((n) => n.entity === record.entityId && n.record === record.recordId));
            if (!filled)
                return {
                    kind: 'ask',
                    parts: [],
                    starts: {
                        books,
                        is: stands?.company ?? now.others[0]?.company ?? NONE,
                        as: 'both',
                    },
                    choices: {
                        books: own.map((id) => ({ id, label: names.get(id) })),
                        is: [
                            ...now.others.map(({ company }) => ({
                                id: company,
                                label: names.get(company),
                            })),
                            { id: NONE, label: 'None of our companies' },
                        ],
                        as: AS,
                    },
                    problem: null,
                };
            const changes = changesOf(now, record, answers);
            if (!changes)
                return { kind: 'refused', reason: 'notFound' };
            if (!changes.length)
                return { kind: 'refused', reason: 'same' };
            const records = await labels(view, record.entityId, changes.flatMap(({ shown }) => [shown ?? [], record.recordId].flat()), books);
            const called = (id) => id === null
                ? 'Nobody'
                : {
                    entityId: record.entityId,
                    recordId: id,
                    label: records.get(id),
                };
            return {
                kind: 'review',
                parts: [
                    {
                        kind: 'facts',
                        rows: [{ label: 'In the books of', value: names.get(books) }],
                    },
                    {
                        kind: 'changes',
                        rows: changes.map(({ company, side, shown, record: next }) => ({
                            label: `${names.get(company)} as a ${side}`,
                            now: called(shown),
                            becomes: called(next),
                        })),
                    },
                    {
                        kind: 'follows',
                        sentences: [
                            'Invoices and bills that are there already stay as they are.',
                        ],
                    },
                ],
                agreed: { books, changes },
                locks: null,
                run: async ({ requestKey }) => {
                    try {
                        await bills.name(view, books, changes, requestKey);
                    }
                    catch (error) {
                        const [, why] = /^intercompany\.(\w+)$/u.exec(error.message) ?? [];
                        const reason = {
                            changed: 'changed',
                            partyTaken: 'taken',
                            partyUnavailable: 'taken',
                            unavailable: 'notFound',
                        }[why ?? ''];
                        if (!reason)
                            throw error;
                        return { kind: 'refused', reason };
                    }
                    return { kind: 'done', says: ['It is saved.'] };
                },
            };
        },
    };
    return [Object.freeze(makeBill), Object.freeze(nameCompany)];
}
