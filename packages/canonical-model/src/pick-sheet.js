const least = (a, b) => (a < b ? a : b);
const total = (values) => values.reduce((a, b) => a + b, 0n);
export function sharePicks(
/** In their turn, the first to be served first. */
needs, shelf) {
    const free = shelf.free > 0n ? shelf.free : 0n;
    let left = free;
    const lots = new Map(shelf.lots.map((lot) => [lot.number, lot.left]));
    const expires = new Map(shelf.lots.map((lot) => [lot.number, lot.expires]));
    // What a slip names is gone for everybody else, whoever's turn it is, as far
    // as it can still be taken.
    const named = needs.map(({ chosen }) => chosen.map(({ number, quantity }) => {
        const here = lots.get(number) ?? 0n;
        const usable = here > 0n ? least(quantity, here) : 0n;
        if (usable > 0n)
            lots.set(number, here - usable);
        return { number, quantity, usable };
    }));
    const own = needs.map(({ take, held }) => least(take, held));
    // A lot that was chosen by hand is that line's before anybody's turn: the
    // rest of an older line could not be taken from it.
    for (const [index, { take }] of needs.entries()) {
        const first = least(take, total(named[index].map((lot) => lot.usable)));
        const more = least(first - own[index], left);
        if (more <= 0n)
            continue;
        left -= more;
        own[index] = own[index] + more;
    }
    const lines = needs.map((need, index) => {
        const given = least(need.take - own[index], left);
        left -= given;
        const gets = own[index] + given;
        let open = gets - total(named[index].map(({ usable }) => usable));
        const first = [];
        for (const { number, chosenOnly } of shelf.lots) {
            if (chosenOnly)
                continue;
            const quantity = least(open, lots.get(number));
            if (quantity <= 0n)
                continue;
            lots.set(number, lots.get(number) - quantity);
            open -= quantity;
            first.push({
                number,
                quantity,
                expires: expires.get(number) ?? null,
                chosen: false,
            });
        }
        return {
            lineId: need.lineId,
            take: need.take,
            gets,
            lots: [
                ...named[index].flatMap(({ number, quantity, usable }) => {
                    const lot = {
                        number,
                        expires: expires.get(number) ?? null,
                        chosen: true,
                    };
                    return [
                        ...(usable > 0n ? [{ ...lot, quantity: usable }] : []),
                        ...(quantity > usable
                            ? [
                                {
                                    ...lot,
                                    quantity: quantity - usable,
                                    not: shelf.unusable?.get(number) ?? 'gone',
                                },
                            ]
                            : []),
                    ];
                }),
                ...first,
            ],
        };
    });
    const needed = total(needs.map(({ take }) => take));
    return {
        needed,
        there: free + total(needs.map(({ take, held }) => least(take, held))),
        short: needed - total(lines.map(({ gets }) => gets)),
        lines,
    };
}
