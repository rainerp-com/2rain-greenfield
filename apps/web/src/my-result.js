import { dayRefusal, firstDayMoved, forAskedDays, isReportDay, NO_REPORT_FOR_DAY, } from '../../../packages/runtime/src/report-period.js';
/**
 * ONE-SHOP-ROLE-1: the result of the one shop, department or place that names
 * the signed-in person: the page's address and its words. Its markup is in the
 * component registry (`myResultBody`). The address never says which one: that
 * is the database's to say.
 */
export const MY_RESULT_PARAMETER = 'myResult';
export const MY_RESULT_TITLE = 'My result';
const FIELDS = {
    company: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu,
    kind: /^[a-z][A-Za-z0-9]{0,63}$/u,
    from: null,
    through: null,
    account: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu,
    currency: /^[A-Z]{3}$/u,
    after: /^\d{4}-\d{2}-\d{2}_[0-9a-f-]{36}$/u,
};
/** The longest text of a day that is told back as it was typed. */
const TYPED_DAY = 40;
/** The address's own words; null when it is not one this page gives. A day that
 * is none stays as it was typed: the page says so in its box. */
export function readMyResultAsk(url) {
    const ask = {};
    for (const name of new Set(url.searchParams.keys())) {
        if (name === MY_RESULT_PARAMETER)
            continue;
        if (!Object.hasOwn(FIELDS, name))
            return null;
        const key = name;
        const values = url.searchParams.getAll(name);
        if (values.length > 1)
            return null;
        const value = values[0].trim();
        if (!value)
            continue;
        const pattern = FIELDS[key];
        if (pattern ? !pattern.test(value) : value.length > TYPED_DAY)
            return null;
        ask[key] = value;
    }
    // What stands behind an amount is opened from the page, with days that are.
    if ((ask.account !== undefined || ask.after !== undefined) &&
        !(ask.account &&
            ask.currency &&
            isReportDay(ask.from ?? '') &&
            isReportDay(ask.through ?? '') &&
            ask.from <= ask.through))
        return null;
    return ask;
}
/** The result for the days that were asked, by the rule of every report. */
export async function myResultFor(ask, read) {
    const from = dayRefusal(ask.from ?? '');
    const through = dayRefusal(ask.through ?? '');
    if (from || through)
        return {
            found: await read({}),
            days: {
                refused: { ...(from && { from }), ...(through && { through }) },
            },
        };
    const answer = await forAskedDays(ask, read, (page) => page.state === 'own' ? page : null);
    if (!answer)
        return { found: null, days: {} };
    if ('refused' in answer)
        return {
            found: await read({}),
            days: { refused: { [answer.refused]: NO_REPORT_FOR_DAY } },
        };
    return {
        found: answer.answer,
        days: answer.moved
            ? { moved: firstDayMoved('From', ask.from, answer.moved) }
            : {},
    };
}
export function myResultHref(ask = {}) {
    const query = new URLSearchParams({ [MY_RESULT_PARAMETER]: '' });
    for (const [name, value] of Object.entries(ask))
        if (value !== undefined)
            query.set(name, value);
    return '/?' + query.toString();
}
const lower = (word) => word.charAt(0).toLowerCase() + word.slice(1);
/** Why nobody's result is shown, in the company's own word. */
export function noOwnResult(state, label) {
    const word = lower(label);
    return {
        nobody: `No ${word} in use names you, so there is no result to show here. Whoever keeps the list can choose you there, and your sign-in must be linked to that person.`,
        several: `More than one ${word} names you. This page shows the result of one only, so it shows none until just one names you.`,
        decides: `You may change that list yourself, and so decide which ${word} names you. Nothing is shown to you as your own. Whoever gives the roles can take that right away, or give you the right to read the books.`,
    }[state];
}
export const COSTS_NOT_SHOWN = 'What items cost stands in these figures, and your role may not read it. So that amount, the total of the costs and the result are not shown.';
export const NOT_SHOWN = 'not shown for your role';
/** The same sentence always: it tells nothing about what there is. */
export const ONLY_ITS_OWN = (name) => `Only income and costs booked for ${name}. What is booked for nobody in particular is not in it.`;
export const SHARED_ENTRY = 'Also names another one; only the lines of yours are shown.';
const ENTRY_KINDS = {
    posting: 'Paper',
    recognition: 'Month of a paper',
    manual: 'Journal',
    opening: 'Opening',
    oldBooks: 'Old books',
    oldBooksOut: 'Old books, taken out again',
};
export const entryKindWords = (kind) => ENTRY_KINDS[kind] ?? 'Correction';
/** Whole minor units as an amount: 320000 with two decimals is 3200.00. */
export function minorAmount(value, decimals) {
    const digits = value.replace('-', '').padStart(decimals + 1, '0');
    const at = digits.length - decimals;
    return `${value.startsWith('-') ? '-' : ''}${digits.slice(0, at)}${decimals ? '.' + digits.slice(at) : ''}`;
}
