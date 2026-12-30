"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ISSUE_PREVIEW_COLUMNS = void 0;
exports.netByRole = netByRole;
exports.documentOf = documentOf;
exports.stateOf = stateOf;
exports.today = today;
exports.issueThroughForm = issueThroughForm;
exports.ownerRetiresAccount = ownerRetiresAccount;
exports.phaseClock = phaseClock;
exports.linesOf = linesOf;
exports.yesterdayNoon = yesterdayNoon;
const strict_1 = __importDefault(require("node:assert/strict"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_books_form_js_1 = require("./staff-books-form.js");
const staff_books_start_js_1 = require("./staff-books-start.js");
const staff_record_pages_js_1 = require("./staff-record-pages.js");
// FROM-BLANK-JOURNEYS-1. Reads used only to observe what the signed-in
// steps stored, plus two signed-in steps: Issue on its record page
// (staff-record-pages.ts) and retiring an account, a form post the test
// assembles from the company page (staff-books-form.ts).
const ns = 'northstar.app:';
/** The company's ledger net (debit minus credit, minor units) by role. */
async function netByRole(f) {
    const { rows } = await f.pool.query(`SELECT replace(l.role_id,'northstar.ledger:role.','') AS role,
       sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
     FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
     WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3)
     GROUP BY l.role_id ORDER BY l.role_id`, [f.realm.tenantId, f.realm.environmentId, f.company]);
    return Object.fromEntries(rows.map((row) => [row.role, row.net]));
}
/** One stored document header of a published open item type. */
async function documentOf(f, type, id) {
    const column = (name) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.' + type + '_' + name);
    const { rows } = await f.pool.query(`SELECT revision::int, ${column('number')} AS number,
       ${(0, storage_js_1.physicalNameFor)('column', ns + 'derived_state_field.machine.' + type)} AS state,
       trim_scale(${column('balance')})::text AS balance
     FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.' + type)}
     WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`, [f.realm.tenantId, f.realm.environmentId, f.company, id]);
    strict_1.default.equal(rows.length, 1, 'expected one ' + type + ' ' + id);
    const row = rows[0];
    return { ...row, state: row.state.replace(ns + 'state.' + type + '_', '') };
}
/** The workflow state of one stored record of a published type. */
async function stateOf(f, type, id) {
    const { rows } = await f.pool.query(`SELECT ${(0, storage_js_1.physicalNameFor)('column', ns + 'derived_state_field.machine.' + type)} AS state
     FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.' + type)}
     WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`, [f.realm.tenantId, f.realm.environmentId, f.company, id]);
    strict_1.default.equal(rows.length, 1, 'expected one ' + type + ' ' + id);
    return rows[0].state.replace(ns + 'state.' + type + '_', '');
}
function today() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
    }).format(new Date());
}
/**
 * OWNER-JOURNEYS-4: the headings of an issue preview's posting table. Debit
 * and credit are told apart by these, not by position alone.
 */
exports.ISSUE_PREVIEW_COLUMNS = Object.freeze([
    'Account',
    'Role',
    'Component',
    'Debit CAD',
    'Credit CAD',
]);
/**
 * Issue a saved draft on its signed-in record page: the owner reaches it
 * from its list, presses the page's Issue button (found by its label),
 * reads the preview's headings and rows on the page Issue answered with and
 * presses that page's Confirm. OWNER-JOURNEYS-4 (review B2): no other page
 * load or test-built form; `expected` checks the shown preview against the
 * journey's own amounts, and `retry` sends the confirmed form once more.
 */
async function issueThroughForm(f, _session, pages, listLabel, type, id, expected, options = {}) {
    const draft = await documentOf(f, type, id);
    strict_1.default.equal(draft.state, 'draft');
    await pages.record(listLabel, id);
    const issue = await pages.command('Issue', ns + 'operation.' + type + '_action_issue');
    strict_1.default.ok(issue.preview, 'Issue showed no preview');
    (0, staff_record_pages_js_1.assertColumns)(issue.preview.columns, exports.ISSUE_PREVIEW_COLUMNS);
    const shown = {
        summary: issue.preview.summary,
        rows: issue.preview.rows,
    };
    expected(shown);
    strict_1.default.equal((await documentOf(f, type, id)).state, 'draft', 'the preview issued ' + type);
    await issue.confirm();
    const issued = await documentOf(f, type, id);
    strict_1.default.equal(issued.state, 'open', type + ' was not issued');
    strict_1.default.ok(issued.number, type + ' has no number');
    // Review L2: a browser retry of the confirmed form issues nothing more.
    if (options.retry) {
        await issue.retry();
        strict_1.default.deepEqual(await documentOf(f, type, id), issued, 'a retried Issue changed ' + type);
    }
    return { ...issued, number: issued.number, preview: shown };
}
/**
 * The starter chart has two cash accounts. The owner marks one inactive on
 * the company page ("Put account") so payments post to the other, under the
 * install seat's books configuration.
 */
async function ownerRetiresAccount(f, session, account) {
    // OWNER-SEAT-1: the install seat holds books configuration.
    await (0, staff_books_start_js_1.assertSeatedBookkeeper)(f.pool, f.realm, session.actor.principalId, f.company);
    const sent = await (0, staff_books_form_js_1.staffBooksForm)(f, session.handle).run(f.company, staff_books_form_js_1.ACCOUNT_PUT_ACTION, {
        ...account,
        active: 'no',
        prior_label: account.label,
        prior_active: 'yes',
    });
    (0, staff_books_form_js_1.assertBooksTaskDone)(sent.confirmed.html, staff_books_form_js_1.ACCOUNT_PUT_ACTION);
    const { rows } = await f.pool.query(`SELECT active FROM platform.ledger_accounts
      WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`, [f.realm.tenantId, f.realm.environmentId, f.company, account.code]);
    strict_1.default.deepEqual(rows, [{ active: false }], 'the account is still active');
}
/** Seconds spent in each journey phase. Diagnostics only, never a gate. */
function phaseClock() {
    let last = performance.now();
    const seconds = {};
    return {
        mark(phase) {
            const now = performance.now();
            seconds[phase] = Math.round((now - last) / 1000);
            last = now;
        },
        seconds,
    };
}
/** The live lines of one header (a read, for the ids later links name). */
async function linesOf(f, type, parent) {
    const link = (0, storage_js_1.physicalNameFor)('column', ns + 'relation.' + type + '_lines_parent/target-record-id');
    const { rows } = await f.pool.query(`SELECT record_id AS id
       FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.' + type + '_lines')}
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
        AND archived_at IS NULL AND ${link}=$4
      ORDER BY record_id`, [f.realm.tenantId, f.realm.environmentId, f.company, parent]);
    return rows.map((row) => row.id);
}
/** The prior UTC day at noon: inside the Edmonton posting window. */
function yesterdayNoon() {
    const day = new Date();
    day.setUTCDate(day.getUTCDate() - 1);
    return day.toISOString().slice(0, 10) + 'T12:00';
}
