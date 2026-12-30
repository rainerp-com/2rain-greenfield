"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-650 (estimate 200 s)
/**
 * EXCHANGE-ASKS-1, review B1: what is booked may be a type that all companies
 * share, so it has no company of its own. Its exchange is asked, written down
 * and undone all the same, and its Return opens its record.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const exchange_asks_steps_js_1 = require("../helpers/exchange-asks-steps.js");
const exchange_asks_world_js_1 = require("../helpers/exchange-asks-world.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('an exchange of what all companies share', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('exchange-asks-shared', exchange_asks_steps_js_1.SHARED_STEPS, async (w) => {
        const { runtime } = w.app;
        const list = (0, exchange_asks_world_js_1.linkedRecords)(w);
        /** A record of a type that all companies share names no company. */
        const shared = async (type, name, relations = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await w.press(`${type}_create`, {
                recordId,
                values: { [(0, proof_world_js_1.field)(`${type}_name`)]: name },
                relations,
            });
            return recordId;
        };
        const size = await shared(exchange_asks_steps_js_1.SIZE, 'Small');
        const other = await shared(exchange_asks_steps_js_1.SIZE, 'Large');
        const pump = (name, of = size) => shared(exchange_asks_steps_js_1.PUMP, name, { [(0, proof_world_js_1.relation)(`${exchange_asks_steps_js_1.PUMP}_size`)]: of });
        const [a, b, c] = [await pump('A'), await pump('B'), await pump('C')];
        const large = await pump('L', other);
        const from = Math.floor(Date.now() / 60_000) * 60_000 - 30 * 60_000;
        const hire = await w.create(exchange_asks_steps_js_1.HIRE, {
            name: 'H',
            currency: 'CAD',
            starts_at: (0, proof_world_js_1.when)((0, exchange_asks_world_js_1.wall)(from)),
            ends_at: (0, proof_world_js_1.when)((0, proof_hire_price_js_1.later)((0, exchange_asks_world_js_1.wall)(from), 10)),
        }, { customer: await w.party('Alder') });
        await w.move(exchange_asks_steps_js_1.HIRE, hire, 'agree');
        let booking;
        const step = async (verb, args) => {
            const operationId = `${proof_world_js_1.N}operation.${exchange_asks_steps_js_1.HIRE}_pump_${verb}`;
            const done = await runtime.entry.run(MANAGER, async (view) => {
                const { operationGateway, operationMediation } = runtime;
                const input = (await w.onRecord(exchange_asks_steps_js_1.HIRE, hire, args));
                const request = () => ({
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input,
                    confirmationGrant: verb === 'hold'
                        ? null
                        : operationMediation.issueOrdinaryGrant(view, operationId, input),
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                });
                const by = (read) => operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY, undefined, read);
                const follows = await operationGateway.previewFollows(view, request(), by());
                return operationGateway.invoke(view, request(), by(follows?.digest));
            });
            booking = done.capabilityResult;
        };
        const now = () => ({
            bookingId: booking.bookingId,
            bookingRevision: booking.revision,
        });
        const exchange = (to, reason = 'It leaks') => w
            .clock(Date.now())
            .then(() => step('exchange', { ...now(), replacementResourceId: to, reason }));
        const swaps = async () => Promise.all((await list(exchange_asks_steps_js_1.SWAP, hire)).map(async ({ recordId, cells }) => ({
            state: await w.state(exchange_asks_steps_js_1.SWAP, recordId),
            cells,
            trips: await Promise.all((await list(exchange_asks_steps_js_1.TRIP, recordId)).map((one) => w.state(exchange_asks_steps_js_1.TRIP, one.recordId))),
        })));
        await w.clock(from - 60_000);
        await step('hold', {
            resourceId: c,
            quantity: '1',
            interval: {
                kind: 'time',
                start: (0, exchange_asks_world_js_1.wall)(from),
                end: (0, proof_hire_price_js_1.later)((0, exchange_asks_world_js_1.wall)(from), 10),
            },
        });
        await step('confirm', now());
        await t.test('before the hand-over: taken, and nothing is written down; another size is refused', async () => {
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(exchange(large)), /booking\.exchangeOtherKind/u);
            await exchange(a);
            strict_1.default.deepEqual(await swaps(), []);
        });
        await t.test('after it: written down, with what came back copied from the shared one, and a trip each way', async () => {
            await step('start', { ...now(), reason: null });
            await exchange(b);
            const [swap, ...more] = await swaps();
            strict_1.default.deepEqual(more, []);
            strict_1.default.equal(swap.state, 'open');
            for (const cell of [a, b, 'A', 'It leaks'])
                strict_1.default.ok(swap.cells.includes(cell), cell);
            strict_1.default.deepEqual(swap.trips, ['planned', 'planned']);
        });
        await t.test('undone: the Swap and both trips are called off', async () => {
            await exchange(a, 'The wrong one');
            const [swap, ...more] = await swaps();
            strict_1.default.deepEqual(more, []);
            strict_1.default.equal(swap.state, 'taken_back');
            strict_1.default.deepEqual(swap.trips, ['not_needed', 'not_needed']);
        });
        await t.test('a Return that opens a record reads the shared one too', async () => {
            await w.clock(Date.now());
            await step('return', { ...now(), reason: null });
            const [receipt] = await list(exchange_asks_steps_js_1.RECEIPT, hire);
            strict_1.default.ok(receipt.cells.includes('A'));
            strict_1.default.ok(receipt.cells.includes(a));
        });
    });
});
