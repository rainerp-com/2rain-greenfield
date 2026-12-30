"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-453 (estimate 188 s)
/**
 * RETURN-CREDIT-1 with MERGE-RECORDS-1: 7 at 5.00 are billed and paid, 2 come
 * back and the order is closed. Its customer is owed 10.00, and once it is
 * merged away no credit can be drafted for it. The merge says so before the
 * yes: which order, how much and what to do. It does not refuse, because goods
 * can be settled in a way nothing stored tells (a credit that names no invoice
 * line, or kept by agreement), and then nobody could ever merge.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const as_saved_js_1 = require("../helpers/as-saved.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const slip_credits_js_1 = require("../helpers/slip-credits.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const ns = 'northstar.app:';
(0, node_test_1.default)('a merge names the credit its customer is still owed', async () => {
    // A confirmation is held by the server that issued it.
    let sticky = false;
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const { b } = w;
        const entity = `${ns}entity.party`;
        const page = `/?surface=${ns}surface.party_detail&record=${w.customer}`;
        /** The button of the customer's page, filled in and read. */
        const look = async () => {
            // The signed-in server takes a form only with its own mark.
            const [, mark] = /name="_csrf" value="([^"]+)"/u.exec((await session.visit(page)).html);
            return session.visit(page, new URLSearchParams({
                _csrf: mark,
                stepButton: (0, engine_press_js_1.placedButton)('mergeDuplicate', 'party', 'detail'),
                stepStage: 'review',
                'ask:other': w.other,
                'ask:stays': 'other',
            }));
        };
        const listed = (html, heading) => [
            ...(new RegExp(`<h2>${heading}</h2><ul data-step-follows>(.*?)</ul>`, 'su').exec(html)?.[1] ?? '').matchAll(/<li>(.*?)<\/li>/gsu),
        ].map(([, text]) => text);
        /** The types of what stands in the way, by the pages they lead to. */
        const blockers = (html) => listed(html, 'What stands in the way').map((line) => `${ns}entity.${/surface\.(\w+)_detail/u.exec(decodeURIComponent(line))?.[1] ?? line}`);
        /** What the page says about goods that came back, where nothing blocks. */
        const said = async () => {
            const { html } = await look();
            strict_1.default.deepEqual(blockers(html), [], html);
            strict_1.default.ok(html.includes('data-step-review'), html);
            return listed(html, 'What happens').filter((line) => line.includes('came back'));
        };
        /** The page is read, then Merge is pressed. */
        const confirmed = async () => {
            sticky = true;
            const { html } = await look();
            const answer = await session.visit(page, new URLSearchParams((0, engine_press_js_1.engineForm)(html, 'review')));
            sticky = false;
            return answer;
        };
        const kit = await w.item('KIT-6', '100');
        /** 7 at 5.00 taken, billed and paid; `back` of them came back; closed. */
        const sold = async (name, back) => {
            const order = await w.order(name, [
                kit,
                '7',
                { charge: '35', unit_price: '5' },
            ]);
            const slip = await w.ship(order.id);
            const bill = await w.billed(order.id);
            await w.paid(bill.id, '35');
            const put = (quantity) => w.back(order.id, slip, [[order.lines[0], quantity]]);
            if (back)
                await put(back);
            await w.done(w.press(`${ns}operation.${staff_held_money_js_1.ORDER}_action_close`, {
                recordId: order.id,
                expectedRevision: await w.revision(`${ns}entity.${staff_held_money_js_1.ORDER}`, order.id),
            }));
            return { ...order, bill, put };
        };
        const kept = await sold('Order K');
        strict_1.default.deepEqual(await said(), [], 'nothing came back');
        await sold('Order M', '2');
        const names = (amount) => [
            `Billed goods came back and are not credited yet on Order M${amount}. Credit them first: once A (C-01) is merged, no credit can be drafted for it until it is restored. Go on only if they were settled another way.`,
        ];
        strict_1.default.deepEqual(await said(), names(' (CAD 10.00)'), 'a customer who is owed a credit is merged away without a word');
        // Goods that come back between the page and the yes are read first.
        sticky = true;
        const read = (0, engine_press_js_1.engineForm)((await look()).html, 'review');
        sticky = false;
        await kept.put('1');
        sticky = true;
        // The form as it was read; and one that says it was read again, with the
        // confirmation of the first look: the merge compares that one itself.
        for (const form of [
            () => read,
            async () => ({
                ...(0, engine_press_js_1.engineForm)((await look()).html, 'review'),
                stepProof: read.stepProof,
            }),
        ]) {
            const late = await session.visit(page, new URLSearchParams(await form()));
            strict_1.default.ok(late.html.includes('data-step-refused="changed"'), `a credit that came up meanwhile was not shown: ${String(late.status)}`);
        }
        sticky = false;
        strict_1.default.match((await said())[0], /on Order [KM] \(CAD (?:5|10)\.00\), Order [KM] \(CAD (?:5|10)\.00\)\./u);
        // What it advises works: drafted and issued on the closed order.
        await w.done(w.draftCredit(kept.id));
        const [draft] = (await w.credits()).filter((c) => c.state === 'draft');
        strict_1.default.deepEqual(draft.lines.map((l) => [l.quantity, l.amount]), [['1', '5']]);
        // An open draft stands in the way by itself, by name.
        strict_1.default.ok(blockers((await look()).html).includes(`${ns}entity.${staff_held_money_js_1.CREDIT}`));
        await b.issue(staff_held_money_js_1.CREDIT, draft.id);
        // Issued it is money the customer still has with us: that blocks too.
        strict_1.default.deepEqual(blockers((await look()).html), [
            `${ns}entity.${staff_held_money_js_1.CREDIT}`,
        ]);
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, kept.bill.id)).balance, '0');
        await w.voided(staff_held_money_js_1.CREDIT, draft.id);
        // It is no refusal: merged, no credit can be drafted for it, as said, and
        // it can again once it is restored.
        const merged = await confirmed();
        strict_1.default.ok(merged.html.includes('data-step-done'), `the merge was refused: ${String(merged.status)}`);
        await strict_1.default.rejects(w.draftCredit(kept.id), /cannot accept active dependents/u, 'the merge says something about later credits that is not true');
        await w.done(w.press(`${ns}operation.party_restore`, {
            recordId: w.customer,
            expectedRevision: await w.revision(entity, w.customer),
        }));
        strict_1.default.equal((await w.preview(kept.id))?.kind, 'preview');
        // Who may not read the bills reads that something is open on which order:
        // no figure, and not that billed goods came back.
        await (0, staff_books_start_js_1.unseatOwner)(f.pool, f.realm, `${ns}permission.${staff_held_money_js_1.BILL}_lines_read`);
        const { html } = await look();
        strict_1.default.deepEqual(blockers(html), [], html);
        const effects = listed(html, 'What happens').join('\n');
        strict_1.default.doesNotMatch(effects, /CAD|\d\.\d/u, 'an amount was told to a person who may not read the bill');
        strict_1.default.doesNotMatch(effects, /billed|came back|credit/iu, 'goods that came back were told to a person who may not read the bill');
        strict_1.default.match(effects, /^Something is still open on Order [KM], Order [KM] that you may not see\. Ask someone who may see all of it before you go on: once A \(C-01\) is merged, it may not be possible to settle it until A \(C-01\) is restored\.$/mu);
    }, {
        drafts: true,
        initial: (0, slip_credits_js_1.slipCreditInitial)(true, [(0, as_saved_js_1.buttonStep)('party', 'mergeDuplicate')]),
        sticky: () => sticky,
    });
});
