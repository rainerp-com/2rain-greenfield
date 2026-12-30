"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.JOURNEY_LIMIT = exports.BOOKING = exports.UNIT = exports.CUSTOMER = exports.VISIT = exports.assertRefusals = exports.wall = exports.VISIT_HOLD = exports.RECEIPT_DESIGN = exports.VISIT_FEE_RULE = exports.VISIT_DAILY_RULE = exports.VISIT_SIGNED_DESIGN = exports.VISIT_STOCK_DESIGN = exports.VISIT_MONEY_DESIGN = exports.VISIT_DESIGN = exports.AGREEMENT = void 0;
exports.visitClicks = visitClicks;
exports.visitCompany = visitCompany;
exports.clickBooks = clickBooks;
exports.clickCustomer = clickCustomer;
exports.clickTool = clickTool;
exports.clickQuote = clickQuote;
exports.clickMove = clickMove;
exports.clickBooking = clickBooking;
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const staff_browser_fixture_js_1 = require("./staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("./staff-worker-process.js");
const owner_clicks_deposit_js_1 = require("./owner-clicks-deposit.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const owner_clicks_rental_designs_js_1 = require("./owner-clicks-rental-designs.js");
exports.AGREEMENT = Object.freeze({
    title: 'Service agreement',
    consent: {
        title: 'Service agreement consent',
        text: 'I agree to the terms of this service agreement.',
    },
});
/** The one form. The role named to approve is one nobody holds. */
exports.VISIT_DESIGN = {
    ...owner_clicks_rental_designs_js_1.BOOKED_RECORD_DESIGN,
    entry: 'Visit',
    name: 'Tool',
    title: 'Tool and Visit: new record types and 16 more changes',
    fields: [
        ['Booking record name', 'Visit'],
        ['Customer record type', 'Party'],
        ['Customer link name', 'Customer'],
        ['Name of what is booked', 'Tool'],
        ['Stages', 'Quote, approval, contract, close'],
        ['Who approves the quote', 'Admin'],
        ['May the person who asks also approve it', 'No, somebody else decides'],
        ['Amount 1 name (optional)', 'Agreed price'],
        ['Amount 2 name (optional)', 'Deposit'],
        ['Stock', 'Hand over and Return move one unit of stock'],
        [
            'Document to sign',
            'Contract waits until the customer has signed a document',
        ],
        ['Document name', exports.AGREEMENT.title],
        ['Text printed under the name', 'We provide what is named here.'],
        [
            'Fields to print, one name on each line',
            'Name\nCurrency\nStarts at\nEnds at\nAgreed price\nDeposit',
        ],
        ['The document’s number, printed at the top', 'Name'],
        [
            'The customer signs as, such as Customer for a private person or Authorized representative for a company',
            'Customer',
        ],
        ['Consent title', exports.AGREEMENT.consent.title],
        [
            'What the customer agrees to when signing, in your own words (20 to 4000 characters)',
            exports.AGREEMENT.consent.text,
        ],
    ],
    says: [
        'Each of the Visit can also carry these amounts, in its own currency: Agreed price, Deposit.',
        'given by somebody in the staff role “Admin”. The person who asks cannot give it.',
        'while nobody holds it, requests wait, unless the owner is the only person who may approve.',
        'Tool can be held, confirmed or moved only while the record is Contracted.',
        'Contract is refused until Customer signature is signed on a document made from the record as it is then.',
    ],
};
/** The rental's own rules, for this record and what it books. */
const retold = (design) => {
    const said = (text) => text.replace('Rental orders', 'Visit').replace('of Machines', 'of Tool');
    return {
        ...design,
        entry: said(design.entry),
        section: said(design.section),
        fields: design.fields.map(([label, value]) => [label, said(value)]),
        says: design.says.map(said),
    };
};
const at = (label) => exports.VISIT_DESIGN.fields.findIndex(([name]) => name === label);
const [STOCK, SIGNING] = [at('Stock'), at('Document to sign')];
/** The same form with some of its boxes: what the approver reads of them. */
const part = (fields, changes, signed) => ({
    ...exports.VISIT_DESIGN,
    title: `Tool and Visit: new record types and ${String(changes)} more changes`,
    fields,
    says: exports.VISIT_DESIGN.says.filter((text) => signed || !text.includes('signature')),
});
const { fields } = exports.VISIT_DESIGN;
/** Neither stock nor a document to sign. */
exports.VISIT_MONEY_DESIGN = part(fields.slice(0, STOCK), 8, false);
/** With stock, no document. */
exports.VISIT_STOCK_DESIGN = part(fields.slice(0, SIGNING), 12, false);
/** With a document, no stock. */
exports.VISIT_SIGNED_DESIGN = part([...fields.slice(0, STOCK), ...fields.slice(SIGNING)], 12, true);
/** What bills a visit: the day price and the fee, then the receipt. */
exports.VISIT_DAILY_RULE = retold(owner_clicks_rental_designs_js_1.DAILY_RULE_DESIGN);
exports.VISIT_FEE_RULE = retold(owner_clicks_rental_designs_js_1.FEE_RULE_DESIGN);
exports.RECEIPT_DESIGN = owner_clicks_rental_designs_js_1.RENTAL_DESIGNS[3];
exports.VISIT_HOLD = {
    use: 'Hold it for a Visit (owed back, not income)',
};
/** Wall time in the business calendar, `minutes` from now. */
const wall = (minutes) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
})
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');
exports.wall = wall;
/** A refused page is answered 422, one that somebody overtook 409, and nothing
 * else is wrong in the browser. */
