"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.tickBoxes = exports.pageText = void 0;
exports.tickFields = tickFields;
exports.tickPresses = tickPresses;
/**
 * TICK-ACT-1: a button over the ticked rows of a list, pressed as a browser does
 * it: every press sends the fields of the page it was on.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const words = (value) => value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** The page as a person reads it. */
const pageText = (html) => words((/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' '))
    .replace(/\s+/gu, ' ')
    .trim();
exports.pageText = pageText;
const attribute = (tag, name) => {
    const found = new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
    return found === undefined ? undefined : words(found);
};
/** What a form sends when nothing was changed on it. */
function tickFields(html, having = /name="tickButton"/u) {
    const form = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
        .map(([one]) => one)
        .find((one) => having.test(one));
    strict_1.default.ok(form, `no form with ${String(having)}: ${(0, exports.pageText)(html).slice(-1500)}`);
    return Object.fromEntries([
        ...[...form.matchAll(/<input[^>]*>/gu)].flatMap(([tag]) => {
            const name = attribute(tag, 'name');
            return name ? [[name, attribute(tag, 'value') ?? '']] : [];
        }),
        ...[...form.matchAll(/<textarea([^>]*)>\n?([\s\S]*?)<\/textarea>/gu)].map(([, tag, value]) => [attribute(` ${tag}`, 'name'), words(value)]),
        ...[...form.matchAll(/<select([^>]*)>([\s\S]*?)<\/select>/gu)].map(([, tag, options]) => [
            attribute(` ${tag}`, 'name'),
            attribute(/<option[^>]* selected[^>]*>/u.exec(options)?.[0] ?? '', 'value') ?? '',
        ]),
    ]);
}
/** The boxes of these records as a list offers them. */
const tickBoxes = (html, ids) => Object.fromEntries(ids.flatMap((id) => {
    const box = new RegExp(`<input[^>]*name="tick_${id}"[^>]*>`, 'u').exec(html)?.[0];
    return box ? [[`tick_${id}`, attribute(box, 'value')]] : [];
}));
exports.tickBoxes = tickBoxes;
function tickPresses(page, button) {
    /** Ticks them and presses the button: the page that asks, or the review. */
    const tick = async (ids) => {
        const boxes = (0, exports.tickBoxes)((await page()).html, ids);
        strict_1.default.equal(Object.keys(boxes).length, ids.length, 'a row that should have a box has none');
        return page({ tickButton: button, ...boxes });
    };
    const review = (asked, answers = {}) => page({ ...tickFields(asked.html), ...answers, tickStep: 'review' });
    /** What the yes of a review sends. */
    const yes = (read) => ({
        ...tickFields(read.html, /name="tickKey"/u),
        tickStep: 'press',
    });
    return {
        tick,
        review,
        yes,
        press: (read) => page(yes(read)),
        /** From the list to the review; what is asked stays as it starts. */
        read: async (ids, answers = {}) => {
            const first = await tick(ids);
            return /name="tickStep" value="review"/u.test(first.html)
                ? review(first, answers)
                : first;
        },
    };
}
