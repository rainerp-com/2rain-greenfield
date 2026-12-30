"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-410 (estimate 304 s)
/**
 * TAKE-OFFER-1: Take and Put back are offered only at the record steps the
 * owner declared, read on the real record and slip pages, and a direct
 * request at any other step is still refused by the server, naming the step.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const DETAIL = `${NS}:surface.custom_repair_order_detail`;
const SLIP_DETAIL = `${NS}:surface.custom_repair_order_lines_stock_slip_detail`;
/** A pressable control with exactly these words. */
const control = (label) => new RegExp(`<(button|a)\\b[^>]*>\\s*${label}\\s*</\\1>`, 'u');
const TAKE_CONTROL = control('Take parts from stock');
const PUT_BACK_CONTROL = control('Prepare return');
const refusal = async (run) => {
    try {
        const r = (await run());
        return r.outcome === 'succeeded'
            ? 'succeeded'
            : String(r.error?.message ?? r.outcome);
    }
    catch (error) {
        return String(error.message);
    }
};
(0, node_test_1.default)('TAKE-OFFER-1: Take and Put back are offered only at the declared record steps', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('line-stock-offer', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'line-stock-offer', {
            member: {
                returnPanel: true,
                take: {
                    when: 'button',
                    inStates: [`${NS}:state.custom_repair_order_parts_used`],
                },
            },
        });
        try {
            const page = async (surface, record) => {
                const scope = surface
                    .replace(':surface.', ':parameter.')
                    .replace(/_detail$/u, '_get_legal_entity_scope');
                const response = await fetch(`${w.app.baseUrl}/?surface=${encodeURIComponent(surface)}&record=${record}&${encodeURIComponent(scope)}=${agent_world_js_1.COMPANY}`, { headers: { cookie: 'northstar-demo-actor=manager' } });
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html);
                return html;
            };
            /** A press from a page opened earlier, as plain words. */
            const press = async (surface, record, action) => {
                const scope = surface
                    .replace(':surface.', ':parameter.')
                    .replace(/_detail$/u, '_get_legal_entity_scope');
                const response = await fetch(`${w.app.baseUrl}/?surface=${encodeURIComponent(surface)}&record=${record}&${encodeURIComponent(scope)}=${agent_world_js_1.COMPANY}`, {
                    method: 'POST',
                    headers: {
                        cookie: 'northstar-demo-actor=manager',
                        origin: w.app.baseUrl,
                        'content-type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams({
                        compositionAction: `${NS}:action.${action}`,
                    }),
                });
                return (await response.text())
                    .replace(/<[^>]+>/gu, ' ')
                    .replace(/\s+/gu, ' ');
            };
            const move = async (recordId, local, revision) => w.succeeded(await w.world.invoke(`custom_repair_order_action_${local}`, {
                recordId,
                expectedRevision: revision,
            }));
            const job = await w.order('JOB-1', [
                { description: 'Hose', qty: '2', item: w.item },
            ]);
            // Its own record, so a slip wrongly prepared here reaches no later case.
            const draft = await w.order('JOB-0', [
                { description: 'Valve', qty: '1', item: w.item },
            ]);
            let slipId = '';
            await t.test('a record at an earlier step shows no Take, and a direct Take is refused naming the step', async () => {
                const html = await page(DETAIL, draft.recordId);
                strict_1.default.match(html, /JOB-0/u);
                strict_1.default.doesNotMatch(html, TAKE_CONTROL, 'Take is offered at a step that refuses it');
                strict_1.default.equal(await refusal(() => w.take(draft.recordId)), 'Parts can be taken only while the Repair order is Parts used.', 'a direct Take at another step was not refused');
                strict_1.default.match(await press(DETAIL, draft.recordId, line_stock_world_js_1.TAKE), /Parts can be taken only while the Repair order is Parts used\. Nothing was changed\./u, 'an old page’s Take does not say which step it needs');
                strict_1.default.deepEqual(await w.slips(draft.recordId), []);
            });
            await t.test('at the declared step both are offered', async () => {
                await move(job.recordId, 'parts_used', 1);
                strict_1.default.match(await page(DETAIL, job.recordId), TAKE_CONTROL, 'Take is not offered at its declared step');
                w.succeeded(await w.take(job.recordId));
                const [slip] = await w.slips(job.recordId);
                slipId = slip.id;
                w.succeeded(await w.post(await w.review(slipId)));
                const slipPage = await page(SLIP_DETAIL, slipId);
                strict_1.default.match(slipPage, PUT_BACK_CONTROL, 'Put back is not offered at a take step');
                // REPAIR-EDGES-1: Take acts on the order, not on its own slip.
                strict_1.default.doesNotMatch(slipPage, new RegExp(`data-operation-id="${NS}:operation.${line_stock_world_js_1.TAKE}"`, 'u'), 'the slip’s own page offers a Take that can only be refused');
            });
            await t.test('after the step neither is offered, and a direct Put back is refused naming the step', async () => {
                await move(job.recordId, 'done', 2);
                strict_1.default.doesNotMatch(await page(DETAIL, job.recordId), TAKE_CONTROL, 'Take is offered after the take step');
                strict_1.default.doesNotMatch(await page(SLIP_DETAIL, slipId), PUT_BACK_CONTROL, 'Put back is offered after the take step');
                strict_1.default.equal(await refusal(() => w.world.invoke(PUT_BACK, { recordId: slipId })), 'Parts can be put back only while the Repair order is Parts used.', 'a direct Put back at another step was not refused');
                strict_1.default.match(await press(SLIP_DETAIL, slipId, PUT_BACK), /Parts can be put back only while the Repair order is Parts used\. Nothing was changed\./u, 'an old page’s Put back does not say which step it needs');
                strict_1.default.equal(await w.onHand(), 8);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
