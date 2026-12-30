"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-491 (estimate 210 s)
/**
 * MOVE-IN-1 on PostgreSQL, through the pages: what customers still owe and what
 * is still owed to suppliers comes over from the old system, once. The figures
 * are the brief's: 1,200.00 and 300.00 owed by customers, 450.00 to a supplier.
 * IMPORT-BOOKS-1: the page is a saved design of “Records from a file”; what it
 * promised before is asked of the block here.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const move_in_world_js_1 = require("../helpers/move-in-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('open bills of customers and suppliers come over at the start day, once', { timeout: 900_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('opening-bills', async ({ connection, pool }) => {
    const w = await (0, move_in_world_js_1.moveInWorld)(connection, pool, 'opening-bills');
    try {
        const aspen = await w.party('C-01', 'Aspen');
        const birch = await w.party('C-02', 'Birch & Co');
        await w.party('S-01', 'Cedar Supply');
        await w.party('S-02', 'Dogwood');
        const HEAD = [
            'Customer',
            'Number',
            'Date',
            'Due date',
            'Amount left',
        ];
        const TWO = [
            HEAD,
            ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1,200.00'],
            ['birch  & co', 'INV-82', '2026-01-10', '', '300'],
        ];
        await t.test('before the books start the page says so', async () => {
            const list = await w.list(move_in_world_js_1.INVOICE);
            strict_1.default.match(list.text, /Open bills at the start day/u);
            const page = await w.open(move_in_world_js_1.INVOICE);
            strict_1.default.equal(page.status, 200, page.text.slice(-600));
            strict_1.default.match(page.text, /books of this company have not started/u);
            const pressed = await w.read(move_in_world_js_1.INVOICE, TWO);
            strict_1.default.match(pressed.text, /have not started/u);
        });
        await w.books();
        await t.test('every row that cannot be read is named', async () => {
            const said = async (row, words) => {
                const page = await w.read(move_in_world_js_1.INVOICE, [HEAD, row]);
                strict_1.default.match(page.text, words);
                strict_1.default.match(page.text, /Nothing to add/u);
                strict_1.default.doesNotMatch(page.html, /confirmToken/u);
            };
            const good = ['Aspen', 'X-1', '2025-11-20', '', '5.00'];
            const but = (at, value) => good.map((v, i) => (i === at ? value : v));
            await said(but(0, 'Asp'), /No Customer called "Asp" was found/u);
            await said(but(1, ''), /Number Without it nobody can tell/u);
            await said(but(2, '03/04/2025'), /not clear whether the day/u);
            await said(but(2, '2025-02-30'), /“?"?2025-02-30"? is not a date/u);
            await said(but(2, '2026-01-15'), /on or after the day the books start/u);
            await said(but(3, '2025-11-01'), /due on 2025-11-01, before its own/u);
            await said(but(4, '1.200'), /comma or the point/u);
            await said(but(4, '0.00'), /has to be more than nothing/u);
            await said(but(4, '-5.00'), /has to be more than nothing/u);
            await said(but(4, 'USD 5'), /The file says USD here/u);
            const twice = await w.read(move_in_world_js_1.INVOICE, [HEAD, good, good]);
            strict_1.default.match(twice.text, /3 .*The same Number as row 2/u);
            const four = await w.read(move_in_world_js_1.INVOICE, [good.slice(0, 4)]);
            strict_1.default.match(four.text, /Pasted line 1 has 4 columns, not 5/u);
            strict_1.default.deepEqual(await w.net(), {});
        });
        await t.test('a sum that is not the old total enters nothing', async () => {
            const page = await w.read(move_in_world_js_1.INVOICE, TWO, '1,600.00');
            strict_1.default.doesNotMatch(page.html, /confirmToken/u, 'a sum that is not the old total passed');
            strict_1.default.match(page.text, /add up to 1,500\.00 CAD, and the total you typed is 1,600\.00 CAD: 100\.00 CAD is missing\. Nothing is saved/u);
            strict_1.default.deepEqual(await w.net(), {});
        });
        const review = await w.read(move_in_world_js_1.INVOICE, TWO, '1,500.00');
        let first;
        await t.test('read, then confirmed: two open invoices', async () => {
            strict_1.default.equal(review.status, 200, review.text.slice(0, 900));
            strict_1.default.match(review.text, /rows add up to 1,500\.00 CAD, the total of Amount left you typed/u);
            strict_1.default.match(review.text, /onto what customers owe, against opening balances: CAD 1,500\.00/u);
            strict_1.default.match(review.text, /one entry on 2026-01-14/u);
            strict_1.default.match(review.text, /Tax inside an open one is not worked out/u);
            strict_1.default.deepEqual(await w.net(), {}, 'reading alone booked something');
            const done = await w.confirm(move_in_world_js_1.INVOICE, review);
            first = done;
            strict_1.default.equal(done.status, 200, done.text.slice(0, 1200));
            strict_1.default.match(done.text, /Added 2 records/u);
            strict_1.default.deepEqual(await w.net(), { 1100: 150000, 3900: -150000 });
            const { rows } = await pool.query(`SELECT entry_kind||' '||reason_code||' '||accounting_date AS e FROM platform.ledger_entries WHERE company_id=$1`, [agent_world_js_1.COMPANY]);
            strict_1.default.deepEqual(rows.map((r) => r.e), Array(2).fill('opening openItem.carryIn 2026-01-14'));
            strict_1.default.match(done.text, /On 2026-01-14, CAD 1,500\.00 is owed by customers in all, and the receivable account holds the same/u);
        });
        await t.test('sent again, and typed again: nothing new', async () => {
            const again = await w.confirm(move_in_world_js_1.INVOICE, review);
            strict_1.default.equal(again.status, 409, again.text.slice(0, 1200));
            strict_1.default.match(again.text, /Already added.*: 2 records/u);
            // The whole list again, under its headings and without them: every
            // row is there, and the total still ties.
            for (const rows of [TWO, TWO.slice(1)]) {
                const same = await w.read(move_in_world_js_1.INVOICE, rows, '1,500.00');
                strict_1.default.match(same.text, /Nothing to add/u);
                strict_1.default.match(same.text, /not added again 2 \(rows 2, 3\)/u);
                strict_1.default.doesNotMatch(same.html, /confirmToken/u);
            }
            const other = await w.read(move_in_world_js_1.INVOICE, [
                ['Birch & Co', 'inv-71 ', '2025-11-20', '', '1200'],
            ]);
            strict_1.default.match(other.text, /this Number is there, and its Customer is another one/u);
            strict_1.default.doesNotMatch(other.html, /confirmToken/u, 'a number that is there passed');
            strict_1.default.deepEqual(await w.net(), { 1100: 150000, 3900: -150000 });
        });
        await t.test('the same amounts in another currency are said, not dropped', async () => {
            const page = await w.read(move_in_world_js_1.INVOICE, TWO, '1,500.00', undefined, {
                [`currency:${move_in_world_js_1.LEFT}`]: 'USD',
            });
            strict_1.default.match(page.text, /A record with this Number is there, and its currency is CAD, not USD/u);
            strict_1.default.match(page.text, /not added again 0/u);
            strict_1.default.doesNotMatch(page.html, /confirmToken/u);
            strict_1.default.deepEqual(await w.net(), { 1100: 150000, 3900: -150000 });
        });
        await t.test('two people at one moment: one of them is told', async () => {
            const row = [['Aspen', 'INV-90', '2026-01-02', '', '40.00']];
            const [one, two] = [
                await w.read(move_in_world_js_1.INVOICE, row),
                await w.read(move_in_world_js_1.INVOICE, row),
            ];
            const answers = await Promise.all([
                w.confirm(move_in_world_js_1.INVOICE, one),
                w.confirm(move_in_world_js_1.INVOICE, two),
            ]);
            strict_1.default.equal(answers.filter((a) => /Added 1 record/u.test(a.text)).length, 1, answers.map((a) => a.text.slice(0, 400)).join('\n'));
            strict_1.default.equal((await w.net())['1100'], 154000);
        });
        await t.test('one form pressed twice at one moment', async () => {
            const form = await w.read(move_in_world_js_1.INVOICE, [
                ['Aspen', 'INV-93', '2026-01-02', '', '25.00'],
                ['Aspen', 'INV-94', '2026-01-02', '', '35.00'],
            ]);
            const before = (await w.net())['1100'];
            const answers = await Promise.all([
                w.confirm(move_in_world_js_1.INVOICE, form),
                w.confirm(move_in_world_js_1.INVOICE, form),
            ]);
            const said = answers.map((a) => a.text.slice(0, 500)).join('\n');
            strict_1.default.equal((await w.net())['1100'], before + 6000, said);
            // Whoever comes second is never told that nothing went in.
            for (const { text } of answers) {
                strict_1.default.match(text, /Added 2 records|Already added|in already/u);
                strict_1.default.doesNotMatch(text, /nothing was added|Nothing has been/u, said);
            }
            for (const number of ['INV-93', 'INV-94']) {
                const { rows } = await pool.query('SELECT record_id AS "recordId" FROM platform.open_item_carry_ins WHERE legacy_number=$1', [number]);
                strict_1.default.equal(rows.length, 1, number);
                await w.world.invoke(`${move_in_world_js_1.INVOICE}_action_void`, {
                    recordId: rows[0].recordId,
                    expectedRevision: (await w.world.read(move_in_world_js_1.INVOICE, rows[0].recordId)).revision,
                    arguments: {},
                });
            }
            strict_1.default.equal((await w.net())['1100'], before);
        });
        await t.test('nothing is booked that nobody read', async () => {
            const page = await w.read(move_in_world_js_1.INVOICE, [
                ['Aspen', 'INV-91', '2026-01-02', '', '10.00'],
            ]);
            const changed = await w.confirm(move_in_world_js_1.INVOICE, page, {
                artifact: Buffer.from(Buffer.from((0, move_in_world_js_1.formOf)(page.html).artifact, 'base64')
                    .toString()
                    .replace('10.00', '10000.00')).toString('base64'),
            });
            strict_1.default.equal(changed.status, 409, 'booked without a yes to it');
            const without = await w.confirm(move_in_world_js_1.INVOICE, page, {
                confirmToken: '',
            });
            strict_1.default.equal(without.status, 404, 'booked without a yes to it');
            strict_1.default.equal((await w.net())['1100'], 154000);
        });
        await t.test('a wrong one is voided and its number is free', async () => {
            const { rows } = await pool.query("SELECT record_id AS id FROM platform.open_item_carry_ins WHERE legacy_number='INV-90'");
            const recordId = rows[0].id;
            const { revision } = await w.world.read(move_in_world_js_1.INVOICE, recordId);
            const before = (await w.net())['1100'];
            const voided = await w.world.invoke(`${move_in_world_js_1.INVOICE}_action_void`, {
                recordId,
                expectedRevision: revision,
                arguments: {},
            });
            strict_1.default.equal(voided.outcome, 'succeeded');
            strict_1.default.deepEqual(await w.net(), {
                1100: before - 4000,
                3900: 4000 - before,
            });
            const page = await w.read(move_in_world_js_1.INVOICE, [
                ['Aspen', 'INV-90', '2026-01-02', '', '45.00'],
            ]);
            strict_1.default.equal(page.status, 200, page.text.slice(0, 900));
            const { status, text } = await w.confirm(move_in_world_js_1.INVOICE, page);
            strict_1.default.equal(status, 200);
            strict_1.default.equal((await w.net())['1100'], before + 500);
            // The voided one ends on the day the books drop it, not today.
            strict_1.default.match(text, /is owed by customers in all, and the receivable account holds the same/u, 'the page and the books differ after a void');
        });
        await t.test('no workflow is told it became Open', async () => {
            const { rows } = await pool.query(`SELECT DISTINCT to_state AS to FROM platform.record_creation_occurrences
                WHERE kind='transitioned' AND record_type=$1`, [`${move_in_world_js_1.NS}entity.${move_in_world_js_1.INVOICE}`]);
            strict_1.default.deepEqual(rows.map((r) => r.to.split('_').at(-1)), ['void'], 'an old bill started what waits for Open');
        });
        await t.test('one number, whatever its spaces', async () => {
            const row = (number) => [
                'Aspen',
                number,
                '2025-11-01',
                '',
                '5',
            ];
            const both = await w.read(move_in_world_js_1.INVOICE, [
                row('SP 71'),
                row('sp\u00a0 71'),
            ]);
            strict_1.default.match(both.text, /3 .*The same Number as row 2/u);
            const before = (await w.net())['1100'];
            const first = await w.read(move_in_world_js_1.INVOICE, [row('SP\u00a0\u00a071')]);
            strict_1.default.equal((await w.confirm(move_in_world_js_1.INVOICE, first)).status, 200);
            for (const again of ['SP 71', 'SP  71', 'sp\u00a071']) {
                const page = await w.read(move_in_world_js_1.INVOICE, [row(again)]);
                strict_1.default.doesNotMatch(page.html, /confirmToken/u, 'one bill came in twice');
            }
            // The action itself cleans it too, whoever calls it.
            const carry = async (number) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await w.world.invoke(`${move_in_world_js_1.INVOICE}_create`, {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [`${move_in_world_js_1.NS}field.${move_in_world_js_1.INVOICE}_currency`]: 'CAD',
                        [`${move_in_world_js_1.NS}field.${move_in_world_js_1.INVOICE}_document_date`]: '2025-11-01',
                    },
                    relations: { [`${move_in_world_js_1.NS}relation.${move_in_world_js_1.INVOICE}_customer`]: aspen },
                });
                return w.world.invoke(`${move_in_world_js_1.INVOICE}_action_carry_in`, {
                    recordId,
                    expectedRevision: 1,
                    arguments: { mode: 'create', number, outstanding: '5.00' },
                });
            };
            await strict_1.default.rejects(carry('SP\u00a0 71'), /legacyNumberTaken/u);
            const { rows } = await pool.query("SELECT FROM platform.open_item_carry_ins WHERE legacy_number='SP 71'");
            strict_1.default.equal(rows.length, 1);
            strict_1.default.equal((await w.net())['1100'], before + 500);
        });
        await t.test('stopped halfway: what is in, what is not', async () => {
            const rows = ['T-1', 'T-2', 'T-3'].map((number) => [
                'Birch & Co',
                number,
                '2025-11-01',
                '',
                '10',
            ]);
            const before = (await w.net())['1100'];
            // Somebody uses the second number between the check and the press:
            // all rows are tried again first, so not even the first goes in.
            const early = await w.read(move_in_world_js_1.INVOICE, rows, '30');
            const taken = await w.read(move_in_world_js_1.INVOICE, [
                ['Aspen', 'T-2', '2025-10-01', '', '7'],
            ]);
            const other = await w.confirm(move_in_world_js_1.INVOICE, taken);
            strict_1.default.equal(other.status, 200, other.text.slice(0, 600));
            const late = await w.confirm(move_in_world_js_1.INVOICE, early);
            strict_1.default.equal(late.status, 409, late.text.slice(0, 600));
            strict_1.default.equal((await w.net())['1100'], before + 700, 'a part of the list went in');
            strict_1.default.match((await w.takeBack(move_in_world_js_1.INVOICE, other)).text, /Taken back: 1 record undone/u);
            strict_1.default.equal((await w.net())['1100'], before);
            // Refused after that, at the very write of the second.
            await pool.query(`CREATE FUNCTION public.no_second() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                 IF NEW.legacy_number='T-2' AND EXISTS (SELECT FROM platform.record_writer_attempts
                     WHERE transaction_id=pg_current_xact_id() AND mode='commit')
                   THEN RAISE EXCEPTION 'openItemCarryIn.legacyNumberTaken'; END IF;
                 RETURN NEW; END $$`);
            await pool.query('CREATE TRIGGER no_second BEFORE INSERT ON platform.open_item_carry_ins FOR EACH ROW EXECUTE FUNCTION public.no_second()');
            const partly = await w.confirm(move_in_world_js_1.INVOICE, await w.read(move_in_world_js_1.INVOICE, rows, '30'));
            await pool.query('DROP TRIGGER no_second ON platform.open_item_carry_ins');
            strict_1.default.match(partly.text, /It stopped at row 3/u, partly.text);
            strict_1.default.match(partly.text, /1 record is in\. Not in: row 3, 4/u);
            strict_1.default.match(partly.text, /10\.00 CAD is in, 20\.00 CAD is not/u);
            strict_1.default.doesNotMatch(partly.text, /you typed/u);
            strict_1.default.equal((await w.net())['1100'], before + 1000);
            // A fault is no refusal: whether that row went in is not known, and
            // the same list says it afterwards.
            await pool.query(`CREATE FUNCTION public.lost() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                 IF NEW.legacy_number='T-2' AND EXISTS (SELECT FROM platform.record_writer_attempts
                     WHERE transaction_id=pg_current_xact_id() AND mode='commit')
                   THEN RAISE EXCEPTION 'terminating' USING ERRCODE='57P01'; END IF;
                 RETURN NEW; END $$`);
            await pool.query('CREATE TRIGGER lost BEFORE INSERT ON platform.open_item_carry_ins FOR EACH ROW EXECUTE FUNCTION public.lost()');
            const unknown = await w.confirm(move_in_world_js_1.INVOICE, await w.read(move_in_world_js_1.INVOICE, rows, '30'));
            await pool.query('DROP TRIGGER lost ON platform.open_item_carry_ins');
            strict_1.default.match(unknown.text, /It stopped at row 3: Whether it was brought in is not known.*Not in: row 4\./u, unknown.text);
            strict_1.default.equal((await w.net())['1100'], before + 1000);
            // The same list again brings the rest, under the same total.
            const rest = await w.read(move_in_world_js_1.INVOICE, rows, '30');
            strict_1.default.match(rest.text, /not added again 1 \(rows 2\)/u);
            const done = await w.confirm(move_in_world_js_1.INVOICE, rest);
            strict_1.default.match(done.text, /Added 2 records/u);
            strict_1.default.equal((await w.net())['1100'], before + 3000);
        });
        await t.test('two of one name, a hundred between', async () => {
            const low = '00000000-0000-4000-8000-000000000001';
            const high = 'ffffffff-ffff-4fff-bfff-ffffffffffff';
            await w.party('E-0', 'Elm Yard', low);
            for (let at = 0; at < 120; at += 1)
                await w.party(`E-${String(at + 1)}`, `Elm Yard ${String(at + 1)}`);
            await w.party('E-Z', 'Elm Yard', high);
            // Two spaces: only the walk of the whole list finds the name.
            const page = await w.read(move_in_world_js_1.INVOICE, [
                ['Elm  Yard', 'E-1', '2025-11-01', '', '1'],
            ]);
            strict_1.default.doesNotMatch(page.html, /confirmToken/u, 'the second of the name was missed');
            strict_1.default.match(page.text, /More than one Customer is called "Elm {1,2}Yard"/u);
        });
        await t.test('fifty at one press, and no other door', async () => {
            const long = 'Long & Winding Name of a Customer, Ltd. '.repeat(2);
            await w.party('L-01', long.trim());
            const page = await w.read(move_in_world_js_1.INVOICE, Array.from({ length: 50 }, (_, at) => [
                long.trim(),
                `OLD ${'0123 5678 '.repeat(4)}${String(at)}`,
                '2025-10-01',
                '2025-10-31',
                '0.01',
            ]), '0.50');
            strict_1.default.equal(page.status, 200, page.text.slice(0, 900));
            const before = (await w.net())['1100'];
            const began = performance.now();
            const done = await w.confirm(move_in_world_js_1.INVOICE, page);
            t.diagnostic(`50 rows tried again and written in ${String(Math.round(performance.now() - began))} ms`);
            strict_1.default.match(done.text, /Added 50 records/u);
            const more = await w.read(move_in_world_js_1.INVOICE, Array.from({ length: 51 }, (_, at) => [
                'Aspen',
                `M-${String(at)}`,
                '2025-10-01',
                '',
                '1.00',
            ]));
            strict_1.default.match(more.text, /more than 50 rows/u);
            strict_1.default.equal((await w.net())['1100'], before + 50);
            // A draft has its Issue; the way in for old bills is the page only.
            const recordId = (0, node_crypto_1.randomUUID)();
            await w.world.invoke(`${move_in_world_js_1.INVOICE}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [`${move_in_world_js_1.NS}field.${move_in_world_js_1.INVOICE}_currency`]: 'CAD' },
                relations: { [`${move_in_world_js_1.NS}relation.${move_in_world_js_1.INVOICE}_customer`]: aspen },
            });
            const draft = await w.record(move_in_world_js_1.INVOICE, recordId);
            strict_1.default.equal(draft.status, 200, draft.text.slice(0, 400));
            strict_1.default.match(draft.text, /Issue/u);
            strict_1.default.doesNotMatch(draft.text, /Carry in/u);
        });
        await t.test('suppliers: the other way round, a number for each', async () => {
            const page = await w.read(move_in_world_js_1.BILL, [
                [
                    'Cedar Supply',
                    '1001',
                    '2025-12-01',
                    '2026-01-30',
                    '450.00',
                ],
                ['Dogwood', '1001', '2025-12-05', '', '20'],
            ], '470');
            strict_1.default.equal(page.status, 200, page.text.slice(0, 900));
            const owed = (await w.net())['1100'];
            const done = await w.confirm(move_in_world_js_1.BILL, page);
            strict_1.default.equal(done.status, 200, done.text.slice(0, 1200));
            strict_1.default.match(done.text, /CAD 470\.00 is owed to suppliers in all, and the payable account holds the same/u);
            strict_1.default.deepEqual(await w.net(), {
                1100: owed,
                2000: -47000,
                3900: 47000 - owed,
            });
        });
        await t.test('paid, the payment taken off, then voided', async () => {
            const books = async () => (await w.net())['1100'];
            const before = await books();
            const page = await w.read(move_in_world_js_1.INVOICE, [
                ['Birch & Co', 'P-1', '2025-11-01', '', '20'],
            ]);
            strict_1.default.match(page.text, /a workflow that starts when/u);
            strict_1.default.equal((await w.confirm(move_in_world_js_1.INVOICE, page)).status, 200);
            const bill = (await pool.query("SELECT record_id AS id FROM platform.open_item_carry_ins WHERE legacy_number='P-1'")).rows[0].id;
            const PAID = 'custom_customer_payments';
            const { recordId: payment } = await w.world.create(PAID, {
                name: 'Paid',
                currency: 'CAD',
                document_date: '2026-02-01',
                amount: '8',
            }, { customer: birch });
            const revision = async (local, id) => (await w.world.read(local, id)).revision;
            const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, w.world, `${PAID}_action_issue`, payment);
            await w.world.invoke(`${PAID}_action_issue`, {
                recordId: payment,
                expectedRevision: await revision(PAID, payment),
                arguments: { total: '8.00', postingDigest },
            });
            const applicationId = (0, node_crypto_1.randomUUID)();
            await w.world.invoke('custom_customer_payment_uses_create', {
                recordId: payment,
                expectedRevision: await revision(PAID, payment),
                arguments: {
                    lines: [{ applicationId, target: bill, amount: '8.00' }],
                },
            });
            const voided = async () => w.world.invoke(`${move_in_world_js_1.INVOICE}_action_void`, {
                recordId: bill,
                expectedRevision: await revision(move_in_world_js_1.INVOICE, bill),
                arguments: {},
            });
            await strict_1.default.rejects(voided());
            await w.world.invoke('custom_customer_payment_uses_archive', {
                recordId: payment,
                expectedRevision: await revision(PAID, payment),
                arguments: { applicationIds: [applicationId] },
            });
            strict_1.default.equal((await voided()).outcome, 'succeeded');
            // Only the payment is left, in the books and on the pages.
            strict_1.default.equal(await books(), before - 800);
            const agrees = /is owed by customers in all, and the receivable account holds the same/u;
            strict_1.default.match((await w.open(move_in_world_js_1.INVOICE)).text, agrees);
            strict_1.default.match((await w.owed()).text, /this total equals the ledger’s receivable account/u);
        });
        await t.test('who may not issue it sees nothing of it', async () => {
            await w.withoutIssue(move_in_world_js_1.INVOICE, async () => {
                const list = await w.list(move_in_world_js_1.INVOICE);
                strict_1.default.doesNotMatch(list.text, /Open bills at the start day/u);
                const page = await w.open(move_in_world_js_1.INVOICE);
                strict_1.default.equal(page.status, 404);
                strict_1.default.doesNotMatch(page.text, /INV-71/u);
            });
            await w.without(`${move_in_world_js_1.NS}permission.party_read`, async () => {
                const page = await w.read(move_in_world_js_1.INVOICE, [
                    ['Aspen', 'N-1', '2025-11-01', '', '5'],
                ]);
                strict_1.default.match(page.text, /was found that you may open/u);
            });
        });
        await t.test('a list taken back is voided, not archived', async () => {
            const before = await w.net();
            // It takes the right to void one, asked of the step that ran.
            await w.withoutIssue(move_in_world_js_1.INVOICE, async () => {
                const refused = await w.takeBack(move_in_world_js_1.INVOICE, first);
                strict_1.default.equal(refused.status, 404, 'undone without the right');
            }, 'void');
            strict_1.default.deepEqual(await w.net(), before);
            const back = await w.takeBack(move_in_world_js_1.INVOICE, first);
            strict_1.default.match(back.text, /Taken back: 2 records undone/u);
            strict_1.default.equal((await w.net())['1100'], before['1100'] - 150000, 'the books keep what was taken back');
            const again = await w.takeBack(move_in_world_js_1.INVOICE, first);
            strict_1.default.match(again.text, /2 records had been undone before/u);
            const anew = await w.read(move_in_world_js_1.INVOICE, TWO, '1,500.00');
            strict_1.default.match(anew.text, /Bring in: 2 rows/u, anew.text);
        });
        await t.test('another company has none of it', async () => {
            const second = (0, node_crypto_1.randomUUID)();
            await w.world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [`${move_in_world_js_1.NS}field.legal_entity_name`]: 'Second company',
                    [`${move_in_world_js_1.NS}field.legal_entity_code`]: 'MI2',
                    [`${move_in_world_js_1.NS}field.legal_entity_is_default`]: false,
                    [`${move_in_world_js_1.NS}field.legal_entity_status`]: `${move_in_world_js_1.NS}option.legal_entity_status_active`,
                },
            });
            await w.books(second);
            const page = await w.open(move_in_world_js_1.INVOICE, undefined, second);
            strict_1.default.equal(page.status, 200, page.text.slice(0, 600));
            strict_1.default.doesNotMatch(page.text, /Brought in|INV-71/u);
            strict_1.default.deepEqual(await w.net(second), {});
        });
    }
    finally {
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
