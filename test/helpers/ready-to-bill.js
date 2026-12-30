"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readyPages = readyPages;
/** BILL-AT-CAP-1: "Ready to bill" of the hires in rate-hires.ts, read and
 * pressed as a person does it. */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
const rate_hires_js_1 = require("./rate-hires.js");
const NS = 'northstar.app:';
function readyPages({ app, pool }, local) {
    const headers = { cookie: 'northstar-demo-actor=manager' };
    const listUrl = new URL('/', app.baseUrl);
    listUrl.searchParams.set('surface', `${NS}surface.${local}_list`);
    listUrl.searchParams.set(`${NS}parameter.${local}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
    const readyUrl = (page = 1) => {
        const url = new URL(listUrl);
        url.searchParams.set('ready', '1');
        url.searchParams.set('page', String(page));
        return url;
    };
    const read = async (url) => {
        const answer = await fetch(url, { headers });
        const html = await answer.text();
        strict_1.default.equal(answer.status, 200, (0, rate_hires_js_1.words)(html).slice(-1200));
        return html;
    };
    /** Every page, as a person goes through them. */
    const pages = async () => {
        const found = [];
        for (let page = 1;; page++) {
            const html = await read(readyUrl(page));
            found.push(html);
            if (!html.includes('Look at the next records'))
                return found;
        }
    };
    const section = (html, title) => new RegExp(`<section class="panel" aria-label="${title}">[\\s\\S]*?</section>`, 'u').exec(html)?.[0] ?? '';
    /** Where a record stands, and the row's words. */
    const rowOf = async (on) => {
        for (const [k, html] of (await pages()).entries())
            for (const title of [
                'Due now',
                'Held',
                'Not billed from here',
                'Not worked out here',
            ]) {
                const row = [...section(html, title).matchAll(/<tr>[\s\S]*?<\/tr>/gu)]
                    .map((m) => m[0])
                    .find((r) => r.includes(on.recordId));
                if (row)
                    return { title, says: (0, rate_hires_js_1.words)(row), html, page: k + 1 };
            }
        return null;
    };
    const press = async (picked, { again = false, key } = {}) => {
        const [html] = await pages();
        const answer = await fetch(readyUrl(), {
            method: 'POST',
            redirect: 'manual',
            headers: { ...headers, origin: readyUrl().origin },
            body: new URLSearchParams({
                billPress: again ? 'again' : 'pick',
                billKey: key ??
                    /name="billKey" value="([^"]+)"/u.exec(html)?.[1] ??
                    crypto.randomUUID(),
                ...Object.fromEntries(Object.entries(picked).map(([id, amount]) => ['bill_' + id, amount])),
            }),
        });
        const text = await answer.text();
        strict_1.default.equal(answer.status, 200, (0, rate_hires_js_1.words)(text).slice(-1200));
        return (0, rate_hires_js_1.words)(section(text, 'What was billed') || text);
    };
    /** The lines that stand: a draft made anew takes its old one off. */
    const standing = async (on) => {
        const { rows } = await pool.query('SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE released_at IS NULL');
        const live = new Set(rows.map((row) => row.line));
        return (await on.lines()).filter(({ line }) => live.has(line));
    };
    return {
        headers,
        listUrl,
        readyUrl,
        read,
        pages,
        section,
        rowOf,
        press,
        standing,
    };
}
