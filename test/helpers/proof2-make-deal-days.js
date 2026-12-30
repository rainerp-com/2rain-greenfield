"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.depositInStep = depositInStep;
exports.depositCents = depositCents;
exports.twoAtOnce = twoAtOnce;
exports.percentCents = percentCents;
exports.firstBeforeLast = firstBeforeLast;
exports.workBySection = workBySection;
exports.onePress = onePress;
exports.whatFollows = whatFollows;
exports.extras = extras;
exports.doneThenBilled = doneThenBilled;
exports.whenBilled = whenBilled;
exports.billedWithoutWork = billedWithoutWork;
exports.oneInvoice = oneInvoice;
exports.goingBack = goingBack;
exports.goneBackBilled = goneBackBilled;
exports.closing = closing;
exports.closedWhenBilled = closedWhenBilled;
exports.closedTooEarly = closedTooEarly;
exports.depositSize = depositSize;
exports.overTheLimit = overTheLimit;
/**
 * PROOF-2, SCENARIOS-MAKE.md: the scenarios about sections, extras, shares,
 * deposits and closing, one project each. Every expected figure is the
 * scenario's own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const credit_limit_js_1 = require("../../packages/canonical-model/src/credit-limit.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const proof2_make_deal_js_1 = require("./proof2-make-deal.js");
const by = (one, other) => (Number(one) - Number(other)).toFixed(2);
/** A project of these sections, agreed, each with a work order in hand. */
async function working(o, name, sections) {
    const deal = await o.deal(name, sections);
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    const works = [];
    for (const { id } of deal.sections)
        works.push(await o.startByHand(deal.id, id));
    return { ...deal, works };
}
const issued = async (o, section, upTo) => o.issue((await o.billUpTo(section, upTo)).documentId);
/** An extra asked and approved, with a work order started by hand. */
async function approvedExtra(o, deal, agreed) {
    const extra = await o.section(deal, { name: 'Extra', agreed });
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'ask');
    await o.edit(proof2_make_contract_js_1.SECTION, extra.id, { answer: 'R. Moss, order 118, phone' });
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'approve');
    return extra;
}
const startExtra = async (o, deal, extra) => {
    const work = await o.create(proof2_make_contract_js_1.WORK, { name: 'Extra' }, { section: extra, project: deal });
    await o.move(proof2_make_contract_js_1.SECTION, extra, 'start_the_extra');
    return work;
};
const GATE = [
    { name: 'North', agreed: '8000', deposit: '2000' },
    { name: 'South', agreed: '2000', deposit: '500' },
];
/** 1: the deposit used in step; each bill says its share of it. */
async function depositInStep(o) {
    const net = await o.since();
    const deal = await working(o, 'Gate', GATE);
    strict_1.default.equal(await o.price(deal.id), '10000.00');
    const [north, south] = deal.sections;
    const money = await o.receive('2500');
    await o.hold(money, deal.id, '2500');
    const held = async () => by('0', (await net()).other_current_liability ?? '0');
    strict_1.default.equal(await held(), '2500.00');
    const step = async (section, upTo, [billed, used, owes, left]) => {
        const bill = await issued(o, section, upTo);
        strict_1.default.equal(await o.total(bill), billed, 'a bill is not that share of the section');
        if (used !== '0.00') {
            const page = await o.page(proof2_make_contract_js_1.SECTION, section.id);
            strict_1.default.match(page, new RegExp(`deposit to take off this bill CAD ${used.replace(/\B(?=(\d{3})+\.)/gu, ',')}; money really applied to it so far CAD 0\\.00`, 'u'), page.slice(-1500));
            strict_1.default.equal(await o.useHeld(money, bill, used), 'done');
            // Each use ends the hold on the whole deposit: the rest is held again.
            if (left !== '0.00')
                await o.hold(money, deal.id, left);
        }
        strict_1.default.equal(await o.balance(bill), owes);
        strict_1.default.equal(await held(), left);
        return bill;
    };
    await step(north, '40', ['3200.00', '800.00', '2400.00', '1700.00']);
    await step(north, '100', ['4800.00', '1200.00', '3600.00', '500.00']);
    const last = await step(south, '100', [
        '2000.00',
        '500.00',
        '1500.00',
        '0.00',
    ]);
    const extra = await approvedExtra(o, deal.id, '700');
    strict_1.default.equal(await o.price(deal.id), '10700.00');
    await startExtra(o, deal.id, extra.id);
    await step(extra, '100', ['700.00', '0.00', '700.00', '0.00']);
    const books = await net();
    strict_1.default.equal(books.revenue, '-10700.00');
    // Undo: South's charge taken back, and its share of the deposit is free.
    strict_1.default.match(await o.voided(proof2_make_contract_js_1.BILL, last), /openItem\.notOpen/u);
    strict_1.default.equal(await o.release(money, 'custom_payment_uses', 'applied', 'CAD 500.00'), 303);
    strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, last), 'succeeded');
    await o.hold(money, deal.id, '500');
    strict_1.default.equal(await held(), '500.00');
    const free = /Billed so far.{0,300}/u.exec(await o.page(proof2_make_contract_js_1.SECTION, south.id));
    strict_1.default.match(String(free), /At most 100 % more, CAD 2,000\.00/u);
    // The deposit itself is refused while North uses it.
    strict_1.default.match(await o.voided(proof2_make_contract_js_1.PAYMENT, money), /openItem\./u);
}
/** 1: 100.00 over three sections of 1,000.00, no cent left over. */
async function depositCents(o) {
    const deal = await working(o, 'Thirds', ['33.33', '33.33', '33.34'].map((deposit, k) => ({
        name: `Part ${String(k + 1)}`,
        agreed: '1000',
        deposit,
    })));
    const money = await o.receive('100');
    await o.hold(money, deal.id, '100');
    let left = 100;
    for (const [k, section] of deal.sections.entries()) {
        const used = ['33.33', '33.33', '33.34'][k];
        const bill = await issued(o, section, '100');
        strict_1.default.equal(await o.useHeld(money, bill, used), 'done');
        left -= Number(used);
        if (left > 0.001)
            await o.hold(money, deal.id, left.toFixed(2));
        strict_1.default.equal(await o.balance(bill), ['966.67', '966.67', '966.66'][k]);
    }
    strict_1.default.equal(await o.money(proof2_make_contract_js_1.PAYMENT, money, 'balance'), '0.00');
}
/** 1: two people bill the same 40 % at one moment: one charge. */
async function twoAtOnce(o) {
    const { sections } = await working(o, 'Both', GATE);
    const said = await Promise.allSettled([0, 1].map(() => o.billUpTo(sections[0], '40')));
    const made = said.flatMap((one) => one.status === 'fulfilled' ? [one.value.documentId] : []);
    strict_1.default.ok(made.length, JSON.stringify(said));
    strict_1.default.equal(new Set(made).size, 1, 'two drafts of one share');
    await o.issue(made[0]);
    strict_1.default.equal(await o.total(made[0]), '3200.00');
    strict_1.default.match(await o.page(proof2_make_contract_js_1.SECTION, sections[0].id), /Billed so far 40 %, CAD 3,200\.00 of CAD 8,000\.00/u);
}
/** 30: 100.01 to 33, 66 and 100 percent: no cent lost, none twice. */
async function percentCents(o) {
    const { sections } = await working(o, 'Cents', [
        { name: 'All', agreed: '100.01' },
    ]);
    const all = sections[0];
    const bills = [];
    for (const [upTo, amount] of [
        ['33', '33.00'],
        ['66', '33.01'],
        ['100', '34.00'],
    ]) {
        const bill = await issued(o, all, upTo);
        strict_1.default.equal(await o.total(bill), amount, upTo);
        bills.push(bill);
    }
    for (const less of ['66', '50'])
        strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.billUpTo(all, less)), /is billed up to 100 % \(100\.01\) already, which is more than you typed/u);
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.billUpTo(all, '101')), /cannot be billed above 100 %/u);
    // Undo: the last charge taken back.
    strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, bills[2]), 'succeeded');
    strict_1.default.match(await o.page(proof2_make_contract_js_1.SECTION, all.id), /Billed so far 66 %, CAD 66\.01 of CAD 100\.01/u);
    return { all, bills };
}
const voidSaid = async (o, bill) => o
    .press(`${proof2_make_contract_js_1.BILL}_action_void`, await o.onRecord(proof2_make_contract_js_1.BILL, bill, {}))
    .catch((error) => {
    throw new Error(error.sentence ?? error.message);
});
/** 30: the first charge taken back before the last one. */
async function firstBeforeLast(o) {
    const { all, bills } = await percentCents(o);
    const said = await (0, proof2_make_deal_js_1.refused)(voidSaid(o, bills[0]));
    strict_1.default.match(said, /Parts are taken back last first/u);
    strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, bills[1]), 'succeeded');
    strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, bills[0]), 'succeeded');
    // Undone in turn: all of it is billed once.
    const rest = await issued(o, all, '100');
    strict_1.default.equal(await o.total(rest), '100.01');
}
const TASKS = {
    two: [
        { task: 'Weld', planned: '8.4', person: 'Ana', note: 'Outside' },
        { task: 'Grind', planned: '1.25', person: 'Ben', note: 'Fine' },
    ],
    one: [{ task: 'Paint', planned: '3', person: 'Ana', note: 'Grey' }],
};
const THREE = [
    { name: 'North', agreed: '8000', tasks: TASKS.two },
    { name: 'South', agreed: '2000', tasks: TASKS.one },
    { name: 'Notes', agreed: '0' },
];
const taskCells = (values) => Object.entries(values)
    .filter(([key]) => /_(?:task|planned|person|note)$/u.test(key))
    .map(([, value]) => String(value))
    .join(' ');
