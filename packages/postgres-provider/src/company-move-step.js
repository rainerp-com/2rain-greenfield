import { COMPANY_MOVE_LINES, } from './company-moves.js';
import { recordChoices } from './record-choices.js';
/** The asks of `moveToCompany` in the catalogue. */
const GOODS = 'goods';
/** The lines of the form that say anything, by their number. */
const goodsIn = (answers) => {
    const lines = new Map();
    for (const [key, value] of Object.entries(answers)) {
        const [group, at, ask] = key.split('.');
        if (group !== GOODS || !ask || !value)
            continue;
        lines.set(Number(at), { ...lines.get(Number(at)), [ask]: value });
    }
    return [...lines].sort(([a], [b]) => a - b).map(([, line]) => line);
};
/** What is read before the yes, in the general parts of any act. */
function partsOf(shown, itemType) {
    const numbered = shown.lines.some(({ number }) => number !== null);
    const costs = shown.lines.some(({ cost }) => cost !== null);
    const entry = (company, lines) => ({
        kind: 'table',
        title: `What is booked in ${company}`,
        columns: [
            { label: 'Account' },
            { label: 'Debit', figures: true },
            { label: 'Credit', figures: true },
        ],
        rows: lines.map(({ account, side, amount }) => {
            const said = amount ?? 'not shown to you';
            return [
                account,
                side === 'debit' ? said : '',
                side === 'credit' ? said : '',
            ];
        }),
    });
    const [currency, amount] = shown.total?.split(' ') ?? [];
    return [
        {
            kind: 'table',
            title: `From ${shown.from.name} to ${shown.to.name}`,
            columns: [
                { label: 'Product' },
                ...(numbered ? [{ label: 'Lot or serial number' }] : []),
                { label: 'Quantity', figures: true },
                { label: 'From place' },
                { label: 'To place' },
                ...(costs ? [{ label: 'Cost', figures: true }] : []),
            ],
            rows: shown.lines.map((line) => [
                { entityId: itemType, recordId: line.item.id, label: line.item.name },
                ...(numbered ? [line.number ?? ''] : []),
                `${line.quantity} ${line.unit}`,
                line.fromPlace.name,
                line.toPlace.name,
                ...(costs ? [line.cost ?? ''] : []),
            ]),
        },
        ...(shown.entries
            ? [
                entry(shown.from.name, shown.entries.from),
                entry(shown.to.name, shown.entries.to),
            ]
            : []),
        ...(currency && amount
            ? [
                {
                    kind: 'totals',
                    rows: [{ label: 'Cost, the same in both', amount, currency }],
                },
            ]
            : []),
        ...(shown.withheld
            ? [
                {
                    kind: 'withheld',
                    says: 'What these goods cost is not shown to you.',
                },
            ]
            : []),
        { kind: 'follows', sentences: shown.told },
    ];
}
const refusedAs = ({ reason, sentence, }) => ({
    kind: 'refused',
    reason,
    sentence,
});
const doneAs = (moved) => {
    const half = (side) => {
        const entry = moved.entryNumbers[side];
        return {
            entityId: moved.documentEntity,
            recordId: side === 'from' ? moved.fromDocument : moved.toDocument,
            company: moved[side].id,
            label: `${side === 'from' ? 'Goods out' : 'Goods in'}: ${moved[side].name}${entry === null ? '' : `, journal entry ${String(entry)}`}`,
        };
    };
    return {
        kind: 'done',
        says: [
            moved.undo
                ? `The move was taken back: the goods left ${moved.from.name} and are in ${moved.to.name} again.`
                : `The goods left ${moved.from.name} and came to ${moved.to.name}.`,
            ...(moved.total === null
                ? []
                : [`Cost: ${moved.total}, the same in both companies.`]),
            ...(moved.undoneBy === null ? [] : ['It was taken back since.']),
        ],
        made: [half('from'), half('to')],
    };
};
/**
 * INTERCO-STOCK-1: the engine half of `moveToCompany` and `takeMoveBack`
 * (`step-catalog.ts`). It turns the answers of the general form into what the
 * engine moves, and what the engine says into the general parts; it decides
 * nothing. `locks` is null, so a move never shares a transaction: it takes the
 * stock keys, records, periods and books of two companies in one order
 * (migration 0384) and writes two journal entries, which the ledger lets one
 * move do.
 */
