"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withMakeWorld = void 0;
/**
 * PROOF-2, SCENARIOS-MAKE.md: a company whose owner's changes are compiled as
 * the installed application (`proof2-repair-world.ts`), with its books, its
 * pages and the moves that also move another record.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_names_js_1 = require("./proof-names.js");
const proof_world_js_1 = require("./proof-world.js");
const proof2_repair_world_js_1 = require("./proof2-repair-world.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
function pages(w) {
    const { app } = w;
    const books = async () => {
        const company = async (args) => w.onRecord('legal_entity', agent_world_js_1.COMPANY, args);
        await w.press('bookkeeping_books_start_set', await company({ date: '2020-01-01', expectedPrior: '' }));
        await w.press('bookkeeping_chart_setup', await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }));
    };
    const urlOf = (type, recordId) => {
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${proof_names_js_1.N}surface.${type}_detail`);
        url.searchParams.set('record', recordId);
        url.searchParams.set(`${proof_names_js_1.N}parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
        return url;
    };
    /** The record's own page, as words. */
    const page = async (type, recordId) => (0, proof_world_js_1.words)(await (await fetch(urlOf(type, recordId), MANAGER)).text());
    /** A move, reviewed first where it also moves another record. */
    const move = async (type, recordId, action) => {
        const operationId = `${proof_names_js_1.N}operation.${type}_action_${action}`;
        const { runtime } = app;
        const both = await runtime.entry.run(MANAGER, (view) => Promise.resolve((0, semantic_operation_gateway_js_1.moveDeclaresLinkedStep)(view, operationId)));
        if (!both)
            return w.move(type, recordId, action);
        const reviewed = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), operationId, recordId, agent_world_js_1.COMPANY));
        if (!reviewed.grant)
            throw new Error(`refused at the review: ${JSON.stringify(reviewed)}`);
        const done = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: reviewed.grant ?? null,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    return { ...w, books, urlOf, page, move };
}
const withMakeWorld = (slug, steps, run, place) => (0, proof2_repair_world_js_1.withRepairWorld)(slug, steps, (w) => run(pages(w)), place);
exports.withMakeWorld = withMakeWorld;
