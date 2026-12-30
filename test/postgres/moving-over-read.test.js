"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-881 (estimate 200 s)
/**
 * BOOKS-IN-1, part 2: who reads the old books by month. Every reader of entries or
 * balances is asked for the first old month, for the month in which the books
 * start, and for the month after, with those months in and again without them:
 * the old month says what the old list said, the month after says the same in
 * both, and what tells entries apart calls them old books.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const move_in_world_js_1 = require("../helpers/move-in-world.js");
const moving_over_world_js_1 = require("../helpers/moving-over-world.js");
/** The books start on 1 March, the year on 1 January. */
const OLD_MONTH = ['2026-01-01', '2026-01-31'];
const START_MONTH = ['2026-02-01', '2026-02-28'];
const AFTER = ['2026-03-01', '2026-03-31'];
const HEAD = ['Month', 'Account', 'Debit', 'Credit'];
/** 500.00 of sales in January, 300.00 of it paid; tax of 60.00; rent of 100.00. */
const JANUARY = [
    ['2026-01', '1010', '1,200.00', ''],
    ['2026-01', '1100', '260.00', ''],
    ['2026-01', '2200', '', '60.00'],
    ['2026-01', '3000', '', '1,000.00'],
    ['2026-01', '4000', '', '500.00'],
    ['2026-01', '6000', '100.00', ''],
];
const FEBRUARY = [
    ['2026-02', '1010', '1,150.00', ''],
    ['2026-02', '1100', '410.00', ''],
    ['2026-02', '2200', '', '80.00'],
    ['2026-02', '3000', '', '1,000.00'],
    ['2026-02', '4000', '', '680.00'],
    ['2026-02', '6000', '200.00', ''],
];
/** They show an earlier period beside it, or how often an account was written:
 * of these the figures of the day itself are held against each other. */
