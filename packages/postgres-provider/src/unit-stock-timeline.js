/** `steps` in the order stock counts them; `uses` as they are to be. */
export function stretchesToCorrect(steps, uses) {
    const out = uses
        .map((use) => [
        Date.parse(use.start),
        use.end === null ? Infinity : Date.parse(use.end),
    ])
        .sort((a, b) => a[0] - b[0]);
    // Where it is at home: before, between and after the times it is out.
    const home = [
        -Infinity,
        ...out.flat().filter((at) => at !== Infinity),
        ...(out.at(-1)?.[1] === Infinity ? [] : [Infinity]),
    ].reduce((all, at, i, edges) => i % 2 === 0 && edges[i + 1] !== undefined
        ? [...all, [at, edges[i + 1]]]
        : all, []);
    const told = [
        { out: false, at: -Infinity },
        ...steps.map((s) => ({ out: s.out, at: Date.parse(s.at) })),
    ];
    return told.flatMap((now, i) => {
        const next = told[i + 1]?.at ?? Infinity;
        return (now.out ? home : out).flatMap(([from, until]) => {
            const begins = Math.max(from, now.at);
            const ends = until >= next && next !== Infinity ? next - 1 : until;
            if (begins >= ends)
                return [];
            return [
                {
                    phase: now.out ? 'back' : 'out',
                    from: new Date(begins).toISOString(),
                    until: ends === Infinity ? null : new Date(ends).toISOString(),
                },
            ];
        });
    });
}
