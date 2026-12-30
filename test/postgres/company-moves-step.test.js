"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-793 (estimate 300 s)
/**
 * INTERCO-STOCK-1 behind a company's own button, on a record type no line of
 * the program knows: a pottery notes who lends clay to whom, and puts "Send the
 * clay over" on that page in Customize. The general form asks, the general
 * review shows both companies, one yes moves the goods, and the button on the
 * stock document takes them back. 12 bags at 4.90 are 58.80; 5 of them 24.50.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_price_design_js_1 = require("../helpers/bill-price-design.js");
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
const company_move_world_js_1 = require("../helpers/company-move-world.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const N = 'northstar.app:';
const LOANS = 'custom_clay_loans';
/** The company's own record that brings the clay in at a cost. */
const ARRIVALS_READ = `${N}permission.custom_goods_receipts_lines_read`;
/** The pottery's design, and what its two buttons are called in it. */
function pottery() {
    let design = (0, part_for_record_designs_js_1.changed)((0, bill_price_design_js_1.billPriceDesign)(), {
        kind: 'addRecordType',
        label: 'Clay loans',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    });
    const put = (surface, kind, words) => {
        const options = (0, popup_actions_js_1.allPopupOptions)(design);
        const option = options.find((one) => one.surface === `${N}surface.${surface}` && one.engine?.kind === kind);
        strict_1.default.ok(option, `${kind} cannot be put on ${surface}`);
        const made = (0, popup_revision_js_1.popupCommand)([option], {
            option: (0, popup_revision_js_1.popupOptionId)(option),
            inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
            ...words,
        });
        design = (0, part_for_record_designs_js_1.changed)(design, made);
        return made.actionId;
    };
    const send = put(`${LOANS}_detail`, 'moveToCompany', {
        label: 'Send the clay over',
        yes: 'Send it',
    });
    const back = put('inventory_transaction_detail', 'takeMoveBack', {
        label: 'Bring it back',
    });
    return { application: (0, bill_price_design_js_1.billPriceApplication)(design), send, back };
}
const plain = (html) => html
    .replaceAll(/<style[^]*?<\/style>|<script[^]*?<\/script>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .replaceAll(/\s+/gu, ' ');
(0, node_test_1.default)('a pottery sends clay to its other company by a button of its own', { timeout: 1_200_000 }, async (t) => {
    const { application, send, back } = pottery();
    await (0, bill_price_world_js_1.withBillPrice)('company-moves-step', async (w) => {
        const [tenant, environment] = w.keys;
        const who = await w.runtime.entry.run(w.manager, async (view) => view.principalId);
        const scoped = async (run) => {
            const db = await w.pool.connect();
            try {
                await db.query('BEGIN');
                await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [tenant, environment, who]);
                const answer = await run(db);
                await db.query('COMMIT');
                return answer;
            }
            catch (error) {
                await db.query('ROLLBACK');
                throw error;
            }
            finally {
                db.release();
            }
        };
        const m = await (0, company_move_world_js_1.companyMoves)({ ...w, ns: N }, { scoped, supplier: await w.supplier('Mover') });
        await m.company(company_move_world_js_1.RENTAL, 'Rental', true);
        await m.pair(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL);
        const clay = await w.item('CLAY');
        await w.lot(clay, '12', '4.9');
        const loan = await w.create(LOANS, { name: 'For the summer course' }, {});
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: w.databaseUrl,
            tenantSlug: 'company-moves-step',
            port: 0,
            compiledApplication: application.compiled,
            seedProfile: 'blank',
        });
        const cookie = { cookie: 'northstar-demo-actor=manager' };
        const http = (0, engine_press_js_1.engineHttp)(app.baseUrl, cookie);
        const pageOf = (type, record, company) => `/?${new URLSearchParams({
            surface: `${N}surface.${type}_detail`,
            record,
            [`${N}parameter.${type}_get_legal_entity_scope`]: company,
        }).toString()}`;
        const get = async (path) => (await fetch(new URL(path, app.baseUrl), { headers: cookie })).text();
        const loans = pageOf(LOANS, loan, agent_world_js_1.COMPANY);
        const typed = {
            from: agent_world_js_1.COMPANY,
            fromPlace: w.location,
            to: company_move_world_js_1.RENTAL,
            toPlace: w.location,
            'goods.0.item': clay,
            'goods.0.quantity': '5.0',
            'goods.0.number': '',
        };
        try {
            await t.test('its page has the button, by its own words', async () => {
                strict_1.default.match(plain(await get(loans)), /Send the clay over/u);
            });
            await t.test('the general form asks, with names to choose', async () => {
                const { status, html } = await http.open(loans, send);
                strict_1.default.equal(status, 200, plain(html).slice(0, 600));
                strict_1.default.match(html, /<h1>Send the clay over<\/h1>/u);
                // It starts from the company of the loan; both companies are there.
                strict_1.default.match(html, new RegExp(`<option value="${agent_world_js_1.COMPANY}" selected>DEFAULT`, 'u'));
                strict_1.default.match(html, new RegExp(`<option value="${company_move_world_js_1.RENTAL}">RENTAL`, 'u'));
                strict_1.default.match(html, new RegExp(`<option value="${clay}">`, 'u'));
                const empty = await http.review(loans, send, {
                    ...typed,
                    'goods.0.quantity': '',
                });
                strict_1.default.match(plain(empty.html), /Fill in “Quantity, line 1”/u);
                const much = await http.review(loans, send, {
                    ...typed,
                    'goods.0.quantity': '50',
                });
                strict_1.default.equal(much.status, 422);
                strict_1.default.match(plain(much.html), /fewer of them than you want to move.*This press moved nothing in either company/u);
            });
            await t.test('a record answer that could not have been offered is refused', async () => {
                for (const ask of ['fromPlace', 'toPlace', 'goods.0.item'])
                    // One that is not there, and one of another type.
                    for (const id of [(0, node_crypto_1.randomUUID)(), loan]) {
                        const { status, html } = await http.review(loans, send, {
                            ...typed,
                            [ask]: id,
                        });
                        strict_1.default.ok(status >= 400, `${ask}: an ID that was never offered went through`);
                        strict_1.default.doesNotMatch(plain(html), /What is booked/u);
                    }
                strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, clay), [0, 0]);
            });
            let documents = [];
            let sent = {};
            await t.test('one review of both companies, one yes, once', async () => {
                const { status, html } = await http.review(loans, send, typed);
                const words = plain(html);
                strict_1.default.equal(status, 200, words.slice(0, 900));
                // What it is and does, in the platform's own words.
                strict_1.default.match(words, /It moves stock\./u);
                strict_1.default.match(words, /From DEFAULT to RENTAL/u);
                strict_1.default.match(words, /5 EA/u);
                strict_1.default.match(words, /What is booked in DEFAULT .*24\.50/u);
                strict_1.default.match(words, /What is booked in RENTAL .*24\.50/u);
                strict_1.default.match(words, /Cost, the same in both CAD 24\.50/u);
                strict_1.default.match(words, /the difference stays in DEFAULT/u);
                const form = (0, engine_press_js_1.engineForm)(html, 'review');
                const strange = await http.post(loans, form, 'https://elsewhere.example');
                strict_1.default.ok(strange.status >= 400);
                // What was typed belongs to the yes.
                const other = await http.post(loans, {
                    ...form,
                    'ask:goods.0.quantity': '6',
                });
                strict_1.default.equal(other.status, 409, plain(other.html).slice(0, 400));
                strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, clay), [0, 0]);
                const done = await http.post(loans, form);
                strict_1.default.equal(done.status, 200, plain(done.html).slice(0, 900));
                strict_1.default.match(plain(done.html), /The goods left DEFAULT and came to RENTAL\. Cost: CAD 24\.50/u);
                // Both documents open, each in its own company.
                const links = [
                    ...(/<ul data-step-made>(.*?)<\/ul>/su.exec(done.html)?.[1] ?? '').matchAll(/href="([^"]+)"/gu),
                ].map(([, href]) => href.replaceAll('&amp;', '&'));
                strict_1.default.equal(links.length, 2);
                for (const [at, company] of [agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL].entries()) {
                    strict_1.default.ok(links[at].includes(company), links[at]);
                    const shown = await fetch(new URL(links[at], app.baseUrl), {
                        headers: cookie,
                    });
                    strict_1.default.equal(shown.status, 200);
                }
                // The answer was lost: the same form says what it did.
                sent = form;
                const again = await http.post(loans, form);
                strict_1.default.match(plain(again.html), /The goods left DEFAULT and came/u);
                strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, clay), [7, 3430]);
                strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, clay), [5, 2450]);
                strict_1.default.equal(await m.owed(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL), 2450);
                strict_1.default.equal(await m.owes(company_move_world_js_1.RENTAL, agent_world_js_1.COMPANY), 2450);
                documents = (await w.pool.query('SELECT from_transaction_id AS a,to_transaction_id AS b FROM platform.stock_company_moves')).rows.flatMap(({ a, b }) => [a, b]);
                strict_1.default.equal(documents.length, 2);
            });
            await t.test('who holds one company has no button', async () => {
                await m.onlyIn(agent_world_js_1.COMPANY, async () => {
                    strict_1.default.doesNotMatch(await get(loans), /Send the clay over/u);
                    const { status, html } = await http.review(loans, send, typed);
                    strict_1.default.equal(status, 403);
                    strict_1.default.doesNotMatch(html, /RENTAL|24\.50/u);
                    const half = pageOf('inventory_transaction', documents[0], agent_world_js_1.COMPANY);
                    strict_1.default.doesNotMatch(await get(half), /Bring it back/u);
                    // The form this person sent before: that it went, and no more.
                    const told = await http.post(loans, sent);
                    strict_1.default.match(plain(told.html), /The goods were moved in both companies\. What was moved cannot be shown/u);
                    strict_1.default.doesNotMatch(told.html, /RENTAL|24\.50/u);
                });
            });
            await t.test('taken back from the stock document, once', async () => {
                const half = pageOf('inventory_transaction', documents[0], agent_world_js_1.COMPANY);
                strict_1.default.match(plain(await get(half)), /Bring it back/u);
                const seen = await http.open(half, back);
                strict_1.default.match(plain(seen.html), /the goods leave RENTAL and are in DEFAULT again/u);
                const form = (0, engine_press_js_1.engineForm)(seen.html, 'review');
                const done = await http.post(half, form);
                strict_1.default.match(plain(done.html), /The move was taken back/u, plain(done.html).slice(0, 900));
                await http.post(half, form);
                strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, clay), [12, 5880]);
                strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, clay), [0, 0]);
                strict_1.default.equal(await m.owed(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL), 0);
                strict_1.default.doesNotMatch(await get(half), /Bring it back/u);
            });
            const eight = { ...typed, 'goods.0.quantity': '8' };
            await t.test('one form pressed twice at once: both say that the 8 went, and 8 went', async () => {
                // 4 stay: the later press finds too few for a second time.
                const { html } = await http.review(loans, send, eight);
                const form = (0, engine_press_js_1.engineForm)(html, 'review');
                for (const { html: said } of await Promise.all([
                    http.post(loans, form),
                    http.post(loans, form),
                ])) {
                    strict_1.default.match(plain(said), /The goods left DEFAULT and came to RENTAL\. Cost: CAD 39\.20/u, plain(said).slice(0, 900));
                    strict_1.default.doesNotMatch(plain(said), /moved nothing|Nothing was moved/u);
                }
                strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, clay), [4, 1960]);
                strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, clay), [8, 3920]);
            });
            await t.test('a wait that runs out is not known yet: the same yes again, moved once', { timeout: 120_000 }, async () => {
                const two = { ...typed, 'goods.0.quantity': '2' };
                const { html } = await http.review(loans, send, two);
                const form = (0, engine_press_js_1.engineForm)(html, 'review');
                // The rental company's books are held, as a month close does.
                const close = await w.pool.connect();
                try {
                    await close.query('BEGIN');
                    await close.query('SELECT FROM platform.ledger_companies WHERE company_id=$1 FOR UPDATE', [company_move_world_js_1.RENTAL]);
                    const [first, second] = await Promise.all([
                        http.post(loans, form),
                        http.post(loans, form),
                    ]);
                    for (const { status, html: said } of [first, second]) {
                        strict_1.default.equal(status, 409, plain(said).slice(0, 600));
                        strict_1.default.match(plain(said), /not known yet whether this was done/u);
                        strict_1.default.doesNotMatch(plain(said), /moved nothing|Nothing was moved|nothing was done/u);
                        // The very same yes, never a new one.
                        strict_1.default.equal((0, engine_press_js_1.engineForm)(said, 'same-yes').stepKey, form.stepKey);
                    }
                    strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, clay), [4, 1960]);
                }
                finally {
                    await close.query('ROLLBACK');
                    close.release();
                }
                for (let turn = 0; turn < 2; turn += 1)
                    strict_1.default.match(plain((await http.post(loans, form)).html), /The goods left DEFAULT and came to RENTAL/u);
                strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, clay), [2, 980]);
            });
            await t.test('the first press commits later than the second one waits: moved once', { timeout: 120_000 }, async () => {
                // Each half holds the first press for a while, both together for
                // longer than the second one waits for the same goods.
                const HALVES = [515_151, 515_152];
                await w.pool.query(`CREATE FUNCTION public.pause_after_half() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
                   PERFORM pg_advisory_xact_lock_shared(CASE WHEN NEW.company_id='${company_move_world_js_1.RENTAL}' THEN ${String(HALVES[0])} ELSE ${String(HALVES[1])} END); RETURN NULL; END $$;
                 CREATE TRIGGER pause_after_half AFTER INSERT ON platform.stock_accounting_outcomes FOR EACH ROW EXECUTE FUNCTION public.pause_after_half()`);
                const one = { ...typed, 'goods.0.quantity': '1' };
                const { html } = await http.review(loans, send, one);
                const form = (0, engine_press_js_1.engineForm)(html, 'review');
                const gate = await w.pool.connect();
                const waits = async (half) => {
                    for (let tries = 0;; tries += 1) {
                        const { rows } = await gate.query("SELECT FROM pg_locks WHERE locktype='advisory' AND objid=$1 AND NOT granted", [half]);
                        if (rows.length)
                            return;
                        strict_1.default.ok(tries < 200, 'the first press never got there');
                        await new Promise((done) => setTimeout(done, 50));
                    }
                };
                try {
                    for (const half of HALVES)
                        await gate.query('SELECT pg_advisory_lock($1)', [half]);
                    const first = http.post(loans, form);
                    await waits(HALVES[0]);
                    const second = http.post(loans, form);
                    await new Promise((done) => setTimeout(done, 9_000));
                    await gate.query('SELECT pg_advisory_unlock($1)', [HALVES[0]]);
                    await waits(HALVES[1]);
                    strict_1.default.match(plain((await second).html), /not known yet whether this was done/u);
                    await gate.query('SELECT pg_advisory_unlock($1)', [HALVES[1]]);
                    strict_1.default.match(plain((await first).html), /The goods left DEFAULT and came to RENTAL/u);
                }
                finally {
                    await gate.query('SELECT pg_advisory_unlock_all()');
                    gate.release();
                }
                // The page said to press again, and a reload sends the same form.
                for (let turn = 0; turn < 2; turn += 1)
                    strict_1.default.match(plain((await http.post(loans, form)).html), /Nothing was done a second time\. The goods left DEFAULT/u);
                strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, clay), [1, 490]);
            });
            await t.test('a second window with the same goods is read again, and told', async () => {
                await w.lot(clay, '9', '4.9', new Date());
                const one = { ...typed, 'goods.0.quantity': '1' };
                const forms = [];
                for (let n = 0; n < 2; n += 1)
                    forms.push((0, engine_press_js_1.engineForm)((await http.review(loans, send, one)).html, 'review'));
                await http.post(loans, forms[0]);
                const second = await http.post(loans, forms[1]);
                strict_1.default.equal(second.status, 409, plain(second.html).slice(0, 600));
                strict_1.default.match(plain(second.html), /Something changed/u);
                strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, clay), [9, 4410]);
                strict_1.default.match(plain((await http.review(loans, send, one)).html), /Some of the same goods went the same way a few minutes ago/u);
            });
            await t.test('who may not read the arrivals the goods came by is told no cost, and may still send them', async () => {
                const one = { ...typed, 'goods.0.quantity': '1' };
                strict_1.default.match(plain((await http.review(loans, send, one)).html), /CAD 4\.90/u);
                const { rowCount } = await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL', [ARRIVALS_READ]);
                strict_1.default.ok(rowCount);
                const { status, html } = await http.review(loans, send, one);
                strict_1.default.equal(status, 200, plain(html).slice(0, 900));
                strict_1.default.match(plain(html), /What these goods cost is not shown to you\./u);
                strict_1.default.doesNotMatch(plain(html), /4\.90/u);
                const done = await http.post(loans, (0, engine_press_js_1.engineForm)(html, 'review'));
                strict_1.default.match(plain(done.html), /The goods left DEFAULT/u);
                strict_1.default.doesNotMatch(plain(done.html), /4\.90/u);
            });
        }
        finally {
            await app.close();
        }
    }, application);
});