/** 11: the button of each section copies its tasks, and makes one only. */
async function workBySection(o) {
    const deal = await o.deal('Lone', THREE);
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    const [north, south] = deal.sections;
    const said = await Promise.all([0, 1].map(() => (0, proof2_make_deal_js_1.refused)(o.makeWork(north.id))));
    strict_1.default.equal(said.filter((one) => one === 'done').length, 1, String(said));
    await o.makeWork(south.id);
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.makeWork(south.id)), /this record already raised one/u);
    const made = {};
    for (const { recordId, values } of await o.worksOf('Lone '))
        made[String(values['northstar.app:field.custom_work_orders_name'])] = (await o.linesOf(proof2_make_contract_js_1.WORK, recordId))
            .map((line) => taskCells(line.values))
            .sort();
    strict_1.default.deepEqual(made, {
        'Lone North': ['Grind 1.25 Ben Fine', 'Weld 8.40 Ana Outside'],
        'Lone South': ['Paint 3.00 Ana Grey'],
    });
    // Undo: cancelled with a reason, and the project is a quote again.
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote')), /Work orders Lone (?:North|South) is New/u);
    for (const { recordId } of await o.worksOf('Lone ')) {
        await o.edit(proof2_make_contract_js_1.WORK, recordId, { reason: 'Drawing withdrawn' });
        await o.move(proof2_make_contract_js_1.WORK, recordId, 'cancel');
    }
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote');
    // The press works again, once (SECTIONS-ONE-BILL-1).
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    await o.makeWork(north.id);
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.makeWork(north.id)), /this record already raised one/u);
}
/** 11: one press on the project; what it makes today. */
async function onePress(o) {
    const deal = await o.deal('Work', THREE);
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.makeWorks(deal.id)), /not available/u);
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    const said = await Promise.all([0, 1].map(() => (0, proof2_make_deal_js_1.refused)(o.makeWorks(deal.id))));
    strict_1.default.equal(said.filter((one) => one === 'done').length, 1, String(said));
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.makeWorks(deal.id)), /there is nothing to make\. Nothing is made for Work Notes: there are no lines to copy\./u);
    const counts = [];
    for (const { recordId, values } of await o.worksOf('Work '))
        counts.push([
            String(values['northstar.app:field.custom_work_orders_name']),
            (await o.linesOf(proof2_make_contract_js_1.WORK, recordId)).length,
        ]);
    return counts.sort();
}
const task = (o, work, name, done, more = {}) => o.create(`${proof2_make_contract_js_1.WORK}_lines`, {
    line_number: String(1 + Math.floor(Math.random() * 9e5)),
    task: name,
    status: `northstar.app:option.custom_work_orders_lines_status_${done ? 'done' : 'open'}`,
}, { parent: work, ...more });
/** 13: a finished work order makes the next section ready; a person starts it. */
async function whatFollows(o) {
    // A name of its own, so that its work orders are told from others.
    const name = `Follow ${String(Date.now())}`;
    const deal = await o.deal(name, [
        { name: 'North', agreed: '100' },
        { name: 'South', agreed: '100', tasks: TASKS.one },
    ]);
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    const [north, south] = deal.sections;
    const work = await o.create(proof2_make_contract_js_1.WORK, { name: 'North' }, { section: north.id, project: deal.id, next: south.id });
    await o.move(proof2_make_contract_js_1.SECTION, north.id, 'start_work');
    await task(o, work, 'Weld', true);
    await o.move(proof2_make_contract_js_1.WORK, work, 'start');
    strict_1.default.equal(await o.state(proof2_make_contract_js_1.SECTION, south.id), 'part_of_the_job');
    await o.move(proof2_make_contract_js_1.WORK, work, 'finish_before_the_next');
    strict_1.default.equal(await o.state(proof2_make_contract_js_1.SECTION, south.id), 'ready');
    const works = async () => (await o.worksOf(`${name} South`)).length;
    strict_1.default.equal(await works(), 0, 'nobody has said yes yet');
    await o.makeWork(south.id);
    // Finished once more: no second one.
    await o.move(proof2_make_contract_js_1.WORK, work, 'reopen');
    await o.move(proof2_make_contract_js_1.WORK, work, 'finish_before_the_next');
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.makeWork(south.id)), /already raised one/u);
    // Cancelled, and North finished again: still no new one by itself.
    const made = (await o.worksOf(`${name} South`)).find((one) => o.stateOf(one) === 'new');
    await o.edit(proof2_make_contract_js_1.WORK, made.recordId, { reason: 'Later' });
    await o.move(proof2_make_contract_js_1.WORK, made.recordId, 'cancel');
    await o.move(proof2_make_contract_js_1.WORK, work, 'reopen');
    await o.move(proof2_make_contract_js_1.WORK, work, 'finish_before_the_next');
    strict_1.default.equal(await works(), 1);
    // Undo: a person makes another, once (SECTIONS-ONE-BILL-1). The rule on the
    // section asks that EVERY work order is live, so beside a cancelled one the
    // section is not marked as in work, and a cancelled one with tasks is not
    // put away.
    await o.makeWork(south.id);
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.makeWork(south.id)), /already raised one/u);
    strict_1.default.equal(await works(), 2);
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.SECTION, south.id, 'start_what_is_ready')), / South is Cancelled/u);
}
/** 15 and 16: an extra answered, and its work alone, joined or waiting. */
async function extras(o) {
    const deal = await working(o, 'Extra', GATE);
    const [open] = deal.works;
    await task(o, open, 'Weld', false);
    const extra = await o.section(deal.id, {
        name: 'Extra Rail',
        agreed: '700',
        tasks: TASKS.two,
    });
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'ask');
    strict_1.default.equal(await o.price(deal.id), '10000.00');
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.SECTION, extra.id, 'approve')), /“Answer” on Extra Rail is empty/u);
    await o.edit(proof2_make_contract_js_1.SECTION, extra.id, { answer: 'R. Moss, order 118, phone' });
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'approve');
    strict_1.default.equal(await o.price(deal.id), '10700.00');
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'back_to_waiting');
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'decline');
    strict_1.default.equal(await o.price(deal.id), '10000.00');
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'ask_again');
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'approve');
    // Waiting: approved, and no work order.
    strict_1.default.equal((await o.worksOf('Extra Rail')).length, 0);
    // Alone: one new work order with its two tasks.
    await o.makeWork(extra.id);
    const [alone] = await o.worksOf('Extra Rail');
    strict_1.default.equal((await o.linesOf(proof2_make_contract_js_1.WORK, alone.recordId)).length, 2);
    // Its work order is made: declining is refused, until that is cancelled.
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.SECTION, extra.id, 'drop')), /Work orders Extra Rail is New/u);
    await o.edit(proof2_make_contract_js_1.WORK, alone.recordId, { reason: 'Not now' });
    await o.move(proof2_make_contract_js_1.WORK, alone.recordId, 'cancel');
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'drop');
    strict_1.default.equal(await o.price(deal.id), '10000.00');
    // Joined to the open work order: its tasks are typed there, and name it.
    const joined = await approvedExtra(o, deal.id, '350');
    const lines = [];
    for (const { task: name } of TASKS.two)
        lines.push(await task(o, open, name, false, { section: joined.id }));
    strict_1.default.equal((await o.linesOf(proof2_make_contract_js_1.WORK, open)).length, 3);
    // Undo: the two taken off again; the work order is as before.
    for (const line of lines)
        strict_1.default.equal(await o.archive(`${proof2_make_contract_js_1.WORK}_lines`, line), 'succeeded');
    strict_1.default.equal((await o.linesOf(proof2_make_contract_js_1.WORK, open)).length, 1);
}
/** 29: every task done, then the section, then ready to bill. */
async function doneThenBilled(o) {
    const deal = await working(o, 'Done', GATE);
    const [work] = deal.works;
    const first = await task(o, work, 'Weld', true);
    const second = await task(o, work, 'Grind', false);
    await o.move(proof2_make_contract_js_1.WORK, work, 'start');
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, work, 'finish')), /MODULE_TRANSITION_GUARD_REFUSED/u);
    const status = (id, to) => o.edit(`${proof2_make_contract_js_1.WORK}_lines`, id, {
        status: `northstar.app:option.custom_work_orders_lines_status_${to}`,
    });
    await status(second, 'done');
    await o.move(proof2_make_contract_js_1.WORK, work, 'finish');
    await o.move(proof2_make_contract_js_1.SECTION, deal.sections[0].id, 'finish');
    strict_1.default.equal(await o.state(proof2_make_contract_js_1.SECTION, deal.sections[0].id), 'done');
    // SMALL-GAPS-275: listed as ready to bill, by the stage the owner named.
    const ready = await o.readyToBill(proof2_make_contract_js_1.SECTION);
    // Undo: the work again, one task open; it cannot be finished.
    await o.move(proof2_make_contract_js_1.WORK, work, 'reopen');
    await status(first, 'open');
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, work, 'finish')), /MODULE_TRANSITION_GUARD_REFUSED/u);
    await o.move(proof2_make_contract_js_1.SECTION, deal.sections[0].id, 'work_again');
    return { ready, again: await o.readyToBill(proof2_make_contract_js_1.SECTION) };
}
/** 31: when a section can be billed. */
async function whenBilled(o) {
    const deal = await o.deal('When', GATE);
    const north = deal.sections[0];
    const NOT_NOW = /is Part of the job; bill it once it is In work or Done\. Press “Start work” first\./u;
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.billUpTo(north, '40')), NOT_NOW);
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.billUpTo(north, '40')), NOT_NOW);
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.SECTION, north.id, 'start_work')), /MODULE_TRANSITION_GUARD_REFUSED/u);
    const work = await o.startByHand(deal.id, north.id);
    const bill = await issued(o, north, '40');
    strict_1.default.equal(await o.total(bill), '3200.00');
    // Undo: the charge and the work order taken back, and by two presses more
    // the section is no longer in work.
    strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, bill), 'succeeded');
    await o.edit(proof2_make_contract_js_1.WORK, work, { reason: 'Drawing withdrawn' });
    await o.move(proof2_make_contract_js_1.WORK, work, 'cancel');
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote');
    await o.move(proof2_make_contract_js_1.SECTION, north.id, 'take_back_the_start');
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.billUpTo(north, '40')), NOT_NOW);
}
/** 31, the undo alone: the charge and the only work order are taken back, and
 * "Bill up to" is pressed again. */
