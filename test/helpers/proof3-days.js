"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.repairDays = repairDays;
exports.buildingDays = buildingDays;
exports.hiringDays = hiringDays;
/**
 * PROOF-3: the days (a) to (i) of one company, one after the other, by the
 * operations its pages press: those that repair and bill, those that build and
 * those that hire out, each on a database of their own. What the program does otherwise
 * than expected is asserted as it is today, under a name that says so; what
 * was expected stands beside it. Figures are worked out by hand first.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:timers/promises");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const count_books_world_js_1 = require("./count-books-world.js");
const engine_press_js_1 = require("./engine-press.js");
const transfer_books_js_1 = require("./transfer-books.js");
const proof_hire_price_js_1 = require("./proof-hire-price.js");
const proof_hire_stock_js_1 = require("./proof-hire-stock.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_world_js_1 = require("./proof-world.js");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const proof2_repair_shop_js_1 = require("./proof2-repair-shop.js");
const proof3_company_js_1 = require("./proof3-company.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DENIED = /^SEMANTIC_OPERATION_POLICY_DENIED /u;
const H = 3600;
/** The workshop of a company, its clock, and what a page says of a record. */
async function shopOf({ w, company }) {
    const s = await (0, proof2_repair_shop_js_1.workshop)(company);
    /** What the accounts moved by from here on. */
    const since = async () => {
        const before = await s.ledger();
        return async () => Object.fromEntries(Object.entries(await s.ledger())
            .map(([code, net]) => [
            code,
            (Number(net) - Number(before[code] ?? 0)).toFixed(2),
        ])
            .filter(([, net]) => Number(net) !== 0));
    };
    return {
        s,
        since,
        now: () => w.clock(Date.now()),
        text: async (type, id) => {
            const page = await s.recordPage(type, id);
            return page.slice(page.indexOf('Technical details'));
        },
    };
}
/** (a), (b), (e) and (i): it repairs, sells and bills. */
async function repairDays(t, c) {
    const { w, made, edited, role } = c;
    await t.test('the form of a role takes both roles as they are', () => {
        for (const one of proof3_company_js_1.ROLES)
            strict_1.default.ok(one.draft(w.authored()), one.name);
    });
    const { s, since, text } = await shopOf(c);
    const filter = await s.item('Filter');
    await s.buy(filter, '20', '7.5');
    await t.test('(a) the office changes no price and no cost, the technician refuses no estimate and changes no hours, the office changes the completed job', async () => {
        const job = await s.job('Boiler', [
            { item: filter, needed: '2', price: '18' },
        ]);
        await s.setRates(job.id, '64', '30');
        await s.take(job.id);
        await s.clocked(job.id, 60);
        await s.move(proof_jobs_js_1.JOB, job.id, 'complete');
        const estimate = await s.create(proof3_company_js_1.ESTIMATE, { name: 'Boiler again', currency: 'CAD' }, { customer: s.customer });
        const refuse = async () => s.tried(`${proof3_company_js_1.ESTIMATE}_action_refuse`, await s.onRecord(proof3_company_js_1.ESTIMATE, estimate), 'buyer');
        const reprice = async (price, charge) => s.tried(`${proof_jobs_js_1.PART_LINE}_update`, await edited(proof_jobs_js_1.PART_LINE, job.lines[0], { price, charge }), 'buyer');
        const { rows } = await s.pool.query('SELECT entry_id::text AS id, revision::int AS revision FROM platform.time_entry_heads WHERE record_id=$1', [job.id]);
        await role(proof3_company_js_1.OFFICE);
        strict_1.default.match(await s.tried(`${proof_jobs_js_1.RATE}_create`, made(proof_jobs_js_1.RATE, { name: 'Ana', rate_per_hour: '72' }, { person: s.ana }), 'buyer'), DENIED);
        strict_1.default.match(await s.tried(`${proof_jobs_js_1.JOB}_set_rate`, {
            recordId: job.id,
            arguments: {
                workerRecordId: s.ana,
                effectiveFrom: '2026-01-02',
                rate: '33',
                currency: 'CAD',
            },
        }, 'buyer'), DENIED);
        await role(proof3_company_js_1.TECHNICIAN);
        strict_1.default.match(await refuse(), DENIED);
        strict_1.default.equal(await s.state(proof3_company_js_1.ESTIMATE, estimate), 'draft');
        strict_1.default.match(await s.tried(`${proof_jobs_js_1.JOB}_correct_time`, {
            recordId: job.id,
            arguments: {
                act: 'remove',
                entryId: rows[0].id,
                entryRevision: rows[0].revision,
                reason: 'Mine',
            },
        }, 'buyer'), DENIED);
        strict_1.default.match(await reprice('1', '2'), DENIED);
        await role(proof3_company_js_1.OFFICE);
        strict_1.default.equal(await reprice('20', '40'), 'succeeded');
        strict_1.default.equal(await refuse(), 'succeeded');
        strict_1.default.equal(await s.state(proof3_company_js_1.ESTIMATE, estimate), 'refused');
        // The cost and the price of the hour are the old ones: 2 x 20.00 and
        // 1 x 64.00 are billed, and the hour costs 30.00.
        const { draft } = await s.bill(job.id);
        strict_1.default.equal(await s.totalOf(proof_jobs_js_1.BILL, draft), '104.00');
        strict_1.default.match(await text(proof_jobs_js_1.JOB, job.id), /Labour \(not posted\) CAD 30\.00/u);
    });
    await t.test('(b) a sale to a customer on hold, one no longer active, one who may only hire: written, not opened', async () => {
        for (const box of proof3_company_js_1.SALE_BOXES) {
            const customer = await s.party(`Cedar ${box}`);
            const tick = async (on) => s.press('party_update', {
                ...(await s.onRecord('party', customer)),
                patch: { [(0, proof_world_js_1.field)(`custom_party_${box}`)]: on },
            });
            await tick(true);
            const sale = await s.create(proof3_company_js_1.SALE, { name: `Sale ${box}`, currency: 'CAD' }, { customer, location: s.main });
            const open = async () => s.tried(`${proof3_company_js_1.SALE}_action_open`, await s.onRecord(proof3_company_js_1.SALE, sale));
            strict_1.default.ok((await open()).includes(proof3_company_js_1.NO_SALE), box);
            strict_1.default.equal(await s.state(proof3_company_js_1.SALE, sale), 'draft');
            // Undo: the box taken off.
            await tick(false);
            strict_1.default.equal(await open(), 'succeeded', box);
        }
    });
    await t.test('(e) since OPENED-FILLS-1 a job with two open tasks asks which one, and takes time itself once both are done', async () => {
        const { id } = await s.job('With tasks', []);
        const drain = await s.create(proof3_company_js_1.JOB_TASK, { name: 'Drain' }, { job: id });
        const weld = await s.create(proof3_company_js_1.JOB_TASK, { name: 'Weld' }, { job: id });
        await strict_1.default.rejects(s.clocked(id, 30), /timeClock\.workOpen/u);
        // The question stands above the part that `text` reads.
        const asked = await s.recordPage(proof_jobs_js_1.JOB, id);
        strict_1.default.match(asked, /goes on its Job tasks while one is open\. Which one do you work on\? Open it to clock in there: (?:Drain Weld|Weld Drain)/u);
        strict_1.default.doesNotMatch(asked, /Clock in as/u);
        await s.clocked(drain, 30, proof3_company_js_1.JOB_TASK);
        await s.move(proof3_company_js_1.JOB_TASK, drain, 'finish');
        await strict_1.default.rejects(s.clocked(id, 30), /timeClock\.workOpen/u);
        await s.move(proof3_company_js_1.JOB_TASK, weld, 'finish');
        await s.clocked(id, 30);
        strict_1.default.match(await text(proof_jobs_js_1.JOB, id), /Labour \(not posted\) CAD 15\.00/u);
    });
    await t.test('(i) another cost, 2.5 x 40.00: worked out and billed at 100.00', async () => {
        const { id } = await s.job('Costs', []);
        const cost = await s.create(proof3_company_js_1.COST, {
            line_number: '1',
            cost: 'Travel',
            paid: '60',
            quantity: '2.5',
            price_each: '40',
        }, { parent: id });
        strict_1.default.equal(await s.value(proof3_company_js_1.COST, cost, 'sold_at'), '100.00');
        const { documentId } = await s.button(id, `${proof_jobs_js_1.JOB}_job_invoice_from_jobs_other_costs_generate`);
        strict_1.default.equal(await s.totalOf(proof_jobs_js_1.BILL, documentId), '100.00');
    });
    await t.test('(i) 200.00 less 10 % with 5 % tax: 180.00, 9.00, 189.00', async () => {
        await s.registerTax();
        const bill = await s.create(proof3_company_js_1.TAXED, { name: 'Taxed', currency: 'CAD', document_date: (0, proof2_repair_shop_js_1.day)() }, { customer: s.customer });
        await s.create(`${proof3_company_js_1.TAXED}_lines`, {
            line_number: '1',
            item: 'Work',
            full_price: '200',
            percent_off: '10',
            tax_code: 'GST',
        }, { parent: bill });
        const posted = await since();
        await s.post(`${proof3_company_js_1.TAXED}_action_issue`, bill);
        strict_1.default.deepEqual(await Promise.all(['subtotal', 'tax', 'total'].map((one) => s.value(proof3_company_js_1.TAXED, bill, one))), ['180.00', '9.00', '189.00']);
        strict_1.default.deepEqual(await posted(), {
            '1100': '189.00',
            '2100': '-9.00',
            '4000': '-180.00',
        });
    });
    await t.test('(i) a bill of 100.00 and 50.00 on two income accounts, lowered by 30.00 and 15.00: each off its own (CREDIT-LINE-ACCOUNT-1)', async () => {
        const bill = await s.create(proof3_company_js_1.MIXED, { name: 'Mixed', currency: 'CAD', document_date: (0, proof2_repair_shop_js_1.day)() }, { customer: s.customer });
        const billedLines = [];
        for (const [n, item, amount, account] of [
            ['1', 'Work', '100', proof3_company_js_1.REVENUE],
            ['2', 'Hall', '50', proof3_company_js_1.OTHER_INCOME],
        ])
            billedLines.push(await s.create(`${proof3_company_js_1.MIXED}_lines`, { line_number: n, item, amount, posting_role: account }, { parent: bill }));
        const billed = await since();
        await s.post(`${proof3_company_js_1.MIXED}_action_issue`, bill);
        strict_1.default.deepEqual(await billed(), {
            '1100': '150.00',
            '4000': '-100.00',
            '4500': '-50.00',
        });
        const credit = await s.create(proof3_company_js_1.MIXED_CREDIT, { name: 'Less', currency: 'CAD', document_date: (0, proof2_repair_shop_js_1.day)() }, { customer: s.customer, invoice: bill });
        for (const [n, item, amount] of [
            ['1', 'Work', '30'],
            ['2', 'Hall', '15'],
        ])
            await s.create(`${proof3_company_js_1.MIXED_CREDIT}_lines`, { line_number: n, item, amount }, { parent: credit, invoice_line: billedLines[Number(n) - 1] });
        const lowered = await since();
        await s.post(`${proof3_company_js_1.MIXED_CREDIT}_action_issue`, credit);
        await s.press('custom_mixed_credit_uses_create', await s.onRecord(proof3_company_js_1.MIXED_CREDIT, credit, {
            lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target: bill, amount: '45' }],
        }));
        strict_1.default.equal(await s.value(proof3_company_js_1.MIXED, bill, 'balance'), '105.00');
        strict_1.default.deepEqual(await lowered(), {
            '1100': '-45.00',
            '4000': '30.00',
            '4500': '15.00',
        });
    });
}
/** (c), (d) and (i): it builds sections, by a plan of the shop. */
async function buildingDays(t, c) {
    const { runtime } = c.w.app;
    const { s, since, text } = await shopOf(c);
    const project = await s.create(proof2_make_contract_js_1.DEAL, { name: 'Gate', currency: 'CAD' }, { customer: s.customer });
    await t.test('(c) two of a ready-made section: crew, days, machine, 8.00 h, a kit of 4 and 16; its prices are typed; its job asks for 3 and 16 more', async () => {
        const latch = await s.item('Latch');
        const bolt = await s.item('Bolt');
        await s.buy(latch, '1', '10');
        const ready = await s.create(proof3_company_js_1.READY, {
            name: 'Gate section',
            crew: '2',
            days: '3',
            machine: 'Saw 1',
            outside_cost: '102',
        });
        await s.create(`${proof3_company_js_1.READY}_lines`, { line_number: '1', task: 'Weld', planned: '4' }, { parent: ready });
        for (const [n, what, quantity, product] of [
            ['1', 'Latch', '2', latch],
            ['2', 'Bolt', '8', bolt],
        ])
            await s.create(proof3_company_js_1.KIT, { line_number: n, what, quantity }, { parent: ready, product });
        const section = await s.create(proof3_company_js_1.SECTION, { name: 'North', currency: 'CAD', price: '851', how_many: '2' }, {
            project,
            customer: s.customer,
            ready_made: ready,
            kit_of: ready,
            location: s.main,
        });
        for (const [name, value] of [
            ['crew', '2'],
            ['days', '3'],
            ['machine', 'Saw 1'],
            ['outside_cost', '102.00'],
        ])
            strict_1.default.equal(await s.value(proof3_company_js_1.SECTION, section, name), value, name);
        // Each fill shows its lines first; the yes is to those.
        for (const from of ['ready_made', 'kit_of']) {
            const shown = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.previewLineFill(view, `${proof_world_js_1.N}operation.${proof3_company_js_1.SECTION}_fill_${from}`, section));
            await s.press(`${proof3_company_js_1.SECTION}_fill_${from}`, shown.input);
        }
        const [weld, ...others] = await s.linesOf(proof3_company_js_1.SECTION_TASK, section);
        strict_1.default.equal(others.length, 0);
        strict_1.default.equal(weld.values[(0, proof_world_js_1.field)(`${proof3_company_js_1.SECTION_TASK}_planned`)], '8.00');
        const kit = await s.linesOf(proof3_company_js_1.SECTION_KIT, section);
        const of = (name) => kit.map(({ values }) => values[(0, proof_world_js_1.field)(`${proof3_company_js_1.SECTION_KIT}_${name}`)]).sort();
        strict_1.default.deepEqual(of('quantity'), ['16.00', '4.00']);
        // A GAP: no price comes with the kit, and without one no job is made.
        strict_1.default.deepEqual(of('price'), [null, null]);
        const makeJob = async () => s.tried(`${proof3_company_js_1.SECTION}_jobs_generate`, await s.onRecord(proof3_company_js_1.SECTION, section));
        strict_1.default.match(await makeJob(), /^MODULE_REQUIRED_FIELD_MISSING /u);
        for (const one of kit)
            await s.edit(proof3_company_js_1.SECTION_KIT, one.recordId, {
                price: '16',
                charge: String(16 * Number(one.values[(0, proof_world_js_1.field)(`${proof3_company_js_1.SECTION_KIT}_quantity`)])),
            });
        strict_1.default.equal(await makeJob(), 'succeeded');
        strict_1.default.match(await makeJob(), /this record already raised one/u);
        const job = (await s.all(proof_jobs_js_1.JOB)).find(({ values }) => values[(0, proof_world_js_1.field)(`${proof_jobs_js_1.JOB}_name`)] === 'North').recordId;
        await s.move(proof_jobs_js_1.JOB, job, 'open');
        const asks = await text(proof_jobs_js_1.JOB, job);
        strict_1.default.match(asks, /Latch: 1 EA here and held for this record\./u);
        strict_1.default.match(asks, /Latch: 3 EA still to order\./u);
        strict_1.default.match(asks, /Bolt: 16 EA still to order\./u);
        // Ordered for its lines and arrived: held, and nothing is asked for.
        const lines = await s.linesOf(proof_jobs_js_1.PART_LINE, job);
        const line = (name) => lines.find(({ values }) => values[(0, proof_world_js_1.field)(`${proof_jobs_js_1.PART_LINE}_description`)] === name).recordId;
        const order = await s.order([
            { item: latch, count: '3', cost: '10', forLine: line('Latch') },
            { item: bolt, count: '16', cost: '2', forLine: line('Bolt') },
        ]);
        await order.receive();
        const served = await text(proof_jobs_js_1.JOB, job);
        strict_1.default.match(served, /Latch: 4 EA here and held for this record\./u);
        strict_1.default.match(served, /Bolt: 16 EA here and held for this record\./u);
        strict_1.default.doesNotMatch(served, /still to order/u);
    });
    await t.test('(c) A GAP: an extra without a price, and one without work, are sent for a yes', async () => {
        for (const [name, price, task] of [
            ['No price', '0', true],
            ['No work', '700', false],
        ]) {
            const extra = await s.create(proof3_company_js_1.SECTION, { name, currency: 'CAD', price }, { project, customer: s.customer });
            if (task)
                await s.create(proof3_company_js_1.SECTION_TASK, { line_number: '1', task: 'Cut', planned: '1' }, { parent: extra });
            await s.move(proof3_company_js_1.SECTION, extra, 'ask');
            // Expected: refused, "give it a price" and "give it work" first.
            strict_1.default.equal(await s.state(proof3_company_js_1.SECTION, extra), 'waiting', name);
        }
    });
    const { surfaceId, revisionId, body } = proof3_company_js_1.drawn.revision;
    const TODAY = (0, proof2_repair_shop_js_1.day)();
    const weekday = (new Date(`${TODAY}T00:00:00Z`).getUTCDay() + 6) % 7;
    const MONDAY = (0, index_js_1.workDayAfter)(TODAY, 14 - weekday);
    const d = (n) => (0, index_js_1.workDayAfter)(MONDAY, n);
    const plan = async (date = MONDAY) => {
        const read = await runtime.entry.run(MANAGER, (view) => runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: body.listQuery.queryId,
            arguments: {
                [`${proof_world_js_1.N}parameter.${proof3_company_js_1.TASK}_list_legal_entity_scope`]: s.company,
                timelinePage: {
                    surfaceId,
                    revisionId,
                    company: s.company,
                    date,
                    days: 14,
                    filters: {},
                },
            },
        }));
        strict_1.default.ok(read.timelinePage?.plan, JSON.stringify(read).slice(0, 400));
        return read.timelinePage.plan;
    };
    /** What a station does, as `day: name hours`. */
    const table = (page, station) => {
        const names = new Map(page.lines.map((l) => [l.recordId, l.label]));
        return page.rows
            .find((r) => r.recordId === station)
            .days.flatMap(({ work }, n) => work.length
            ? [
                `${String(n)}: ${work.map((x) => `${names.get(x.recordId)} ${String(x.seconds / H)}`).join(', ')}`,
            ]
            : []);
    };
    const hours = (page, station) => page.rows
        .find((r) => r.recordId === station)
        .days.flatMap(({ work }) => work)
        .reduce((sum, { seconds }) => sum + seconds / H, 0);
    const station = (name) => s.create(proof3_company_js_1.STATION, {
        name,
        hours_a_day: '8',
        status: `${proof_world_js_1.N}option.${proof3_company_js_1.STATION}_status_ready`,
    });
    const task = async (on, name, needed, more = {}) => {
        const id = await s.create(proof3_company_js_1.TASK, { name, hours_needed: needed, not_before: MONDAY, ...more }, { station: on });
        await s.move(proof3_company_js_1.TASK, id, 'accept');
        return id;
    };
    await t.test('(d) a high priority goes first, the pinned one keeps Wednesday, two due on Thursday come after', async () => {
        const saw = await station('Saw 1');
        const first = await task(saw, 'A', '12', { priority: '1' });
        await task(saw, 'B', '6', { fixed_date: d(2) });
        await task(saw, 'C', '4', { due: d(3) });
        await task(saw, 'D', '4', { due: d(3) });
        const page = await plan();
        strict_1.default.deepEqual(table(page, saw), [
            '0: A 8',
            '1: A 4, C 4',
            '2: B 6, D 2',
            '3: D 2',
        ]);
        const spare = (name) => page.lines.find(({ label }) => label === name).spare;
        strict_1.default.deepEqual([spare('C'), spare('D')], [2, 0]);
        // Undo: without its priority the two with a due date go before it.
        await s.edit(proof3_company_js_1.TASK, first, { priority: null });
        strict_1.default.deepEqual(table(await plan(), saw), [
            '0: C 4, D 4',
            '1: A 8',
            '2: B 6, A 2',
            '3: A 2',
        ]);
    });
    await t.test('(d) 8 h, 5 clocked and finished: out of the plan; opened again: 3 h', async () => {
        const saw = await station('Saw 2');
        const one = await task(saw, 'E', '8', { not_before: null });
        await s.move(proof3_company_js_1.TASK, one, 'start');
        await s.clocked(one, 300, proof3_company_js_1.TASK);
        strict_1.default.equal(hours(await plan(TODAY), saw), 3);
        await s.move(proof3_company_js_1.TASK, one, 'finish');
        strict_1.default.equal(hours(await plan(TODAY), saw), 0);
        await s.move(proof3_company_js_1.TASK, one, 'open_again');
        strict_1.default.equal(hours(await plan(TODAY), saw), 3);
    });
    await t.test('(d) a passed day is said, a fixed one and since OPENED-FILLS-1 a “not before” one', async () => {
        const saw = await station('Saw 3');
        const passed = (0, index_js_1.workDayAfter)(TODAY, -3);
        await task(saw, 'F', '6', { not_before: null, fixed_date: passed });
        await task(saw, 'G', '6', { not_before: passed });
        const page = await plan(TODAY);
        const line = (name) => page.lines.find(({ label }) => label === name);
        strict_1.default.deepEqual(line('F').marks, ['fixedPassed']);
        for (const name of ['F', 'G'])
            strict_1.default.ok(line(name).start >= TODAY, `${name} on a day gone by`);
        strict_1.default.deepEqual(line('G').marks, ['earliestPassed']);
        const shown = await s.page(surfaceId.split('surface.')[1], {
            [`${proof_world_js_1.N}parameter.${proof3_company_js_1.TASK}_list_legal_entity_scope`]: s.company,
        });
        strict_1.default.match(shown, /F Its fixed date has passed/u);
        strict_1.default.match(shown, /G Its “not before” day has passed and nothing has begun/u);
    });
    await t.test('(i) a section of 600.00 is billed to the income account of the sections, 4500', async () => {
        const section = await s.create(proof3_company_js_1.SECTION, { name: 'East', currency: 'CAD', price: '600' }, { project, customer: s.customer });
        const line = await s.create(proof2_make_contract_js_1.PRICE, { line_number: '1', work: 'East', agreed: '600' }, { parent: section });
        await s.move(proof3_company_js_1.SECTION, section, 'include');
        await s.move(proof3_company_js_1.SECTION, section, 'start_work');
        const posted = await since();
        const { capabilityResult } = await s.press(`${proof3_company_js_1.SECTION}_bill_generate`, {
            ...(await s.onRecord(proof3_company_js_1.SECTION, section)),
            shares: [{ lineId: line, upTo: '100' }],
        });
        const { documentId } = capabilityResult;
        strict_1.default.equal(await s.issue(proof3_company_js_1.BILL, documentId), '600.00');
        strict_1.default.match(await text(proof3_company_js_1.BILL, documentId), /Not sent yet\./u);
        strict_1.default.deepEqual(await posted(), { '1100': '600.00', '4500': '-600.00' });
    });
}
/** (f) to (h): it hires out, exchanges, takes back and moves a pump. */
async function hiringDays(t, c) {
    const { w } = c;
    const { s, now, text } = await shopOf(c);
    // The place of stock is put right on the real day, so the hire runs now.
    await now();
    const small = await s.create(proof3_company_js_1.KIND, { name: 'Small' });
    const large = await s.create(proof3_company_js_1.KIND, { name: 'Large' });
    const y = await (0, proof_hire_stock_js_1.stocked)(w, {
        code: '-F',
        bought: { depot: s.main, buy: (item) => s.buy(item, '3', '4000') },
    });
    const pump = (name, kind) => s.create(proof_hire_stock_js_1.PUMP, { name }, { stock_item: y.item, kept_at: s.main, out_at: y.out, kind });
    const [s1, s2, big] = [
        await pump('S-1', small),
        await pump('S-2', small),
        await pump('L-1', large),
    ];
    const minute = (Math.floor(Date.now() / 60_000) + 1) * 60_000;
    const start = (0, proof_hire_price_js_1.wall)(minute);
    const alder = await s.party('Alder');
    const hire = await y.hire(alder, start, (0, proof_hire_price_js_1.later)(start, 10));
    const checks = async () => {
        const all = (await s.all(proof_hire_stock_js_1.CHECK)).filter(({ values }) => values[(0, proof_world_js_1.field)(`${proof_hire_stock_js_1.CHECK}_name`)] === `Hire from ${start}`);
        return Promise.all(all.map(async ({ recordId }) => ({
            id: recordId,
            state: await s.state(proof_hire_stock_js_1.CHECK, recordId),
            page: await text(proof_hire_stock_js_1.CHECK, recordId),
        })));
    };
    await t.test('(f) since OPENED-FILLS-1 confirming a hire opens a check that names the hire and the pump', async () => {
        await hire.move('agree');
        await hire.hold(s1);
        strict_1.default.equal((await checks()).length, 0);
        await hire.confirm();
        const [check, ...more] = await checks();
        strict_1.default.equal(more.length, 0);
        strict_1.default.equal(check.state, 'new');
        strict_1.default.match(check.page, new RegExp(`Hire Hire from ${start}`, 'u'));
        strict_1.default.match(check.page, /Pump S-1/u);
    });
    await t.test('(f) nobody signed: it goes out all the same, 2/1, and the page says so before the yes', async () => {
        await (0, promises_1.setTimeout)(Math.max(0, minute + 500 - Date.now()));
        await now();
        // EXCHANGE-ASKS-1: read, not refused.
        const task = (0, booking_edges_world_js_1.pageOf)(w.world, proof_hire_stock_js_1.HIRE, hire.id);
        await task.post('pump_start');
        strict_1.default.match(await task.post('pump_start', { taskStage: 'prepare' }), /“Customer signature” is not signed\. You can still confirm\./u);
        await hire.out();
        strict_1.default.equal(await y.pieces(), '2/1');
        const page = await text(proof_hire_stock_js_1.HIRE, hire.id);
        strict_1.default.match(page, /S-1 since /u);
    });
    await t.test('(g) the decision starts as the technician’s report says, and the office decides otherwise', async () => {
        const report = await s.create(proof3_company_js_1.REPORT, { name: 'Broke', rent: 'Rent stops', what_happened: 'Shaft' }, { hire: hire.id });
        const decision = await s.create(proof3_company_js_1.DECISION, { name: 'Decision' }, { report });
        const rent = () => s.value(proof3_company_js_1.DECISION, decision, 'rent');
        strict_1.default.equal(await rent(), 'Rent stops');
        await s.edit(proof3_company_js_1.DECISION, decision, { rent: 'Customer pays on' });
        strict_1.default.equal(await rent(), 'Customer pays on');
        strict_1.default.equal(await s.value(proof3_company_js_1.DECISION, decision, 'rent_comes_from'), 'Chosen by a person, not “Rent of Report”');
        // The report itself says what the technician said.
        strict_1.default.equal(await s.value(proof3_company_js_1.REPORT, report, 'rent'), 'Rent stops');
    });
    await t.test('(g) exchanged for one of the same kind, 2/1; one of another kind, or without a reason, is refused', async () => {
        await now();
        const swap = (other, reason) => hire.step('exchange', { ...hire.now(), replacementResourceId: other, reason }, other);
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(swap(s2, null)), /booking\.exchangeReasonRequired/u);
        await swap(s2, 'The shaft broke');
        strict_1.default.equal(await y.pieces(), '2/1');
        strict_1.default.equal(await s.state(proof_hire_stock_js_1.PUMP, s1), 'in_check');
        await now();
        // A Large for a Small.
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(swap(big, 'It is there')), /booking\.exchangeOtherKind/u);
        strict_1.default.equal(await y.pieces(), '2/1');
        strict_1.default.match(await text(proof_hire_stock_js_1.HIRE, hire.id), /S-2 since /u);
        // Above what `text` reads: beside the buttons of the page.
        strict_1.default.match(await w.page(proof_hire_stock_js_1.HIRE, hire.id), /S-2 took the place of S-1\. Reason: The shaft broke/u);
    });
    await t.test('(g) no delivery and no collection job by itself: this company writes no exchange down (exchange-asks has one that does)', async () => {
        strict_1.default.deepEqual(await s.all(proof_hire_stock_js_1.JOB), []);
    });
    await t.test('(h) it is back, 3/0, and each check asks for photos; A GAP: without the rule it is in order without one', async () => {
        await now();
        await hire.back();
        strict_1.default.equal(await y.pieces(), '3/0');
        const open = (await checks()).filter(({ state }) => state === 'being_checked');
        // S-1 by the exchange, S-2 by its return.
        strict_1.default.equal(open.length, 2);
        for (const one of open)
            strict_1.default.match(one.page, /Photos Up to 2 images, JPG or PNG/u);
        await s.move(proof_hire_stock_js_1.CHECK, open[0].id, 'in_order');
        strict_1.default.equal(await s.state(proof_hire_stock_js_1.CHECK, open[0].id), 'in_order');
    });
    await t.test('(h) put right to the second yard since MOVE-IN-BOOKS-1: its stock by a transfer, then its place on its page, 1 and 2', async () => {
        const yard = await s.place('YARD2');
        const worth = (await s.ledger())['1200'];
        // Its place alone: refused while no stock was moved.
        const change = async (form) => {
            const url = new URL('/', w.app.baseUrl);
            url.searchParams.set('surface', `${proof_world_js_1.N}surface.${proof_hire_stock_js_1.PUMP}_detail`);
            url.searchParams.set('record', big);
            url.searchParams.set(`${proof_world_js_1.N}parameter.${proof_hire_stock_js_1.PUMP}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...MANAGER.headers, origin: url.origin },
                body: new URLSearchParams(form),
            });
            return { status: answer.status, html: await answer.text() };
        };
        const confirmed = async () => {
            const { asked, done } = await (0, engine_press_js_1.pressOnPage)(change, (0, engine_press_js_1.placedButton)('changeLink', proof_hire_stock_js_1.PUMP, 'detail'), { link: `${proof_world_js_1.N}relation.${proof_hire_stock_js_1.PUMP}_kept_at`, to: yard });
            if (done !== asked) {
                strict_1.default.equal(asked.status, 200, asked.html);
                strict_1.default.match(asked.html, /<td><a [^>]*>MAIN[^<]*<\/a><\/td><td><a [^>]*>YARD2/u);
                strict_1.default.match(asked.html, /No stock moves/u);
            }
            return done;
        };
        const early = await confirmed();
        strict_1.default.equal(early.status, 422);
        // Six pumps are written down here for three pieces, so what stops it is
        // that no piece stands in the second yard.
        strict_1.default.match(early.html, /No stock of it stands free at the new place/u);
        strict_1.default.match(await text(proof_hire_stock_js_1.PUMP, big), /Kept at MAIN/u);
        await (0, count_books_world_js_1.openStockDifferences)(w.pool, true, 'stockTransfers');
        const move = (0, transfer_books_js_1.transfers)({ world: w.world, ns: proof_world_js_1.N });
        await now();
        const step = await move([{ item: y.item, from: s.main, to: yard }]);
        await s.press('inventory_transaction_post', {
            recordId: step.recordId,
            expectedRevision: step.expectedRevision,
        });
        strict_1.default.deepEqual([await s.at(y.item, yard), await s.at(y.item, s.main)], [1, 2]);
        strict_1.default.equal((await s.ledger())['1200'], worth, 'the stock account moved');
        strict_1.default.equal((await confirmed()).status, 200);
        strict_1.default.match(await text(proof_hire_stock_js_1.PUMP, big), /Kept at YARD2/u);
    });
}
