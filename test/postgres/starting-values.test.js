"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-220 (estimate 416 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL: set up by the drafts of Customize, saved,
 * approved and made live. A job starts at its customer's hourly price, may be
 * typed over, and stays; a part sells at its cost with the owner's own
 * mark-up. Exact amounts throughout.
 *
 * Jobs, customers and parts are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const FROM = 'Hourly price of Customer';
(0, node_test_1.default)('a field that starts from a linked record', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('starting-values', [...starting_values_fixture_js_1.STARTING_SETUP, ...starting_values_fixture_js_1.DOOR_STEPS], async (w) => {
    const s = (0, starting_values_world_js_1.startingWorld)(w);
    const agreed = await s.customer('Agreed', '85.00');
    const plain = await s.customer('Plain');
    const oldPriced = await s.job({ hourly_price: '70.00' }, agreed);
    const oldEmpty = await s.job({}, agreed);
    for (const rule of starting_values_fixture_js_1.STARTING_RULES)
        await w.ship([rule]);
    await t.test('85.00 for one customer, 95.00 for another, exact', async () => {
        strict_1.default.deepEqual(await s.hourly(await s.job({}, agreed)), [
            '85.00',
            '85.00',
            FROM,
        ]);
        strict_1.default.deepEqual(await s.hourly(await s.job({}, plain)), [
            '95.00',
            '95.00',
            'Set amount',
        ]);
        const free = await s.customer('Free', '0.00');
        strict_1.default.deepEqual(await s.hourly(await s.job({}, free)), [
            '0.00',
            '0.00',
            FROM,
        ]);
    });
    await t.test('80.00 typed over it stays 80.00', async () => {
        const typed = await s.job({ hourly_price: '80.00' }, agreed);
        const over = ['80.00', '85.00', `Typed over: ${FROM}`];
        strict_1.default.deepEqual(await s.hourly(typed), over);
        await s.edit(starting_values_fixture_js_1.JOBS, typed, { note: 'Called back' });
        strict_1.default.deepEqual(await s.hourly(typed), over);
        const later = await s.job({}, agreed);
        await s.edit(starting_values_fixture_js_1.JOBS, later, { hourly_price: '80' });
        strict_1.default.deepEqual(await s.hourly(later), over);
        // The looked-up amount typed back in is the looked-up amount again.
        await s.edit(starting_values_fixture_js_1.JOBS, later, { hourly_price: '85.00' });
        strict_1.default.deepEqual(await s.hourly(later), ['85.00', '85.00', FROM]);
    });
    await t.test('a later price changes no saved job', async () => {
        const kept = await s.job({ hours: '3' }, agreed);
        const typed = await s.job({ hourly_price: '80' }, agreed);
        await s.priceOf(agreed, '90.00');
        await s.edit(starting_values_fixture_js_1.JOBS, kept, { note: 'Later', hours: '4' });
        await s.edit(starting_values_fixture_js_1.JOBS, kept, { note: 'Again', hourly_price: '85' });
        strict_1.default.deepEqual(await s.hourly(kept), ['85.00', '85.00', FROM]);
        const { values } = await w.world.read(starting_values_fixture_js_1.JOBS, kept);
        strict_1.default.equal(Number(values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_labour`)]), 340);
        strict_1.default.equal((await s.hourly(typed))[0], '80.00');
        strict_1.default.equal((await s.hourly(await s.job({}, agreed)))[0], '90.00');
        // Emptied by a person: it is looked up again, as of now, and says so.
        await s.edit(starting_values_fixture_js_1.JOBS, typed, { hourly_price: null });
        strict_1.default.deepEqual(await s.hourly(typed), ['90.00', '90.00', FROM]);
    });
    await s.priceOf(agreed, '85.00');
    await t.test('records from before the rule', async () => {
        strict_1.default.deepEqual(await s.hourly(oldPriced), ['70.00', null, null]);
        await s.edit(starting_values_fixture_js_1.JOBS, oldPriced, { note: 'Old' });
        strict_1.default.equal((await s.hourly(oldPriced))[0], '70.00');
        strict_1.default.equal((await s.hourly(oldEmpty))[0], null);
        await s.edit(starting_values_fixture_js_1.JOBS, oldEmpty, { note: 'Old' });
        strict_1.default.deepEqual(await s.hourly(oldEmpty), ['85.00', '85.00', FROM]);
    });
    await t.test('nobody writes the evidence', async () => {
        const forged = {
            [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_hourly_price_looked_up`)]: '1',
            [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_hourly_price_comes_from`)]: 'The boss said so',
        };
        const recordId = (0, node_crypto_1.randomUUID)();
        const create = await w.tried(`${starting_values_fixture_js_1.JOBS}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_name`)]: 'Forged', ...forged },
            relations: { [(0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_customer`)]: agreed },
        });
        // Both are saved, without what only the server writes.
        strict_1.default.equal(create, 'succeeded');
        strict_1.default.deepEqual(await s.hourly(recordId), ['85.00', '85.00', FROM]);
        const made = await s.job({}, agreed);
        const edit = await w.tried(`${starting_values_fixture_js_1.JOBS}_update`, {
            ...(await w.onRecord(starting_values_fixture_js_1.JOBS, made)),
            patch: { ...forged, [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_note`)]: 'Forged' },
        });
        strict_1.default.equal(edit, 'succeeded');
        strict_1.default.deepEqual(await s.hourly(made), ['85.00', '85.00', FROM]);
    });
    await t.test('the mark-up of the owner’s own table', async () => {
        const upTo50 = await s.band('60', '50.00');
        const above = await s.band('35');
        const cheap = await s.material('20.00');
        const dear = await s.material('100.00');
        const listed = await s.material('100.00', '140.00');
        const under = await s.material('100.00', '120.00');
        const on = await s.job({}, plain);
        const [a, b, c, d] = [
            await s.part(on, cheap),
            await s.part(on, dear),
            await s.part(on, listed),
            await s.part(on, under),
        ];
        strict_1.default.deepEqual(await s.selling(a), [
            '32.00',
            '32.00',
            'Cost of Material 20.00 plus 60 %',
        ]);
        strict_1.default.deepEqual(await s.selling(b), [
            '135.00',
            '135.00',
            'Cost of Material 100.00 plus 35 %',
        ]);
        strict_1.default.deepEqual(await s.selling(c), [
            '140.00',
            '140.00',
            'List price of Material',
        ]);
        strict_1.default.equal((await s.selling(d))[0], '135.00');
        const edge = await s.part(on, await s.material('50.00'));
        strict_1.default.equal((await s.selling(edge))[0], '80.00');
        const past = await s.part(on, await s.material('50.01'));
        strict_1.default.equal((await s.selling(past))[0], '67.51');
        const { values } = await w.world.read(starting_values_fixture_js_1.JOBS, on);
        strict_1.default.equal(Number(values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_parts_total`)]), 589.51);
        // New bands and a new cost change no line that is there.
        await s.edit(starting_values_fixture_js_1.BANDS, upTo50, { percent: '10' });
        await s.edit(starting_values_fixture_js_1.BANDS, above, { percent: '5' });
        await s.edit(starting_values_fixture_js_1.MATERIALS, cheap, { cost: '30.00' });
        await s.edit(starting_values_fixture_js_1.PARTS, a, { task: 'Fit twice' });
        strict_1.default.equal((await s.selling(a))[0], '32.00');
        strict_1.default.equal((await s.selling(b))[0], '135.00');
        const next = await s.part(on, cheap);
        strict_1.default.equal((await s.selling(next))[0], '33.00');
        // Two rows for one cost: refused, unless a person gives the amount.
        const twin = await s.band('99', '50');
        const says = await (0, proof_hire_stock_js_1.refusal)(s.part(on, cheap));
        strict_1.default.match(says, /MODULE_STARTING_VALUE_REFUSED.*Two records of “Markups” have the same “Cost up to”/su);
        strict_1.default.doesNotMatch(says, /30(?:\.0+)?\b/u);
        const typed = await s.part(on, cheap, { selling_price: '41.00' });
        strict_1.default.deepEqual(await s.selling(typed), ['41.00', null, 'Typed']);
        await w.press(`${starting_values_fixture_js_1.BANDS}_archive`, await w.onRecord(starting_values_fixture_js_1.BANDS, twin));
        strict_1.default.equal((await s.selling(await s.part(on, cheap)))[0], '33.00');
        // No row covers it: empty, and it says so.
        await w.press(`${starting_values_fixture_js_1.BANDS}_archive`, await w.onRecord(starting_values_fixture_js_1.BANDS, above));
        const none = await s.part(on, dear);
        strict_1.default.deepEqual(await s.selling(none), [
            null,
            null,
            'No record of “Markups” covers it',
        ]);
    });
    await t.test('a button, a step and the assistant fill it in the same way', async () => {
        const enquiry = await w.create(starting_values_fixture_js_1.ENQUIRIES, { name: 'Pump' }, { customer: agreed });
        const calls = async () => (await w.world.list(`northstar.app:query.${starting_values_fixture_js_1.CALLS}_list`)).map(({ recordId }) => recordId);
        const made = async (press) => {
            const before = await calls();
            await press();
            const added = (await calls()).filter((id) => !before.includes(id));
            strict_1.default.equal(added.length, 1);
            return s.shown(starting_values_fixture_js_1.CALLS, added[0], 'hourly_price');
        };
        const looked = ['85.00', '85.00', FROM];
        strict_1.default.deepEqual(await made(async () => w.press(`${starting_values_fixture_js_1.ENQUIRIES}_calls_generate`, await w.onRecord(starting_values_fixture_js_1.ENQUIRIES, enquiry))), looked);
        strict_1.default.deepEqual(await made(() => w.move(starting_values_fixture_js_1.ENQUIRIES, enquiry, 'accept')), looked);
        // An action that asks for the price: what it says stays true.
        const price = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.CALLS}_hourly_price`);
        for (const [asked, basis] of [
            ['80', `Typed over: ${FROM}`],
            ['85', FROM],
        ]) {
            const call = await w.create(starting_values_fixture_js_1.CALLS, { name: 'Asked' }, { customer: agreed });
            await w.move(starting_values_fixture_js_1.CALLS, call, 'set_price', { [price]: asked });
            strict_1.default.deepEqual(await s.shown(starting_values_fixture_js_1.CALLS, call, 'hourly_price'), [
                `${asked}.00`,
                '85.00',
                basis,
            ]);
        }
        const recordId = (0, node_crypto_1.randomUUID)();
        const { runtime } = w.app;
        await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `northstar.app:operation.${starting_values_fixture_js_1.JOBS}_create`,
            input: {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_name`)]: 'By the assistant' },
                relations: { [(0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_customer`)]: agreed },
            },
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: null,
        }, runtime.operationMediation.issueInvocation(view, 'AGENT')));
        strict_1.default.deepEqual(await s.hourly(recordId), looked);
    });
    await t.test('the same press twice makes one job', async () => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const input = {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_name`)]: 'Once' },
            relations: { [(0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_customer`)]: agreed },
        };
        const first = await w.tried(`${starting_values_fixture_js_1.JOBS}_create`, input);
        strict_1.default.equal(first, 'succeeded');
        const second = await (0, proof_hire_stock_js_1.refusal)(w.press(`${starting_values_fixture_js_1.JOBS}_create`, input));
        strict_1.default.doesNotMatch(second, /^succeeded$/u);
        strict_1.default.equal((await s.hourly(recordId))[0], '85.00');
    });
    await t.test('two people at once: one price or the other, with its evidence', async () => {
        for (let round = 0; round < 4; round += 1) {
            await s.priceOf(agreed, '85.00');
            const [made] = await Promise.all([
                s.job({}, agreed),
                s.priceOf(agreed, '90.00'),
            ]);
            const [value, kept, from] = await s.hourly(made);
            strict_1.default.ok(value === '85.00' || value === '90.00', String(value));
            strict_1.default.equal(kept, value);
            strict_1.default.equal(from, FROM);
        }
        // Two edits of one job at one revision: one of them stands.
        const one = await s.job({}, agreed);
        const at = await w.onRecord(starting_values_fixture_js_1.JOBS, one);
        const answers = await Promise.all(['80', '81'].map((price) => w.tried(`${starting_values_fixture_js_1.JOBS}_update`, { ...at, patch: { [starting_values_fixture_js_1.HOURLY]: price } })));
        strict_1.default.equal(answers.filter((a) => a === 'succeeded').length, 1);
        strict_1.default.match(String((await s.hourly(one))[0]), /^8[01]\.00$/u);
        await s.priceOf(agreed, '85.00');
    });
    await t.test('back to the release before, and it is as it was', async () => {
        const typed = await s.job({ hourly_price: '80' }, agreed);
        const looked = await s.job({}, agreed);
        await w.service.rollback();
        const read = async (id) => Number((await w.world.read(starting_values_fixture_js_1.JOBS, id)).values[starting_values_fixture_js_1.HOURLY]);
        strict_1.default.equal(await read(typed), 80);
        strict_1.default.equal(await read(looked), 85);
        const bare = await s.job({}, agreed);
        strict_1.default.equal((await w.world.read(starting_values_fixture_js_1.JOBS, bare)).values[starting_values_fixture_js_1.HOURLY] ?? null, null);
        await s.edit(starting_values_fixture_js_1.JOBS, looked, { note: 'Older release' });
        strict_1.default.equal(await read(looked), 85);
        // The mark-up, live before it, still answers: 10 % up to 50.00.
        const part = await s.part(bare, await s.material('20.00'));
        strict_1.default.equal((await s.selling(part))[0], '22.00');
    });
}));
