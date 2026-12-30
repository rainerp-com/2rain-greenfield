"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-675 (estimate 200 s)
/**
 * LINK-SET-LATER S3: what names a record by a link of its own and stands
 * nowhere on the record's (B1): money held for it, and any other record that
 * also names its customer. A job of 102.00 with 50.00 held for it keeps its
 * customer until the money is given back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const money_asks_world_js_1 = require("../helpers/money-asks-world.js");
const STEPS = [
    ...money_asks_design_js_1.MONEY_STEPS,
    { name: 'Whom a job is for', draft: () => (0, link_later_change_js_1.mayChange)(money_asks_design_js_1.JOB, ['customer']) },
];
(0, node_test_1.default)('money held for a job, and what else names it', { timeout: 600_000 }, (t) => (0, money_asks_world_js_1.withMoneyWorld)('link-later-money', async (w) => {
    const pages = (0, link_later_world_js_1.linkLaterPages)({
        run: (actor, body) => w.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
        gateway: w.runtime.linkChanges,
    });
    const oak = await w.create('party', {
        number: 'C-2',
        name: 'Oak Hill',
    });
    const job = async () => {
        const { id } = await w.priced(money_asks_design_js_1.JOB, `Pump ${(0, node_crypto_1.randomUUID)().slice(0, 4)}`, [['Repair', '102.00']]);
        return { id, at: pages.ask(money_asks_design_js_1.JOB, 'customer', id, oak) };
    };
    const standing = async (at) => {
        const seen = await pages.look(at);
        return [
            (0, link_later_world_js_1.reasonOf)(seen),
            seen.kind === 'refused'
                ? (seen.rests?.map(({ record }) => record?.recordId) ?? [])
                : [],
        ];
    };
    await t.test('50.00 held for it, in draft and issued', async () => {
        const { id, at } = await job();
        const draft = await w.draftHold(money_asks_design_js_1.HELD, id, '50');
        strict_1.default.deepEqual(await standing(at), ['paying', [draft]]);
        await w.press(`${money_asks_design_js_1.HELD}_archive`, await w.onRecord(money_asks_design_js_1.HELD, draft));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), 'preview');
        const money = await w.receive('50');
        const held = await w.hold(money, id, '50');
        strict_1.default.deepEqual(await standing(at), ['paid', [held.id]]);
        // Given back and voided: nothing of him is left on it.
        await w.freeHeld(money, held.id);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(at)), 'changed');
    });
    await t.test('another record of it that names the same one', async () => {
        const { id, at } = await job();
        const extra = await w.priced(money_asks_design_js_1.EXTRA, 'Hose', [['Hose', '5']], {
            job: id,
        });
        strict_1.default.deepEqual(await standing(at), ['named', [extra.id]]);
        for (const [type, one] of [
            [`${money_asks_design_js_1.EXTRA}_lines`, extra.lines[0]],
            [money_asks_design_js_1.EXTRA, extra.id],
        ])
            await w.press(`${type}_archive`, await w.onRecord(type, one));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), 'preview');
        // One for somebody else says nothing about whom the job is for.
        await w.priced(money_asks_design_js_1.EXTRA, 'Lamp', [['Lamp', '5']], {
            job: id,
            customer: await w.create('party', { number: 'C-3', name: 'Elm' }),
        });
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), 'preview');
    });
    await t.test('a bill: in draft, issued, void', async () => {
        const { id, at } = await job();
        const bill = (await w.bill(money_asks_design_js_1.JOB, id));
        strict_1.default.deepEqual(await standing(at), ['drafted', [bill]]);
        await w.issue(bill);
        strict_1.default.deepEqual(await standing(at), ['billed', [bill]]);
        await w.press(`${money_asks_design_js_1.BILL}_action_void`, await w.onRecord(money_asks_design_js_1.BILL, bill, { reason: 'Wrong one' }));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(at)), 'changed');
        strict_1.default.deepEqual(await w.amounts((await w.bill(money_asks_design_js_1.JOB, id))), [
            '102.00',
        ]);
    });
    await t.test('B3: the issue of held money holds the job first', async () => {
        const { id } = await job();
        const money = await w.receive('50');
        const hold = await w.draftHold(money_asks_design_js_1.HELD, id, '50');
        const reviewed = await w.review(`${money_asks_design_js_1.HELD}_action_issue`, hold, {
            source: money,
            applicationId: (0, node_crypto_1.randomUUID)(),
        });
        const client = await w.pool.connect();
        let done = false;
        let issued;
        try {
            await client.query('BEGIN');
            await client.query(`SELECT FROM north_star_module.${await w.tableOf(money_asks_design_js_1.JOB)} WHERE record_id=$1 FOR NO KEY UPDATE`, [id]);
            issued = w.confirm(`${money_asks_design_js_1.HELD}_action_issue`, reviewed).then(() => {
                done = true;
            });
            await new Promise((later) => setTimeout(later, 1500));
            strict_1.default.equal(done, false, 'it was issued beside a change of the job');
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
        await issued;
        strict_1.default.equal(done, true);
    });
}, STEPS));
