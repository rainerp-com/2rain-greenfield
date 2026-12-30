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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withProofWorld = exports.words = exports.when = exports.at = exports.DAY = exports.HOUR = void 0;
exports.openProofWorld = openProofWorld;
/**
 * PROOF-1: a blank company set up only by the ways its owner has. Every change
 * of the application is drafted by the functions behind Customize's own forms,
 * saved, approved and made live by the Customize service; every record, price
 * and invoice goes through the operation its page presses. Nothing here writes
 * a table. One thing is not real: the clock of bookings and of a charge
 * review, because nobody can wait two months for a bill.
 *
 * Hires and pumps are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const combined_business_js_1 = require("./combined-business.js");
const postgres_js_1 = require("./postgres.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
__exportStar(require("./proof-names.js"), exports);
exports.HOUR = 3_600_000;
exports.DAY = 24 * exports.HOUR;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The instant of a wall-clock time in the company's zone. */
const at = (civil) => {
    const read = (0, date_time_field_js_1.resolveTypedEntry)(civil, proof_names_js_1.ZONE);
    strict_1.default.ok(read.status === 'resolved', civil);
    return Date.parse(read.instant);
};
exports.at = at;
const when = (civil) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil,
    zone: proof_names_js_1.ZONE,
});
exports.when = when;
const words = (html) => html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ');
exports.words = words;
/** The steps tried one after the other, and each draft as its form sends it:
 * the Customize service itself records what a posting is pinned to. */