const assertRefusals = (o, count, who, overtaken = 0) => strict_1.default.deepEqual(o
    .problems()
    .map((problem) => problem.replace(/: https:.*$/u, ''))
    .sort(), [
    ...Array.from({ length: count }, () => '422 (Unprocessable Entity)'),
    ...Array.from({ length: overtaken }, () => '409 (Conflict)'),
]
    .flatMap((status) => [
    `answered ${status.slice(0, 3)} (Document)`,
    `answered ${status.slice(0, 3)} (document)`,
    `console error: Failed to load resource: the server responded with a status of ${status}`,
])
    .sort(), 'the browser reported other problems for ' + who);
exports.assertRefusals = assertRefusals;
_a = ['Visit 1', 'Customer A'], exports.VISIT = _a[0], exports.CUSTOMER = _a[1];
exports.UNIT = 'Pressure tester 1';
exports.BOOKING = ['Hold Tool', 'Confirm Tool', 'Hand over Tool'];
/** The clicks both journeys share, on one browser page. */
function visitClicks(o) {
    const visitOn = async (clicks) => {
        await clicks.home();
        await clicks.sidebar('Visit');
        await clicks.open(exports.VISIT);
    };
    const open = () => visitOn(o);
    const stands = async (stage) => strict_1.default.match(await o.text(), new RegExp(`${exports.VISIT} is ${stage}\\.`, 'u'), 'the record is not ' + stage);
    /** The page of this stage has none of these buttons. */
    const withheld = async (stage, names) => {
        await open();
        await stands(stage);
        for (const name of names)
            strict_1.default.ok(!(await o.offers(name)), `${stage} offers ${name}`);
    };
    // ---- Approve: a named role nobody holds, so the sole owner decides,
    // and the page says that nobody else checked it.
    const approve = async (reason) => {
        await open();
        await o.press('Approve');
        strict_1.default.equal(await o.heading(), 'Approve needs an approval', 'an approval given before still counts');
        await o.press('Ask for approval');
        strict_1.default.equal(await o.heading(), 'Approval asked for');
        await o.press('Back to record');
        await o.openWaiting();
        await o.approveWaiting(reason);
        strict_1.default.match(await o.text(), /Decision recorded\./u);
        await open();
        await o.press('Approve');
        strict_1.default.equal((await o.preview()).title, 'Confirm Approve');
        await o.press('Confirm Approve');
        strict_1.default.match(await o.text(), /Approved by the person who asked; nobody else checked it\./u);
    };
    const task = async (label, fields = []) => {
        await open();
        await o.press(label);
        for (const [name, value] of fields)
            await o.fill(name, value);
        await o.press('Review ' + label);
        const review = await o.text();
        await o.press('Confirm ' + label);
        strict_1.default.match(await o.text(), new RegExp(label + ': done', 'u'));
        return review;
    };
    return { approve, open, stands, task, visitOn, withheld };
}
/** Longer than any journey takes on a slow machine; what then still waits is
 * named by the last steps, or by the fixture's own closing limit. */
exports.JOURNEY_LIMIT = { timeout: 1_100_000 };
/**
 * A blank company through the deployed staff ERP, identity and worker (and,
 * for signing, the customer, scanner and sealer processes): the owner signs
 * in, clicks each design, sends, approves and sees it live, then `run`. What
 * the browser asked for is compared one for one with what arrived, and every
 * refusal is counted.
 */
