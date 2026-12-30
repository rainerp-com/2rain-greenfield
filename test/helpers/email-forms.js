"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.emailSent = exports.emailBody = void 0;
exports.emailForm = emailForm;
/** BUTTON-ACTS-2, door 2b: the email of a record's paper as its button asks it.
 * A test fills in `to`, `subject` and `words`; a statement of a customer still
 * has the page of its own (`emailAction`). */
const strict_1 = __importDefault(require("node:assert/strict"));
const ASKS = {
    to: 'ask:address',
    subject: 'ask:subject',
    words: 'ask:words',
};
const STAGES = {
    prepare: 'name="stepButton" value="',
    review: ' data-step-ask',
    confirm: ' data-step-review',
};
const plain = (value) => value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** The fields of the form with this action, as a browser posts them. */
function emailForm(html, action) {
    const forms = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)].map(([whole]) => whole);
    const form = forms.find((one) => one.includes(`name="emailAction" value="${action}"`)) ??
        forms.find((one) => one.includes('.custom_email_paper_') ||
            one.includes(':action.custom_email_paper_')
            ? one.includes(STAGES[action])
            : false);
    strict_1.default.ok(form, `no form offers ${action}: ${html.slice(0, 3000)}`);
    const found = Object.fromEntries([
        ...[...form.matchAll(/<input\b[^>]*>/gu)].flatMap(([input]) => {
            const name = /\bname="([^"]*)"/u.exec(input)?.[1];
            return name
                ? [[name, plain(/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '')]]
                : [];
        }),
        ...[
            ...form.matchAll(/<textarea name="([^"]*)"[^>]*>\n?([\s\S]*?)<\/textarea>/gu),
        ].map(([, name, value]) => [name, plain(value)]),
    ]);
    if (!found.stepButton)
        return found;
    for (const [name, ask] of Object.entries(ASKS))
        if (found[ask] !== undefined) {
            found[name] = found[ask];
            delete found[ask];
        }
    return action === 'review' ? { ...found, stepStage: 'review' } : found;
}
/** What goes over the wire of it. */
const emailBody = (form) => form.stepButton
    ? Object.fromEntries(Object.entries(form).map(([name, value]) => [
        Object.hasOwn(ASKS, name) ? ASKS[name] : name,
        value,
    ]))
    : { ...form };
exports.emailBody = emailBody;
/** Whether that answer says that the yes was taken. */
const emailSent = ({ status, html, }) => status === 303 || / data-step-done/u.test(html);
exports.emailSent = emailSent;
