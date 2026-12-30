"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.booksTaskCompleted = exports.ACCOUNT_PUT_ACTION = exports.BOOKS_START_ACTION = void 0;
exports.assertBooksTaskDone = assertBooksTaskDone;
exports.staffBooksForm = staffBooksForm;
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const NS = 'northstar.app:';
exports.BOOKS_START_ACTION = NS + 'action.bookkeeping_books_start_set';
exports.ACCOUNT_PUT_ACTION = NS + 'action.bookkeeping_account_put';
/** The one rendered form in `html` that contains `marker`. */
function formWith(html, marker) {
    const forms = [...html.matchAll(/<form\b[^>]*>.*?<\/form>/gsu)]
        .map((match) => match[0])
        .filter((form) => form.includes(marker));
    strict_1.default.equal(forms.length, 1, 'expected one rendered form with ' + marker);
    return forms[0];
}
const decoded = (value) => value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** Every named input of a rendered form with its rendered value. */
function fieldsOf(form) {
    const fields = new URLSearchParams();
    for (const input of form.matchAll(/<input\b[^>]*>/gu)) {
        const name = /\bname="([^"]+)"/u.exec(input[0])?.[1];
        if (name === undefined)
            continue;
        fields.set(decoded(name), decoded(/\bvalue="([^"]*)"/u.exec(input[0])?.[1] ?? ''));
    }
    return fields;
}
/** The named submit button of a rendered form whose value is `value`. */
function pressed(form, name, value) {
    strict_1.default.ok(form.includes(`name="${name}" value="${value}"`), 'the rendered form has no ' + name + '=' + value + ' button');
    return [name, value];
}
// The shared script names data-task-result even on a refusal page.
const booksTaskCompleted = (html) => /<section\b[^>]*\sdata-task-result\srole="status"/u.test(html);
exports.booksTaskCompleted = booksTaskCompleted;
function assertBooksTaskDone(html, action) {
    const code = /data-diagnostic-code="([A-Z_]+)"/u.exec(html)?.[1];
    strict_1.default.ok((0, exports.booksTaskCompleted)(html), action + ' did not complete (' + (code ?? 'no diagnostic code') + ')');
    strict_1.default.ok(!/data-diagnostic-code="OPERATION_/u.test(html), action + ' reported an operation refusal');
    // Restrict the receipt to this task's support details. The trust data
    // is compared on retry and must never be included in failure messages.
    const receipt = /<details class="composition-task-support"><summary>Status and recovery receipt<\/summary>(?:(?!<\/details>).)*?<pre>([^<]+)<\/pre>/su.exec(html)?.[1];
    strict_1.default.ok(receipt, action + ' did not show a recovery receipt');
    return receipt;
}
/**
 * BUILDER-STAFF-BOOKS-FORM-1. The released company record page
 * (`legal_entity_detail`, packages/domain/src/bookkeeping/workspace.ts)
 * driven as a signed-in staff person would through the same pilot server:
 * open the page, press the task's rendered button, fill the rendered inputs,
 * review, and confirm. Every POST is built from the form the server rendered
 * (its `_csrf`, `taskToken`, `compositionAction` and `preparedId`); only the
 * typed values are the test's. The pilot server issues its own confirmation
 * at the confirm step; this helper issues none.
 *
 * The test server alternates its two pilot instances on every page request.
 * One page in between sends each step to the instance that served the
 * previous one, and every step asserts that it did.
 */
function staffBooksForm(f, handle) {
    const visit = (0, staff_preview_client_js_1.transport)(f, handle);
    const page = (company) => '/?' +
        new URLSearchParams({
            surface: NS + 'surface.legal_entity_detail',
            record: company,
        });
    const between = async (company, after) => {
        const other = await visit(page(company));
        strict_1.default.equal(other.status, 200, 'the company page did not load');
        strict_1.default.notEqual(other.instance, after.instance, 'the test server did not alternate its instances');
    };
    const onSame = async (company, after, form) => {
        await between(company, after);
        const next = await visit(page(company), form);
        strict_1.default.equal(next.instance, after.instance, 'a task step reached another instance');
        return next;
    };
    /**
     * Runs `actionId` on `company`'s page with `values` typed into its
     * rendered inputs (keyed by the input's local name, as declared in the
     * workspace). Returns the confirmed page and the exact confirm form, so a
     * caller can send it again.
     */
    const run = async (company, actionId, values) => {
        const opened = await visit(page(company));
        strict_1.default.equal(opened.status, 200, 'the company record page did not load');
        strict_1.default.ok(/data-surface-id="northstar\.app:surface\.legal_entity_detail"/u.test(opened.html), 'not the released company record page');
        const start = formWith(opened.html, `name="compositionAction" value="${actionId}"`);
        strict_1.default.ok(start.includes(`data-action-id="${actionId}"`), 'the page does not offer ' + actionId);
        const entry = await visit(page(company), fieldsOf(start));
        strict_1.default.equal(entry.status, 200, 'the task did not open');
        const local = actionId === exports.BOOKS_START_ACTION
            ? 'bookkeeping_books_start'
            : actionId.slice((NS + 'action.').length);
        const inputs = formWith(entry.html, 'name="taskToken"');
        const typed = fieldsOf(inputs);
        for (const [name, value] of Object.entries(values)) {
            const inputId = NS + 'input.' + local + '_' + name;
            strict_1.default.ok(inputs.includes(`name="${inputId}"`), 'the task does not render the input ' + inputId);
            typed.set(inputId, value);
        }
        typed.set(...pressed(inputs, 'taskStage', 'prepare'));
        const review = await onSame(company, entry, typed);
        strict_1.default.equal(review.status, 200, 'the task review did not render');
        const confirmForm = formWith(review.html, 'name="preparedId"');
        const confirm = fieldsOf(confirmForm);
        confirm.set(...pressed(confirmForm, 'taskStage', 'confirm'));
        const confirmed = await onSame(company, review, confirm);
        return { confirmed, confirm, entry: entry.html, review: review.html };
    };
    /** Sends the same confirm form again, to the instance that served it. */
    const resend = (company, after, confirm) => onSame(company, after, confirm);
    return { run, resend };
}
