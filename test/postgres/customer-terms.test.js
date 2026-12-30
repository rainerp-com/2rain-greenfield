"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-479 (estimate 200 s)
/**
 * CUSTOMER-TERMS-1 on PostgreSQL: when an invoice made by a button is due.
 * The company gives 30 days, the client Mills 14, order 77 of Mills 45. The
 * day is worked out when a person issues, from what the review said, and
 * stays. Every press goes through the operation its page sends.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const customer_terms_world_js_1 = require("../helpers/customer-terms-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const END = 'due_at_the_end_of_the_next_month';
(0, node_test_1.default)('days to pay on an invoice', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('customer-terms', [...(0, customer_terms_world_js_1.billing)(), (0, customer_terms_world_js_1.typedHeader)(), (0, customer_terms_world_js_1.terms)()], async (w) => {
    await w.books();
    const o = (0, customer_terms_world_js_1.office)(w);
    const mills = await o.client('Mills', { days_to_pay: '14' });
    const other = await o.client('Other');
    let first = '';
    await t.test('30, 14 and 45 days from 3 June', async () => {
        const plain = await o.issue(await o.bill(await o.job(other, 'Order 5')), '2026-06-03');
        strict_1.default.equal(plain.due, '2026-07-03');
        strict_1.default.match(plain.read.summary, /Due 2026-07-03: 30 days, as the company says\. Asked in this order: the date typed on the draft itself, else the Job or Charge it is made from, else the Job that what it is made from belongs to, else the Client, else the company \(30 days for every company here\)\./u);
        first = await o.bill(await o.job(mills, 'Order 76'));
        const agreed = await o.issue(first, '2026-06-03');
        strict_1.default.equal(agreed.due, '2026-06-17');
        strict_1.default.match(agreed.read.summary, /14 days, as the Client says/u);
        const own = await o.issue(await o.bill(await o.job(mills, 'Order 77', { days_to_pay: '45' })), '2026-06-03');
        strict_1.default.equal(own.due, '2026-07-18');
        strict_1.default.match(own.read.summary, /45 days, as the Job says/u);
    });
    await t.test('60 days from 10 June move nothing issued', async () => {
        const read = await (async () => {
            const invoice = await o.bill(await o.job(mills, 'Order 78'));
            await w.edit(customer_terms_world_js_1.INVOICE, invoice, { document_date: '2026-06-10' });
            return { invoice, review: await o.review(invoice) };
        })();
        await w.edit(customer_terms_world_js_1.CLIENT, mills, { days_to_pay: '60' });
        strict_1.default.equal(await o.due(first), '2026-06-17');
        // Read with 14, confirmed after the change: refused, then read again.
        strict_1.default.match(await (0, customer_terms_world_js_1.refusal)(o.confirm(read.review)), /The days to pay changed since you read this/u);
        strict_1.default.equal(await o.due(read.invoice), null);
        await o.confirm(await o.review(read.invoice));
        strict_1.default.equal(await o.due(read.invoice), '2026-08-09');
        await strict_1.default.rejects(w.edit(customer_terms_world_js_1.INVOICE, first, { due_date: '2026-12-31' }));
        strict_1.default.equal(await o.due(first), '2026-06-17');
        await w.edit(customer_terms_world_js_1.CLIENT, mills, { days_to_pay: '14' });
    });
    await t.test('0 is an answer, empty is none', async () => {
        const cash = await o.client('Cash', { days_to_pay: '0' });
        const now = await o.issue(await o.bill(await o.job(cash, 'Order 80')), '2026-06-03');
        strict_1.default.equal(now.due, '2026-06-03');
    });
    await t.test('the last day of the next month', async () => {
        const month = await o.client('Month', { [END]: true });
        for (const [day, due] of [
            ['2026-06-03', '2026-07-31'],
            ['2026-01-31', '2026-02-28'],
        ]) {
            const { due: stored } = await o.issue(await o.bill(await o.job(month, `Order of ${day}`, {}, '2026-01-20')), day);
            strict_1.default.equal(stored, due);
        }
        const both = await o.client('Both', { days_to_pay: '14', [END]: true });
        const invoice = await o.bill(await o.job(both, 'Order 81'));
        await w.edit(customer_terms_world_js_1.INVOICE, invoice, { document_date: '2026-06-03' });
        strict_1.default.match(await (0, customer_terms_world_js_1.refusal)(o.review(invoice)), /The Client says two things/u);
        // The way out: a date typed on the draft.
        await w.edit(customer_terms_world_js_1.INVOICE, invoice, { due_date: '2026-06-20' });
        const read = await o.review(invoice);
        strict_1.default.match(read.summary, /Due 2026-06-20, as typed on the draft/u);
        await o.confirm(read);
        strict_1.default.equal(await o.due(invoice), '2026-06-20');
    });
    const { rows: plans } = await w.pool.query(`SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
         FROM platform.active_release_pointers LIMIT 1`);
    const table = {
        name: `north_star_module."${plans[0].plan.entities.find((e) => e.entityId === `${customer_terms_world_js_1.N}entity.${customer_terms_world_js_1.INVOICE}`).physicalTableName}"`,
        site: `"${plans[0].plan.relations.find((r) => r.relationId === `${customer_terms_world_js_1.N}relation.${customer_terms_world_js_1.INVOICE}_site`).relationColumn.physicalName}"`,
    };
    const amounts = async (invoice) => (await w.linesOf(customer_terms_world_js_1.INVOICE, invoice))
        .map(({ values }) => String(values[`northstar.app:field.${customer_terms_world_js_1.INVOICE}_lines_item`]))
        .sort();
    /** The other draft invoices of a client, with their lines. */
    const others = async (client, invoice) => (await w.pool.query(`SELECT DISTINCT item_id::text AS item FROM platform.open_item_supplied_lines
            WHERE counterparty_id=$1 AND item_id<>$2 AND released_at IS NULL`, [client, invoice])).rows.map(({ item }) => item);
    await t.test('two deliveries of order 77 are due 18 July', async () => {
        const job = await o.job(mills, 'Order 77 again', { days_to_pay: '45' });
        await o.order(mills, 'First', '2026-05-02', { rate: '400' }, job);
        await o.order(mills, 'Second', '2026-05-03', { rate: '600' }, job);
        const invoice = await o.invoice(mills, 'Deliveries');
        strict_1.default.equal((await o.collect(invoice)).notes?.length ?? 0, 0);
        const done = await o.issue(invoice, '2026-06-03');
        strict_1.default.equal(done.due, '2026-07-18');
        strict_1.default.match(done.read.summary, /Total CAD 1000\.00\..* Due 2026-07-18: 45 days, as the Job says/u);
    });
    await t.test('several orders: one draft for each answer', async () => {
        const acme = await o.client('Acme', { days_to_pay: '14' });
        const agreed = await o.job(acme, 'Agreed', { days_to_pay: '45' });
        const silent = await o.job(acme, 'Silent');
        const a = await o.order(acme, 'A', '2026-05-02', {}, silent);
        await o.order(acme, 'B', '2026-05-03', {}, agreed);
        await o.order(acme, 'C', '2026-05-04');
        await o.order(acme, 'D', '2026-05-05', {}, agreed);
        const site = (0, node_crypto_1.randomUUID)();
        await w.press('custom_part_create', {
            recordId: site,
            relations: {},
            values: { [`${customer_terms_world_js_1.N}field.custom_part_name`]: 'North yard' },
        });
        const invoice = await o.invoice(acme, 'May', { tax_point: '2026-05-31' }, { site });
        const { notes } = await o.collect(invoice);
        strict_1.default.deepEqual(await amounts(invoice), ['A', 'C']);
        strict_1.default.match((notes ?? []).join(' '), /The days to pay differ, so there is a draft for each\. This one is due after 14 days: A \(charge\), C \(charge\)\. Another draft with the same period is due after 45 days: B \(charge\), D \(charge\)\./u);
        const [second, ...more] = await others(acme, invoice);
        strict_1.default.ok(second);
        strict_1.default.deepEqual(more, []);
        strict_1.default.deepEqual(await amounts(second), ['B', 'D']);
        // What was typed on the first stands on the other.
        for (const [name, typed] of [
            ['name', 'May'],
            ['period_to', '2026-05-31'],
            ['tax_point', '2026-05-31'],
            ['due_date', null],
        ])
            strict_1.default.equal(await o.value(customer_terms_world_js_1.INVOICE, second, name), typed, name);
        const { rows } = await w.pool.query(`SELECT count(*)::text AS link FROM ${table.name}
          WHERE ${table.site} = $1`, [site]);
        strict_1.default.equal(rows[0].link, '2', 'the site is lost on the other draft');
        // Pressed again nothing moves; a later one joins the draft it fits.
        strict_1.default.match(await (0, customer_terms_world_js_1.refusal)(o.collect(invoice)), /Nothing new to collect/u);
        await o.order(acme, 'E', '2026-05-06', {}, agreed);
        const later = await o.collect(invoice);
        strict_1.default.match((later.notes ?? []).join(' '), /Onto the other draft for the same period, which is due after 45 days, went: E \(charge\)\./u);
        strict_1.default.deepEqual(await amounts(second), ['B', 'D', 'E']);
        // Agreed anew on A: only A goes to a draft of its own.
        await w.edit(customer_terms_world_js_1.ORDER, a, { days_to_pay: '7' });
        await o.collect(invoice);
        strict_1.default.deepEqual(await amounts(invoice), ['C']);
        strict_1.default.equal((await o.issue(invoice, '2026-06-03')).due, '2026-06-17');
        strict_1.default.equal((await o.issue(second, '2026-06-03')).due, '2026-07-18');
    });
    await t.test('one draft whose orders say different days is not issued', async () => {
        const zeta = await o.client('Zeta', { days_to_pay: '30' });
        await o.order(zeta, 'E', '2026-05-02');
        await o.order(zeta, 'F', '2026-05-03', { days_to_pay: '45' });
        const invoice = await o.invoice(zeta, 'May');
        // A date typed on it holds for all of it; taken off, nothing is guessed.
        await w.edit(customer_terms_world_js_1.INVOICE, invoice, { due_date: '2026-06-30' });
        await o.collect(invoice);
        strict_1.default.deepEqual(await amounts(invoice), ['E', 'F']);
        await w.edit(customer_terms_world_js_1.INVOICE, invoice, {
            due_date: null,
            document_date: '2026-06-03',
        });
        strict_1.default.match(await (0, customer_terms_world_js_1.refusal)(o.review(invoice)), /different days to pay: due 2026-07-03 and 2026-07-18\. Type the one due date/u);
        await o.collect(invoice);
        strict_1.default.deepEqual(await amounts(invoice), ['E']);
        // Only the customer changed: the lines that stayed are asked too.
        await o.order(zeta, 'G', '2026-05-04', { days_to_pay: '30' });
        await o.collect(invoice);
        strict_1.default.deepEqual(await amounts(invoice), ['E', 'G']);
        await w.edit(customer_terms_world_js_1.CLIENT, zeta, { days_to_pay: '60' });
        strict_1.default.match(await (0, customer_terms_world_js_1.refusal)(o.review(invoice)), /different days to pay/u);
        await o.collect(invoice);
        strict_1.default.deepEqual(await amounts(invoice), ['E']);
    });
    await t.test('who may not read the client is told the date, not who said it', async () => {
        const quiet = await o.client('Quiet', { days_to_pay: '14' });
        const invoice = await o.bill(await o.job(quiet, 'Order 90'));
        await w.edit(customer_terms_world_js_1.INVOICE, invoice, { document_date: '2026-06-03' });
        const grants = (to) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${to} WHERE permission_id=$1`, [`${customer_terms_world_js_1.N}permission.${customer_terms_world_js_1.CLIENT}_read`]);
        strict_1.default.ok((await grants('clock_timestamp()')).rowCount);
        try {
            const read = await o.review(invoice);
            strict_1.default.match(read.summary, /Due 2026-06-17, by the days that were agreed\./u);
            strict_1.default.doesNotMatch(read.summary, /14 days/u);
            await o.confirm(read);
        }
        finally {
            await grants('NULL');
        }
        strict_1.default.equal(await o.due(invoice), '2026-06-17');
    });
    await t.test('a line of a record nobody asks says what the client says', async () => {
        const plain = await o.client('Plain', { days_to_pay: '14' });
        const job = await o.job(plain, 'Order 95');
        await o.order(plain, 'Goods', '2026-05-02', { rate: '400' }, job);
        const hour = async (name) => {
            const id = await w.create('custom_time_entry', {
                name,
                currency: 'CAD',
                hours: '6',
                rate: '100',
                worked_on: '2026-05-03',
            }, { client: plain });
            await w.move('custom_time_entry', id, 'approve');
        };
        await hour('Time 1');
        const invoice = await o.invoice(plain, 'Mixed');
        await o.collect(invoice);
        strict_1.default.deepEqual(await amounts(invoice), ['Goods', 'Time 1']);
        await w.edit(customer_terms_world_js_1.JOB, job, { days_to_pay: '45' });
        await w.edit(customer_terms_world_js_1.INVOICE, invoice, { document_date: '2026-06-03' });
        strict_1.default.match(await (0, customer_terms_world_js_1.refusal)(o.review(invoice)), /different days to pay: due 2026-06-17 and 2026-07-18\. Type the one due date/u);
        await o.collect(invoice);
        const [other, ...more] = await others(plain, invoice);
        strict_1.default.deepEqual(more, []);
        strict_1.default.equal((await amounts(invoice)).length, 1);
        const onlyTime = (await amounts(invoice))[0] === 'Time 1';
        const [time, goods] = onlyTime
            ? [invoice, other]
            : [other, invoice];
        // Each later press joins the draft that fits, from either one.
        await hour('Time 2');
        await o.collect(goods);
        await hour('Time 3');
        await o.collect(goods);
        strict_1.default.deepEqual(await others(plain, goods), [time]);
        strict_1.default.deepEqual(await amounts(time), ['Time 1', 'Time 2', 'Time 3']);
        strict_1.default.equal((await o.issue(time, '2026-06-03')).due, '2026-06-17');
        strict_1.default.equal((await o.issue(goods, '2026-06-03')).due, '2026-07-18');
    });
    await t.test('who owes us counts from the stored date', async () => {
        // Sums by age on 20 June: Mills is 3 days late, the other one not yet.
        const page = async (day) => (0, proof_world_js_1.words)(await (await fetch(new URL(`/?openAccounts=receivable&company=${agent_world_js_1.COMPANY}&day=${day}`, w.app.baseUrl), { headers: { cookie: 'northstar-demo-actor=manager' } })).text());
        const shown = await page('2026-06-20');
        strict_1.default.match(shown, / Other 100\.00 0\.00 0\.00/u, shown.slice(900, 2600));
        strict_1.default.match(shown, / Mills [\d,]+\.00 100\.00 0\.00/u);
    });
}));
