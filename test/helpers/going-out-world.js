"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withGoingWorld = void 0;
exports.goingOver = goingOver;
/**
 * GOING-OUT-1: the company of `going-out-design.ts` on PostgreSQL, over the
 * world of MONEY-ASKS-1: its actions pressed as a page presses them, money
 * used on a bill and taken back again, and a tent booked and handed over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const credit_limit_js_1 = require("../../packages/canonical-model/src/credit-limit.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const going_out_design_js_1 = require("./going-out-design.js");
const money_asks_design_js_1 = require("./money-asks-design.js");
const money_asks_world_js_1 = require("./money-asks-world.js");
const proof_names_js_1 = require("./proof-names.js");
const USES = 'custom_payment_uses';
function goingOver(w) {
    const { runtime } = w;
    const op = (local) => `${proof_names_js_1.N}operation.${local}`;
    /** Why the action would be refused, as its page says before the yes. */
    const stops = (type, action, id) => runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => runtime.operationGateway.previewMoveStop(view, op(`${type}_action_${action}`), id, agent_world_js_1.COMPANY));
    /** What the page shows before the yes to let one go. */
    const figures = (type, action, id) => runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => runtime.operationGateway.previewCreditFigures(view, op(`${type}_action_${action}`), id, agent_world_js_1.COMPANY));
    const move = async (type, action, id, more) => (0, money_asks_world_js_1.said)(w
        .onRecord(type, id)
        .then((input) => w.press(`${type}_action_${action}`, { ...input, ...more })));
    /** One that lets a record go: the figures read, then the yes to them. */
    const letGo = async (type, action, id) => {
        const read = await figures(type, action, id);
        return {
            sentence: read?.sentence ?? null,
            confirm: () => move(type, action, id, { [credit_limit_js_1.FIGURES_SEEN]: read?.seen }),
        };
    };
    /** So much of a payment used on a bill; `back` takes it off again. */
    const pay = async (bill, amount) => {
        const payment = await w.receive(amount);
        const use = async () => {
            const applicationId = (0, node_crypto_1.randomUUID)();
            await w.press(`${USES}_create`, await w.onRecord(money_asks_design_js_1.PAYMENT, payment, {
                lines: [{ applicationId, target: bill, amount }],
            }));
            return applicationId;
        };
        let used = await use();
        return {
            payment,
            back: async () => w.press(`${USES}_archive`, await w.onRecord(money_asks_design_js_1.PAYMENT, payment, { applicationIds: [used] })),
            again: async () => {
                used = await use();
            },
        };
    };
    let tents = 0;
    /** A tent of its own booked for a record, agreed and not out yet. */
    const booked = async (type, id, slot = 'unit') => {
        tents += 1;
        const tent = await w.create('custom_tents', { name: `T-${String(tents)}` });
        const wall = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 16);
        let at = (await w.press(`${type}_${slot}_hold`, {
            ...(await w.onRecord(type, id)),
            arguments: {
                resourceId: tent,
                quantity: '1',
                interval: { kind: 'now', end: wall(3) },
            },
        })).capabilityResult;
        const step = async (verb, more = {}) => {
            const done = await w.press(`${type}_${slot}_${verb}`, await w.onRecord(type, id, {
                bookingId: at.bookingId,
                bookingRevision: at.revision,
                ...more,
            }));
            at = done.capabilityResult;
        };
        await step('confirm');
        const why = (run) => run.then(() => 'done', (error) => `${error.message} ${error.why ?? ''}`.trim());
        return {
            tent,
            /** What the hand-over's own page says before the yes. */
            stops: () => runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => runtime.operationGateway.previewGoingOut(view, op(`${type}_${slot}_start`), id, agent_world_js_1.COMPANY)),
            out: () => why(step('start', { reason: null })),
            /** What the exchange's own page says before the yes. */
            swapStops: () => runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => runtime.operationGateway.previewGoingOut(view, op(`${type}_${slot}_exchange`), id, agent_world_js_1.COMPANY)),
            /** Another tent in its place, as its own button does it. */
            swap: async () => {
                tents += 1;
                const other = await w.create('custom_tents', {
                    name: `T-${String(tents)}`,
                });
                return why(step('exchange', { replacementResourceId: other, reason: null }));
            },
            /** The same press, by the same key, as often as it is called. */
            outByKey: async () => {
                const input = await w.onRecord(type, id, {
                    bookingId: at.bookingId,
                    bookingRevision: at.revision,
                    reason: null,
                });
                const idempotencyKey = (0, node_crypto_1.randomUUID)();
                return () => why(w.world.invoke(`${type}_${slot}_start`, input, {
                    idempotencyKey,
                }));
            },
            /** Which one it has. */
            unit: async () => (await w.pool.query('SELECT resource_key::text AS unit FROM platform.booking_commitments WHERE booking_id=$1', [at.bookingId])).rows[0].unit,
            back: () => step('return', { reason: null }),
            state: async () => (await w.pool.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [at.bookingId])).rows[0].state,
        };
    };
    const stage = async (type, id) => String(Object.values((await w.read(type, id)).values).find((value) => typeof value === 'string' && value.includes(':state.')))
        .split('_')
        .at(-1);
    /** A button of a booking on the record's own page: what stands before the
     * yes, and the yes. */
    const task = async (type, id, action, inputs = {}) => {
        const url = w.urlOf(type, id);
        const at = { compositionAction: `${proof_names_js_1.N}action.${type}_${action}` };
        const opened = await w.visit(url, at);
        const token = (html, name) => new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
        const taskToken = token(opened.html, 'taskToken');
        strict_1.default.ok(taskToken, opened.text.slice(-900));
        const review = await w.visit(url, {
            ...at,
            taskToken,
            taskStage: 'prepare',
            ...inputs,
        });
        const preparedId = token(review.html, 'preparedId');
        return {
            opened,
            review,
            /** Whether there is a yes at all. */
            offered: preparedId !== undefined,
            yes: async () => (await w.visit(url, {
                ...at,
                taskToken,
                preparedId: preparedId,
                taskStage: 'confirm',
            })).text,
        };
    };
    /** An action's button on the record's own page: the page before the yes. */
    const pressed = async (type, id, action) => {
        const page = await w.visit(w.urlOf(type, id));
        const form = (0, money_asks_world_js_1.formsOf)(page.html).find((one) => one.operationId?.endsWith(`${type}_action_${action}`));
        strict_1.default.ok(form, `no ${action} on the page`);
        return w.visit(w.urlOf(type, id), form);
    };
    return {
        ...w,
        stops,
        figures,
        move,
        letGo,
        pay,
        booked,
        stage,
        task,
        pressed,
    };
}
const withGoingWorld = (slug, run, steps = going_out_design_js_1.GOING_STEPS) => (0, money_asks_world_js_1.withMoneyWorld)(slug, (w) => run(goingOver(w)), steps, (0, going_out_design_js_1.alsoLetsGo)(money_asks_design_js_1.JOB, 'Send unpaid'));
exports.withGoingWorld = withGoingWorld;
