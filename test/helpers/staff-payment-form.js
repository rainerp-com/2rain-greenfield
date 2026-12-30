"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EXPIRED_REVIEW = void 0;
exports.enterStaffPayment = enterStaffPayment;
exports.checkStaffPostingReview = checkStaffPostingReview;
exports.retryStaffIssue = retryStaffIssue;
exports.checkStaffVoidReview = checkStaffVoidReview;
exports.checkOpenBalances = checkOpenBalances;
exports.paymentReleasePage = paymentReleasePage;
exports.releaseOnStaffPaymentPage = releaseOnStaffPaymentPage;
exports.issueOnStaffTargetPage = issueOnStaffTargetPage;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
/**
 * TASKS-SURVIVE-1: a confirmation drawn by another pilot (or before a
 * restart) is answered "This review has expired" with Review again; it
 * writes nothing (was OPERATION_CONFIRMATION_REQUIRED).
 */
exports.EXPIRED_REVIEW = 'data-diagnostic-code="OPERATION_REVIEW_EXPIRED"';
// Exercise the signed-in HTTP path. Chromium parses the server's form and
// serializes its successful controls, without running the page's scripts.
// The existing session transport performs both requests. No authority is added.
async function enterStaffPayment(f, visit, type, values, party) {
    const started = performance.now();
    const ns = 'northstar.app:';
    const scope = ns + 'parameter.' + type + '_get_legal_entity_scope';
    const surface = ns + 'surface.' + type + '_form';
    const opened = await visit('/?' + new URLSearchParams({ surface, [scope]: f.company }));
    strict_1.default.equal(opened.status, 200, 'payment form unavailable');
    const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
    try {
        const page = await browser.newPage({ javaScriptEnabled: false });
        page.setDefaultTimeout(10_000);
        await page.route('**/*', (route) => route.abort());
        await page.setContent(opened.html);
        const form = page.locator('form#surface-record-form[method="post"]');
        strict_1.default.equal(await form.count(), 1, 'expected one payment entry form');
        const action = await form.getAttribute('action');
        strict_1.default.ok(action && action.startsWith('/?'), 'missing payment form action');
        const query = new URLSearchParams(action.slice(2));
        strict_1.default.equal(query.get('surface'), surface);
        strict_1.default.equal(query.get(scope), f.company);
        for (const [key, value] of Object.entries(values)) {
            const control = form.locator(`[name="value:${ns}field.${type}_${key}"]`);
            strict_1.default.equal(await control.count(), 1, 'missing payment control ' + key);
            if (await control.evaluate((element) => element instanceof HTMLSelectElement))
                await control.selectOption({ value });
            else
                await control.fill(value);
        }
        const relation = 'relation:' + ns + 'relation.' + type + '_' + party.relation;
        const picker = form.locator(`select[name="${relation}"]`);
        strict_1.default.equal(await picker.locator(`option[value="${party.recordId}"]`).count(), 1, 'the payment form did not offer the selected party');
        await picker.selectOption(party.recordId);
        const inputs = await controls(form);
        for (const [key, expected] of Object.entries(values))
            strict_1.default.deepEqual(inputs.getAll('value:' + ns + 'field.' + type + '_' + key), [expected], 'wrong submitted payment field ' + key);
        strict_1.default.deepEqual(inputs.getAll(relation), [party.recordId], 'wrong submitted party');
        strict_1.default.equal(inputs.get('operationId'), ns + 'operation.' + type + '_create');
        strict_1.default.ok(inputs.get('_csrf') && inputs.get('idempotencyKey'), 'missing payment form controls');
        const id = inputs.get('recordId');
        strict_1.default.ok(id, 'missing new payment record id');
        const saved = await visit(action, inputs);
        strict_1.default.equal(saved.status, 200, 'payment entry refused');
        strict_1.default.ok(!saved.html.includes('data-diagnostic-code="OPERATION_'), 'payment entry returned a diagnostic');
        console.log(JSON.stringify({
            partyRelation: party.relation,
            paymentFormThroughSaveMs: Math.round(performance.now() - started),
        }));
        return id;
    }
    finally {
        await browser.close();
    }
}
async function controls(form) {
    return new URLSearchParams(await form.evaluate((element) => {
        if (!(element instanceof HTMLFormElement) || !element.checkValidity())
            throw new Error('the form inputs did not pass form validation');
        return Array.from(new FormData(element), ([key, value]) => [key, String(value)]);
    }));
}
// The signed-in transport submits the actual issue or void form. The separate
// confirmation waits until the caller has checked that review wrote nothing.
async function checkStaffPostingReview(f, visit, type, record, revision, review) {
    const ns = 'northstar.app:';
    const scope = ns + 'parameter.' + type + '_get_legal_entity_scope';
    const surface = ns + 'surface.' + type + '_detail';
    const command = review === 'void' ? 'void' : 'issue';
    const operation = ns + 'operation.' + type + '_action_' + command;
    const opened = await visit('/?' + new URLSearchParams({ surface, record, [scope]: f.company }));
    strict_1.default.equal(opened.status, 200, type + ' detail unavailable');
    const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
    try {
        const page = await browser.newPage({ javaScriptEnabled: false });
        await page.route('**/*', (route) => route.abort());
        page.setDefaultTimeout(10_000);
        await page.setContent(opened.html);
        const control = page.locator('form[method="post"]').filter({
            has: page.locator(`input[name="operationId"][value="${operation}"]`),
        });
        strict_1.default.equal(await control.count(), 1, type + ' ' + command + ' control unavailable');
        strict_1.default.equal(await control.locator('button[type="submit"]:enabled').count(), 1);
        const action = await control.getAttribute('action');
        strict_1.default.ok(action && action.startsWith('/?'), 'missing ' + command + ' action');
        const params = new URLSearchParams(action.slice(2));
        strict_1.default.equal(params.get('surface'), surface);
        strict_1.default.equal(params.get('record'), record);
        strict_1.default.equal(params.get(scope), f.company);
        const request = await controls(control);
        strict_1.default.deepEqual(request.getAll('recordId'), [record]);
        strict_1.default.deepEqual(request.getAll('expectedRevision'), [String(revision)]);
        strict_1.default.deepEqual(request.getAll('operationId'), [operation]);
        strict_1.default.ok(request.get('_csrf') && request.get('idempotencyKey'));
        strict_1.default.ok(!request.has('confirmationGrant'));
        let offered = await visit(action, request);
        strict_1.default.equal(offered.status, 200, type + ' ' + command + ' preview refused');
        if (review === 'void') {
            // MONEY-ASKS-1: a void asks why before it is reviewed.
            await page.setContent(offered.html);
            const question = page.locator('main[data-void-question] form');
            strict_1.default.equal(await question.count(), 1);
            strict_1.default.equal(await page.locator('input[name="confirmationGrant"]').count(), 0);
            await question
                .locator('input[name="voidReason"]')
                .fill('Entered by mistake');
            // Asked only where its lines would become due again.
            const again = question.locator('input[name="voidAgain"][value="bill"]');
            if (await again.count())
                await again.check();
            offered = await visit(action, await controls(question));
            strict_1.default.equal(offered.status, 200, type + ' void answer refused');
        }
        else {
            // CREDIT-FREES-1: a credit of all of a billed line asks whether it is
            // billed again. These cases leave it billed, as before the question.
            await page.setContent(offered.html);
            const question = page.locator('main[data-void-question] form');
            if (await question.count()) {
                strict_1.default.equal(await page.locator('input[name="confirmationGrant"]').count(), 0);
                await question.locator('input[value="notBilled"]').check();
                offered = await visit(action, await controls(question));
                strict_1.default.equal(offered.status, 200, type + ' answer refused');
            }
        }
        await page.setContent(offered.html);
        const preview = page.locator('main[data-confirmation-step="preview"]');
        strict_1.default.equal(await preview.count(), 1);
        if (typeof review === 'function') {
            const paragraphs = (await preview
                .locator('p:not([role="alert"]):not(.eyebrow)')
                .allTextContents()).filter((text) => text !== 'Check the details, then confirm.');
            review({
                summary: paragraphs[0] ?? '',
                rows: await preview
                    .locator('tbody tr')
                    .evaluateAll((rows) => rows.map((row) => Array.from(row.querySelectorAll('td'), (cell) => cell.textContent ?? ''))),
            });
        }
        else if (review !== 'void') {
            strict_1.default.equal(await preview.getByText(review.summary, { exact: true }).count(), 1);
            strict_1.default.deepEqual(await preview
                .locator('tbody tr')
                .evaluateAll((rows) => rows.map((row) => Array.from(row.querySelectorAll('td'), (cell) => cell.textContent))), review.rows);
        }
        const form = preview.locator('form[method="post"]');
        strict_1.default.equal(await form.count(), 1);
        strict_1.default.equal(await form.getAttribute('action'), action);
        strict_1.default.equal(await form.locator('button[type="submit"]:enabled').count(), 1);
        const confirm = await controls(form);
        for (const name of ['operationId', 'recordId', 'idempotencyKey'])
            strict_1.default.ok(confirm.getAll(name).length === 1 &&
                confirm.get(name) === request.get(name), 'changed confirmation ' + name);
        strict_1.default.ok(confirm.get('_csrf') && confirm.get('confirmationGrant'), 'missing confirmation controls');
        if (review === 'void') {
            strict_1.default.deepEqual(confirm.getAll('expectedRevision'), [String(revision)]);
            // An ordinary void binds the revision carried by the form. Change only
            // that control and submit on the signing pilot before the real request.
            const altered = new URLSearchParams(confirm);
            altered.set('expectedRevision', String(revision - 1));
            strict_1.default.notEqual((await visit(action)).instance, offered.instance);
            const refused = await visit(action, altered);
            strict_1.default.equal(refused.instance, offered.instance);
            strict_1.default.equal(refused.status, 422);
            strict_1.default.match(refused.html, /data-diagnostic-code="OPERATION_CONFIRMATION_STALE"/u);
        }
        return async () => {
            // The test proxy alternates two pilots. Return to the one that signed
            // this preview before posting its unmodified form.
            const other = await visit(action);
            strict_1.default.notEqual(other.instance, offered.instance);
            strict_1.default.equal(other.status, 200);
            const submit = async () => {
                const response = await visit(action, confirm);
                strict_1.default.equal(response.instance, offered.instance);
                strict_1.default.equal(response.status, 200, command + ' refused');
                strict_1.default.ok(response.html.includes('role="status" data-operation-intent="command" data-trust-linked="true"'), 'no linked command receipt for ' + command);
                strict_1.default.ok(response.html.includes(`data-data-state="exact" data-record-id="${record}"`) ||
                    response.html.includes(`class="record-technical" data-record-id="${record}"`), 'the confirmed ' + command + ' did not return the payment detail');
                return response.status;
            };
            const status = await submit();
            return {
                requestKey: confirm.get('idempotencyKey'),
                async retry() {
                    if (review === 'void') {
                        const other = await visit(action);
                        strict_1.default.notEqual(other.instance, offered.instance);
                        strict_1.default.equal(other.status, 200);
                    }
                    else {
                        const refused = await visit(action, confirm);
                        strict_1.default.notEqual(refused.instance, offered.instance);
                        // TASKS-SURVIVE-1: another pilot answers that the review
                        // expired (Review again), and writes nothing.
                        strict_1.default.ok(refused.html.includes(exports.EXPIRED_REVIEW), 'a second pilot accepted the confirmation');
                    }
                    strict_1.default.equal(await submit(), status, 'the signing pilot did not replay the ' + command);
                },
            };
        };
    }
    finally {
        await browser.close();
    }
}
// Match the approval consumed by this form, then verify a retry keeps
// the same invocation. Callers compare the document and its ledger as well.
async function retryStaffIssue(session, operation, submitted) {
    const { pool, tenantId, environmentId } = session;
    const approval = async () => (await pool.query(`SELECT grant_id, invocation_id, consumed_xact::text AS consumed
     FROM platform.open_item_approval_grants
     WHERE tenant_id=$1 AND environment_id=$2 AND operation_id=$3 AND request_key=$4
     AND principal_id=$5`, [
        tenantId,
        environmentId,
        operation,
        submitted.requestKey,
        session.actor.principalId,
    ])).rows;
    const accepted = await approval();
    strict_1.default.equal(accepted.length, 1);
    strict_1.default.ok(accepted[0].invocation_id && accepted[0].consumed);
    await submitted.retry();
    strict_1.default.deepEqual(await approval(), accepted, 'retry changed the accepted approval');
}
// Use the same published void flow for outgoing payments and customer refunds.
// Defer confirmation so each caller can verify its own balances before posting.
async function checkStaffVoidReview(f, session, type, record, revision) {
    const confirm = await checkStaffPostingReview(f, session.visit, type, record, revision, 'void');
    const { pool, tenantId, environmentId } = session;
    return async () => {
        const voided = await confirm();
        const receipts = async () => (await pool.query(`SELECT invocation_id::text FROM platform.semantic_operation_receipts
       WHERE tenant_id=$1 AND environment_id=$2 AND action_id=$3 AND idempotency_key=$4
         AND mutation_result->>'recordId'=$5`, [
            tenantId,
            environmentId,
            'northstar.app:operation.' + type + '_action_void',
            voided.requestKey,
            record,
        ])).rows;
        const firstReceipt = await receipts();
        strict_1.default.equal(firstReceipt.length, 1, 'missing accepted void receipt');
        strict_1.default.ok(firstReceipt[0].invocation_id);
        return {
            async retry() {
                await voided.retry();
                strict_1.default.deepEqual(await receipts(), firstReceipt, 'retry changed the accepted void receipt');
            },
        };
    };
}
// Follow the actual offer. A saved link must stop working after settlement.
async function checkOpenBalances(f, visit, type, record, paymentNumber, allocation, targetType, target, number, amount, matching, 
/** Applications the payment shows after this one (the same document may repeat). */
appliedLines = 1) {
    const ns = 'northstar.app:';
    const scope = ns + 'parameter.' + type + '_get_legal_entity_scope';
    const path = '/?' +
        new URLSearchParams({
            surface: ns + 'surface.' + type + '_detail',
            record,
            [scope]: f.company,
        });
    const opened = await visit(path);
    strict_1.default.equal(opened.status, 200);
    const links = [
        ...opened.html.matchAll(/<a href="([^"]+)">Show open balances<\/a>/gu),
    ];
    strict_1.default.equal(links.length, 1, 'missing open balances link on ' + type);
    const href = links[0][1].replaceAll('&amp;', '&');
    strict_1.default.equal(href, path + '&openBalances=1');
    const shown = await visit(href);
    strict_1.default.equal(shown.status, 200);
    const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
    try {
        const page = await browser.newPage({ javaScriptEnabled: false });
        await page.route('**/*', (route) => route.abort());
        page.setDefaultTimeout(10000);
        await page.setContent(shown.html);
        const form = page
            .getByRole('region', { name: 'Open balances' })
            .locator('form[method="post"]');
        strict_1.default.equal(await form.count(), 1);
        strict_1.default.equal(await form.getAttribute('action'), href);
        const choice = form.getByRole('combobox', { name: 'Document' });
        const options = choice.locator('option:not([value=""])');
        strict_1.default.equal(await options.count(), 1);
        strict_1.default.equal(await options.getAttribute('value'), target);
        const reference = await options.innerText();
        const due = matching?.balance ?? amount;
        strict_1.default.ok(reference.includes(number + ' · CAD '), 'wrong document for ' + type);
        strict_1.default.ok(reference.endsWith(' · CAD ' + due) ||
            reference.endsWith(' · CAD ' + due + '.00'), 'wrong balance for ' + type);
        await choice.selectOption(target);
        await form.getByLabel('Amount to apply (CAD)').fill(amount);
        strict_1.default.equal(await form.getByRole('button', { name: 'Review payment' }).count(), 1);
        const review = await controls(form);
        strict_1.default.ok(review.get('_csrf'));
        const applyId = ns + 'operation.' + allocation + '_create';
        strict_1.default.deepEqual(review.getAll('operationId'), [applyId]);
        strict_1.default.equal(review.get('paymentAction'), 'review');
        strict_1.default.equal(review.get('balanceTarget'), target);
        strict_1.default.equal(review.get('balanceAmount'), amount);
        strict_1.default.ok(!review.has('confirmationGrant'));
        const refuse = async (fields, change, value, reason) => {
            const altered = new URLSearchParams(fields);
            altered.set(change, value);
            const result = await visit(href, altered);
            strict_1.default.equal(result.status, 422, change + ' was not refused');
            strict_1.default.ok(result.html.includes('data-diagnostic-code="' + reason + '"'), change + ' refusal');
            return result.instance;
        };
        // A published apply ID is usable only on its bound payment surface.
        const other = '/?' +
            new URLSearchParams({
                surface: ns + 'surface.' + targetType + '_detail',
                record: target,
                [ns + 'parameter.' + targetType + '_get_legal_entity_scope']: f.company,
            });
        const document = await visit(other);
        strict_1.default.equal(document.status, 200);
        strict_1.default.ok(document.html.includes(number));
        const unbound = await visit(other, review);
        strict_1.default.equal(unbound.status, 422);
        strict_1.default.ok(unbound.html.includes('data-diagnostic-code="OPERATION_UNSUPPORTED"'));
        const bare = new URLSearchParams(review);
        bare.delete('paymentAction');
        strict_1.default.ok((await visit(href, bare)).html.includes('data-diagnostic-code="OPERATION_UNSUPPORTED"'));
        await refuse(review, 'operationId', ns + 'operation.' + type + '_action_issue', 'OPERATION_UNSUPPORTED');
        await refuse(review, 'balanceAmount', '999', 'OPERATION_INPUT_INVALID');
        await refuse(review, 'balanceTarget', record, 'OPERATION_INPUT_INVALID');
        if (matching) {
            await refuse(review, 'balanceTarget', matching.otherPartyDocument, 'OPERATION_INPUT_INVALID');
            await refuse(review, 'balanceAmount', matching.overPayment, 'OPERATION_INPUT_INVALID');
        }
        const preview = await visit(href, review);
        strict_1.default.equal(preview.status, 200, 'could not review the payment');
        await page.setContent(preview.html);
        const card = page.locator('main[data-confirmation-step="preview"]');
        strict_1.default.equal(await card.count(), 1);
        strict_1.default.equal(await card
            .getByText('Apply CAD ' +
            amount +
            ' from ' +
            paymentNumber +
            ' to ' +
            // The name may state an amount itself; the balance comes last.
            reference.slice(0, reference.lastIndexOf(' · CAD ')) +
            '?', { exact: true })
            .count(), 1);
        if (matching) {
            const values = await card.locator('table tbody td').allTextContents();
            strict_1.default.deepEqual(values, [
                'CAD ' + amount,
                'CAD ' + due,
                'CAD ' + amount,
            ]);
        }
        const confirm = card.locator('form[method="post"]');
        strict_1.default.equal(await confirm.getAttribute('action'), href);
        strict_1.default.equal(await confirm
            .getByRole('button', { name: 'Confirm payment application' })
            .count(), 1);
        const accepted = await controls(confirm);
        strict_1.default.equal(accepted.get('balanceTarget'), target);
        strict_1.default.equal(accepted.get('balanceAmount'), amount);
        strict_1.default.deepEqual(accepted.getAll('operationId'), [applyId]);
        strict_1.default.equal(accepted.get('paymentAction'), 'apply');
        const applicationId = accepted.get('applicationId');
        strict_1.default.ok(applicationId &&
            accepted.get('_csrf') &&
            accepted.get('confirmationGrant'));
        const onSigner = async () => {
            const other = await visit(href);
            strict_1.default.equal(other.status, 200);
            strict_1.default.notEqual(other.instance, preview.instance);
            return other;
        };
        for (const [key, value] of [
            ['balanceAmount', '1'],
            ['balanceTarget', record],
            ['applicationId', record],
        ]) {
            await onSigner();
            strict_1.default.equal(await refuse(accepted, key, value, 'OPERATION_CONFIRMATION_STALE'), preview.instance);
        }
        const submit = async () => {
            const result = await visit(href, accepted);
            strict_1.default.equal(result.instance, preview.instance);
            strict_1.default.equal(result.status, 303, 'application was not accepted');
        };
        return {
            applicationId,
            async confirm() {
                await onSigner();
                await submit();
                return {
                    requestKey: applicationId,
                    async retry() {
                        const settled = await onSigner();
                        strict_1.default.ok(settled.html.includes('data-surface-id="' + ns + 'surface.' + type + '_detail"'));
                        strict_1.default.ok(settled.html.includes(paymentNumber));
                        strict_1.default.doesNotMatch(settled.html, /aria-label="Open balances"|Show open balances/u);
                        const details = [
                            ...settled.html.matchAll(/<a href="([^"]+)">Show applied amounts<\/a>/gu),
                        ];
                        strict_1.default.equal(details.length, 1);
                        const link = details[0][1].replaceAll('&amp;', '&');
                        strict_1.default.equal(link, path + '&openBalances=applied');
                        const applied = await visit(link);
                        strict_1.default.equal(applied.status, 200);
                        const section = applied.html.match(/<section aria-label="Applied amounts">([\s\S]*?)<\/section>/u)?.[1];
                        strict_1.default.ok(section, 'missing applied amounts for ' + type);
                        strict_1.default.ok(section.includes('<td>' + number + '</td>'));
                        strict_1.default.ok(section.includes('<td>CAD ' + amount + '</td>') ||
                            section.includes('<td>CAD ' + amount + '.00</td>'));
                        strict_1.default.equal(section.match(/<tr><td>/gu)?.length, appliedLines);
                        await onSigner();
                        await submit();
                    },
                };
            },
        };
    }
    finally {
        await browser.close();
    }
}
// Both signed-in journeys use the same published payment page and separate
// confirmation. The database read is for assertions only.
function paymentReleasePage(f, session, paymentType, paymentId, allocation, shown = 'applied') {
    const ns = 'northstar.app:';
    const applyId = ns + 'operation.' + allocation + '_create';
    const unapplyId = ns + 'operation.' + allocation + '_archive';
    const paymentPage = '/?' +
        new URLSearchParams({
            surface: ns + 'surface.' + paymentType + '_detail',
            record: paymentId,
            [ns + 'parameter.' + paymentType + '_get_legal_entity_scope']: f.company,
        });
    const appliedPage = paymentPage + '&openBalances=' + shown;
    const unescape = (value) => value.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
    const forms = (html) => [
        ...html.matchAll(/<form method="post" action="([^"]+)">([\s\S]*?)<\/form>/gu),
    ].map(([, action, body]) => ({
        action: unescape(action),
        fields: new URLSearchParams([
            ...body.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
        ].map(([, name, value]) => [unescape(name), unescape(value)])),
    }));
    const diagnostic = (html) => html.match(/data-diagnostic-code="([^"]+)"/u)?.[1];
    const approvals = async () => (await f.pool.query(`SELECT grant_id, request_key, invocation_id, consumed_xact::text AS consumed
             FROM platform.open_item_approval_grants
            WHERE tenant_id=$1 AND environment_id=$2 AND operation_id=$3
              AND principal_id=$4`, [
        f.realm.tenantId,
        f.realm.environmentId,
        unapplyId,
        session.actor.principalId,
    ])).rows;
    const sendOn = (instance) => {
        // Each listener signs with its own key; send every confirmation to the
        // listener that issued it.
        const onSigner = async () => {
            for (let tries = 0; tries < 2; tries++)
                if ((await session.visit(paymentPage)).instance !== instance)
                    return;
            strict_1.default.fail('the session did not alternate between both listeners');
        };
        const send = async (fields) => {
            await onSigner();
            const result = await session.visit(appliedPage, fields);
            strict_1.default.equal(result.instance, instance);
            return result;
        };
        return send;
    };
    return {
        applyId,
        paymentPage,
        appliedPage,
        forms,
        diagnostic,
        releaseApprovals: approvals,
        sendOn,
    };
}
/**
 * SIGNED-SETTLEMENT-COMPLETE-1: release one shown application from the
 * payment's applied amounts through the same review and confirmation as
 * every other journey. `unchanged` runs after each refusal and the review;
 * the caller checks the released state after `confirm` and `replay`.
 */
