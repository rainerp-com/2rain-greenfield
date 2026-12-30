"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pageWords = void 0;
exports.lostPages = lostPages;
/**
 * LOST-UNIT-2: a record's own page and the presses on it, over HTTP as a
 * browser sends them, for one person or several at once.
 */
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const pageWords = (html) => html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ');
exports.pageWords = pageWords;
/** What a page's form sends along unseen. */
const hiddenIn = (html) => Object.fromEntries([...html.matchAll(/<input\b[^>]*type="hidden"[^>]*>/gu)].flatMap(([input]) => {
    const name = /\bname="([^"]*)"/u.exec(input)?.[1];
    const value = /\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '';
    return name ? [[name, value.replaceAll('&quot;', '"')]] : [];
}));
async function lostPages(w) {
    // The application opens on its own limit; the world told it another one.
    await w.backdate(7);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: w.world.compiledApplication,
        port: 0,
    });
    await w.backdate(90);
    const urlOf = (type, recordId) => {
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${type}_detail`);
        url.searchParams.set('record', recordId);
        url.searchParams.set(`${agent_world_js_1.NS}:parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
        return url;
    };
    const send = async (type, recordId, form, actor = 'manager') => {
        const url = urlOf(type, recordId);
        const answer = await fetch(url, {
            redirect: 'manual',
            headers: { cookie: `northstar-demo-actor=${actor}`, origin: url.origin },
            ...(form ? { method: 'POST', body: new URLSearchParams(form) } : {}),
        });
        const html = await answer.text();
        return {
            status: answer.status,
            html,
            said: (0, exports.pageWords)(html),
            /** The fields of its form, the grant of a confirmation among them. */
            form: hiddenIn(html),
        };
    };
    /** An action pressed on the record as it is, with what it asks. */
    const ask = async (type, recordId, action, given = {}, actor) => send(type, recordId, {
        operationId: `${agent_world_js_1.NS}:operation.${type}_action_${action}`,
        recordId,
        expectedRevision: String(await w.revision(type, recordId)),
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        ...given,
    }, actor);
    return {
        send,
        ask,
        /** The yes to a review: its own form, sent back. */
        yes: (type, recordId, review, actor) => send(type, recordId, review.form, actor),
        close: () => app.close(),
    };
}
