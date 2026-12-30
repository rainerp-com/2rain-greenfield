"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-620 (estimate 150 s)
/**
 * ONE-SHOP-ROLE-1: every door of the application, over the wire, with the session
 * of a person who may read the result of North alone. Whoever keeps the books walks
 * the application first; then he knocks at each of the same addresses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const own_result_world_js_1 = require("../helpers/own-result-world.js");
const result_marks_world_js_1 = require("../helpers/result-marks-world.js");
const result_report_world_js_1 = require("../helpers/result-report-world.js");
const text = (html) => html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gu, ' ')
    .replaceAll(/<[^>]*>/gu, ' ')
    .replaceAll(/(\d),(?=\d{3})/gu, '$1');
/** Without the IDs and the moment it was read, whose digits are chance. */
const noIds = (said) => said.replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}|\b[0-9a-f]{64}\b|T\d\d:\d\d:\d\d\.\d+/gu, '#');
/** What each figure would tell him: another shop, not marked, or the whole. */
const FOREIGN = {
    'the name of another shop': /South/u,
    'the income of another shop': /\b777\.00/u,
    'the cost of another shop': /\b433\.00/u,
    'what is not marked': /\b51\.00|\b12\.13/u,
    'the income of the company': /\b5828\.00/u,
    'the cost of the company': /\b3645\.13/u,
    'the result of the company': /\b2182\.87/u,
    // Cash: 3,633.00 paid by hand and 12.13 by the bank.
    'the bank account': /\b3645\.13|\b3633\.00/u,
};
(0, node_test_1.default)('no door of the application tells him another shop, the company, its bank or its balance sheet', { timeout: 900_000 }, async (t) => {
    await (0, result_marks_world_js_1.withResultMarks)('own-result-doors', 'lines', async (w) => {
        const r = await (0, result_report_world_js_1.reportOf)(w);
        const o = await (0, own_result_world_js_1.ownResults)(w);
        const owner = await w.company();
        const id = {};
        for (const [code, kind] of [
            ['1000', 'cash'],
            ['6000', 'expense'],
            ['6500', 'bank_fees'],
        ])
            id[code] = await r.accountOf(owner, code, kind);
        const [North, South] = [
            await w.shop(owner, 'North'),
            await w.shop(owner, 'South'),
        ];
        for (const [amount, shop] of [
            ['5000', North],
            ['777', South],
            ['51', undefined],
        ]) {
            const paper = await w.document('fee_note', owner, '2025-01-10', [{ amount }], undefined, undefined, shop ? { [result_marks_world_js_1.BILL_SHOP]: shop } : {});
            await paper.issue(amount);
        }
        await (await w.journal(owner, [
            ['6000', 'debit', '3200', { [result_marks_world_js_1.JOURNAL_LINE_SHOP]: North }],
            ['6000', 'debit', '433', { [result_marks_world_js_1.JOURNAL_LINE_SHOP]: South }],
            ['1000', 'credit', '3633'],
        ])).post();
        await r.book(owner, 'bank.fee', id['6500'], id['1000'], 1_213);
        await o.named(North);
        await o.give(owner);
        const server = (0, app_server_js_1.createSurfaceRuntimeServer)(w.app.entry, w.app, [
            { key: 'buyer', label: 'Ben' },
            { key: 'manager', label: 'Ana' },
        ]);
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        const { port } = server.address();
        const get = async (actor, path) => {
            const answer = await fetch(`http://127.0.0.1:${String(port)}${path}`, {
                headers: { cookie: `northstar-demo-actor=${actor}` },
                redirect: 'manual',
            });
            return { status: answer.status, body: await answer.text() };
        };
        try {
            // The company's own page, and every report of its books on it.
            const books = await o.run((view) => view.projections.surface.payload.surfaces.find((one) => one.surfaceRole === 'record' &&
                one.dataSourceQueryId === `${result_marks_world_js_1.NS}query.legal_entity_get`).surfaceId);
            const page = `/?surface=${encodeURIComponent(books)}&record=${owner}`;
            const period = `&inquiry.from=${result_report_world_js_1.PERIOD.from}&inquiry.asOf=${result_report_world_js_1.PERIOD.asOf}`;
            const report = (name) => `${page}&inquiry=${encodeURIComponent(`${result_marks_world_js_1.NS}query.bookkeeping_${name}`)}`;
            const reports = [
                `${report('income_statement')}${period}`,
                `${report('income_statement')}${period}&inquiry.by=shop`,
                `${report('balance_sheet')}&inquiry.asOf=${result_report_world_js_1.PERIOD.asOf}`,
                `${report('trial_balance')}&inquiry.asOf=${result_report_world_js_1.PERIOD.asOf}`,
                `${report('gl_detail')}${period}`,
            ];
            const paths = new Set([
                page,
                ...reports,
                '/',
                '/?home',
                '/?myTime',
                '/?recordApprovals',
                `/?openAccounts=receivable&company=${owner}&day=${result_report_world_js_1.PERIOD.asOf}`,
                `/?openAccounts=payable&company=${owner}&day=${result_report_world_js_1.PERIOD.asOf}`,
                `/?taxReport&company=${owner}`,
                '/?search=South',
                '/?q=South',
            ]);
            /** One address of each shape: the records in it do not matter. */
            const shape = (path) => path.replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, '#');
            const known = new Set([...paths].map(shape));
            const told = new Map();
            for (const path of paths) {
                const page = await get('manager', path);
                for (const [what, sign] of Object.entries(FOREIGN))
                    if (sign.test(text(page.body)))
                        told.set(what, (told.get(what) ?? new Set()).add(path));
                for (const [, href] of page.body.matchAll(/href="(\/\?[^"#]+)/gu)) {
                    const next = href.replaceAll('&amp;', '&');
                    if (paths.size < 130 && !known.has(shape(next))) {
                        known.add(shape(next));
                        paths.add(next);
                    }
                }
            }
            t.diagnostic(`${String(paths.size)} addresses`);
            await t.test('the walk itself meets every one of these figures', () => {
                for (const what of Object.keys(FOREIGN))
                    strict_1.default.ok(told.has(what), `nobody was ever told ${what}`);
            });
            await t.test('at the same addresses he reads none of them, nor in a refusal', async () => {
                const found = [];
                for (const path of paths) {
                    const { body, status } = await get('buyer', path);
                    strict_1.default.ok(status < 500, `${path} fails: ${String(status)}`);
                    for (const [what, sign] of Object.entries(FOREIGN))
                        if (sign.test(text(body)))
                            found.push(`${path}: ${what}`);
                    // His own figures stand on his own page alone.
                    if (/\b5000\.00|\b3200\.00/u.test(text(body)))
                        found.push(`${path}: a second place for his own`);
                }
                strict_1.default.deepEqual(found, [], 'a door tells him more than his own');
                const own = await get('buyer', `/?myResult&company=${owner}&kind=shop&from=${result_report_world_js_1.PERIOD.from}&through=${result_report_world_js_1.PERIOD.asOf}`);
                strict_1.default.match(text(own.body), /1800\.00/u);
            });
            await t.test('BATCH-281: a report of the papers, and the papers behind its figures, open for the one who keeps the books alone', async () => {
                const found = await o.run((view) => {
                    const { surfaces } = view.projections.surface
                        .payload;
                    return surfaces.find((one) => one.report && one.label === own_result_world_js_1.FEES_BY_SHOP);
                });
                const address = `/?surface=${encodeURIComponent(found.surfaceId)}&${encodeURIComponent(`${found.dataSourceQueryId.replace(':query.', ':parameter.')}_legal_entity_scope`)}=${owner}`;
                const books = await get('manager', address);
                strict_1.default.match(text(books.body), /South/u);
                const opened = /<a\b[^>]*href="([^"]+)"[^>]*>\s*777\.00/u
                    .exec(books.body)?.[1]
                    ?.replaceAll('&amp;', '&');
                strict_1.default.ok(opened, text(books.body).slice(-900));
                const behind = await get('manager', opened);
                strict_1.default.match(text(behind.body), /777\.00/u);
                for (const door of [address, opened]) {
                    const his = await get('buyer', door);
                    strict_1.default.ok(his.status < 500, String(his.status));
                    strict_1.default.doesNotMatch(noIds(text(his.body)), /North|South|777|5000\.00|5828/u, 'a report opens for the one with the tick alone');
                }
            });
            await t.test('nor does the assistant he asks', async () => {
                const ask = async (actor) => {
                    const assistant = new index_js_1.OperationsAgentSession({
                        immediateEdits: new Set(),
                        runtime: w.app,
                        personHeaders: { cookie: `northstar-demo-actor=${actor}` },
                        companyId: owner,
                        businessCalendar: {
                            timeZone: 'America/New_York',
                            businessDayBoundary: '00:00',
                        },
                        autoApproveReversible: true,
                        approve: () => Promise.resolve(true),
                    });
                    const answers = [];
                    for (const asked of [
                        {
                            queryId: result_report_world_js_1.STATEMENT,
                            arguments: { recordId: owner, inquiry: result_report_world_js_1.PERIOD },
                        },
                        {
                            queryId: result_report_world_js_1.STATEMENT,
                            arguments: {
                                recordId: owner,
                                inquiry: { ...result_report_world_js_1.PERIOD, by: 'shop' },
                            },
                        },
                        { queryId: `${result_marks_world_js_1.NS}query.custom_shop_list` },
                        { queryId: `${result_marks_world_js_1.NS}query.custom_fee_note_list` },
                    ])
                        answers.push(JSON.stringify(await assistant.call('erp_query', asked)));
                    return noIds(answers.join(' '));
                };
                strict_1.default.match(await ask('manager'), /South/u);
                strict_1.default.doesNotMatch(await ask('buyer'), /South|North|777|5828|582800|5000|3633/u, 'the assistant tells him more than his page');
            });
        }
        finally {
            server.closeAllConnections();
            await new Promise((closed) => server.close(closed));
        }
    }, false, undefined, (authored) => (0, own_result_world_js_1.withFeesByShop)((0, own_result_world_js_1.withManagers)(authored)));
});
