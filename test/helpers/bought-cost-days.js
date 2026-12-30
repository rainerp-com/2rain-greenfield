"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openBooks = openBooks;
exports.expeditions = expeditions;
/**
 * LAST-RULES-1: the days of the company of `bought-cost-steps.ts`, by the
 * operations its pages press. An action is reviewed first, and exactly what was
 * read is confirmed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const bought_cost_steps_js_1 = require("./bought-cost-steps.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_repair_shop_js_1 = require("./proof2-repair-shop.js");
const stage_bills_shop_js_1 = require("./stage-bills-shop.js");
const proof2_repair_world_js_1 = require("./proof2-repair-world.js");
const without_permission_js_1 = require("./without-permission.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The books of a company are opened, so that a bill can be issued. */
async function openBooks(w) {
    const company = (args) => w.onRecord('legal_entity', w.company, args);
    await w.press('bookkeeping_books_start_set', await company({ date: '2020-01-01', expectedPrior: '' }));
    await w.press('bookkeeping_chart_setup', await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }));
}
async function expeditions(w) {
    const { runtime } = w.app;
    await openBooks(w);
    const client = await w.party('Fern Society');
    const outfitter = await w.party('Outfitter');
    const today = (0, proof2_repair_shop_js_1.day)();
    let made = 0;
    const trip = async (name) => w.create(bought_cost_steps_js_1.TRIP, { name, currency: 'CAD' }, { client });
    const errand = async (on, name, more = {}, links = {}) => w.create(bought_cost_steps_js_1.ERRAND, {
        line_number: String((made += 1)),
        errand: name,
        guessed: '120',
        charged: '144',
        ...more,
    }, { parent: on, ...links });
    /** A request with one wish for the trip: 10 for 120.00, as a rule. */
    const wish = async (on, links = {}, more = {}) => {
        const request = await w.create(bought_cost_steps_js_1.REQUEST, {
            name: 'Request',
            currency: 'CAD',
        });
        const line = await w.create(bought_cost_steps_js_1.WISH, {
            line_number: '1',
            wish: 'Ropes',
            count: '10',
            measure: 'pcs',
            worth: '120',
            ...more,
        }, { parent: request, for_the_trip: on, ...links });
        return { request, line };
    };
    const paper = async (type, lines, currency = 'CAD') => {
        const id = await w.create(type, { name: 'Paper', currency, document_date: today }, { supplier: outfitter });
        const of = [];
        for (const [at, one] of lines.entries())
            of.push(await w.create(`${type}_lines`, {
                line_number: String(at + 1),
                item: 'Ropes',
                amount: one.amount,
                ...(one.count && {
                    count: one.count,
                    measure: one.measure ?? 'pcs',
                }),
            }, {
                parent: id,
                ...(one.trip && { expedition: one.trip }),
                ...(one.wish && { wish: one.wish }),
                ...(one.noteLine && { note_line: one.noteLine }),
            }));
        await w.post(`${type}_action_issue`, id);
        return { id, lines: of };
    };
    /** The action that comes home and prepares the bill; what its review said. */
    const { press } = (0, stage_bills_shop_js_1.billing)(w);
    const home = (id) => press(bought_cost_steps_js_1.TRIP, id, 'come_home');
    const buttonId = w.authored.documentGenerations
        .find(({ label }) => label === bought_cost_steps_js_1.CHARGE)
        .operationId.split(':operation.')[1];
    /** The same by its button, on a trip that is home; what it answered. */
    const charge = (id) => (0, proof2_repair_world_js_1.said)((async () => w.press(buttonId, await w.onRecord(bought_cost_steps_js_1.TRIP, id)))().then((done) => {
        const notes = done.capabilityResult
            .notes;
        throw new Error((notes ?? []).join('\n'));
    }));
    /** The client's bills of a trip: stage and amounts, in the order made. */
    const known = new Set();
    const bills = async () => {
        const found = [];
        for (const { recordId } of await w.all(bought_cost_steps_js_1.BILL)) {
            if (known.has(recordId))
                continue;
            const lines = await w.linesOf(`${bought_cost_steps_js_1.BILL}_lines`, recordId);
            found.push({
                id: recordId,
                state: (await w.state(bought_cost_steps_js_1.BILL, recordId)),
                amounts: lines
                    .map(({ values }) => Number(values[(0, proof_names_js_1.field)(`${bought_cost_steps_js_1.BILL}_lines_amount`)]).toFixed(2))
                    .sort((a, b) => Number(b) - Number(a)),
                text: lines.map(({ values }) => JSON.stringify(values)).join(' '),
            });
        }
        return found;
    };
    const drafts = async () => (await bills())
        .filter(({ state }) => state === 'draft')
        .map(({ amounts }) => amounts);
    const issue = async () => {
        const [draft] = (await bills()).filter(({ state }) => state === 'draft');
        strict_1.default.ok(draft, 'there is no draft to issue');
        await w.edit(bought_cost_steps_js_1.BILL, draft.id, { document_date: today });
        await w.post(`${bought_cost_steps_js_1.BILL}_action_issue`, draft.id);
        return draft.amounts;
    };
    /** The draft reviewed for Issue; the yes to it is the caller's to send. */
    const toIssue = async () => {
        const [draft] = (await bills()).filter(({ state }) => state === 'draft');
        strict_1.default.ok(draft, 'there is no draft to issue');
        await w.edit(bought_cost_steps_js_1.BILL, draft.id, { document_date: today });
        const operationId = `${proof_names_js_1.N}operation.${bought_cost_steps_js_1.BILL}_action_issue`;
        const reviewed = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, draft.id, w.company));
        return () => runtime.entry.run(MANAGER, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
    };
    /** So much of the client's billed difference is credited, and issued. */
    const give = async (amount) => {
        for (const { recordId } of await w.all(bought_cost_steps_js_1.BILL)) {
            if (known.has(recordId))
                continue;
            for (const line of await w.linesOf(`${bought_cost_steps_js_1.BILL}_lines`, recordId)) {
                if (!/difference/u.test(JSON.stringify(line.values)))
                    continue;
                const id = await w.create(bought_cost_steps_js_1.GIVEN, { name: 'Credit', currency: 'CAD', document_date: today }, { customer: client, invoice: recordId });
                await w.create(`${bought_cost_steps_js_1.GIVEN}_lines`, { line_number: '1', item: 'Ropes', amount }, { parent: id, invoice_line: line.recordId });
                await w.post(`${bought_cost_steps_js_1.GIVEN}_action_issue`, id);
                return;
            }
        }
        throw new Error('no difference was billed');
    };
    const fresh = async () => {
        for (const { recordId } of await w.all(bought_cost_steps_js_1.BILL))
            known.add(recordId);
    };
    /** What "Ready to bill" tells of a trip that is home. */
    const readyRow = async (id) => {
        const button = w.authored.documentGenerations.find(({ label }) => label === bought_cost_steps_js_1.CHARGE);
        const all = await runtime.entry.run(MANAGER, (view) => runtime.unbilledLines.ready(view, w.company, button));
        strict_1.default.ok(all.status === 'read', all.status);
        return all.rows.find(({ recordId }) => recordId === id) ?? null;
    };
    const ready = async (id) => (await readyRow(id))?.amount ?? null;
    /** Runs it while the person may not do this, and gives the right back. */
    const without = async (permission, run) => {
        const at = await runtime.entry.run(MANAGER, ({ tenantId, environmentId, principalId }) => Promise.resolve({ tenantId, environmentId, principalId }));
        const restore = await (0, without_permission_js_1.withoutPermission)({
            admin: w.pool,
            tenant: at.tenantId,
            environment: at.environmentId,
        }, { principal: at.principalId }, `${proof_names_js_1.N}permission.${permission}`);
        try {
            await run();
        }
        finally {
            await restore();
        }
    };
    const voided = async (type, id) => (0, proof2_repair_world_js_1.said)((async () => w.press(`${type}_action_void`, await w.onRecord(type, id, {})))());
    return {
        trip,
        errand,
        wish,
        note: (lines, currency) => paper(bought_cost_steps_js_1.NOTE, lines, currency),
        credit: (lines, currency) => paper(bought_cost_steps_js_1.BACK, lines, currency),
        home,
        charge,
        bills,
        drafts,
        issue,
        toIssue,
        give,
        fresh,
        ready,
        readyRow,
        without,
        voided,
    };
}
