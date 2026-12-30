"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-130 (estimate 497 s)
/**
 * BOOKED-STAGES-1 (review round 1, B1) on PostgreSQL: the hours really used
 * differ from the dates of a contracted record. Generate charges refuses and
 * names the way back; "Change the contract" is refused while the unit is out,
 * and once it is back the record is corrected, approved and contracted again
 * and the time is billed once. Closing says what is not billed yet.
 * Booking's decision clock is held by the test, as in
 * billing-binding-possession.test.ts; the approval is the asker's own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const move_unbilled_warning_js_1 = require("../../apps/web/src/move-unbilled-warning.js");
const booking_billing_hours_js_1 = require("../../apps/web/src/booking-billing-hours.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const id = (suffix) => 'northstar.app:' + suffix;
const ZONE = 'America/Edmonton';
const WAY = /It cannot be edited in its present stage: press “Change the contract” first\./u;
const ONLY = /^SEMANTIC_OPERATION_INPUT_INVALID: Nothing was drafted\. Charges are generated only while this record is “Contracted” or “Closed”; it is /u;
const FROM_QUOTE = /it is “Quote”\. Press “Approve”, then “Contract” first, each with the approval or signature it asks for\.$/u;
const NOTHING_MORE = 'After this nothing more can be billed for this record: not time that falls due later, and not a draft invoice that is not issued yet.';
/** Wall time in the business zone, `days` from today at `hour`. */
const wall = (days, hour) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: ZONE,
    dateStyle: 'short',
}).format(new Date(Date.now() + days * 86_400_000)) +
    `T${String(hour).padStart(2, '0')}:00`;