async function releaseOnStaffPaymentPage(f, session, paymentType, paymentId, allocation, expected) {
    const page = paymentReleasePage(f, session, paymentType, paymentId, allocation, expected.held ? 'held' : 'applied');
    const { appliedPage, forms, diagnostic, releaseApprovals, sendOn } = page;
    const { applicationId, revision, unchanged } = expected;
    strict_1.default.deepEqual(await releaseApprovals(), []);
    const shown = await session.visit(appliedPage);
    strict_1.default.equal(shown.status, 200);
    const section = shown.html.match(expected.held
        ? /<section aria-label="Held amounts">([\s\S]*?)<\/section>/u
        : /<section aria-label="Applied amounts">([\s\S]*?)<\/section>/u)?.[1];
    strict_1.default.ok(section, 'missing applied amounts on ' + paymentType);
    const offered = forms(section).filter((form) => form.fields.get('applicationId') === applicationId);
    strict_1.default.equal(offered.length, 1, 'no release offered for the application');
    const release = offered[0];
    strict_1.default.equal(release.action, appliedPage);
    strict_1.default.deepEqual([...release.fields.entries()].filter(([name]) => name !== '_csrf'), [
        ['operationId', page.applyId],
        ['paymentAction', 'unapplyReview'],
        ['expectedRevision', String(revision)],
        ['applicationId', applicationId],
    ]);
    const stale = new URLSearchParams(release.fields);
    stale.set('expectedRevision', String(revision - 1));
    const refused = await session.visit(appliedPage, stale);
    strict_1.default.equal(refused.status, 422);
    strict_1.default.equal(diagnostic(refused.html), 'OPERATION_CONFIRMATION_STALE');
    await unchanged();
    const reviewed = await session.visit(appliedPage, release.fields);
    strict_1.default.equal(reviewed.status, 200, 'could not review the release');
    strict_1.default.match(reviewed.html, expected.summary, 'the release review did not name the amount and documents');
    await unchanged();
    const [confirm, ...extra] = forms(reviewed.html);
    strict_1.default.ok(confirm && !extra.length);
    strict_1.default.equal(confirm.fields.get('paymentAction'), 'unapply');
    strict_1.default.equal(confirm.fields.get('applicationId'), applicationId);
    strict_1.default.ok(confirm.fields.get('confirmationGrant'));
    strict_1.default.deepEqual(await releaseApprovals(), [], 'review recorded approval');
    const send = sendOn(reviewed.instance);
    const tampered = new URLSearchParams(confirm.fields);
    tampered.set('applicationId', (0, node_crypto_1.randomUUID)());
    const forged = await send(tampered);
    strict_1.default.equal(forged.status, 422);
    strict_1.default.equal(diagnostic(forged.html), 'OPERATION_CONFIRMATION_STALE');
    await unchanged();
    // The other listener cannot verify this confirmation.
    const elsewhere = await session.visit(appliedPage, confirm.fields);
    strict_1.default.notEqual(elsewhere.instance, reviewed.instance);
    strict_1.default.notEqual(elsewhere.status, 303, 'another server accepted a release');
    await unchanged();
    const accepted = await send(confirm.fields);
    strict_1.default.equal(accepted.status, 303, 'the release was not accepted');
    const consumed = await releaseApprovals();
    strict_1.default.equal(consumed.length, 1, 'expected one consumed release approval');
    strict_1.default.equal(consumed[0].request_key, consumed[0].grant_id);
    strict_1.default.ok(consumed[0].invocation_id && consumed[0].consumed);
    return {
        requestKey: String(consumed[0].request_key),
        async replay() {
            const again = await send(confirm.fields);
            strict_1.default.equal(again.status, 303, 'the release replay was refused');
            strict_1.default.deepEqual(await releaseApprovals(), consumed, 'the replay changed the approval');
            const review = await session.visit(appliedPage, release.fields);
            strict_1.default.equal(review.status, 422);
            strict_1.default.equal(diagnostic(review.html), 'OPERATION_CONFIRMATION_STALE');
        },
    };
}
/**
 * SIGNED-SETTLEMENT-COMPLETE-1: issue a target document (a refund) paid from
 * one chosen credit on its signed-in detail page: choose the credit, review,
 * confirm on the signing server. `retry` shows the other server refuses the
 * same confirmation and the signing server returns the accepted result.
 * The review summary is the caller's to check; nothing is written before
 * confirmation (the caller checks with `unchanged`).
 */
