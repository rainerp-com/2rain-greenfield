/** The button an address starts, and what it answers beforehand. */
export const START = 'start';
export const ANSWER = 'ask:';
/** A record to be filled in with one more of something on its lines. */
export const COUNT = 'count';
/** What a tag or a QR code says after our own address. */
export const CODE = 'code';
const withStart = (href, actionId, answers = {}) => {
    const url = new URL(href, 'http://surface.local');
    url.searchParams.set(START, actionId);
    for (const [id, value] of Object.entries(answers))
        url.searchParams.set(ANSWER + id, value);
    return url.pathname + url.search;
};
/** The buttons of the page somebody is on that take this record. */
export async function startsHere(view, { stepButtons }, page, one) {
    if (!stepButtons ||
        !page.surface.popupActions?.some(({ revision }) => revision.status === 'active' && revision.scan?.on === 'page'))
        return [];
    return (await stepButtons.scanned(view, {
        surfaceId: page.surface.surfaceId,
        company: page.company,
        recordId: page.recordId,
    }, one)).map(({ actionId, label, answers }) => ({
        label,
        href: withStart(page.href, actionId, answers),
    }));
}
/** The buttons of the scanned record's own page that a scan starts: those with a
 * condition it meets, and only without any of them the one that has none. */
export async function startsOfRecord(view, reads, page, company, one, where) {
    const buttons = (page.popupActions ?? []).flatMap(({ revision }) => revision.status === 'active' &&
        revision.scan?.on === 'record' &&
        revision.scan.at.includes(where)
        ? [{ revision, when: revision.scan.when }]
        : []);
    if (!buttons.length)
        return [];
    const record = await reads.read(one);
    if (!record || record.archived)
        return [];
    const may = new Set([
        ...(await reads.tasks(page, record)),
        ...((await reads.stepButtons?.offered(view, {
            surfaceId: page.surfaceId,
            company,
            recordId: one.recordId,
        })) ?? []).flatMap(({ actionId, onward }) => onward && !reads.signIn ? [] : [actionId]),
    ]);
    const mine = buttons.filter(({ revision }) => may.has(revision.actionId));
    const met = [];
    for (const button of mine)
        if (button.when && (await reads.holds(page, record, button.when)))
            met.push(button);
    return (met.length ? met : mine.filter(({ when }) => !when)).map(({ revision }) => ({
        label: revision.label.text,
        href: withStart(one.href, revision.actionId),
    }));
}
/** The press an address stands for: what a person sends by pressing the button,
 * and never a yes. Null where it names no button. */
export function startOf(url) {
    const actionId = url.searchParams.get(START);
    if (actionId === null)
        return null;
    const rest = new URL(url);
    const answers = {};
    for (const [name, value] of url.searchParams)
        if (name.startsWith(ANSWER)) {
            answers[name.slice(ANSWER.length)] = value;
            rest.searchParams.delete(name);
        }
    rest.searchParams.delete(START);
    return { actionId, answers, page: rest.pathname + rest.search };
}
