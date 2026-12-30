/** A column that stands for the first or the second choice, or for both by its
 * sign. No field of a record has such an ID. */
export const sideColumn = ({ amount }, which) => `${amount}@${String(which)}`;
/** The column a total that somebody typed is held against, or -1. */
export const placeOfTotal = (choices, sides, column) => {
    const own = choices.indexOf(column);
    if (own >= 0 || !sides)
        return own;
    if (![0, 1].some((which) => sideColumn(sides, which) === column))
        return -1;
    const signed = choices.indexOf(sideColumn(sides, 'signed'));
    return signed >= 0 ? signed : choices.indexOf(sides.amount);
};
/** The columns a person may choose beside the amount and the choice. */
export function sideFields(fields, sides) {
    const amount = fields.find(({ fieldId }) => fieldId === sides.amount);
    const side = fields.find(({ fieldId }) => fieldId === sides.side);
    const [first, second] = side?.options ?? [];
    if (!amount || !first || !second)
        return [];
    const { formLabel: _formLabel, ...as } = amount;
    void _formLabel;
    const one = (which, label) => ({
        ...as,
        fieldId: sideColumn(sides, which),
        label,
        required: false,
    });
    return [
        one(0, first.label),
        one(1, second.label),
        one('signed', `${amount.label}, where a minus is ${second.label}`),
    ];
}
const ZERO = /^-?0*(?:\.0*)?$/u;
const NUMBER = /^-?\d+(?:\.\d+)?$/u;
/** What makes both sides the same, and on which it stands: exact. Null where an
 * amount cannot be read, which its own row says. */
function restOf(amounts) {
    if (amounts.some(({ amount }) => !NUMBER.test(amount)))
        return null;
    const places = Math.max(0, ...amounts.map(({ amount }) => amount.split('.')[1]?.length ?? 0));
    const left = amounts.reduce((sum, { side, amount }) => {
        const [whole, part = ''] = amount.split('.');
        const units = BigInt(whole + part.padEnd(places, '0'));
        return side === 0 ? sum + units : sum - units;
    }, 0n);
    const digits = String(left < 0n ? -left : left).padStart(places + 1, '0');
    return {
        side: left > 0n ? 1 : 0,
        amount: places
            ? `${digits.slice(0, -places)}.${digits.slice(-places)}`
            : digits,
    };
}
/** Null: the amount and its choice stand in columns of their own. */
export function twoSided(read, choices, currencies, sides, fields) {
    const at = (which) => choices.indexOf(sideColumn(sides, which));
    const [first, second, signed] = [at(0), at(1), at('signed')];
    const moved = [first, second, signed].filter((one) => one >= 0);
    if (!moved.length)
        return null;
    const labels = fields.get(sides.side).options.map(({ label }) => label);
    const amount = fields.get(sides.amount).label;
    const stops = [];
    if ((signed >= 0 && moved.length > 1) ||
        choices.includes(sides.amount) ||
        choices.includes(sides.side))
        stops.push(`The amount is said twice. Choose the columns of ${labels.join(' and ')}, or one column where a minus is ${labels[1]}, or ${amount} with the column that says which it is.`);
    else if (signed < 0 && moved.length === 1)
        stops.push(`Say which column holds ${labels[first < 0 ? 0 : 1]} too. If your list has none, bring an empty one.`);
    const said = moved.map((one) => currencies?.[one] ?? null);
    if (new Set(said).size > 1)
        stops.push(`${labels.join(' and ')} of one row are in one currency, and you chose two.`);
    const own = choices.flatMap((_, column) => moved.includes(column) ? [] : [column]);
    const taken = new Set(own.map((column) => read.headers[column]));
    const free = (name) => {
        let one = name;
        while (taken.has(one))
            one += ' *';
        taken.add(one);
        return one;
    };
    const headers = [
        ...own.map((column) => read.headers[column]),
        free(labels.join(' or ')),
        free(amount),
    ];
    const wrong = new Map();
    for (const { at: row, column, reason } of read.problems)
        wrong.set(row, (wrong.get(row) ?? new Map()).set(column, reason));
    const rows = [];
    const words = [];
    const origins = [];
    const problems = [];
    const none = [];
    const notes = [];
    const rest = read.words.flatMap((own, index) => sides.rest !== undefined &&
        moved.some((column) => own[column].trim().toLowerCase() === sides.rest.toLowerCase())
        ? [index]
        : []);
    if (rest.length > 1)
        stops.push(`Only one row can say “${sides.rest}”: it takes what makes ${labels.join(' and ')} the same.`);
    let place;
    for (const [index, cells] of read.rows.entries()) {
        const found = wrong.get(index);
        let some = false;
        if (index === rest[0]) {
            // Its amount is known once all the others are.
            place = rows.length;
            rows.push([...own.map((one) => cells[one]), '', '']);
            words.push([...own.map((one) => read.words[index][one]), '', '']);
            origins.push({ at: index, heading: sides.rest });
            continue;
        }
        for (const column of moved) {
            const cell = cells[column].trim();
            const word = read.words[index][column];
            const unread = found?.get(column);
            if (unread === undefined && ZERO.test(cell))
                continue;
            const minus = cell.startsWith('-');
            const side = column === signed ? Number(minus) : Number(column === second);
            const seat = rows.length;
            some = true;
            rows.push([
                ...own.map((one) => cells[one]),
                labels[side],
                minus && column === signed ? cell.slice(1) : cell,
            ]);
            words.push([
                ...own.map((one) => read.words[index][one]),
                labels[side],
                minus && column === signed ? cell.slice(1) : word,
            ]);
            origins.push({ at: index, heading: read.headers[column] });
            for (const [to, from] of own.entries()) {
                const reason = found?.get(from);
                if (reason !== undefined)
                    problems.push({ at: seat, column: to, reason });
            }
            const reason = unread ??
                (minus && column !== signed
                    ? `${word.trim()} stands under ${read.headers[column]}. An amount below nothing belongs on the other side: write it there without the minus.`
                    : undefined);
            if (reason !== undefined)
                problems.push({ at: seat, column: own.length + 1, reason });
        }
        if (!some)
            none.push(index);
    }
    if (place !== undefined) {
        const others = rows.flatMap((cells, at) => at === place
            ? []
            : [{ side: labels.indexOf(cells.at(-2)), amount: cells.at(-1) }]);
        const found = restOf(others) ?? { side: 0, amount: '0' };
        if (ZERO.test(found.amount)) {
            // Nothing is left for it: the row is one with nothing on either side.
            none.push(rest[0]);
            for (const list of [rows, words])
                list.splice(place, 1);
            origins.splice(place, 1);
            for (const one of problems)
                if (one.at > place)
                    one.at -= 1;
        }
        else {
            for (const list of [rows, words])
                list[place].splice(-2, 2, labels[found.side], found.amount);
            notes.push(`${read.rows[rest[0]][own[0] ?? 0].trim()} takes the rest, ${found.amount} ${labels[found.side].toLowerCase()}, which makes ${labels.join(' and ')} the same.`);
        }
    }
    return {
        headers,
        rows,
        words,
        origins,
        choices: [
            ...own.map((column) => choices[column]),
            sides.side,
            sides.amount,
        ],
        currencies: [
            ...own.map((column) => currencies?.[column] ?? null),
            null,
            said[0] ?? null,
        ],
        problems,
        none,
        notes,
        stops,
    };
}