async function visitCompany(t, choice, run) {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const mark = (phase) => {
        clock.mark(phase);
        choice.onMark?.(phase, clock.seconds[phase] ?? 0);
    };
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    const pages = {};
    let worker;
    let signing;
    const { refused = {}, overtaken = {} } = choice;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm, pool } = f;
            signing = f.signing;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close(), 'the owner’s browser');
            const clicksOn = async (who, on) => {
                const clicks = (pages[who] = (0, owner_clicks_js_1.ownerClicks)(on, realm.erpOrigin, realm.identityOrigin));
                await clicks.watch();
                return clicks;
            };
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            choice.onPage?.(page);
            requests.splice(0);
            const o = await clicksOn('owner', page);
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            mark('sign-in and warehouse');
            const goLive = async (design) => {
                const title = design.kind === 'form'
                    ? await (0, owner_clicks_designs_js_1.clickFormDesign)(o, design)
                    : design.kind === 'settlement'
                        ? await (0, owner_clicks_designs_js_1.clickSettlementDesign)(o, design)
                        : design.kind === 'record'
                            ? await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design)
                            : design.kind === 'clicked'
                                ? await design.click(o, page)
                                : await (0, owner_clicks_deposit_js_1.clickCreditUseDesign)(o, design);
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, design.entry);
                mark(title);
            };
            for (const design of choice.designs)
                await goLive(design);
            await (0, owner_clicks_designs_js_1.assertOwnApprovals)(pool, realm, choice.designs.length);
            await run({
                f,
                o,
                page,
                mark,
                tab: async () => {
                    const other = await page.context().newPage();
                    other.setDefaultTimeout(15000);
                    return clicksOn('tab', other);
                },
            });
            const { rows: size } = await pool.query(`SELECT ((SELECT sum(pg_database_size(oid)) FROM pg_database)
             + (SELECT sum(size) FROM pg_ls_waldir()))::bigint / 1048576 AS mb`);
            t.diagnostic('databases and write-ahead log, MB: ' + size[0].mb);
            for (const [who, clicks] of Object.entries(pages))
                (0, exports.assertRefusals)(clicks, refused[who] ?? 0, who, overtaken[who]);
            const all = Object.values(pages);
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, all.flatMap((clicks) => clicks.takeRequests()), all.flatMap((clicks) => clicks.aborted()));
            for (const clicks of all)
                clicks.stop();
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            // The owner's own rights send the document (DOC-GRANTS-1).
            ...(choice.signing && { signing: [] }),
            ...(choice.initial && { initial: choice.initial }),
            ...(choice.afterInstall && {
                afterInstall: (installed) => choice.afterInstall(debts, installed),
            }),
            onErpRequest: ({ method, path }) => {
                requests.push({ method, path });
            },
        });
    }
    catch (error) {
        t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
        t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
        if (signing)
            t.diagnostic('services: ' + String(signing.output()).slice(-4000));
        if (error instanceof Error)
            error.message += Object.entries(pages)
                .map(([who, clicks]) => `\nlast steps, ${who}:\n` + clicks.trace().slice(-12).join('\n'))
                .join('');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
        ...choice.debts,
    });
}
/** The company's books, open from 2020. */
async function clickBooks(o) {
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
}
async function clickCustomer(o) {
    await o.sidebar('Customers and suppliers');
    await o.press('New');
    await o.fill('Number', 'C-01');
    await o.fill('Name', exports.CUSTOMER);
    await o.press('Save');
}
/** One tool; `places` when it is a unit of stock. */
async function clickTool(o, places = []) {
    await o.sidebar('Tool');
    await o.press('New');
    await o.fill('Name', exports.UNIT);
    for (const [label, value] of places)
        await o.fill(label, value);
    await o.press('Save');
}
/** A quote of two days that began ten minutes ago, opened; its record ID. */
async function clickQuote(o) {
    await o.sidebar('Visit');
    await o.press('New');
    await o.fill('Name', exports.VISIT);
    await o.fill('Currency', 'CAD');
    await o.fill('Customer', exports.CUSTOMER);
    await o.fill('Starts at', (0, exports.wall)(-10));
    await o.fill('Ends at', (0, exports.wall)(2 * 24 * 60));
    await o.fill('Agreed price', '40.00');
    await o.fill('Deposit', '300.00');
    await o.press('Save');
    await visitClicks(o).open();
    return o.record();
}
/** An action of the record's stages, asked for and confirmed. */
async function clickMove(o, action) {
    await visitClicks(o).open();
    await o.press(action);
    await o.press(`Confirm ${action}`);
    strict_1.default.match(await o.text(), new RegExp(`${action} complete\\.`, 'u'));
}
/** Held from the first whole minute at least 45 seconds ahead, and confirmed;
 * the wait for its start. */
async function clickBooking(o) {
    const { task } = visitClicks(o);
    const opens = (0, exports.wall)(new Date().getSeconds() < 15 ? 1 : 2);
    await task('Hold Tool', [
        ['Start', opens],
        ['End', (0, exports.wall)(2 * 24 * 60)],
        ['Which Tool', exports.UNIT],
    ]);
    await task('Confirm Tool');
    return async () => {
        while ((0, exports.wall)(0) < opens)
            await new Promise((resolve) => setTimeout(resolve, 1000));
    };
}
