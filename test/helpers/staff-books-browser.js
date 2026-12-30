"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signedInOwner = signedInOwner;
exports.browserBooksTask = browserBooksTask;
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_document_stock_js_1 = require("./staff-document-stock.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
const NS = 'northstar.app:';
async function signedInOwner(browser, f) {
    const { context, page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
    const session = (await context.cookies(f.realm.erpOrigin)).find((c) => c.name === '__Host-erp-session');
    strict_1.default.ok(session, 'the owner has no signed-in ERP session');
    const { entry } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, session.value);
    const principal = await entry.run({}, (view) => Promise.resolve(view.principalId));
    return { context, page, principal };
}
/**
 * Runs one task of the released company record page
 * (packages/domain/src/bookkeeping/workspace.ts) as a person does: open the
 * page, press the task's button, type into its labelled fields, review, and
 * confirm. `values` maps each field's visible label to what is typed.
 * Resolves with the shown outcome: 'done', or the diagnostic code shown.
 * Neither page HTML nor typed values are reported.
 */
async function browserBooksTask(page, f, company, action, values) {
    const instances = [];
    const record = (res) => {
        const dest = new URL(res.url());
        if (dest.origin === f.realm.erpOrigin &&
            dest.pathname === '/' &&
            res.request().method() === 'POST')
            instances.push(res.headers()['x-test-instance'] ?? 'unknown');
    };
    page.on('response', record);
    try {
        const url = new URL('/', f.realm.erpOrigin);
        url.searchParams.set('surface', NS + 'surface.legal_entity_detail');
        url.searchParams.set('record', company);
        await page.goto(url.href);
        await page
            .locator(`[data-surface-id="${NS}surface.legal_entity_detail"]`)
            .waitFor();
        await page
            .locator(`button[data-action-id="${NS}action.${action}"]`)
            .click();
        const entry = page.locator('form:has(input[name="taskToken"])').filter({
            has: page.locator('button[name="taskStage"][value="prepare"]'),
        });
        await entry.waitFor();
        for (const [label, value] of Object.entries(values))
            await entry.getByLabel(label, { exact: true }).fill(value);
        await entry.locator('button[name="taskStage"][value="prepare"]').click();
        // Review: the confirm button of the prepared task.
        const confirm = page.locator('form:has(input[name="preparedId"]) button[name="taskStage"][value="confirm"]');
        const failure = page.locator('[role="alert"][data-diagnostic-code]');
        await confirm.or(failure).first().waitFor();
        if (!(await confirm.count()))
            return ((await failure.first().getAttribute('data-diagnostic-code')) ??
                'prepare refused');
        await confirm.click();
        const result = page.locator('section[data-task-result][role="status"]');
        const refusal = failure;
        await result.or(refusal).first().waitFor();
        if (await result.count())
            return 'done';
        return (await refusal.first().getAttribute('data-diagnostic-code')) ?? '';
    }
    finally {
        page.off('response', record);
        console.log('Books task', action, 'POST instances', instances.join(','));
    }
}
