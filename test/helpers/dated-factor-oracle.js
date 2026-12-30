"use strict";
// FX-RATES: the TypeScript oracle for the dated factor lookup
// (db/migrations/0142_dated_factors.sql). Written from the rules, not from the
// SQL, so the PostgreSQL test can compare every stored answer to it. Factors
// are exact decimals carried as BigInt at scale 12 (numeric(24,12)); no float
// ever touches a factor. It converts nothing.
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_FACTOR_AGE_DAYS = exports.FACTOR_SCALE = void 0;
exports.civilDay = civilDay;
exports.civilFromDay = civilFromDay;
exports.factorUnits = factorUnits;
exports.canonicalFactor = canonicalFactor;
exports.lookupFactor = lookupFactor;
exports.readValetObservations = readValetObservations;
exports.FACTOR_SCALE = 12;
exports.MAX_FACTOR_AGE_DAYS = 5;
const CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/u;
/** Days since 1970-01-01 of a civil date; throws on anything not a real date. */
function civilDay(civil) {
    const match = CIVIL.exec(civil);
    if (!match)
        throw new RangeError(`not a civil date: ${civil}`);
    const [year, month, day] = [match[1], match[2], match[3]].map(Number);
    const ms = Date.UTC(year, month - 1, day);
    const back = new Date(ms);
    if (back.getUTCFullYear() !== year ||
        back.getUTCMonth() !== month - 1 ||
        back.getUTCDate() !== day)
        throw new RangeError(`not a civil date: ${civil}`);
    return ms / 86_400_000;
}
function civilFromDay(dayNumber) {
    return new Date(dayNumber * 86_400_000).toISOString().slice(0, 10);
}
/**
 * Exact decimal text -> BigInt at scale 12. Refuses rather than rounds: more
 * than 12 fractional digits, a sign, an exponent or zero.
 */
function factorUnits(text) {
    const match = /^(\d{1,12})(?:\.(\d{1,12}))?$/u.exec(text);
    if (!match)
        throw new RangeError(`not an exact factor: ${text}`);
    const units = BigInt(match[1]) * 10n ** BigInt(exports.FACTOR_SCALE) +
        BigInt((match[2] ?? '').padEnd(exports.FACTOR_SCALE, '0'));
    if (units <= 0n)
        throw new RangeError(`factor must be positive: ${text}`);
    return units;
}
/** The canonical numeric(24,12) text PostgreSQL returns for a factor. */
function canonicalFactor(text) {
    const units = factorUnits(text);
    const scale = 10n ** BigInt(exports.FACTOR_SCALE);
    return `${units / scale}.${(units % scale).toString().padStart(exports.FACTOR_SCALE, '0')}`;
}
function lookupFactor(rows, query) {
    if (query.from === query.to)
        return { refusal: 'ledger.rateInvalid' };
    const day = civilDay(query.day);
    const candidates = rows.filter((row) => (row.company === null || row.company === query.company) &&
        row.kind === query.kind &&
        row.from === query.from &&
        row.to === query.to &&
        row.source === query.source &&
        civilDay(row.date) <= day);
    if (candidates.length === 0)
        return { refusal: 'ledger.rateMissing' };
    const latest = Math.max(...candidates.map((row) => civilDay(row.date)));
    const onLatest = candidates.filter((row) => civilDay(row.date) === latest);
    const own = onLatest.filter((row) => row.company !== null);
    const scoped = own.length > 0 ? own : onLatest;
    const best = scoped.reduce((a, b) => (b.revision > a.revision ? b : a));
    if (day - latest > exports.MAX_FACTOR_AGE_DAYS)
        return { refusal: 'ledger.rateStale' };
    return { row: best };
}
/**
 * Reads a Bank of Canada Valet observations document (FX<FROM><TO> series).
 * A series name that is not FX + two ISO codes, a missing value or a
 * non-exact value refuses the whole document.
 */
function readValetObservations(document) {
    const doc = document;
    if (!doc.seriesDetail || !Array.isArray(doc.observations))
        throw new RangeError('not a Valet observations document');
    const series = Object.keys(doc.seriesDetail).map((id) => {
        const match = /^FX([A-Z]{3})([A-Z]{3})$/u.exec(id);
        if (!match)
            throw new RangeError(`unknown Valet series: ${id}`);
        return { id, from: match[1], to: match[2] };
    });
    const out = [];
    for (const observation of doc.observations) {
        const date = observation['d'];
        if (typeof date !== 'string')
            throw new RangeError('observation date');
        civilDay(date);
        for (const { id, from, to } of series) {
            const cell = observation[id];
            if (cell === undefined)
                continue; // no publication that day
            if (typeof cell.v !== 'string')
                throw new RangeError(`${id} ${date}: no value`);
            out.push({
                from,
                to,
                date,
                factor: canonicalFactor(cell.v),
                seriesId: id,
            });
        }
    }
    return out;
}
