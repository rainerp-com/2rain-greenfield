"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pastedBills = exports.LEFT = exports.formOf = exports.DAY_BEFORE = exports.START = exports.NS = exports.INVOICE = exports.BILL = void 0;
exports.moveInWorld = moveInWorld;
/**
 * MOVE-IN-1: a business that buys, stocks and sells (the shipped starter) and
 * whose owner added "Open bills at the start day" to its customer invoices and
 * its supplier bills. The words of the trade are this test's only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const move_in_design_js_1 = require("./move-in-design.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const visible_text_js_1 = require("./visible-text.js");
var move_in_design_js_2 = require("./move-in-design.js");
Object.defineProperty(exports, "BILL", { enumerable: true, get: function () { return move_in_design_js_2.BILL; } });
Object.defineProperty(exports, "INVOICE", { enumerable: true, get: function () { return move_in_design_js_2.INVOICE; } });
Object.defineProperty(exports, "NS", { enumerable: true, get: function () { return move_in_design_js_2.NS; } });
exports.START = '2026-01-15';
exports.DAY_BEFORE = '2026-01-14';
const attribute = (tag, name) => new RegExp(` ${name}="([^"]*)"`, 'u')
    .exec(tag)?.[1]
    ?.replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
/** What the button that says yes would send, unchanged. */
const formOf = (html) => {
    const form = [...html.matchAll(/<form[^>]*>[\s\S]*?<\/form>/gu)]
        .map(([one]) => one)
        .find((one) => one.includes('name="confirmToken"')) ?? '';
    return Object.fromEntries([...form.matchAll(/<input[^>]*>/gu)].flatMap(([tag]) => {
        const name = attribute(tag, 'name');
        return name ? [[name, attribute(tag, 'value') ?? '']] : [];
    }));
};
exports.formOf = formOf;
/** The column of what is left to pay, as the design names it. */
exports.LEFT = 'asked.outstanding';
/** Rows pasted on the page of a list, all in one currency. */
const pastedBills = (rows, total = '') => ({
    importAction: 'paste',
    pasted: rows.map((r) => r.join('\t')).join('\r\n'),
    [`currency:${exports.LEFT}`]: 'CAD',
    [`total:${exports.LEFT}`]: total,
});
exports.pastedBills = pastedBills;
async function moveInWorld(connection, pool, tenantSlug, 
/** BATCH-272: the same business with more changes of its owner's. */
design = (0, move_in_design_js_1.moveInDesign)()) {
    const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, three_in_one_setup_js_1.initialOf)(design).compiled,
        port: 0,
        tenantSlug,
        databaseUrl,
    });
    const world = (0, agent_world_js_1.worldOver)(app.runtime, tenantSlug, databaseUrl, tenantSlug);
    const { rows } = await pool.query('SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1');
    const scope = [rows[0].t, rows[0].e];
    const party = async (number, name, recordId = (0, node_crypto_1.randomUUID)()) => {
        const result = await world.invoke('party_create', {
            recordId,
            relations: {},
            values: {
                [`${move_in_design_js_1.NS}field.party_number`]: number,
                [`${move_in_design_js_1.NS}field.party_name`]: name,
            },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return recordId;
    };
    const books = async (company = agent_world_js_1.COMPANY, start = exports.START) => {
        await pool.query(`INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id,environment_id,company_id) DO UPDATE SET books_start=EXCLUDED.books_start`, [...scope, company, start]);
        await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [...scope, company]);
        for (const [code, kind] of [
            ['1000', 'cash'],
            ['1050', 'undeposited_funds'],
            ['1100', 'receivable'],
            ['2000', 'payable'],
            ['3900', 'opening_balance'],
            ['4000', 'revenue'],
        ])
            await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, company, code, `northstar.ledger:role.${kind}`]);
    };
    const url = (local, open = true, company = agent_world_js_1.COMPANY) => {
        const at = new URL('/', app.baseUrl);
        at.searchParams.set('surface', `${move_in_design_js_1.NS}surface.${local}_list`);
        at.searchParams.set(`${move_in_design_js_1.NS}parameter.${local}_list_legal_entity_scope`, company);
        if (!open)
            return at;
        const page = new URL('/', app.baseUrl);
        page.searchParams.set('importFile', `${move_in_design_js_1.NS}surface.${local}_list`);
        page.searchParams.set('importCompany', company);
        return page;
    };
    const answer = async (at, body, actor = 'manager') => {
        const response = await fetch(at, {
            headers: {
                cookie: `northstar-demo-actor=${actor}`,
                ...(body && { origin: at.origin }),
            },
            ...(body && {
                method: 'POST',
                redirect: 'manual',
                body: new URLSearchParams(body),
            }),
        });
        const html = await response.text();
        const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
        return { status: response.status, html: main, text: (0, visible_text_js_1.pageText)(main) };
    };
    /** One account's debits less credits, in cents. */
    const net = async (company = agent_world_js_1.COMPANY) => Object.fromEntries((await pool.query(`SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE l.company_id=$1 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0`, [company])).rows.map((r) => [r.code, Number(r.net)]));
    const without = async (permissionId, check) => {
        const set = (to) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${to} WHERE permission_id=$1`, [permissionId]);
        strict_1.default.ok((await set('clock_timestamp()')).rowCount, permissionId);
        try {
            await check();
        }
        finally {
            await set('NULL');
        }
    };
    return {
        app,
        world,
        pool,
        scope,
        party,
        books,
        net,
        list: (local, actor) => answer(url(local, false), undefined, actor),
        open: (local, actor, company) => answer(url(local, true, company), undefined, actor),
        /** The page of one record. */
        record: (local, recordId) => {
            const at = new URL('/', app.baseUrl);
            at.searchParams.set('surface', `${move_in_design_js_1.NS}surface.${local}_detail`);
            at.searchParams.set('record', recordId);
            at.searchParams.set(`${move_in_design_js_1.NS}parameter.${local}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            return answer(at);
        },
        /** Paste rows and have them checked. */
        read: (local, rows, total = '', actor, more = {}) => answer(url(local), { ...(0, exports.pastedBills)(rows, total), ...more }, actor),
        /** Press the button of what a check shows. */
        confirm: (local, review, change = {}, actor) => {
            strict_1.default.match(review.html, /confirmToken/u, review.text);
            return answer(url(local), { ...(0, exports.formOf)(review.html), ...change }, actor);
        },
        /** Take back one import of a list. */
        takeBack: (local, done) => answer(url(local), {
            importAction: 'takeBack',
            importId: /name="importId" value="([^"]+)"/u.exec(done.html)?.[1] ?? '',
        }),
        /** “Who owes us” as of today. */
        owed: () => answer(new URL(`/?openAccounts=receivable&company=${agent_world_js_1.COMPANY}`, app.baseUrl)),
        /** One right, taken from everybody meanwhile. */
        without,
        withoutIssue(local, check, action = 'issue') {
            const { permissionId } = (0, move_in_design_js_1.moveInDesign)().authored.operations
                .filter((o) => o.operationId === `${move_in_design_js_1.NS}operation.${local}_action_${action}`)
                .map((o) => ({
                permissionId: o.permission?.targetId ?? o.permissionId,
            }))[0];
            return without(permissionId, check);
        },
        close: () => app.close(),
    };
}
