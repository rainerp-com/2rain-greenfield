"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-289 (estimate 110 s)
/**
 * BOOKS-MONTH-1, part 1 on PostgreSQL: rent of 2,000.00 on the first of each
 * month. A draft for each month whose day has come, once; a change and a stop
 * from a month on; a closed month named and not made; and nobody else's books.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_js_1 = require("../../apps/web/src/monthly-books.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const repeat_months_js_1 = require("../helpers/repeat-months.js");
const month = (n) => (0, monthly_books_world_js_1.firstOf)(n).slice(0, 7);
const RENT = [
    ['6000', 'D', '2000'],
    ['1010', 'C', '2000'],
];
(0, node_test_1.default)('BOOKS-MONTH-1: a journal that repeats is made once for each month, and only when its day has come', { timeout: 900_000 }, async (t) => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('repeating-journals', (0, repeat_months_js_1.repeatsWithList)(), async (w) => {
        const months = (0, repeat_months_js_1.repeatMonthsOf)(w);
        const page = w.listUrl('bookkeeping_draft', { books: 'repeat' });
        const rent = await w.journal((0, monthly_books_world_js_1.firstOf)(-4), 'Rent', RENT);
        const setUp = w.listUrl('bookkeeping_draft', {
            books: 'repeat',
            journal: rent,
        });
        const days = async (memo = 'Rent') => (await w.drafts(memo)).map((d) => [d.day, d.state, ...d.lines]);
        const typedRent = [(0, monthly_books_world_js_1.firstOf)(-4), 'draft', '6000 D 2000', '1010 C 2000'];
        const draft = (n, amount = '2000') => [
            (0, monthly_books_world_js_1.firstOf)(n),
            'draft',
            `6000 D ${amount}`,
            `1010 C ${amount}`,
        ];
        let repeatId = '';
        await t.test('it is set up from a journal, in words', async () => {
            const list = await w.visit(w.listUrl('bookkeeping_draft'));
            strict_1.default.match(list.text, /Journals that repeat/u);
            const record = await w.visit(w.recordUrl('bookkeeping_draft', rent));
            strict_1.default.match(record.text, /Repeat this journal/u);
            const form = await w.visit(setUp);
            strict_1.default.equal(form.status, 200, form.text.slice(0, 400));
            strict_1.default.equal(form.fields.repeatFrom, month(-3));
            strict_1.default.equal(form.fields.repeatDay, '1');
            // Debit and credit must stay the same.
            const uneven = await w.visit(setUp, {
                ...form.fields,
                repeatUntil: month(6),
                repeatAmount_0: '2000.01',
                booksStep: 'setUp',
            });
            strict_1.default.equal(uneven.status, 422);
            strict_1.default.match(uneven.text, /CAD 2,000\.01 against CAD 2,000\.00/u);
            const done = await w.visit(setUp, {
                ...form.fields,
                repeatUntil: month(6),
                booksStep: 'setUp',
            });
            strict_1.default.equal(done.status, 200, done.text.slice(0, 600));
            strict_1.default.match(done.text, /on day 1 of each month: CAD 2,000\.00\./u);
            strict_1.default.match(done.text, new RegExp(`Next on ${(0, monthly_books_world_js_1.firstOf)(1)}`, 'u'));
            repeatId = form.fields.repeatKey;
            // The same form sent twice is one set-up.
            await w.visit(setUp, {
                ...form.fields,
                repeatUntil: month(6),
                booksStep: 'setUp',
            });
            const { rows } = await w.pool.query('SELECT version FROM platform.ledger_journal_repeats');
            strict_1.default.equal(rows.length, 1);
            // Looking makes nothing.
            strict_1.default.deepEqual(await days(), [typedRent]);
        });
        await t.test('a closed month is named and not made; the others are, once, by two people at one moment', async () => {
            await w.closeThrough(new Date(Date.parse((0, monthly_books_world_js_1.firstOf)(-2)) - 86_400_000)
                .toISOString()
                .slice(0, 10));
            const before = await w.visit(page);
            const [closed, ...others] = await months('Not possible now');
            strict_1.default.deepEqual([closed?.name, closed?.amount, closed?.state, others.length], ['Rent', '2,000.00 CAD', 'Its month is closed', 0]);
            strict_1.default.match(closed.note, /^The books are closed through/u);
            strict_1.default.equal((await months('Ready now')).length, 3);
            const due = Object.keys(before.fields)
                .filter((name) => name.startsWith('month_'))
                .sort();
            strict_1.default.deepEqual(due, [-2, -1, 0].map((n) => `month_${repeatId}_${(0, monthly_books_world_js_1.firstOf)(n)}`));
            const press = { ...before.fields, booksStep: 'make' };
            const both = await Promise.all([
                w.visit(page, press),
                w.visit(page, press),
            ]);
            const said = both.map((p) => p.text).join(' ');
            strict_1.default.equal([...said.matchAll(/: the draft is made\./gu)].length, 3);
            strict_1.default.equal([...said.matchAll(/this month was made before\./gu)].length, 3, 'the second person was not told of the first one’s drafts');
            strict_1.default.deepEqual(await days(), [
                typedRent,
                draft(-2),
                draft(-1),
                draft(0),
            ]);
            // Pressed again by hand with a month that is closed or still to come.
            for (const [n, why] of [
                [-3, /is closed: the books are closed through/u],
                [1, /Its day has not come yet/u],
            ]) {
                const refused = await w.visit(page, {
                    [`month_${repeatId}_${(0, monthly_books_world_js_1.firstOf)(n)}`]: '1',
                    booksStep: 'make',
                });
                strict_1.default.equal(refused.status, 422, n < 0
                    ? 'a closed month was made'
                    : 'a month still to come was made');
                strict_1.default.match(refused.text, why);
            }
            strict_1.default.equal((await days()).length, 4, 'a refused month left a draft');
        });
        await t.test('without one list, each in turn, no other month', async () => {
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.pool,
                gateway: w.app.runtime.queryGateway,
                run: (work) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
            });
            strict_1.default.deepEqual(asked, ['northstar.repeats:source.months']);
        });
        await t.test('a reopened month stands ready again', async () => {
            await w.closeThrough(null);
            const again = await w.visit(page);
            strict_1.default.ok(`month_${repeatId}_${(0, monthly_books_world_js_1.firstOf)(-3)}` in again.fields, 'a reopened month does not stand ready');
            await w.visit(page, { ...again.fields, booksStep: 'make' });
            strict_1.default.deepEqual((await days()).slice(0, 2), [typedRent, draft(-3)]);
            strict_1.default.match((await w.visit(page)).text, /No month is due/u);
        });
        await t.test('a draft of it is posted by a person like any other', async () => {
            const [made] = (await w.drafts('Rent')).filter((d) => d.day === (0, monthly_books_world_js_1.firstOf)(0));
            const ready = await w.world.invoke('bookkeeping_draft_ready', {
                recordId: made.id,
                expectedRevision: 1,
            });
            strict_1.default.equal(ready.outcome, 'succeeded', JSON.stringify(ready));
            strict_1.default.equal((await w.drafts('Rent')).find((d) => d.id === made.id).state, 'ready');
            const { rows } = await w.pool.query('SELECT 1 FROM platform.ledger_entries');
            strict_1.default.equal(rows.length, 0, 'something was posted without a yes');
        });
        const phone = await w.journal((0, monthly_books_world_js_1.firstOf)(-3), 'Phone', [
            ['6000', 'D', '80'],
            ['1010', 'C', '80'],
        ]);
        await t.test('change and stop count from a month on', async () => {
            const at = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                journal: phone,
            });
            const form = await w.visit(at);
            const id = form.fields.repeatKey;
            await w.visit(at, {
                ...form.fields,
                repeatFrom: month(-3),
                repeatUntil: month(9),
                booksStep: 'setUp',
            });
            const change = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                change: id,
            });
            // The first month is made; a change may not speak for it any more.
            await w.visit(page, {
                [`month_${id}_${(0, monthly_books_world_js_1.firstOf)(-3)}`]: '1',
                booksStep: 'make',
            });
            const opened = await w.visit(change);
            strict_1.default.equal(opened.fields.repeatFrom, month(-2));
            const dearer = {
                ...opened.fields,
                repeatAmount_0: '95.50',
                repeatAmount_1: '95.50',
                booksStep: 'change',
            };
            const late = await w.visit(change, {
                ...dearer,
                repeatFrom: month(-3),
            });
            strict_1.default.equal(late.status, 422, 'a month that is made was changed');
            strict_1.default.match(late.text, /is made already, and what was made stays/u);
            const changed = await w.visit(change, {
                ...dearer,
                repeatFrom: month(-1),
            });
            strict_1.default.match(changed.text, /Changed from .*: CAD 95\.50\./u);
            // Somebody who still has the old page is told, and changes nothing.
            const old = await w.visit(change, {
                ...dearer,
                repeatFrom: month(0),
            });
            strict_1.default.equal(old.status, 422);
            strict_1.default.match(old.text, /Somebody changed it since you looked/u);
            // A press from before the change makes nothing with the old figures.
            const stale = await w.visit(page, {
                [`month_${id}_${(0, monthly_books_world_js_1.firstOf)(-1)}`]: '1',
                booksStep: 'make',
            });
            strict_1.default.match(stale.text, /Somebody changed it since you looked/u, 'a press made a month with figures nobody read');
            const stop = await w.visit(change, {
                repeatVersion: '2',
                stopFrom: month(0),
                booksStep: 'stop',
            });
            strict_1.default.match(stop.text, /Stopped from/u);
            const now = await w.visit(page);
            await w.visit(page, { ...now.fields, booksStep: 'make' });
            const lines = (amount) => [
                `6000 D ${amount}`,
                `1010 C ${amount}`,
            ];
            strict_1.default.deepEqual(await days('Phone'), [
                [(0, monthly_books_world_js_1.firstOf)(-3), 'draft', ...lines('80')],
                [(0, monthly_books_world_js_1.firstOf)(-3), 'draft', ...lines('80')],
                [(0, monthly_books_world_js_1.firstOf)(-2), 'draft', ...lines('80')],
                [(0, monthly_books_world_js_1.firstOf)(-1), 'draft', ...lines('95.5')],
            ]);
            strict_1.default.match((await w.visit(page)).text, /No month comes after these/u);
        });
        const lease = await w.journal((0, monthly_books_world_js_1.firstOf)(-1), 'Lease', RENT);
        const leaseAt = w.listUrl('bookkeeping_draft', {
            books: 'repeat',
            journal: lease,
        });
        let leaseId = '';
        await t.test('a change before a stop says month by month what it undoes, and waits for a second yes', async () => {
            const form = await w.visit(leaseAt);
            leaseId = form.fields.repeatKey;
            await w.visit(leaseAt, {
                ...form.fields,
                repeatFrom: month(1),
                repeatUntil: month(12),
                booksStep: 'setUp',
            });
            const change = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                change: leaseId,
            });
            const stopped = await w.visit(change, {
                repeatVersion: '1',
                stopFrom: month(6),
                booksStep: 'stop',
            });
            strict_1.default.match(stopped.text, new RegExp(`Stopped from ${(0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(6))} on`, 'u'));
            const opened = await w.visit(change);
            strict_1.default.equal(opened.fields.repeatUntil, month(5));
            const dearer = {
                ...opened.fields,
                repeatFrom: month(4),
                repeatAmount_0: '2100',
                repeatAmount_1: '2100',
                booksStep: 'change',
            };
            const versions = async () => Number((await w.pool.query('SELECT count(*) AS n FROM platform.ledger_journal_repeats WHERE repeat_id = $1', [leaseId])).rows[0].n);
            const asked = await w.visit(change, {
                ...dearer,
                repeatUntil: month(12),
            });
            strict_1.default.equal(asked.status, 422, 'a stop was undone without a word');
            strict_1.default.match(asked.text, /This change starts it again/u);
            strict_1.default.equal([
                ...asked.text.matchAll(/stopped as it is set up, CAD 2,100\.00/gu),
            ].length, 7);
            strict_1.default.equal(await versions(), 2, 'it was changed before the yes');
            // The last month the form opened with leaves the stop alone.
            const kept = await w.visit(change, dearer);
            strict_1.default.equal(kept.status, 200, kept.text.slice(0, 400));
            strict_1.default.match(kept.text, new RegExp(`Changed from ${(0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(4))} to ${(0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(5))}, on day 1 of each month: CAD 2,100\\.00\\. Stopped from ${(0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(6))} on`, 'u'), 'the page does not say what stands');
            // And the yes, given: it repeats again, and no stop is claimed.
            const again = await w.visit(change, {
                ...(await w.visit(change)).fields,
                repeatFrom: month(6),
                repeatUntil: month(12),
                booksStep: 'change',
            });
            strict_1.default.equal(again.status, 422);
            const yes = await w.visit(change, {
                ...again.fields,
                booksStep: 'change',
            });
            strict_1.default.equal(yes.status, 200, yes.text.slice(0, 400));
            const now = /<section aria-label="Lease">[\s\S]*?<\/section>/u.exec(yes.html)[0];
            strict_1.default.doesNotMatch(now, /Stopped/u);
            strict_1.default.match(now, new RegExp(`Changed from ${(0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(6))}`, 'u'));
        });
        await t.test('a change that starts in the month of an agreed increase asks too', async () => {
            const shop = await w.journal((0, monthly_books_world_js_1.firstOf)(-1), 'Shop', RENT);
            const at = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                journal: shop,
            });
            const form = await w.visit(at);
            await w.visit(at, {
                ...form.fields,
                repeatFrom: month(1),
                repeatUntil: month(12),
                booksStep: 'setUp',
            });
            const change = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                change: form.fields.repeatKey,
            });
            const agreed = await w.visit(change, {
                ...(await w.visit(change)).fields,
                repeatFrom: month(9),
                repeatAmount_0: '2200',
                repeatAmount_1: '2200',
                booksStep: 'change',
            });
            strict_1.default.equal(agreed.status, 200, agreed.text.slice(0, 400));
            const opened = await w.visit(change);
            strict_1.default.equal(opened.fields.repeatAmount_0, '2000');
            const asked = await w.visit(change, {
                ...opened.fields,
                repeatFrom: month(9),
                repeatDay: '5',
                booksStep: 'change',
            });
            strict_1.default.equal(asked.status, 422, 'an increase was lost in silence');
            strict_1.default.equal([
                ...asked.text.matchAll(/CAD 2,200\.00 on 1 \w+ \d{4} as it is set up, CAD 2,000\.00 on 5 /gu),
            ].length, 4);
            strict_1.default.match((await w.visit(change)).text, /CAD 2,200\.00/u);
            // Somebody else agrees on 2,300.00 from April, before this one's yes.
            const theirs = await w.visit(change, {
                ...opened.fields,
                repeatFrom: month(4),
                repeatAmount_0: '2300',
                repeatAmount_1: '2300',
                booksStep: 'change',
            });
            await w.visit(change, { ...theirs.fields, booksStep: 'change' });
            const late = await w.visit(change, {
                ...asked.fields,
                booksStep: 'change',
            });
            strict_1.default.equal(late.status, 422);
            strict_1.default.match(late.text, /Somebody changed it since you looked/u);
            // The form that comes back still holds 2,000.00: it asks again.
            const next = await w.visit(change, {
                ...late.fields,
                booksStep: 'change',
            });
            strict_1.default.equal(next.status, 422, 'what somebody else agreed was lost in silence');
            strict_1.default.equal([
                ...next.text.matchAll(/CAD 2,300\.00 on 1 [^,]* as it is set up/gu),
            ].length, 4);
        });
        await t.test('two people set the same journal up at one moment: the second is told', async () => {
            // Two calls of the database itself, with no page before them.
            const bare = await w.journal((0, monthly_books_world_js_1.firstOf)(-1), 'Bare', RENT);
            const put = () => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.app.runtime.repeatingJournals.put(view, agent_world_js_1.COMPANY, {
                repeatId: (0, node_crypto_1.randomUUID)(),
                expected: 0,
                source: bare,
                from: (0, monthly_books_world_js_1.firstOf)(1),
                until: (0, monthly_books_world_js_1.firstOf)(2),
                day: 1,
                journal: {
                    currency: 'CAD',
                    memo: 'Bare',
                    lines: [
                        { account: '6000', side: 'D', amount: '1' },
                        { account: '1010', side: 'C', amount: '1' },
                    ],
                },
            }));
            const calls = await Promise.allSettled([put(), put()]);
            const refused = calls.filter((c) => c.status === 'rejected');
            strict_1.default.equal(refused.length, 1, 'one journal was set up twice at one moment');
            strict_1.default.match(String(refused[0].reason), /ledger\.repeatTwice/u);
            const both = await w.journal((0, monthly_books_world_js_1.firstOf)(-1), 'Both', RENT);
            const at = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                journal: both,
            });
            const forms = [await w.visit(at), await w.visit(at)];
            const pages = await Promise.all(forms.map((form) => w.visit(at, {
                ...form.fields,
                repeatFrom: month(1),
                repeatUntil: month(2),
                booksStep: 'setUp',
            })));
            strict_1.default.deepEqual(pages.map((p) => p.status).sort(), [200, 422], 'one journal was set up twice at one moment');
            const told = pages.find((p) => p.status === 422);
            strict_1.default.match(told.text, /This journal is set up to repeat already/u);
            strict_1.default.match(told.text, /Yes, set up another one/u);
            strict_1.default.match(told.text, /Change or stop/u);
        });
        await t.test('one journal set up twice is named, and asks for its own yes', async () => {
            const form = await w.visit(leaseAt);
            strict_1.default.match(form.text, /This journal is set up to repeat already/u);
            const second = {
                ...form.fields,
                repeatFrom: month(1),
                repeatUntil: month(2),
                booksStep: 'setUp',
            };
            const asked = await w.visit(leaseAt, second);
            strict_1.default.equal(asked.status, 422, 'one journal repeats twice');
            strict_1.default.match(asked.text, /a second draft for each month/u);
            const count = async () => Number((await w.pool.query('SELECT count(*) AS n FROM platform.ledger_journal_repeats WHERE source_record_id = $1 AND version = 1', [lease])).rows[0].n);
            strict_1.default.equal(await count(), 1);
            await w.visit(leaseAt, { ...second, repeatTwice: 'yes' });
            strict_1.default.equal(await count(), 2);
            // A draft that a repeat made is the same journal.
            const [made] = (await w.drafts('Rent')).filter((d) => d.day === (0, monthly_books_world_js_1.firstOf)(-2));
            const from = await w.visit(w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                journal: made.id,
            }));
            strict_1.default.match(from.text, /This journal is set up to repeat already/u);
        });
        await t.test('months before the books start are named and do not stand ready', async () => {
            const old = await w.journal((0, monthly_books_world_js_1.firstOf)(-1), 'Old rent', RENT);
            const at = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                journal: old,
            });
            const form = await w.visit(at);
            await w.visit(at, {
                ...form.fields,
                repeatFrom: month(-40),
                repeatUntil: month(0),
                booksStep: 'setUp',
            });
            const shown = await w.visit(page);
            const early = (await months('Not possible now')).filter(({ name, state }) => name === 'Old rent' && state === 'Before the books start');
            strict_1.default.equal(early.length, 32);
            for (const { note } of early)
                strict_1.default.match(note, /^The books start on .*, so no journal is made/u);
            const ready = Object.keys(shown.fields).filter((name) => name.startsWith(`month_${form.fields.repeatKey}`));
            strict_1.default.equal(ready.length, 9);
        });
        await t.test('an archived draft is not made again, and the 31st is the last day of a shorter month', async () => {
            const [first] = (await w.drafts('Rent')).filter((d) => d.day === (0, monthly_books_world_js_1.firstOf)(-1));
            const lines = w.table(`${monthly_books_world_js_1.DRAFT}_line`);
            const { rows: held } = await w.pool.query(`SELECT record_id AS id FROM ${lines.name} WHERE ${lines.column(`${monthly_books_world_js_1.NS}:relation.bookkeeping_draft_line_draft`)} = $1`, [first.id]);
            for (const { id } of held)
                strict_1.default.equal((await w.world.invoke('bookkeeping_draft_line_archive', {
                    recordId: id,
                    expectedRevision: 1,
                })).outcome, 'succeeded');
            const gone = await w.world.invoke('bookkeeping_draft_archive', {
                recordId: first.id,
                expectedRevision: 1,
            });
            strict_1.default.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            strict_1.default.ok(!(`month_${repeatId}_${(0, monthly_books_world_js_1.firstOf)(-1)}` in
                (await w.visit(page)).fields), 'an archived draft stands ready again');
            const said = (await w.visit(page)).text;
            strict_1.default.match(said.slice(said.indexOf(' Rent From')), new RegExp(`Made: ${[-3, -2, 0].map((n) => (0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(n))).join(' , ')} \\. Removed: ${(0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(-1))} \\. The draft was archived`, 'u'), 'a month whose draft was archived reads as made');
            const { rows } = await w
                .asOwner(`SELECT north_star_internal.ledger_repeat_day(m::date, 31)::text AS day
               FROM unnest(ARRAY['2027-02-01','2028-02-01','2027-04-01','2027-01-01']) m`)
                .then((found) => ({ rows: found }));
            strict_1.default.deepEqual(rows.map((r) => r.day), ['2027-02-28', '2028-02-29', '2027-04-30', '2027-01-31']);
        });
        await t.test('another company’s journals are neither shown nor made here', async () => {
            const other = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                    'northstar.app:field.legal_entity_code': 'SECOND',
                    'northstar.app:field.legal_entity_name': 'Second company',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            await w.openBooks(other);
            const there = w.listUrl('bookkeeping_draft', { books: 'repeat' }, other);
            const shown = await w.visit(there);
            strict_1.default.match(shown.text, /Nothing repeats yet/u);
            // One that is ready here, and never made: only the company stops it.
            const water = await w.journal((0, monthly_books_world_js_1.firstOf)(-1), 'Water', RENT);
            const at = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                journal: water,
            });
            const form = await w.visit(at);
            await w.visit(at, {
                ...form.fields,
                repeatUntil: month(3),
                booksStep: 'setUp',
            });
            const ready = `month_${form.fields.repeatKey}_${(0, monthly_books_world_js_1.firstOf)(0)}`;
            strict_1.default.ok(ready in (await w.visit(page)).fields);
            const crossed = await w.visit(there, {
                [ready]: '1',
                booksStep: 'make',
            });
            strict_1.default.equal(crossed.status, 422, 'a journal of one company was made in another');
            strict_1.default.equal((await w.drafts('Water', other)).length, 0);
        });
        await t.test('without the right to make a draft', async () => {
            await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
            WHERE tenant_id = $1 AND permission_id = 'northstar.app:permission.bookkeeping_draft_create' AND revoked_at IS NULL`, [w.tenantId]);
            await w.pool.query('UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE tenant_id = $1', [w.tenantId]);
            // The database asks too, whatever a page let through.
            await strict_1.default.rejects(w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.app.runtime.repeatingJournals.put(view, agent_world_js_1.COMPANY, {
                repeatId: (0, node_crypto_1.randomUUID)(),
                expected: 0,
                source: rent,
                from: (0, monthly_books_world_js_1.firstOf)(1),
                until: (0, monthly_books_world_js_1.firstOf)(2),
                day: 1,
                journal: {
                    currency: 'CAD',
                    memo: 'Rent',
                    lines: [
                        { account: '6000', side: 'D', amount: '1' },
                        { account: '1010', side: 'C', amount: '1' },
                    ],
                },
            })), /ledger\.unavailable/u, 'a journal was set to repeat without the right to make one');
            const shown = await w.visit(page);
            strict_1.default.equal(shown.status, 200, shown.text.slice(0, 300));
            strict_1.default.match(shown.text, /You may read this page but not make/u);
            strict_1.default.equal((await w.visit(page, {
                [`month_${repeatId}_${(0, monthly_books_world_js_1.firstOf)(0)}`]: '1',
                booksStep: 'make',
            })).status, 403);
        });
    });
});
