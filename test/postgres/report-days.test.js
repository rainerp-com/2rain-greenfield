"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-686 (estimate 100 s)
/**
 * NEW-YEAR-1 on PostgreSQL: on 2 January somebody opens a report and asks for
 * the end of the year that is over, by its last day alone. Every report of the
 * company answers alike: the ones of the books, the ones made over the books on
 * the form, and one over a record type the code never names. The first day moves
 * to the start of that day's own book year, here one from January and one from
 * July, and the page says so. A day that cannot be is refused in its box, with
 * all that was typed; an ordinary day changes nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const books_sources_js_1 = require("../../packages/canonical-model/src/books-sources.js");
const customize_report_js_1 = require("../../apps/web/src/customize-report.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_days_js_1 = require("../helpers/company-days.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const page_form_js_1 = require("../helpers/page-form.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const JOURNALS = `${monthly_books_world_js_1.NS}:surface.bookkeeping_draft_list`;
const FERRY = 'custom_ferry_trip';
const f = (name) => `${monthly_books_world_js_1.NS}:field.${FERRY}_${name}`;
/** A record type of this company; no code knows it. */
const TRIPS = {
    kind: 'addRecordType',
    label: 'Ferry trip',
    companyOwnership: 'entityOwned',
    fields: [
        { type: 'text', label: 'Name' },
        { type: 'text', label: 'Harbour' },
        { type: 'date', label: 'Sailed on' },
    ],
};
const BY_HARBOUR = (() => {
    const target = (0, report_revision_js_1.reportTargets)((0, document_generation_draft_js_1.catalogDefinition)((0, monthly_books_world_js_1.booksAuthored)([TRIPS]))).find((one) => one.source.entityId === `${monthly_books_world_js_1.NS}:entity.${FERRY}`);
    strict_1.default.ok(target, 'no report is offered on the trips');
    const count = (0, customize_report_js_1.measureChoices)(target)[0];
    strict_1.default.ok(count);
    return (0, report_revision_js_1.draftReport)(target, 'Trips by harbour', {
        dimensions: [{ kind: 'direct', fieldId: f('harbour') }],
        filters: [{ kind: 'dateRange', fieldId: f('sailed_on') }],
        measures: [count.value],
        outputs: [{ kind: 'table' }, { kind: 'csv' }],
    });
})();
const BY_ACCOUNT = (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_world_js_1.baseAuthored)(), JOURNALS, { reads: 'northstar.ledger:source.posted_lines' }, {
    label: 'What each account moved',
    'by0.column': books_sources_js_1.BOOKS_COLUMNS.account,
    'figure0.column': books_sources_js_1.BOOKS_COLUMNS.net,
    'figure0.label': 'Moved',
});
const CASH = (0, source_report_designs_js_1.cashFlowReport)();
const TODAY = '2027-01-02';
const YEAR_END = '2026-12-31';
const MOVED = (box, asked, through, from) => `“${box}” was ${asked}, which is after ${through}. It was moved to ${from}, the first day of that book year.`;
void (0, node_test_1.default)('NEW-YEAR-1: the end of the year that is over, asked in January', { timeout: 900_000 }, async (t) => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('report-days', [TRIPS, BY_HARBOUR, BY_ACCOUNT, CASH], async (w) => {
        // It is 2 January 2027, for the books and for every other list.
        await (await (0, company_days_js_1.companyDays)(w.pool))(agent_world_js_1.COMPANY, TODAY);
        await w.pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.ledger_business_day(company uuid, instant timestamptz)
           RETURNS date LANGUAGE sql STABLE AS $$ SELECT date '${TODAY}' $$`);
        await w.asOwner(`UPDATE platform.ledger_companies SET books_start='2025-01-01' WHERE company_id=$1`, [agent_world_js_1.COMPANY]);
        for (const [day, amount] of [
            ['2025-09-10', 5_00],
            ['2026-03-10', 70_00],
            ['2026-12-20', 900_00],
        ])
            await w.asOwner(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`, [
                w.releaseId,
                agent_world_js_1.COMPANY,
                JSON.stringify({ civil: day }),
                JSON.stringify([
                    ['1010', 'D'],
                    ['4000', 'C'],
                ].map(([code, side]) => ({
                    accountId: w.accounts.get(`${agent_world_js_1.COMPANY} ${code}`),
                    side,
                    amount,
                }))),
                { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
            ]);
        for (const [name, harbour, day] of [
            ['Out', 'North', '2026-03-10'],
            ['Back', 'North', '2026-12-31'],
            ['New', 'South', '2027-01-01'],
        ]) {
            const made = await w.world.invoke(`${FERRY}_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [f('name')]: name,
                    [f('harbour')]: harbour,
                    [f('sailed_on')]: day,
                },
                relations: {},
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        }
        /** The company's page, and one of its reports opened from its link. */
        const opened = async (title) => {
            const page = await w.visit(w.recordUrl('legal_entity', agent_world_js_1.COMPANY, { inquiry: '' }));
            const href = [
                ...page.html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gu),
            ].find(([, , words]) => words === title)?.[1];
            strict_1.default.ok(href, title);
            return new URL(href.replaceAll('&amp;', '&'), w.app.baseUrl).toString();
        };
        const sourceUrl = (report) => (0, source_report_designs_js_1.booksReportUrl)(w.app.baseUrl, report, agent_world_js_1.COMPANY);
        /** The form of a report, with these boxes typed over, sent. */
        const ask = async (from, button, typed) => {
            const form = (0, page_form_js_1.formWith)(from.html, button);
            for (const name of Object.keys(typed))
                strict_1.default.ok(name in form, `the page has no ${name}`);
            return w.visit(`${w.app.baseUrl}/?${new URLSearchParams({ ...form, ...typed }).toString()}`);
        };
        const boxes = (page, button, names) => {
            const form = (0, page_form_js_1.formWith)(page.html, button);
            return names.map((name) => form[name]);
        };
        const BOOKS = {
            button: 'Run report',
            names: ['inquiry.from', 'inquiry.asOf'],
        };
        const SOURCE = {
            button: '<button>Show</button>',
            names: ['from', 'through'],
        };
        const REPORTS = [
            ['General ledger detail', 'From', BOOKS, /900\.00/u, '2026-07-01'],
            ['Income statement', 'From', BOOKS, /970\.00/u, '2026-07-01'],
            [
                'Balance sheet',
                'Compare with the day before',
                BOOKS,
                /975\.00/u,
                '2026-07-01',
            ],
            [BY_ACCOUNT, 'From', SOURCE, /970\.00/u, '2027-01-01'],
            [CASH, 'From', SOURCE, /970\.00/u, '2027-01-01'],
        ];
        const nameOf = (report) => typeof report === 'string' ? report : String(report.label);
        const open = async (report) => w.visit(typeof report === 'string'
            ? await opened(report)
            : sourceUrl(report));
        for (const [report, box, { button, names }, figure] of REPORTS)
            await t.test(`${nameOf(report)}: 31 December, by its last day alone`, async () => {
                const first = await open(report);
                const [from, through] = boxes(first, button, names);
                strict_1.default.equal(through, TODAY);
                const page = await ask(first, button, {
                    // What a report opens with is its own; here it is 1 January.
                    ...(from !== '2027-01-01' && { [names[0]]: '2027-01-01' }),
                    [names[1]]: YEAR_END,
                });
                strict_1.default.equal(page.status, 200, page.text.slice(0, 800));
                strict_1.default.deepEqual(boxes(page, button, names), [
                    '2026-01-01',
                    YEAR_END,
                ]);
                strict_1.default.ok(page.text.includes(MOVED(box, '2027-01-01', YEAR_END, '2026-01-01')), page.text.slice(-1500));
                strict_1.default.match(page.text, figure);
                strict_1.default.doesNotMatch(page.text, /Report unavailable|View not available/u);
                // Both days typed: the same figures, and nothing is said.
                const both = await ask(page, button, {});
                strict_1.default.doesNotMatch(both.text, /It was moved to/u);
                strict_1.default.match(both.text, figure);
                // An ordinary day stays what it was.
                const ordinary = await ask(first, button, {
                    [names[0]]: '2026-12-01',
                    [names[1]]: '2026-12-21',
                });
                strict_1.default.deepEqual(boxes(ordinary, button, names), [
                    '2026-12-01',
                    '2026-12-21',
                ]);
                strict_1.default.doesNotMatch(ordinary.text, /It was moved to/u);
                strict_1.default.match(ordinary.text, /900\.00/u);
            });
        await t.test('a day that cannot be is refused in its box, and what was typed stays', async () => {
            for (const [report, , { button, names }] of REPORTS) {
                const first = await open(report);
                const page = await ask(first, button, {
                    [names[0]]: '2026-02-30',
                    [names[1]]: YEAR_END,
                });
                strict_1.default.deepEqual(boxes(page, button, names), ['2026-02-30', YEAR_END], nameOf(report));
                const refused = new RegExp(`name="${names[0].replace('.', '\\.')}" value="2026-02-30" aria-invalid="true"[^>]*></label><small[^>]*>Give a day that exists`, 'u');
                strict_1.default.match(page.html, refused, nameOf(report));
                strict_1.default.doesNotMatch(page.text, /Report unavailable|View not available/u);
            }
            // Nothing stands before the year 1 for what starts from a day before.
            const early = await ask(await open(CASH), SOURCE.button, {
                from: '0001-01-01',
                through: '0001-01-01',
            });
            strict_1.default.match(early.text, /Give the first and the last day/u);
            const sheet = await open('Balance sheet');
            const never = await ask(sheet, BOOKS.button, {
                'inquiry.asOf': '0001-01-01',
            });
            strict_1.default.match(never.text, /There is no report for this day\. Choose another one\./u);
            strict_1.default.deepEqual(boxes(never, BOOKS.button, BOOKS.names), [
                '2027-01-01',
                '0001-01-01',
            ]);
        });
        const trips = `${w.app.baseUrl}/?${new URLSearchParams({
            surface: String(BY_HARBOUR.reportId).replace(':report.custom_', ':surface.custom_report_'),
            [`${monthly_books_world_js_1.NS}:parameter.${FERRY}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }).toString()}`;
        const [since, until] = [
            `${f('sailed_on')}.from`,
            `${f('sailed_on')}.until`,
        ];
        const APPLY = 'Apply filters';
        await t.test('a report over a record type of the company', async () => {
            const first = await w.visit(trips);
            strict_1.default.equal(first.status, 200, first.text.slice(0, 800));
            strict_1.default.match(first.text, /north 2 .*south 1 /u);
            // "Before" is not counted any more: before 1 January is all of 2026.
            const page = await ask(first, APPLY, {
                [since]: '2027-01-01',
                [until]: '2027-01-01',
            });
            strict_1.default.equal(page.status, 200, page.text.slice(0, 800));
            strict_1.default.deepEqual(boxes(page, APPLY, [since, until]), [
                '2026-01-01',
                '2027-01-01',
            ]);
            strict_1.default.ok(page.text.includes(MOVED('From', '2027-01-01', YEAR_END, '2026-01-01')), page.text.slice(-1200));
            strict_1.default.match(page.text, /north 2 /u);
            strict_1.default.doesNotMatch(page.text, /south 1 /u);
            const ordinary = await ask(first, APPLY, {
                [since]: '2026-12-01',
                [until]: '2027-01-02',
            });
            strict_1.default.match(ordinary.text, /north 1 .*south 1 /u);
            strict_1.default.doesNotMatch(ordinary.text, /It was moved to/u);
            const half = await ask(first, APPLY, { [until]: '2027-01-01' });
            strict_1.default.equal(half.status, 422);
            strict_1.default.match((0, visible_text_js_1.pageText)(half.html), /Give this day too, or leave both empty\./u);
            strict_1.default.deepEqual(boxes(half, APPLY, [since, until]), [
                '',
                '2027-01-01',
            ]);
        });
        await t.test('the file, the next page and what stands behind a figure, after a day was moved', async () => {
            for (let n = 0; n < 60; n += 1) {
                const made = await w.world.invoke(`${FERRY}_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [f('name')]: `Tour ${String(n)}`,
                        [f('harbour')]: `Quay ${String(n).padStart(2, '0')}`,
                        [f('sailed_on')]: '2026-05-05',
                    },
                    relations: {},
                });
                strict_1.default.equal(made.outcome, 'succeeded');
            }
            const page = await ask(await w.visit(trips), APPLY, {
                [since]: '2027-01-01',
                [until]: '2027-01-01',
            });
            const link = (html, words) => {
                const href = [
                    ...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gu),
                ].find(([, , text]) => text === words)?.[1];
                strict_1.default.ok(href, `the page has no "${words}"`);
                return new URL(href.replaceAll('&amp;', '&'), w.app.baseUrl).toString();
            };
            const second = await w.visit(link(page.html, 'Next page'));
            strict_1.default.equal(second.status, 200, second.text.slice(0, 600));
            strict_1.default.match(second.text, /quay 59 1 /u);
            strict_1.default.doesNotMatch(second.text, /Results changed/u);
            strict_1.default.match(second.text, /All groups 62/u);
            const file = await fetch(link(page.html, 'Export CSV'), {
                headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const text = await file.text();
            strict_1.default.equal(file.status, 200, text.slice(0, 400));
            strict_1.default.match(file.headers.get('content-type') ?? '', /text\/csv/u);
            const lines = text.toLowerCase().split('\r\n');
            strict_1.default.equal(lines.filter((one) => /quay \d\d/u.test(one)).length, 60);
            strict_1.default.ok(lines.some((one) => /north.*\b2\b/u.test(one)), text);
            strict_1.default.ok(!text.toLowerCase().includes('south'), 'another year');
            // The figure "2" of North opens its two trips, and says the days.
            const north = />north<\/td><td[^>]*><a\b[^>]*href="([^"]+)"/u.exec(second.html + page.html)?.[1];
            strict_1.default.ok(north, 'the figure of North opens nothing');
            const behind = await w.visit(new URL(north.replaceAll('&amp;', '&'), w.app.baseUrl).toString());
            strict_1.default.match(behind.text, /2 records/u);
            strict_1.default.match(behind.text, /It was moved to 2026-01-01/u);
            // The same over an engine's rows, whose file has the days on it.
            const cash = await ask(await open(CASH), SOURCE.button, {
                from: '2027-01-01',
                through: YEAR_END,
            });
            const sheet = await fetch(link(cash.html, 'Export CSV'), {
                headers: { cookie: 'northstar-demo-actor=manager' },
            });
            strict_1.default.equal(sheet.status, 200);
            const rows = await sheet.text();
            strict_1.default.match(rows, /"2026-01-01","2026-12-31"/u);
            strict_1.default.match(rows, /It was moved to 2026-01-01/u);
            strict_1.default.match(rows, /970\.00/u);
        });
        // From here on the book year of the company begins in July.
        await w.pool.query('INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$1)', [agent_world_js_1.COMPANY, w.tenantId, w.environmentId]);
        await w.pool.query(`INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary,fiscal_year_start_month)
           VALUES ($1,$2,1,'2020-01-01T00:00Z','UTC','00:00',7)`, [w.tenantId, agent_world_js_1.COMPANY]);
        await t.test('a book year that begins in July', async () => {
            for (const [report, box, { button, names }, , opens] of REPORTS) {
                const first = await open(report);
                strict_1.default.equal(boxes(first, button, names)[1], TODAY, nameOf(report));
                const page = await ask(first, button, {
                    [names[0]]: opens,
                    [names[1]]: '2026-06-30',
                });
                strict_1.default.deepEqual(boxes(page, button, names), ['2025-07-01', '2026-06-30'], nameOf(report));
                strict_1.default.ok(page.text.includes(MOVED(box, opens, '2026-06-30', '2025-07-01')), page.text.slice(-1500));
                strict_1.default.match(page.text, /75\.00/u, nameOf(report));
            }
            const page = await ask(await w.visit(trips), APPLY, {
                [since]: '2027-01-01',
                [until]: '2026-07-01',
            });
            strict_1.default.deepEqual(boxes(page, APPLY, [since, until]), [
                '2025-07-01',
                '2026-07-01',
            ]);
            // The spring's tours stand in it too.
            strict_1.default.match(page.text, /north 1 /u);
        });
    });
});