async function issueOnStaffTargetPage(f, session, type, draft, source, expected) {
    const { visit, handle } = session;
    const ns = 'northstar.app:';
    const operationId = ns + 'operation.' + type + '_action_issue';
    const detail = '/?' +
        new URLSearchParams({
            surface: ns + 'surface.' + type + '_detail',
            record: draft.id,
            [ns + 'parameter.' + type + '_get_legal_entity_scope']: f.company,
        });
    const post = (fields) => visit(detail, new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        operationId,
        recordId: draft.id,
        expectedRevision: String(draft.revision),
        ...fields,
    }));
    const hidden = (html, name) => new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
    const key = (0, node_crypto_1.randomUUID)();
    const choice = await post({ idempotencyKey: key });
    strict_1.default.equal(choice.status, 200, 'no credit choice for ' + type);
    strict_1.default.ok(choice.html.includes('data-confirmation-step="choose-source"'));
    strict_1.default.ok(choice.html.includes(`name="targetIssueSource" value="${source}"`), 'the chosen credit was not offered');
    strict_1.default.ok(!choice.html.includes('confirmationGrant'));
    await expected.unchanged();
    const reviewed = await post({
        idempotencyKey: key,
        targetIssueSource: source,
    });
    strict_1.default.equal(reviewed.status, 200, 'could not review ' + type);
    strict_1.default.ok(reviewed.html.includes('data-confirmation-step="preview"'));
    strict_1.default.ok(reviewed.html.includes(expected.summary), 'the review did not name the credit and its balances');
    strict_1.default.equal(hidden(reviewed.html, 'targetIssueSource'), source);
    const confirmationGrant = hidden(reviewed.html, 'confirmationGrant');
    const idempotencyKey = hidden(reviewed.html, 'idempotencyKey');
    strict_1.default.ok(confirmationGrant && idempotencyKey === key);
    await expected.unchanged();
    const confirm = () => post({ confirmationGrant, idempotencyKey, targetIssueSource: source });
    const between = await visit(detail);
    strict_1.default.notEqual(between.instance, reviewed.instance);
    const confirmed = await confirm();
    strict_1.default.equal(confirmed.instance, reviewed.instance);
    strict_1.default.ok(confirmed.status >= 200 && confirmed.status < 400, type + ' confirmation refused');
    strict_1.default.doesNotMatch(confirmed.html, /data-diagnostic-code="OPERATION_/u);
    return {
        requestKey: key,
        async retry() {
            const other = await confirm();
            strict_1.default.notEqual(other.instance, reviewed.instance);
            strict_1.default.ok(other.html.includes(exports.EXPIRED_REVIEW), 'another server accepted the confirmation');
            const again = await confirm();
            strict_1.default.equal(again.instance, reviewed.instance);
            strict_1.default.equal(again.status, confirmed.status, 'the retry was refused');
        },
    };
}
