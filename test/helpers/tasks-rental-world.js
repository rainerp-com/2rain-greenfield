"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withRental = exports.principalOf = exports.moment = exports.date = void 0;
exports.rentalOver = rentalOver;
/**
 * TASKS-RENTAL: the company of `tasks-rental-design.ts`, live on a database by
 * its own drafts, and its two people at their pages: Nora Vale, the owner (the
 * installed owner of the tests), and Theo Marsh, who has the role of the hire
 * desk and no other. The test's clock is moved from day to day of one month.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const proof_world_js_1 = require("./proof-world.js");
const proof3_world_js_1 = require("./proof3-world.js");
const tasks_rental_design_js_1 = require("./tasks-rental-design.js");
/** The month the ten tasks are lived in: day 1 to day 31. */
const MONTH = '2027-07';
const date = (day) => `${MONTH}-${String(day).padStart(2, '0')}`;
exports.date = date;
const moment = (day, time = '09:00') => `${(0, exports.date)(day)}T${time}`;
exports.moment = moment;
const headers = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
/** What one person does at the pages, with only that person's rights. */
function personAt(w, { made }, actor) {
    const { runtime } = w.app;
    const { entry, operationGateway, operationMediation } = runtime;
    const invoke = (operation, input) => w.world.invoke(operation, input, { actor });
    const tried = (operation, input) => (0, billing_drafts_world_js_1.outcome)(invoke(operation, input));
    const press = async (operation, input) => {
        const done = await invoke(operation, input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    const create = async (type, values, links = {}) => {
        const input = made(type, values, links);
        await press(`${type}_create`, input);
        return input.recordId;
    };
    const edit = async (type, recordId, values, links = {}) => tried(`${type}_update`, {
        ...(await w.onRecord(type, recordId)),
        patch: {
            ...made(type, values).values,
            ...made(type, {}, links).relations,
        },
    });
    /** What the page showed is confirmed, by the grant it was given. */
    const confirm = (operation, input, grant) => (0, billing_drafts_world_js_1.outcome)(entry.run(headers(actor), (view) => operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: `${proof_world_js_1.N}operation.${operation}`,
        input: (input ?? null),
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: grant ?? null,
    }, operationMediation.issueInvocation(view, 'UI'))));
    /** Issue, reviewed as its page reviews it: the total and the entry. */
    const issue = async (type, recordId, out) => {
        const operation = `${type}_action_issue`;
        let shown;
        try {
            shown = await entry.run(headers(actor), (view) => operationGateway.prepareIssueConfirmation(view, `${proof_world_js_1.N}operation.${operation}`, recordId, agent_world_js_1.COMPANY, out));
        }
        catch (error) {
            const { code, message } = error;
            return `${String(code)} ${message}`;
        }
        return confirm(operation, shown.review.input, shown.grant);
    };
    const voided = async (type, recordId) => tried(`${type}_action_void`, await w.onRecord(type, recordId, {}));
    /** A move of a record; where it also does a step elsewhere, reviewed. */
    const move = async (type, recordId, action) => tried(`${type}_action_${action}`, await w.onRecord(type, recordId));
    const reviewMove = (type, recordId, action) => entry.run(headers(actor), (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), `${proof_world_js_1.N}operation.${type}_action_${action}`, recordId, agent_world_js_1.COMPANY));
    /** Some of a payment used on a document, and taken back again. */
    const use = async (uses, type, source, target, amount, applicationId = (0, node_crypto_1.randomUUID)()) => tried(`${uses}_create`, await w.onRecord(type, source, {
        lines: [{ applicationId, target, amount: String(Number(amount)) }],
    }));
    const release = async (uses, type, source, applicationId) => tried(`${uses}_archive`, await w.onRecord(type, source, { applicationIds: [applicationId] }));
    /** A booking step of a hire; the booking it left behind. */
    const step = async (hire, verb, args) => {
        const input = await w.onRecord(tasks_rental_design_js_1.HIRE, hire, args);
        try {
            const done = await invoke(`${tasks_rental_design_js_1.HIRE}_machines_${verb}`, input);
            return done.outcome === 'succeeded'
                ? {
                    said: 'succeeded',
                    booking: done.capabilityResult,
                }
                : { said: JSON.stringify(done) };
        }
        catch (error) {
            const { code, message } = error;
            return { said: `${String(code)} ${message}` };
        }
    };
    /** A decision on what waits for this person. */
    const decide = (approvalId, decision, reason) => entry.run(headers(actor), (view) => runtime.recordApprovals.decide(view, approvalId, decision, reason));
    const ask = async (type, recordId, action) => {
        const input = await w.onRecord(type, recordId);
        return entry.run(headers(actor), (view) => runtime.recordApprovals.submit(view, `${proof_world_js_1.N}operation.${type}_action_${action}`, input, agent_world_js_1.COMPANY));
    };
    const waiting = () => entry.run(headers(actor), (view) => runtime.recordApprovals.worklist(view));
    const page = async (url) => (await fetch(url, { headers: headers(actor).headers })).text();
    /** What this person's browser posts to a page. */
    const poster = (url) => ({
        post: async (values) => {
            const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...headers(actor).headers, origin: url.origin },
                body: new URLSearchParams(values),
            });
            return { status: answer.status, html: await answer.text() };
        },
    });
    return {
        actor,
        tried,
        press,
        create,
        edit,
        confirm,
        issue,
        voided,
        move,
        reviewMove,
        use,
        release,
        step,
        ask,
        decide,
        waiting,
        page,
        poster,
    };
}
const principalOf = (runtime, actor) => runtime.entry.run(headers(actor), (view) => Promise.resolve(view.principalId));
exports.principalOf = principalOf;
/** The seat of a real owner holds the fixed asset steps; the demo's installed
 * owner does not by itself (FIXED-ASSETS-WIRING-1, ruling F). */
