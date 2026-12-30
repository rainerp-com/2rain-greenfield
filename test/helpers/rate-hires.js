"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.databaseSize = exports.withHires = exports.controls = exports.words = exports.FOUR = exports.RATES = exports.DAY = exports.HOUR = exports.VISITS = exports.UNITS = void 0;
/**
 * RATE-CARD-1 and RATE-START-1 on PostgreSQL: record types and price rules
 * with several time prices, drafted as the owner's two forms draft them,
 * priced on the record's page and billed through its Generate charges for the
 * time between hand-over and return. Moved here from rate-card.test.ts.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const hire_design_js_1 = require("./hire-design.js");
Object.defineProperty(exports, "UNITS", { enumerable: true, get: function () { return hire_design_js_1.UNITS; } });
Object.defineProperty(exports, "VISITS", { enumerable: true, get: function () { return hire_design_js_1.VISITS; } });
const postgres_js_1 = require("./postgres.js");
const press_followed_js_1 = require("./press-followed.js");
const NS = 'northstar.app:';
exports.HOUR = 3_600_000;
exports.DAY = 24 * exports.HOUR;
exports.RATES = ['25', '100', '400', '1000'];
exports.FOUR = {
    units: ['hour', 'day', 'week', 'month'],
    prices: exports.RATES,
};
const words = (html) => html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\s+/gu, ' ');
exports.words = words;
const controls = (html, ...markers) => {
    const form = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
        .map((m) => m[0])
        .find((f) => markers.every((marker) => f.includes(marker)));
    strict_1.default.ok(form, `no form with ${markers.join()}: ${(0, exports.words)(html).slice(0, 1500)}`);
    return Object.fromEntries([...form.matchAll(/<input[^>]*name="([^"]+)"[^>]*>/gu)].map((m) => [
        m[1],
        /value="([^"]*)"/u.exec(m[0])?.[1]?.replace(/&quot;/gu, '"') ?? '',
    ]));
};
exports.controls = controls;
const instant = (civil) => {
    const read = (0, date_time_field_js_1.resolveTypedEntry)(civil, hire_design_js_1.ZONE);
    strict_1.default.ok(read.status === 'resolved', civil);
    return Date.parse(read.instant);
};
/** The wall clock of the zone, `ms` after a wall-clock time. */
const after = (civil, ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: hire_design_js_1.ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    })
        .formatToParts(new Date(instant(civil) + ms))
        .map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
/** The application with these rules live; `types[0]` brings the invoice.
 * `eachPeriod`: month by month from the agreed start, not one stretch. */
