"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CURED_STEPS = void 0;
exports.cured = cured;
/**
 * PROOF-3: SCENARIOS-HIRE.md S40 (two pumps on one order), the days to pay of
 * S5, and the job that follows its order (S19, S25, S27), which batch 274
 * cures: one order whose lines each book a pump. Drafts by the functions of
 * Customize's forms, then the days of the scenarios with their own figures.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customer_terms_world_js_1 = require("./customer-terms-world.js");
const proof_hire_price_js_1 = require("./proof-hire-price.js");
const proof_hire_stock_js_1 = require("./proof-hire-stock.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const proof_world_js_1 = require("./proof-world.js");
const several_units_js_1 = require("./several-units.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const COLLECT = 'custom_collections';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const id = (kind, local) => `${proof_world_js_1.N}${kind}.${local}`;
const terms = {
    name: 'When it is due: the order, then the customer, then 30 days',
    draft: () => ({
        kind: 'declareDueTerms',
        entity: (0, proof_world_js_1.entity)(several_units_js_1.INVOICE),
        companyDays: '30',
        orders: [`${(0, proof_world_js_1.relation)(`${several_units_js_1.UNIT}_parent`)} new`],
    }),
};
const collections = [
    {
        name: 'Collections, and the day an order asks for one',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, proof_world_js_1.entity)(several_units_js_1.ORDER),
                field: { label: 'Collect on', type: 'date' },
            },
            {
                kind: 'extendLifecycle',
                entity: (0, proof_world_js_1.entity)(several_units_js_1.ORDER),
                states: [],
                transitions: [
                    { label: 'Back to draft', from: 'Agreed', to: 'Draft' },
                ],
                editableIn: ['Agreed'],
            },
            (0, three_in_one_setup_js_1.recordType)('Collections', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Day', type: 'date' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_world_js_1.entity)(COLLECT), 'Order', (0, proof_world_js_1.entity)(several_units_js_1.ORDER), false),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_world_js_1.entity)(COLLECT),
                initial: 'Planned',
                states: [
                    { label: 'Planned' },
                    { label: 'Done', role: 'success' },
                    { label: 'Not needed' },
                ],
                transitions: [
                    { label: 'Collected', from: 'Planned', to: 'Done' },
                    {
                        label: 'Call off',
                        from: 'Planned',
                        to: 'Not needed',
                        cancels: true,
                    },
                    { label: 'Plan again', from: 'Not needed', to: 'Planned' },
                ],
            },
        ]),
    },
    {
        name: 'An order makes its collection',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Plan collection',
            source: (0, proof_world_js_1.entity)(several_units_js_1.ORDER),
            target: {
                kind: 'create',
                entity: (0, proof_world_js_1.entity)(COLLECT),
                backLink: (0, proof_world_js_1.relation)(`${COLLECT}_order`),
                header: [
                    { from: (0, proof_world_js_1.field)(`${several_units_js_1.ORDER}_name`), to: (0, proof_world_js_1.field)(`${COLLECT}_name`) },
                    { from: (0, proof_world_js_1.field)(`${several_units_js_1.ORDER}_collect_on`), to: (0, proof_world_js_1.field)(`${COLLECT}_day`) },
                ],
                repeat: 'once',
            },
        }),
    },
    {
        name: 'The collection follows its order',
        draft: () => ({
            kind: 'declareFollower',
            entity: (0, proof_world_js_1.entity)(several_units_js_1.ORDER),
            madeBy: id('operation', `${several_units_js_1.ORDER}_collections_generate`),
            dateFrom: (0, proof_world_js_1.field)(`${several_units_js_1.ORDER}_collect_on`),
            dateTo: (0, proof_world_js_1.field)(`${COLLECT}_day`),
            stages: [id('state', `${several_units_js_1.ORDER}_agreed`)],
            follows: [id('state', `${COLLECT}_planned`)],
            callOff: [id('operation', `${COLLECT}_action_call_off`)],
            takeUp: id('operation', `${COLLECT}_action_plan_again`),
        }),
    },
];
exports.CURED_STEPS = [
    ...several_units_js_1.UNIT_STEPS,
    several_units_js_1.price,
    terms,
    ...collections,
    (0, proof_hire_stock_steps_js_1.guard)(several_units_js_1.ORDER, 'Close', {
        kind: 'linkedHereIn',
        link: (0, proof_world_js_1.relation)(`${COLLECT}_order`),
        states: ['Done', 'Not needed'],
        whenNone: 'allow',
    }),
];
async function cured(t, w) {
    const s = await (0, several_units_js_1.severalUnits)(w);
    const [p1, p2] = s.pumps;
    const alder = await w.party('Alder');
    const birk = await w.party('Birk');
    const START = '2027-06-01T09:00';
    const d = (n) => (0, proof_hire_price_js_1.later)(START, n);
    const gateway = w.world.runtime.operationGateway;
    const issue = async (invoice, day) => {
        await w.clock(`${day}T12:00`);
        await w.edit(several_units_js_1.INVOICE, invoice, { document_date: day });
        const { review, confirm } = (0, customer_terms_world_js_1.office)(w);
        const read = await review(invoice, several_units_js_1.INVOICE);
        await confirm(read, several_units_js_1.INVOICE);
        return (await w.world.read(several_units_js_1.INVOICE, invoice)).values[(0, proof_world_js_1.field)(`${several_units_js_1.INVOICE}_due_date`)];
    };
    const invoiceOf = async (line) => (await w.charges(line, several_units_js_1.INVOICE)).map((c) => c.invoice);
    const amounts = async (line) => (await w.charges(line, several_units_js_1.INVOICE)).map((c) => (Number(c.cents) / 100).toFixed(2));
    /** S40: P-1 out 10 days, P-2 out 4 days, on one order. */
    const twoOut = async (customer, name) => {
        const one = await s.order(customer, name);
        const [a, b] = [await one.unit(d(0), d(10)), await one.unit(d(0), d(4))];
        if (name === 'S40')
            await w.publish(several_units_js_1.UNIT, a.line, several_units_js_1.RULE, {
                day: '90',
                week: '330',
                fourWeek: '840',
            });
        return { one, a, b };
    };
    await t.test('HIRE S40 two pumps on one order: 600.00 + 330.00 on one invoice of 930.00, stock 1/2, 2/1, 3/0', async () => {
        const { one, a, b } = await twoOut(alder, 'S40');
        await w.clock(d(-1));
        await one.move('agree');
        for (const [unit, pump] of [
            [a, p1],
            [b, p2],
        ]) {
            await unit.move('agree');
            await unit.hold(pump);
            await unit.confirm();
        }
        await w.clock(START);
        await a.out();
        await b.out();
        strict_1.default.equal(await s.pieces(), '1/2');
        await w.clock(d(4));
        await b.back();
        strict_1.default.equal(await s.pieces(), '2/1');
        // Closed while P-1 is out?
        const closing = await (0, proof_hire_stock_js_1.refusal)(one.move('close'));
        strict_1.default.match(closing, /open booking|still out|in use/iu, closing);
        await w.clock(d(10));
        await a.back();
        strict_1.default.equal(await s.pieces(), '3/0');
        for (const press of ['once', 'twice']) {
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded', press);
            strict_1.default.deepEqual([await amounts(a.line), await amounts(b.line)], [['600.00'], ['330.00']], press);
        }
        const [first, ...more] = new Set([
            ...(await invoiceOf(a.line)),
            ...(await invoiceOf(b.line)),
        ]);
        strict_1.default.equal(more.length, 0, 'two invoices');
        // S5: Alder has 30 days: the company's own.
        strict_1.default.equal(await issue(first, '2027-07-01'), '2027-07-31');
        strict_1.default.equal(Number((await w.world.read(several_units_js_1.INVOICE, first)).values[(0, proof_world_js_1.field)(`${several_units_js_1.INVOICE}_total`)]).toFixed(2), '930.00');
        // Undo: void, and both lines are billed again, once each.
        strict_1.default.equal(await w.voided(several_units_js_1.INVOICE, first), 'succeeded');
        strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
        strict_1.default.deepEqual([await amounts(a.line), await amounts(b.line)], [['600.00'], ['330.00']]);
    });
    await t.test('HIRE S5 the days to pay follow the customer: 14 days, 1 July is due 15 July', async () => {
        await w.press('party_update', {
            recordId: birk,
            expectedRevision: await w.revision('party', birk),
            patch: { [(0, proof_world_js_1.field)('custom_party_days_to_pay')]: '14' },
        });
        const base = (0, proof_hire_price_js_1.later)(START, 30);
        const one = await s.order(birk, 'S5');
        const a = await one.unit(base, (0, proof_hire_price_js_1.later)(base, 3));
        await w.clock((0, proof_hire_price_js_1.later)(base, -1));
        await one.move('agree');
        await a.move('agree');
        await a.hold(p1);
        await a.confirm();
        await w.clock(base);
        await a.out();
        await w.clock((0, proof_hire_price_js_1.later)(base, 3));
        await a.back();
        strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
        const [invoice] = await invoiceOf(a.line);
        strict_1.default.equal(await issue(invoice, '2027-07-05'), '2027-07-19');
    });
    /** A press whose record has a follower: read, then the yes to that. */
    const agreed = async (operation, input) => w.app.runtime.entry.run(MANAGER, async (view) => {
        const operationId = id('operation', operation);
        const ui = (yes) => w.app.runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY, undefined, yes);
        const { operations } = view.projections.operation.payload;
        const asks = operations.find((one) => one.operationId === operationId)
            ?.confirmation === 'humanRequired';
        const request = {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            confirmationGrant: asks
                ? w.app.runtime.operationMediation.issueOrdinaryGrant(view, operationId, input)
                : null,
        };
        const asked = await gateway.previewFollows(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() }, ui());
        const done = await gateway.invoke(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() }, ui(asked?.digest));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return asked?.sentences ?? [];
    });
    const collectionsOf = async (order) => (await w.world.list(`${proof_world_js_1.N}query.${COLLECT}_list`))
        .filter(({ values }) => values[(0, proof_world_js_1.field)(`${COLLECT}_name`)] === order)
        .map(({ values }) => `${String(values[`${proof_world_js_1.N}derived_state_field.machine.${COLLECT}`]).split(`state.${COLLECT}_`)[1]} ${String(values[(0, proof_world_js_1.field)(`${COLLECT}_day`)])}`);
    await t.test('HIRE S19, S25 the collection is made, moved and called off with its order, once', async () => {
        const one = await s.order(alder, 'Follows');
        const on = (args = {}) => w.onRecord(several_units_js_1.ORDER, one.id).then((r) => ({ ...r, ...args }));
        await w.edit(several_units_js_1.ORDER, one.id, { collect_on: '2027-08-08' });
        strict_1.default.deepEqual(await collectionsOf('Follows'), []);
        const made = await agreed(`${several_units_js_1.ORDER}_action_agree`, await on());
        strict_1.default.ok(made.length, 'nothing was read before the yes');
        strict_1.default.deepEqual(await collectionsOf('Follows'), ['planned 2027-08-08']);
        await agreed(`${several_units_js_1.ORDER}_update`, await on({ patch: { [(0, proof_world_js_1.field)(`${several_units_js_1.ORDER}_collect_on`)]: '2027-08-10' } }));
        strict_1.default.deepEqual(await collectionsOf('Follows'), ['planned 2027-08-10']);
        await agreed(`${several_units_js_1.ORDER}_action_back_to_draft`, await on());
        strict_1.default.deepEqual(await collectionsOf('Follows'), [
            'not_needed 2027-08-10',
        ]);
        // Undo: agreed again, the same one is taken up, never a second.
        await agreed(`${several_units_js_1.ORDER}_action_agree`, await on());
        strict_1.default.deepEqual(await collectionsOf('Follows'), ['planned 2027-08-10']);
    });
}
