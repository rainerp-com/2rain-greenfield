const NAMES = [
    'january',
    'february',
    'march',
    'april',
    'may',
    'june',
    'july',
    'august',
    'september',
    'october',
    'november',
    'december',
];
const TWO_WAYS = 'can be read two ways';
/** YYYY-MM; a reason, when it looks like a month and is not certain; null. */
export function monthOf(text) {
    const value = text.trim();
    const at = (year, month) => month >= 1 && month <= 12
        ? { month: `${year}-${String(month).padStart(2, '0')}` }
        : null;
    const iso = /^(\d{4})-(\d{1,2})(?:-(\d{2}))?$/u.exec(value);
    if (iso) {
        const day = iso[3];
        if (day) {
            const known = new Date(`${iso[1]}-${iso[2].padStart(2, '0')}-${day}T00:00:00Z`);
            // An impossible month or day is no month, also where it has no date.
            if (Number.isNaN(known.getTime()) || known.getUTCDate() !== Number(day))
                return null;
        }
        return at(iso[1], Number(iso[2]));
    }
    const slash = /^(\d{1,2})\/(\d{4})$/u.exec(value);
    if (slash)
        return at(slash[2], Number(slash[1]));
    const word = /^([a-z]{3,9})\.?[ -](\d{2}|\d{4})$/iu.exec(value);
    if (word) {
        const name = word[1].toLowerCase();
        const index = NAMES.findIndex((full) => full === name ||
            full.slice(0, 3) === name ||
            (name === 'sept' && full === 'september'));
        if (index < 0)
            return null;
        if (word[2].length === 2)
            return {
                unsure: `“${value}” ${TWO_WAYS}, as a day or as a year. Write ${NAMES[index].replace(/^./u, (c) => c.toUpperCase())} 20${word[2]} or 20${word[2]}-${String(index + 1).padStart(2, '0')}`,
            };
        return at(word[2], index + 1);
    }
    return /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/u.test(value)
        ? {
            unsure: `“${value}” ${TWO_WAYS}, day or month first. Write it as 2027-04`,
        }
        : null;
}
