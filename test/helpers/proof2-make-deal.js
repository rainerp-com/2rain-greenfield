"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refused = exports.day = void 0;
exports.office = office;
/**
 * PROOF-2, SCENARIOS-MAKE.md: what an office does with the projects of
 * `proof2-make-contract.ts`, each step by the operation or the form its page
 * sends.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const proof_world_js_1 = require("./proof-world.js");
const ready_list_js_1 = require("./ready-list.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** An amount as a form stores it: 500, not 500.00. */
const plain = (amount) => String(Number(amount));
const cents = (minor) => (Number(minor ?? 0) / 100).toFixed(2);
const day = (back = 0) => new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: proof_world_js_1.ZONE,
});
exports.day = day;
/** What a press is refused with, or 'done'. */
const refused = (run) => run.then(() => 'done', (error) => error.lineRefusal?.text ?? `${String(error.code ?? '')} ${error.message}`);
exports.refused = refused;
function office(w, customer) {
    const { app, world, pool } = w;
    const review = (operation, id, more) => app.runtime.entry.run(manager, (view) => app.runtime.operationGateway.prepareIssueConfirmation(view, `${proof_world_js_1.N}operation.${operation}`, id, agent_world_js_1.COMPANY, more));
    /** Reviewed, and yes to the figures shown. */
    const posted = async (operation, id, more) => {
        const reviewed = await review(operation, id, more);
        const done = await app.runtime.entry.run(manager, (view) => app.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${proof_world_js_1.N}operation.${operation}`,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, app.runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return reviewed.review;
    };
    const shown = async (type, id, name) => {
        const { values } = await world.read(type, id);
        const key = Object.keys(values).find((one) => one.endsWith(`.${type}_${name}`) || one.endsWith(`.${name}`));
        const value = key === undefined ? undefined : values[key];
        return value === null || value === undefined ? undefined : String(value);
    };
    const money = async (type, id, name) => Number((await shown(type, id, name)) ?? 0).toFixed(2);
    const linesOf = (type, parent, table = 'lines') => world.list(`${proof_world_js_1.N}query.${type}_${table}_list`, {
        parentScope: {
            recordId: parent,
            relationId: (0, proof_world_js_1.relation)(`${type}_${table}_parent`),
        },
    });
    /** One section with its price and tasks, still outside the project's sum. */
    const section = async (project, one) => {
        const id = await w.create(proof2_make_contract_js_1.SECTION, { name: one.name, currency: 'CAD', price: one.agreed }, { project, customer });
        const line = await w.create(proof2_make_contract_js_1.PRICE, {
            line_number: '1',
            work: one.name,
            agreed: one.agreed,
            ...(one.deposit !== undefined && { deposit: one.deposit }),
        }, { parent: id });
        for (const [k, task] of (one.tasks ?? []).entries())
            await w.create(proof2_make_contract_js_1.SECTION_TASK, { line_number: String(k + 1), ...task }, { parent: id });
        return { id, line };
    };
    /** A project agreed with its sections. */
    const deal = async (name, sections) => {
        const id = await w.create(proof2_make_contract_js_1.DEAL, { name, currency: 'CAD' }, { customer });
        const made = [];
        for (const one of sections) {
            const added = await section(id, { ...one, name: `${name} ${one.name}` });
            await w.move(proof2_make_contract_js_1.SECTION, added.id, 'include');
            made.push(added);
        }
        return { id, sections: made };
    };
    const all = (type) => world.list(`${proof_world_js_1.N}query.${type}_list`);
    /** The work orders whose name begins so: they take their section's. */
    const worksOf = async (name) => (await all(proof2_make_contract_js_1.WORK)).filter((row) => String(row.values[(0, proof_world_js_1.field)(`${proof2_make_contract_js_1.WORK}_name`)]).startsWith(name));
    const stateOf = (row) => String(row.values[`${proof_world_js_1.N}derived_state_field.machine.${proof2_make_contract_js_1.WORK}`]).split(`state.${proof2_make_contract_js_1.WORK}_`)[1];
    const makeWorks = async (project) => w.press(`${proof2_make_contract_js_1.DEAL}_work_orders_generate`, await w.onRecord(proof2_make_contract_js_1.DEAL, project));
    const makeWork = async (id) => w.press(`${proof2_make_contract_js_1.SECTION}_work_orders_generate`, await w.onRecord(proof2_make_contract_js_1.SECTION, id));
    /** A work order of the section by hand, and the section is in work. */
    const startByHand = async (project, id) => {
        const work = await w.create(proof2_make_contract_js_1.WORK, { name: 'By hand' }, { section: id, project });
        await w.move(proof2_make_contract_js_1.SECTION, id, 'start_work');
        return work;
    };
    /** "Bill up to" so many percent; the draft it stands on. */
    const billUpTo = async ({ id, line }, upTo) => {
        const done = await w.press(`${proof2_make_contract_js_1.SECTION}_bill_generate`, {
            ...(await w.onRecord(proof2_make_contract_js_1.SECTION, id)),
            shares: [{ lineId: line, upTo }],
        });
        return done.capabilityResult;
    };
    const issue = async (bill) => {
        await w.edit(proof2_make_contract_js_1.BILL, bill, { document_date: (0, exports.day)() });
        await posted(`${proof2_make_contract_js_1.BILL}_action_issue`, bill);
        return bill;
    };
    const voided = async (type, id) => w.tried(`${type}_action_void`, await w.onRecord(type, id, {}));
    /** Money received from the customer. */
    const receive = async (amount) => {
        const id = await w.create(proof2_make_contract_js_1.PAYMENT, {
            name: 'Deposit',
            currency: 'CAD',
            document_date: (0, exports.day)(),
            amount: plain(amount),
        }, { customer });
        await posted(`${proof2_make_contract_js_1.PAYMENT}_action_issue`, id);
        return id;
    };
    /** So much of it held for a project. */
    const hold = async (payment, project, amount) => {
        const id = await w.create(proof2_make_contract_js_1.HELD, {
            name: 'Held',
            currency: 'CAD',
            document_date: (0, exports.day)(),
            amount: plain(amount),
        }, { customer, held_for: project });
        await posted(`${proof2_make_contract_js_1.HELD}_action_issue`, id, {
            source: payment,
            applicationId: (0, node_crypto_1.randomUUID)(),
        });
        return id;
    };
    const visit = async (url, body) => {
        const answer = await fetch(url, body
            ? {
                method: 'POST',
                headers: { ...manager.headers, origin: url.origin },
                body: new URLSearchParams(body),
                redirect: 'manual',
            }
            : manager);
        return { status: answer.status, html: await answer.text() };
    };
    const forms = (html) => html
        .split('<form')
        .slice(1)
        .map((one) => Object.fromEntries([
        ...one
            .split('</form>')[0]
            .matchAll(/name="([^"]+)"[^>]*?value="([^"]*)"/gu),
    ].map(([, name, value]) => [
        name,
        value.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
    ])));
    /** "Review held money", then "Confirm use of held money", on the payment's
     * page; what the refusal says when it does not go through. */
    const useHeld = async (payment, bill, amount) => {
        const page = w.urlOf(proof2_make_contract_js_1.PAYMENT, payment);
        page.searchParams.set('openBalances', 'held');
        const held = (await visit(page)).html;
        const offered = forms(held).find((one) => one.paymentAction === 'heldUseReview');
        strict_1.default.ok(offered, `no held amount is offered: ${(0, proof_world_js_1.words)(held).slice(-900)}`);
        const reviewed = await visit(page, {
            ...offered,
            balanceTarget: bill,
            balanceAmount: amount,
        });
        const confirm = forms(reviewed.html).find((one) => one.paymentAction === 'heldUse');
        if (!confirm)
            return (0, proof_world_js_1.words)(reviewed.html).slice(-900);
        const done = await visit(page, confirm);
        return done.status === 303 ? 'done' : (0, proof_world_js_1.words)(done.html).slice(-900);
    };
    /** A use of money on a bill, or on a hold, taken back. */
    const release = async (payment, uses, which, 
    /** Words beside the button, where several uses stand there. */
    beside = '') => {
        const page = w.urlOf(proof2_make_contract_js_1.PAYMENT, payment);
        page.searchParams.set('openBalances', which);
        const shownUses = (await visit(page)).html;
        const offered = forms(shownUses).find((one, k) => shownUses.split('<form')[k].slice(-500).includes(beside) &&
            one.paymentAction === 'unapplyReview' &&
            one.operationId === `${proof_world_js_1.N}operation.${uses}_create`);
        strict_1.default.ok(offered, 'no release is offered');
        const confirm = forms((await visit(page, offered)).html).find((one) => one.paymentAction === 'unapply');
        strict_1.default.ok(confirm, 'the release is not confirmed');
        return (await visit(page, confirm)).status;
    };
    /** The list "Ready to bill": what it answers when it is opened, and what it
     * holds of one record type. */
    const readyToBill = async (type) => {
        const list = new URL('/', app.baseUrl);
        list.searchParams.set('surface', ready_list_js_1.READY_LIST);
        list.searchParams.set(`${proof_world_js_1.N}parameter.${type}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
        const page = await visit(list);
        return {
            offered: /Ready to bill/u.test(page.html),
            asked: page.status,
            page: (0, proof_world_js_1.words)(page.html),
        };
    };
    /** What the books hold by role, debit less credit, in dollars. */
    const books = async () => {
        const { rows } = await pool.query(`SELECT replace(a.kind_role_id,'northstar.ledger:role.','') AS role,
              sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        GROUP BY 1`);
        return Object.fromEntries(rows.map((r) => [r.role, Number(r.net)]));
    };
    const since = async () => {
        const before = await books();
        return async () => Object.fromEntries(Object.entries(await books())
            .map(([role, net]) => [role, net - (before[role] ?? 0)])
            .filter(([, net]) => net !== 0)
            .map(([role, net]) => [role, cents(net)]));
    };
    /** What a draft comes to: its total stands on it once it is issued. */
    const draftTotal = async (bill) => (await linesOf(proof2_make_contract_js_1.BILL, bill))
        .reduce((sum, { values }) => sum + Number(values[(0, proof_world_js_1.field)(`${proof2_make_contract_js_1.BILL}_lines_amount`)]), 0)
        .toFixed(2);
    return {
        ...w,
        review,
        posted,
        shown,
        money,
        linesOf,
        section,
        deal,
        all,
        worksOf,
        stateOf,
        makeWorks,
        makeWork,
        startByHand,
        billUpTo,
        issue,
        voided,
        receive,
        hold,
        useHeld,
        release,
        readyToBill,
        since,
        balance: (bill) => money(proof2_make_contract_js_1.BILL, bill, 'balance'),
        total: (bill) => money(proof2_make_contract_js_1.BILL, bill, 'total'),
        drafted: draftTotal,
        draftTotal,
        price: (project) => money(proof2_make_contract_js_1.DEAL, project, 'agreed_price'),
    };
}
