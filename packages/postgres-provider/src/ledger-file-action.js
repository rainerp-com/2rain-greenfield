/**
 * The whole ledger as a file (LEDGER-FILE-1) behind the catalogue: one act that
 * answers with a file, which a company puts on any page. It writes nothing, so
 * no operation carries its right: THIS HALF ASKS IT, the application's own
 * journal inquiry for the company that was chosen, when the button is offered,
 * when the days are read and again at the yes. The database asks once more at
 * every part it hands out (0381).
 */
import { ledgerOwnerType, mayOpenTrialBalance, } from './ledger-file-read.js';
import { typeLabel } from './pick-list-read.js';
import { recordChoices } from './record-choices.js';
import { UNTITLED_RECORD } from './record-labels.js';
const count = (value) => value.toLocaleString('en-US');
/** Why there is no file, and what to do instead. */
function refusedAs(answer) {
    const refused = (reason, sentence) => ({
        kind: 'refused',
        reason,
        ...(sentence && { sentence }),
    });
    switch (answer.kind) {
        case 'unavailable':
            return refused('notAllowed');
        case 'badDate':
        case 'wrongDays':
            return refused('days');
        case 'twoYears':
            return refused('days', `These days, ${answer.from} to ${answer.through}, are in two financial years. Income and cost start again at 0.00 with each year, so one file holds days of one year only. Choose a first day from ${answer.fiscal} on, and take the days before it as a file of their own.`);
        case 'tooMany':
            return refused('tooMany', `This period has ${count(answer.lines)} lines, and one file holds at most ${count(answer.most)}. Nothing was left out: no file was made. Choose a shorter period${answer.fits ? `: ${answer.from} to ${answer.fits} fits` : ''}.`);
        case 'busy':
        case 'slow':
        case 'failed':
            return refused(answer.kind);
    }
}
const JOURNALS = {
    posting: 'Document',
    recognition: 'Spread over time',
    repost: 'Posted again',
    reclass: 'Moved to another account',
    opening: 'Opening',
    oldBooks: 'Old books',
    oldBooksOut: 'Old books, taken out again',
    manual: 'By hand',
    reversal: 'Reversal',
};
const COLUMNS = [
    'Currency',
    'Account code',
    'Account name',
    'Line',
    'Date',
    'Entry number',
    'Journal',
    'Words',
    'Came from',
    'Debit',
    'Credit',
    'Balance',
];
const headRows = (head, company) => [
    ['Whole ledger', company],
    ['From', head.from],
    ['Through', head.through],
    ['Books start', head.booksStart],
    ['Books closed through', head.closedThrough ?? 'open'],
    ['Lines', String(head.lines)],
    [`Read ${head.readInstant} · ${head.zone} · day starts ${head.boundary}`],
    [
        'A balance is debits less credits: one on the credit side is negative. It runs in the order of the entry numbers.',
    ],
    [],
    COLUMNS,
];
function cellsOf({ row, currency, code, label, day, balance, line }, typeName) {
    const from = line?.from;
    return [
        currency,
        code,
        label,
        ...(line
            ? [
                'Entry',
                day,
                line.entry,
                JOURNALS[line.kind] ?? line.kind,
                line.words,
                from === undefined || from === 'none'
                    ? ''
                    : from === 'withheld'
                        ? 'Withheld'
                        : `${typeName(from.type)} ${from.name}`.trim(),
                line.debit,
                line.credit,
            ]
            : [
                row === 'opening' ? 'Opening balance' : 'Closing balance',
                day,
                ...['', '', '', '', '', ''],
            ]),
        balance,
    ];
}
export function ledgerFileEngine({ files, queryGateway, }) {
    const may = (view, company) => mayOpenTrialBalance(view, queryGateway, company);
    /** The companies this person sees, by name; whose books, is asked of each. */
    const seen = async (view, chosen) => {
        const type = ledgerOwnerType(view);
        return type === null
            ? []
            : recordChoices(queryGateway, view, type, [], chosen);
    };
    const open = async (view, chosen) => {
        const all = await seen(view, chosen);
        const allowed = await Promise.all(all.map(({ id }) => may(view, id)));
        return all.filter((_, at) => allowed[at]);
    };
    return Object.freeze({
        kind: 'ledgerFile',
        async may(view, thing, { company }) {
            if (company)
                return may(view, company);
            if (thing.company && (await may(view, thing.company)))
                return true;
            for (const { id } of await seen(view, []))
                if (await may(view, id))
                    return true;
            return false;
        },
        companies: async (view) => (await open(view, [])).map(({ id }) => id),
        async read(view, thing, answers, { filled }) {
            const { company = '', from, through } = answers;
            if (!filled) {
                const own = await open(view, thing.company ? [thing.company] : []);
                const [first] = own.length === 1 ? own : own.filter(({ id }) => id === thing.company);
                return {
                    kind: 'ask',
                    parts: [],
                    starts: first ? { company: first.id } : {},
                    choices: { company: own },
                    hints: [
                        'Without days it is this financial year up to today. One file holds days of one financial year.',
                    ],
                    problem: null,
                };
            }
            const request = {
                company,
                ...(from && { from }),
                ...(through && { through }),
            };
            if (!(await may(view, company)))
                return { kind: 'refused', reason: 'notAllowed' };
            const found = await files.head(view, request);
            if (found.kind !== 'head')
                return refusedAs(found);
            const [named] = (await seen(view, [company])).filter(({ id }) => id === company);
            const name = named?.label ?? UNTITLED_RECORD;
            const { head } = found;
            const days = { from: head.from, through: head.through };
            return {
                kind: 'review',
                parts: [
                    {
                        kind: 'facts',
                        rows: [
                            { label: 'Company', value: name },
                            { label: 'From', value: head.from },
                            { label: 'Through', value: head.through },
                            { label: 'Lines now', value: count(head.lines) },
                        ],
                    },
                    {
                        kind: 'follows',
                        sentences: [
                            'Each account with its opening balance, every line and its closing balance, as the books stand when you press.',
                            'The name of a document you may not open says “Withheld”.',
                        ],
                    },
                ],
                // Not how many lines: others go on posting, and the file says its own.
                agreed: { company, ...days },
                locks: null,
                run: async () => {
                    const rows = [];
                    const label = (type) => typeLabel(view, type) ?? '';
                    const answer = await files.whole(view, { company, ...days }, {
                        start: (now) => {
                            rows.push(...headRows(now, name));
                        },
                        rows: (more) => {
                            for (const one of more)
                                rows.push(cellsOf(one, label));
                        },
                    });
                    return answer.kind === 'sent'
                        ? {
                            kind: 'done',
                            says: ['The file was made.'],
                            file: {
                                name: `whole-ledger-${days.from}-to-${days.through}.csv`,
                                rows,
                            },
                        }
                        : refusedAs(answer);
                },
            };
        },
    });
}
