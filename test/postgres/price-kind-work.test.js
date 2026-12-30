"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-186 (estimate 438 s)
/**
 * PRICE-KIND-1, the second trade on PostgreSQL: a planned visit of an hour of
 * work, billed for its agreed hours at the price of its kind of work, which is
 * a link of the visit itself; nothing is booked and nothing goes out. (Hours
 * people clock are billed by another road, which reads a rate from a linked
 * record already.) Then what must never happen to money: two people at once,
 * the same press twice, a price for another company or another record, and a
 * release from before.
 *
 * Visits and trades are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const price_kind_js_1 = require("../helpers/price-kind.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const NS = 'northstar.app:';
const RULE = { ...price_kind_js_1.PUMPS, later: true };
/** `types[0]` brings the invoice, so it is never the later rule. */
const FIRST = {
    ...price_kind_js_1.PUMPS,
    local: 'custom_tool_hires',
    label: 'Tool hires',
    tools: 'Tools',
    kinds: 'Shapes',
    rule: 'Tool rates',
};
(0, node_test_1.default)('PRICE-KIND-1: an hour of work by its kind; once, for one company and one record, whoever presses', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('price-kind-work', [FIRST, RULE], false, async (world) => {
        const { hire, pool, world: ops, customer } = world;
        const visit = async (kind, hours, party) => hire(rate_hires_js_1.VISITS, '2026-05-04T09:00', hours / 24, party, {
            [`${NS}relation.${rate_hires_js_1.VISITS.local}_kind_of_work`]: kind,
        });
        const electrical = await (0, price_kind_js_1.named)(world, 'work', 'Electrical work');
        const painting = await (0, price_kind_js_1.named)(world, 'work', 'Painting');
        await t.test('an hour costs what its kind of work costs, and the line names it', async () => {
            const first = await visit(electrical, 3);
            await (0, price_kind_js_1.publish)(first, 'group', ['85.00']);
            await (0, price_kind_js_1.publish)(await visit(painting, 3), 'group', ['40.00']);
            await first.elapsed(rate_hires_js_1.DAY);
            const shown = await first.generate();
            strict_1.default.match(shown, /Price for Electrical work\./u);
            strict_1.default.deepEqual(await (0, price_kind_js_1.cents)(first), ['25500']);
            strict_1.default.deepEqual(await first.reasons(), [
                'Price for Electrical work.',
            ]);
            const second = await visit(painting, 5);
            await second.generate();
            strict_1.default.deepEqual(await (0, price_kind_js_1.cents)(second), ['20000']);
        });
        await t.test('a customer’s own hour, and ten per cent off one visit', async () => {
            const party = await customer('Regular');
            const own = await visit(electrical, 2, party);
            await (0, price_kind_js_1.publish)(own, 'customerGroup', ['75.00']);
            await own.generate();
            strict_1.default.deepEqual(await (0, price_kind_js_1.cents)(own), ['15000']);
            const off = await visit(electrical, 2);
            await (0, price_kind_js_1.confirm)(off, await (0, price_kind_js_1.percentOff)(off, '12.5'));
            await off.generate();
            strict_1.default.deepEqual(await (0, price_kind_js_1.cents)(off), ['14876'], '74.38 x 2');
        });
        await t.test('the same press twice publishes one price; the same charge pressed twice bills once', async () => {
            const on = await visit(electrical, 1);
            const shown = await (0, price_kind_js_1.enter)(on, 'record', ['10.00']);
            const form = (0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant');
            const sent = await Promise.all([on.post(form), on.post(form)]);
            strict_1.default.ok(sent.some(({ status }) => status === 303));
            const again = await on.post(form);
            strict_1.default.ok([303, 422, 503].includes(again.status));
            const { rows } = await pool.query(`SELECT count(*)::int AS n FROM platform.billing_rate_tables
                WHERE selector->>'recordId'=$1`, [on.recordId]);
            strict_1.default.equal(rows[0].n, 1, 'one press published twice');
            const { press } = await on.prepare();
            await Promise.all([press(), press()]);
            strict_1.default.deepEqual(await (0, price_kind_js_1.cents)(on), ['1000']);
        });
        await t.test('two people at once: a price published after the review stops the confirmation, and a bill made meanwhile keeps its price', async () => {
            const on = await visit(electrical, 1);
            const shown = await (0, price_kind_js_1.percentOff)(on, '10');
            strict_1.default.match((0, rate_hires_js_1.words)(shown.html), /which is CAD 76\.50 per hour/u);
            const other = await visit(electrical, 1);
            await (0, price_kind_js_1.publish)(other, 'group', ['90.00']);
            const late = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(late.status, 422, (0, rate_hires_js_1.words)(late.html));
            strict_1.default.match((0, rate_hires_js_1.words)(late.html), /published since this review/u);
            // Billed and issued in between: the reviewed price would reach
            // billed time, so the database refuses it and says what to do.
            const billed = await visit(painting, 1);
            const review = await (0, price_kind_js_1.enter)(billed, 'record', ['1.00']);
            await billed.generate();
            await billed.issue();
            const refused = await billed.post((0, rate_hires_js_1.controls)(review.html, 'confirmationGrant'));
            strict_1.default.notEqual(refused.status, 303, 'a price for billed time');
            // Past the page, the database itself refuses the reviewed price.
            const past = await ops
                .invoke('custom_visits_work_rate_billing_override', {
                recordId: billed.recordId,
                expectedRevision: (await ops.read(rate_hires_js_1.VISITS.local, billed.recordId)).revision,
            })
                .then((r) => r.outcome, (error) => String(error));
            strict_1.default.match(past, /billed time keeps its price/u, 'a price for billed time was published');
            strict_1.default.deepEqual(await (0, price_kind_js_1.cents)(billed), ['4000']);
        });
        await t.test('the database refuses a price for another record, another company, something this rule does not price, and by the wrong action', async () => {
            const on = await visit(electrical, 1);
            const elsewhere = await visit(electrical, 1);
            const field = `${NS}field.${rate_hires_js_1.VISITS.local}_work_rate_billing_proposal`;
            const good = await (0, price_kind_js_1.enter)(on, 'record', ['33.00']);
            strict_1.default.equal(good.status, 200);
            const stored = JSON.parse(String((await ops.read(rate_hires_js_1.VISITS.local, on.recordId)).values[field]));
            const send = async (action, change) => {
                const edited = await ops.invoke(`${rate_hires_js_1.VISITS.local}_update`, {
                    recordId: on.recordId,
                    expectedRevision: (await ops.read(rate_hires_js_1.VISITS.local, on.recordId))
                        .revision,
                    patch: {
                        [field]: JSON.stringify({
                            ...stored,
                            version: (0, node_crypto_1.randomUUID)(),
                            ...change,
                        }),
                    },
                });
                strict_1.default.equal(edited.outcome, 'succeeded');
                return ops
                    .invoke(`custom_visits_work_rate_billing_${action}`, {
                    recordId: on.recordId,
                    expectedRevision: edited.readBack.revision,
                })
                    .then((r) => r.outcome, (error) => String(error));
            };
            const { agreedFor, ...plain } = stored;
            strict_1.default.ok(agreedFor);
            const kind = { kind: 'group', groupId: painting };
            const count = async () => (await pool.query('SELECT count(*)::int AS n FROM platform.billing_rate_tables')).rows[0].n;
            const before = await count();
            const forged = { agreedFor: undefined };
            for (const [action, change, why] of [
                [
                    'override',
                    { selector: { kind: 'record', recordId: elsewhere.recordId } },
                    'another record’s price',
                ],
                [
                    'override',
                    { ...forged, selector: kind },
                    'a price for everyone by the action for one customer',
                ],
                [
                    'publish',
                    {
                        ...forged,
                        selector: { kind: 'group', groupId: (0, node_crypto_1.randomUUID)() },
                    },
                    'a kind that is no record of this company',
                ],
                [
                    'publish',
                    {
                        ...forged,
                        selector: { kind: 'item', itemId: electrical },
                    },
                    'something this rule does not price by',
                ],
                [
                    'override',
                    {
                        ...forged,
                        selector: { kind: 'customer', customerId: (0, node_crypto_1.randomUUID)() },
                    },
                    'a customer’s price for everything',
                ],
            ])
                strict_1.default.notEqual(await send(action, change), 'succeeded', why);
            strict_1.default.equal(await count(), before, 'a refused price was stored');
            strict_1.default.ok(plain);
            strict_1.default.equal(await send('publish', { ...forged, selector: kind }), 'succeeded');
        });
        await t.test('a unit of another company is never priced, and the reads that know only the customer refuse such a rule', async () => {
            const { rows } = await pool.query(`SELECT p.prosrc AS src FROM pg_proc p WHERE p.proname IN ('billing_quote_terms','billing_quote_terms_page')`);
            strict_1.default.equal(rows.length, 2);
            for (const { src } of rows)
                strict_1.default.match(src, /BILLING_TERMS_PRICED_BY/u);
            const on = await visit(electrical, 1);
            const other = (0, node_crypto_1.randomUUID)();
            await pool.query(`DO $$ DECLARE tab text; BEGIN
                 FOR tab IN SELECT table_name FROM information_schema.columns
                   WHERE table_schema='north_star_module' AND column_name='legal_entity_id' LOOP
                   EXECUTE format('ALTER TABLE north_star_module.%I DISABLE TRIGGER ALL',tab);
                   EXECUTE format('UPDATE north_star_module.%I SET legal_entity_id=''${other}'' WHERE record_id=''${on.recordId}''',tab);
                   EXECUTE format('ALTER TABLE north_star_module.%I ENABLE TRIGGER ALL',tab);
                 END LOOP; END $$`);
            strict_1.default.doesNotMatch(await on.get(true), /85\.00|90\.00/u);
        });
        await t.test('the rule rolled back and made again: the older release reads none of the new prices, and the same rule has them again', async () => {
            const kind = await (0, price_kind_js_1.named)(world, 'kinds', 'Small pumps');
            const on = await hire(RULE, '2026-05-04T09:00', 3);
            on.next.kind = kind;
            on.next.booking = await on.book();
            await (0, price_kind_js_1.publish)(on, 'group', price_kind_js_1.SMALL);
            const count = async () => (await pool.query(`SELECT count(*)::int AS n FROM platform.billing_rate_tables WHERE selector->>'groupId'=$1`, [kind])).rows[0].n;
            strict_1.default.equal(await count(), 1);
            await world.remake([FIRST, RULE]);
            strict_1.default.equal(await count(), 1, 'a published price was lost');
            await on.out(2 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            strict_1.default.deepEqual(await (0, price_kind_js_1.cents)(on), ['27000']);
        });
    }, { visits: true });
});