async function ownerSeat({ pool, app }) {
    const { tenantId, environmentId } = app.runtime.identity;
    const principalId = await (0, exports.principalOf)(app.runtime, 'manager');
    for (const name of ['configure', 'depreciate', 'dispose'])
        for (const [permission, resource] of [
            [
                `${proof_world_js_1.N}permission.bookkeeping_fixed_asset_${name}`,
                `${proof_world_js_1.N}entity.legal_entity`,
            ],
            [
                `northstar.ledger:permission.assets_${name}`,
                'northstar.ledger:capability.fixed_assets',
            ],
        ])
            await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, principalId, permission, resource]);
}
async function rentalOver(w) {
    const c = (0, proof3_world_js_1.companyOver)(w);
    const { pool } = w;
    await ownerSeat(w);
    /** Theo's roles that stand now, and how many rights they give. */
    const theosRoles = async () => (await pool.query(`SELECT r.role_key AS role, count(g.permission_id)::int AS rights
           FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
           JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
          WHERE m.principal_id=$1 AND m.revoked_at IS NULL AND g.revoked_at IS NULL GROUP BY 1`, [await (0, exports.principalOf)(w.app.runtime, 'buyer')])).rows;
    let rights = 0;
    /** Theo has the role of the hire desk and no other. An application that
     * starts gives the demo's people their full role back, so this comes after
     * the last one has started, and is asked again at the end. */
    const deskOnly = async () => {
        await c.role(tasks_rental_design_js_1.DESK);
        // The ticks of the role, as its version gives them.
        await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT m.tenant_id,m.environment_id,m.role_id,pair->>0,pair->>1
         FROM platform.current_policy_memberships m
         JOIN platform.active_release_pointers p USING (tenant_id,environment_id),
              jsonb_array_elements(north_star_internal.staff_choice_grants(
                platform.document_app(m.tenant_id,m.environment_id,p.release_id),$2::jsonb)) pair
        WHERE m.principal_id=$1 AND m.revoked_at IS NULL
       ON CONFLICT DO NOTHING`, [
            await (0, exports.principalOf)(w.app.runtime, 'buyer'),
            JSON.stringify({
                applicationPermissions: tasks_rental_design_js_1.DESK.permissions,
                choices: tasks_rental_design_js_1.DESK.ticks,
            }),
        ]);
        rights = (await theosRoles())[0].rights;
        // More than his rights by name, and the three that open the program.
        strict_1.default.ok(rights > tasks_rental_design_js_1.DESK.permissions.length + 3, String(rights));
        await onlyTheDesk();
    };
    const onlyTheDesk = async () => {
        const roles = await theosRoles();
        strict_1.default.equal(roles.length, 1, JSON.stringify(roles));
        strict_1.default.match(roles[0].role, /Hire desk/u);
        strict_1.default.equal(roles[0].rights, rights);
    };
    const nora = personAt(w, c, 'manager');
    const theo = personAt(w, c, 'buyer');
    /** A Task of the company page, as Nora confirms it. */
    const books = async (task, args) => nora.tried(`bookkeeping_${task}`, {
        recordId: agent_world_js_1.COMPANY,
        expectedRevision: await w.revision('legal_entity', agent_world_js_1.COMPANY),
        arguments: args,
    });
    /** Every account that does not stand at zero: debit less credit. */
    const accounts = async () => {
        const { rows } = await pool.query(`SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`, [agent_world_js_1.COMPANY]);
        return Object.fromEntries(rows
            .filter(({ net }) => net !== '0')
            .map(({ code, net }) => [code, (Number(net) / 100).toFixed(2)]));
    };
    const entries = async () => Number((await pool.query('SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id=$1', [agent_world_js_1.COMPANY])).rows[0].n);
    const value = async (type, id, name) => (await w.world.read(type, id)).values[(0, proof_world_js_1.field)(`${type}_${name}`)];
    const amount = async (type, id, name) => Number(await value(type, id, name)).toFixed(2);
    /** A quote for one machine, with its price as the page of a hire says it. */
    const quote = (who, name, customer, starts, ends) => who.create(tasks_rental_design_js_1.HIRE, { name, currency: 'CAD', starts_at: (0, proof_world_js_1.when)(starts), ends_at: (0, proof_world_js_1.when)(ends) }, { customer });
    /** The bookings of a hire as the engine keeps them; the live one first. */
    const booking = async (hire) => (await pool.query(`SELECT f.booking_id::text AS id, f.revision,
                (SELECT h.after_fact->>'state' FROM platform.booking_history h
                  WHERE (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
                  ORDER BY h.revision DESC LIMIT 1) AS state
           FROM platform.booking_commitments f
           JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
          WHERE o.record_id=$1 ORDER BY f.state='cancelled', f.booking_id LIMIT 1`, [hire])).rows[0];
    const now = async (hire) => {
        const one = (await booking(hire));
        return { bookingId: one.id, bookingRevision: one.revision };
    };
    /** The draft the last charge of a record stands on, dated by the desk, with
     * its machine; then issued. */
    const lineSet = async (type, id) => (0, open_item_js_1.openItemLineSetDigest)((await w.linesOf(type, id)).map(({ recordId, revision }) => ({
        recordId,
        revision,
    })));
    return {
        w,
        c,
        pool,
        nora,
        theo,
        deskOnly,
        onlyTheDesk,
        books,
        accounts,
        entries,
        value,
        amount,
        quote,
        booking,
        now,
        lineSet,
        clock: w.clock,
        at: proof_world_js_1.at,
        machine: (name) => nora.create(tasks_rental_design_js_1.MACHINE, { name }),
        charged: async (record, type = tasks_rental_design_js_1.INVOICE) => (await w.charges(record, type)).map(({ cents, component, invoice, line, from, to }) => ({
            amount: (Number(cents) / 100).toFixed(2),
            component,
            invoice,
            line,
            from,
            to,
        })),
    };
}
const withRental = (slug, run) => (0, proof_world_js_1.withProofWorld)(slug, tasks_rental_design_js_1.RENTAL_STEPS, async (w) => run(await rentalOver(w)));
exports.withRental = withRental;
