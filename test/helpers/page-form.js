"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.formWith = formWith;
exports.wholeFormWith = wholeFormWith;
const strict_1 = __importDefault(require("node:assert/strict"));
const visible_text_js_1 = require("./visible-text.js");
const decoded = (text) => text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** What a form of a page would send now, found by a text that stands in it. */
function formWith(html, mark) {
    const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
        .map(([one]) => one)
        .find((one) => one.includes(mark));
    strict_1.default.ok(form, `no form with ${mark}: ${(0, visible_text_js_1.pageText)(html).slice(0, 1500)}`);
    const fields = {};
    for (const [input] of form.matchAll(/<input\b[^>]*>/gu)) {
        const name = /\bname="([^"]+)"/u.exec(input)?.[1];
        // A box nobody ticked is not sent.
        if (name && (!/type="checkbox"/u.test(input) || / checked/u.test(input)))
            fields[decoded(name)] = decoded(/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '');
    }
    return fields;
}
/** The same with its lists: what is chosen there, else the first line. */
function wholeFormWith(html, mark) {
    const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
        .map(([one]) => one)
        .find((one) => one.includes(mark));
    const lists = {};
    for (const [list, name] of (form ?? '').matchAll(/<select\b[^>]*\bname="([^"]+)"[\s\S]*?<\/select>/gu)) {
        const lines = [...list.matchAll(/<option\b[^>]*>/gu)].map(([one]) => one);
        const chosen = lines.find((one) => / selected/u.test(one)) ?? lines[0];
        if (chosen)
            lists[decoded(name)] = decoded(/\bvalue="([^"]*)"/u.exec(chosen)?.[1] ?? '');
    }
    return { ...lists, ...formWith(html, mark) };
}
