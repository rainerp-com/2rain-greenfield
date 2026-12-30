"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cellsOf = exports.logType = exports.LOG = void 0;
exports.bookButton = bookButton;
exports.booksGaps = booksGaps;
/**
 * BOOKS-GAPS-1: buttons of the books put on pages in Customize, and pressed as a
 * person does. "Harbour logs" is a record type no line of the program knows.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("./engine-press.js");
const monthly_books_world_js_1 = require("./monthly-books-world.js");
const visible_text_js_1 = require("./visible-text.js");
exports.LOG = 'custom_harbour_logs';
exports.logType = {
    kind: 'addRecordType',
    label: 'Harbour logs',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
};
/** A button of an engine's act on a page of a design, in the company's words. */
function bookButton(chain, type, kind, label, yes = 'Yes, book it') {
    const option = (0, popup_actions_js_1.allPopupOptions)((0, monthly_books_world_js_1.booksAuthored)(chain)).find((one) => one.surface === `${monthly_books_world_js_1.NS}:surface.${type}_detail` &&
        one.engine?.kind === kind);
    strict_1.default.ok(option, `${kind} cannot be put on ${type}`);
    const button = (0, popup_revision_js_1.popupCommand)([option], {
        option: (0, popup_revision_js_1.popupOptionId)(option),
        inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
        label,
        yes,
    });
    return { button: button, actionId: button.actionId };
}
/** The cells of every table row of a page. */
const cellsOf = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
    .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gu)].map(([, cell]) => (0, visible_text_js_1.withoutTags)(cell).trim()))
    .filter((cells) => cells.length > 0);
exports.cellsOf = cellsOf;
function booksGaps(w) {
    const answered = (answer) => ({
        ...answer,
        text: (0, visible_text_js_1.visibleText)(/<main[\s\S]*<\/main>/u.exec(answer.html)?.[0] ?? answer.html),
    });
    /** One person at one button of one record. */
    const at = (type, recordId, actionId, { actor = 'manager', company = agent_world_js_1.COMPANY } = {}) => {
        const http = (0, engine_press_js_1.engineHttp)(w.app.baseUrl, {
            cookie: `northstar-demo-actor=${actor}`,
        });
        const path = w
            .recordUrl(type, recordId, {}, company)
            .slice(w.app.baseUrl.length);
        return {
            path,
            open: async () => answered(await http.open(path, actionId)),
            review: async (typed) => answered(await http.review(path, actionId, typed)),
            /** The yes to that review, under its own key or the one given. */
            yes: async (review, stepKey) => answered(await http.post(path, {
                ...(0, engine_press_js_1.engineForm)(review.html, 'review'),
                ...(stepKey && { stepKey }),
            })),
        };
    };
    const done = async (local, input) => {
        const answer = await w.world.invoke(local, input);
        strict_1.default.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
    };
    /** A journal typed, marked ready and posted. */
    const posted = async (...args) => {
        const recordId = await w.journal(...args);
        await done('bookkeeping_draft_ready', { recordId, expectedRevision: 1 });
        await done('bookkeeping_draft_post', { recordId, expectedRevision: 2 });
        return recordId;
    };
    /** Every entry of a company: its number, day, kind, what it takes back, lines. */
    const entries = async (company = agent_world_js_1.COMPANY) => (await w.pool.query(`SELECT concat_ws(' ', x.entry_number, x.accounting_date, x.entry_kind,
                (SELECT 'takes back ' || o.entry_number FROM platform.ledger_entries o WHERE o.entry_id = x.reverses_entry_id),
                (SELECT string_agg(a.account_code || l.side || l.amount, ' ' ORDER BY l.line_number)
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
                  WHERE l.entry_id = x.entry_id)) AS said
           FROM platform.ledger_entries x WHERE x.company_id = $1 ORDER BY x.entry_number`, [company])).rows.map(({ said }) => said);
    /** Gives a person every right there is but these, in one company alone, or
     * in all (null), as the page of a company itself asks. */
    const holds = async (actor, company, left = [], 
    /** Ticks of the role that no other role here has, by their mark. */
    ticks = []) => {
        const principal = await w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId));
        const scope = [w.tenantId, w.environmentId];
        const { rows: all } = await w.pool.query(`SELECT DISTINCT permission_id AS p, resource_id AS r FROM platform.current_policy_permission_grants
        WHERE revoked_at IS NULL AND tenant_id = $1`, [w.tenantId]);
        for (const one of left)
            strict_1.default.ok(all.some(({ p }) => p === one), `there is no right ${one}`);
        await w.pool.query('UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL', [principal]);
        const role = (0, node_crypto_1.randomUUID)();
        await w.pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [...scope, role, `part-${role.slice(0, 8)}`]);
        await w.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT $1,$2,$3,g->>'p',g->>'r' FROM jsonb_array_elements($4::jsonb) g`, [
            ...scope,
            role,
            JSON.stringify([
                ...all.filter(({ p }) => !left.includes(p)),
                ...ticks.map((mark) => ({
                    p: `northstar.roles:permission.${mark}`,
                    r: `northstar.roles:scope.${mark}`,
                })),
            ]),
        ]);
        await w.pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [...scope, principal, role, company]);
    };
    const log = async (name, company = agent_world_js_1.COMPANY) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await done(`${exports.LOG}_create`, {
            recordId,
            legalEntityId: company,
            relations: {},
            values: { [`${monthly_books_world_js_1.NS}:field.${exports.LOG}_name`]: name },
        });
        return recordId;
    };
    return { at, posted, entries, holds, log, done };
}
