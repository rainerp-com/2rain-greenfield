"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-502 (estimate 216 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL: the link of a saved job is changed. A price
 * nobody typed over follows, a typed one stays, also with two people at once.
 *
 * Jobs and customers are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const starting_values_shop_js_1 = require("../helpers/starting-values-shop.js");
let shared;
const shop = () => (shared ??= (0, starting_values_shop_js_1.openStartingShop)('starting-links', true));
(0, node_test_1.default)('another customer: a value nobody typed over follows, a typed one stays', async () => {
    const s = await shop();
    const [a, b, none] = [
        (await s.customer('85.00')).recordId,
        (await s.customer('60.00')).recordId,
        (await s.customer()).recordId,
    ];
    const job = async (values, of) => (await s.create(starting_values_fixture_js_1.JOBS, { name: 'Job', hours: '2', ...values }, of ? { customer: of } : {})).recordId;
    const looked = await job({}, a);
    const done = await s.relink(looked, b);
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    strict_1.default.equal(Number(done.readBack.values[starting_values_fixture_js_1.HOURLY]), 60, 'the answer of the press is not the record as saved');
    strict_1.default.deepEqual(await s.shown(looked), [60, 60, starting_values_shop_js_1.FROM]);
    // What is worked out from it follows in the same press.
    const { values } = await s.read(s.w.ana, starting_values_fixture_js_1.JOBS, looked);
    strict_1.default.equal(Number(values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_labour`)]), 120);
    await s.relink(looked, none);
    strict_1.default.deepEqual(await s.shown(looked), [95, 95, 'Set amount']);
    await s.relink(looked, null);
    strict_1.default.deepEqual(await s.shown(looked), [95, 95, 'Set amount']);
    const over = await job({ hourly_price: '80.00' }, a);
    await s.relink(over, b);
    strict_1.default.deepEqual(await s.shown(over), [80, 60, `Typed over: ${starting_values_shop_js_1.FROM}`]);
    strict_1.default.equal(Number((await s.read(s.w.ana, starting_values_fixture_js_1.JOBS, over)).values[(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_labour`)]), 160);
});
(0, node_test_1.default)('only the link a value came from moves it', async () => {
    const s = await shop();
    const [customer, payer, other] = [
        (await s.customer('85')).recordId,
        (await s.customer('60')).recordId,
        (await s.customer('70')).recordId,
    ];
    const price = async (id, to) => {
        const { revision } = await s.read(s.w.ana, 'party', id);
        const done = await s.invoke(s.w.ana, 'party_update', {
            recordId: id,
            expectedRevision: revision,
            patch: { [starting_values_fixture_js_1.OWN_PRICE]: to },
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const made = async (links) => (await s.create(starting_values_fixture_js_1.JOBS, { name: 'Job' }, links)).recordId;
    // It came from the customer: another payer reads no price again.
    const first = await made({ customer, payer });
    strict_1.default.deepEqual(await s.shown(first, starting_values_fixture_js_1.CALL_OUT), [85, 85, starting_values_shop_js_1.FROM]);
    await price(customer, '90');
    await s.relink(first, other, 'payer');
    strict_1.default.deepEqual(await s.shown(first, starting_values_fixture_js_1.CALL_OUT), [85, 85, starting_values_shop_js_1.FROM]);
    // It came from the payer: that one's price follows, not the customer's.
    const bare = (await s.customer()).recordId;
    const second = await made({ customer: bare, payer });
    const FROM_PAYER = 'Hourly price of Payer';
    strict_1.default.deepEqual(await s.shown(second, starting_values_fixture_js_1.CALL_OUT), [60, 60, FROM_PAYER]);
    await price(bare, '99');
    await s.relink(second, other, 'payer');
    strict_1.default.deepEqual(await s.shown(second, starting_values_fixture_js_1.CALL_OUT), [70, 70, FROM_PAYER]);
    await s.relink(second, null, 'payer');
    strict_1.default.equal((await s.shown(second, starting_values_fixture_js_1.CALL_OUT))[0], null);
});
(0, node_test_1.default)('two people at once on one job: the price is the one of its customer', async () => {
    const s = await shop();
    const [a, b] = [
        (await s.customer('85')).recordId,
        (await s.customer('60')).recordId,
    ];
    for (let round = 0; round < 4; round += 1) {
        const { recordId } = await s.create(starting_values_fixture_js_1.JOBS, { name: 'Race' }, { customer: a });
        const { revision } = await s.read(s.w.ana, starting_values_fixture_js_1.JOBS, recordId);
        const [moved] = await Promise.allSettled([
            s.relink(recordId, b),
            s.invoke(s.w.ben, `${starting_values_fixture_js_1.JOBS}_update`, {
                recordId,
                expectedRevision: revision,
                patch: { [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_note`)]: 'Meanwhile' },
            }),
        ]);
        // Whoever came first, the price is the one of the customer it ends with.
        const price = moved.status === 'fulfilled' && moved.value.outcome === 'succeeded'
            ? 60
            : 85;
        strict_1.default.deepEqual(await s.shown(recordId), [price, price, starting_values_shop_js_1.FROM]);
    }
});