async function billedWithoutWork(o) {
    const deal = await o.deal('Without', GATE);
    const north = deal.sections[0];
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    const work = await o.startByHand(deal.id, north.id);
    const bill = await issued(o, north, '40');
    strict_1.default.equal(await o.voided(proof2_make_contract_js_1.BILL, bill), 'succeeded');
    await o.edit(proof2_make_contract_js_1.WORK, work, { reason: 'Drawing withdrawn' });
    await o.move(proof2_make_contract_js_1.WORK, work, 'cancel');
    return (0, proof2_make_deal_js_1.refused)(o.billUpTo(north, '40'));
}
/** 33: sections billed one after the other: how many drafts they stand on. */
async function oneInvoice(o) {
    const deal = await working(o, 'One', [
        { name: 'A', agreed: '2400' },
        { name: 'B', agreed: '1500' },
        { name: 'C', agreed: '700' },
    ]);
    const drafts = new Set();
    for (const one of deal.sections)
        drafts.add((await o.billUpTo(one, '100')).documentId);
    const [draft] = drafts;
    const total = await o.drafted(draft);
    strict_1.default.equal(await o.balance(await o.issue(draft)), total);
    return { drafts: drafts.size, total };
}
/** 38 and 39: what stops a cancelled work order and the way back to a quote. */
async function goingBack(o) {
    const deal = await working(o, 'Back', GATE);
    const [work, other] = deal.works;
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote')), /Work orders By hand is New/u);
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, work, 'cancel')), /“Reason” on By hand is empty/u);
    for (const one of [work, other]) {
        await o.edit(proof2_make_contract_js_1.WORK, one, { reason: 'Drawing withdrawn' });
        await o.move(proof2_make_contract_js_1.WORK, one, 'cancel');
    }
    strict_1.default.equal(await o.shown(proof2_make_contract_js_1.WORK, work, 'reason'), 'Drawing withdrawn');
    // A deposit held for the project stops it too.
    const money = await o.receive('2500');
    const held = await o.hold(money, deal.id, '2500');
    strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote')), /Deposits held Held is/u);
    strict_1.default.equal(await o.release(money, 'custom_deposit_uses', 'held'), 303);
    strict_1.default.equal(await o.voided('custom_deposits_held', held), 'succeeded');
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote');
    strict_1.default.equal(await o.price(deal.id), '10000.00');
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    strict_1.default.equal(await o.price(deal.id), '10000.00');
    // Undo: a new work order for the section.
    await o.create(proof2_make_contract_js_1.WORK, { name: 'New' }, { section: deal.sections[0].id, project: deal.id });
}
/** 38, 39 with 3,200.00 billed: today nothing stops either. */
async function goneBackBilled(o) {
    const deal = await working(o, 'Billed', GATE);
    await issued(o, deal.sections[0], '40');
    const said = [];
    for (const work of deal.works) {
        await o.edit(proof2_make_contract_js_1.WORK, work, { reason: 'Drawing withdrawn' });
        said.push(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.WORK, work, 'cancel')));
    }
    said.push(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'back_to_quote')));
    return said;
}
/** 37: a job closes when everything is billed or dropped. */
async function closing(o) {
    const deal = await working(o, 'Close', GATE);
    const [north, south] = deal.sections;
    await issued(o, north, '100');
    const first = await issued(o, south, '40');
    const extra = await approvedExtra(o, deal.id, '700');
    strict_1.default.equal(await o.price(deal.id), '10700.00');
    await o.move(proof2_make_contract_js_1.SECTION, north.id, 'finish');
    await o.move(proof2_make_contract_js_1.SECTION, north.id, 'all_billed');
    const said = await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'close'));
    strict_1.default.match(said, /Close South is In work/u);
    strict_1.default.match(said, /Extra is Approved/u);
    strict_1.default.doesNotMatch(said, /North/u);
    await o.move(proof2_make_contract_js_1.SECTION, extra.id, 'drop');
    strict_1.default.equal(await o.price(deal.id), '10000.00');
    return { deal, south: south, first };
}
async function closedWhenBilled(o) {
    const { deal, south } = await closing(o);
    await issued(o, south, '100');
    await o.move(proof2_make_contract_js_1.SECTION, south.id, 'finish');
    await o.move(proof2_make_contract_js_1.SECTION, south.id, 'all_billed');
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'close');
    // Undo: agreed again, and every amount is the same.
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'reopen');
    strict_1.default.equal(await o.state(proof2_make_contract_js_1.DEAL, deal.id), 'agreed');
    strict_1.default.equal(await o.price(deal.id), '10000.00');
    strict_1.default.match(await o.page(proof2_make_contract_js_1.SECTION, south.id), /Billed so far 100 %, CAD 2,000\.00 of CAD 2,000\.00/u);
}
/** 37 with South at 40 %: a person calls it billed, and the project closes. */
async function closedTooEarly(o) {
    const { deal, south } = await closing(o);
    await o.move(proof2_make_contract_js_1.SECTION, south.id, 'finish');
    const said = [
        await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.SECTION, south.id, 'all_billed')),
        await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, deal.id, 'close')),
    ];
    strict_1.default.match(await o.page(proof2_make_contract_js_1.SECTION, south.id), /At most 60 % more, CAD 1,200\.00, is still to bill/u);
    return said;
}
/** 32: how much deposit a project may hold. */
async function depositSize(o) {
    const deal = await working(o, 'Deposit', GATE);
    const money = await o.receive('1800');
    await o.hold(money, deal.id, '1800');
    const more = await o.receive('10000.01');
    return {
        tooMuch: await (0, proof2_make_deal_js_1.refused)(o.hold(more, deal.id, '10000.01')),
        second: await (0, proof2_make_deal_js_1.refused)(o.hold(await o.receive('100'), deal.id, '100')),
    };
}
/**
 * 35: a customer with a limit of 12,000.00 and 1,500.00 unpaid. A job of
 * 10,700.00 is not agreed, but for a reason; a deposit makes room again.
 */