async function openHires({ connection, pool }, name, types, eachPeriod, { unitRates, onTestClock, credits, payments, visits, more, prepared, followed, } = {}) {
    const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: name,
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const opened = await (0, composition_root_js_1.openCustomizeService)(options);
    const close = async () => {
        await opened.close();
        await app.close();
    };
    try {
        const drafts = (types) => (0, hire_design_js_1.composeHires)(types, eachPeriod, {
            ...(unitRates && { unitRates }),
            ...(credits && { credits }),
            ...(payments && { payments }),
            ...(visits && { visits }),
            ...(more && { more }),
            ...(prepared && { prepared }),
        });
        const ship = async (patches) => {
            if (!patches.length)
                return;
            const change = await opened.service.draft(patches.length === 1 ? patches[0] : { kind: 'changeSet', patches }, 'visualBuilder');
            strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
            await opened.service.approve(change.patchId);
            strict_1.default.equal((await opened.service.activate(change.patchId)).status, 'activated');
        };
        const { first, second } = drafts(types);
        await ship(first);
        await ship(second);
        // Booking's decision clock, held by the test.
        const startClock = async (at) => {
            await pool.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
            await pool.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
                at,
            ]);
        };
        await startClock(new Date());
        /** The clock is no table of a release, so it is put away meanwhile. */
        const releasing = async (run) => {
            const { rows } = await pool.query('SELECT instant FROM public.booking_test_clock');
            await pool.query('DROP TABLE public.booking_test_clock');
            await run();
            await startClock(rows[0].instant);
        };
        /** The last change taken back, and the later rules made again under their
         * names. */
        const rollBack = () => releasing(async () => strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack'));
        const makeAgain = (types) => releasing(() => ship(drafts(types).second));
        const remake = async (types) => {
            await rollBack();
            await makeAgain(types);
        };
        /** REPEAT-BILL-1: one more change live. */
        const change = (patches) => releasing(() => ship(patches));
        await pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        if (onTestClock)
            for (const name of [
                'billing_quote_terms',
                'billing_quote_terms_page',
                'billing_quote_terms_for',
            ]) {
                const { rows } = await pool.query(`SELECT pg_get_functiondef(p.oid) AS sql FROM pg_proc p
            WHERE p.pronamespace='platform'::regnamespace AND p.proname=$1`, [name]);
                strict_1.default.equal(rows.length, 1);
                const sql = rows[0].sql.replace('statement_timestamp()', '(SELECT instant FROM public.booking_test_clock)');
                strict_1.default.notEqual(sql, rows[0].sql);
                await pool.query(sql);
            }
        if (onTestClock) {
            // An invoice is issued at the test's moment too: the time that had passed
            // by then is what it settled.
            const { rows } = await pool.query("SELECT pg_get_functiondef('platform.open_item_mark_supplied(uuid,uuid,uuid[])'::regprocedure) AS sql");
            const sql = rows[0].sql.replace('issued_at = clock_timestamp()', 'issued_at = (SELECT instant FROM public.booking_test_clock)');
            strict_1.default.notEqual(sql, rows[0].sql);
            await pool.query(sql);
        }
        const clock = (at) => pool.query('UPDATE public.booking_test_clock SET instant=$1', [
            new Date(at).toISOString(),
        ]);
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
        const create = async (operation, input) => {
            const result = await world.invoke(operation, {
                recordId: (0, node_crypto_1.randomUUID)(),
                ...input,
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack.recordId;
        };
        /** The same where a record follows it, which its page says first. */
        const createFollowed = async (operation, input) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await (0, press_followed_js_1.pressFollowed)(app.runtime, `${NS}operation.${operation}`, {
                recordId,
                ...input,
            });
            return recordId;
        };
        let parties = 0;
        const customer = (name) => create('party_create', {
            relations: {},
            values: {
                [`${NS}field.party_number`]: `C-${String(++parties)}`,
                [`${NS}field.party_name`]: name,
            },
        });
        const standard = await customer('Standard customer');
        /** One hire, agreed from a wall-clock time for some days. */
        const hire = async (type, starts, agreedDays, party = standard, links = {}) => {
            const value = (civil) => ({
                schemaVersion: 'northstar.date-time-value/v1',
                civil,
                zone: hire_design_js_1.ZONE,
            });
            const ends = after(starts, agreedDays * exports.DAY);
            const make = followed ? createFollowed : create;
            const recordId = await make(`${type.local}_create`, {
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [`${NS}field.${type.local}_name`]: 'Hire',
                    [`${NS}field.${type.local}_currency`]: 'CAD',
                    [`${NS}field.${type.local}_starts_at`]: value(starts),
                    [`${NS}field.${type.local}_ends_at`]: value(ends),
                    ...(type === hire_design_js_1.UNITS && {
                        [`${NS}field.${type.local}_units`]: '2',
                    }),
                },
                relations: {
                    [`${NS}relation.${type.local}_customer`]: party,
                    ...links,
                },
            });
            if ('contracted' in type && type.contracted) {
                const done = await world.invoke(`${type.local}_action_contract`, {
                    recordId,
                    expectedRevision: (await world.read(type.local, recordId)).revision,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            }
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${NS}surface.${type.local}_detail`);
            url.searchParams.set('record', recordId);
            url.searchParams.set(`${NS}parameter.${type.local}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            const headers = { cookie: 'northstar-demo-actor=manager' };
            const get = async (prices = false) => {
                const at = new URL(url);
                if (prices)
                    at.searchParams.set('prices', '1');
                return (await fetch(at, { headers })).text();
            };
            const post = async (values) => {
                const answer = await fetch(url, {
                    method: 'POST',
                    redirect: 'manual',
                    headers: { ...headers, origin: url.origin },
                    body: new URLSearchParams(values),
                });
                return { status: answer.status, html: await answer.text() };
            };
            const step = async (verb, args) => {
                const result = await world.invoke(`${type.local}_${(0, hire_design_js_1.slotOf)(type)}_${verb}`, {
                    recordId,
                    expectedRevision: (await world.read(type.local, recordId)).revision,
                    arguments: args,
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.capabilityResult;
            };
            const unit = async (kind = next.kind, name = 'One') => create(`custom_${(0, hire_design_js_1.slotOf)(type)}_create`, {
                legalEntityId: agent_world_js_1.COMPANY,
                relations: kind
                    ? { [`${NS}relation.custom_${(0, hire_design_js_1.slotOf)(type)}_kind`]: kind }
                    : {},
                values: { [`${NS}field.custom_${(0, hire_design_js_1.slotOf)(type)}_name`]: name },
            });
            /** What is booked, or given in exchange, next: a unit made already, or
             * the kind of a new one; and every one booked. */
            const next = {};
            const booked_ = [];
            const ref = (b) => ({
                bookingId: b.bookingId,
                bookingRevision: b.revision,
            });
            /** One tool held and confirmed, not handed over yet. */
            const book = async (booked = agreedDays, late = 0) => {
                const resourceId = next.unit ?? (await unit());
                booked_.push(resourceId);
                // A unit goes out within its booking, so an early one is booked early.
                const from = after(starts, Math.min(late, 0));
                await clock(instant(from) - exports.HOUR);
                const held = await step('hold', {
                    resourceId,
                    quantity: '1',
                    interval: {
                        kind: 'time',
                        start: from,
                        end: after(starts, booked * exports.DAY),
                    },
                });
                return step('confirm', ref(held));
            };
            /** One tool out for exactly `length`, and back unless open;
             * handed over `late` after the agreed start. */
            const out = async (length, booked = agreedDays, late = 0) => {
                const confirmed = next.booking ?? (await book(booked, late));
                await clock(instant(starts) + late);
                let current = await step('start', {
                    ...ref(confirmed),
                    reason: null,
                });
                const back = async (length) => {
                    await clock(instant(starts) + late + length);
                    await step('return', { ...ref(current), reason: null });
                };
                /** Another one for the one that is out, `length` after the hand-over. */
                const exchange = async (length) => {
                    const other = await unit(next.kind);
                    await clock(instant(starts) + late + length);
                    current = await step('exchange', {
                        ...ref(current),
                        replacementResourceId: other,
                        reason: null,
                    });
                };
                if (length !== null)
                    await back(length);
                return Object.assign(back, { exchange });
            };
            /** Hand over or Return of the booking as it is now, at the clock. */
            const move = async (verb) => {
                const { rows } = await pool.query(`SELECT f.booking_id::text AS "bookingId",f.revision FROM platform.booking_commitments f
             JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`, [recordId]);
                return step(verb, { ...ref(rows[0]), reason: null });
            };
            /** Another agreed end, as the record's own form changes it. */
            const extend = async (days) => {
                const result = await world.invoke(`${type.local}_update`, {
                    recordId,
                    expectedRevision: (await world.read(type.local, recordId)).revision,
                    patch: {
                        [`${NS}field.${type.local}_ends_at`]: value(after(starts, days * exports.DAY)),
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const launch = {
                compositionAction: `${NS}action.${type.local}_billing_generate`,
            };
            const seen = async () => {
                const task = await post(launch);
                const taskToken = /name="taskToken" value="([^"]+)"/u.exec(task.html)?.[1];
                strict_1.default.ok(taskToken, (0, exports.words)(task.html).slice(-900));
                const shown = await post({
                    ...launch,
                    taskToken,
                    taskStage: 'prepare',
                });
                return { taskToken, shown };
            };
            /** Generate charges pressed where it is refused: what the page says. */
            const refused = async () => {
                const { shown } = await seen();
                strict_1.default.doesNotMatch(shown.html, /name="preparedId"/u);
                return (0, exports.words)(shown.html);
            };
            /** Another agreed start, as the record's own form changes it. */
            const startAt = async (civil) => {
                const done = await world.invoke(`${type.local}_update`, {
                    recordId,
                    expectedRevision: (await world.read(type.local, recordId)).revision,
                    patch: { [`${NS}field.${type.local}_starts_at`]: value(civil) },
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            /** The confirmation of Generate charges, seen but not pressed yet. */
            const prepare = async () => {
                const { taskToken, shown } = await seen();
                const preparedId = /name="preparedId" value="([^"]+)"/u.exec(shown.html)?.[1];
                strict_1.default.ok(preparedId, (0, exports.words)(shown.html).slice(-900));
                const press = async () => (0, exports.words)((await post({
                    ...launch,
                    taskToken,
                    preparedId,
                    taskStage: 'confirm',
                })).html);
                return { shown: (0, exports.words)(shown.html), press };
            };
            /** Generate charges as the page asks for it: seen, then done. */
            const generate = async () => {
                const { shown, press } = await prepare();
                strict_1.default.match(await press(), /Generate charges: done/u);
                return shown;
            };
            /** The invoice lines of this hire, in the order drafted. */
            const lines = async (on = null) => (await pool.query(`SELECT l.cents::text AS cents, l.line_id::text AS line,
                    round(extract(epoch FROM l.period_end-l.period_start)/86400)::int AS days,
                    s.document_id::text AS invoice
             FROM platform.billing_charge_lines l
             JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
            WHERE s.service_record=$1 AND ($2::uuid IS NULL OR s.document_id=$2) ORDER BY l.period_start, l.line_id`, [recordId, on])).rows;
            const reasons = async () => {
                const found = await Promise.all((await lines()).map(({ line }) => world.read('custom_hire_invoice_lines', line)));
                return found.map((r) => r.values[`${NS}field.custom_hire_invoice_lines_item`]);
            };
            /** Elapsed time since the agreed start, on the test's clock. */
            const elapsed = (ms) => clock(instant(starts) + ms);
            /**
             * The recorded use corrected by so much, by the booking kernel's own
             * functions: the form that makes these record types offers no action
             * for it, so no page can be asked.
             */
            const correct = async (moved) => {
                await clock(Date.now());
                await pool.query(`DO $$ DECLARE prior platform.booking_commitments; fact platform.booking_commitments;
             ev platform.booking_use_revisions; seen platform.booking_receipts; i platform.trust_action_invocations; at_time timestamptz := now(); earliest timestamptz; latest timestamptz; BEGIN
             SELECT f.* INTO STRICT prior FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id='${recordId}';
             SELECT b.* INTO STRICT seen FROM platform.booking_receipts b JOIN platform.booking_history h USING (tenant_id,environment_id,receipt_id)
               WHERE h.booking_id=prior.booking_id AND h.revision=prior.revision;
             SELECT * INTO STRICT i FROM platform.trust_action_invocations v WHERE v.invocation_id=seen.receipt_id;
             UPDATE platform.booking_commitments SET revision=revision+1 WHERE booking_id=prior.booking_id RETURNING * INTO STRICT fact;
             SELECT min(effective_start), max(effective_start) INTO earliest, latest FROM north_star_internal.booking_current_evidence(prior) WHERE evidence_kind='use';
             FOR ev IN SELECT * FROM north_star_internal.booking_current_evidence(prior) WHERE evidence_kind IN ('use','assignment')
               AND (${String(!moved.first)} OR effective_start=earliest)
               AND (${String(!moved.last)} OR effective_start=latest) LOOP
               ev.effective_start := ev.effective_start + interval '${String(moved.start ?? 0)} milliseconds';
               ev.effective_end := ev.effective_end + interval '${String(moved.end ?? 0)} milliseconds';
               PERFORM north_star_internal.booking_write_evidence(fact,ev,at_time); END LOOP;
             PERFORM north_star_internal.booking_record_change(prior,fact,seen.release_id,jsonb_build_object(
                 'executionPrincipal',jsonb_build_object('kind',i.execution_principal_kind,'principalId',i.execution_principal_id),
                 'subject',jsonb_build_object('kind',i.subject_principal_kind,'principalId',i.subject_principal_id),
                 'initiatingHumanId',i.initiating_human_id,'approvingHumanId',i.approving_human_id,'cause',i.causation_id,
                 'requestId',i.request_id,'channel',i.channel,'policyVersion',i.policy_version),seen.operation_id,
               gen_random_uuid(),seen.input,'corrected',at_time,at_time); END $$`);
            };
            /** The invoice this hire was last billed on. */
            const invoice = async () => (await pool.query(`SELECT document_id::text AS id FROM platform.billing_charge_sets
              WHERE service_record=$1 AND document_id IS NOT NULL ORDER BY created_at DESC LIMIT 1`, [recordId])).rows[0].id;
            /** The invoice made ready to issue; what it returns presses Issue. */
            const issuing = async () => {
                const id = await invoice();
                // A draft made anew has taken its earlier lines off.
                const live = (await pool.query('SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE item_id=$1 AND released_at IS NULL', [id])).rows.map(({ line }) => line);
                const standing = (await lines(id)).filter((l) => live.includes(l.line));
                const total = standing.reduce((all, l) => all + +l.cents, 0);
                // The company's business day, never the UTC date.
                const { tenantId, environmentId } = app.runtime.identity;
                const today = (await pool.query('SELECT north_star_internal.business_day($1,$2,$3,now())::text AS day', [tenantId, environmentId, agent_world_js_1.COMPANY])).rows[0].day;
                const dated = await world.invoke('custom_hire_invoice_update', {
                    recordId: id,
                    expectedRevision: (await world.read('custom_hire_invoice', id))
                        .revision,
                    patch: {
                        [`${NS}field.custom_hire_invoice_document_date`]: today,
                    },
                });
                strict_1.default.equal(dated.outcome, 'succeeded', JSON.stringify(dated));
                const drafted = await Promise.all(standing.map(({ line }) => world.read('custom_hire_invoice_lines', line)));
                const input = {
                    recordId: id,
                    expectedRevision: dated.readBack.revision,
                    arguments: {
                        total: (total / 100).toFixed(2).replace(/\.?0+$/u, ''),
                        postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, 'custom_hire_invoice_action_issue', id)).postingDigest,
                        lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(drafted.map(({ recordId, revision }) => ({ recordId, revision }))),
                    },
                };
                return async () => {
                    const issued = await world.invoke('custom_hire_invoice_action_issue', input);
                    strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
                };
            };
            const issue = async () => (await issuing())();
            const voidInvoice = async (on) => {
                const id = on ?? (await invoice());
                const done = await world.invoke('custom_hire_invoice_action_void', {
                    recordId: id,
                    expectedRevision: (await world.read('custom_hire_invoice', id))
                        .revision,
                    arguments: {},
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            return {
                recordId,
                next,
                booked: booked_,
                step,
                ref,
                /** The record's own page. */
                url: url.href,
                get,
                post,
                unit,
                book,
                out,
                move,
                startAt,
                refused,
                extend,
                elapsed,
                prepare,
                generate,
                lines,
                reasons,
                correct,
                issue,
                issuing,
                voidInvoice,
            };
        };
        const review = async (on, amounts, kind, from = '2026-01-01') => {
            const form = (0, exports.controls)(await on.get(true), 'name="priceAmount0"', ...(kind ? [`name="priceKind" value="${kind}"`] : []));
            return on.post({
                ...form,
                ...Object.fromEntries(amounts.map((amount, k) => [`priceAmount${String(k)}`, amount])),
                priceFrom: from,
            });
        };
        const tables = async () => (await pool.query(`SELECT body->'values' AS values FROM platform.billing_rate_tables
          WHERE tenant_id=$1 ORDER BY published_at`, [app.runtime.identity.tenantId])).rows.map((row) => row.values);
        /** One bill, its amount and the reason on the page and the line. */
        const billed = async (on, cents, reason) => {
            const page = (0, exports.words)(await on.get());
            strict_1.default.ok(page.includes(`How the part not yet billed is worked out: ${reason}`), `the record does not say: ${reason}\n${page.slice(-2500)}`);
            const shown = await on.generate();
            strict_1.default.ok(shown.includes(reason), `the review names another reason than the charge has: ${shown.slice(-900)}`);
            strict_1.default.deepEqual((await on.lines()).map((l) => l.cents), [cents], 'the cheapest combination was not charged');
            strict_1.default.deepEqual(await on.reasons(), [reason]);
        };
        return {
            app,
            world,
            pool,
            hire,
            customer,
            review,
            tables,
            billed,
            rollBack,
            makeAgain,
            remake,
            change,
            /** A release made by clicking, with the test's clock put away. */
            releasing,
            rollback: rollBack,
            close,
        };
    }
    catch (error) {
        await close();
        throw error;
    }
}
const withHires = (name, types, eachPeriod, run, options = {}) => (0, postgres_js_1.withEphemeralPostgres)(name, async (database) => {
    const { close, ...world } = await openHires(database, name, types, eachPeriod, options);
    try {
        await run(world);
    }
    finally {
        await close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
exports.withHires = withHires;
const databaseSize = async (pool) => 'database size ' +
    (await pool.query('SELECT pg_size_pretty(pg_database_size(current_database())) AS size')).rows[0].size;
exports.databaseSize = databaseSize;
