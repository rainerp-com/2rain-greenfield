"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openRhythm = openRhythm;
exports.rhythms = rhythms;
exports.reachedPrice = reachedPrice;
exports.preparedDrafts = preparedDrafts;
exports.notAllowed = notAllowed;
/**
 * PROOF-2, SCENARIOS-HIRE.md: bills along the way on PostgreSQL: each customer's
 * rhythm by a record type of its own, 28 days billed at the price reached with
 * percentages, and drafts that are prepared when they are due.
 */
const ready_to_check_js_1 = require("./ready-to-check.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const proof2_hire_parts_js_1 = require("./proof2-hire-parts.js");
const proof_world_js_1 = require("./proof-world.js");
async function openRhythm(w) {
    await w.books();
    const h = (0, proof2_hire_parts_js_1.hires)(w);
    const [alder, birk] = [await w.party('Alder'), await w.party('Birk')];
    await h.priced(proof2_hire_parts_js_1.EVERY28, alder, proof2_hire_parts_js_1.STANDARD);
    const reached = await h.priced(proof2_hire_parts_js_1.REACHED, alder, {
        ...proof2_hire_parts_js_1.STANDARD,
        protection_percent: '8',
        environment_percent: '3',
    });
    await h.priced(proof2_hire_parts_js_1.MONTHLY, alder, proof2_hire_parts_js_1.STANDARD);
    return { w, h, alder, birk, reached };
}
/** S5 61 days, by 28 days and by calendar month: the same 2,010.00. */
async function rhythms({ w, h, alder, birk }) {
    const START = '2027-06-01T00:00';
    const run = async (type, customer, bills) => {
        const one = await h.hire(type, customer, START, '2027-08-01T00:00');
        await one.book();
        await one.out();
        const stand = [];
        for (const [moment, amount] of bills) {
            if (moment === '2027-08-01T00:00')
                await one.back(moment);
            else
                await w.clock(moment);
            stand.push(amount);
            await h.billed(one, stand, `${type.label} at ${moment}`);
            await one.issue((0, proof2_hire_parts_js_1.later)(moment, -0.5).slice(0, 10));
        }
        strict_1.default.equal(stand.reduce((sum, amount) => sum + Number(amount), 0), 2010);
    };
    await run(proof2_hire_parts_js_1.EVERY28, alder, [
        ['2027-06-29T00:00', '840.00'],
        ['2027-07-27T00:00', '840.00'],
        ['2027-08-01T00:00', '330.00'],
    ]);
    await run(proof2_hire_parts_js_1.MONTHLY, birk, [
        ['2027-07-01T00:00', '1020.00'],
        ['2027-08-01T00:00', '990.00'],
    ]);
}
/** S13 billed as soon as the 28-day price is reached, with percentages. */
async function reachedPrice({ w, h, alder }) {
    const START = '2027-06-01T09:00';
    const sorted = async (id) => (await w.amounts(id)).map(Number).sort((a, b) => b - a);
    const p1 = await h.hire(proof2_hire_parts_js_1.REACHED, alder, START, (0, proof2_hire_parts_js_1.later)(START, 40));
    await p1.book();
    await p1.out();
    await w.clock((0, proof2_hire_parts_js_1.later)(START, 15));
    await p1.generate();
    strict_1.default.deepEqual(await sorted(p1.id), [], 'billed before day 16');
    await w.clock((0, proof_world_js_1.at)((0, proof2_hire_parts_js_1.later)(START, 15)) + proof_world_js_1.HOUR);
    for (const press of ['once', 'twice']) {
        strict_1.default.equal(await p1.generate(), 'succeeded', press);
        strict_1.default.deepEqual(await sorted(p1.id), [840, 67.2, 25.2], press);
    }
    const first = await p1.issue('2027-06-16');
    strict_1.default.equal(Number((await w.world.read(proof2_hire_parts_js_1.INVOICE, first)).values[(0, proof_world_js_1.field)(`${proof2_hire_parts_js_1.INVOICE}_total`)]), 932.4);
    await p1.back((0, proof2_hire_parts_js_1.later)(START, 20));
    await p1.generate();
    strict_1.default.deepEqual(await sorted(p1.id), [840, 67.2, 25.2], 'back on day 20');
    // Another pump, back after 30 days.
    const p2 = await h.hire(proof2_hire_parts_js_1.REACHED, alder, START, (0, proof2_hire_parts_js_1.later)(START, 40));
    await p2.book();
    await p2.out();
    await w.clock((0, proof_world_js_1.at)((0, proof2_hire_parts_js_1.later)(START, 15)) + proof_world_js_1.HOUR);
    strict_1.default.equal(await p2.generate(), 'succeeded');
    await p2.issue('2027-06-16');
    await p2.back((0, proof2_hire_parts_js_1.later)(START, 30));
    strict_1.default.equal(await p2.generate(), 'succeeded');
    strict_1.default.deepEqual(await sorted(p2.id), [840, 180, 67.2, 25.2, 14.4, 5.4]);
    const second = await p2.issue('2027-07-01');
    strict_1.default.equal(Number((await w.world.read(proof2_hire_parts_js_1.INVOICE, second)).values[(0, proof_world_js_1.field)(`${proof2_hire_parts_js_1.INVOICE}_total`)]), 199.8);
    // Undo: voided, it is billed again only when a person asks, once.
    strict_1.default.equal(await w.voided(proof2_hire_parts_js_1.INVOICE, first), 'succeeded');
    strict_1.default.deepEqual(await sorted(p1.id), []);
    for (const press of ['once', 'twice']) {
        strict_1.default.equal(await p1.generate(), 'succeeded', press);
        strict_1.default.deepEqual(await sorted(p1.id), [840, 67.2, 25.2], press);
    }
}
/** S39 drafts are ready in the morning; nobody issues them but a person. */
async function preparedDrafts({ w, h, alder }) {
    const NOW = '2027-09-10T09:00';
    const outFor = async (days, agreed = 90) => {
        const starts = (0, proof2_hire_parts_js_1.later)(NOW, -days);
        const one = await h.hire(proof2_hire_parts_js_1.EVERY28, alder, starts, (0, proof2_hire_parts_js_1.later)(starts, agreed));
        await one.book();
        await one.out();
        return one;
    };
    const p2 = await outFor(56);
    await w.clock((0, proof2_hire_parts_js_1.later)(NOW, -28));
    await h.billed(p2, ['840.00']);
    await p2.issue((0, proof2_hire_parts_js_1.later)(NOW, -28).slice(0, 10));
    const p1 = await outFor(28);
    const p3 = await outFor(5);
    const fourth = await h.hire(proof2_hire_parts_js_1.EVERY28, alder, (0, proof2_hire_parts_js_1.later)(NOW, 1), (0, proof2_hire_parts_js_1.later)(NOW, 9));
    await w.clock((0, proof_world_js_1.at)(NOW) + proof_world_js_1.HOUR);
    const list = (0, ready_to_check_js_1.readyToCheck)(w.app.baseUrl, proof2_hire_parts_js_1.INVOICE);
    const morning = async () => {
        const press = await list.preparing();
        const [answer] = await Promise.all([
            list.prepare(press),
            list.prepare(press),
        ]);
        return answer.text;
    };
    const all = async () => Promise.all([p1, p2, p3, fourth].map((one) => one.amounts()));
    const said = await morning();
    strict_1.default.deepEqual(await all(), [['840.00'], ['840.00', '840.00'], [], []], said);
    await morning();
    strict_1.default.deepEqual(await all(), [['840.00'], ['840.00', '840.00'], [], []]);
    const draft = async (one) => {
        const invoice = (await w.charges(one.id)).at(-1).invoice;
        return {
            invoice,
            number: (await w.world.read(proof2_hire_parts_js_1.INVOICE, invoice)).values[(0, proof_world_js_1.field)(`${proof2_hire_parts_js_1.INVOICE}_number`)],
        };
    };
    for (const one of [p1, p2])
        strict_1.default.ok(!(await draft(one)).number, 'an invoice was issued by itself');
    // P-3 comes back after 5 days: a draft the next morning.
    await p3.back(NOW);
    await w.clock((0, proof_world_js_1.at)(NOW) + proof_world_js_1.DAY);
    await morning();
    strict_1.default.deepEqual(await p3.amounts(), ['330.00']);
    // Undo: a draft removed is made again only when a person asks for it.
    const { invoice } = await draft(p3);
    for (const line of await w.linesOf(proof2_hire_parts_js_1.INVOICE, invoice))
        if ((await w.charges(p3.id)).some((c) => c.line === line.recordId))
            strict_1.default.equal(await w.tried(`${proof2_hire_parts_js_1.INVOICE}_lines_archive`, await w.onRecord(`${proof2_hire_parts_js_1.INVOICE}_lines`, line.recordId)), 'succeeded');
    strict_1.default.equal(await w.tried(`${proof2_hire_parts_js_1.INVOICE}_archive`, await w.onRecord(proof2_hire_parts_js_1.INVOICE, invoice)), 'succeeded');
    const after = await morning();
    strict_1.default.match(after, /not prepared\. Its draft invoice was removed, and it was not billed again since\./u);
    strict_1.default.deepEqual(await p3.amounts(), []);
    await h.billed(p3, ['330.00']);
}
/** S43 a customer who has ended, or who may buy but not hire. */
async function notAllowed({ w }) {
    for (const [box, says] of [
        ['no_longer_active', /This customer is no longer active\./u],
        ['buys_only', /This customer may buy but not hire\./u],
    ]) {
        const customer = await w.party(`Cedar ${box}`);
        const setBox = async (value) => w.press('party_update', {
            ...(await w.onRecord('party', customer)),
            patch: { [(0, proof_world_js_1.field)(`custom_party_${box}`)]: value },
        });
        await setBox(true);
        // Writing a quote is still possible.
        const quote = await w.create(proof2_hire_parts_js_1.EVERY28.local, {
            name: 'Quote',
            currency: 'CAD',
            starts_at: (0, proof_world_js_1.when)('2027-06-01T09:00'),
            ends_at: (0, proof_world_js_1.when)('2027-06-04T09:00'),
        }, { customer });
        const agree = async () => w.tried(`${proof2_hire_parts_js_1.EVERY28.local}_action_agree`, await w.onRecord(proof2_hire_parts_js_1.EVERY28.local, quote));
        strict_1.default.match(await agree(), says);
        strict_1.default.equal(await w.state(proof2_hire_parts_js_1.EVERY28.local, quote), 'draft');
        await setBox(false);
        strict_1.default.equal(await agree(), 'succeeded');
    }
}
