"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-745 (estimate 90 s)
/**
 * The limits of a company's AI on the page of that company, all of it from the
 * general blocks: the list is a part an engine fills, "Add" and "Lift" are two
 * buttons the company put there in Customize. An owner of the business adds and
 * lifts. Somebody with every other right sees the list and has no button, and a
 * press sent by hand is refused, also when the right goes away in between.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const ai_limit_buttons_js_1 = require("../helpers/ai-limit-buttons.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const ledger_file_world_js_1 = require("../helpers/ledger-file-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const not_an_owner_js_1 = require("../helpers/not-an-owner.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const NOT_THEIRS = 'Only an owner of the business adds and lifts the limits of the AI. Nothing was changed.';
const NO_LIMIT = 'No limit is set. The AI may do everything';
(0, node_test_1.default)('an owner adds and lifts the limits of the AI on the page of the company', { timeout: 600_000 }, async (t) => {
    const chain = (0, ai_limit_buttons_js_1.aiLimitButtons)((0, monthly_books_world_js_1.booksAuthored)([]));
    const [add, lift] = chain.map(({ actionId }) => actionId);
    await (0, monthly_books_world_js_1.withMonthlyBooks)('ai-limits-button', chain, async (books) => {
        const w = await (0, ledger_file_world_js_1.ledgerFileWorld)(books);
        const [mill, other] = [
            await w.company('MILL', 'River Mill'),
            await w.company('BARN', 'Old Barn'),
        ];
        const pageOf = (company) => `/?${new URLSearchParams({
            surface: not_an_owner_js_1.COMPANY_PAGE,
            record: company,
        }).toString()}`;
        const as = (actor, company = mill) => {
            const headers = { cookie: `northstar-demo-actor=${actor}` };
            const http = (0, engine_press_js_1.engineHttp)(w.app.baseUrl, headers);
            const page = pageOf(company);
            return {
                page: async () => (await fetch(new URL(page, w.app.baseUrl), { headers })).text(),
                open: (action, on) => http.open(page, action, on),
                review: (typed) => http.review(page, add, typed),
                yes: (html) => http.post(page, (0, engine_press_js_1.engineForm)(html, 'review')),
            };
        };
        const kept = async (company = mill) => (await w.pool.query('SELECT limit_id,lifted_at IS NOT NULL AS lifted FROM platform.agent_limits WHERE company_id=$1 ORDER BY added_at', [company])).rows;
        const ORDERS = {
            how: 'ask',
            deeds: 'moneyMoving',
            records: `${monthly_books_world_js_1.NS}:entity.purchase_order`,
            when: 'always',
            above: '5000',
            currency: 'CAD',
        };
        const owner = as('manager');
        await t.test('nothing is set, and the page says what that means', async () => {
            const html = await owner.page();
            const words = (0, visible_text_js_1.visibleText)(html);
            strict_1.default.ok(words.includes(NO_LIMIT), words.slice(0, 3000));
            strict_1.default.ok(html.includes(not_an_owner_js_1.ADD_LIMIT));
        });
        await t.test('an owner adds one; the same form twice adds one', async () => {
            const form = await owner.open(add);
            strict_1.default.equal(form.status, 200, (0, visible_text_js_1.visibleText)(form.html).slice(0, 600));
            for (const word of [
                'Asks first',
                'Never does it',
                '>Purchase order<',
            ])
                strict_1.default.ok(form.html.includes(word), word);
            for (const [wrong, says] of [
                [{ above: '10', currency: '' }, /with its currency/u],
                [{ deeds: 'signForBusiness' }, /Choose what the limit is about/u],
                [{ records: 'x:nothing' }, /Choose which records/u],
            ]) {
                const refused = await owner.review({ ...ORDERS, ...wrong });
                strict_1.default.match((0, visible_text_js_1.visibleText)(refused.html), says);
            }
            const review = await owner.review(ORDERS);
            const words = (0, visible_text_js_1.visibleText)(review.html);
            strict_1.default.match(words, /Only above\s*5,000\.00 CAD/u);
            strict_1.default.match(words, /for the AI of everybody in this company/u);
            const done = await owner.yes(review.html);
            strict_1.default.match((0, visible_text_js_1.visibleText)(done.html), /This holds now\./u);
            await owner.yes(review.html);
            strict_1.default.equal((await kept()).length, 1);
            const page = (0, visible_text_js_1.visibleText)(await owner.page());
            strict_1.default.match(page, /Asks first\s*Money, stock and postings\s*Purchase order\s*Always\s*5,000\.00 CAD/u);
            // Another company of the same owner has limits of its own.
            strict_1.default.ok((0, visible_text_js_1.visibleText)(await as('manager', other).page()).includes(NO_LIMIT));
        });
        await t.test('who is no owner sees it and cannot change it', async () => {
            const principal = await w.as('buyer', (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId));
            await (0, not_an_owner_js_1.notAnOwner)(w.pool, w, principal);
            const buyer = as('buyer');
            const html = await buyer.page();
            strict_1.default.match((0, visible_text_js_1.visibleText)(html), /5,000\.00 CAD/u);
            for (const label of [not_an_owner_js_1.ADD_LIMIT, not_an_owner_js_1.LIFT_LIMIT])
                strict_1.default.ok(!html.includes(label), label);
            const limit = (await kept())[0].limit_id;
            for (const pressed of [
                await buyer.open(add),
                await buyer.review(ORDERS),
                await buyer.open(lift, limit),
                // The form an owner filled in, sent by somebody else.
                await buyer.yes((await owner.review(ORDERS)).html),
                await buyer.yes((await owner.open(lift, limit)).html),
            ]) {
                strict_1.default.ok(pressed.status >= 403, String(pressed.status));
                strict_1.default.ok((0, visible_text_js_1.visibleText)(pressed.html).includes(NOT_THEIRS));
            }
            strict_1.default.deepEqual(await kept(), [{ limit_id: limit, lifted: false }]);
        });
        await t.test('an owner lifts it, once, and it stays on record', async () => {
            const limit = (await kept())[0].limit_id;
            strict_1.default.ok((await owner.page()).includes(not_an_owner_js_1.LIFT_LIMIT));
            // The limit of one company is not there on the page of another.
            const elsewhere = await as('manager', other).open(lift, limit);
            strict_1.default.equal(elsewhere.status, 404);
            const review = await owner.open(lift, limit);
            strict_1.default.match((0, visible_text_js_1.visibleText)(review.html), /This limit ends now/u);
            const done = await owner.yes(review.html);
            strict_1.default.match((0, visible_text_js_1.visibleText)(done.html), /It does not hold any more/u);
            const again = await owner.yes(review.html);
            strict_1.default.match((0, visible_text_js_1.visibleText)(again.html), /does not hold any more/u);
            strict_1.default.deepEqual(await kept(), [{ limit_id: limit, lifted: true }]);
            strict_1.default.ok((0, visible_text_js_1.visibleText)(await owner.page()).includes(NO_LIMIT));
        });
    });
});
