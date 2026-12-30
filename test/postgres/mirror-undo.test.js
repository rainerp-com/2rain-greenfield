"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-298 (estimate 365 s)
/**
 * LEDGER-ENTRIES-2: one press takes back a press with two entries. The real
 * void and the real put-back, in one transaction, after `planJournalMirrors`.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const mirror_undo_world_js_1 = require("../helpers/mirror-undo-world.js");
(0, node_test_1.default)('the undo of a unit out at cost and an issued invoice, in one press', async (t) => {
    const s = await (0, mirror_undo_world_js_1.mirrorUndoWorld)('mirror-undo');
    /** What a refused press may not change. */
    const all = async () => ({
        journal: await s.journal(),
        stock: await s.stock(),
        balances: await s.balances(),
    });
    const states = async (undo) => [
        await s.stateOf('invoice', undo.invoice),
        await s.stateOf('work_order_lines_stock_return', undo.back),
    ];
    await t.test('U0: the put-back carries another day than today: refused at commit, nothing stays; with the moment of the press it is done', async () => {
        const undo = await s.prepare('U0', await s.sellByHand('U0', 2));
        await s.dateBack(undo.back, 1);
        const held = await all();
        strict_1.default.match(await s.undoBoth(await s.reviewAgain(undo)), /ledger\.mirrorDay: /u, 'two days in one undo');
        strict_1.default.deepEqual(await all(), held);
        strict_1.default.deepEqual(await states(undo), ['open', 'ready']);
        await s.dateBack(undo.back, 0);
        strict_1.default.equal(await s.undoBoth(await s.reviewAgain(undo)), 'done');
        const made = await s.lastMade();
        strict_1.default.deepEqual((await s.journal()).slice(-2).map(({ day }) => day), [made, made]);
    });
    await t.test('U1: 9,400.00 of stock and an invoice of 11,300.00 are taken back in one press: two opposite entries of today, every figure as before', async () => {
        const before = { balances: await s.balances(), stock: await s.stock() };
        const id = await s.sell('U1');
        const sold = await s.journal();
        strict_1.default.deepEqual(sold.slice(-2).map(({ reason, lines }) => [reason, lines]), [
            ['stock.shipment', ['1200 C 940000', '5000 D 940000']],
            ['openItem.issue', ['1100 D 1130000', '4000 C 1130000']],
        ]);
        strict_1.default.deepEqual(await s.stock(), {
            units: before.stock.units - 1,
            cents: before.stock.cents - 940000,
        });
        const undo = await s.prepare('U1', id);
        strict_1.default.deepEqual(await s.journal(), sold, 'the review posted');
        strict_1.default.equal(await s.undoBoth(undo), 'done');
        const after = await s.journal();
        const { made } = after.at(-1);
        strict_1.default.deepEqual(after.slice(0, -2), sold);
        strict_1.default.deepEqual(after
            .slice(-2)
            .map(({ n, reason, day, lines }) => [n, reason, day, lines]), [
            [
                sold.length + 1,
                'openItem.void',
                made,
                ['1100 C 1130000', '4000 D 1130000'],
            ],
            [
                sold.length + 2,
                'stock.shipmentMirror',
                made,
                ['1200 D 940000', '5000 C 940000'],
            ],
        ]);
        strict_1.default.deepEqual(await s.stock(), before.stock);
        const balances = await s.balances();
        for (const [code, net] of Object.entries(balances))
            strict_1.default.equal(net, before.balances[code] ?? 0, code);
        strict_1.default.deepEqual(await s.invoices('U1'), [
            ['FN-000002', '11300', 'void'],
        ]);
    });
    await t.test('U2: the same press twice at once, and once more; the put-back first this time: each entry is mirrored once', async () => {
        const undo = await s.prepare('U2', await s.sell('U2'));
        const held = await s.journal();
        const press = () => s.undoBoth(undo, { order: ['back', 'void'] });
        const both = await Promise.all([press(), press()]);
        strict_1.default.ok(both.includes('done'), both.join(' | '));
        strict_1.default.equal(await press(), 'done');
        strict_1.default.deepEqual((await s.journal()).slice(held.length).map(({ reason }) => reason), ['stock.shipmentMirror', 'openItem.void']);
    });
    await t.test('U3: without the door the second undo is refused as today, in either order, and nothing stays', async () => {
        const undo = await s.prepare('U3', await s.sell('U3'));
        const held = await all();
        for (const order of [
            ['void', 'back'],
            ['back', 'void'],
        ])
            strict_1.default.match(await s.undoBoth(undo, { door: false, order }), /ledger\.oneEntryPerTransaction|INVENTORY_POSTING_STORAGE_REJECTED/u);
        strict_1.default.deepEqual(await all(), held);
        strict_1.default.deepEqual(await states(undo), ['open', 'ready']);
        strict_1.default.equal(await s.undoBoth(undo), 'done', 'it can be pressed later');
    });
    await t.test('U4: only one of the two is undone after the door: the commit refuses it, and nothing stays', async () => {
        const undo = await s.prepare('U4', await s.sell('U4'));
        const held = await all();
        for (const only of ['void', 'back'])
            strict_1.default.match(await s.undoBoth(undo, { only }), /ledger\.planMirrorMissing/u, only);
        strict_1.default.deepEqual(await all(), held);
        strict_1.default.deepEqual(await states(undo), ['open', 'ready']);
    });
    await t.test('U5: a payment, a credit, a closed period, an undo by hand in between: refused in the words of the single undo, nothing half done', async () => {
        const id = await s.sell('U5');
        const undo = await s.prepare('U5', id);
        const last = (said) => said.split(' < ').at(-1);
        const refused = async (what, words, single) => {
            const held = await all();
            const again = await s.reviewAgain(undo);
            for (const order of [
                ['void', 'back'],
                ['back', 'void'],
            ]) {
                const said = await s.undoBoth({ ...again, attempt: (0, node_crypto_1.randomUUID)() }, { order });
                strict_1.default.match(said, words, what);
                strict_1.default.deepEqual(await all(), held, what);
            }
            const alone = await single();
            strict_1.default.match(alone, words, what);
            strict_1.default.equal(last(await s.undoBoth({ ...again, attempt: (0, node_crypto_1.randomUUID)() })), last(alone), what);
            strict_1.default.deepEqual(await all(), held, what);
            strict_1.default.deepEqual(await states(undo), ['open', 'ready'], what);
        };
        const payment = await s.payment(undo.invoice, '300');
        strict_1.default.equal(await payment.use(), 'done');
        const paid = await all();
        const again = await s.reviewAgain(undo);
        const said1 = await s.undoBoth(again);
        const alone1 = await s.byHand.void(undo.invoice);
        strict_1.default.match(alone1, /openItem\./u);
        strict_1.default.equal(last(said1), last(alone1), 'paid');
        strict_1.default.deepEqual(await all(), paid, 'paid');
        await payment.release();
        const credit = await s.credit(undo.invoice, '100');
        strict_1.default.equal(await credit.issue(), 'done');
        await refused('credited', /credit/iu, () => s.byHand.void(undo.invoice));
        await s.press('credit', 'action_void', credit.id, { arguments: {} });
        const close = (through) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(s.admin, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [s.company, through]);
        await close('2099-12-31');
        try {
            await refused('closed', /ledger\.closedBooks: 2099-12-31/u, () => s.byHand.void(undo.invoice));
            let reached = false;
            await s.undoBoth(await s.reviewAgain(undo), {
                between: () => {
                    reached = true;
                    return Promise.resolve();
                },
            });
            strict_1.default.equal(reached, false, 'closed, and the undo went on');
        }
        finally {
            await close(null);
        }
        const fresh = await s.reviewAgain(undo);
        strict_1.default.equal(await s.undoBoth(fresh), 'done');
        const held = await all();
        const stale = {
            ...fresh,
            attempt: (0, node_crypto_1.randomUUID)(),
            keys: [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()],
        };
        const said = await s.undoBoth(stale);
        strict_1.default.notEqual(said, 'done');
        t.diagnostic(`pressed after it was undone: ${said}`);
        strict_1.default.deepEqual(await all(), held, 'undone twice');
    });
    await t.test('U6: two people at once: one undoes it, the other is refused, and each entry is mirrored once', async () => {
        const first = await s.prepare('U6', await s.sell('U6'));
        const second = await s.reviewAgain(first);
        const held = await s.journal();
        const said = await Promise.all([s.undoBoth(first), s.undoBoth(second)]);
        t.diagnostic(said.join(' | '));
        strict_1.default.equal(said.filter((one) => one === 'done').length, 1, said.join(' | '));
        strict_1.default.equal((await s.journal()).length, held.length + 2);
    });
    await t.test('U7: the same two by their own buttons write the same lines, as before', async () => {
        const undo = await s.prepare('U7', await s.sell('U7'));
        const held = await s.journal();
        strict_1.default.equal(await s.byHand.void(undo.invoice), 'done');
        strict_1.default.equal(await s.byHand.back(undo.back), 'done');
        strict_1.default.deepEqual((await s.journal())
            .slice(held.length)
            // Two presses: each on the day it was made.
            .map(({ reason, day, made, lines }) => [reason, day === made, lines]), [
            ['openItem.void', true, ['1100 C 1130000', '4000 D 1130000']],
            ['stock.shipmentMirror', true, ['1200 D 940000', '5000 C 940000']],
        ]);
    });
    await t.test('U8: one half was undone by hand in between: a void is not done twice, and the very put-back that was confirmed answers as it does when it is pressed again; no entry is mirrored twice', async () => {
        const voided = await s.prepare('U8a', await s.sell('U8a'));
        strict_1.default.equal(await s.byHand.void(voided.invoice), 'done');
        const held = await all();
        strict_1.default.match(await s.undoBoth(voided, { order: ['back', 'void'] }), /openItem\.recordChanged$/u);
        strict_1.default.deepEqual(await all(), held);
        strict_1.default.deepEqual(await states(voided), ['void', 'ready']);
        const back = await s.prepare('U8b', await s.sell('U8b'));
        const before = await all();
        strict_1.default.equal(await s.byHand.back(back.back), 'done');
        strict_1.default.equal(await s.undoBoth(back), 'done');
        const after = await all();
        strict_1.default.deepEqual(after.journal.slice(before.journal.length).map(({ reason }) => reason), ['stock.shipmentMirror', 'openItem.void']);
        strict_1.default.equal(after.stock.cents, before.stock.cents + 940000);
    });
    const costAccount = (active) => s.admin.query(`UPDATE platform.ledger_accounts SET active=${String(active)} WHERE account_code='5000'`);
    await t.test('U9: the account of the cost is not active: the put-back could only be held, so the whole press is refused before anything is written; alone it is still held', async () => {
        const undo = await s.prepare('U9', await s.sell('U9'));
        const held = await all();
        await costAccount(false);
        try {
            for (const order of [
                ['void', 'back'],
                ['back', 'void'],
            ])
                strict_1.default.match(await s.undoBoth(undo, { order }), /ledger\.mirrorAccountInactive: 5000$/u, 'half an undo');
            strict_1.default.deepEqual(await all(), held);
            strict_1.default.deepEqual(await states(undo), ['open', 'ready']);
            strict_1.default.equal(await s.byHand.back(undo.back), 'done');
            strict_1.default.deepEqual(await s.journal(), held.journal, 'held, as today');
        }
        finally {
            await costAccount(true);
        }
        await s.release(undo.back);
    });
    await t.test('U11: a slip whose entry was held: while it is held the press is refused as the put-back alone is; released, its entry is mirrored like any other', async () => {
        await costAccount(false);
        const id = await s.sell('U11').finally(() => costAccount(true));
        const undo = await s.prepare('U11', id);
        const held = await all();
        strict_1.default.notEqual(await s.undoBoth(undo), 'done', 'a held slip was undone');
        strict_1.default.deepEqual(await all(), held);
        // Released after the door counted one entry: the old guard stands.
        const late = await s.undoBoth(undo, {
            between: () => s.release(undo.slip),
        });
        strict_1.default.match(late, /oneEntryPerTransaction|INVENTORY_POSTING_STORAGE_REJECTED/u);
        const released = await all();
        strict_1.default.equal(released.journal.length, held.journal.length + 1);
        strict_1.default.equal(released.journal.at(-1).reason, 'stock.release');
        strict_1.default.equal(await s.undoBoth(await s.reviewAgain(undo)), 'done');
        strict_1.default.deepEqual((await s.journal())
            .slice(-2)
            .map(({ reason, lines }) => [reason, lines]), [
            ['openItem.void', ['1100 C 1130000', '4000 D 1130000']],
            ['stock.shipmentMirror', ['1200 D 940000', '5000 C 940000']],
        ]);
    });
});
