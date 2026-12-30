"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-538 (estimate 251 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL, Generate charges under a rule with several
 * prices (hour, day, week, 28 days): the button writes which rates it used,
 * never what is hired. So the words a person typed stay only while the hire is
 * as it was in everything they could have described.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['hour', 'day', 'week', 'fourWeek'],
    prices: PRICES,
    exchange: true,
};
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR;
const NS = 'northstar.app:';
const ITEM = `${NS}field.${hire_invoices_js_1.HIRE_INVOICE}_lines_item`;
const notKept = (words) => `Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “${words}”. Read the new words, and type yours again if they still fit.`;
(0, node_test_1.default)('INVOICE-WORDS-1: under a rule of several prices typed words never stay beside another machine', { timeout: 900_000 }, (t) => (0, rate_hires_js_1.withHires)('invoice-words-rates', [HIRES], false, async ({ app, pool, world, hire, review }) => {
    const priced = await hire(HIRES, AGREED, 2);
    const shown = await review(priced, PRICES);
    strict_1.default.equal((await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'))).status, 303);
    await (0, hire_invoices_js_1.publishedEarlier)({ pool });
    const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
    const { standing } = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
    const update = async (local, recordId, patch) => {
        await books.invoke(`${local}_update`, {
            recordId,
            expectedRevision: await books.revision(local, recordId),
            patch,
        });
    };
    /** A hire of "Loader 7", its first four weeks drafted `at` that time. */
    const loader = async (at = REACHED) => {
        const on = await hire(HIRES, AGREED, 90);
        const { recordId } = on;
        const rename = (name) => update(HIRES.local, recordId, {
            [`${NS}field.${HIRES.local}_name`]: name,
        });
        await rename('Loader 7');
        const back = await on.out(null);
        await on.elapsed(at);
        const press = async () => {
            const result = await world.invoke(`${HIRES.local}_billing_generate`, {
                recordId,
                expectedRevision: await books.revision(HIRES.local, recordId),
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return (result.capabilityResult?.notes ?? []);
        };
        const now = async () => {
            const [only, ...rest] = await standing(on);
            strict_1.default.deepEqual(rest, []);
            const { values } = await world.read(`${hire_invoices_js_1.HIRE_INVOICE}_lines`, only.line);
            return { ...only, says: String(values[ITEM]) };
        };
        const type = async (words) => update(`${hire_invoices_js_1.HIRE_INVOICE}_lines`, (await now()).line, {
            [ITEM]: words,
        });
        strict_1.default.deepEqual(await press(), []);
        const first = await now();
        strict_1.default.equal(first.cents, '100000');
        strict_1.default.match(first.says, /4-week rate/u);
        return { ...on, back, rename, press, now, type, rates: first.says };
    };
    // The record names another machine, at the same dates and prices.
    const named = await loader();
    await named.type('Loader 7, first four weeks');
    const typed = await named.now();
    // The form saved as it was: the line is drafted again, the words stay.
    await named.rename('Loader 7');
    strict_1.default.deepEqual(await named.press(), []);
    const same = await named.now();
    strict_1.default.notEqual(same.line, typed.line, 'it is drafted again');
    strict_1.default.equal(same.says, 'Loader 7, first four weeks');
    await named.rename('Loader 8');
    strict_1.default.deepEqual(await named.press(), [
        notKept('Loader 7, first four weeks'),
    ]);
    const other = await named.now();
    strict_1.default.deepEqual([other.says, other.cents], [named.rates, '100000']);
    // Another machine handed over for it, the hire itself untouched.
    const swapped = await loader();
    await swapped.type('Loader 7, serial 1');
    await swapped.back.exchange(rate_hires_js_1.DAY);
    await swapped.elapsed(REACHED);
    strict_1.default.deepEqual(await swapped.press(), [
        notKept('Loader 7, serial 1'),
    ]);
    const after = await swapped.now();
    strict_1.default.equal(after.cents, '100000');
    strict_1.default.doesNotMatch(after.says, /Loader/u);
    // It only comes back: its use changed, what is billed did not.
    const returned = await loader(28 * rate_hires_js_1.DAY);
    await returned.type('Loader 7, back in time');
    const out = await returned.now();
    await returned.back(28 * rate_hires_js_1.DAY);
    strict_1.default.deepEqual(await returned.press(), []);
    const back = await returned.now();
    strict_1.default.notEqual(back.line, out.line, 'it is drafted again');
    strict_1.default.deepEqual([back.says, back.cents], ['Loader 7, back in time', '100000']);
    t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
}, { onTestClock: true }));
