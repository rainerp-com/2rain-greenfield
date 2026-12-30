"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-787 (estimate 120 s)
/**
 * INTERCO-STOCK-1: goods go from one of your own companies to another with one
 * press, at cost, in both or in neither. The amounts are this file's own
 * arithmetic. 12 filters cost 58.80; 5 of them are 24.50.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const company_move_world_js_1 = require("../helpers/company-move-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
(0, node_test_1.default)('goods go from one own company to another at cost, both or neither', { timeout: 600_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const m = await (0, company_move_world_js_1.companyMoves)(w, p);
    await m.company(company_move_world_js_1.RENTAL, 'Rental', true);
    await m.company(company_move_world_js_1.FABRICATION, 'Fabrication', true);
    await m.pair(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL);
    await m.pair(agent_world_js_1.COMPANY, company_move_world_js_1.FABRICATION);
    const filter = await p.newItem();
    await p.receive(filter, [['12', '4.9']]);
    await t.test('12 filters cost 58.80 in the shop', async () => {
        strict_1.default.equal(await m.stock(agent_world_js_1.COMPANY), 5880);
        strict_1.default.equal(await m.stock(company_move_world_js_1.RENTAL), 0);
    });
    /** What each of the two documents says about the other. */
    const halves = (moved) => w.runtime.entry.run(w.manager, async (view) => {
        const said = [];
        for (const id of [moved.fromDocument, moved.toDocument])
            said.push((await w.runtime.companyMoves.ofDocument(view, moved.documentEntity, id))?.sentence);
        return said;
    });
    const five = m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [{ item: filter, quantity: '5.0' }]);
    let first = '';
    await t.test('5 of them: 34.30 left, 24.50 owed on both sides, 0.00 together', async () => {
        const { shown, moved } = await m.move(five);
        first = moved.moveId;
        strict_1.default.equal(shown.total, 'CAD 24.50');
        strict_1.default.equal(shown.lines[0].quantity, '5');
        // What any review can show before the yes, in words.
        strict_1.default.deepEqual(shown.told, [
            'These goods leave DEFAULT and come to RENTAL.',
            'Cost: CAD 24.50, the same in both companies.',
            "If a supplier's bill or freight for these goods comes in later at another cost, the difference stays in DEFAULT and is a cost there.",
            'Make no invoice between the two companies for these goods as well: they would be owed twice.',
        ]);
        strict_1.default.deepEqual([shown.lines[0].cost, shown.books, shown.withheld], ['24.50', true, false]);
        strict_1.default.deepEqual(shown.entries.from.map((l) => [l.side, l.amount]), [
            ['debit', '24.50'],
            ['credit', '24.50'],
        ]);
        strict_1.default.equal(await m.stock(agent_world_js_1.COMPANY), 3430);
        strict_1.default.equal(await m.stock(company_move_world_js_1.RENTAL), 2450);
        strict_1.default.equal(await m.owed(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL), 2450);
        strict_1.default.equal(await m.owes(company_move_world_js_1.RENTAL, agent_world_js_1.COMPANY), 2450);
        strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, filter), [7, 3430]);
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, filter), [5, 2450]);
        strict_1.default.deepEqual(await m.together([agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL]), {
            stock: 5880,
            between: 0,
            differences: 0,
        });
        await m.agrees(agent_world_js_1.COMPANY, 'after the move');
        await m.agrees(company_move_world_js_1.RENTAL, 'after the move');
        strict_1.default.ok(moved.entryNumbers.from && moved.entryNumbers.to);
        strict_1.default.deepEqual(await halves(moved), [
            'These goods left in a move to RENTAL.',
            'These goods came in a move from DEFAULT.',
        ]);
    });
    // BATCH-282, with INTERCO-REPORT-1.
    await t.test('put together: 24.50 on both sides is taken out whole', async () => {
        const year = new Date().getUTCFullYear();
        const answer = await w.runtime.entry.run(w.manager, (view) => w.runtime.companiesTogether.read(view, {
            companies: [agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL],
            from: `${String(year - 1)}-01-01`,
            through: `${String(year + 1)}-12-31`,
        }));
        strict_1.default.ok(answer.kind === 'together', JSON.stringify(answer));
        strict_1.default.deepEqual(answer.owed, [
            {
                owed: agent_world_js_1.COMPANY,
                owing: company_move_world_js_1.RENTAL,
                saysOwed: '24.50',
                saysOwing: '24.50',
                difference: null,
                signed: '0.00',
                accounts: [true, true],
            },
        ]);
        strict_1.default.deepEqual([answer.balance.left, answer.linked], ['0.00', []]);
    });
    await t.test('the same press again moves nothing', async () => {
        const subject = m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [
            { item: filter, quantity: '1' },
        ]);
        const shown = m.said(await m.preview(subject));
        const [a, b] = await Promise.all([
            m.confirm(subject, shown),
            m.confirm(subject, shown),
        ]);
        const again = m.done(await m.confirm(subject, shown));
        strict_1.default.equal(m.done(a).moveId, m.done(b).moveId);
        strict_1.default.equal(again.moveId, m.done(a).moveId);
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, filter), [6, 2940]);
        await m.move({ undoes: again.moveId });
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, filter), [5, 2450]);
    });
    await t.test('undone: 58.80 and 0.00, once', async () => {
        const { shown, moved } = await m.move({ undoes: first });
        strict_1.default.equal(shown.undo, true);
        strict_1.default.equal(moved.undoes, first);
        strict_1.default.deepEqual(shown.told, [
            'This takes a move back: the goods leave RENTAL and are in DEFAULT again.',
            'Cost: CAD 24.50, the same in both companies.',
        ]);
        strict_1.default.deepEqual(await halves(moved), [
            'With this move to DEFAULT an earlier one was taken back.',
            'With this move from RENTAL an earlier one was taken back.',
        ]);
        const recent = await w.runtime.entry.run(w.manager, (view) => w.runtime.companyMoves.recent(view));
        strict_1.default.deepEqual(recent
            .filter((r) => [first, moved.moveId].includes(r.moveId))
            .map((r) => [r.from, r.to, r.undo, r.undone]), [
            ['RENTAL', 'DEFAULT', true, false],
            ['DEFAULT', 'RENTAL', false, true],
        ]);
        strict_1.default.equal(await m.stock(agent_world_js_1.COMPANY), 5880);
        strict_1.default.equal(await m.stock(company_move_world_js_1.RENTAL), 0);
        strict_1.default.equal(await m.owed(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL), 0);
        strict_1.default.equal(await m.owes(company_move_world_js_1.RENTAL, agent_world_js_1.COMPANY), 0);
        strict_1.default.equal(await m.owed(company_move_world_js_1.RENTAL, agent_world_js_1.COMPANY), 0);
        await m.agrees(agent_world_js_1.COMPANY, 'after the undo');
        await m.agrees(company_move_world_js_1.RENTAL, 'after the undo');
        await m.refused({ undoes: first }, /taken back already/u);
        await m.refused({ undoes: moved.moveId }, /Goods cannot be moved between these companies|taken back/u);
    });
    await t.test('3 plates at 100.00, one by one: never a cent lost', async () => {
        const plate = await p.newItem();
        await p.receive(plate, [
            ['1', '33.34'],
            ['1', '33.33'],
            ['1', '33.33'],
        ]);
        const costs = [];
        for (let n = 0; n < 3; n += 1)
            costs.push((await m.move(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.FABRICATION, [
                { item: plate, quantity: '1' },
            ]))).shown.lines[0].cost);
        strict_1.default.deepEqual([...costs].sort(), ['33.33', '33.33', '33.34']);
        strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, plate), [0, 0]);
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.FABRICATION, plate), [3, 10000]);
        strict_1.default.equal(await m.owes(company_move_world_js_1.FABRICATION, agent_world_js_1.COMPANY), 10000);
        await m.agrees(agent_world_js_1.COMPANY, 'after three plates');
        await m.agrees(company_move_world_js_1.FABRICATION, 'after three plates');
    });
    await t.test('the cents that left come in, not the average that is there', async () => {
        const part = await p.newItem();
        await p.receive(part, [['3', '10']]);
        await m.receiveIn(company_move_world_js_1.RENTAL, part, [{ quantity: '2', unitCost: '4' }]);
        await m.move(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [{ item: part, quantity: '1' }]));
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, part), [3, 1800]);
        strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, part), [2, 2000]);
        // Two lines of one item are one sum, to the cent.
        await m.move(m.goods(company_move_world_js_1.RENTAL, agent_world_js_1.COMPANY, [
            { item: part, quantity: '1' },
            { item: part, quantity: '1' },
        ]));
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, part), [1, 600]);
        strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, part), [4, 3200]);
        await m.agrees(company_move_world_js_1.RENTAL, 'after both ways');
    });
    await t.test('two people at one moment in opposite directions both get through', async () => {
        const part = await p.newItem();
        await p.receive(part, [['5', '2']]);
        await m.receiveIn(company_move_world_js_1.RENTAL, part, [{ quantity: '5', unitCost: '3' }]);
        const there = m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [
            { item: part, quantity: '5' },
        ]);
        const back = m.goods(company_move_world_js_1.RENTAL, agent_world_js_1.COMPANY, [{ item: part, quantity: '5' }]);
        const shown = [
            m.said(await m.preview(there)),
            m.said(await m.preview(back)),
        ];
        const answers = await Promise.all([
            m.confirm(there, shown[0]),
            m.confirm(back, shown[1]),
        ]);
        // Whoever comes second reads changed figures; nobody circles.
        const moved = answers.filter((a) => a.kind === 'moved').length;
        strict_1.default.ok(moved >= 1, JSON.stringify(answers));
        for (const a of answers)
            if (a.kind === 'refused')
                strict_1.default.match(a.sentence, /Something changed since you read/u);
        const [here, away] = [
            await m.book(agent_world_js_1.COMPANY, part),
            await m.book(company_move_world_js_1.RENTAL, part),
        ];
        strict_1.default.equal(here[0] + away[0], 10);
        strict_1.default.equal(here[1] + away[1], 2500);
        await m.agrees(agent_world_js_1.COMPANY, 'after both at once');
        await m.agrees(company_move_world_js_1.RENTAL, 'after both at once');
    });
    await t.test('figures that changed since the review move nothing', async () => {
        const part = await p.newItem();
        await p.receive(part, [['2', '5']]);
        const one = m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [{ item: part, quantity: '1' }]);
        const shown = m.said(await m.preview(one));
        await p.receive(part, [['2', '9']]);
        const before = await m.everything();
        const answer = await m.confirm(one, shown);
        strict_1.default.equal(answer.kind, 'refused');
        strict_1.default.match(answer.sentence, /Something changed since you read/u);
        strict_1.default.deepEqual(await m.everything(), before);
        // Nor does a yes to one move carry another.
        const other = await m
            .confirm(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [{ item: part, quantity: '2' }]), {
            ...m.said(await m.preview(one)),
            requestKey: (0, node_crypto_1.randomUUID)(),
        })
            .catch((error) => ({
            kind: 'refused',
            sentence: String(error),
        }));
        strict_1.default.equal(other.kind, 'refused');
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, part), [0, 0]);
    });
    await t.test('goods that left the other company since are not taken back', async () => {
        const part = await p.newItem();
        await p.receive(part, [['4', '6']]);
        const { moved } = await m.move(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [{ item: part, quantity: '4' }]));
        await m.move(m.goods(company_move_world_js_1.RENTAL, agent_world_js_1.COMPANY, [{ item: part, quantity: '1' }]));
        await m.refused({ undoes: moved.moveId }, /has left RENTAL since these goods came/u);
    });
}, true, 'purchases'));
