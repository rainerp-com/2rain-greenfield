"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHOP_LIMIT = void 0;
exports.wholeShop = wholeShop;
exports.linkOwnContact = linkOwnContact;
exports.stockAt = stockAt;
exports.trialByAccount = trialByAccount;
exports.waitToDecide = waitToDecide;
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_repair_js_1 = require("./owner-clicks-repair.js");
const owner_clicks_contract_js_1 = require("./owner-clicks-contract.js");
const whole_shops_js_1 = require("./whole-shops.js");
/** Longer than either shop takes on a slow machine (the shard job's limit). */
exports.SHOP_LIMIT = { timeout: 1_700_000 };
/**
 * One whole business from a blank company: its designs, then `run`. Prints
 * the clicks, the entries and the seconds of every phase, and of the set-up.
 */
async function wholeShop(t, choice, run) {
    let hands;
    const phases = [];
    let before = { clicks: 0, entries: 0 };
    try {
        await (0, owner_clicks_contract_js_1.visitCompany)(t, {
            ...choice,
            onPage(page) {
                hands = (0, whole_shops_js_1.countHands)(page);
            },
            onMark(phase, seconds) {
                const { clicks, entries } = hands.total;
                phases.push({
                    phase,
                    clicks: clicks - before.clicks,
                    entries: entries - before.entries,
                    seconds,
                });
                before = { clicks, entries };
            },
        }, run);
    }
    finally {
        hands?.stop();
        for (const { phase, clicks, entries, seconds } of phases)
            t.diagnostic(`HANDS ${phase}: ${String(clicks)} clicks, ${String(entries)} entries, ${String(seconds)} s`);
    }
}
/** The owner's own sign-in linked to their contact, so that they can clock. */
async function linkOwnContact({ f, o, page }) {
    await o.sidebar('Customers and suppliers');
    await o.open('Pilot owner');
    const contact = o.record();
    await o.taskWindow('Add role', { Role: 'Worker' });
    await page.goto(f.realm.identityOrigin + '/staff');
    const staffId = /Staff ID ([0-9a-f-]{36})/u.exec(await page.locator('body').innerText())?.[1];
    strict_1.default.ok(staffId, 'the Staff page does not show the owner’s Staff ID');
    await (0, owner_clicks_repair_js_1.linkStaffRecord)(page, staffId, contact);
    await o.home();
}
/** "Stock by location": on hand of each item at each place, by code. */
async function stockAt(o) {
    await o.sidebar('Stock by location');
    const { columns, rows } = await o.table();
    const [item, place, hand] = ['Item', 'Location', 'On hand'].map((name) => {
        const at = columns.findIndex((column) => column.startsWith(name));
        strict_1.default.ok(at >= 0, `${name} is not in ${JSON.stringify(columns)}`);
        return at;
    });
    return Object.fromEntries(rows
        .filter((row) => row[hand] !== '0')
        .map((row) => [`${row[item]} at ${row[place]}`, row[hand]]));
}
/**
 * The company's trial balance page, one signed amount an account (debit
 * less credit). Income and cost are one figure: the page shows the ones of an
 * earlier year as "Prior years’ earnings".
 */
async function trialByAccount(o) {
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    await o.open('Trial balance');
    const [accounts, whole] = await o.tables();
    strict_1.default.equal(accounts?.caption, 'Account balances');
    strict_1.default.equal(whole?.rows[0]?.at(-1), 'Balanced');
    const cents = new Map();
    for (const [, , name = '', kind = '', debit, credit] of accounts.rows) {
        const key = ['income', 'expense'].includes(kind) || name.startsWith('Prior years')
            ? 'Income less cost'
            : name;
        cents.set(key, (cents.get(key) ?? 0) +
            Math.round(Number(debit) * 100) -
            Math.round(Number(credit) * 100));
    }
    return Object.fromEntries([...cents].map(([name, amount]) => [name, (amount / 100).toFixed(2)]));
}
/**
 * The sign-in service takes 30 requests from one address in 15 minutes and
 * then asks a person to wait. An approval on Decisions is four of them, a
 * customer's access three. A person set up at this pace waits, and so does
 * the journey: until `needed` more are allowed. Read only.
 */
async function waitToDecide(t, { pool, realm }, needed) {
    const { rows } = await pool.query(`SELECT attempts::int AS spent,
            extract(epoch FROM window_start + interval '15 minutes' - clock_timestamp())::float8 AS seconds
       FROM platform.staff_attempts
      WHERE (tenant_id,environment_id)=($1,$2)
        AND window_start + interval '15 minutes' > clock_timestamp()
      ORDER BY attempts DESC LIMIT 1`, [realm.tenantId, realm.environmentId]);
    const { spent, seconds } = rows[0] ?? { spent: 0, seconds: 0 };
    const wait = spent + needed > 30 ? Math.ceil(seconds) + 1 : 0;
    t.diagnostic(`DECISIONS ${String(spent)} of 30 requests used, waits ${String(wait)} s`);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
}
