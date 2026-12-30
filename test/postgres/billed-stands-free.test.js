"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-288 (estimate 110 s)
/**
 * BILLED-STANDS-1, review round 1, on PostgreSQL: what ordinary designs share
 * is no reason to refuse, and what is left open by a button that names no
 * stages is closed at Issue.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
(0, node_test_1.default)('ordinary work goes on', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('billed-stands-free', billed_stands_fixture_js_1.FREE_STEPS, async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    const permit = async (fitting, name) => {
        const id = await o.create(billed_stands_fixture_js_1.PERMIT, { name }, { fitting });
        await o.move(billed_stands_fixture_js_1.PERMIT, id, 'release');
        return id;
    };
    /** A fitting of 8,000.00 with its permits released, in work. */
    const fitting = async (name, permits) => {
        const id = await o.create(billed_stands_fixture_js_1.FITTING, { name, currency: 'CAD' }, { customer: o.customer });
        await o.create(billed_stands_fixture_js_1.FITTED, { line_number: '1', work: 'All', sold_at: '8000' }, { parent: id });
        const made = [];
        for (const one of permits)
            made.push(await permit(id, `${name} ${one}`));
        await o.move(billed_stands_fixture_js_1.FITTING, id, 'begin');
        return { id, permits: made };
    };
    const bill = async (id) => (await o.press(`${billed_stands_fixture_js_1.FITTING}_bill_generate`, await o.onRecord(billed_stands_fixture_js_1.FITTING, id))).capabilityResult.documentId;
    const issueSaid = (draft) => o.issue(draft).then(() => 'done', (error) => error.sentence ?? error.message);
    await t.test('a loaner is lent again and retired whatever its old repairs billed', async () => {
        const loaner = await o.create(billed_stands_fixture_js_1.LOANER, { name: 'Loaner 1' });
        const { id } = await o.repair('Fix 12', ['150'], undefined, { loaner });
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'open');
        await o.issue((await o.billCosts(id)).documentId);
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'complete');
        await o.move(billed_stands_fixture_js_1.REPAIR, id, 'close');
        await o.move(billed_stands_fixture_js_1.LOANER, loaner, 'give_back');
        // It is let go, and the bill that stays is named.
        const [named] = await o.warned(billed_stands_fixture_js_1.LOANER, loaner, 'retire');
        for (const action of ['lend', 'give_back', 'retire'])
            strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(billed_stands_fixture_js_1.LOANER, loaner, action)), 'done', `an old bill keeps a machine from ${action}`);
        strict_1.default.match(named ?? '', /^Issued bill B-\S+ stands on records that link to this one, and stays billed\.$/u, 'a machine is retired without a word of its bill');
    });
    await t.test('work that is done stands behind a bill, whatever stage the rule named', async () => {
        const one = await fitting('Hall', ['wrong', 'right']);
        const [wrong, right] = one.permits;
        await o.move(billed_stands_fixture_js_1.PERMIT, right, 'finish');
        const draft = await bill(one.id);
        await o.issue(draft);
        strict_1.default.equal(await o.total(draft), '8000.00');
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(billed_stands_fixture_js_1.PERMIT, wrong, 'call_off')), 'done', 'a permit is held although a finished one stands');
        const last = await (0, proof2_make_deal_js_1.refused)(o.move(billed_stands_fixture_js_1.PERMIT, right, 'annul'));
        strict_1.default.notEqual(last, 'done', 'the only work behind a bill is gone');
        strict_1.default.match(last, /Make the new permits for it first/u);
        // One called off and one done: what is left is billed.
        const two = await fitting('Barn', ['wrong', 'right']);
        await o.move(billed_stands_fixture_js_1.PERMIT, two.permits[0], 'call_off');
        await o.move(billed_stands_fixture_js_1.PERMIT, two.permits[1], 'finish');
        const said = await (0, proof2_make_deal_js_1.refused)(bill(two.id));
        strict_1.default.equal(said, 'done', 'finished work of 8,000.00 is not billed');
    });
    await t.test('the last work behind a bill is not moved to another record', async () => {
        const one = await fitting('Shed', ['only']);
        const other = await fitting('Mill', ['own']);
        await o.issue(await bill(one.id));
        const away = await o.relinkSaid(billed_stands_fixture_js_1.PERMIT, one.permits[0], 'fitting', other.id);
        strict_1.default.notEqual(away, 'done', 'the work behind a bill was moved away');
        strict_1.default.match(away, /issued bill B-/u);
        await permit(one.id, 'Shed second');
        for (const target of [other.id, null])
            strict_1.default.equal(await o.relinkSaid(billed_stands_fixture_js_1.PERMIT, one.permits[0], 'fitting', target), 'done');
    });
    await t.test('a draft of cancelled work is not issued, also where the button names no stages', async () => {
        const one = await fitting('Quay', ['only']);
        const draft = await bill(one.id);
        await o.move(billed_stands_fixture_js_1.FITTING, one.id, 'cancel');
        const said = await issueSaid(draft);
        strict_1.default.notEqual(said, 'done', '8,000.00 is owed for cancelled work');
        strict_1.default.match(said, /is Cancelled/u);
        // Its button takes it off again.
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(bill(one.id)), 'done');
        const two = await fitting('Pier', ['only']);
        const second = await bill(two.id);
        await o.move(billed_stands_fixture_js_1.PERMIT, two.permits[0], 'call_off');
        const gone = await issueSaid(second);
        strict_1.default.notEqual(gone, 'done', 'a bill of work without its permit');
        strict_1.default.match(gone, /bills “Pier”, and every permits record/u);
    });
    await t.test('who opens these bills, but not those of suppliers, closes at 40 %', async () => {
        const one = await o.repair('Office', [], '2000');
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'open');
        await o.issue((await o.billAgreed(one, '40')).documentId);
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'complete');
        await o.withoutRead(billed_stands_fixture_js_1.OUTSIDE, async () => {
            const asked = await o.rest(billed_stands_fixture_js_1.REPAIR, one.id, 'close');
            strict_1.default.ok(asked.status === 'open', 'a right to other bills is asked for');
            strict_1.default.equal(asked.lines[0].left, 'CAD 1,200.00');
            await o.closed(billed_stands_fixture_js_1.REPAIR, one.id, 'close', {
                seen: asked.seen,
                reason: 'The customer stopped',
            });
        });
        strict_1.default.equal(await o.state(billed_stands_fixture_js_1.REPAIR, one.id), 'closed');
    });
    await t.test('an agreed line of which nothing is billed is not billed yet either', async () => {
        /** Completed, with agreed lines, each billed up to its percent. */
        const job = async (name, lines) => {
            const { id } = await o.repair(name, []);
            const made = [];
            for (const [k, [work, agreed]] of lines.entries())
                made.push(await o.create(billed_stands_fixture_js_1.AGREED, { line_number: String(k + 1), work, agreed }, { parent: id }));
            await o.move(billed_stands_fixture_js_1.REPAIR, id, 'open');
            for (const [k, [, , upTo]] of lines.entries())
                if (upTo)
                    await o.issue((await o.billAgreed({ id, line: made[k] }, upTo)).documentId);
            await o.move(billed_stands_fixture_js_1.REPAIR, id, 'complete');
            return id;
        };
        const openOf = async (id) => {
            const asked = await o.rest(billed_stands_fixture_js_1.REPAIR, id, 'close');
            return asked.status === 'open'
                ? asked.lines
                    .map((one) => `${one.left} of ${one.name}, ${one.percent} %`)
                    .sort()
                : asked.status;
        };
        const two = await job('Two', [
            ['North', '8000', '40'],
            ['South', '2000', null],
            ['Free of charge', '0', null],
        ]);
        strict_1.default.deepEqual(await openOf(two), ['CAD 2,000.00 of South, 0 %', 'CAD 4,800.00 of North, 40 %'], '4,800.00 is named where 6,800.00 is open');
        const asked = await o.rest(billed_stands_fixture_js_1.REPAIR, two, 'close');
        await o.closed(billed_stands_fixture_js_1.REPAIR, two, 'close', {
            seen: asked.status === 'open' ? asked.seen : '',
            reason: 'The customer stopped',
        });
        const [kept] = (await o.keptRest(two));
        strict_1.default.equal(kept.rest.length, 2, 'the history keeps both');
        const extra = await job('Extra', [
            ['All', '150', '100'],
            ['Extra', '32', null],
        ]);
        strict_1.default.deepEqual(await openOf(extra), ['CAD 32.00 of Extra, 0 %']);
        strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(billed_stands_fixture_js_1.REPAIR, extra, 'close')), /Not billed yet: CAD 32\.00 of Extra \(0 % is billed\)/u);
        // Nothing billed at all: told, and it closes as it always did.
        const none = await job('None', [['All', '2000', null]]);
        strict_1.default.equal(await openOf(none), 'none');
        strict_1.default.deepEqual(await o.warned(billed_stands_fixture_js_1.REPAIR, none, 'close'), ['Not billed yet: CAD 2,000.00 of All (0 % is billed).'], 'closed at nothing of 2,000.00 without a word');
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(billed_stands_fixture_js_1.REPAIR, none, 'close')), 'done');
    });
    await t.test('what an unmarked design lets go is said with the amount or the bill', async () => {
        const one = await o.phase('South', '2000', '40');
        const number = await o.number(one.bill);
        const rest = 'Not billed yet: CAD 1,200.00 of South (40 % is billed).';
        strict_1.default.deepEqual(await o.warned(billed_stands_fixture_js_1.PHASE, one.id, 'close'), [rest], 'closed at 800.00 of 2,000.00 without a word');
        await o.withoutRead(proof2_make_contract_js_1.BILL, async () => strict_1.default.deepEqual(await o.warned(billed_stands_fixture_js_1.PHASE, one.id, 'close'), [
            'A part of an agreed price is not billed yet. You may not see which.',
        ]));
        await o.move(billed_stands_fixture_js_1.PHASE, one.id, 'close');
        strict_1.default.deepEqual(await o.warned(billed_stands_fixture_js_1.PHASE, one.id, 'open_again'), []);
        strict_1.default.deepEqual(await o.warned(billed_stands_fixture_js_1.PHASE, one.id, 'back_to_quote'), [
            `Issued bill ${number} stands on this record or on what belongs to it, and stays billed.`,
        ], 'a quote again with a bill, without a word');
        await o.withoutRead(proof2_make_contract_js_1.BILL, async () => {
            const [said] = await o.warned(billed_stands_fixture_js_1.PHASE, one.id, 'back_to_quote');
            strict_1.default.match(said, /^An issued bill stands/u);
        });
        await o.move(billed_stands_fixture_js_1.PHASE, one.id, 'back_to_quote');
        // All of it billed: nothing to say.
        const two = await o.phase('North', '500', '100');
        strict_1.default.deepEqual(await o.warned(billed_stands_fixture_js_1.PHASE, two.id, 'close'), []);
    });
    await t.test('a draft made before the price was agreed is taken off by its button', async () => {
        const one = await o.repair('Early', ['54']);
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'open');
        const draft = (await o.billCosts(one.id)).documentId;
        strict_1.default.deepEqual(await o.drafted(billed_stands_fixture_js_1.REPAIR, one.id), ['bill_generate']);
        await o.create(billed_stands_fixture_js_1.AGREED, { line_number: '1', work: 'Agreed price', agreed: '150' }, { parent: one.id });
        strict_1.default.deepEqual(await o.drafted(billed_stands_fixture_js_1.REPAIR, one.id), ['bill_generate'], 'its button is gone while 54.00 is on a draft');
        await (0, proof2_make_deal_js_1.refused)(o.billCosts(one.id));
        strict_1.default.deepEqual(await o.drafted(billed_stands_fixture_js_1.REPAIR, one.id), []);
        strict_1.default.notEqual(await issueSaid(draft), 'done', '54.00 is owed beside 150.00');
    });
}));
