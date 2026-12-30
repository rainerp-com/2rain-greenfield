"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-790 (estimate 110 s)
/**
 * INTERCO-BILL-1 on PostgreSQL, the design read's points: one invoice never has
 * two standing bills, whatever is removed, voided or brought back; sales tax
 * anywhere stops it; what is read is the draft itself; two companies that bill
 * each other at one moment both finish; and who holds both sees every pair that
 * no longer matches.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const record_writer_transaction_js_1 = require("../../packages/postgres-provider/src/record-writer-transaction.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const own_company_bills_world_js_1 = require("../helpers/own-company-bills-world.js");
const { connect } = pg_1.default.Pool.prototype;
/** The pool the application itself writes with. */
async function poolOf(use) {
    const found = new Set();
    const spy = node_test_1.mock.method(pg_1.default.Pool.prototype, 'connect', function (...args) {
        if (this.options.max === 6 &&
            String(this.options.connectionString).includes('north_star_runtime@'))
            found.add(this);
        return Reflect.apply(connect, this, args);
    });
    try {
        await use();
    }
    finally {
        spy.mock.restore();
    }
    const [pool, ...more] = found;
    strict_1.default.ok(pool && !more.length, `not one pool but ${String(found.size)}`);
    return pool;
}
(0, node_test_1.default)('INTERCO-BILL-1: one standing bill for each invoice, and nothing that nobody read', { timeout: 900_000 }, async (t) => (0, own_company_bills_world_js_1.withOwnBills)('own-company-bills-again', async (w) => {
    const customer = await w.supplier('Quayside');
    const supplier = await w.supplier('Harbour Repairs');
    // Both ways, in both companies.
    strict_1.default.equal(await w.nameThem(w.shop, customer, customer), 2);
    strict_1.default.equal(await w.nameThem(w.rental, supplier, supplier), 2);
    const make = async (invoice) => {
        w.drafted(await w.confirm(invoice.recordId, await w.review(invoice.recordId)));
        return (await w.bills()).at(-1).id;
    };
    /** The bills of one invoice that still stand, by the rows themselves. */
    const standing = async (recordId) => {
        const { rows } = await w.pool.query('SELECT bill_record_id AS id FROM platform.intercompany_bills WHERE invoice_record_id=$1', [recordId]);
        const own = new Set(rows.map((r) => r.id));
        return (await w.bills()).filter((b) => own.has(b.id) && !b.gone && b.state !== 'void');
    };
    const restore = (bill) => w.press(own_company_bills_world_js_1.BILL, bill, 'restore').then(() => 'restored', (error) => String(error.message));
    await t.test('what the design fills in is shown before the yes', async () => {
        const invoice = await w.invoiceTo(customer);
        const read = await w.review(invoice.recordId);
        strict_1.default.deepEqual(w
            .drafted(read.press)
            .lines.map((line) => line.cells.find((c) => c.label === 'Approved at once')?.value), ['100', '57'], 'the draft holds what nobody read');
    });
    await t.test('what is credited already is said before the yes', async () => {
        const invoice = await w.invoiceTo(customer);
        await w.creditOf(customer, invoice, '114');
        const read = await w.review(invoice.recordId);
        const draft = w.drafted(read.press);
        strict_1.default.equal(Number(draft.invoice.credited), 114);
        strict_1.default.equal(Number(draft.total), 314);
    });
    await t.test('removed, made again: the first one cannot come back beside it', async () => {
        const invoice = await w.invoiceTo(customer);
        const first = await make(invoice);
        await w.remove(first);
        // Alone it may come back, and is the bill again.
        strict_1.default.equal(await restore(first), 'restored');
        strict_1.default.match(w.refusal((await w.review(invoice.recordId)).press), /has its bill in Quayside Rentals already/u);
        await w.press(own_company_bills_world_js_1.BILL, first, 'archive');
        const second = await make(invoice);
        strict_1.default.match(await restore(first), /Another bill was made in its place since/u, 'two bills of 314.00 stand for one invoice');
        strict_1.default.deepEqual((await standing(invoice.recordId)).map((b) => b.id), [second]);
    });
    await t.test('brought back and made again at one moment: one bill', async () => {
        const invoice = await w.invoiceTo(customer);
        const first = await make(invoice);
        await w.remove(first);
        const read = await w.review(invoice.recordId);
        await Promise.all([
            restore(first),
            w.confirm(invoice.recordId, read),
        ]);
        strict_1.default.equal((await standing(invoice.recordId)).length, 1, 'both a restore and a press passed');
    });
    await t.test('issued, voided, made again: a second draft', async () => {
        const invoice = await w.invoiceTo(customer);
        const form = await w.review(invoice.recordId);
        w.drafted(await w.confirm(invoice.recordId, form));
        const first = (await w.bills()).at(-1).id;
        await w.issue(own_company_bills_world_js_1.BILL, first, undefined, w.rental);
        await w.press(own_company_bills_world_js_1.BILL, first, 'action_void');
        strict_1.default.match(w.told(await w.papers(own_company_bills_world_js_1.INVOICE, invoice.recordId, w.shop)).join(' '), /The bill was voided in Quayside Rentals, but the invoice of CAD 314\.00 still stands/u);
        const second = await make(invoice);
        strict_1.default.notEqual(second, first);
        strict_1.default.deepEqual((await standing(invoice.recordId)).map((b) => [b.id, b.state]), [[second, 'draft']]);
        const { rows } = await w.pool.query('SELECT count(*)::int AS n FROM platform.intercompany_bills WHERE invoice_record_id=$1', [invoice.recordId]);
        strict_1.default.equal(rows[0].n, 2, 'the old link was not kept');
        // The first yes, sent again because its answer was lost.
        strict_1.default.deepEqual(await w.confirm(invoice.recordId, form), {
            status: 'already',
            bill: first,
            billEntity: w.id('entity', own_company_bills_world_js_1.BILL),
            buyer: w.rental,
            over: true,
        }, 'a yes that was given before made something');
        strict_1.default.equal((await standing(invoice.recordId)).length, 1);
    });
    await t.test('two companies bill each other at one moment', async () => {
        for (let round = 0; round < 3; round += 1) {
            const ours = await w.invoiceTo(customer);
            const theirs = await w.paper(own_company_bills_world_js_1.INVOICE, w.rental, { customer: supplier }, [{ item: 'Loader, one week', amount: '500' }]);
            const [a, b] = [
                await w.review(ours.recordId),
                await w.review(theirs.recordId, w.rental),
            ];
            strict_1.default.equal(Number(w.drafted(b.press).total), 500);
            const answers = await Promise.all([
                w.confirm(ours.recordId, a),
                w.confirm(theirs.recordId, b, w.rental),
            ]);
            strict_1.default.deepEqual(answers.map((x) => x?.status), ['made', 'made'], JSON.stringify(answers));
        }
    });
    await t.test('sales tax in either company, or assessed at 0.00', async () => {
        const invoice = await w.invoiceTo(customer);
        const count = (await w.bills()).length;
        const said = async (why) => {
            const { press } = await w.review(invoice.recordId);
            strict_1.default.equal(press?.status, 'stopped', why);
            strict_1.default.match(w.refusal(press), /registered for sales tax/u, why);
        };
        for (const at of [w.shop, w.rental]) {
            const undo = await w.register(at);
            await said('a registered company billed without its accountant');
            await undo();
        }
        await w.pool.query(`INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,
             invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
           SELECT $1,$2,gen_random_uuid(),$3,$4,$5,i.invocation_id,'output','charge','CAD','2026-01-05','documentDate',2,314,0,314
             FROM platform.trust_action_invocations i WHERE i.tenant_id=$1 LIMIT 1`, [
            w.tenantId,
            w.environmentId,
            w.shop,
            w.id('entity', own_company_bills_world_js_1.INVOICE),
            invoice.recordId,
        ]);
        await said('an invoice assessed at 0.00 made a bill');
        strict_1.default.equal((await w.bills()).length, count);
    });
    await t.test('every pair that does not match, for who holds both', async () => {
        const invoice = await w.invoiceTo(customer);
        const bill = await make(invoice);
        await w.press(own_company_bills_world_js_1.INVOICE, invoice.recordId, 'action_void');
        for (const at of [w.shop, w.rental]) {
            const { pairs, more } = await w.pairs(at);
            strict_1.default.equal(more, false);
            const apart = pairs.filter((one) => w.told(one).length);
            strict_1.default.match(w.told(apart.find((one) => one.bill.recordId === bill))[0], /This draft bill is not owed any more: remove it in Quayside Rentals/u);
            strict_1.default.ok(apart.length < pairs.length, 'a pair that matches is told');
        }
        // The same is known of the bill alone, for the yes to its Issue.
        strict_1.default.match(w.told(await w.papers(own_company_bills_world_js_1.BILL, bill, w.rental))[0], /The invoice was voided in/u, 'it is issued without a word');
        await w.worksOnlyIn(w.rental, async () => {
            strict_1.default.deepEqual((await w.pairs(w.rental)).pairs, []);
        });
    });
    await t.test('what the linked papers owe on a day, for a page that adds up', async () => {
        const owed = (day) => w.owed(w.shop, w.rental, day);
        const before = await owed((0, own_company_bills_world_js_1.today)());
        const units = (text) => Math.round(Number(text) * 100);
        const of = (rows) => [
            units(rows?.[0]?.owedToSeller ?? '0'),
            units(rows?.[0]?.owedByBuyer ?? '0'),
        ];
        const invoice = await w.invoiceTo(customer);
        const bill = await make(invoice);
        const [to, by] = of(before);
        // One without a bill is no part of it.
        await w.invoiceTo(customer, [{ item: 'Labour', amount: '55' }]);
        strict_1.default.deepEqual(of(await owed((0, own_company_bills_world_js_1.today)())), [to + 31400, by]);
        await w.issue(own_company_bills_world_js_1.BILL, bill, undefined, w.rental);
        strict_1.default.deepEqual(of(await owed((0, own_company_bills_world_js_1.today)())), [to + 31400, by + 31400]);
        strict_1.default.deepEqual(of(await owed('2020-01-01')), [0, 0]);
        await w.worksOnlyIn(w.shop, async () => {
            strict_1.default.equal(await owed((0, own_company_bills_world_js_1.today)()), null);
        });
    });
    await t.test('a part of the links is never told as all of them', async () => {
        const third = '0d5d8a5e-6a8e-4c55-9d0e-5a4a4d7c2f10';
        await w.company(third, 'Lakeside Storage');
        await w.openBooks(third);
        const lakeside = await w.supplier('Lakeside');
        await w.nameThem(w.shop, lakeside, null, third);
        await w.nameThem(third, null, supplier, w.shop);
        const ours = (await w.pairs(w.shop)).pairs.length;
        strict_1.default.ok(ours > 3);
        /** What the papers of the two owe; the ledger's totals hold the third
         * company's papers as well. */
        const between = async () => (await w.owed(w.shop, w.rental))?.map(({ currency, owedToSeller, owedByBuyer }) => ({
            currency,
            owedToSeller,
            owedByBuyer,
        }));
        const whole = await between();
        strict_1.default.ok(whole?.length);
        const there = await w.invoiceTo(lakeside);
        w.drafted(await w.confirm(there.recordId, await w.review(there.recordId)));
        strict_1.default.deepEqual([
            (await w.pairs(w.shop)).pairs.length,
            (await w.pairs(w.shop)).more,
        ], [ours + 1, false]);
        const two = await w.pairs(w.shop, 2);
        strict_1.default.deepEqual([two.pairs.length, two.more], [2, true]);
        // Who holds two of the three.
        await w.worksInBoth(w.shop, w.rental, async () => {
            const some = await w.pairs(w.shop);
            strict_1.default.deepEqual([some.pairs.length, some.more], [ours, true], 'what was left out was not said');
            const last = await w.pairs(w.shop, 2);
            strict_1.default.deepEqual([last.pairs.length, last.more], [1, true]);
            // The links with a third company are no part of this pair.
            strict_1.default.deepEqual(await between(), whole);
            strict_1.default.equal(await w.owed(w.shop, third), null);
        });
        // A bill type that is not in the part any more, with 314.00 open.
        const link = await w.pool.connect();
        const as = async (type) => {
            await link.query('BEGIN');
            await link.query("SET LOCAL session_replication_role='replica'");
            await link.query('UPDATE platform.intercompany_bills SET bill_entity_id=$2 WHERE invoice_record_id=$1', [there.recordId, w.id('entity', type)]);
            await link.query('COMMIT');
        };
        try {
            await as('custom_no_longer_in_it');
            strict_1.default.equal(await w.owed(w.shop, third), null, '314.00 of a bill was told as nothing owed');
            const left = await w.pairs(w.shop);
            strict_1.default.deepEqual([left.pairs.length, left.more], [ours, true]);
            strict_1.default.deepEqual(await between(), whole);
        }
        finally {
            await as(own_company_bills_world_js_1.BILL);
            link.release();
        }
        strict_1.default.equal((await w.owed(w.shop, third))?.length, 1);
    });
    await t.test('one form pressed twice at once: both say it', async () => {
        const invoice = await w.invoiceTo(customer);
        const form = await w.review(invoice.recordId);
        const answers = await Promise.all([
            w.confirm(invoice.recordId, form),
            w.confirm(invoice.recordId, form),
        ]);
        strict_1.default.deepEqual(answers.map((a) => a?.status).sort(), ['already', 'made'], JSON.stringify(answers));
        strict_1.default.equal((await standing(invoice.recordId)).length, 1);
    });
    await t.test('the act names the lock its press takes', async () => {
        const invoice = await w.invoiceTo(customer);
        const press = await w.review(invoice.recordId);
        const read = await w.as((view) => w.app.runtime.engines.of('makeBillThere').read(view, {
            entityId: w.id('entity', own_company_bills_world_js_1.INVOICE),
            company: w.shop,
            recordId: invoice.recordId,
            rowId: null,
        }, { company: w.rental }, { filled: true, search: {} }));
        strict_1.default.ok(read.kind === 'review' && read.locks);
        const [first] = read.locks;
        strict_1.default.ok(first?.kind === 'key', 'a key comes before every row');
        const holder = await w.pool.connect();
        let done = false;
        try {
            await holder.query('BEGIN');
            await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [first.key]);
            const waiting = w.confirm(invoice.recordId, press).then((answer) => {
                done = true;
                return answer;
            });
            // It waits for this very lock, and for nothing else.
            for (let turn = 0;; turn += 1) {
                const { rows } = await w.pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND wait_event = 'advisory'");
                if (rows[0].n === 1)
                    break;
                strict_1.default.ok(!done && turn < 100, 'the press took another lock');
                await new Promise((resolve) => setTimeout(resolve, 50));
            }
            await holder.query('COMMIT');
            strict_1.default.equal((await waiting)?.status, 'made');
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
        }
    });
    await t.test('a wait that ran out is not called “nothing was done”', async () => {
        const invoice = await w.invoiceTo(customer);
        const button = w.button('makeBillThere', own_company_bills_world_js_1.INVOICE, invoice.recordId, w.shop);
        const read = await button.review({ company: w.rental });
        const holder = await w.pool.connect();
        try {
            await holder.query('BEGIN');
            await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
                `intercompany-bill:${w.tenantId}:${w.environmentId}:${invoice.recordId}`,
            ]);
            const busy = await button.yes(read);
            strict_1.default.match(busy.html, /not known yet whether this was done/u);
            strict_1.default.doesNotMatch(busy.html, /Nothing was made/u);
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
        }
        // The same yes again, under its own key.
        strict_1.default.match((await button.yes(read)).html, /The draft stands in/u);
        strict_1.default.equal((await standing(invoice.recordId)).length, 1);
    });
    await t.test('the bill is made, and whether it was cannot be asked: not “no”', async () => {
        const invoice = await w.invoiceTo(customer);
        const button = w.button('makeBillThere', own_company_bills_world_js_1.INVOICE, invoice.recordId, w.shop);
        const read = await button.review({ company: w.rental });
        strict_1.default.match((await button.yes(read)).html, /The draft stands in/u);
        // The answer was lost, and the question itself fails now.
        const asked = 'platform.intercompany_bill_did(uuid,uuid,text,uuid,uuid)';
        await w.pool.query(`ALTER FUNCTION ${asked} RENAME TO bill_did_away`);
        try {
            const { html } = await button.yes(read);
            strict_1.default.match(html, /not known yet whether this was done/u);
            strict_1.default.doesNotMatch(html, /Nothing was made/u);
        }
        finally {
            await w.pool.query(`ALTER FUNCTION ${asked.replace('intercompany_bill_did', 'bill_did_away')} RENAME TO intercompany_bill_did`);
        }
        strict_1.default.match((await button.yes(read)).html, /done already by this very form/u);
        strict_1.default.equal((await standing(invoice.recordId)).length, 1);
    });
    await t.test('inside a list that is written as a whole', async () => {
        const invoice = await w.invoiceTo(customer);
        const own = w.app.runtime.ownCompanyBills;
        const on = {
            entityId: w.id('entity', own_company_bills_world_js_1.INVOICE),
            recordId: invoice.recordId,
        };
        const { digest } = w.drafted((await w.review(invoice.recordId)).press);
        const pool = await poolOf(() => w.offer(invoice.recordId));
        const count = (await w.bills()).length;
        const list = (with_, more) => w.as((view) => (0, record_writer_transaction_js_1.commitConfirmedSteps)(pool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (0, node_crypto_1.randomUUID)(), async () => {
            await more?.();
            return own.make(view, w.shop, on, (0, node_crypto_1.randomUUID)(), with_);
        }));
        await strict_1.default.rejects(list('a'.repeat(64)), 'the list went on after a refused bill was written');
        strict_1.default.equal((await w.bills()).length, count);
        await strict_1.default.rejects(w.as((view) => (0, record_writer_transaction_js_1.commitConfirmedSteps)(pool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (0, node_crypto_1.randomUUID)(), () => own.review(view, w.shop, on))), /would not be undone/u);
        strict_1.default.equal((await w.bills()).length, count);
        strict_1.default.equal((await list(digest))?.status, 'made');
        strict_1.default.equal((await w.bills()).length, count + 1);
    });
    await t.test('two hundred links are read in time', async () => {
        const { pairs } = await w.pairs(w.shop);
        const one = pairs.find((p) => p.invoice.company === w.shop);
        const client = await w.pool.connect();
        const copy = async (type, record, ids) => {
            const at = w.table(w.id('entity', type));
            const number = at.column(w.id('field', `${type}_number`));
            // Every column that the database does not work out itself.
            const { rows } = await client.query(`SELECT string_agg(quote_ident(attname), ',') AS cells FROM pg_attribute
              WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`, [at.name]);
            const { cells } = rows[0];
            await client.query(`INSERT INTO ${at.name} (${cells}) SELECT ${cells} FROM (SELECT (jsonb_populate_record(h, jsonb_build_object('record_id', n.id, $3::text, 'COPY-' || n.id))).*
               FROM ${at.name} h CROSS JOIN unnest($2::uuid[]) n(id) WHERE h.record_id = $1) x`, [record, ids, number.replaceAll('"', '')]);
        };
        const make = () => Array.from({ length: 200 }, () => (0, node_crypto_1.randomUUID)());
        const [invoices, bills] = [make(), make()];
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            await copy(own_company_bills_world_js_1.INVOICE, one.invoice.recordId, invoices);
            await copy(own_company_bills_world_js_1.BILL, one.bill.recordId, bills);
            await client.query(`INSERT INTO platform.intercompany_bills SELECT (jsonb_populate_record(b, jsonb_build_object('invoice_record_id', n.i, 'bill_record_id', n.j,
                 'request_key', n.j, 'made_at', clock_timestamp()))).*
               FROM platform.intercompany_bills b CROSS JOIN unnest($2::uuid[], $3::uuid[]) n(i, j) WHERE b.bill_record_id = $1`, [one.bill.recordId, invoices, bills]);
            await client.query('COMMIT');
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
        // Whatever the database knows of its tables by now.
        for (const known of ['nothing new', 'all']) {
            if (known === 'all')
                await w.pool.query('ANALYZE');
            const from = performance.now();
            const read = await w.pairs(w.shop);
            const middle = performance.now();
            const owed = await w.owed(w.shop, w.rental);
            const end = performance.now();
            t.diagnostic(`200 links, ${known}: pairs ${String(Math.round(middle - from))} ms, owedOnDay ${String(Math.round(end - middle))} ms`);
            strict_1.default.deepEqual([read.pairs.length, read.more], [200, true]);
            strict_1.default.ok(owed);
            strict_1.default.ok(end - from < 5_000, `too slow for one page: ${known}`);
        }
    });
    await t.test('the database links no draft that says something else', async () => {
        const invoice = await w.invoiceTo(customer);
        const head = w.table(w.id('entity', own_company_bills_world_js_1.BILL));
        /** The link alone, as if this transaction had made that draft. */
        const link = async (parts) => {
            const { recordId } = await w.paper(own_company_bills_world_js_1.BILL, w.rental, { supplier }, [
                { item: 'Labour', amount: '200' },
                { item: 'Parts', amount: parts },
            ], { issue: false });
            return w.as(async (view) => {
                const client = await w.pool.connect();
                try {
                    await client.query('BEGIN');
                    await (0, request_context_js_1.setTrustedIdentity)(client, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view));
                    await client.query("SET LOCAL session_replication_role='replica'");
                    await client.query(`UPDATE ${head.name} SET revision=revision WHERE record_id=$1`, [recordId]);
                    await client.query("SET LOCAL session_replication_role='origin'");
                    await client.query('SELECT platform.intercompany_bill_link($1,$2,$3,$4,$5,$6)', [
                        view.release.releaseId,
                        w.shop,
                        w.id('entity', own_company_bills_world_js_1.INVOICE),
                        invoice.recordId,
                        recordId,
                        (0, node_crypto_1.randomUUID)(),
                    ]);
                    return 'linked';
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            });
        };
        await strict_1.default.rejects(link('100'), /intercompany\.billDiffers/u, 'a bill of 300.00 was linked to an invoice of 314.00');
        strict_1.default.equal(await link('114'), 'linked');
    });
}));
