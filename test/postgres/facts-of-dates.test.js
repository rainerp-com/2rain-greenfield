"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-744 (estimate 200 s)
/**
 * FACTS-OF-DATES-1 on PostgreSQL: a generator is out from 3 June to 20 July.
 * 1 month, 2 weeks and 3 days allow 264 hours; 280 used are 16 over. A
 * corrected return moves the figures at the next read, and the issued invoice
 * keeps its amount. The second trade counts from dates people type, of the
 * visit, its contract and its lines. Test cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const facts_of_dates_steps_js_1 = require("../helpers/facts-of-dates-steps.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const FIGURES = [
    'months_out',
    'weeks_out',
    'days_out',
    'hours_allowed',
    'hours_over',
];
const figures = async (w, id) => {
    const { values } = await w.world.read(facts_of_dates_steps_js_1.HIRE.local, id);
    return FIGURES.map((name) => {
        const value = values[(0, proof_world_js_1.field)(`${facts_of_dates_steps_js_1.HIRE.local}_${name}`)];
        return value === null || value === undefined ? null : Number(value);
    });
};
(0, node_test_1.default)('the time between two dates', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('facts-of-dates', facts_of_dates_steps_js_1.DATE_STEPS, async (w) => {
        await w.books();
        const h = (0, proof_hire_price_js_1.hires)(w);
        const alder = await w.party('Alder');
        await h.priced(facts_of_dates_steps_js_1.HIRE, alder, proof_hire_price_js_1.STANDARD);
        /** "Correct return" on the hire's own page, read and pressed. */
        const correctBack = async (id, civil) => {
            const url = w.urlOf(facts_of_dates_steps_js_1.HIRE.local, id);
            const review = await (0, hire_corrections_js_1.put)({
                post: async (values) => {
                    const answer = await fetch(url, {
                        method: 'POST',
                        redirect: 'manual',
                        headers: {
                            cookie: 'northstar-demo-actor=manager',
                            origin: url.origin,
                        },
                        body: new URLSearchParams(values),
                    });
                    return { status: answer.status, html: await answer.text() };
                },
            }, 'back', civil, `${facts_of_dates_steps_js_1.HIRE.local}_pumps`);
            strict_1.default.match(await review.press(), /data-task-result|: done/u);
        };
        await t.test('264 allowed, 280 used, 16 over; a correction moves them, an issued invoice stays', async () => {
            const one = await h.hire(facts_of_dates_steps_js_1.HIRE, alder, '2027-06-03T09:00', '2027-07-20T09:00');
            await one.book();
            strict_1.default.deepEqual(await figures(w, one.id), [
                null,
                null,
                null,
                null,
                null,
            ]);
            strict_1.default.match(await one.page(), /Not known yet: nothing was handed over/u);
            await one.out();
            strict_1.default.deepEqual(await figures(w, one.id), [
                null,
                null,
                null,
                null,
                null,
            ]);
            strict_1.default.match(await one.page(), /Not known yet: it is still out/u);
            await one.back('2027-07-20T09:00');
            await w.edit(facts_of_dates_steps_js_1.HIRE.local, one.id, { hours_used: '280' });
            strict_1.default.deepEqual(await figures(w, one.id), [1, 2, 3, 264, 16]);
            strict_1.default.equal(await one.generate(), 'succeeded');
            const billed = await one.amounts();
            const invoice = await one.issue('2027-07-20');
            // Really back a day and an hour earlier: a started day is a day.
            await correctBack(one.id, '2027-07-19T08:00');
            strict_1.default.deepEqual(await figures(w, one.id), [1, 2, 2, 256, 24]);
            await correctBack(one.id, '2027-07-19T09:05');
            strict_1.default.deepEqual(await figures(w, one.id), [1, 2, 3, 264, 16]);
            await correctBack(one.id, '2027-07-03T09:00');
            strict_1.default.deepEqual(await figures(w, one.id), [1, 0, 0, 160, 120]);
            strict_1.default.deepEqual(await one.amounts(), billed);
            strict_1.default.equal(await w.state(proof_hire_price_js_1.INVOICE, invoice), 'open');
        });
        await t.test('an exchange is one time; who may not see bookings reads Hidden', async () => {
            const [first, second] = [await h.pump('G-1'), await h.pump('G-2')];
            const one = await h.hire(facts_of_dates_steps_js_1.HIRE, alder, '2027-08-03T09:00', '2027-08-20T09:00', first);
            await one.book();
            await one.out();
            await one.exchange('2027-08-05T12:00', second);
            // The first one is back, the second still out: no time yet.
            strict_1.default.deepEqual((await figures(w, one.id)).slice(0, 4), [null, null, null, null], 'a time of a booking that is still out');
            await one.back('2027-08-20T09:00');
            strict_1.default.deepEqual((await figures(w, one.id)).slice(0, 4), [0, 2, 3, 104]);
            // The database decides once more, for itself, by the bookings' own right.
            const asked = async (permission, company = agent_world_js_1.COMPANY) => {
                const client = await w.pool.connect();
                try {
                    await client.query('BEGIN');
                    const { rows: who } = await client.query(`SELECT m.tenant_id::text AS t, m.environment_id::text AS e, m.principal_id::text AS p
               FROM platform.current_policy_memberships m
               JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE g.permission_id=$1 AND g.resource_id=$2 AND m.revoked_at IS NULL LIMIT 1`, [READ, (0, proof_world_js_1.entity)(facts_of_dates_steps_js_1.HIRE.local)]);
                    await client.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)`, [who[0].t, who[0].e, who[0].p]);
                    const { rows } = await client.query('SELECT * FROM platform.booking_moments_for_records($1,$2,$3,$4,$5)', [permission, (0, proof_world_js_1.entity)(facts_of_dates_steps_js_1.HIRE.local), facts_of_dates_steps_js_1.HIRE_SLOT, [one.id], [company]]);
                    return rows;
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            const { rows: grants } = await w.pool.query(`SELECT DISTINCT permission_id AS id FROM platform.current_policy_permission_grants WHERE resource_id=$1 AND permission_id LIKE '%booking%'`, [(0, proof_world_js_1.entity)(facts_of_dates_steps_js_1.HIRE.local)]);
            const READ = grants.find(({ id }) => /bookings/u.test(id)).id;
            const [mine] = await asked(READ);
            strict_1.default.equal(mine.whole, true);
            strict_1.default.deepEqual(await asked(`${proof_world_js_1.N}permission.nobody_has_this`), [], 'somebody without the right read the bookings');
            // Another company's name on it finds nothing of it.
            const other = '00000000-0000-4000-8000-00000000abcd';
            for (const row of await asked(READ, other))
                strict_1.default.equal(row.out_at, null, 'read under another company');
        });
        await t.test('dates people type: of the record, of its contract, of its header', async () => {
            const contract = await w.create(facts_of_dates_steps_js_1.CONTRACT, {
                name: 'Yearly',
                began: '2026-01-31',
            });
            const visit = await w.create(facts_of_dates_steps_js_1.VISIT, { name: 'Press', out: '2026-06-03', back: '2026-07-20' }, { contract });
            const read = async () => {
                const { values } = await w.world.read(facts_of_dates_steps_js_1.VISIT, visit);
                return ['hours_allowed', 'contract_months'].map((name) => values[(0, proof_world_js_1.field)(`${facts_of_dates_steps_js_1.VISIT}_${name}`)] == null
                    ? null
                    : Number(values[(0, proof_world_js_1.field)(`${facts_of_dates_steps_js_1.VISIT}_${name}`)]));
            };
            strict_1.default.deepEqual(await read(), [264, 5]);
            const line = await w.create(facts_of_dates_steps_js_1.VISIT_LINES, { line_number: '1', machine: 'Press', checked: '2026-06-24' }, { parent: visit });
            const weeks = async () => {
                const { values } = await w.world.read(facts_of_dates_steps_js_1.VISIT_LINES, line);
                const value = values[(0, proof_world_js_1.field)(`${facts_of_dates_steps_js_1.VISIT_LINES}_weeks_before_the_check`)];
                return value == null ? null : Number(value);
            };
            strict_1.default.equal(await weeks(), 3);
            // Corrected: the record's own at once, and its lines with it.
            await w.edit(facts_of_dates_steps_js_1.VISIT, visit, { out: '2026-06-10' });
            strict_1.default.deepEqual(await read(), [160 + 40 + 24, 5]);
            strict_1.default.equal(await weeks(), 2);
            await w.edit(facts_of_dates_steps_js_1.VISIT, visit, { back: '2026-06-09' });
            strict_1.default.deepEqual(await read(), [null, 4]);
            // A contract corrected by itself is read at the next save of the visit.
            await w.edit(facts_of_dates_steps_js_1.CONTRACT, contract, { began: '2026-03-31' });
            strict_1.default.deepEqual(await read(), [null, 4]);
            await w.edit(facts_of_dates_steps_js_1.VISIT, visit, { back: '2026-07-20' });
            strict_1.default.deepEqual(await read(), [224, 3]);
        });
    });
});
