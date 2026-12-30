"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-177 (estimate 448 s)
/**
 * HIRE-RIGHT-1, as a person meets it, on hires of pumps that are stock: a
 * hand-over typed late on the record's own page and who had the pump since; a
 * stage that lets a booking for later stand, added in Customize to a company
 * that runs, taken back and added again; one press twice; another record's
 * booking.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_slot_period_js_1 = require("../../packages/customization/src/booking-slot-period.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const stage = (local) => `${proof_world_js_1.N}state.${proof_hire_stock_js_1.PUMP}_${local}`;
/** The stages that stop a booking, with or without one that passes. */
const stages = (passes) => ({
    name: passes ? 'In repair can be booked for later' : 'In repair stops all',
    draft: (authored) => {
        const targets = (0, booking_rules_js_1.bookingRuleTargets)(authored);
        const block = targets.blocks.find((t) => t.resourceEntity === (0, proof_world_js_1.entity)(proof_hire_stock_js_1.PUMP));
        const { predicate } = block.current;
        return {
            kind: 'changeSet',
            patches: (0, booking_rules_js_1.draftResourceStatusChange)(targets, (0, proof_world_js_1.entity)(proof_hire_stock_js_1.PUMP), {
                fieldId: String(predicate.fieldId),
                values: predicate.values,
                ...(passes && { later: [stage('in_repair')] }),
            }),
        };
    },
});
/** Loans book a pump too, for dates that may be left empty; no rule reads them. */
const LOAN = 'custom_loans';
const loans = [
    {
        name: 'Loans',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Loans', [{ label: 'Name', type: 'text', required: true }]),
            ...['Starts at', 'Ends at'].map((label) => ({
                kind: 'addDateTimeField',
                schemaVersion: 'northstar.date-time-field/v1',
                target: { kind: 'tenantRecordType', recordTypeId: (0, proof_world_js_1.entity)(LOAN) },
                fieldId: `${proof_world_js_1.N}field.${LOAN}_${label.toLowerCase().replace(' ', '_')}`,
                label,
                required: false,
                zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
            })),
        ]),
    },
    {
        name: 'A loan books one pump',
        draft: (authored) => (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(authored), (0, index_js_1.bookingOwnerTargets)(authored), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: (0, proof_world_js_1.entity)(LOAN),
                resourceEntityId: (0, proof_world_js_1.entity)(proof_hire_stock_js_1.PUMP),
                role: 'pump',
                roleLabel: 'Pump',
            },
        }),
    },
    {
        name: 'Hold takes its hours from the dates of the loan',
        draft: (authored) => {
            const targets = (0, booking_slot_period_js_1.slotPeriodTargets)(authored);
            return (0, booking_slot_period_js_1.draftSlotPeriod)(targets, {
                action: 'takePeriod',
                slotId: targets.find((t) => t.ownerLabel === 'Loans').slotId,
                start: `${proof_world_js_1.N}field.${LOAN}_starts_at`,
                end: `${proof_world_js_1.N}field.${LOAN}_ends_at`,
            });
        },
    },
];
(0, node_test_1.default)('late hand-overs and bookings for later', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('hire-right', [...proof_hire_stock_js_1.STOCK_STEPS, stages(false), ...loans], async (w) => {
        await w.books();
        const alder = await w.party('Alder');
        const birk = await w.party('Birk');
        const today = (0, proof_hire_price_js_1.later)(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
        const day = (n, time = '09:00') => (0, proof_hire_price_js_1.later)(today, n).slice(0, 11) + time;
        const y = await (0, proof_hire_stock_js_1.stocked)(w, {
            since: new Date((0, proof_world_js_1.at)(day(-6))).toISOString(),
        });
        const holder = await y.hire(alder, day(-6), day(-5));
        await w.publish(proof_hire_stock_js_1.HIRE, holder.id, 'Hire rate', {
            day: '90',
            week: '330',
            fourWeek: '840',
        });
        const booked = async (customer, pump, from, to, of = y) => {
            await w.clock(day(-6, '10:00'));
            const one = await of.booked(customer, pump, day(from), day(to));
            await w.clock(Date.now());
            return one;
        };
        const page = (id, type = proof_hire_stock_js_1.HIRE) => (0, booking_edges_world_js_1.pageOf)(w.world, type, id);
        const note = `${proof_world_js_1.N}input.${proof_hire_stock_js_1.HIRE}_pump_start_reason`;
        /** Opened, typed, reviewed and confirmed, as a person does it. */
        const handOver = async (id, civil) => {
            const task = page(id);
            await task.post('pump_start');
            const review = await task.post('pump_start', {
                taskStage: 'prepare',
                bookingWhen: civil,
                [note]: 'Written down later',
            });
            const prepared = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
            return {
                review: (0, proof_world_js_1.words)(review),
                answer: prepared
                    ? (0, proof_world_js_1.words)(await task.post('pump_start', {
                        taskStage: 'confirm',
                        preparedId: prepared,
                    }))
                    : '',
            };
        };
        await t.test('a hand-over typed after the agreed end is recorded on the page, before and after the clock settled it', async () => {
            for (const settled of [false, true]) {
                // Pumps of its own each time: none is booked in its own past.
                const set = settled
                    ? await (0, proof_hire_stock_js_1.stocked)(w, {
                        code: '-S',
                        since: new Date((0, proof_world_js_1.at)(day(-6))).toISOString(),
                    })
                    : y;
                const one = await booked(alder, set.p1, -4, -3, set);
                if (settled) {
                    await w.pool.query('SELECT platform.booking_sweep_due(128)');
                    const { rows } = await w.pool.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [one.booking().bookingId]);
                    strict_1.default.deepEqual(rows, [{ state: 'noShow' }]);
                }
                const { review, answer } = await handOver(one.id, day(-4, settled ? '15:00' : '09:00'));
                strict_1.default.match(review, /Handed over on /u);
                strict_1.default.doesNotMatch(answer, /changed since you opened it/u);
                strict_1.default.equal(await set.pieces(), '2/1');
                const actions = (0, proof_world_js_1.words)(await page(one.id).actions());
                strict_1.default.ok(!actions.includes('Hand over Pump'), actions);
                // Every step after it takes the booking as any other.
                const { rows } = await w.pool.query('SELECT revision::int FROM platform.booking_commitments WHERE booking_id=$1', [one.booking().bookingId]);
                const back = await w.world.runtime.entry
                    .run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.world.runtime.operationGateway.previewUnitStock(view, `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.HIRE}_pump_return`, one.id, one.booking().bookingId, agent_world_js_1.COMPANY))
                    .catch(() => null);
                await w.press(`${proof_hire_stock_js_1.HIRE}_pump_return`, await w.onRecord(proof_hire_stock_js_1.HIRE, one.id, {
                    bookingId: one.booking().bookingId,
                    bookingRevision: rows[0].revision,
                    effectiveAt: new Date((0, proof_world_js_1.at)(day(-2))).toISOString(),
                    reason: 'Written down later',
                    ...(back?.arguments ?? {}),
                }));
                strict_1.default.equal(await set.pieces(), '3/0');
                strict_1.default.equal(await one.generate(), 'succeeded');
                strict_1.default.deepEqual(await one.amounts(), ['180.00']);
                strict_1.default.equal(await one.generate(), 'succeeded');
                strict_1.default.deepEqual(await one.amounts(), ['180.00']);
            }
        });
        await t.test('who had the pump since is named, and nothing is changed', async () => {
            const one = await booked(alder, y.p2, -5, -4);
            const next = await booked(birk, y.p2, -3, 3);
            await next.out(new Date((0, proof_world_js_1.at)(day(-3))).toISOString());
            const before = await y.pieces();
            const { answer } = await handOver(one.id, day(-5));
            strict_1.default.match(answer, /P-2 was with another booking, or kept for one, since that time \(out .* by Hires Hire from .*\)\. Nothing was changed\./u);
            strict_1.default.equal(await y.pieces(), before);
        });
        await t.test('the same press twice is one hand-over; another record’s booking is none', async () => {
            const one = await booked(alder, y.p3, -5, -4);
            const other = await y.hire(birk, day(-5), day(-4));
            await other.move('agree');
            const of = one.booking();
            const reviewed = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.world.runtime.operationGateway.previewUnitStock(view, `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.HIRE}_pump_start`, one.id, of.bookingId, agent_world_js_1.COMPANY));
            const args = {
                bookingId: of.bookingId,
                bookingRevision: of.revision,
                effectiveAt: new Date((0, proof_world_js_1.at)(day(-5))).toISOString(),
                reason: 'Written down later',
                ...reviewed.arguments,
            };
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.press(`${proof_hire_stock_js_1.HIRE}_pump_start`, await w.onRecord(proof_hire_stock_js_1.HIRE, other.id, args))), /booking\.endpointUnavailable/u);
            const before = await y.pieces();
            const input = await w.onRecord(proof_hire_stock_js_1.HIRE, one.id, args);
            const idempotencyKey = (0, node_crypto_1.randomUUID)();
            const press = () => w.world.invoke(`${proof_hire_stock_js_1.HIRE}_pump_start`, input, {
                idempotencyKey,
            });
            const [first, again] = [await press(), await press()];
            strict_1.default.deepEqual(again.capabilityResult, first.capabilityResult);
            const [at0, out0] = before.split('/').map(Number);
            strict_1.default.equal(await y.pieces(), `${String(at0 - 1)}/${String(out0 + 1)}`);
        });
        await t.test('booked for later while in repair: only once the owner says so, not after it is taken back, and again', async () => {
            const z = await (0, proof_hire_stock_js_1.stocked)(w, { code: '-R' });
            const hold = async (from, to) => {
                const one = await z.hire(alder, day(from), day(to));
                await one.move('agree');
                return { one, said: await (0, proof_hire_stock_js_1.refusal)(one.hold(z.p1)) };
            };
            await w.move(proof_hire_stock_js_1.PUMP, z.p1, 'send_to_repair');
            strict_1.default.match((await hold(7, 8)).said, /booking\.resourceBlocked/u);
            await w.ship([stages(true)]);
            const { one, said } = await hold(7, 8);
            strict_1.default.equal(said, 'done');
            await one.confirm();
            // The unit's own page says who waits, before the yes.
            await w.move(proof_hire_stock_js_1.PUMP, z.p1, 'back_in_service');
            const unit = await fetch(w.urlOf(proof_hire_stock_js_1.PUMP, z.p1), {
                method: 'POST',
                headers: {
                    cookie: 'northstar-demo-actor=manager',
                    origin: w.urlOf(proof_hire_stock_js_1.PUMP, z.p1).origin,
                },
                body: new URLSearchParams({
                    operationId: `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.PUMP}_action_send_to_repair`,
                    recordId: z.p1,
                    expectedRevision: String((await w.world.read(proof_hire_stock_js_1.PUMP, z.p1)).revision),
                }),
            });
            strict_1.default.match((0, proof_world_js_1.words)(await unit.text()), /P-1-R is booked: Hires Hire from .*, confirmed, .*You can still confirm\./u);
            await w.move(proof_hire_stock_js_1.PUMP, z.p1, 'send_to_repair');
            // An older design: nothing new for later, and what was booked stays.
            strict_1.default.equal((await w.service.rollback()).status, 'rolledBack');
            strict_1.default.match((await hold(10, 11)).said, /booking\.resourceBlocked/u);
            await w.clock(day(7));
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.out()), /booking\.resourceBlocked/u);
            await w.move(proof_hire_stock_js_1.PUMP, z.p1, 'back_in_service');
            await one.out();
            strict_1.default.equal(await z.pieces(), '2/1');
        });
        await t.test('the dates of a hire are its booking’s on its form too', async () => {
            await w.clock(day(-6, '10:00'));
            const z = await (0, proof_hire_stock_js_1.stocked)(w, {
                code: '-F',
                since: new Date((0, proof_world_js_1.at)(day(-6))).toISOString(),
            });
            const one = await z.hire(alder, day(2), day(4));
            await one.move('agree');
            const form = async () => {
                const url = w.urlOf(proof_hire_stock_js_1.HIRE, one.id);
                url.searchParams.set('surface', `${proof_world_js_1.N}surface.${proof_hire_stock_js_1.HIRE}_form`);
                return (await fetch(url, {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                })).text();
            };
            const field = `${proof_world_js_1.N}field.${proof_hire_stock_js_1.HIRE}_ends_at`;
            strict_1.default.ok((await form()).includes(field), 'the form has its end');
            await one.hold(z.p1);
            const kept = await form();
            strict_1.default.match(kept, /data-booked-dates/u);
            strict_1.default.doesNotMatch(kept, new RegExp(`name="[^"]*${field}`, 'u'));
            await one.cancel();
            await w.edit(proof_hire_stock_js_1.HIRE, one.id, { ends_at: (0, proof_world_js_1.when)(day(5)) });
        });
        await t.test('two people at once: a date is cleared or the unit is held, never both', async () => {
            await w.clock(Date.now());
            const z = await (0, proof_hire_stock_js_1.stocked)(w, { code: '-T' });
            const { rows: tables } = await w.pool.query(`SELECT e->>'physicalTableName' AS name
               FROM platform.active_release_pointers p
              CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.booking_projection(
                p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') e
              WHERE e->>'entityId'=$1`, [(0, proof_world_js_1.entity)(LOAN)]);
            // A statement waits at the gate before it has a lock of its own: the
            // edit after its checks, or the Hold with the hire's row in hand.
            const gate = 7_215_004;
            await w.pool.query(`CREATE FUNCTION public.hire_right_gate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
               BEGIN PERFORM pg_advisory_xact_lock_shared(${String(gate)}); RETURN NULL; END $$;
             GRANT EXECUTE ON FUNCTION public.hire_right_gate() TO PUBLIC;`);
            const waiting = async (what, wanted) => {
                for (let tries = 0; tries < 200; tries += 1) {
                    const { rows } = await w.pool.query(`SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND ${what}`);
                    if (rows[0].n >= wanted)
                        return true;
                    await new Promise((resolve) => setTimeout(resolve, 50));
                }
                return false;
            };
            const atGate = `locktype='advisory' AND objid=${String(gate)}`;
            const onRow = "locktype IN ('transactionid','tuple')";
            for (const [first, table, event] of [
                ['edit', `north_star_module."${tables[0].name}"`, 'UPDATE'],
                ['hold', 'platform.booking_commitments', 'INSERT'],
            ]) {
                // Its end is cleared: no rule reads it and no typed date is resolved,
                // so only the write's own row lock stands between the two.
                const loan = await w.create(LOAN, {
                    name: `Loan, ${first} first`,
                    starts_at: (0, proof_world_js_1.when)(day(2)),
                    ends_at: (0, proof_world_js_1.when)(day(4)),
                });
                await w.pool.query(`CREATE TRIGGER aaa_hire_right_gate BEFORE ${event} ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION public.hire_right_gate()`);
                const keeper = await w.pool.connect();
                let said;
                try {
                    await keeper.query('SELECT pg_advisory_lock($1)', [gate]);
                    const press = {
                        edit: () => (0, proof_hire_stock_js_1.refusal)(w.edit(LOAN, loan, { ends_at: null })),
                        hold: async () => (0, proof_hire_stock_js_1.refusal)(w.press(`${LOAN}_pump_hold`, await w.onRecord(LOAN, loan, {
                            resourceId: first === 'edit' ? z.p1 : z.p2,
                            quantity: '1',
                            interval: {
                                kind: 'time',
                                start: day(2),
                                end: day(4),
                            },
                        }))),
                    };
                    const started = press[first]();
                    strict_1.default.ok(await waiting(atGate, 1), `the ${first} never came`);
                    const other = press[first === 'edit' ? 'hold' : 'edit']();
                    // It waits for the row the first one has; or, with no lock on
                    // the row, it goes past and the two part.
                    await Promise.race([other, waiting(onRow, 1)]);
                    await keeper.query('SELECT pg_advisory_unlock($1)', [gate]);
                    said = await Promise.all([started, other]);
                }
                finally {
                    keeper.release();
                    await w.pool.query(`DROP TRIGGER aaa_hire_right_gate ON ${table}`);
                }
                strict_1.default.equal(said.filter((x) => x === 'done').length, 1, `the ${first} first, and both went through: ${said.join(' | ')}`);
                strict_1.default.match(said[1], first === 'edit'
                    ? /booking\.staleOwnerRevision/u
                    : /MODULE_BOOKED_DATE_KEPT/u);
            }
        });
        await t.test('a booking that is over keeps the dates while it can still be handed over, and no longer than that', async () => {
            const z = await (0, proof_hire_stock_js_1.stocked)(w, {
                code: '-O',
                since: new Date((0, proof_world_js_1.at)(day(-6))).toISOString(),
            });
            const dates = (id, to, from) => (0, proof_hire_stock_js_1.refusal)(w.edit(proof_hire_stock_js_1.HIRE, id, {
                ...(from && { starts_at: (0, proof_world_js_1.when)(from) }),
                ends_at: (0, proof_world_js_1.when)(to),
            }));
            const over = /MODULE_BOOKED_DATE_KEPT .*That booking is over and nothing was handed over: if Pump did go out, record that with Hand over first; if not, hold Pump for the new hours first/u;
            const one = await booked(alder, z.p1, -4, -3, z);
            const next = await booked(birk, z.p1, 2, 4, z);
            // Before the clock settled it, and after.
            strict_1.default.match(await dates(one.id, day(3)), over);
            await w.pool.query('SELECT platform.booking_sweep_due(128)');
            strict_1.default.match(await dates(one.id, day(3)), over, 'the end was typed past the next customer');
            const { answer } = await handOver(one.id, day(-4));
            strict_1.default.doesNotMatch(answer, /Nothing was changed/u);
            strict_1.default.equal(await z.pieces(), '2/1');
            strict_1.default.match(await dates(one.id, day(3)), /MODULE_BOOKED_DATE_KEPT/u);
            strict_1.default.ok(next.booking());
            // It really never went out: held for new hours, then the dates.
            const two = await booked(alder, z.p2, -4, -3, z);
            const old = two.booking();
            await w.pool.query('SELECT platform.booking_sweep_due(128)');
            const task = page(two.id);
            await task.post('pump_hold');
            const input = `${proof_world_js_1.N}input.${proof_hire_stock_js_1.HIRE}_pump_hold`;
            strict_1.default.match((0, proof_world_js_1.words)(await task.post('pump_hold', {
                taskStage: 'prepare',
                [`${input}_when:start`]: day(6),
                [`${input}_when:end`]: day(7),
                [`${input}_resource`]: z.p2,
            })), /The last booking here, for .*, is over and nothing was handed over\. Holding now closes it for good/u);
            await two.hold(z.p2, day(6), day(7));
            strict_1.default.equal(await dates(two.id, day(7), day(6)), 'done');
            // The old booking is behind it now, also once the new one is off.
            await two.cancel();
            const actions = (0, proof_world_js_1.words)(await page(two.id).actions());
            strict_1.default.ok(!actions.includes('Hand over Pump'), actions);
            // The page's own review stops at it; the engine does too, by itself.
            const reviewed = w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.world.runtime.operationGateway.previewUnitStock(view, `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.HIRE}_pump_start`, two.id, old.bookingId, agent_world_js_1.COMPANY));
            await strict_1.default.rejects(reviewed, /booking\.endpointUnavailable/u);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.press(`${proof_hire_stock_js_1.HIRE}_pump_start`, await w.onRecord(proof_hire_stock_js_1.HIRE, two.id, {
                bookingId: old.bookingId,
                bookingRevision: old.revision + 1,
                effectiveAt: new Date((0, proof_world_js_1.at)(day(-4))).toISOString(),
                reason: 'Written down later',
            }))), /booking\.closed/u, 'a booking the record has left behind was handed over');
            strict_1.default.equal(await dates(two.id, day(9)), 'done');
        });
    });
});
