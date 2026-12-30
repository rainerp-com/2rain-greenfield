"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withCompany = void 0;
exports.companyOver = companyOver;
/**
 * PROOF-3: the company of `proof3-company.ts`, live on a database by its own
 * drafts, as the workshop of PROOF-2 reads it: the presses of the pages, and
 * the one other person of the demo in one of the two roles of the company. A
 * person's roles are the test's own: a deployment assigns them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const proof3_company_js_1 = require("./proof3-company.js");
const proof_world_js_1 = require("./proof-world.js");
const as = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
/** Record types that every company of the business shares. */
const SHARED = [
    'party',
    'party_role',
    'item',
    'location',
    'legal_entity',
    proof3_company_js_1.STATION,
];
/** What every role that is given to somebody lets them do: open the program. */
const SIGNED_IN = [
    'legal-entity-read-scope',
    'semantic-operation-boundary',
    'semantic-query-boundary',
].map((one) => `northstar.runtime:permission.${one}`);
/** What the days of PROOF-2's workshop ask of a company, over this one. */
function companyOver(w) {
    const { app, pool, world } = w;
    const { runtime } = app;
    const named = (type, kind, given) => Object.fromEntries(Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]));
    const press = async (operation, input, actor) => {
        const done = await world.invoke(operation, input, {
            ...(actor && { actor }),
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    const tried = (operation, input, actor) => (0, billing_drafts_world_js_1.outcome)(world.invoke(operation, input, { ...(actor && { actor }) }));
    /** What a form of a new record sends. */
    const made = (type, values, links = {}) => ({
        recordId: (0, node_crypto_1.randomUUID)(),
        ...(!SHARED.includes(type) && { legalEntityId: agent_world_js_1.COMPANY }),
        values: named(type, proof_world_js_1.field, values),
        relations: named(type, proof_world_js_1.relation, links),
    });
    const create = async (type, values, links = {}) => {
        const input = made(type, values, links);
        await press(`${type}_create`, input);
        return input.recordId;
    };
    /** What an edit form sends. */
    const edited = async (type, recordId, values) => ({
        ...(await w.onRecord(type, recordId)),
        patch: named(type, proof_world_js_1.field, values),
    });
    const edit = async (type, recordId, values) => press(`${type}_update`, await edited(type, recordId, values));
    /** Reviewed, then confirmed, as the page of a posting action does it. */
    const post = async (operation, recordId) => {
        const operationId = `${proof_world_js_1.N}operation.${operation}`;
        const reviewed = await runtime.entry.run(as('manager'), (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, recordId, agent_world_js_1.COMPANY));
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
    const who = (actor) => runtime.entry.run(as(actor), (one) => Promise.resolve({
        t: one.tenantId,
        e: one.environmentId,
        p: one.principalId,
    }));
    const seat = async (actor, name) => {
        const person = await w.party(name);
        await create('party_role', { kind: `${proof_world_js_1.N}option.worker`, status: `${proof_world_js_1.N}option.active` }, { party: person });
        const { t, e, p } = await who(actor);
        await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`, [t, e, p, (0, node_crypto_1.randomBytes)(32), name]);
        await pool.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,$4,$5,$3)`, [t, e, p, (0, proof_world_js_1.entity)('party'), person]);
        return person;
    };
    const page = async (surface, parameters, actor = 'manager') => {
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${proof_world_js_1.N}surface.${surface}`);
        for (const [name, value] of Object.entries(parameters))
            url.searchParams.set(name, value);
        return (0, proof_world_js_1.words)(await (await fetch(url, as(actor))).text());
    };
    const list = (type, parent) => world.list(`${proof_world_js_1.N}query.${type}_list`, parent
        ? {
            parentScope: {
                recordId: parent,
                relationId: (0, proof_world_js_1.relation)(`${type}_parent`),
            },
        }
        : {});
    const company = {
        company: agent_world_js_1.COMPANY,
        app,
        pool,
        seat,
        page,
        world,
        authored: w.authored(),
        clock: w.clock,
        press,
        tried,
        create,
        revision: w.revision,
        onRecord: w.onRecord,
        edit,
        move: w.move,
        post,
        values,
        value: async (type, id, name) => (await values(type, id))[(0, proof_world_js_1.field)(`${type}_${name}`)] ?? null,
        state: w.state,
        all: (type) => list(type),
        linesOf: list,
        party: w.party,
        archive: async (type, id) => tried(`${type}_archive`, await w.onRecord(type, id)),
    };
    /** The demo's other person has this role of the company and no other. */
    const role = async (given) => {
        const { t, e, p } = await who('buyer');
        const key = `proof3-${given.name}-${(0, node_crypto_1.randomUUID)()}`;
        await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [t, e, p]);
        await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3)`, [t, e, key]);
        const { rowCount } = await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT r.tenant_id,r.environment_id,r.role_id,g.permission_id,g.resource_id
         FROM platform.current_policy_roles r
         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id)
        WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,$3)
          AND g.permission_id = ANY($4) AND g.revoked_at IS NULL`, [t, e, key, [...given.permissions, ...SIGNED_IN]]);
        strict_1.default.equal(rowCount, given.permissions.length + SIGNED_IN.length, given.name);
        await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       SELECT tenant_id,environment_id,gen_random_uuid(),$4,role_id,$5 FROM platform.current_policy_roles
        WHERE (tenant_id,environment_id,role_key)=($1,$2,$3)`, [t, e, key, p, agent_world_js_1.COMPANY]);
    };
    return { w, company, made, edited, role };
}
const withCompany = (slug, steps, run) => (0, proof_world_js_1.withProofWorld)(slug, steps, (w) => run(companyOver(w)));
exports.withCompany = withCompany;
