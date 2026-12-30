"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.said = exports.withRepairWorld = void 0;
/**
 * PROOF-2: a company whose owner's changes are compiled as the installed
 * application, worked over the operations its pages press. A person's review
 * comes before each press that posts, as on the page. Two things are the
 * test's own: the day the program reads, and the hours of the time clock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const postgres_js_1 = require("./postgres.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const as = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
const SHARED = ['party', 'party_role', 'item', 'location', 'legal_entity'];
const NOW = '(SELECT instant FROM public.proof_clock)';
async function openRepairWorld({ connection: c, pool }, slug, steps, place) {
    const made = (0, three_in_one_setup_js_1.composeSteps)(steps);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, three_in_one_setup_js_1.initialOf)(made, place).compiled,
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: slug,
    });
    const { runtime } = app;
    // Every "today" of the books and of what is due is the test's own instant.
    await pool.query('CREATE TABLE public.proof_clock(instant timestamptz NOT NULL)');
    await pool.query('INSERT INTO public.proof_clock VALUES (now())');
    await pool.query('GRANT SELECT ON public.proof_clock TO PUBLIC');
    const { rows: timed } = await pool.query(`SELECT pg_get_functiondef(p.oid) AS sql
       FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
        AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp'`);
    for (const { sql } of timed)
        await pool.query(sql.replace(/(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu, NOW));
    const clock = (instant) => pool.query('UPDATE public.proof_clock SET instant=COALESCE($1,now())', [
        instant,
    ]);
    let parties = 0;
    /** The operations and pages of one company. */
    const over = (company) => {
        const world = (0, agent_world_js_1.worldOver)(runtime, String(c.database), '', slug, company);
        const press = async (operation, input, actor) => {
            const done = await world.invoke(operation, input, {
                ...(actor && { actor }),
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done;
        };
        /** A press that may be refused: its code and sentence, or 'succeeded'. */
        const tried = (operation, input, actor) => (0, billing_drafts_world_js_1.outcome)(world.invoke(operation, input, {
            ...(actor && { actor }),
        }));
        const named = (type, kind, given) => Object.fromEntries(Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]));
        const create = async (type, values, links = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await press(`${type}_create`, {
                recordId,
                ...(!SHARED.includes(type) && { legalEntityId: company }),
                values: named(type, proof_names_js_1.field, values),
                relations: named(type, proof_names_js_1.relation, links),
            });
            return recordId;
        };
        const revision = async (type, recordId) => (await world.read(type, recordId)).revision;
        const onRecord = async (type, recordId, args) => ({
            recordId,
            expectedRevision: await revision(type, recordId),
            ...(args && { arguments: args }),
        });
        const edit = async (type, recordId, values, links) => press(`${type}_update`, {
            ...(await onRecord(type, recordId)),
            patch: named(type, proof_names_js_1.field, values),
            ...(links && { relations: named(type, proof_names_js_1.relation, links) }),
        });
        const move = async (type, recordId, action) => press(`${type}_action_${action}`, await onRecord(type, recordId));
        /** Reviewed, then confirmed, as the page of a posting action does it. */
        const post = async (operation, recordId) => {
            const operationId = `${proof_names_js_1.N}operation.${operation}`;
            const reviewed = await runtime.entry.run(as('manager'), (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, recordId, company));
            const done = await runtime.entry.run(as('manager'), (view) => runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: reviewed.review.input,
                confirmationGrant: reviewed.grant,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            }, runtime.operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done;
        };
        const values = async (type, id) => (await world.read(type, id)).values;
        const value = async (type, id, name) => (await values(type, id))[(0, proof_names_js_1.field)(`${type}_${name}`)] ?? null;
        const state = async (type, id) => String((await values(type, id))[`${proof_names_js_1.N}derived_state_field.machine.${type}`]).split(`state.${type}_`)[1];
        const all = (type) => world.list(`${proof_names_js_1.N}query.${type}_list`);
        const linesOf = (type, parent) => world.list(`${proof_names_js_1.N}query.${type}_list`, {
            parentScope: {
                recordId: parent,
                relationId: (0, proof_names_js_1.relation)(`${type}_parent`),
            },
        });
        const party = (name) => create('party', { number: `C-${String((parties += 1))}`, name });
        /** A worker of this name, whose record this signed-in person is. The
         * account itself is the deployment's, so it is written as its operator does. */
        const seat = async (actor, name) => {
            const person = await party(name);
            await create('party_role', { kind: `${proof_names_js_1.N}option.worker`, status: `${proof_names_js_1.N}option.active` }, { party: person });
            const view = await runtime.entry.run(as(actor), (one) => Promise.resolve({
                t: one.tenantId,
                e: one.environmentId,
                p: one.principalId,
            }));
            await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`, [view.t, view.e, view.p, (0, node_crypto_1.randomBytes)(32), name]);
            await pool.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,$4,$5,$3)`, [view.t, view.e, view.p, (0, proof_names_js_1.entity)('party'), person]);
            return person;
        };
        /** A page of the application as this person reads it, in words. */
        const page = async (surface, parameters, actor = 'manager') => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${proof_names_js_1.N}surface.${surface}`);
            for (const [name, value] of Object.entries(parameters))
                url.searchParams.set(name, value);
            const html = await (await fetch(url, as(actor))).text();
            return html
                .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
                .replace(/<[^>]+>/gu, ' ')
                .replace(/&quot;|&#34;/gu, '"')
                .replace(/&#39;/gu, "'")
                .replace(/&amp;/gu, '&')
                .replace(/\s+/gu, ' ');
        };
        return {
            company,
            app,
            pool,
            seat,
            page,
            world,
            authored: made.authored,
            clock,
            press,
            tried,
            create,
            revision,
            onRecord,
            edit,
            move,
            post,
            value,
            values,
            state,
            all,
            linesOf,
            party,
            /** What is due, as the Due page reads it. */
            due: () => runtime.entry.run(as('manager'), (view) => runtime.dueAgain.read(view, { company })),
            archive: async (type, id) => tried(`${type}_archive`, await onRecord(type, id)),
            restore: (type, id, expectedRevision) => tried(`${type}_restore`, { recordId: id, expectedRevision }),
        };
    };
    /** Another company beside the first; its ID. */
    const secondCompany = async (name, code) => {
        const first = over(agent_world_js_1.COMPANY);
        return first.create('legal_entity', {
            name,
            code,
            is_default: false,
            status: `${proof_names_js_1.N}option.legal_entity_status_active`,
        });
    };
    return {
        ...over(agent_world_js_1.COMPANY),
        over,
        secondCompany,
        close: () => app.close(),
    };
}
/** One database with these steps installed; a file shares one. */
const withRepairWorld = (slug, steps, run, place) => (0, postgres_js_1.withEphemeralPostgres)(slug, async (database) => {
    const { close, ...world } = await openRepairWorld(database, slug, steps, place);
    try {
        await run(world);
    }
    finally {
        await close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
exports.withRepairWorld = withRepairWorld;
/** What a refused press says, with its code, or 'done'. */
const said = (run) => run.then(() => 'done', (error) => `${String(error.code)} ${error.message}`);
exports.said = said;
