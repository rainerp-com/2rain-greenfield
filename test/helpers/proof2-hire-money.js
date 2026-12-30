"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateWords = exports.post = exports.formWith = void 0;
exports.openMoney = openMoney;
exports.kindsOfPump = kindsOfPump;
exports.discount = discount;
exports.feesBeside = feesBeside;
exports.hoursOver = hoursOver;
exports.deposit = deposit;
exports.wrongInvoice = wrongInvoice;
exports.heldStays = heldStays;
/**
 * PROOF-2, SCENARIOS-HIRE.md: the money of a hire on PostgreSQL, over the
 * company of `proof2-hire-money-steps.ts`. Each function is one scenario with
 * its own customers' hires; every amount is the scenario's own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof2_hire_parts_js_1 = require("./proof2-hire-parts.js");
const proof2_hire_tasks_js_1 = require("./proof2-hire-tasks.js");
const proof_world_js_1 = require("./proof-world.js");
const JUNE = '2027-06-01T09:00';
const MANAGER = { cookie: 'northstar-demo-actor=manager' };
/** A form of a page, by what stands in it: its fields as a browser sends them. */
const formWith = (html, ...marks) => {
    const form = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
        .map(([one]) => one)
        .find((one) => marks.every((mark) => one.includes(mark)));
    strict_1.default.ok(form, `no form with ${marks.join()}: ${(0, proof_world_js_1.words)(html).slice(-1500)}`);
    return Object.fromEntries([...form.matchAll(/<input[^>]*name="([^"]+)"[^>]*>/gu)].map((m) => [
        m[1],
        /value="([^"]*)"/u.exec(m[0])?.[1]?.replace(/&quot;/gu, '"') ?? '',
    ]));
};
exports.formWith = formWith;
const post = async (url, values) => {
    const answer = await fetch(url, {
        method: 'POST',
        redirect: 'manual',
        headers: { ...MANAGER, origin: url.origin },
        body: new URLSearchParams(values),
    });
    return { status: answer.status, html: await answer.text() };
};
exports.post = post;
/** What the review of Generate charges says to the person who presses it. */
const generateWords = async (w, type, recordId) => {
    const url = w.urlOf(type, recordId);
    const launch = { compositionAction: `${proof_world_js_1.N}action.${type}_billing_generate` };
    const { html } = await (0, exports.post)(url, launch);
    const taskToken = /name="taskToken" value="([^"]+)"/u.exec(html)?.[1];
    strict_1.default.ok(taskToken, (0, proof_world_js_1.words)(html).slice(-900));
    return (0, proof_world_js_1.words)((await (0, exports.post)(url, { ...launch, taskToken, taskStage: 'prepare' })).html);
};
exports.generateWords = generateWords;
async function openMoney(w) {
    await w.books();
    // The starter chart has two cash accounts and money given back needs one.
    await w.press('bookkeeping_account_put', {
        recordId: agent_world_js_1.COMPANY,
        expectedRevision: await w.revision('legal_entity', agent_world_js_1.COMPANY),
        arguments: {
            code: '1000',
            kind: 'cash',
            label: 'Cash on hand',
            active: 'no',
            expectedLabel: 'Cash on hand',
            expectedActive: 'yes',
        },
    });
    const h = (0, proof2_hire_parts_js_1.hires)(w);
    const [alder, birk] = [await w.party('Alder'), await w.party('Birk')];
    const kinds = Object.fromEntries(await Promise.all(['Small', 'Large', 'Barge', 'Unpriced'].map(async (name) => [name, await w.create(proof2_hire_parts_js_1.KIND, { name })])));
    const pump = (kind) => w.create(proof2_hire_parts_js_1.PUMP, { name: `${kind} pump` }, { kind: kinds[kind] });
    /** A price typed on the page of a hire, read and confirmed. */
    const price = async (recordId, kind, amounts, more = {}) => {
        const url = w.urlOf(proof2_hire_parts_js_1.KINDED.local, recordId);
        url.searchParams.set('prices', '1');
        const page = await (await fetch(url, { headers: MANAGER })).text();
        const form = (0, exports.formWith)(page, ...(kind === null
            ? ['name="priceAmount0"', 'name="priceFrom"']
            : [
                `name="priceKind" value="${kind}"`,
                more.pricePercent ? 'name="pricePercent"' : 'name="priceAmount0"',
            ]));
        const shown = await (0, exports.post)(url, {
            ...form,
            ...Object.fromEntries(amounts.map((amount, k) => [`priceAmount${String(k)}`, amount])),
            ...('priceFrom' in form && { priceFrom: '2026-01-01' }),
            ...more,
        });
        strict_1.default.equal(shown.status, 200, (0, proof_world_js_1.words)(shown.html));
        const done = await (0, exports.post)(url, (0, exports.formWith)(shown.html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, proof_world_js_1.words)(done.html));
        return (0, proof_world_js_1.words)(shown.html);
    };
    const kinded = async (customer, kind, starts, days) => h.hire(proof2_hire_parts_js_1.KINDED, customer, starts, (0, proof2_hire_parts_js_1.later)(starts, days), await pump(kind));
    for (const [kind, amounts] of [
        ['Small', ['90', '330', '840']],
        ['Large', ['140', '500', '1300']],
        ['Barge', ['', '700', '2000']],
    ]) {
        const one = await kinded(alder, kind, '2026-05-01T09:00', 1);
        await one.book();
        await price(one.id, 'group', amounts);
    }
    return { w, h, alder, birk, kinds, pump, price, kinded, ...(0, proof2_hire_tasks_js_1.moneyTasks)(w) };
}
/** Agreed, booked, out and back after so many days. */
async function whole({ kinded }, customer, kind, days, starts = JUNE) {
    const one = await kinded(customer, kind, starts, days);
    await one.book();
    await one.out();
    await one.back((0, proof2_hire_parts_js_1.later)(starts, days));
    return one;
}
/** S7 a price for each kind of pump. */
async function kindsOfPump(m) {
    const { h, alder, birk } = m;
    for (const [customer, kind, days, charged] of [
        [alder, 'Small', 10, '600.00'],
        [alder, 'Large', 10, '920.00'],
        [alder, 'Barge', 7, '700.00'],
        // Less than a week of a kind without a day price: never 0.00.
        [alder, 'Barge', 3, '700.00'],
    ])
        await h.billed(await whole(m, customer, kind, days), [charged], `${kind}, ${String(days)} days`);
    // A kind with no price at all: no bill, and it is said which one is missing.
    const none = await whole(m, alder, 'Unpriced', 3);
    const said = await (0, exports.generateWords)(m.w, proof2_hire_parts_js_1.KINDED.local, none.id);
    strict_1.default.match(said, /Nothing was drafted\. The charges under rate plan “Hires rate” cannot be drafted: no price is published for it yet\./u);
    strict_1.default.notEqual(await none.generate(), 'succeeded');
    strict_1.default.deepEqual(await none.amounts(), []);
    // Birk's own price for the large pump.
    const own = await m.kinded(birk, 'Large', JUNE, 3);
    await own.book();
    await m.price(own.id, 'customerGroup', ['120', '', '']);
    await own.out();
    await own.back((0, proof2_hire_parts_js_1.later)(JUNE, 3));
    await h.billed(own, ['360.00']);
    await h.billed(await whole(m, alder, 'Large', 3), ['420.00']);
}
/** S9 a discount for one hire. */
async function discount(m) {
    const { h, alder, birk, price } = m;
    const first = await m.kinded(alder, 'Small', JUNE, 10);
    await first.book();
    await price(first.id, 'record', [], { pricePercent: '15' });
    await first.out();
    await first.back((0, proof2_hire_parts_js_1.later)(JUNE, 10));
    await h.billed(first, ['510.00']);
    await h.billed(await whole(m, alder, 'Small', 10), ['600.00']);
    await h.billed(await whole(m, birk, 'Small', 10), ['600.00']);
    // Undo: the discount taken off before the bill.
    const url = m.w.urlOf(proof2_hire_parts_js_1.KINDED.local, first.id);
    url.searchParams.set('prices', '1');
    const page = await (await fetch(url, { headers: MANAGER })).text();
    const shown = await (0, exports.post)(url, (0, exports.formWith)(page, 'name="priceEnd"'));
    strict_1.default.equal(shown.status, 200, (0, proof_world_js_1.words)(shown.html));
    const done = await (0, exports.post)(url, (0, exports.formWith)(shown.html, 'confirmationGrant'));
    strict_1.default.equal(done.status, 303, (0, proof_world_js_1.words)(done.html));
    await h.billed(first, ['600.00']);
}
/** S32 fees beside the rent. */
async function feesBeside(m) {
    const { w, h, alder, fee, press, issued, balance, credit } = m;
    const one = await m.kinded(alder, 'Small', JUNE, 3);
    await one.book();
    await one.out();
    await fee(one.id, 'Delivery', '1', '75');
    await fee(one.id, 'Transport', '1.5', '80');
    const fuel = await fee(one.id, 'Fuel', '20', '1.8');
    // Whatever stands on the hire is billed by the button, so the fee that waits
    // is written when the pump is back.
    const while_out = await press(one.id);
    strict_1.default.deepEqual([...while_out].sort(), ['120.00', '36.00', '75.00']);
    strict_1.default.deepEqual([...(await press(one.id))].sort(), [
        '120.00',
        '36.00',
        '75.00',
    ]);
    const invoice = await issued(one.id, '2027-06-02');
    strict_1.default.equal(await balance(proof2_hire_parts_js_1.INVOICE, invoice), '231.00');
    // A fee on an issued invoice stays.
    strict_1.default.match(await w.tried(`${proof2_hire_parts_js_1.FEES}_update`, {
        ...(await w.onRecord(proof2_hire_parts_js_1.FEES, fuel)),
        patch: { [(0, proof_world_js_1.field)(`${proof2_hire_parts_js_1.FEES}_amount`)]: '40' },
    }), /issued/u);
    await one.back((0, proof2_hire_parts_js_1.later)(JUNE, 3));
    await fee(one.id, 'Collection', '1', '60');
    await h.billed(one, ['270.00']);
    strict_1.default.equal((await press(one.id)).length, 4);
    const second = await issued(one.id, '2027-06-04');
    const rent = await one.issue('2027-06-04');
    // Each button drafts an invoice of its own: 270.00 and 60.00, not one of 330.00.
    strict_1.default.notEqual(rent, second);
    strict_1.default.deepEqual([await balance(proof2_hire_parts_js_1.INVOICE, rent), await balance(proof2_hire_parts_js_1.INVOICE, second)], ['270.00', '60.00']);
    // The fuel price of one hire changed before it is billed: only there.
    const other = await m.kinded(alder, 'Small', JUNE, 3);
    const own = await fee(other.id, 'Fuel', '20', '1.8');
    strict_1.default.deepEqual(await press(other.id), ['36.00']);
    await w.edit(proof2_hire_parts_js_1.FEES, own, { price: '2', amount: '40' });
    strict_1.default.deepEqual(await press(other.id), ['40.00']);
    // Undo: a fee on an issued invoice is credited, and not billed again by itself.
    const third = await issued(other.id, '2027-06-04');
    await credit(alder, third, '40.00', '2027-06-05');
    strict_1.default.equal(await balance(proof2_hire_parts_js_1.INVOICE, third), '0.00');
    strict_1.default.deepEqual(await press(other.id), ['40.00'], 'a credited fee came back');
}
/** S33 more hours than agreed. */
async function hoursOver(m) {
    const { w, alder, fee, press } = m;
    const one = await m.kinded(alder, 'Small', '2027-04-01T00:00', 39);
    const values = {
        days_charged: '39',
        hours_a_week: '30',
        hours_a_month: '120',
        meter_out: '500',
        meter_in: '680',
        fuel_out: '100',
        fuel_in: '60',
    };
    const figures = async (...labels) => {
        const all = (await w.world.read(proof2_hire_parts_js_1.KINDED.local, one.id)).values;
        return labels.map((label) => all[Object.keys(all).find((key) => key.endsWith(`_${label}`) || key.endsWith(`.${label}`))]);
    };
    await w.edit(proof2_hire_parts_js_1.KINDED.local, one.id, values);
    // No hours a day although two days are left over: nothing is worked out.
    strict_1.default.deepEqual(await figures('months_charged', 'weeks_charged', 'hours_included', 'hours_used', 'hours_over', 'fuel_missing'), ['1', '1', null, '180.0', null, '40']);
    await w.edit(proof2_hire_parts_js_1.KINDED.local, one.id, { hours_a_day: '6' });
    strict_1.default.deepEqual((await figures('hours_included', 'hours_used', 'hours_over')).map(Number), [162, 180, 18]);
    strict_1.default.deepEqual(await press(one.id), [], 'hours were charged by themselves');
    const line = await fee(one.id, 'Hours over', '18', '7');
    strict_1.default.deepEqual(await press(one.id), ['126.00']);
    strict_1.default.deepEqual(await press(one.id), ['126.00']);
    // Undo: the fee removed before the bill is issued.
    strict_1.default.equal(await w.tried(`${proof2_hire_parts_js_1.FEES}_archive`, await w.onRecord(proof2_hire_parts_js_1.FEES, line)), 'succeeded');
    strict_1.default.deepEqual(await press(one.id), []);
}
/** S35 the deposit. */
async function deposit(m) {
    const { w, h, alder, birk, paid, out, use, balance, release } = m;
    const { fee, press, issued } = m;
    const income = async (role) => {
        const { rows } = await w.pool.query(`SELECT coalesce(sum(CASE side WHEN 'D' THEN -amount ELSE amount END),0)::text AS net
         FROM platform.ledger_lines WHERE role_id=$1`, [`northstar.ledger:role.${role}`]);
        return Number(rows[0].net) / 100;
    };
    const before = {
        revenue: await income('revenue'),
        held: await income('other_current_liability'),
    };
    const one = await whole(m, alder, 'Small', 3);
    const payment = await paid(alder, '400', '2027-06-01');
    const hold = await out(proof2_hire_parts_js_1.HELD, alder, payment, '400', '2027-06-01', one.id);
    strict_1.default.equal(hold.said, 'succeeded');
    strict_1.default.equal((await income('other_current_liability')) - before.held, 400);
    strict_1.default.equal(await income('revenue'), before.revenue, 'a deposit is income');
    await w.clock('2027-06-04T20:00');
    await h.billed(one, ['270.00']);
    const invoice = await one.issue('2027-06-04');
    // While it is held it is not used; the hold is let go first.
    const used = (0, node_crypto_1.randomUUID)();
    const pay = (amount, on = invoice) => use('custom_payment_uses', proof2_hire_parts_js_1.PAYMENT, payment, on, amount, used);
    strict_1.default.match(await pay('270'), /openItem\.sourceNotOpen/u);
    strict_1.default.equal(await release('custom_deposit_uses', payment, hold.applicationId), 'succeeded');
    strict_1.default.equal(await w.voided(proof2_hire_parts_js_1.HELD, hold.id), 'succeeded');
    strict_1.default.equal(await income('other_current_liability'), before.held);
    // Never more than the invoice needs, nor for another customer's invoice.
    const tooMuch = await pay('270.01');
    const theirs = await whole(m, birk, 'Small', 3);
    await w.clock('2027-06-04T20:00');
    await h.billed(theirs, ['270.00']);
    const others = await pay('10', await theirs.issue('2027-06-04'));
    strict_1.default.match(tooMuch, /openItem\.exceedsBalance/u);
    strict_1.default.match(others, /openItem\.counterpartyMismatch/u, 'the deposit of one customer paid the invoice of another');
    strict_1.default.equal(await pay('270'), 'succeeded');
    const stand = async () => [
        await balance(proof2_hire_parts_js_1.INVOICE, invoice),
        await balance(proof2_hire_parts_js_1.PAYMENT, payment),
    ];
    strict_1.default.deepEqual(await stand(), ['0.00', '130.00']);
    // Undo: the use taken back, and held again.
    strict_1.default.equal(await release('custom_payment_uses', payment, used), 'succeeded');
    strict_1.default.deepEqual(await stand(), ['270.00', '400.00']);
    strict_1.default.equal(await use('custom_payment_uses', proof2_hire_parts_js_1.PAYMENT, payment, invoice, '270'), 'succeeded');
    // A damage is billed and the security pays it; the rest goes back.
    await fee(one.id, 'Damage', '1', '50');
    await press(one.id);
    const damage = await issued(one.id, '2027-06-05');
    strict_1.default.equal(await use('custom_payment_uses', proof2_hire_parts_js_1.PAYMENT, payment, damage, '50'), 'succeeded');
    strict_1.default.equal(await balance(proof2_hire_parts_js_1.INVOICE, damage), '0.00');
    const back = await out(proof2_hire_parts_js_1.REFUND, alder, payment, '80', '2027-06-05');
    strict_1.default.equal(back.said, 'succeeded');
    strict_1.default.equal(await balance(proof2_hire_parts_js_1.PAYMENT, payment), '0.00');
    strict_1.default.equal((await income('revenue')) - before.revenue, 590);
}
/** S38 a wrong invoice is already issued. */
async function wrongInvoice(m) {
    const { w, h, alder, credit, balance } = m;
    const one = await whole(m, alder, 'Small', 4);
    await h.billed(one, ['330.00']);
    const invoice = await (w.clock('2027-06-05T20:00'), one.issue('2027-06-05'));
    const [line] = await w.linesOf(proof2_hire_parts_js_1.INVOICE, invoice);
    strict_1.default.match(await w.tried(`${proof2_hire_parts_js_1.INVOICE}_lines_update`, {
        ...(await w.onRecord(`${proof2_hire_parts_js_1.INVOICE}_lines`, line.recordId)),
        patch: { [(0, proof_world_js_1.field)(`${proof2_hire_parts_js_1.INVOICE}_lines_amount`)]: '270' },
    }), /FROZEN|posted|issued/u);
    await credit(alder, invoice, '330.00', '2027-06-06');
    strict_1.default.equal(await balance(proof2_hire_parts_js_1.INVOICE, invoice), '0.00');
    // The time stays billed: no button bills it a second time.
    await h.billed(one, ['330.00']);
}
/** S44 a hire that still holds a deposit is not removed. */
async function heldStays(m) {
    const { w, alder, paid, out } = m;
    const one = await m.kinded(alder, 'Small', JUNE, 3);
    const payment = await paid(alder, '400', '2027-06-01');
    const hold = await out(proof2_hire_parts_js_1.HELD, alder, payment, '400', '2027-06-01', one.id);
    strict_1.default.equal(hold.said, 'succeeded');
    strict_1.default.match(await w.tried(`${proof2_hire_parts_js_1.KINDED.local}_archive`, await w.onRecord(proof2_hire_parts_js_1.KINDED.local, one.id)), /^MODULE_ARCHIVE_RESTRICTED /u);
    strict_1.default.equal(await m.balance(proof2_hire_parts_js_1.PAYMENT, payment), '0.00');
}
