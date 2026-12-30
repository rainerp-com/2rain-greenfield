"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SALES-TAX-T8: the tax report's address, its sentences and its spreadsheet.
 * Every amount and name is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const tax_report_js_1 = require("../../apps/web/src/tax-report.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const COMPANY = '10000000-0000-4000-8000-000000000001';
const ACCOUNT = '20000000-0000-4000-8000-000000000001';
const report = (over = {}) => ({
    kind: 'report',
    meta: {
        company: COMPANY,
        from: '2026-01-01',
        through: '2026-03-31',
        opened: false,
        booksStart: '2020-01-01',
        closedThrough: null,
        zone: 'UTC',
        boundary: '00:00:00',
        readInstant: '2026-04-01T00:00:00Z',
    },
    currencies: { CAD: 2 },
    sales: [
        {
            currency: 'CAD',
            all: '400.01',
            sold: '-99.99',
            bare: '500.00',
            bareCount: 1,
        },
    ],
    taxes: [
        {
            currency: 'CAD',
            tax: 'tax-a',
            label: '=Tax "A", <b>',
            place: '+Place',
            taxed: '-99.99',
            untaxed: '0.00',
            collected: '-10.00',
            claimed: '0.00',
            claimedByHand: '0.00',
            difference: '-10.00',
            unclaimed: '0.00',
        },
    ],
    accounts: [
        {
            currency: 'CAD',
            account: ACCOUNT,
            code: '2100',
            label: 'tax payable',
            collects: true,
            bills: '-10.00',
            hand: '0.00',
            opening: '0.00',
            movement: '-10.00',
            difference: '0.00',
        },
    ],
    earlyCount: 0,
    early: [],
    brokenCount: 0,
    broken: [],
    ties: true,
    behind: null,
    unposted: { counts: [], rows: [] },
    ...over,
});
const broken = {
    currency: 'CAD',
    why: 'differs',
    day: '2026-01-15',
    entry: '1',
    void: false,
    tax: 'tax-a',
    label: 'Tax A',
    account: '2100',
    collects: true,
    stored: '10.00',
    booked: '9.00',
    document: null,
};
const links = { typeName: () => 'Invoice', link: () => '/?bill' };
const at = (address) => (0, tax_report_js_1.readTaxReportAsk)(new URL(address, 'http://localhost'));
(0, node_test_1.default)('the address holds one company, period and figure, and reads back the same', () => {
    const ask = {
        company: COMPANY,
        from: '2026-01-01',
        through: '2026-03-31',
        behind: {
            figure: 'collected',
            currency: 'CAD',
            tax: 'tax-a',
            account: null,
        },
        page: 2,
        output: 'page',
    };
    strict_1.default.deepEqual(at((0, tax_report_js_1.taxReportHref)(ask)), ask);
    const account = {
        ...ask,
        behind: { figure: 'hand', currency: 'CAD', tax: null, account: ACCOUNT },
        page: 1,
        output: 'csv',
    };
    strict_1.default.deepEqual(at((0, tax_report_js_1.taxReportHref)(account)), account);
    for (const address of [
        '/?taxReport=&company=a&company=b',
        '/?taxReport=&figure=toString&currency=CAD',
        '/?taxReport=&figure=collected',
        '/?taxReport=&figure=hand&currency=CAD',
        '/?taxReport=&page=0',
        '/?taxReport=&output=xml',
    ])
        strict_1.default.equal(at(address), null, address);
});
(0, node_test_1.default)('a figure below zero stays a number in the spreadsheet, a name never starts a formula', () => {
    const csv = (0, tax_report_js_1.taxReportCsv)(report(), '@Company', () => 'Invoice', null);
    strict_1.default.match(csv, /\r\nCAD,"'=Tax ""A"", <b>",'\+Place,-99\.99,0\.00,-10\.00,0\.00,0\.00,-10\.00,0\.00\r\n/u);
    strict_1.default.match(csv, /^Tax report,'@Company\r\n/u);
});
(0, node_test_1.default)('the spreadsheet says that the books do not agree, and names what', () => {
    const csv = (0, tax_report_js_1.taxReportCsv)(report({ ties: false, brokenCount: 1, broken: [broken] }), 'Company', () => 'Invoice', null);
    strict_1.default.match(csv, /Agrees with the books,No/u);
    strict_1.default.match(csv, /A document you may not open holds CAD 10\.00 of Tax A, on sales, but/u);
});
(0, node_test_1.default)('the rows behind a figure are exported with their total', () => {
    const csv = (0, tax_report_js_1.taxReportCsv)(report({
        behind: {
            count: 1,
            sum: '-10.00',
            page: 1,
            pages: 1,
            rows: [
                {
                    day: '2026-01-15',
                    entry: '7',
                    origin: 'bills',
                    void: true,
                    source: true,
                    amount: '-10.00',
                    document: { type: 't', record: COMPANY, number: 'IN-1' },
                },
            ],
        },
    }), 'Company', () => 'Invoice', { figure: 'collected', currency: 'CAD', tax: 'tax-a', account: null });
    strict_1.default.match(csv, /2026-01-15,7,Invoice IN-1,Voided,CAD,-10\.00\r\n/u);
    strict_1.default.match(csv, /Total,,,,CAD,-10\.00\r\n/u);
});
(0, node_test_1.default)('each way not to tie has its own sentence', () => {
    const say = (why) => (0, tax_report_js_1.brokenSentence)({ ...broken, why }, 'Invoice IN-1');
    strict_1.default.equal(say('differs'), 'Invoice IN-1 holds CAD 10.00 of Tax A, on sales, but the books hold 9.00 on account 2100.');
    strict_1.default.match(say('noStoredTax'), /no such tax is stored with it/u);
    strict_1.default.match(say('noEntry'), /it is not in the books/u);
    strict_1.default.match(say('noVoidEntry'), /was voided, but the books still hold/u);
});
(0, node_test_1.default)('the page escapes names and never says that broken books agree', () => {
    const ask = at(`/?taxReport=&company=${COMPANY}`);
    const companies = [{ recordId: COMPANY, label: 'Harbour' }];
    const good = (0, component_registry_js_1.taxReportBody)(ask, report(), companies, links).html;
    strict_1.default.match(good, /data-tax-tie="agrees"/u);
    strict_1.default.doesNotMatch(good, /<b>/u);
    const bad = (0, component_registry_js_1.taxReportBody)(ask, report({ ties: false, brokenCount: 51, broken: [broken] }), companies, links).html;
    strict_1.default.doesNotMatch(bad, /data-tax-tie="agrees"/u);
    strict_1.default.match(bad, /A document you may not open holds CAD 10\.00 of Tax A/u);
    strict_1.default.match(bad, /And 50 more\./u);
    strict_1.default.ok(bad.indexOf('data-tax-tie="differs"') < bad.indexOf('data-tax-currency'), 'the figures stand above the warning');
});
(0, node_test_1.default)('the file holds every figure and every sentence that the page holds', () => {
    const named = (number) => ({
        type: 't',
        record: COMPANY,
        number,
    });
    const whole = report({
        taxes: [
            {
                ...report().taxes[0],
                label: 'Tax A',
                place: 'Place 1',
                taxed: '101.01',
                untaxed: '102.02',
                collected: '103.03',
                claimed: '104.04',
                claimedByHand: '108.80',
                difference: '105.05',
                unclaimed: '106.06',
            },
        ],
        accounts: [
            {
                ...report().accounts[0],
                bills: '107.07',
                hand: '108.08',
                opening: '109.09',
                movement: '110.10',
                difference: '111.11',
            },
        ],
        ties: false,
        brokenCount: 52,
        broken: [{ ...broken, document: named('IN-1') }],
        earlyCount: 53,
        early: [
            {
                currency: 'CAD',
                day: '2019-12-30',
                stored: '14.14',
                document: named('IN-2'),
            },
        ],
        unposted: {
            counts: [{ currency: 'CAD', reason: 'noDisposition', count: 54 }],
            rows: [
                {
                    currency: 'CAD',
                    reason: 'noDisposition',
                    day: '2026-02-03',
                    document: named('IN-3'),
                },
            ],
        },
    });
    const ask = at(`/?taxReport=&company=${COMPANY}`);
    const { html } = (0, component_registry_js_1.taxReportBody)(ask, whole, [{ recordId: COMPANY, label: 'Harbour' }], links);
    const csv = (0, tax_report_js_1.taxReportCsv)(whole, 'Harbour', () => 'Invoice', null)
        .replaceAll('""', '"')
        .replaceAll(/[",\r\n]+/gu, ' ');
    // What a person reads, piece by piece, without the form and the ways on.
    const pieces = html
        .slice(html.indexOf('data-tax-tie'))
        .replace(/^[^>]*>/u, '')
        .split(/<\/?(?:td|th|li|h2|h3|p|section|ul|table|tr|thead|tbody|div)\b[^>]*>/u)
        .map((piece) => (0, visible_text_js_1.withoutTags)(piece)
        .replaceAll('&#39;', "'")
        .replaceAll('&quot;', '"')
        .replaceAll(/[",\s]+/gu, ' ')
        .trim())
        .filter(Boolean);
    strict_1.default.ok(pieces.length > 50, String(pieces.length));
    // Said by the page's own head, or by the file in its own words.
    const own = [
        'Nothing here is counted above.',
        'Compared with the books',
        'Place',
        'CAD',
    ];
    const missing = pieces.filter((piece) => !own.includes(piece) &&
        !csv.includes(piece) &&
        !csv.includes(piece.replace(/\.$/u, '')) &&
        // A named list item: each of its words stands in the file.
        !piece
            .replace(/\.$/u, '')
            .split(/[:.]? /u)
            .every((word) => csv.includes(word)));
    strict_1.default.deepEqual(missing, [], 'the file leaves out what the page holds');
});
(0, node_test_1.default)('a sale without any tax in its period stands in the file', () => {
    const csv = (0, tax_report_js_1.taxReportCsv)(report({
        taxes: [],
        accounts: [],
        sales: [
            {
                currency: 'CAD',
                all: '500.00',
                sold: '500.00',
                bare: '0.00',
                bareCount: 0,
            },
        ],
    }), 'Harbour', () => 'Invoice', null);
    strict_1.default.match(csv, /CAD,All sales,500\.00\r\n/u, 'the file leaves out the sales of the page');
});
(0, node_test_1.default)('page, print and file say what the accountant decides, and claim nothing', () => {
    const companies = [{ recordId: COMPANY, label: 'Harbour' }];
    const texts = [
        ...['page', 'print'].map((output) => (0, component_registry_js_1.taxReportBody)(at(`/?taxReport=&company=${COMPANY}&output=${output}`), report(), companies, links).html),
        (0, tax_report_js_1.taxReportCsv)(report(), 'Harbour', () => 'Invoice', null),
    ];
    for (const text of texts) {
        for (const said of [
            'Your accountant decides',
            'Which day counts',
            'void, a credit or a late bill',
            'Sales at a rate of 0',
            'also when it is not paid',
            'Made on ',
            'Entries by hand and tax brought over are not in these figures',
            '1 document has no tax answer',
        ])
            strict_1.default.ok(text.includes(said), `not said: ${said}`);
        strict_1.default.doesNotMatch(text.replaceAll(/<[^>]*>/gu, ' '), /Collected|claimed back/iu, 'a bill is said to be paid or claimed');
    }
});
(0, node_test_1.default)('a bill older than the books: page, print and file ask the accountant, and none says what to report', () => {
    const older = report({
        earlyCount: 1,
        early: [
            { currency: 'CAD', day: '2019-12-30', stored: '14.00', document: null },
        ],
    });
    const texts = [
        ...['page', 'print'].map((output) => (0, component_registry_js_1.taxReportBody)(at(`/?taxReport=&company=${COMPANY}&output=${output}`), older, [{ recordId: COMPANY, label: 'Harbour' }], links).html),
        (0, tax_report_js_1.taxReportCsv)(older, 'Harbour', () => 'Invoice', null),
    ];
    for (const text of texts) {
        strict_1.default.ok(text.includes('no figure here counts them. Ask your accountant whether their tax was already reported and whether the opening entry already holds it.'), 'a bill older than the books comes without the question for the accountant');
        strict_1.default.doesNotMatch(text.replaceAll(/<[^>]*>/gu, ' '), /\b(?:report|file|declare|pay|bring) (?:their|this|the|your|it)\b/iu, 'a person is told what to report');
    }
});
(0, node_test_1.default)('the file says not to use figures that do not agree, as the page and the print do', () => {
    const wrong = report({ ties: false, brokenCount: 1, broken: [broken] });
    const said = 'Do not use these figures before this is cleared up. Ask whoever keeps the books.';
    for (const output of ['page', 'print'])
        strict_1.default.ok((0, component_registry_js_1.taxReportBody)(at(`/?taxReport=&company=${COMPANY}&output=${output}`), wrong, [], links).html.includes(said));
    const file = (of) => (0, tax_report_js_1.taxReportCsv)(of, 'Harbour', () => 'Invoice', null);
    strict_1.default.ok(file(wrong).includes(said), 'the file does not say that its figures are not to be used');
    strict_1.default.ok(!file(report()).includes(said), 'good figures are warned about');
});
(0, node_test_1.default)('only the month of today is called the current month', () => {
    const said = (address, opened) => /<p data-tax-opened>([^<]*)<\/p>/u.exec((0, component_registry_js_1.taxReportBody)(at(`/?taxReport=&company=${COMPANY}${address}`), report({ meta: { ...report().meta, opened } }), [], links).html)?.[1];
    strict_1.default.equal(said('', true), 'This is the current month. Choose other days for another period.');
    strict_1.default.equal(said('&through=2026-02-20', true), 'This is the month of the last day. Choose other days for another period.', 'another month is called the current month');
    strict_1.default.equal(said('&from=2026-02-01&through=2026-02-20', false), undefined);
});
(0, node_test_1.default)('too many bills: no figure, and the longest period that works', () => {
    const said = (longest) => (0, component_registry_js_1.taxReportBody)(at(`/?taxReport=&company=${COMPANY}`), { kind: 'narrow', from: '2026-01-01', longest }, [], links).html;
    strict_1.default.match(said('2026-02-19'), /From 2026-01-01 the longest period that works ends on 2026-02-19\./u);
    strict_1.default.match(said(null), /Choose a shorter period\./u);
});
(0, node_test_1.default)('the page is composed in the local demo and not in the real sign-in', () => {
    const source = (name) => (0, node_fs_1.readFileSync)(`apps/api/src/${name}`, 'utf8');
    strict_1.default.doesNotMatch(source('pilot-composition-root.ts'), /taxReport/u);
    strict_1.default.match(source('composition-root.ts'), /identityMode === 'LOCAL_DEMO' && \{\s*taxSettings: runtime\.taxSettings,\s*taxReasons: runtime\.taxReasons,\s*draftProofs: runtime\.draftProofs,\s*taxReport: runtime\.taxReport,\s*\}/u);
});