function composedAsDrafted(steps) {
    const drafts = [];
    const made = (0, three_in_one_setup_js_1.composeSteps)(steps.map((step) => ({
        name: step.name,
        draft: (authored) => {
            const draft = step.draft(authored);
            // A second button for the same document names its IDs where a design is
            // compiled; saved, the service gives them, and refuses them from a form.
            const asSent = { ...draft };
            delete asSent.ids;
            drafts.push(asSent);
            return draft;
        },
    })));
    return { ...made, drafts };
}
/** What reads the present for a hire and its charge. */
const CLOCKED = [
    'billing_quote_terms',
    'billing_quote_terms_page',
    'billing_quote_terms_for',
    'booking_owner_live',
    'booking_owner_usage',
    'booking_owner_page',
];
/** The world, for as long as its database lives. */
async function openProofWorld({ connection, pool }, slug, first, 
/** BATCH-277: what the company was installed with, before the first change. */
installed = []) {
    const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: slug,
    };
    const application = {
        ...options,
        ...(installed.length && {
            compiledApplication: (0, combined_business_js_1.installableRelease)(composedAsDrafted(installed).drafts),
        }),
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...application, port: 0 });
    const opened = await (0, composition_root_js_1.openCustomizeService)(application);
    const close = async () => {
        await opened.close();
        await app.close();
    };
    try {
        let steps = [...installed, ...first];
        let made = composedAsDrafted(steps);
        const saveOne = async (members) => {
            const change = await opened.service.draft((members.length === 1
                ? members[0]
                : { kind: 'changeSet', patches: members }), 'visualBuilder');
            strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
            await opened.service.approve(change.patchId);
            const live = await opened.service.activate(change.patchId);
            strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
        };
        /** Saved, approved, live: as one change, but each rule of what must be
         * true in a change of its own, as the service asks it. */
        const save = async (patches) => {
            let together = [];
            const flush = async () => {
                if (together.length)
                    await saveOne(together);
                together = [];
            };
            for (const patch of patches) {
                if (['addValidation', 'guardMove'].includes(patch.kind)) {
                    await flush();
                    await saveOne([patch]);
                }
                else {
                    const members = patch.kind === 'changeSet' ? patch.patches : [patch];
                    // One change takes at most 100 members; the next one takes the rest.
                    if (together.length + members.length > 100)
                        await flush();
                    together.push(...members);
                }
            }
            await flush();
        };
        /** More changes, drafted on what is live; `instead` of the last one, which
         * is rolled back first. */
        const ship = async (more, instead) => {
            const kept = instead ? steps.slice(0, -1) : steps;
            const before = kept.length;
            steps = [...kept, ...more];
            made = composedAsDrafted(steps);
            // The clock is no table of a release, so it is put away meanwhile.
            const { rows } = await pool.query('SELECT instant FROM public.booking_test_clock');
            await pool.query('DROP TABLE public.booking_test_clock');
            if (instead)
                strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            await save(made.drafts.slice(before));
            await startClock(rows[0].instant);
        };
        const startClock = async (instant) => {
            await pool.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
            await pool.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
                instant,
            ]);
        };
        await save(made.drafts.slice(installed.length));
        // The test clock: bookings, and the day a charge review reads.
        await startClock(new Date());
        await pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        // Every read of "now" that a hire, its charge and its invoice share takes
        // the test's clock, so they agree on the day as they do on a real one.
        const NOW = '(SELECT instant FROM public.booking_test_clock)';
        const { rows: timed } = await pool.query(`SELECT pg_get_functiondef(p.oid) AS sql
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE (n.nspname='platform' AND p.proname = ANY($1))
           OR (n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
               AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp')`, [CLOCKED]);
        for (const { sql } of timed) {
            const reads = CLOCKED.some((name) => sql.includes(`platform.${name}(`))
                ? /statement_timestamp\(\)/gu
                : /(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu;
            const own = sql.replace(reads, NOW);
            strict_1.default.notEqual(own, sql, sql.slice(0, 120));
            await pool.query(own);
        }
        const clock = (instant) => pool.query('UPDATE public.booking_test_clock SET instant=$1', [
            new Date(typeof instant === 'number' ? instant : (0, exports.at)(instant)).toISOString(),
        ]);
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
        const press = async (operation, input) => {
            const done = await world.invoke(operation, input);
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done;
        };
        /** A press that may be refused: its code and sentence, or 'succeeded'. */
        const tried = (operation, input) => (0, billing_drafts_world_js_1.outcome)(world.invoke(operation, input));
        const shared = ['party', 'item', 'location', 'legal_entity'];
        const create = async (type, values, links = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await press(`${type}_create`, {
                recordId,
                ...(!shared.includes(type) && { legalEntityId: agent_world_js_1.COMPANY }),
                values: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, proof_names_js_1.field)(`${type}_${k}`), v])),
                relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [(0, proof_names_js_1.relation)(`${type}_${k}`), v])),
            });
            return recordId;
        };
        const revision = async (type, recordId) => (await world.read(type, recordId)).revision;
        const onRecord = async (type, recordId, args) => ({
            recordId,
            expectedRevision: await revision(type, recordId),
            ...(args && { arguments: args }),
        });
        const edit = async (type, recordId, values) => press(`${type}_update`, {
            ...(await onRecord(type, recordId)),
            patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, proof_names_js_1.field)(`${type}_${k}`), v])),
        });
        /** One move of a record, reviewed first where it also moves another one,
         * as its page does; `args` where its page asks something. */
        const move = async (type, recordId, action, args) => {
            const operation = `${type}_action_${action}`;
            const alsoMoves = await app.runtime.entry.run(MANAGER, (view) => Promise.resolve((0, semantic_operation_gateway_js_1.moveDeclaresLinkedStep)(view, `${proof_names_js_1.N}operation.${operation}`)));
            if (!alsoMoves)
                return press(operation, await onRecord(type, recordId, args));
            const reviewed = await app.runtime.entry.run(MANAGER, (view) => app.runtime.operationGateway.prepareMoveReview(view, app.runtime.operationMediation.issueInvocation(view, 'UI'), `${proof_names_js_1.N}operation.${operation}`, recordId, agent_world_js_1.COMPANY));
            if (!reviewed.grant)
                throw new Error(`refused at the review: ${JSON.stringify(reviewed)}`);
            const done = await app.runtime.entry.run(MANAGER, (view) => app.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: `${proof_names_js_1.N}operation.${operation}`,
                input: reviewed.input ?? null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: reviewed.grant ?? null,
            }, app.runtime.operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done;
        };
        const state = async (type, recordId) => {
            const { values } = await world.read(type, recordId);
            return String(values[`${proof_names_js_1.N}derived_state_field.machine.${type}`]).split(`state.${type}_`)[1];
        };
        let parties = 0;
        const party = (name) => create('party', { number: `C-${String((parties += 1))}`, name });
        /** Books as the company page's two tasks start them. */
        const books = async () => {
            const company = async (args) => ({
                recordId: agent_world_js_1.COMPANY,
                expectedRevision: await revision('legal_entity', agent_world_js_1.COMPANY),
                arguments: args,
            });
            await press('bookkeeping_books_start_set', await company({ date: '2020-01-01', expectedPrior: '' }));
            await press('bookkeeping_chart_setup', await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }));
        };
        const urlOf = (type, recordId) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${proof_names_js_1.N}surface.${type}_detail`);
            url.searchParams.set('record', recordId);
            url.searchParams.set(`${proof_names_js_1.N}parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            return url;
        };
        /** The record's own page, as words. */
        const page = async (type, recordId) => (0, exports.words)(await (await fetch(urlOf(type, recordId), MANAGER)).text());
        /**
         * Prices of a rule, published by its own action from a record's proposal
         * field; `customer` for a price of that customer's own.
         */
        const publish = async (type, holder, planId, values, { from = '2020-01-01T00:00:00.000Z', until, customer, own, version = (0, node_crypto_1.randomUUID)().slice(0, 8), } = {}) => {
            const plan = billing_js_1.BillingPlanSchema.parse(made.authored.billingPlans.find((p) => p.id === planId && p.bindings));
            // The binding names its own actions, and the field a proposal is typed in.
            const action = String(plan.bindings[customer || own ? 'overrideOperationId' : 'publishOperationId']).split(':operation.')[1];
            const proposal = action
                .slice(type.length + 1)
                .replace(/_(?:publish|override)$/u, '_proposal');
            await edit(type, holder, {
                [proposal]: JSON.stringify({
                    schemaVersion: 'northstar.billing-rate-table/v1',
                    version,
                    currency: 'CAD',
                    selector: customer
                        ? { kind: 'customer', customerId: customer }
                        : own
                            ? { kind: 'record', recordId: holder }
                            : { kind: 'base' },
                    planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                    effectiveFrom: from,
                    ...(until && { effectiveEnd: until }),
                    values,
                }),
            });
            await press(action, await onRecord(type, holder));
        };
        const generate = async (type, recordId) => tried(`${type}_billing_generate`, await onRecord(type, recordId));
        /** A record's charges: the live lines on invoices that are not void. */
        const charges = async (recordId, invoiceType = 'custom_hire_invoice') => {
            const { rows } = await pool.query(`SELECT l.cents::text, l.component_id AS component, l.line_id::text AS line,
                  s.document_id::text AS invoice, l.period_start AS "from", l.period_end AS "to"
             FROM platform.billing_charge_lines l
             JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
             JOIN platform.open_item_supplied_lines i USING (tenant_id,environment_id,line_id)
            WHERE s.service_record=$1 AND i.released_at IS NULL
            ORDER BY l.period_start, l.component_id, l.cents DESC`, [recordId]);
            const live = new Set();
            for (const invoice of new Set(rows.map((r) => r.invoice)))
                for (const line of await linesOf(invoiceType, invoice))
                    live.add(line.recordId);
            return rows.filter((r) => live.has(r.line));
        };
        const amounts = async (recordId) => (await charges(recordId)).map((c) => (Number(c.cents) / 100).toFixed(2));
        const linesOf = (invoiceType, invoice) => world.list(`${proof_names_js_1.N}query.${invoiceType}_lines_list`, {
            parentScope: {
                recordId: invoice,
                relationId: (0, proof_names_js_1.relation)(`${invoiceType}_lines_parent`),
            },
        });
        /** Dates and issues a drafted invoice at the total its page shows. */
        const issue = async (type, invoice, day) => {
            await edit(type, invoice, { document_date: day });
            const lines = await linesOf(type, invoice);
            const total = lines.reduce((sum, { values }) => sum + Math.round(Number(values[(0, proof_names_js_1.field)(`${type}_lines_amount`)]) * 100), 0);
            const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, `${type}_action_issue`, invoice);
            return tried(`${type}_action_issue`, await onRecord(type, invoice, {
                total: String(total / 100),
                postingDigest,
                lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(lines.map(({ recordId, revision }) => ({ recordId, revision }))),
            }));
        };
        const voided = async (type, invoice) => tried(`${type}_action_void`, await onRecord(type, invoice, {}));
        return {
            app,
            pool,
            world,
            service: opened.service,
            authored: () => made.authored,
            ship,
            clock,
            press,
            tried,
            create,
            revision,
            onRecord,
            edit,
            move,
            state,
            party,
            books,
            page,
            urlOf,
            publish,
            generate,
            charges,
            amounts,
            linesOf,
            issue,
            voided,
            close,
        };
    }
    catch (error) {
        await close();
        throw error;
    }
}
/** One database with these steps live; each file shares one among its tests. */
const withProofWorld = (slug, steps, run, installed = []) => (0, postgres_js_1.withEphemeralPostgres)(slug, async (database) => {
    const { close, ...world } = await openProofWorld(database, slug, steps, installed);
    try {
        await run(world);
    }
    finally {
        await close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
exports.withProofWorld = withProofWorld;