const LOOK_BACK = {
    'balance sheet': ['rows', 'code', 'current'],
    'income statement': ['rows', 'code', 'current'],
    'trial balance': ['rows', 'code', 'dr', 'cr'],
    'general ledger': ['summary', 'code', 'opening', 'closing'],
    'accounts of that file': ['accounts', 'code', 'opening', 'closing'],
    'source: balances': ['', 'code', 'net'],
};
(0, node_test_1.default)('every reader of the books, asked about old months', { timeout: 900_000 }, async (t) => (0, moving_over_world_js_1.withMovingOver)('moving-over-read', async (w) => {
    await w.party('C-01', 'Aspen');
    await w.books(agent_world_js_1.COMPANY, '2026-03-01');
    for (const [code, kind, label] of [
        ['1010', 'cash', 'Bank'],
        ['2200', 'tax_payable', 'Sales tax'],
        ['3000', 'owner_equity', 'Owner'],
        ['6000', 'expense', 'Rent'],
    ])
        await w.put(code, kind, label);
    const other = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke('legal_entity_create', {
        recordId: other,
        relations: {},
        values: {
            'northstar.app:field.legal_entity_code': 'SHED',
            'northstar.app:field.legal_entity_name': 'Tool Shed',
            'northstar.app:field.legal_entity_is_default': false,
            'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
        },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    await w.books(other, '2026-03-01');
    const papers = await w.read(move_in_world_js_1.INVOICE, [
        ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
        ['Aspen', 'INV-1', '2026-02-20', '', '410'],
    ]);
    await w.confirm(move_in_world_js_1.INVOICE, papers);
    const balances = await w.brought(moving_over_world_js_1.JOURNAL, [
        HEAD.slice(1),
        ...FEBRUARY.map((row) => row.slice(1)),
    ]);
    strict_1.default.match((await w.begun(moving_over_world_js_1.JOURNAL, balances)).text, /Saved: 1\./u);
    /** Asks the ledger for this person, with the pin of a page. */
    const ask = (sql, values) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const { tenantId, environmentId, principalId } = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
        const client = await w.pool.connect();
        try {
            await client.query('BEGIN READ ONLY');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [tenantId, environmentId, principalId]);
            return (await client.query(sql, [
                agent_world_js_1.COMPANY,
                view.release.releaseId,
                view.pointer.fence,
                view.entryPolicyVersion,
                ...values,
            ])).rows.map(({ told }) => told);
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    });
    const page = (name, rest, days) => ask(`SELECT platform.${name}($1,$2,$3,$4,${rest}) AS told`, days);
    const rows = (name, rest, days) => ask(`SELECT to_jsonb(f) AS told FROM north_star_internal.${name}($1,$2,$3,$4,${rest}) f`, days);
    const READERS = {
        'balance sheet': ([, to]) => page('ledger_statement_page', "'balance',$5,NULL,NULL,NULL", [to]),
        'income statement': ([from, to]) => page('ledger_statement_page', "'income',$5,$6,NULL,NULL", [to, from]),
        'trial balance': ([, to]) => page('ledger_report_page', "false,$5,NULL,NULL,'CAD',false,'ordinary',NULL,50", [to]),
        'general ledger': ([from, to]) => page('ledger_report_page', "true,$5,$6,NULL,'CAD',false,'ordinary',NULL,50", [to, from]),
        'ledger as a file': (days) => page('ledger_file_lines', '$5,$6,NULL,NULL,false,NULL,500', days),
        'accounts of that file': (days) => page('ledger_file_accounts', '$5,$6,NULL,500', days),
        'tax report': (days) => page('tax_report_page', '$5,$6,NULL,0,100', days),
        'companies together': (days) => ask('SELECT platform.ledger_companies_together(ARRAY[$1::uuid,$7::uuid],$2,$3,$4,$5,$6) AS told', [...days, other]),
        'what the books check at a close': ([, to]) => rows('ledger_close_findings', "NULL,'2026-03-01',$5", [to]),
        'source: lines': (days) => rows('ledger_source_lines', '$5,$6', days),
        'source: balances': ([, to]) => rows('ledger_source_balances', '$5', [to]),
        'when paid: lines': (days) => rows('ledger_cash_lines', "'paid',$5,$6", days),
        'when paid: why': (days) => rows('ledger_cash_steps', "'paid',$5,$6", days),
        'bank: open lines': ([from, to]) => ask(`SELECT to_jsonb(o) AS told FROM platform.ledger_accounts a, LATERAL north_star_internal.bank_open_lines(
               jsonb_populate_record(NULL::platform.bank_reconciliations, to_jsonb(a) || jsonb_build_object('reconciliation_id',a.account_id,'bank_account_id',a.account_id,'currency_code','CAD','period_start',$5::text,'period_end',$6::text))) o
             WHERE a.company_id=$1 AND a.account_code='1010' AND $2::uuid IS NOT NULL AND $3::bigint IS NOT NULL AND $4::text IS NOT NULL`, [from, to]),
        'open accounts': ([, to]) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.app.runtime.openAccounts.read(view, {
            direction: 'receivable',
            company: agent_world_js_1.COMPANY,
            day: to,
        })),
    };
    const all = async () => {
        const told = {};
        for (const [name, read] of Object.entries(READERS))
            told[name] = {
                old: await read(OLD_MONTH),
                start: await read(START_MONTH),
                after: await read(AFTER),
            };
        return told;
    };
    const without = await all();
    const months = await w.brought(moving_over_world_js_1.OLD_BOOKS, [HEAD, ...JANUARY, ...FEBRUARY], {
        way: 'stood',
    });
    strict_1.default.match((await w.begun(moving_over_world_js_1.OLD_BOOKS, months)).text, /Saved: 1\./u);
    const within = await all();
    /** What an answer says of the books, without who asked when, and without how
     * often an account was written. */
    const said = (value) => Array.isArray(value)
        ? value.map(said)
        : value && typeof value === 'object'
            ? Object.fromEntries(Object.entries(value)
                .filter(([key]) => !['readInstant', 'entryCounter'].includes(key))
                .map(([key, one]) => [key, said(one)]))
            : value;
    await t.test('no reader says anything else of a day since', () => {
        for (const name of Object.keys(READERS)) {
            const back = LOOK_BACK[name];
            const [after, was] = [within, without].map((one) => {
                const answer = said(one[name].after);
                if (!back)
                    return answer;
                const [list, ...of] = back;
                const rows = list
                    ? answer[0][list]
                    : answer;
                return rows
                    .map((row) => of.map((key) => row[key]))
                    .filter(([, ...amounts]) => amounts.some((one) => Number(one)))
                    .sort();
            });
            strict_1.default.notDeepEqual(within[name].after, [null], `${name} is refused`);
            strict_1.default.deepEqual(after, was, name);
        }
    });
    const rowsOf = (name, at) => {
        const found = within[name][at].flat();
        const [first] = found;
        return first && Array.isArray(first.rows)
            ? first.rows
            : found;
    };
    const by = (rows, value, code = 'code') => Object.fromEntries(rows.map((row) => [row[code], Number(row[value])]));
    await t.test('has it: every report that adds up accounts', () => {
        const january = {
            1010: 120000,
            1100: 26000,
            2200: 6000,
            3000: 100000,
        };
        const sheet = by(rowsOf('balance sheet', 'old'), 'current');
        for (const [code, amount] of Object.entries(january))
            strict_1.default.equal(sheet[code], amount, code);
        strict_1.default.deepEqual(by(rowsOf('income statement', 'old'), 'current'), {
            4000: 50000,
            6000: 10000,
        });
        // The month in which the books start is what it moved, not the whole year.
        strict_1.default.deepEqual(by(rowsOf('income statement', 'start'), 'current'), {
            4000: 18000,
            6000: 10000,
        });
        const trial = rowsOf('trial balance', 'old');
        strict_1.default.deepEqual(by(trial, 'dr')['1010'], 120000);
        strict_1.default.deepEqual(by(trial, 'cr')['4000'], 50000);
        strict_1.default.equal(by(rowsOf('source: balances', 'old'), 'net')['4000'], -500);
        const moved = rowsOf('source: lines', 'start').filter(({ code }) => code === '4000');
        strict_1.default.equal(moved.reduce((sum, { net }) => sum + Number(net), 0), -180);
    });
    await t.test('and says which entries are old books', () => {
        const kinds = (at) => [
            ...new Set(rowsOf('ledger as a file', at).map(({ kind }) => kind)),
        ].sort();
        strict_1.default.deepEqual(kinds('old'), ['oldBooks']);
        strict_1.default.deepEqual(kinds('start'), ['oldBooksOut', 'opening']);
        strict_1.default.deepEqual([
            ...new Set(rowsOf('general ledger', 'old').map((row) => row.entry_kind)),
        ], ['oldBooks']);
        strict_1.default.deepEqual([
            ...new Set(rowsOf('source: lines', 'start').map((row) => row.takes_back)),
        ].sort(), ['no', 'yes']);
    });
    await t.test('one line, not told apart: what was paid when', () => {
        strict_1.default.deepEqual(rowsOf('when paid: lines', 'old').map(({ what, amount, counts }) => [
            what,
            amount,
            counts,
        ]), [['mixed', 1200, 'no']]);
        for (const at of ['old', 'start']) {
            const why = rowsOf('when paid: why', at);
            strict_1.default.deepEqual([...new Set(why.map(({ reason }) => reason))].sort(), ['books', 'mixed'], 'something is not explained');
            strict_1.default.equal(why.reduce((sum, { amount }) => sum + Number(amount), 0), 0);
        }
    });
    await t.test('leaves it out: what waits for something to be done', () => {
        // Tax of those months was reported from the old books.
        const [report] = within['tax report'].old;
        strict_1.default.deepEqual([report.taxes, report.sales], [[], []]);
        strict_1.default.deepEqual(report.accounts.map(({ bills, opening, difference }) => [
            bills,
            opening,
            difference,
        ]), [['0', '6000', '0']]);
        // No statement of the bank is matched with them.
        strict_1.default.deepEqual(within['bank: open lines'].old, []);
        strict_1.default.deepEqual(within['bank: open lines'], without['bank: open lines'], 'a bank statement is offered old books');
        const { ledger } = within['open accounts'].old;
        strict_1.default.equal(ledger.kind, 'beforeBooks');
    });
}));
