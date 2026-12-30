"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-212 (estimate 60 s)
/**
 * LOT-EXPIRY-1 on the application as it ships: a company's OWN arrival, made in
 * Customize, asks for the day a lot is good to on the page that brings it in.
 * A day that is none, or another one than the lot has, stops the arrival
 * before anything moves; a lot that has its day is not asked again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const own_stock_world_js_1 = require("../helpers/own-stock-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const MANAGER = 'northstar-demo-actor=manager';
const RECEIVE = `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.ARRIVAL}_action_receive_stock`;
/** What the page sends along with the yes. */
const hiddenOf = (html) => Object.fromEntries([...html.matchAll(/<input type="hidden"[^>]*>/gu)].map(([input]) => {
    const read = (name) => new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(input)?.[1] ?? '';
    return [read('name'), read('value').replaceAll('&quot;', '"')];
}));
/** The lots a review asks a day for, and those that have one. */
const asks = (review) => ({
    asked: [
        ...review.matchAll(/<input type="date" name="([^"]+)"[^>]*data-arriving-lot="([^"]+)"/gu),
    ].map(([, input, lot]) => [lot, input]),
    has: [...review.matchAll(/<p data-arriving-lot="([^"]+)">([^<]*)</gu)].map(([, lot, said]) => [lot, said]),
});
(0, node_test_1.default)('LOT-EXPIRY-1 on an own arrival', { timeout: 600_000 }, async (t) => {
    await (0, own_stock_world_js_1.withOwnStock)('lot-expiry-own', (0, own_stock_world_js_1.ownStockDesign)(), async (w) => {
        const scope = {
            tenantId: w.runtime.identity.tenantId,
            environmentId: w.runtime.identity.environmentId,
        };
        await (0, daily_stock_world_js_1.managerIsOwner)({ app: w }, w.pool, scope);
        const sealant = await w.item('SEALANT', {
            tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_batch`,
        });
        const day = async (after) => (await w.pool.query(`SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`, [scope.tenantId, after])).rows[0].day;
        const [soon, later] = [await day(20), await day(80)];
        const send = async (recordId, form) => {
            const response = await fetch(`${w.origin}/?${new URLSearchParams({
                surface: `${part_for_record_designs_js_1.ns}surface.${part_for_record_designs_js_1.ARRIVAL}_detail`,
                record: recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${part_for_record_designs_js_1.ARRIVAL}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString()}`, {
                method: 'POST',
                headers: { cookie: MANAGER, origin: w.origin },
                body: new URLSearchParams(form),
            });
            return response.text();
        };
        /** The arrival's own Receive, up to the page that asks for the yes. */
        const receive = async (lots) => {
            const id = await w.arriving(sealant, lots.map(([lot, quantity]) => [lot, quantity, '3.25']));
            const { revision } = await w.world.read(part_for_record_designs_js_1.ARRIVAL, id);
            const review = await send(id, {
                operationId: RECEIVE,
                recordId: id,
                expectedRevision: String(revision),
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            });
            strict_1.default.match(review, /name="confirmationGrant"/u, (0, tracked_stock_world_js_1.words)(review));
            return {
                id,
                review,
                confirm: (from, more = {}) => send(id, { ...hiddenOf(from), ...more }),
            };
        };
        const moved = w.table((0, part_for_record_designs_js_1.entity)('inventory_movement'));
        const column = (name) => moved.column((0, part_for_record_designs_js_1.field)(`inventory_movement_${name}`));
        /** What the movements hold, by lot; never read from a page. */
        const stock = async () => Object.fromEntries((await w.pool.query(`SELECT ${column('tracking_number')} AS lot,
                    trim_scale(sum(${column('quantity_delta')}))::text AS quantity
               FROM ${moved.name} WHERE ${column('item_id')} = $1 AND archived_at IS NULL
              GROUP BY 1 ORDER BY 1`, [sealant])).rows.map(({ lot, quantity }) => [lot, quantity]));
        /** Which days the database holds of a lot, oldest entry first. */
        const history = async (lot) => (await w.pool.query('SELECT expires_on::text AS expires FROM platform.stock_lot_dates WHERE item_id=$1 AND lot=$2 ORDER BY change_no', [sealant, lot])).rows.map(({ expires }) => expires);
        await t.test('closed, or not added: nothing is asked', async () => {
            const closed = await receive([['L-1', '1']]);
            strict_1.default.doesNotMatch(closed.review, /data-arriving-lot/u);
            await closed.confirm(closed.review);
            await (0, daily_stock_world_js_1.openDailyStock)(w.pool, scope, ['lotExpiry']);
            const open = await receive([['L-2', '1']]);
            strict_1.default.doesNotMatch(open.review, /data-arriving-lot/u);
            await open.confirm(open.review);
            strict_1.default.deepEqual(await stock(), { 'L-1': '1', 'L-2': '1' });
            strict_1.default.deepEqual(await history('L-1'), []);
        });
        strict_1.default.equal(await w.runtime.entry.run(w.manager, (view) => w.runtime.dailyStock.setPart(view, {
            company: agent_world_js_1.COMPANY,
            part: 'lotExpiry',
            itemId: sealant,
            on: true,
        })), null);
        await t.test('the arrival asks for the day of each lot, and one may stay empty', async () => {
            const run = await receive([
                ['L-17', '7'],
                ['l-18', '5'],
            ]);
            const { asked } = asks(run.review);
            strict_1.default.deepEqual(asked.map(([lot]) => lot).toSorted(), [
                'L-17',
                'L-18',
            ]);
            const [, input] = asked.find(([lot]) => lot === 'L-17');
            await run.confirm(run.review, { [input]: soon });
            strict_1.default.deepEqual(await stock(), {
                'L-1': '1',
                'L-17': '7',
                'L-18': '5',
                'L-2': '1',
            });
            strict_1.default.deepEqual(await history('L-17'), [soon]);
            strict_1.default.deepEqual(await history('L-18'), []);
        });
        await t.test('more of a lot that has its day is not asked again', async () => {
            const run = await receive([['L-17', '3']]);
            const { asked, has } = asks(run.review);
            strict_1.default.deepEqual(asked, []);
            strict_1.default.equal(has[0][0], 'L-17');
            strict_1.default.match(has[0][1], new RegExp(`is good to ${soon} already`, 'u'));
            await run.confirm(run.review);
            strict_1.default.equal((await stock())['L-17'], '10');
            strict_1.default.deepEqual(await history('L-17'), [soon]);
        });
        await t.test('a day that is none, or another one than somebody just gave the lot, stops the arrival before anything moves', async () => {
            const run = await receive([['L-19', '4']]);
            const [[, input]] = asks(run.review).asked;
            const stands = async () => (await w.world.read(part_for_record_designs_js_1.ARRIVAL, run.id)).revision;
            const before = await stands();
            const wrong = await run.confirm(run.review, { [input]: '2027-02-30' });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(wrong), /“2027-02-30” is not a day lot L-19 can be good to/u);
            strict_1.default.deepEqual(await history('L-19'), []);
            strict_1.default.equal(await w.runtime.entry.run(w.manager, (view) => w.runtime.dailyStock.setDate(view, {
                company: agent_world_js_1.COMPANY,
                itemId: sealant,
                lot: 'L-19',
                expires: later,
            })), null);
            const other = await run.confirm(wrong, { [input]: soon });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(other), new RegExp(`Lot L-19 is good to ${later} already`, 'u'));
            strict_1.default.equal((await stock())['L-19'], undefined);
            strict_1.default.equal(await stands(), before, 'the arrival moved on');
            strict_1.default.deepEqual(await history('L-19'), [later]);
            // The page now says the day the lot has, asks for none, and goes on.
            strict_1.default.deepEqual(asks(other).asked, []);
            await run.confirm(other);
            strict_1.default.equal((await stock())['L-19'], '4');
            strict_1.default.deepEqual(await history('L-19'), [later]);
        });
    });
});
