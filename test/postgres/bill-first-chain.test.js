"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-749 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL: the supplier's paper is booked in one press. The
 * order, the arrival on the day the goods came with its entry, and the drafted
 * bill all stand, or nothing does. The bill's own button then issues it. And an
 * arrival that is there is taken in, or sent back, by an action of its own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const bill_first_world_js_1 = require("../helpers/bill-first-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const operation = (local) => (0, bill_first_design_js_1.id)('operation', local);
const press = operation(`${bill_first_design_js_1.R.paper}_action_book_it`);
const receive = operation(`${bill_first_design_js_1.D.arrival}_action_receive_stock`);
const sendBack = operation(`${bill_first_design_js_1.D.sent}_action_move_goods`);
const design = [
    [bill_first_design_js_1.D.arrival, `${bill_first_design_js_1.D.arrival}_action_receive_stock`],
    [bill_first_design_js_1.D.sent, `${bill_first_design_js_1.D.sent}_action_move_goods`],
].reduce((of, [type, does]) => (0, bill_first_design_js_1.step)(of, type, 'Mark ready', { operation: does }), (0, bill_first_design_js_1.looseReturns)((0, bill_first_design_js_1.looseBills)((0, bill_first_design_js_1.looseArrivals)((0, bill_first_design_js_1.bookIt)((0, bill_first_design_js_1.billFirstDesign)(), bill_first_design_js_1.BOOK_IT.slice(0, -1))))));
(0, node_test_1.default)('BILL-FIRST-1: the paper that came first, in one press', async (t) => {
    await (0, bill_first_world_js_1.withBillFirst)('bill-first-chain', design, async (w) => {
        for (const op of [w.operation.receive, receive, sendBack])
            await w.books.enable(op);
        const at = { came: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(5)), billed: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(1)), today: (0, bill_first_world_js_1.dayOf)() };
        const checked = async (item, more = {}) => {
            const paper = await w.paper(item, more);
            await w.move(bill_first_design_js_1.R.paper, paper, 'check');
            return paper;
        };
        /** What the page says of each step that does something. */
        const said = ({ review }) => (review.actionLines ?? []).flatMap(({ notes }) => notes ?? []);
        const why = ({ review }) => [
            review.stopped,
            ...(review.actionLines ?? []).map(({ refusal }) => refusal),
        ]
            .flatMap((one) => (one instanceof Error ? [one.message] : []))
            .join(' ');
        /** The entries this wrote, and how many records of each type it made. */
        const wrote = async (run) => {
            const count = async () => [
                (await w.all(bill_first_design_js_1.R.order)).length,
                (await w.all(bill_first_design_js_1.R.arrival)).length,
                (await w.all(bill_first_design_js_1.R.bill)).length,
            ];
            const [entries, records] = [(await w.journal()).length, await count()];
            await run();
            const now = await count();
            return {
                entries: (await w.journal()).slice(entries),
                made: now.map((one, i) => one - records[i]),
            };
        };
        const NOTHING = { entries: [], made: [0, 0, 0] };
        const taken = (day) => `${day}: inventory_asset 12000, accrued_liability -12000`;
        await t.test('order, arrival and the drafted bill', async () => {
            const paper = await checked(await w.item('REED'));
            const drafts = await w.all(bill_first_design_js_1.R.bill);
            // To look is to do nothing.
            let looked;
            strict_1.default.deepEqual(await wrote(async () => (looked = await w.look(paper, press))), NOTHING);
            strict_1.default.equal(why(looked), '');
            strict_1.default.ok(looked.grant);
            const key = (0, node_crypto_1.randomUUID)();
            strict_1.default.deepEqual(await wrote(() => w.say(looked, press, key)), {
                entries: [taken(at.came)],
                made: [1, 1, 1],
            });
            // The answer was lost and the page is sent again; then somebody else's
            // yes to what they read before.
            strict_1.default.deepEqual(await wrote(() => w.say(looked, press, key)), NOTHING);
            strict_1.default.deepEqual(await wrote(() => strict_1.default.rejects(w.say(looked, press))), NOTHING);
            const [bill, ...more] = (await w.all(bill_first_design_js_1.R.bill)).filter((one) => !drafts.includes(one));
            strict_1.default.deepEqual(more, []);
            strict_1.default.deepEqual((await wrote(() => w.confirm(bill, w.operation.issue))).entries, [`${at.billed}: accrued_liability 12000, payable -12000`]);
            await w.agree('one press, and the bill');
        });
        await t.test('two people press at once', async () => {
            const paper = await checked(await w.item('TWICE'));
            const [one, two] = [
                await w.look(paper, press),
                await w.look(paper, press),
            ];
            let ends = [];
            strict_1.default.deepEqual(await wrote(async () => {
                ends = await Promise.allSettled([
                    w.say(one, press),
                    w.say(two, press),
                ]);
            }), { entries: [taken(at.came)], made: [1, 1, 1] });
            strict_1.default.deepEqual(ends.map(({ status }) => status).sort(), [
                'fulfilled',
                'rejected',
            ]);
        });
        await t.test('goods of an item that moved since', async () => {
            const item = await w.item('MOVED');
            const [early, late] = [await checked(item), await checked(item)];
            const later = await checked(item, { came: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2)) });
            const before = await w.look(early, press);
            strict_1.default.ok(before.grant);
            await w.say(await w.look(later, press), press);
            // It moved after this was read: nothing happens, and it is read again.
            strict_1.default.deepEqual(await wrote(() => strict_1.default.rejects(w.say(before, press), (error) => {
                strict_1.default.match(String(error.details?.message), /changed since you read it, so nothing was done/u);
                return true;
            })), NOTHING);
            const looked = await w.look(early, press);
            strict_1.default.match(said(looked).join(' '), new RegExp(`moved on ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2))}, so these goods come in on ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2))}, right after that, and not on ${at.came}`, 'u'));
            strict_1.default.deepEqual((await wrote(() => w.say(looked, press))).entries, [
                taken((0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(2))),
            ]);
            await w.say(await w.look(late, press), press);
            await w.agree('after its last movement');
        });
        await t.test('too far back, a closed month, a missing account', async () => {
            const refused = async (paper, words) => {
                let looked;
                strict_1.default.deepEqual(await wrote(async () => (looked = await w.look(paper, press))), NOTHING);
                strict_1.default.equal(looked.grant, undefined, 'a yes was offered');
                strict_1.default.match(why(looked), words);
            };
            await refused(await checked(await w.item('EIGHT'), { came: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(8)) }), /7 day|7 days/u);
            const paper = await checked(await w.item('CLOSED'));
            const books = (through) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [w.company, through]);
            await books((0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(4)));
            await refused(paper, new RegExp(`closed through ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(4))}, so these goods cannot come in on ${at.came}\\. Nothing was done`, 'u'));
            await books(null);
            const account = (active) => w.scoped(`SELECT north_star_internal.ledger_put_account(company_id,account_id,account_code,kind_role_id,label,$2)
             FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='2100'`, [w.company, active], true);
            await account(false);
            await refused(paper, /not in use\. Nothing was done/u);
            await account(true);
            strict_1.default.deepEqual((await wrote(async () => w.say(await w.look(paper, press), press)))
                .entries, [taken(at.came)]);
        });
        await t.test('goods that are there, taken in and sent back', async () => {
            const item = await w.item('OWN');
            const arrival = await w.create(bill_first_design_js_1.D.arrival, { name: 'Loose', currency: 'CAD', received_at: (0, bill_first_world_js_1.instantOf)((0, bill_first_world_js_1.ago)(3)) }, {
                location: w.location,
                paper: await w.paper(item),
                supplier: w.supplierId,
            });
            const line = await w.create(`${bill_first_design_js_1.D.arrival}_lines`, {
                line_number: '1',
                description: 'Reeds',
                received: '10',
                unit: 'EA',
                unit_cost: '12',
                amount: '120',
            }, { parent: arrival, product: item, stock_location: w.location });
            const ready = operation(`${bill_first_design_js_1.D.arrival}_action_mark_ready`);
            const looked = await w.look(arrival, ready);
            strict_1.default.equal(why(looked), '');
            strict_1.default.deepEqual((await wrote(() => w.say(looked, ready))).entries, [
                taken((0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(3))),
            ]);
            const back = await w.create(bill_first_design_js_1.D.sent, { name: 'Back', sent_back_at: (0, bill_first_world_js_1.instantOf)(new Date()) }, { arrival });
            await w.create(`${bill_first_design_js_1.D.sent}_lines`, { line_number: '1', description: 'Broken', quantity: '2', unit: 'EA' }, { parent: back, arrival_line: line });
            const send = operation(`${bill_first_design_js_1.D.sent}_action_mark_ready`);
            const going = await w.look(back, send);
            strict_1.default.equal(why(going), '');
            strict_1.default.deepEqual((await wrote(() => w.say(going, send))).entries, [
                `${at.today}: accrued_liability 2400, inventory_asset -2400`,
            ]);
            await w.agree('by an action of their own');
        });
    });
});