async function overTheLimit(o, customer) {
    await o.edit('party', customer, {
        credit_limit: '12000',
        default_currency: `${proof_names_js_1.N}option.party_default_currency_cad`,
    });
    const first = await working(o, 'Unpaid', [{ name: 'A', agreed: '1500' }]);
    const bill = await issued(o, first.sections[0], '100');
    strict_1.default.equal(await o.balance(bill), '1500.00');
    const project = await o.create(proof2_make_contract_js_1.DEAL, { name: 'Over', currency: 'CAD' }, { customer });
    const include = async (name, agreed) => {
        const { id, line } = await o.section(project, { name, agreed });
        return { id, line, said: await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.SECTION, id, 'include')) };
    };
    const large = await include('Gate', '10700');
    strict_1.default.match(large.said, /together CAD 12,200\.00\. The limit is CAD 12,000\.00, so CAD 200\.00 is over\. Nothing was changed\./u);
    strict_1.default.equal(await o.price(project), '0.00');
    // The owner lets it through with a reason, seeing the figures.
    const through = 'include_over_the_limit';
    await o.edit(proof2_make_contract_js_1.SECTION, large.id, { why_over_the_limit: 'Agreed by phone' });
    const { runtime } = o.app;
    const figures = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.operationGateway.previewCreditFigures(view, `${proof_names_js_1.N}operation.${proof2_make_contract_js_1.SECTION}_action_${through}`, large.id, o.company));
    await o.press(`${proof2_make_contract_js_1.SECTION}_action_${through}`, {
        ...(await o.onRecord(proof2_make_contract_js_1.SECTION, large.id)),
        [credit_limit_js_1.FIGURES_SEEN]: figures.seen,
    });
    strict_1.default.equal(await o.price(project), '10700.00');
    // 2,500.00 received: 9,700.00 is used, and 2,300.00 more fits.
    const deposit = await o.receive('2500');
    strict_1.default.match((await include('Cent', '2300.01')).said, /CAD 0\.01 is over/u);
    const fits = await include('Fits', '2300');
    strict_1.default.equal(fits.said, 'done');
    // Undo: the work called off and the deposit taken back: 1,500.00 is used.
    for (const { id, line } of [large, fits]) {
        strict_1.default.equal(await o.archive(proof2_make_contract_js_1.PRICE, line), 'succeeded');
        strict_1.default.equal(await o.archive(proof2_make_contract_js_1.SECTION, id), 'succeeded');
    }
    strict_1.default.equal(await o.voided(proof2_make_contract_js_1.PAYMENT, deposit), 'succeeded');
    strict_1.default.match((await include('Cent', '10500.01')).said, /CAD 0\.01 is over/u);
    strict_1.default.equal((await include('Again', '10500')).said, 'done');
}
