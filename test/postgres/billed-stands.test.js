"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-327 (estimate 130 s)
/**
 * BILLED-STANDS-1 on PostgreSQL: work with something issued and not credited
 * on it is not cancelled, turned back or closed half billed; what a bill
 * rested on stays; shares are taken back last first; and beside an agreed
 * price nothing else is billed. Every step is the operation its page presses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const ONE = [{ name: 'North', agreed: '8000' }];
(0, node_test_1.default)('work that is billed stands', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('billed-stands', billed_stands_fixture_js_1.STANDS_STEPS, async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    /** A project agreed, its section in work, and its work order. */
    const working = async (name) => {
        const deal = await o.deal(name, ONE);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const section = deal.sections[0];
        const work = await o.startByHand(deal.id, section.id);
        await o.edit(proof2_make_contract_js_1.WORK, work, { reason: 'Drawing withdrawn' });
        return { deal: deal.id, section, work };
    };
    const billed = async (section, upTo) => o.issue((await o.billUpTo(section, upTo)).documentId);
    const names = async (said, bill) => {
        const number = await o.number(bill);
        strict_1.default.match(number, /^B-/u);
        strict_1.default.ok(said.includes(`issued bill ${number}`), said);
        strict_1.default.match(said, /[Vv]oid/u);
        strict_1.default.match(said, /credit/u);
    };
    await t.test('a job with 50.00 issued is not cancelled', async () => {
        const { id } = await o.repair('Pump', ['50']);
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'open');
        const bill = (await o.billCosts(id)).documentId;
        // A draft holds nothing back; it is issued here.
        await o.issue(bill);
        const said = await o.go(id, 'cancel');
        strict_1.default.notEqual(said, 'done', 'a job with an issued bill was cancelled');
        await names(said, bill);
        strict_1.default.equal(await o.state(billed_stands_fixture_js_1.REPAIR, id), 'open');
        const back = await o.go(id, 'back_to_draft');
        strict_1.default.notEqual(back, 'done', 'a billed job was turned back');
        await names(back, bill);
        // Undo: void, and it goes.
        strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, bill), 'succeeded');
        strict_1.default.equal(await o.go(id, 'cancel'), 'done');
    });
    await t.test('while a section is being billed its project is not turned back', async () => {
        const deal = await o.deal('Busy', ONE);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        // Issue holds what it bills so until it commits.
        const other = await o.pool.connect();
        try {
            await other.query('BEGIN');
            await other.query(`SELECT 1 FROM ${await o.tableOf(proof2_make_contract_js_1.SECTION)} WHERE record_id=$1 FOR SHARE`, [deal.sections[0].id]);
            strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote')), /somebody else is working on something that belongs to this record\. Try again\./u, 'a project was turned back while its section was being billed');
        }
        finally {
            await other.query('ROLLBACK');
            other.release();
        }
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote')), 'done');
    });
    await t.test('finished work is reopened, and closed when it is billed', async () => {
        const { id } = await o.repair('Hoist', ['50']);
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'open');
        await o.issue((await o.billCosts(id)).documentId);
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'complete');
        strict_1.default.equal(await o.go(id, 'reopen'), 'done');
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'complete');
        strict_1.default.equal(await o.go(id, 'close'), 'done');
        strict_1.default.equal(await o.go(id, 'open_again'), 'done');
    });
    await t.test('a credit in full lets it go, a credit in part does not', async () => {
        const { id } = await o.repair('Winch', ['50']);
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'open');
        const bill = await o.issue((await o.billCosts(id)).documentId);
        await o.credit(bill, '20');
        const said = await o.go(id, 'cancel');
        strict_1.default.notEqual(said, 'done', '30.00 of the bill still stands');
        await names(said, bill);
        await o.credit(bill, '30');
        strict_1.default.equal(await o.go(id, 'cancel'), 'done');
    });
    await t.test('a project is no quote again while its section is billed', async () => {
        const one = await working('Quote');
        const bill = await billed(one.section, '40');
        const cancel = await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, one.work, 'cancel'));
        strict_1.default.notEqual(cancel, 'done', 'the work behind a bill was cancelled');
        await names(cancel, bill);
        strict_1.default.equal(await o.state(proof2_make_contract_js_1.WORK, one.work), 'new');
        const away = await o.archive(proof2_make_contract_js_1.WORK, one.work);
        strict_1.default.notEqual(away, 'succeeded', 'the work behind a bill was archived');
        // Another live work order takes its place: this one may go.
        const second = await o.create(proof2_make_contract_js_1.WORK, { name: 'Second', reason: 'Not needed' }, { section: one.section.id, project: one.deal });
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, one.work, 'cancel')), 'done');
        strict_1.default.notEqual(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, second, 'cancel')), 'done');
        // Undo: void, and both go back.
        strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, bill), 'succeeded');
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, second, 'cancel')), 'done');
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, one.deal, 'back_to_quote')), 'done');
    });
    await t.test('an extra the customer declined is not asked for at the end', async () => {
        const deal = await o.deal('Whole', [
            { name: 'North', agreed: '8000' },
            { name: 'South', agreed: '2000' },
        ]);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const extra = await o.section(deal.id, {
            name: 'Whole Extra',
            agreed: '700',
        });
        await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'ask');
        const openAt = async () => {
            const asked = await o.rest(proof2_make_contract_js_1.DEAL, deal.id, 'close');
            return asked.status === 'open'
                ? asked.lines.map((one) => `${one.left} of ${one.name}`)
                : asked.status;
        };
        for (const one of deal.sections) {
            await o.startByHand(deal.id, one.id);
            await billed(one, '100');
            await o.move(proof2_make_contract_js_1.SECTION, one.id, 'finish');
            await o.move(proof2_make_contract_js_1.SECTION, one.id, 'all_billed');
        }
        strict_1.default.equal(await openAt(), 'none', 'a waiting offer is asked for');
        await o.edit(proof2_make_contract_js_1.SECTION, extra.id, { answer: 'Yes, by phone' });
        await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'approve');
        strict_1.default.deepEqual(await openAt(), ['CAD 700.00 of Whole Extra'], 'an approved extra that was never billed is not named');
        await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'drop');
        strict_1.default.equal(await openAt(), 'none', 'a declined extra is asked for');
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'close')), 'done');
    });
    await t.test('and not even when no rule of the owner stops it', async () => {
        const deal = await o.deal('Bare', ONE);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const section = deal.sections[0];
        // Not linked to the project, so the owner's rule does not see it.
        await o.create(proof2_make_contract_js_1.WORK, { name: 'Alone' }, { section: section.id });
        await o.move(proof2_make_contract_js_1.SECTION, section.id, 'start_work');
        const bill = await billed(section, '40');
        const said = await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote'));
        strict_1.default.notEqual(said, 'done', 'a project with 3,200.00 billed is a quote');
        await names(said, bill);
    });
    await t.test('a section at 40 % is closed only with a yes that names the rest', async () => {
        const one = await working('Close');
        await billed(one.section, '40');
        await o.move(proof2_make_contract_js_1.SECTION, one.section.id, 'finish');
        const said = await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.SECTION, one.section.id, 'all_billed'));
        strict_1.default.notEqual(said, 'done', 'a section at 40 % was closed unasked');
        strict_1.default.match(said, /Not billed yet: CAD 4,800\.00 of Close North \(40 % is billed\)\./u);
        strict_1.default.match(said, /say there why it will never be billed/u);
        const asked = await o.rest(proof2_make_contract_js_1.SECTION, one.section.id, 'all_billed');
        strict_1.default.equal(asked.status, 'open');
        // A yes to other figures is no yes, and one without a reason neither.
        for (const [seen, reason] of [
            ['another', 'The customer stopped'],
            [asked.status === 'open' ? asked.seen : '', ' '],
        ])
            strict_1.default.notEqual(await (0, proof2_make_deal_js_1.refused)(o.closed(proof2_make_contract_js_1.SECTION, one.section.id, 'all_billed', { seen, reason })), 'done', 'closed without a yes to these figures');
        const yes = {
            seen: asked.status === 'open' ? asked.seen : '',
            reason: 'The customer stopped',
        };
        // Only a page shows the figures a yes is given to.
        strict_1.default.notEqual(await (0, proof2_make_deal_js_1.refused)(o.closed(proof2_make_contract_js_1.SECTION, one.section.id, 'all_billed', yes, 'AGENT')), 'done', 'closed by a channel that shows no figures');
        await o.closed(proof2_make_contract_js_1.SECTION, one.section.id, 'all_billed', yes);
        strict_1.default.deepEqual(await o.keptRest(one.section.id), [
            {
                rest: [
                    { name: 'Close North', percent: '40', left: 'CAD 4,800.00' },
                ],
                reason: 'The customer stopped',
            },
        ]);
        // The project asks the same, and nothing is credited.
        strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, one.deal, 'close')), /CAD 4,800\.00 of Close North/u);
        const whole = await o.rest(proof2_make_contract_js_1.DEAL, one.deal, 'close');
        strict_1.default.equal(whole.status, 'open');
        await o.closed(proof2_make_contract_js_1.DEAL, one.deal, 'close', {
            seen: whole.status === 'open' ? whole.seen : '',
            reason: 'The customer stopped',
        });
        // Undo: opened again, and the rest can be billed after all.
        await o.move(proof2_make_contract_js_1.DEAL, one.deal, 'reopen');
        await o.move(proof2_make_contract_js_1.SECTION, one.section.id, 'bill_again');
        const last = await billed(one.section, '100');
        strict_1.default.equal(await o.total(last), '4800.00');
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.SECTION, one.section.id, 'all_billed')), 'done');
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, one.deal, 'close')), 'done');
    });
    await t.test('without its work order a section is not billed again', async () => {
        const one = await working('Again');
        const draft = (await o.billUpTo(one.section, '40')).documentId;
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, one.work, 'cancel')), 'done');
        const late = await (0, proof2_make_deal_js_1.refused)(o.issue(draft));
        strict_1.default.notEqual(late, 'done', 'a draft was issued without the work behind it');
        // The press takes the line off that draft, and bills nothing.
        const said = await o.billUpTo(one.section, '50');
        strict_1.default.equal(said.drafted, 0, 'a section without live work was billed');
        strict_1.default.match(String(said.notes), /cancelled/u);
        const again = await (0, proof2_make_deal_js_1.refused)(o.billUpTo(one.section, '50'));
        strict_1.default.match(again, /every work orders record .* is cancelled/u);
        // Undo: a new work order, and it is billed.
        await o.create(proof2_make_contract_js_1.WORK, { name: 'New one' }, { section: one.section.id, project: one.deal });
        const bill = await billed(one.section, '40');
        strict_1.default.equal(await o.total(bill), '3200.00');
    });
    await t.test('shares are taken back last first', async () => {
        const deal = await o.deal('Cents', [{ name: 'All', agreed: '100.01' }]);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const all = deal.sections[0];
        await o.startByHand(deal.id, all.id);
        const bills = [];
        for (const upTo of ['33', '66', '100'])
            bills.push(await billed(all, upTo));
        strict_1.default.deepEqual(await Promise.all(bills.map((bill) => o.total(bill))), [
            '33.00',
            '33.01',
            '34.00',
        ]);
        const said = await o.voidSaid(bills[0]);
        strict_1.default.notEqual(said, 'done', '33.00 was taken back before 34.00');
        strict_1.default.match(said, /agreed price of Cents All /u);
        for (const later of [bills[1], bills[2]])
            strict_1.default.ok(said.includes(await o.number(later)), said);
        for (const bill of [bills[2], bills[1], bills[0]])
            strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, bill), 'succeeded');
        const rest = await billed(all, '100');
        strict_1.default.equal(await o.total(rest), '100.01');
    });
    await t.test('beside an agreed price of 150.00 nothing else is billed', async () => {
        const one = await o.repair('Agreed', ['54'], '150');
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'open');
        await o.clocked(one.id, 120);
        const first = await o.issue((await o.billAgreed(one, '100')).documentId);
        strict_1.default.equal(await o.total(first), '150.00');
        await o.clocked(one.id, 30);
        for (const press of [o.billCosts, o.billTime]) {
            const said = await (0, proof2_make_deal_js_1.refused)(press(one.id));
            strict_1.default.notEqual(said, 'done', 'work was billed beside its agreed price');
            strict_1.default.match(said, /agreed price/u);
            strict_1.default.match(said, /a line of its own .* “Bill agreed price”/u);
        }
        // An extra, as the refusal says: a line of its own, 32.00.
        const extra = await o.create(billed_stands_fixture_js_1.AGREED, { line_number: '2', work: 'Half an hour more', agreed: '32' }, { parent: one.id });
        const more = await o.issue((await o.billAgreed({ id: one.id, line: extra }, '100')).documentId);
        strict_1.default.equal(await o.total(more), '32.00');
        strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, more), 'succeeded');
        strict_1.default.equal(await o.archive(billed_stands_fixture_js_1.AGREED, extra), 'succeeded');
        // Undo: void, the agreed price off, and the real work is billed.
        strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, first), 'succeeded');
        strict_1.default.equal(await o.archive(billed_stands_fixture_js_1.AGREED, one.line), 'succeeded');
        const { documentId } = await o.billCosts(one.id);
        strict_1.default.equal((await o.billTime(one.id)).documentId, documentId);
        await o.issue(documentId);
        strict_1.default.equal(await o.total(documentId), '214.00');
    });
    await t.test('who may not open bills is told neither number nor amount', async () => {
        const one = await o.repair('Hidden', [], '2000');
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'open');
        const bill = await o.issue((await o.billAgreed(one, '40')).documentId);
        const number = await o.number(bill);
        await o.withoutRead(proof2_make_contract_js_1.BILL, async () => {
            const said = await o.go(one.id, 'cancel');
            strict_1.default.notEqual(said, 'done', 'a job with a hidden bill was cancelled');
            strict_1.default.match(said, /ask someone who may open bills/u);
            strict_1.default.ok(!said.includes(number), `the number of a hidden bill is told: ${said}`);
            await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'complete');
            const closing = await o.go(one.id, 'close');
            strict_1.default.notEqual(closing, 'done', 'a job billed in part was closed unasked');
            strict_1.default.ok(!closing.includes('1,200.00'), `an amount of a hidden bill is told: ${closing}`);
            strict_1.default.match(closing, /you may not see which/u);
            strict_1.default.deepEqual(await o.rest(billed_stands_fixture_js_1.REPAIR, one.id, 'close'), {
                status: 'withheld',
            });
        });
    });
    await t.test('a void bill whose lines are never billed again holds nothing', async () => {
        const job = await o.repair('Let go', ['50']);
        await o.move(billed_stands_fixture_js_1.REPAIR, job.id, 'open');
        await o.voidedForGood((await o.billCosts(job.id)).documentId);
        strict_1.default.equal(await o.go(job.id, 'cancel'), 'done', 'a void bill holds a job back');
        // Shares: 40 % stands, 60 % is void and settled.
        const one = await o.repair('Settled', [], '2000');
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'open');
        const first = await o.issue((await o.billAgreed(one, '40')).documentId);
        await o.voidedForGood((await o.billAgreed(one, '100')).documentId);
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'complete');
        strict_1.default.deepEqual(await o.rest(billed_stands_fixture_js_1.REPAIR, one.id, 'close'), {
            status: 'none',
        });
        strict_1.default.equal(await o.voidSaid(first), 'done', 'a later share on a void bill holds the earlier one');
        strict_1.default.equal(await o.go(one.id, 'close'), 'done');
    });
}));
