"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withMoneyWorld = exports.formsOf = exports.said = exports.MANAGER = void 0;
/**
 * MONEY-ASKS-1: a company that agrees work with a customer, bills it line by
 * line, takes deposits for it and voids invoices. Set up by the drafts of
 * Customize's own forms and compiled as the installed application; every
 * record and press goes through the operation or the form its page sends.
 * Jobs and extras are words of this test only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const money_asks_design_js_1 = require("./money-asks-design.js");
const postgres_js_1 = require("./postgres.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const visible_text_js_1 = require("./visible-text.js");
exports.MANAGER = {
    headers: { cookie: 'northstar-demo-actor=manager' },
};
const words = visible_text_js_1.visibleText;
const plain = (amount) => String(Number(amount));
const said = (run) => run.then(() => 'done', (error) => error.sentence ?? error.message);
exports.said = said;
/** Every form of a page: the values it would post. */
const formsOf = (html) => html
    .split('<form')
    .slice(1)
    .map((one) => Object.fromEntries([
    ...one
        .split('</form>')[0]
        .matchAll(/<input(?! type="radio")[^>]*?name="([^"]+)"[^>]*?value="([^"]*)"/gu),
].map(([, name, value]) => [
    name,
    value
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&amp;', '&'),
])));
exports.formsOf = formsOf;
async function office(app, pool, database) {
    const { runtime } = app;
    const world = (0, agent_world_js_1.worldOver)(runtime, database);
    const press = async (operation, input) => {
        const done = await world.invoke(operation, input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    const tried = (operation, input) => (0, billing_drafts_world_js_1.outcome)(world.invoke(operation, input));
    const create = async (type, values, links = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await press(`${type}_create`, {
            recordId,
            ...(type !== 'party' && { legalEntityId: agent_world_js_1.COMPANY }),
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, proof_names_js_1.field)(`${type}_${k}`), v])),
            relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [(0, proof_names_js_1.relation)(`${type}_${k}`), v])),
        });
        return recordId;
    };
    const read = (type, id) => world.read(type, id);
    const onRecord = async (type, recordId, args) => ({
        recordId,
        expectedRevision: (await read(type, recordId)).revision,
        ...(args && { arguments: args }),
    });
    const edit = async (type, id, values) => press(`${type}_update`, {
        ...(await onRecord(type, id)),
        patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, proof_names_js_1.field)(`${type}_${k}`), v])),
    });
    const company = async (args) => ({
        recordId: agent_world_js_1.COMPANY,
        expectedRevision: (await read('legal_entity', agent_world_js_1.COMPANY)).revision,
        arguments: args,
    });
    await press('bookkeeping_books_start_set', await company({ date: '2020-01-01', expectedPrior: '' }));
    await press('bookkeeping_chart_setup', await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }));
    const customer = await create('party', { number: 'C-1', name: 'Customer A' });
    // What a button bills is earned on the day it is pressed.
    const day = new Date().toLocaleDateString('en-CA', {
        timeZone: proof_names_js_1.ZONE,
    });
    const priced = async (type, name, lines, links = {}, currencyCode = 'CAD') => {
        const id = await create(type, { name, currency: currencyCode }, { customer, ...links });
        const made = [];
        for (const [k, [text, agreed]] of lines.entries())
            made.push(await create(`${type}_lines`, {
                line_number: String(k + 1),
                work: text,
                ...(agreed !== null && { agreed: plain(agreed) }),
            }, { parent: id }));
        return { id, lines: made };
    };
    const review = (operation, id, more) => runtime.entry.run(exports.MANAGER, (view) => runtime.operationGateway.prepareIssueConfirmation(view, `${proof_names_js_1.N}operation.${operation}`, id, agent_world_js_1.COMPANY, more));
    const confirm = async (operation, reviewed) => {
        const done = await runtime.entry.run(exports.MANAGER, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${proof_names_js_1.N}operation.${operation}`,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    const posted = async (operation, id, more) => {
        const reviewed = await review(operation, id, more);
        await confirm(operation, reviewed);
        return reviewed.review.summary;
    };
    /** What a button drafts from a record; null when there is nothing. */
    const bill = async (type, id) => {
        const done = await press(`${type}_bill_generate`, await onRecord(type, id));
        return done.capabilityResult.documentId;
    };
    const linesOf = (id) => world.list(`${proof_names_js_1.N}query.${money_asks_design_js_1.BILL}_lines_list`, {
        parentScope: {
            recordId: id,
            relationId: (0, proof_names_js_1.relation)(`${money_asks_design_js_1.BILL}_lines_parent`),
        },
    });
    const amounts = async (id) => (await linesOf(id))
        .map(({ values }) => Number(values[(0, proof_names_js_1.field)(`${money_asks_design_js_1.BILL}_lines_amount`)]).toFixed(2))
        .sort();
    const issue = async (id) => {
        await edit(money_asks_design_js_1.BILL, id, { document_date: day });
        await posted(`${money_asks_design_js_1.BILL}_action_issue`, id);
        return id;
    };
    /** An issued invoice of all that a record has to bill. */
    const billAndIssue = async (type, id) => issue((await bill(type, id)));
    const receive = async (amount, from = customer) => {
        const id = await create(money_asks_design_js_1.PAYMENT, {
            name: 'Deposit',
            currency: 'CAD',
            document_date: day,
            amount: plain(amount),
        }, { customer: from });
        await posted(`${money_asks_design_js_1.PAYMENT}_action_issue`, id);
        return id;
    };
    const draftHold = (type, record, amount, from = customer) => create(type, {
        name: 'Held',
        currency: 'CAD',
        document_date: day,
        amount: plain(amount),
    }, { customer: from, held_for: record });
    /** So much of a payment held for a record: the review's words, or why not. */
    const hold = async (payment, record, amount, type = money_asks_design_js_1.HELD) => {
        const id = await draftHold(type, record, amount);
        const summary = await posted(`${type}_action_issue`, id, {
            source: payment,
            applicationId: (0, node_crypto_1.randomUUID)(),
        });
        return { id, summary };
    };
    const urlOf = (type, recordId) => {
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${proof_names_js_1.N}surface.${type}_detail`);
        url.searchParams.set('record', recordId);
        url.searchParams.set(`${proof_names_js_1.N}parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
        return url;
    };
    const visit = async (url, body, actor = exports.MANAGER) => {
        const answer = await fetch(url, body
            ? {
                method: 'POST',
                headers: { ...actor.headers, origin: url.origin },
                body: new URLSearchParams(body),
                redirect: 'manual',
            }
            : actor);
        const html = await answer.text();
        return { status: answer.status, html, text: words(html) };
    };
    /** Pressing Void on a document's own page: the first answer. */
    const pressVoid = async (id, answers = {}, type = money_asks_design_js_1.BILL) => {
        const page = await visit(urlOf(type, id));
        const form = (0, exports.formsOf)(page.html).find((one) => one.operationId?.endsWith(`${type}_action_void`));
        strict_1.default.ok(form, 'no Void on the page');
        return visit(urlOf(type, id), { ...form, ...answers });
    };
    /** The next form of a page, with what a person fills in. */
    const goOn = (type, id, html, answers = {}) => visit(urlOf(type, id), {
        ...(0, exports.formsOf)(html).find((one) => one.operationId ?? one.voidAction),
        ...answers,
    });
    /** The table of a record type, quoted. */
    const tableOf = async (local) => `"${(await pool.query(`SELECT DISTINCT e->>'physicalTableName' AS name
             FROM platform.active_release_pointers p,
                  jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') e
            WHERE e->>'entityId'=$1`, [(0, proof_names_js_1.entity)(local)])).rows[0].name}"`;
    /** Held money goes back to its payment, and what held it is void. */
    const freeHeld = async (payment, held) => {
        const { rows } = await pool.query(`SELECT a.record_id::text AS id FROM north_star_module.${await tableOf(`${money_asks_design_js_1.HELD}_uses`)} a
        WHERE a.archived_at IS NULL AND to_jsonb(a)::text LIKE '%' || $1 || '%'`, [held]);
        await press(`${money_asks_design_js_1.HELD}_uses_archive`, {
            ...(await onRecord(money_asks_design_js_1.PAYMENT, payment)),
            arguments: { applicationIds: rows.map(({ id }) => id) },
        });
        await press(`${money_asks_design_js_1.HELD}_action_void`, await onRecord(money_asks_design_js_1.HELD, held, { reason: 'Paid back' }));
    };
    /** "Review held money", then "Confirm use of held money", on the payment's
     * own page. */
    const useHeld = async (payment, bill, amount) => {
        const page = urlOf(money_asks_design_js_1.PAYMENT, payment);
        page.searchParams.set('openBalances', 'held');
        const offered = (0, exports.formsOf)((await visit(page)).html).find((one) => one.paymentAction === 'heldUseReview');
        strict_1.default.ok(offered, 'no held amount is offered');
        const reviewed = await visit(page, {
            ...offered,
            balanceTarget: bill,
            balanceAmount: amount,
        });
        const confirm = (0, exports.formsOf)(reviewed.html).find((one) => one.paymentAction === 'heldUse');
        strict_1.default.ok(confirm, reviewed.text.slice(-900));
        strict_1.default.equal((await visit(page, confirm)).status, 303);
    };
    /** Nobody holds this right while it runs. */
    const without = async (permission, run) => {
        const set = (at) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`, [permission]);
        strict_1.default.ok((await set('now()')).rowCount, permission);
        try {
            await run();
        }
        finally {
            await set('NULL');
        }
    };
    /** Debit less credit of one role, in dollars. */
    const booked = async (role) => Number((await pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS net
             FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE a.kind_role_id=$1`, [`northstar.ledger:role.${role}`])).rows[0].net) / 100;
    return {
        app,
        runtime,
        pool,
        world,
        customer,
        create,
        edit,
        press,
        tried,
        read,
        onRecord,
        priced,
        review,
        confirm,
        bill,
        linesOf,
        amounts,
        issue,
        billAndIssue,
        receive,
        draftHold,
        hold,
        urlOf,
        visit,
        pressVoid,
        goOn,
        booked,
        without,
        useHeld,
        tableOf,
        freeHeld,
        page: async (type, id) => (await visit(urlOf(type, id))).text,
    };
}
const withMoneyWorld = (slug, run, steps = money_asks_design_js_1.MONEY_STEPS, place) => (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)(steps), place).compiled,
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: slug,
    });
    try {
        await run(await office(app, pool, String(c.database)));
    }
    finally {
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
exports.withMoneyWorld = withMoneyWorld;
