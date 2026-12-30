"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-408 (estimate 175 s)
/**
 * SERVICE-DUE-1 on the pages, over HTTP: the Due page and its choices, the
 * Due part of a record, the note beside a booking, and how long the page
 * takes over ten thousand records.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const due_fixture_js_1 = require("../helpers/due-fixture.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const due_world_js_1 = require("../helpers/due-world.js");
const RECORDS = 10_000;
(0, node_test_1.default)('what is due again on the pages', { timeout: 900_000 }, async (t) => {
    await (0, due_world_js_1.withDueWorld)('due-pages', async (w) => {
        const { today } = w;
        const page = async (path, status = 200) => {
            const response = await fetch(w.app.baseUrl + path, {
                headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const html = await response.text();
            strict_1.default.equal(response.status, status, html.slice(0, 600));
            return html;
        };
        const recordPage = (type, id) => page(`/?surface=${due_fixture_js_1.DUE_NS}:surface.custom_${type}_detail&record=${id}&${due_fixture_js_1.DUE_NS}:parameter.custom_${type}_get_legal_entity_scope=${w.company}`);
        const text = (html) => html.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');
        const press = await w.add('machine', { name: 'Press' });
        const mill = await w.add('machine', { name: 'Mill' });
        const plan = await w.add('plan', {
            name: 'Grease',
            every_hours: '50',
            last_done: (0, due_world_js_1.plusDays)(today, -30),
            last_hours: '100',
        }, { machine: press.recordId });
        await w.add('reading', { read_on: (0, due_world_js_1.plusDays)(today, -1), hours: '172.5' }, { machine: press.recordId });
        // Due in 28 to 31 days less 20: before a booking that ends in 25.
        const monthly = await w.add('plan', { name: 'Belts', months: '1', last_done: (0, due_world_js_1.plusDays)(today, -10) }, { machine: mill.recordId });
        /** One view of the list of what is due, with the count on each tab. */
        const due = async (label, more = '') => {
            const html = await page(`/?surface=${due_fixture_js_1.DUE_LIST}&view=${(0, due_fixture_js_1.dueView)(label)}&${due_fixture_js_1.DUE_NS}:parameter.custom_plan_list_legal_entity_scope=${w.company}${more}`);
            const count = (of) => Number(new RegExp(`data-view-id="${(0, due_fixture_js_1.dueView)(of)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`, 'u').exec(html)?.[1]);
            return { html, text: text(html), count };
        };
        await t.test('the list of what is due, its place and its views', async () => {
            const home = await page('/');
            strict_1.default.ok(home.includes(due_fixture_js_1.DUE_LIST), 'it is not in the menu');
            const all = await due('Everything');
            // Overdue 1, due soon 0, not known 2, not due yet 1.
            strict_1.default.deepEqual(['Overdue', 'Due soon', 'Due now', 'Everything'].map(all.count), [1, 0, 3, 4]);
            // 172.5 - 100 = 72.5 used of 50: 22.5 over, due at 150.
            strict_1.default.match(all.text, /Grease Service Press Overdue .*150 Hours -22\.5 Hours/u);
            strict_1.default.match(all.html, new RegExp(`record=${plan.recordId}`, 'u'));
            const now = await due('Due now');
            strict_1.default.match(now.text, /Grease/u);
            strict_1.default.doesNotMatch(now.text, /Belts/u);
            strict_1.default.match(now.text, /No day it was last done/u);
            // What is not a view of it is not opened as one.
            const nonsense = await due('nonsense');
            strict_1.default.doesNotMatch(nonsense.html, /data-view-id="[^"]*nonsense/u);
        });
        await t.test('the record and what it is about', async () => {
            for (const html of [
                await recordPage('plan', plan.recordId),
                await recordPage('machine', press.recordId),
            ]) {
                strict_1.default.match(html, /data-known="northstar\.service:source\.due"/u);
                strict_1.default.match(text(html), /22\.5 over/u);
            }
            strict_1.default.doesNotMatch(text(await recordPage('machine', mill.recordId)), /Grease/u);
            // A type nothing is due on says nothing.
            const job = await w.add('job', {});
            strict_1.default.doesNotMatch(await recordPage('job', job.recordId), /northstar\.service:source\.due/u);
        });
        const hires = [];
        await t.test('beside a booking: due before it ends', async () => {
            const book = async (unit, from, to) => {
                const hire = await w.add('hire', {});
                const result = await w.world.invoke('custom_hire_machine_hold', {
                    recordId: hire.recordId,
                    expectedRevision: hire.revision,
                    arguments: {
                        resourceId: unit,
                        quantity: '1',
                        interval: {
                            kind: 'time',
                            start: `${(0, due_world_js_1.plusDays)(today, from)}T08:00`,
                            end: `${(0, due_world_js_1.plusDays)(today, to)}T17:00`,
                        },
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                hires.push(hire.recordId);
                return recordPage('hire', hire.recordId);
            };
            const { dueOn } = (await w.list({ record: { entityId: due_fixture_js_1.DUE.plan, id: monthly.recordId } })).rows[0];
            const daysTo = (Date.parse(dueOn) - Date.parse(today)) / 86_400_000;
            const note = /service:source\.before_booking_ends/u;
            // It ends the day before the belts are due: nothing is said.
            strict_1.default.doesNotMatch(await book(mill.recordId, 2, daysTo - 1), note);
            // It ends on the day itself.
            const late = await book(mill.recordId, daysTo, daysTo);
            strict_1.default.match(late, note);
            strict_1.default.match(text(late), new RegExp(`Mill is booked until ${dueOn}\\. .*Belts`, 'u'));
            // Its hours are not known, its months end inside the booking.
            const lathe = await w.add('machine', { name: 'Lathe' });
            const both = await w.add('plan', {
                name: 'Chain',
                months: '1',
                every_hours: '250',
                last_done: (0, due_world_js_1.plusDays)(today, -10),
            }, { machine: lathe.recordId });
            strict_1.default.equal((await w.list({ record: { entityId: due_fixture_js_1.DUE.plan, id: both.recordId } }))
                .rows[0].status, 'unknown');
            const chain = await book(lathe.recordId, 1, daysTo + 5);
            strict_1.default.match(chain, note, 'a day inside the booking was left out');
            strict_1.default.match(text(chain), new RegExp(`Chain .*${dueOn}`, 'u'));
            // Overdue is said whatever the booking's end.
            strict_1.default.match(text(await book(press.recordId, 1, 1)), /22\.5 over/u);
            strict_1.default.equal(due_fixture_js_1.HIRE, `${due_fixture_js_1.DUE_NS}:entity.custom_hire`);
        });
        await t.test('due on the thing itself, said as numbers', async () => {
            const saw = await w.add('machine', { name: 'Saw' });
            await w.add('reading', { read_on: (0, due_world_js_1.plusDays)(today, -2), hours: '500' }, { machine: saw.recordId });
            const row = async () => (await w.list({
                record: { entityId: due_fixture_js_1.DUE.machine, id: saw.recordId },
            })).rows[0];
            strict_1.default.equal((await row()).status, 'unknown');
            let job = await w.add('job', { done_on: (0, due_world_js_1.plusDays)(today, -360), hours: '10' }, { machine: saw.recordId });
            job = await w.press('custom_job_action_start', job);
            await w.press('custom_job_action_finish', job);
            // 365 - 360 = 5 days, within 30. 500 - 10 = 490 of 500.5: 10.5 left.
            const done = await row();
            strict_1.default.deepEqual([done.status, done.daysLeft, done.use?.used, done.use?.left], ['soon', 5, '490', '10.5']);
        });
        await t.test('what is not counted is said on the page', async () => {
            const drill = await w.add('machine', { name: 'Drill' });
            const p = await w.add('plan', { months: '0', last_done: (0, due_world_js_1.plusDays)(today, -9) }, { machine: drill.recordId });
            let job = await w.add('job', { name: 'May' }, { plan: p.recordId });
            job = await w.press('custom_job_action_start', job);
            await w.press('custom_job_action_finish', job);
            const html = text(await recordPage('plan', p.recordId));
            strict_1.default.match(html, /“May” is finished but not counted: it has no day/u);
            strict_1.default.match(html, /“Months” is 0: nothing can be due again after/u);
        });
        await t.test('without one list, each in turn, no other day', async () => {
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.admin,
                gateway: w.app.runtime.queryGateway,
                run: (work) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => work(view)),
                company: w.company,
            });
            strict_1.default.deepEqual(asked, ['northstar.due:source.due']);
        });
        await t.test('ten thousand records in under a second', async () => {
            // Copies of three stored rows, made by the test's own database login.
            const { table, column } = await w.tables();
            const copy = async (entity, from, set, series) => {
                const name = table(entity);
                const { rows } = await w.admin.query(`SELECT string_agg(quote_ident(attname), ',') AS list FROM pg_attribute
              WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`, [name]);
                const { list } = rows[0];
                await w.admin.query(`INSERT INTO ${name}(${list}) SELECT ${list
                    .split(',')
                    .map((c) => `(p).${c}`)
                    .join(',')}
               FROM (SELECT jsonb_populate_record(x, ${set}) AS p FROM ${name} x, ${series} WHERE x.record_id = '${from}') made`);
            };
            const uuid = (kind, n) => `md5('${kind}' || (${n})::text)::uuid`;
            const reading = await w.add('reading', { read_on: (0, due_world_js_1.plusDays)(today, -60), hours: '0' }, { machine: mill.recordId });
            const each = `generate_series(1, ${String(RECORDS)}) n`;
            await copy(due_fixture_js_1.DUE.machine, mill.recordId, `jsonb_build_object('record_id', ${uuid('m', 'n')})`, each);
            await copy(due_fixture_js_1.DUE.plan, plan.recordId, `jsonb_build_object('record_id', ${uuid('p', 'n')}, '${column(due_fixture_js_1.DUE.plan, due_fixture_js_1.DUE.relation('plan_machine'))}', ${uuid('m', 'n')},
             '${column(due_fixture_js_1.DUE.plan, due_fixture_js_1.DUE.field('plan_last_hours'))}', 0, '${column(due_fixture_js_1.DUE.plan, due_fixture_js_1.DUE.field('plan_every_hours'))}', 100)`, each);
            // Three readings a machine: 0, then n mod 60, then n mod 120.
            await copy(due_fixture_js_1.DUE.reading, reading.recordId, `jsonb_build_object('record_id', ${uuid('r', "n || '-' || k")}, '${column(due_fixture_js_1.DUE.reading, due_fixture_js_1.DUE.relation('reading_machine'))}', ${uuid('m', 'n')},
             '${column(due_fixture_js_1.DUE.reading, due_fixture_js_1.DUE.field('reading_read_on'))}', DATE '${today}' - (4 - k),
             '${column(due_fixture_js_1.DUE.reading, due_fixture_js_1.DUE.field('reading_hours'))}', CASE k WHEN 1 THEN 0 WHEN 2 THEN n % 60 ELSE n % 120 END)`, `${each}, generate_series(1, 3) k`);
            // By hand: of 10,000 with n mod 120 used of 100, 25 ahead of time.
            const used = Array.from({ length: RECORDS }, (_, i) => (i + 1) % 120);
            const want = {
                overdue: used.filter((u) => u > 100).length + 1,
                soon: used.filter((u) => u >= 75 && u <= 100).length + 1,
                later: used.filter((u) => u < 75).length + 1,
                // The machine's own rule: nobody said when any was last checked. And
                // Lathe and Drill, with a plan line each that cannot be told.
                unknown: RECORDS + 6,
            };
            const timed = async (label) => {
                const times = [];
                for (let k = 0; k < 5; k += 1) {
                    const from = node_perf_hooks_1.performance.now();
                    const all = await due('Everything');
                    times.push(node_perf_hooks_1.performance.now() - from);
                    strict_1.default.deepEqual({
                        overdue: all.count('Overdue'),
                        soon: all.count('Due soon'),
                        unknown: all.count('Due now') -
                            all.count('Overdue') -
                            all.count('Due soon'),
                        later: all.count('Everything') - all.count('Due now'),
                    }, want);
                    strict_1.default.match(all.text, /Page 1 of \d+/u);
                }
                t.diagnostic(`${label}: ${times.map((ms) => Math.round(ms)).join(', ')} ms`);
                return Math.max(...times);
            };
            const fresh = await timed('10,000 records, just loaded');
            for (const id of [due_fixture_js_1.DUE.machine, due_fixture_js_1.DUE.plan, due_fixture_js_1.DUE.reading])
                await w.admin.query(`ANALYZE ${table(id)}`);
            const settled = await timed('10,000 records, analysed');
            strict_1.default.ok(Math.max(fresh, settled) < 1000, `the list of what is due took ${String(Math.round(Math.max(fresh, settled)))} ms`);
        });
        await t.test('a booking says when an answer is withheld', async () => {
            const { rowCount } = await w.admin.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = transaction_timestamp()
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
              AND g.permission_id = '${due_fixture_js_1.DUE_NS}:permission.custom_plan_read'`);
            strict_1.default.ok(rowCount);
            const html = await recordPage('hire', hires.at(-1));
            strict_1.default.match(html, /service:source\.before_booking_ends/u, 'nothing was said');
            strict_1.default.match(text(html), /you may not open every list/u);
        });
    }, (0, due_fixture_js_1.dueRelease)((0, due_fixture_js_1.withDueList)((0, due_fixture_js_1.dueBookingChain)())));
});
(0, node_test_1.default)('a booked thing whose meter sits on another record', { timeout: 600_000 }, async () => {
    await (0, due_world_js_1.withDueWorld)('due-elsewhere', async (w) => {
        const { today } = w;
        const engine = await w.add('engine', {});
        const truck = await w.add('machine', { name: 'Truck' }, { engine: engine.recordId });
        const overhaul = async (day, hours) => {
            const made = await w.add('overhaul', { done_on: (0, due_world_js_1.plusDays)(today, day), engine_hours: hours }, { engine: engine.recordId, machine: truck.recordId });
            return made;
        };
        await w.press('custom_overhaul_action_finish', await overhaul(-90, '100'));
        // Read since, not finished: 400 - 100 = 300 of 250.
        await overhaul(-2, '400');
        const hire = await w.add('hire', {});
        const held = await w.world.invoke('custom_hire_machine_hold', {
            recordId: hire.recordId,
            expectedRevision: hire.revision,
            arguments: {
                resourceId: truck.recordId,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: `${(0, due_world_js_1.plusDays)(today, 20)}T08:00`,
                    end: `${(0, due_world_js_1.plusDays)(today, 22)}T17:00`,
                },
            },
        });
        strict_1.default.equal(held.outcome, 'succeeded', JSON.stringify(held));
        const page = async (type, id) => {
            const response = await fetch(`${w.app.baseUrl}/?surface=${due_fixture_js_1.DUE_NS}:surface.custom_${type}_detail&record=${id}&${due_fixture_js_1.DUE_NS}:parameter.custom_${type}_get_legal_entity_scope=${w.company}`, { headers: { cookie: 'northstar-demo-actor=manager' } });
            strict_1.default.equal(response.status, 200);
            return (await response.text())
                .replace(/<(?!section)[^>]+>/gu, ' ')
                .replace(/\s+/gu, ' ');
        };
        strict_1.default.match(await page('machine', truck.recordId), /at 350 Hours, 50 over/u);
        strict_1.default.match(await page('hire', hire.recordId), /service:source\.before_booking_ends.*Truck is booked until .*at 350 Hours, 50 over/u, 'the booking says nothing of what is overdue');
        // An Overhaul has no field for a new meter, so none is offered.
        const worn = await w.add('engine', {});
        const lorry = await w.add('machine', { name: 'Lorry' }, { engine: worn.recordId });
        const measured = (day, hours, reason) => w.add('overhaul', {
            name: `Overhaul at ${hours}`,
            done_on: (0, due_world_js_1.plusDays)(today, day),
            engine_hours: hours,
            ...(reason && { reason }),
        }, { engine: worn.recordId, machine: lorry.recordId });
        await measured(-90, '500');
        const low = await w.press('custom_overhaul_action_finish', await measured(-80, '3', 'x'));
        const { table, column } = await w.tables();
        const type = `${due_fixture_js_1.DUE_NS}:entity.custom_overhaul`;
        await w.admin.query(`UPDATE ${table(type)} SET "${column(type, due_fixture_js_1.DUE.field('overhaul_reason'))}" = NULL WHERE record_id = $1`, [low.recordId]);
        const unsaid = await page('machine', lorry.recordId);
        strict_1.default.match(unsaid, /The reading of “Overhaul at 3” on \S+ is lower than the one before it and does not say why, .* Say there why it is lower, or correct the wrong reading\./u);
        strict_1.default.doesNotMatch(unsaid, /meter is new/u);
        // Another one goes out, then the overdue one in its place: the note is
        // about the one that is out now, not the one that came back.
        const sound = await w.add('engine', {});
        const van = await w.add('machine', { name: 'Van' }, { engine: sound.recordId });
        await w.press('custom_overhaul_action_finish', await w.add('overhaul', { done_on: (0, due_world_js_1.plusDays)(today, -5), engine_hours: '10' }, {
            engine: sound.recordId,
            machine: van.recordId,
        }));
        const visit = await w.add('hire', {});
        const step = async (verb, args) => {
            const { revision } = await w.world.read('custom_hire', visit.recordId);
            const done = await w.world.invoke(`custom_hire_machine_${verb}`, {
                recordId: visit.recordId,
                expectedRevision: revision,
                arguments: args,
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const { bookingId, revision: bookingRevision } = done.capabilityResult;
            return { bookingId, bookingRevision };
        };
        let booking = await step('hold', {
            resourceId: van.recordId,
            quantity: '1',
            interval: {
                kind: 'now',
                end: `${(0, due_world_js_1.plusDays)(today, 7)}T17:00`,
            },
        });
        booking = await step('confirm', booking);
        booking = await step('start', { ...booking, reason: null });
        strict_1.default.doesNotMatch(await page('hire', visit.recordId), /service:source\.before_booking_ends/u);
        booking = await step('exchange', {
            ...booking,
            replacementResourceId: truck.recordId,
            reason: null,
        });
        strict_1.default.match(await page('hire', visit.recordId), /service:source\.before_booking_ends.*Truck is booked until .*at 350 Hours, 50 over/u, 'the note is not about the one that is out now');
        await step('exchange', {
            ...booking,
            replacementResourceId: van.recordId,
            reason: null,
        });
        strict_1.default.doesNotMatch(await page('hire', visit.recordId), /service:source\.before_booking_ends/u, 'the note is still about the one that came back');
    }, (0, due_fixture_js_1.dueRelease)((0, due_fixture_js_1.dueBookingChain)((0, due_fixture_js_1.engineDue)(), true)));
});
