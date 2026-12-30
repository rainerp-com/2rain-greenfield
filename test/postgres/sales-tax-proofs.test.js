"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-438 (estimate 300 s)
/**
 * SALES-TAX-T5, the money: a customer with a proof for one of two taxes, the
 * day it ends, another company's proof, the review beside what is issued, the
 * paper, and credits that follow their invoice and never today's proof.
 * Every rate and number is invented: tax A 10 %, tax B 4 %.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const tax_proofs_world_js_1 = require("../helpers/tax-proofs-world.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Time rates',
    units: ['day'],
    prices: ['100'],
};
const NS = 'northstar.app:';
const DAY = '2026-01-15';
const LATER = '2026-03-10';
const one = (code = 'BOTH', amount = '100') => [{ amount, code, item: 'Work' }];
(0, node_test_1.default)('SALES-TAX-T5 proofs', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('sales-tax-proofs', [HIRES], false, async (hires) => {
        const { app, pool, world, customer } = hires;
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const proofs = (0, tax_proofs_world_js_1.taxProofs)(hires);
        /** The review a person reads, then the yes: both totals, and the bill. */
        const issue = async (type, id) => {
            const { confirm, said } = await tax.press(type, id);
            const reviewed = /Total CAD ([\d,.]+\d)/u.exec(said)?.[1];
            const { status, html } = await confirm();
            strict_1.default.ok(status < 400, `${said}\n${html.slice(0, 500)}`);
            const [, taxed, total] = await tax.figure(type, id);
            strict_1.default.equal(reviewed, total, 'the review and the bill differ');
            return { id, said, taxed, total };
        };
        const bill = async (party, lines = one(), day = DAY) => {
            const made = await tax.byHand(party, day, lines);
            return { ...made, ...(await issue(sales_tax_world_js_1.INVOICE, made.invoice)) };
        };
        const creditOf = async (on, amount = '100') => issue(sales_tax_world_js_1.CREDIT, await tax.creditOf(on, LATER, [[on.lines[0], amount]]));
        /** What is stored of the taxes of one bill, by tax. */
        const evidence = async (id) => (await pool.query(`SELECT p.component_id || ' ' || coalesce(p.exemption_scope || ': ' || p.exemption_reason, 'charged') AS shown
               FROM platform.document_tax_assessments a JOIN platform.document_tax_line_components p USING (tenant_id,environment_id,assessment_id)
              WHERE a.record_id=$1 ORDER BY 1`, [id])).rows.map((row) => row.shown);
        /** A customer with a proof for tax B, or for what is said here. */
        const proven = async (name, said = {}) => {
            const party = await customer(name);
            return { party, proof: await proofs.enter(party, said) };
        };
        await t.test('without a proof: 114.00', async () => {
            const plain = await bill(await customer('Plain Works'));
            strict_1.default.deepEqual([plain.taxed, plain.total], ['14.00', '114.00']);
            strict_1.default.doesNotMatch(plain.said, /not charged|proof/u);
        });
        await t.test('a proof for tax B only: A 10.00, B 0.00, total 110.00, and the review says why', async () => {
            const { party } = await proven('Harbour Works');
            const on = await bill(party);
            strict_1.default.equal(on.total, '110.00', 'the proof was not followed');
            strict_1.default.equal(on.taxed, '10.00');
            strict_1.default.match(on.said, /Tax B is not charged: “Paper 4471”\./u, 'the review does not say why a tax is not charged');
            strict_1.default.deepEqual(await evidence(on.id), [
                'tax-a charged',
                'tax-b party: Paper 4471',
            ]);
            strict_1.default.deepEqual(await tax.entries(on.id), [
                ['openItem.issue', '1100 D 11000', '2100 C 1000', '4000 C 10000'],
            ]);
        });
        await t.test('the paper prints the reason', async () => {
            const { party } = await proven('Printed Works');
            const on = await bill(party);
            const text = (await tax.printed(sales_tax_world_js_1.INVOICE, on.id)).replace(/\s+/gu, ' ');
            strict_1.default.match(text, /Tax A 10 % 100\.00 10\.00/u);
            strict_1.default.match(text, /Tax B: not charged on 100\.00\. Paper 4471/u);
        });
        await t.test('a bill without tax B says nothing of it', async () => {
            const { party } = await proven('Bare Works');
            const bare = await bill(party, one('ONLY-A'));
            strict_1.default.equal(bare.total, '110.00');
            strict_1.default.doesNotMatch(bare.said, /Tax B|Paper/u);
            strict_1.default.deepEqual(await evidence(bare.id), ['tax-a charged']);
        });
        await t.test('a line without any tax beside it', async () => {
            const { party } = await proven('Mixed Works');
            const mixed = await bill(party, [
                { amount: '100', code: 'BOTH', item: 'Work' },
                { amount: '50', code: 'NONE', item: 'Work' },
                { amount: '10', code: 'ONLY-A', item: 'Work' },
            ]);
            strict_1.default.equal(mixed.total, '171.00');
        });
        await t.test('another customer is charged as ever', async () => {
            await proven('First Works');
            const other = await bill(await customer('Other Works'));
            strict_1.default.equal(other.total, '114.00', 'a proof reached another customer');
        });
        await t.test('the proof ended the day before: 114.00, and the review says when; its last day still counts', async () => {
            const ended = await customer('Ended Works');
            await proofs.enter(ended, { proof: 'Paper 12', until: DAY });
            const after = await bill(ended);
            strict_1.default.equal(after.total, '114.00', 'an ended proof was followed');
            strict_1.default.match(after.said, /Tax B is charged: the proof “Paper 12” ended on 2026-01-14\./u, 'the review does not say that a proof ended');
            const last = await bill(ended, one(), '2026-01-14');
            strict_1.default.equal(last.total, '110.00', 'the last day did not count');
        });
        await t.test('a proof that starts the day after: 114.00', async () => {
            const coming = await customer('Coming Works');
            await proofs.enter(coming, { from: '2026-01-16' });
            const early = await bill(coming);
            strict_1.default.equal(early.total, '114.00', 'a proof counted before its day');
            strict_1.default.doesNotMatch(early.said, /proof/u);
        });
        await t.test('the proof of one company does nothing in another', async () => {
            const second = (0, node_crypto_1.randomUUID)();
            await books.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [NS + 'field.legal_entity_name']: 'Company Two',
                    [NS + 'field.legal_entity_code']: 'TWO',
                    [NS + 'field.legal_entity_is_default']: false,
                    [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
                },
            });
            const shared = await customer('Shared Works');
            await proofs.enter(shared, { company: second });
            const here = await bill(shared);
            strict_1.default.equal(here.total, '114.00', "another company's proof was followed");
            strict_1.default.doesNotMatch(here.said, /Paper/u);
        });
        await t.test('a proof for each tax: 100.00', async () => {
            const none = await customer('No Tax Works');
            await proofs.enter(none, { tax: sales_tax_world_js_1.TAX_A, proof: 'Paper A' });
            await proofs.enter(none, { tax: sales_tax_world_js_1.TAX_B, proof: 'Paper B' });
            const bare = await bill(none);
            strict_1.default.deepEqual([bare.taxed, bare.total], ['0.00', '100.00']);
            strict_1.default.match(bare.said, /Tax A is not charged: “Paper A”\. Tax B is not charged: “Paper B”\./u);
        });
        await t.test('taken back from its first day: issued bills stay, the next one is taxed', async () => {
            const { party, proof } = await proven('Back Works');
            const on = await bill(party);
            const paperBefore = await tax.printed(sales_tax_world_js_1.INVOICE, on.id);
            await proofs.end(proof, '2020-01-01');
            strict_1.default.deepEqual((await tax.figure(sales_tax_world_js_1.INVOICE, on.id)).slice(0, 3), [
                '100.00',
                '10.00',
                '110.00',
            ]);
            strict_1.default.equal(await tax.printed(sales_tax_world_js_1.INVOICE, on.id), paperBefore);
            const next = await bill(party);
            strict_1.default.equal(next.total, '114.00', 'a proof taken back was followed');
            strict_1.default.doesNotMatch(next.said, /proof|Paper/u);
        });
        await t.test('a credit follows its invoice, not the proof of today', async () => {
            const party = await customer('Credit Works');
            const before = await bill(party);
            const proof = await proofs.enter(party);
            const on = await bill(party);
            await proofs.end(proof, '2020-01-01');
            // Issued with a proof, taken back since.
            const without = await creditOf(on);
            strict_1.default.deepEqual([without.taxed, without.total], ['10.00', '110.00'], 'a credit gave back a tax that was never charged');
            // Issued before any proof; one for its very day has come since.
            await proofs.enter(party, { proof: 'Paper 9' });
            const whole = await creditOf(before);
            strict_1.default.deepEqual([whole.taxed, whole.total], ['14.00', '114.00'], 'a credit kept back a tax that was charged');
        });
        await t.test('a void mirrors a bill with a proof', async () => {
            const { party } = await proven('Void Works');
            const gone = await bill(party);
            strict_1.default.equal(gone.total, '110.00');
            await tax.voided(sales_tax_world_js_1.INVOICE, gone.id);
            const [issued, voided] = await tax.entries(gone.id);
            strict_1.default.deepEqual(voided.slice(1), issued
                .slice(1)
                .map((leg) => leg.replace(/ ([DC]) /u, (_, side) => side === 'D' ? ' C ' : ' D ')));
        });
        await t.test('a proof that changes between the review and the yes: nothing is issued', async () => {
            const moved = await customer('Moved Works');
            const id = await proofs.enter(moved);
            const { invoice } = await tax.byHand(moved, DAY, one());
            const { confirm, said } = await tax.press(sales_tax_world_js_1.INVOICE, invoice);
            strict_1.default.match(said, /Total CAD 110\.00/u);
            await proofs.end(id, '2026-01-01');
            const { html } = await confirm();
            strict_1.default.deepEqual(await tax.entries(invoice), [], 'a bill was issued at another total: ' + (0, rate_hires_js_1.words)(html).slice(0, 600));
            strict_1.default.equal((await issue(sales_tax_world_js_1.INVOICE, invoice)).total, '114.00');
        });
        await t.test('a proof taken back while a bill is being issued waits for it', async () => {
            const busy = await customer('Busy Works');
            const id = await proofs.enter(busy);
            const { invoice, lines } = await tax.byHand(busy, DAY, one());
            strict_1.default.deepEqual(await (0, sales_tax_world_js_1.atOnce)(pool, books.scope, () => tax.issue(sales_tax_world_js_1.INVOICE, invoice, lines), () => proofs.end(id, '2020-01-01')), ['done', 'done', 0]);
            strict_1.default.equal((await tax.figure(sales_tax_world_js_1.INVOICE, invoice))[2], '110.00');
            strict_1.default.deepEqual(await evidence(invoice), [
                'tax-a charged',
                'tax-b party: Paper 4471',
            ]);
        });
        await t.test('another reason at the same total between the review and the yes is asked again', async () => {
            const { party, proof } = await proven('Swapped Works');
            const { invoice } = await tax.byHand(party, DAY, one());
            const { confirm, said } = await tax.press(sales_tax_world_js_1.INVOICE, invoice);
            strict_1.default.match(said, /“Paper 4471”/u);
            await proofs.end(proof, '2020-01-01');
            await proofs.enter(party, { proof: 'Paper 5' });
            const { html } = await confirm();
            strict_1.default.deepEqual(await tax.entries(invoice), [], 'a bill was issued with a reason nobody looked at');
            strict_1.default.match((0, rate_hires_js_1.words)(html), /Tax B is not charged: “Paper 5”\./u);
            strict_1.default.equal((await issue(sales_tax_world_js_1.INVOICE, invoice)).total, '110.00');
        });
        await t.test('evidence that changes between the assessment and the books is refused', async () => {
            const { party } = await proven('Altered Works');
            const { invoice, lines } = await tax.byHand(party, DAY, one());
            await pool.query(`CREATE FUNCTION public.t5_other_reason() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
               NEW.exemption_reason := 'Other'; RETURN NEW; END $$`);
            await pool.query(`CREATE TRIGGER t5_other_reason BEFORE INSERT ON platform.document_tax_line_components
               FOR EACH ROW WHEN (NEW.exemption_scope = 'party') EXECUTE FUNCTION public.t5_other_reason()`);
            try {
                const ended = await tax.issue(sales_tax_world_js_1.INVOICE, invoice, lines).then(() => 'issued', () => 'refused');
                strict_1.default.equal(ended, 'refused', 'the books took a reason that no proof gives');
                strict_1.default.deepEqual(await tax.entries(invoice), []);
            }
            finally {
                await pool.query('DROP TRIGGER t5_other_reason ON platform.document_tax_line_components');
                await pool.query('DROP FUNCTION public.t5_other_reason()');
            }
            strict_1.default.equal((await issue(sales_tax_world_js_1.INVOICE, invoice)).total, '110.00');
        });
        await t.test('the books ask the stored evidence again', async () => {
            const { party, proof } = await proven('Asked Works');
            const on = await bill(party);
            const [tenant, environment] = books.scope;
            const asked = async (sql, values) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [tenant, environment]);
                    return await client.query(sql, values).then(() => 'agreed', (error) => error.message);
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            const LIVE = `FROM platform.active_release_pointers p
            CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
              'northstar.compiler:projection-family.operation-catalog')->'operations') o
            WHERE p.tenant_id=$1 AND o->>'operationId'='${NS}operation.${sales_tax_world_js_1.INVOICE}_action_issue'`;
            const again = () => asked(`SELECT north_star_internal.tax_require_proofs(a, x.item, x.storage, '[{"code":"BOTH"}]')
                 FROM platform.document_tax_assessments a, (SELECT o#>'{openItem,item}' AS item,
                   north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') AS storage ${LIVE}) x
                WHERE a.record_id=$2`, [tenant, on.id]);
            strict_1.default.equal(await again(), 'agreed');
            await proofs.end(proof, '2020-01-01');
            strict_1.default.equal(await again(), 'openItemPost.unbalanced', 'the books take a tax that is not charged without its proof');
        });
    }, {
        credits: true,
        more: [(0, sales_tax_world_js_1.paper)(sales_tax_world_js_1.INVOICE, 'Hire invoice'), ...sales_tax_world_js_1.TAX_ON],
    });
});
