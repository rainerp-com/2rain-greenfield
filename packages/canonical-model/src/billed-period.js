/** The line's From and To, as `wall` writes an instant (to the minute). */
export function billedPeriodWords(line, use, wall) {
    const at = Date.parse;
    const [from, to] = [wall(line.periodStart), wall(line.periodEnd)];
    if (!use)
        return [from, to];
    const beside = (real, agreed) => real === agreed ? real : `${real} (agreed ${agreed})`;
    const startsHere = at(use.start) > at(line.periodStart) && at(use.start) < at(line.periodEnd);
    // The line the return falls in. Billed on to a later agreed end, it says
    // when it came back; billed to the return, it says what was agreed.
    const endsHere = use.end !== null &&
        at(use.end) > at(line.periodStart) &&
        at(use.end) <= at(line.periodEnd);
    const back = endsHere ? wall(use.end) : to;
    return [
        startsHere ? beside(wall(use.start), from) : from,
        back !== to
            ? beside(back, to)
            : endsHere && use.agreedEnd !== null
                ? beside(to, wall(use.agreedEnd))
                : to,
    ];
}
