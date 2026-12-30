"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.plain = void 0;
exports.reportPages = reportPages;
/** REPORT-OPENS-1: the pages of the reports of `report-opens-design.ts`. */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
__exportStar(require("./report-opens-design.js"), exports);
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const plain = (html) => html
    .replace(/<small>[\s\S]*?<\/small>/gu, '')
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&amp;', '&')
    .replace(/\s+/gu, ' ')
    .trim();
exports.plain = plain;
/** A report page as a browser reads it. */
function reportPages(w, headers = MANAGER) {
    const address = (name, more = {}) => {
        const surface = w.authored().surfaces.find((s) => s.report && s.label === name);
        strict_1.default.ok(surface, `there is no report ${name}`);
        const url = new URL('/', w.app.baseUrl);
        url.searchParams.set('surface', surface.surfaceId);
        url.searchParams.set(`${surface.dataSource.targetId.replace(':query.', ':parameter.')}_legal_entity_scope`, agent_world_js_1.COMPANY);
        for (const [k, v] of Object.entries(more))
            url.searchParams.set(k, v);
        return url;
    };
    const read = async (url) => {
        const answer = await fetch(new URL(url, w.app.baseUrl), headers);
        const html = await answer.text();
        const table = /class="grouped-report-table[\s\S]*?<\/table>/u.exec(html)?.[0];
        const rows = [...(table ?? '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
            .slice(1)
            .map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, cell]) => ({
            text: (0, exports.plain)(cell),
            href: /href="([^"]+)"/u.exec(cell)?.[1]?.replaceAll('&amp;', '&'),
        })));
        return {
            status: answer.status,
            type: answer.headers.get('content-type'),
            html,
            text: (0, exports.plain)(/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html),
            rows,
            cells: rows.map((row) => row.map(({ text }) => text)),
            note: (0, exports.plain)(/<p data-void-papers>[\s\S]*?<\/p>/u.exec(html)?.[0] ?? ''),
        };
    };
    const report = (name, more) => read(address(name, more));
    /** The figure of the row that starts so, opened. */
    const open = async (page, first, column = -1) => {
        const row = page.rows.find(([cell]) => cell?.text === first);
        const href = row?.at(column)?.href;
        strict_1.default.ok(href, `no figure of ${first} opens: ${page.text.slice(0, 900)}`);
        return read(href);
    };
    return { address, read, report, open };
}
