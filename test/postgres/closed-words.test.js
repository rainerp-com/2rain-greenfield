"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-789 (estimate 200 s)
/**
 * CLOSED-WORDS-1: what a person reads when something is refused, pressed on the
 * pages of a company that hires out pumps: an invoice in a closed month, a
 * month closed too early, a list that is not theirs, a customer that is still
 * used, and a hand-over taken back that a job had done.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const hire_faults_world_js_1 = require("../helpers/hire-faults-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const INVOICE = 'custom_hire_invoice';
const headers = { cookie: 'northstar-demo-actor=manager' };
const CAUTIOUS = /could not be completed safely|cannot yet present|Earlier steps may have committed/u;
const spoken = (day) => new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
}).format(new Date(`${day}T00:00:00Z`));
/** The rendered form that presses `operation`, with what it carries. */
function formOf(html, operation) {
    const text = (value) => value.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
    const form = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gu)]
        .map(([whole]) => whole)
        .find((whole) => whole.includes(`value="${proof_world_js_1.N}operation.${operation}"`));
    strict_1.default.ok(form, `no button for ${operation}: ${(0, proof_world_js_1.words)(html).slice(0, 1500)}`);
    return Object.fromEntries([...form.matchAll(/<(?:input|button)\b[^>]*>/gu)].flatMap(([tag]) => {
        const name = /\bname="([^"]+)"/u.exec(tag)?.[1];
        return name
            ? [[text(name), text(/\bvalue="([^"]*)"/u.exec(tag)?.[1] ?? '')]]
            : [];
    }));
}
(0, node_test_1.default)('what is refused says why, and what to do', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('closed-words', hire_faults_world_js_1.FAULT_STEPS, async (w) => {
        await w.books();
        const alder = await w.party('Alder');
        const s = await (0, hire_faults_world_js_1.lateHires)(w);
        const { d } = s;
        const holder = await (await s.pumps()).booked(await w.party('Birk'), (await s.pumps()).p1, d(1), d(2));
        await w.publish(proof_hire_stock_js_1.HIRE, holder.id, 'Hire rate', {
            day: '90',
            week: '330',
            fourWeek: '840',
        });
        const y = await s.pumps();
        const get = async (url) => {
            const answer = await fetch(url, { headers });
            return { status: answer.status, html: await answer.text() };
        };
        const post = async (url, values) => {
            const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...headers, origin: url.origin },
                body: new URLSearchParams(values),
            });
            return { status: answer.status, html: await answer.text() };
        };
        const listOf = (type) => {
            const url = new URL('/', w.app.baseUrl);
            url.searchParams.set('surface', `${proof_world_js_1.N}surface.${type}_list`);
            url.searchParams.set(`${proof_world_js_1.N}parameter.${type}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
            return url;
        };
        await t.test('a hand-over taken back names the job that did it and stays done', async () => {
            const one = await y.booked(alder, y.p1);
            await s.delivered(one.id, d(1));
            const undo = await (0, hire_corrections_js_1.put)(s.page(one.id), 'never', undefined, `${proof_hire_stock_js_1.HIRE}_pump`);
            strict_1.default.match(undo.shown, /never happened\./u);
            strict_1.default.match(undo.shown, new RegExp(`Deliver ${d(1)} is linked to this [^.]+ and stays “[^”]+”\\. Move it yourself where that no longer fits\\.`, 'u'));
            await undo.press();
            strict_1.default.equal((await s.bookingOf(one.id)).state, 'confirmed');
        });
        const hire = await y.booked(alder, y.p2);
        await hire.out((0, hire_faults_world_js_1.iso)(d(1)));
        await s.back(hire, d(4));
        await s.billed(hire, ['270.00']);
        const [charge] = await w.charges(hire.id);
        const invoice = charge.invoice;
        const day = d(5).slice(0, 10);
        await w.edit(INVOICE, invoice, { document_date: day });
        const closed = (through) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [agent_world_js_1.COMPANY, through]);
        await t.test('an invoice in a closed month names the day', async () => {
            await closed(day);
            const url = w.urlOf(INVOICE, invoice);
            const refused = await post(url, formOf((await get(url)).html, `${INVOICE}_action_issue`));
            await closed(null);
            strict_1.default.equal(refused.status, 422);
            const said = (0, proof_world_js_1.words)(refused.html);
            strict_1.default.ok(said.includes(`The books are closed through ${spoken(day)}. Use a later date, or ask who may reopen them.`), said);
            strict_1.default.doesNotMatch(said, CAUTIOUS);
            strict_1.default.equal(await w.state(INVOICE, invoice), 'draft');
        });
        await t.test('a month is closed from the day after its last', async () => {
            const today = new Intl.DateTimeFormat('en-CA', {
                timeZone: proof_world_js_1.ZONE,
            }).format(new Date());
            const url = w.urlOf('legal_entity', agent_world_js_1.COMPANY);
            const close = {
                compositionAction: `${proof_world_js_1.N}action.bookkeeping_books_close`,
            };
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec((await post(url, close)).html)?.[1];
            strict_1.default.ok(taskToken);
            const review = await post(url, {
                ...close,
                taskToken,
                taskStage: 'prepare',
                [`${proof_world_js_1.N}input.bookkeeping_books_close_date`]: today,
            });
            const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review.html)?.[1];
            strict_1.default.ok(preparedId, (0, proof_world_js_1.words)(review.html).slice(-1500));
            const said = (0, proof_world_js_1.words)((await post(url, {
                ...close,
                taskToken,
                preparedId,
                taskStage: 'confirm',
            })).html);
            strict_1.default.match(said, /A month can be closed from the day after its last day\./u);
            strict_1.default.doesNotMatch(said, CAUTIOUS);
        });
        /** Archive, pressed and confirmed on the customer's page. */
        const archived = async () => {
            const url = w.urlOf('party', alder);
            const asked = await post(url, formOf((await get(url)).html, 'party_archive'));
            const refused = await post(url, formOf(asked.html, 'party_archive'));
            const said = (0, proof_world_js_1.words)(refused.html);
            strict_1.default.equal(refused.status, 422, said.slice(-2500));
            return said;
        };
        await t.test('a customer that is still used names the kinds and the records', async () => {
            const said = await archived();
            strict_1.default.match(said, /This record is still used by: .+\. Archive those first\./u);
            strict_1.default.match(said, /Hires? Hire from \d/u);
            // A draft has no number before it is issued.
            strict_1.default.match(said, /Hire invoices? without a number yet/u);
            strict_1.default.doesNotMatch(said, CAUTIOUS);
        });
        await t.test('a list that is not theirs: not in the menu, and the page says so', async () => {
            const url = listOf(INVOICE);
            const inMenu = async () => (await get(listOf(proof_hire_stock_js_1.HIRE))).html.includes(encodeURIComponent(`${proof_world_js_1.N}surface.${INVOICE}_list`));
            strict_1.default.equal((await get(url)).status, 200);
            strict_1.default.ok(await inMenu());
            const read = `${proof_world_js_1.N}permission.${INVOICE}_read`;
            await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
              WHERE permission_id=$1 AND revoked_at IS NULL`, [read]);
            strict_1.default.equal(await inMenu(), false, 'the menu names a closed list');
            const refused = await get(url);
            strict_1.default.equal(refused.status, 422);
            const said = (0, proof_world_js_1.words)(refused.html);
            strict_1.default.match(said, /You may not open [^.]*invoices?\. Ask who gives out roles here\./iu);
            strict_1.default.doesNotMatch(said, /Company access required|inactive/u);
            // The same words for a record that is there and one that is not.
            const page = async (id) => {
                const answer = await get(w.urlOf(INVOICE, id));
                return [
                    answer.status,
                    /You may not open [^.]+\. Ask who gives out roles here\./u.exec((0, proof_world_js_1.words)(answer.html))?.[0],
                ];
            };
            const there = await page(invoice);
            strict_1.default.equal(there[0], 422);
            strict_1.default.ok(there[1]);
            strict_1.default.deepEqual(await page(crypto.randomUUID()), there);
            // In the way of an archive it is not named, and nobody is written
            // down as having tried to read it.
            const denied = async () => (await w.pool.query("SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome='DENIED'")).rows[0].n;
            const before = await denied();
            strict_1.default.ok(before > 0, 'the list opened by address was written down');
            const kept = await archived();
            strict_1.default.match(kept, /Something that you may not see is in the way/u);
            strict_1.default.doesNotMatch(kept, /Hire invoice/u);
            strict_1.default.equal(await denied(), before, 'a read nobody tried');
        });
    });
});