(0, node_test_1.default)('hours that differ from a contracted record are billed once it is changed, approved and contracted again', { timeout: 1_200_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('booked-stages-billing', async (f) => {
        const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
        /** One booked type with stages and its day price, live; its local ID. */
        const design = async (label, booked, early) => {
            const local = `custom_${label.toLowerCase()}`;
            const record = (0, index_js_1.draftBookedRecord)(base, {
                label,
                customer: { target: id('entity.party'), label: 'Customer' },
                booked: { newLabel: booked },
                stages: true,
                approval: { requesterMayDecide: true },
            });
            const made = (0, index_js_1.applyCustomizationPatches)(base, [record], undefined, true);
            strict_1.default.ok(made.status === 'applied', JSON.stringify(made));
            const price = (0, index_js_1.draftPriceRule)(made.authored, {
                record: id('entity.' + local),
                name: `${label} rate`,
                unit: 'day',
                schedule: 'end',
                currency: 'CAD',
                customer: id(`relation.${local}_customer`),
                currencyField: id(`field.${local}_currency`),
                start: id(`field.${local}_starts_at`),
                end: id(`field.${local}_ends_at`),
                zone: ZONE,
                slot: id(`slot.${local}_${booked.toLowerCase()}`),
                early,
                invoice: {
                    newLabel: `${label} invoice`,
                    prefix: label.slice(0, 2).toUpperCase(),
                },
            });
            const parts = (patch) => patch.patches;
            await f.live({
                kind: 'changeSet',
                patches: [...parts(record), ...parts(price)],
            });
            return local;
        };
        const visit = await design('Visit', 'Tool', 'actualEnd');
        const trip = await design('Trip', 'Van', 'agreedEnd');
        const { tenantId, environmentId } = f.staff;
        for (const local of [visit, trip])
            await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [
                tenantId,
                environmentId,
                f.principalId,
                id(`permission.${local}_approve_approve`),
                id('entity.' + local),
            ]);
        await f.pool.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
        await f.pool.query('INSERT INTO public.booking_test_clock VALUES (now())');
        await f.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        const instantOf = async (civil) => (await f.pool.query('SELECT ($1::timestamp AT TIME ZONE $2) AS at', [civil, ZONE])).rows[0].at;
        const clock = async (civil, minutes = 0) => f.pool.query('UPDATE public.booking_test_clock SET instant=$1', [
            new Date((await instantOf(civil)).getTime() + minutes * 60_000),
        ]);
        const world = f.world;
        const revisionOf = async (local, record) => (await world.read(local, record)).revision;
        const invoke = async (operation, local, record, more = {}) => world.invoke(operation, {
            recordId: record,
            expectedRevision: await revisionOf(local, record),
            ...more,
        });
        const said = (run) => run.then((r) => r.outcome, (e) => `${String(e.code)}: ${e.message}`);
        const move = (local, record, action) => said(invoke(`${local}_action_${action}`, local, record));
        const at = (civil) => ({
            schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
            civil,
        });
        const edit = (local, record, field, value) => said(invoke(`${local}_update`, local, record, {
            patch: { [id(`field.${local}_${field}`)]: value },
        }));
        const make = async (local, name, from, to) => (await world.create(local, {
            name,
            currency: 'CAD',
            starts_at: at(from),
            ends_at: at(to),
        }, { customer: f.morgan })).recordId;
        const approve = async (local, record) => {
            const login = new URL(f.databaseUrl);
            login.username = 'north_star_runtime';
            const pool = new pg_1.default.Pool({ connectionString: login.href });
            try {
                const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(pool);
                const context = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                    tenantId,
                    environmentId,
                    principalId: f.principalId,
                })).enter({});
                const target = {
                    operationId: id(`operation.${local}_action_approve`),
                    recordId: record,
                };
                const expectedRevision = await revisionOf(local, record);
                const approvalId = await f.app.runtime.entry.run({}, (view) => approvals.request(view, context, { ...target, expectedRevision }));
                strict_1.default.equal(await f.app.runtime.entry.run({}, (view) => approvals.decide(view, context, {
                    ...target,
                    approvalId,
                    decision: 'APPROVED',
                })), 'decided');
            }
            finally {
                await pool.end();
            }
            strict_1.default.equal(await move(local, record, 'approve'), 'succeeded');
        };
        const contract = async (local, record) => {
            await approve(local, record);
            strict_1.default.equal(await move(local, record, 'contract'), 'succeeded');
        };
        const publish = async (local, rate) => {
            const record = await make(local, 'Price', wall(-20, 9), wall(-19, 9));
            const query = id(`query.${local}_get`);
            const plan = await f.app.runtime.entry.run({}, (view) => {
                const [found] = f.app.runtime.ratePrices.plans(view, query);
                strict_1.default.ok(found, 'the record page offers no price');
                const drafted = f.app.runtime.ratePrices.propose(view, query, found.planId, { price: rate }, '2026-01-01', (0, node_crypto_1.randomUUID)());
                strict_1.default.ok('text' in drafted, JSON.stringify(drafted));
                return Promise.resolve({ ...found, text: drafted.text });
            });
            await invoke(`${local}_update`, local, record, {
                patch: { [plan.termsFieldId]: plan.text },
            });
            const published = await invoke(plan.publishOperationId.split(':operation.')[1], local, record);
            strict_1.default.equal(published.outcome, 'succeeded');
        };
        await publish(visit, '45');
        await publish(trip, '45');
        const press = async (local, role, record, verb, args) => (await invoke(`${local}_${role}_${verb}`, local, record, {
            arguments: args,
        })).capabilityResult;
        const step = (b) => ({
            bookingId: b.bookingId,
            bookingRevision: b.revision,
        });
        /** Held and confirmed for the record's own hours, then changed. */
        const booked = async (local, role, record, own, real) => {
            const unit = (await world.create(`custom_${role}`, { name: 'Unit' }))
                .recordId;
            const interval = ([start, end]) => ({
                kind: 'time',
                start,
                end,
            });
            await clock(real[0] < own[0] ? real[0] : own[0], -60);
            const held = await press(local, role, record, 'hold', {
                resourceId: unit,
                quantity: '1',
                interval: interval(own),
            });
            const confirmed = await press(local, role, record, 'confirm', step(held));
            return press(local, role, record, 'change_interval', {
                ...step(confirmed),
                interval: interval(real),
            });
        };
        const outAndBack = async (local, role, record, booking, out, back) => {
            await clock(out);
            const used = await press(local, role, record, 'start', {
                ...step(booking),
                reason: null,
            });
            strict_1.default.match(await move(local, record, 'change_the_contract'), /MODULE_MOVE_BOOKINGS_OPEN/u, 'the contract is changed while the unit is out');
            await clock(back);
            await press(local, role, record, 'return', {
                ...step(used),
                reason: null,
            });
        };
        const generateOf = async (local) => {
            const operation = await f.app.runtime.entry.run({}, (view) => {
                const { billingPlans } = view.projections.surface.payload;
                return Promise.resolve(billingPlans.find(({ bindings }) => bindings?.agreedInterval?.startFieldId ===
                    id(`field.${local}_starts_at`)).bindings.drafts.generateOperationId);
            });
            return operation.split(':operation.')[1];
        };
        const generate = async (local, record) => said(invoke(await generateOf(local), local, record));
        /** Refused in this stage, with the way on, and nothing drafted. */
        const notBilledHere = async (local, record, way) => {
            const answer = await (0, pool_of_one_js_1.onPoolOfOne)('a refused Generate charges', () => generate(local, record));
            strict_1.default.match(answer, ONLY, 'charges are generated in this stage');
            strict_1.default.match(answer, way);
            strict_1.default.deepEqual(await billed(record), []);
        };
        const billed = async (record) => (await f.pool.query(`SELECT l.cents::text AS cents FROM platform.billing_charge_lines l
               JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
              WHERE s.service_record=$1 ORDER BY l.line_id`, [record])).rows.map((row) => row.cents);
        const choosing = (view, earlyHandOver) => {
            const { surface } = view.projections;
            const payload = structuredClone(surface.payload);
            for (const { bindings } of payload.billingPlans)
                if (bindings?.arrearsSource)
                    Object.assign(bindings.arrearsSource, { earlyHandOver });
            return {
                ...view,
                projections: {
                    ...view.projections,
                    surface: { ...surface, payload },
                },
            };
        };
        const warned = async (local, role, record, hours, free = false, 
        /** EARLY-OUT-1: as if the rule said what an early hand-over charges. */
        earlyHandOver) => {
            const row = await world.read(local, record);
            const [start, end] = await Promise.all(hours.map(instantOf));
            return f.app.runtime.entry.run({}, (view) => Promise.resolve((0, booking_billing_hours_js_1.hoursNotBillable)(earlyHandOver ? choosing(view, earlyHandOver) : view, { entityId: id('entity.' + local), values: row.values }, id(`slot.${local}_${role}`), { start: start.getTime(), end: end.getTime() }, free)));
        };
        const pageOf = (local, record) => {
            const page = new URL('/', f.app.baseUrl);
            page.searchParams.set('surface', id(`surface.${local}_detail`));
            page.searchParams.set('record', record);
            page.searchParams.set(id(`parameter.${local}_get_legal_entity_scope`), customer_link_fixture_js_1.company);
            return page;
        };
        /** What the page says before a person confirms the action. */
        const confirming = async (local, record, action) => {
            const page = pageOf(local, record);
            const answer = await fetch(page, {
                method: 'POST',
                redirect: 'manual',
                headers: {
                    origin: page.origin,
                    cookie: 'northstar-demo-actor=manager',
                },
                body: new URLSearchParams({
                    operationId: id(`operation.${local}_action_${action}`),
                    recordId: record,
                    expectedRevision: String(await revisionOf(local, record)),
                }),
            });
            return answer.text();
        };
        /** The sentence for everybody, with no amount before it. */
        const onlyThatNothingMore = async (local, record) => {
            const page = await confirming(local, record, 'cancel_contract');
            strict_1.default.ok(page.includes(NOTHING_MORE), 'cancelling does not say that nothing more can be billed');
            strict_1.default.doesNotMatch(page, /Not billed yet: /u);
        };
        await t.test('picked up an hour early: refused, changed, then billed once', async () => {
            const own = [wall(-8, 9), wall(-5, 9)];
            const real = [wall(-8, 8), wall(-5, 9)];
            const record = await make(visit, 'Early', ...own);
            strict_1.default.equal(await warned(visit, 'tool', record, real), null, 'a quote');
            await contract(visit, record);
            strict_1.default.match((await warned(visit, 'tool', record, real)) ?? 'not said', /^The record starts at .*09:00\. These hours can be billed only after the record is changed: press “Change the contract” once it is back\.$/u);
            strict_1.default.equal(await warned(visit, 'tool', record, own), null);
            for (const choice of ['agreedStart', 'handOver'])
                strict_1.default.equal(await warned(visit, 'tool', record, real, false, choice), null, 'a rule that bills an early hand-over says it cannot be billed');
            strict_1.default.match((await warned(visit, 'tool', record, real, true)) ?? 'not said', /press “Change the contract” now, or later once it is back\.$/u);
            const booking = await booked(visit, 'tool', record, own, real);
            await outAndBack(visit, 'tool', record, booking, real[0], wall(-7, 8));
            const refusal = await generate(visit, record);
            strict_1.default.match(refusal, /billing\.possessionBeforeStart: /u);
            strict_1.default.match(refusal, WAY);
            strict_1.default.deepEqual(await billed(record), []);
            strict_1.default.equal(await move(visit, record, 'change_the_contract'), 'succeeded', 'the contract cannot be changed');
            strict_1.default.match(await move(visit, record, 'approve'), /MODULE_MOVE_APPROVAL_REQUIRED/u);
            strict_1.default.equal(await edit(visit, record, 'starts_at', at(real[0])), 'succeeded');
            await notBilledHere(visit, record, FROM_QUOTE);
            await approve(visit, record);
            await notBilledHere(visit, record, /it is “Approved”\. Press “Contract” first, with the approval or signature it asks for\.$/u);
            strict_1.default.equal(await move(visit, record, 'contract'), 'succeeded');
            // Closing now would leave the time unbilled: the page says so.
            const closing = () => confirming(visit, record, 'close');
            strict_1.default.match(await closing(), /Not billed yet: CAD 45\.00 before tax\. Generate charges first, or after this\. You can still confirm\./u);
            // BATCH-258 (GENERATE-POOL-1): the limit and the quote are read on the
            // one connection the press holds, and the warning holds none.
            strict_1.default.match(await (0, pool_of_one_js_1.onPoolOfOne)('confirming Cancel contract', () => confirming(visit, record, 'cancel_contract')), /Not billed yet: CAD 45\.00 before tax\. .* After this nothing more can be billed/u);
            strict_1.default.equal(await (0, pool_of_one_js_1.onPoolOfOne)('Generate charges with a stage limit', () => generate(visit, record)), 'succeeded');
            strict_1.default.deepEqual(await billed(record), ['4500']);
            strict_1.default.doesNotMatch(await closing(), /Not billed yet: CAD/u);
            strict_1.default.equal(await move(visit, record, 'close'), 'succeeded');
        });
        await t.test('extended, and charged until the agreed end: refused, changed, then billed once', async () => {
            const own = [wall(-8, 9), wall(-6, 9)];
            const real = [wall(-8, 9), wall(-4, 9)];
            const record = await make(trip, 'Longer', ...own);
            await contract(trip, record);
            strict_1.default.match((await warned(trip, 'van', record, real)) ?? 'not said', /^The record ends at .*09:00\. If it comes back before the later of the two ends, these hours can be billed only after the record is changed/u);
            // The choice about an early start says nothing about the end.
            strict_1.default.match((await warned(trip, 'van', record, [wall(-8, 8), real[1]], false, 'handOver')) ?? 'not said', /^The record ends at .*09:00\. /u);
            const booking = await booked(trip, 'van', record, own, real);
            await outAndBack(trip, 'van', record, booking, real[0], wall(-5, 9));
            const refusal = await generate(trip, record);
            strict_1.default.match(refusal, /billing\.agreedEndDiffersFromBooking: /u);
            strict_1.default.match(refusal, WAY);
            strict_1.default.equal(await move(trip, record, 'change_the_contract'), 'succeeded', 'the contract cannot be changed');
            strict_1.default.equal(await edit(trip, record, 'ends_at', at(real[1])), 'succeeded');
            await notBilledHere(trip, record, FROM_QUOTE);
            await contract(trip, record);
            strict_1.default.equal(await generate(trip, record), 'succeeded');
            strict_1.default.deepEqual(await billed(record), ['18000']);
        });
        await t.test('Generate and Change the contract at the same moment: nothing is drafted from the Quote, then billed once', async () => {
            const own = [wall(-8, 9), wall(-5, 9)];
            const record = await make(visit, 'Same moment', ...own);
            await contract(visit, record);
            const booking = await booked(visit, 'tool', record, own, own);
            await outAndBack(visit, 'tool', record, booking, own[0], wall(-7, 9));
            strict_1.default.match(await confirming(visit, record, 'cancel_contract'), /Not billed yet: CAD 45\.00 before tax\. Generate charges first and issue the invoice\. After this nothing more can be billed for this record: /u);
            // The move waits first for the record's row, Generate behind it.
            const holder = await f.pool.connect();
            const waiting = async (count) => {
                for (let k = 0; k < 200; k += 1) {
                    const { rows } = await f.pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
                    if (rows[0].n >= count)
                        return;
                    await new Promise((done) => setTimeout(done, 50));
                }
                strict_1.default.fail(`${String(count)} requests never waited for the row`);
            };
            const table = (await f.pool.query(`SELECT format('%I.%I',n.nspname,c.relname) AS name FROM pg_class c
                 JOIN pg_namespace n ON n.oid=c.relnamespace
                 JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='record_id'
                 JOIN pg_attribute k ON k.attrelid=c.oid AND k.attname='archived_at'
                WHERE c.relkind='r'`)).rows;
            await holder.query('BEGIN');
            let change;
            let charge;
            try {
                let held = 0;
                for (const { name } of table)
                    held +=
                        (await holder.query(`SELECT 1 FROM ${name} WHERE record_id=$1 FOR UPDATE`, [record])).rowCount ?? 0;
                strict_1.default.ok(held > 0, 'the record has no row to wait for');
                change = move(visit, record, 'change_the_contract');
                await waiting(1);
                charge = generate(visit, record);
                await waiting(2);
            }
            finally {
                await holder.query('ROLLBACK');
                holder.release();
            }
            strict_1.default.equal(await change, 'succeeded');
            strict_1.default.match(await charge, /SEMANTIC_OPERATION_INPUT_INVALID/u);
            strict_1.default.deepEqual(await billed(record), []);
            await notBilledHere(visit, record, FROM_QUOTE);
            // BATCH-258 (BILL-AT-CAP-1): "Ready to bill" says why a quote is not
            // charged, in the stage's own words, and Cancel still names the amount.
            const list = new URL('/', f.app.baseUrl);
            list.searchParams.set('surface', id(`surface.${visit}_list`));
            list.searchParams.set(id(`parameter.${visit}_list_legal_entity_scope`), customer_link_fixture_js_1.company);
            list.searchParams.set('ready', '1');
            const ready = await fetch(list, {
                headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const stopped = /<section class="panel" aria-label="Not charged now">[\s\S]*?<\/section>/u.exec(await ready.text())?.[0] ?? '';
            strict_1.default.ok(stopped.includes(record) &&
                /Charges are generated only while this record is “Contracted” or “Closed”; it is “Quote”\./u.test(stopped), 'the list does not say why a quote is not charged: ' + stopped);
            strict_1.default.match(await confirming(visit, record, 'cancel_quote'), /Not billed yet: CAD 45\.00 before tax\. Charges are generated only while this record is “Contracted” or “Closed”: after this it can never be billed\. You can still confirm\./u);
            await contract(visit, record);
            strict_1.default.equal(await generate(visit, record), 'succeeded');
            strict_1.default.deepEqual(await billed(record), ['4500']);
            strict_1.default.equal(await generate(visit, record), 'succeeded');
            strict_1.default.deepEqual(await billed(record), ['4500']);
            // On a draft nobody issued, nothing is "not billed yet"; it is lost
            // all the same. Closing changes nothing, and says nothing.
            await onlyThatNothingMore(visit, record);
            strict_1.default.doesNotMatch(await confirming(visit, record, 'close'), /can be billed for this record/u);
        });
        await t.test('back before the agreed end: cancelling says that nothing more can be billed', async () => {
            const own = [wall(-2, 9), wall(2, 9)];
            const record = await make(trip, 'Early back', ...own);
            await contract(trip, record);
            const booking = await booked(trip, 'van', record, own, own);
            await outAndBack(trip, 'van', record, booking, own[0], wall(-1, 9));
            await onlyThatNothingMore(trip, record);
        });
        await t.test('said to a person who may not see the amount, and before a later stage', async () => {
            const said = (from, to, reason) => f.app.runtime.entry.run({}, (view) => {
                // As another design would: Cancelled leads on to a stage Filed.
                const operation = structuredClone(view.projections.operation);
                const cancel = operation.payload.operations.find((o) => o.operationId ===
                    id(`operation.${visit}_action_cancel_contract`));
                const effect = cancel.effect;
                const file = {
                    ...structuredClone(cancel),
                    operationId: id(`operation.${visit}_action_file`),
                    label: 'File',
                    effect: {
                        ...effect,
                        fromStateId: effect.toStateId,
                        toStateId: id(`state.${visit}_filed`),
                    },
                };
                // In this form's own design Cancelled is the end.
                if (reason === undefined &&
                    ['contracted', 'cancelled'].includes(from))
                    operation.payload.operations.push(file);
                return (0, move_unbilled_warning_js_1.moveUnbilledWarning)({
                    ...view,
                    projections: { ...view.projections, operation },
                }, {
                    quoteFor: () => id(`query.${visit}_get`),
                    read: (_, { records: [row] }) => Promise.resolve(reason === undefined
                        ? { status: 'withheld' }
                        : {
                            status: 'read',
                            cells: {
                                [row.recordId]: { status: 'refused', reason },
                            },
                        }),
                }, {
                    entityId: id('entity.' + visit),
                    operationId: id(`operation.${visit}_action_${to}`),
                    recordId: (0, node_crypto_1.randomUUID)(),
                    revision: 1,
                    company: customer_link_fixture_js_1.company,
                }).then((line) => `${from}: ${line ?? 'nothing'}`);
            });
            strict_1.default.equal(await said('contracted', 'cancel_contract'), `contracted: ${NOTHING_MORE} You can still confirm.`);
            strict_1.default.equal(await said('contracted', 'close'), 'contracted: nothing');
            strict_1.default.equal(await said('contracted', 'change_the_contract'), 'contracted: nothing');
            strict_1.default.equal(await said('cancelled', 'file'), 'cancelled: nothing');
            // A quote or an approved record could still have come to be billed.
            for (const from of ['quote', 'approved']) {
                strict_1.default.equal(await said(from, 'cancel_' + from), `${from}: Whether everything is billed is not shown to you. After this nothing more can be billed for this record. You can still confirm.`);
                strict_1.default.equal(await said(from, 'cancel_' + from, 'Its hours differ.'), `${from}: What is not billed yet could not be worked out: Its hours differ. After this nothing more can be billed for this record. You can still confirm.`);
            }
        });
        await t.test('a cancelled record is never billed', async () => {
            const record = await make(visit, 'Gone', wall(-8, 9), wall(-5, 9));
            strict_1.default.equal(await move(visit, record, 'cancel_quote'), 'succeeded');
            await notBilledHere(visit, record, /it is “Cancelled”\. No action takes it to such a stage, so its charges can no longer be generated\.$/u);
        });
    });
});
