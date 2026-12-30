"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-342 (estimate 130 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const erp_process_js_1 = require("../helpers/erp-process.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
// TASKS-SURVIVE-2 (S2a accept, S2b issue): a confirmation page survives a
// second server and a restart. The order-entry fixture's in-process server
// is A (accept only: still issues process tokens, as after the first
// deploy); `issuer` is a separate Node process with issuing on (the second
// deploy); `other` is a separate accept-only process. A restart is SIGKILL
// and a fresh process. Every case asserts what the person sees and the row.
const ns = 'northstar.app';
const MANAGER = 'northstar-demo-actor=manager';
async function post(base, path, form, cookie) {
    const response = await fetch(new URL(path, base), {
        method: 'POST',
        headers: {
            'content-type': 'application/x-www-form-urlencoded',
            ...(cookie ? { cookie } : {}),
        },
        body: new URLSearchParams(form).toString(),
        redirect: 'manual',
    });
    return { status: response.status, html: await response.text() };
}
const decode = (value) => value
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&');
function form(html, button) {
    for (const match of html.matchAll(/<form[^>]*method="post"[^>]*action="([^"]*)"[^>]*>([\s\S]*?)<\/form>/gu)) {
        if (!new RegExp(`<button[^>]*>${button}</button>`, 'u').test(match[2]))
            continue;
        const fields = {};
        for (const input of match[2].matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu))
            fields[decode(input[1])] = decode(input[2]);
        return { action: decode(match[1]), fields };
    }
    strict_1.default.fail(`no form with a "${button}" button: ${html.slice(-1500)}`);
}
/** Every confirmation grant a page carries. */
const grantsOn = (html) => [...html.matchAll(/name="confirmationGrant" value="([^"]*)"/gu)].map((m) => decode(m[1]));
function said(html) {
    const alerts = [
        ...html.matchAll(/<(?:p|div|section)[^>]*role="(?:alert|status)"[^>]*>([\s\S]*?)<\/(?:p|div|section)>/gu),
    ]
        .map((m) => m[1]
        .replace(/<[^>]+>/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim())
        .filter(Boolean)
        .join(' | ');
    return (alerts ||
        html
            .replace(/<(style|script|head)[\s\S]*?<\/\1>/gu, ' ')
            .replace(/<[^>]+>/gu, ' ')
            .replace(/\s+/gu, ' ')
            .trim()
            .slice(0, 300));
}
function databaseUrl(pool) {
    const o = pool.options;
    return `postgresql://${o.user}@${o.host}:${String(o.port)}/${o.database}`;
}
async function partyRows(fixture) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = target.entities.find((value) => value.entityId === `${ns}:entity.party`);
    void fulfillment_js_1.fulfillmentColumn;
    return (await fixture.pool.query(`SELECT record_id::text, revision::text, archived_at::text AS archived
         FROM ${(0, fulfillment_js_1.fulfillmentTable)(entity)} WHERE tenant_id = $1 AND environment_id = $2`, [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
    ])).rows;
}
(0, node_test_1.default)('TASKS-SURVIVE-2: a confirmation page issued by one server is confirmed on another and after a restart, once; another person, record, revision or release is refused', { timeout: 1_500_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const url = databaseUrl(fixture.pool);
        const A = fixture.app.baseUrl;
        const processes = [];
        const start = async (setting) => {
            const started = await (0, erp_process_js_1.startErpProcess)(url, 'order-entry', setting);
            processes.push(started);
            return started;
        };
        try {
            let issuer = await start('issue');
            const other = await start('accept');
            const party = async (name) => (await fixture.create('party', { number: name.toUpperCase().replace(/\W/gu, '-'), name }, {}, false)).recordId;
            const partyPath = (recordId) => `/?surface=${encodeURIComponent(`${ns}:surface.party_detail`)}&record=${recordId}`;
            const row = async (recordId) => (await partyRows(fixture)).find((r) => r.record_id === recordId);
            const reviewArchive = async (base, recordId, cookie) => {
                const page = await (await fetch(new URL(partyPath(recordId), base), {
                    headers: cookie ? { cookie } : {},
                })).text();
                const archive = form(page, 'Archive');
                const review = await post(base, archive.action, archive.fields, cookie);
                strict_1.default.match(review.html, /<h1>Confirm Archive<\/h1>/u);
                return {
                    confirm: form(review.html, 'Confirm Archive'),
                    html: review.html,
                };
            };
            const storedGrant = (token) => (0, node_crypto_1.createHash)('sha256').update(token, 'utf8').digest();
            await t.test('a page drawn with issuing on carries only stored grants and is confirmed on another server, once', async () => {
                const across = await party('Across servers');
                const { confirm, html } = await reviewArchive(issuer.baseUrl, across);
                const grants = grantsOn(html);
                strict_1.default.ok(grants.length > 0);
                for (const grant of grants)
                    strict_1.default.match(grant, /^g2\.[A-Za-z0-9_-]{43}$/u, 'a rendered grant is not a stored grant');
                const onOther = await post(other.baseUrl, confirm.action, confirm.fields);
                strict_1.default.match(onOther.html, /Archive complete/u, 'a stored page was not confirmed on another server: ' +
                    said(onOther.html));
                strict_1.default.equal((await row(across)).revision, '2');
                t.diagnostic(`reviewed on the issuer, confirmed on another server: "${said(onOther.html)}"`);
            });
            await t.test('a page survives a restart of the server that drew it', async () => {
                const restart = await party('Across a restart');
                const { confirm } = await reviewArchive(issuer.baseUrl, restart);
                await issuer.kill();
                issuer = await start('issue');
                const after = await post(issuer.baseUrl, confirm.action, confirm.fields);
                strict_1.default.match(after.html, /Archive complete/u, 'a stored page did not survive a restart: ' + said(after.html));
                strict_1.default.equal((await row(restart)).revision, '2');
            });
            await t.test('a second press after a lost reply is answered from the receipt on any server and writes nothing twice', async () => {
                const lost = await party('Answer lost');
                const { confirm } = await reviewArchive(issuer.baseUrl, lost);
                const first = await post(other.baseUrl, confirm.action, confirm.fields);
                strict_1.default.match(first.html, /Archive complete/u, 'a stored page was not confirmed on another server: ' +
                    said(first.html));
                // The answer was lost; the person presses again, on whichever
                // server the request reaches, including after a restart.
                for (const base of [A, other.baseUrl]) {
                    const again = await post(base, confirm.action, confirm.fields);
                    strict_1.default.match(again.html, /Archive complete/u, 'a second press was not answered from the receipt: ' +
                        said(again.html));
                }
                await issuer.kill();
                issuer = await start('issue');
                const afterRestart = await post(issuer.baseUrl, confirm.action, confirm.fields);
                strict_1.default.match(afterRestart.html, /Archive complete/u, 'a second press was not answered from the receipt: ' +
                    said(afterRestart.html));
                const stored = await row(lost);
                strict_1.default.equal(stored.revision, '2', 'the archive was written twice');
                strict_1.default.ok(stored.archived);
                const receipts = await fixture.pool.query(`SELECT count(*)::int AS n FROM platform.semantic_operation_receipts
                WHERE idempotency_key = $1::uuid`, [confirm.fields.idempotencyKey]);
                strict_1.default.equal(receipts.rows[0].n, 1);
            });
            await t.test('another person, another record, another revision or a moved release is refused; nothing is written', async () => {
                const target = await party('Foreign confirm');
                const decoy = await party('Foreign decoy');
                const { confirm } = await reviewArchive(issuer.baseUrl, target);
                const foreign = await post(other.baseUrl, confirm.action, confirm.fields, MANAGER);
                strict_1.default.doesNotMatch(foreign.html, /Archive complete/u);
                t.diagnostic(`another person: HTTP ${String(foreign.status)} "${said(foreign.html)}"`);
                const otherRecord = await post(other.baseUrl, confirm.action, {
                    ...confirm.fields,
                    recordId: decoy,
                });
                strict_1.default.doesNotMatch(otherRecord.html, /Archive complete/u);
                const otherRevision = await post(other.baseUrl, confirm.action, {
                    ...confirm.fields,
                    expectedRevision: '2',
                });
                strict_1.default.doesNotMatch(otherRevision.html, /Archive complete/u);
                // The release the page was drawn under is not the serving one.
                const token = confirm.fields.confirmationGrant;
                await fixture.pool.query('UPDATE platform.confirmation_grants SET fence = fence - 1 WHERE token_digest = $1', [storedGrant(token)]);
                const moved = await post(other.baseUrl, confirm.action, confirm.fields);
                strict_1.default.doesNotMatch(moved.html, /Archive complete/u);
                strict_1.default.equal((await row(target)).revision, '1');
                strict_1.default.equal((await row(decoy)).revision, '1');
                await fixture.pool.query('UPDATE platform.confirmation_grants SET fence = fence + 1 WHERE token_digest = $1', [storedGrant(token)]);
                // The person who reviewed it still confirms it.
                const own = await post(other.baseUrl, confirm.action, confirm.fields);
                strict_1.default.match(own.html, /Archive complete/u, 'the reviewer could not confirm their own page: ' +
                    said(own.html));
                strict_1.default.equal((await row(target)).revision, '2');
            });
            await t.test('an expired page is refused, writes nothing, and the record still offers the review', async () => {
                const late = await party('Expired review');
                const { confirm } = await reviewArchive(issuer.baseUrl, late);
                await fixture.pool.query("UPDATE platform.confirmation_grants SET expires_at = clock_timestamp() - interval '1 second' WHERE token_digest = $1", [storedGrant(confirm.fields.confirmationGrant)]);
                const expired = await post(other.baseUrl, confirm.action, confirm.fields);
                strict_1.default.doesNotMatch(expired.html, /Archive complete/u);
                t.diagnostic(`expired: HTTP ${String(expired.status)} "${said(expired.html)}"`);
                strict_1.default.equal((await row(late)).revision, '1');
                const again = await reviewArchive(issuer.baseUrl, late);
                const done = await post(other.baseUrl, again.confirm.action, again.confirm.fields);
                strict_1.default.match(done.html, /Archive complete/u, 'a fresh review was not confirmed on another server: ' +
                    said(done.html));
            });
            await t.test('mixed servers: a stored grant is accepted by an accept-only server; an accept-only server still confirms its own page', async () => {
                const own = await party('Accept-only page');
                const { confirm, html } = await reviewArchive(A, own);
                for (const grant of grantsOn(html))
                    strict_1.default.doesNotMatch(grant, /^g2\./u, 'an accept-only server issued a stored grant');
                const onA = await post(A, confirm.action, confirm.fields);
                strict_1.default.match(onA.html, /Archive complete/u);
                const stored = await party('Issued, confirmed on accept-only');
                const issued = await reviewArchive(issuer.baseUrl, stored);
                const onAcceptOnly = await post(A, issued.confirm.action, issued.confirm.fields);
                strict_1.default.match(onAcceptOnly.html, /Archive complete/u, 'an accept-only server refused a stored page: ' +
                    said(onAcceptOnly.html));
                strict_1.default.equal((await row(own)).revision, '2');
                strict_1.default.equal((await row(stored)).revision, '2');
            });
        }
        finally {
            await Promise.all(processes.map((p) => p.kill()));
        }
    });
});