export function companyMoveEngines({ moves, queryGateway, }) {
    const typeOf = (view, kind) => `${moves.documentType(view).split(':')[0]}:entity.${kind}`;
    const reading = async (view, subject) => {
        const shown = await moves.preview(view, subject);
        if (shown.kind === 'refused')
            return refusedAs(shown);
        if (shown.kind !== 'preview')
            return { kind: 'refused', reason: 'changed' };
        const { digest, grant } = shown;
        return {
            kind: 'review',
            parts: partsOf(shown, typeOf(view, 'item')),
            agreed: { digest },
            locks: null,
            proof: grant,
            run: async ({ requestKey, proof }) => {
                if (proof === null)
                    return { kind: 'refused', reason: 'changed' };
                // The engine works all of it out again under its own locks and compares.
                const answer = await moves.confirm(view, subject, {
                    requestKey,
                    digest,
                    token: proof,
                });
                if (answer.kind === 'went')
                    return { kind: 'done', says: [answer.sentence] };
                return answer.kind === 'moved'
                    ? doneAs(answer)
                    : answer.kind === 'refused'
                        ? refusedAs(answer)
                        : { kind: 'refused', reason: 'changed' };
            },
        };
    };
    /** This person's very press did it already: said before anything else. */
    const did = async (view, _thing, requestKey) => {
        const before = await moves.pressed(view, requestKey);
        return before?.kind === 'moved'
            ? doneAs(before)
            : before?.kind === 'went'
                ? { kind: 'done', says: [before.sentence] }
                : null;
    };
    const companies = async (view) => (await moves.companies(view)).map(({ id }) => id);
    const asking = async (view, thing, answers, search) => {
        const [item, place] = [typeOf(view, 'item'), typeOf(view, 'location')];
        const own = await moves.companies(view);
        const starts = {
            ...(own.some(({ id }) => id === thing.company) && {
                from: thing.company,
            }),
            ...(thing.entityId === place && { fromPlace: thing.recordId }),
            ...(thing.entityId === item && { [`${GOODS}.0.item`]: thing.recordId }),
        };
        const choices = (type, keys) => recordChoices(queryGateway, view, type, keys.flatMap((key) => search[key]?.trim() || []), keys.flatMap((key) => answers[key] || starts[key] || []));
        const lines = [
            ...new Set([
                ...Object.keys(answers),
                ...Object.keys(search),
                ...Object.keys(starts),
            ]),
        ].filter((key) => key.startsWith(`${GOODS}.`) && key.endsWith('.item'));
        const named = own.map(({ id, name }) => ({ id, label: name }));
        return {
            kind: 'ask',
            parts: [],
            starts,
            choices: {
                from: named,
                to: named,
                fromPlace: await choices(place, ['fromPlace']),
                toPlace: await choices(place, ['toPlace']),
                [`${GOODS}.item`]: await choices(item, lines),
            },
            hints: [
                'The goods go at what they cost. There is no price and no sale: for that, make an invoice.',
                'One line for each lot or serial number.',
            ],
            problem: null,
        };
    };
    return [
        Object.freeze({
            kind: 'moveToCompany',
            may: async (view, _thing, { from, to }) => {
                const own = await companies(view);
                return (own.length > 1 && [from, to].every((one) => !one || own.includes(one)));
            },
            companies,
            read: (view, thing, answers, { filled, search }) => {
                if (!filled)
                    return asking(view, thing, answers, search);
                const goods = goodsIn(answers);
                return goods.length > COMPANY_MOVE_LINES
                    ? Promise.resolve({ kind: 'refused', reason: 'refused' })
                    : reading(view, {
                        ask: {
                            from: answers.from ?? '',
                            to: answers.to ?? '',
                            fromPlace: answers.fromPlace ?? '',
                            toPlace: answers.toPlace ?? '',
                            lines: goods.map(({ item, quantity, number }) => ({
                                item: item ?? '',
                                quantity: quantity ?? '',
                                ...(number && { number }),
                            })),
                        },
                    });
            },
            did,
        }),
        Object.freeze({
            kind: 'takeMoveBack',
            may: async (view, thing) => (await companies(view)).length > 1 &&
                (await moveOf(view, thing)) !== null,
            // Only on a document that is half of a move that still stands.
            there: async (view, thing) => {
                const move = await standing(view, thing);
                return move ? {} : null;
            },
            read: async (view, thing) => {
                const move = await moveOf(view, thing);
                return move === null
                    ? { kind: 'refused', reason: 'notFound' }
                    : reading(view, { undoes: move });
            },
            did,
        }),
    ];
    async function moveOf(view, { entityId, recordId }) {
        if (!entityId || !recordId)
            return null;
        const half = await moves.ofDocument(view, entityId, recordId);
        // Who holds one of the two companies is not told which move it is.
        return half && 'moveId' in half ? half.moveId : null;
    }
    async function standing(view, thing) {
        const id = await moveOf(view, thing);
        const move = id === null ? null : await moves.read(view, id);
        return move?.kind === 'moved' && !move.undo && move.undoneBy === null
            ? move
            : null;
    }
}
