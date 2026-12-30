"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-817 (estimate 100 s)
/**
 * COUNT-ORDER-1: two counts of one shelf never take the same piece off twice,
 * in a company that does not keep its stock in the books, on real PostgreSQL
 * through the released operations. Every quantity is this file's own sum.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_move_world_js_1 = require("../helpers/company-move-world.js");
const count_books_world_js_1 = require("../helpers/count-books-world.js");
const count_order_world_js_1 = require("../helpers/count-order-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const LATER = 'INVENTORY_COUNTED_LATER';
const STALE = 'INVENTORY_COUNT_EXPECTED_STALE';
(0, node_test_1.default)('COUNT-ORDER-1 outside the books', { timeout: 900_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, false);
    const c = await (0, count_books_world_js_1.countBooks)(w, p);
    const o = (0, count_order_world_js_1.countOrder)(w.pool, w.f.storage, c, w.location);
    const twenty = async (location = w.location) => {
        const item = await p.newItem();
        await o.adjust(item, '20', { location });
        return item;
    };
    await t.test('20, one missing, Tuesday posted first: 19 stand', async () => {
        const item = await twenty();
        const { monday, tuesday } = await o.pair([{ item, physical: '19' }]);
        strict_1.default.equal((await o.outcome(tuesday)).code, 'posted');
        strict_1.default.equal(await o.onHand(item), '19');
        const refused = await o.outcome(monday);
        strict_1.default.equal(await o.onHand(item), '19', 'the one piece left once');
        strict_1.default.equal(refused.code, LATER);
        const number = await o.numberOf(tuesday);
        const words = new RegExp(`^This was counted again later, and that count is posted: line 1, Part \\d+ \\(PART-\\d+\\), by count ${number} of \\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2}\\. .*Put this count away with Cancel count\\. If something is still wrong, count again or write an adjustment\\.$`, 'u');
        strict_1.default.match(refused.words, words);
        // Told before the yes, in the same words.
        const shown = await c.preview(monday);
        strict_1.default.ok(shown?.kind === 'refused');
        strict_1.default.match(shown.message, words);
        // And it can be put away.
        await c.command('cancel', monday.recordId, monday.expectedRevision);
        strict_1.default.equal(await o.onHand(item), '19');
    });
    await t.test('three counts, in every order', async () => {
        const found = ['19', '18', '18'];
        for (const order of [
            [0, 1, 2],
            [0, 2, 1],
            [1, 0, 2],
            [1, 2, 0],
            [2, 0, 1],
            [2, 1, 0],
        ]) {
            const said = order.join();
            const item = await twenty();
            const steps = [];
            for (const physical of found)
                steps.push(await c.reviewed([{ item, physical }]));
            let last = -1;
            const again = [];
            for (const day of order) {
                const { code } = await o.outcome(steps[day]);
                // Behind the last one that is posted: put away. Before it: its
                // figures are old, so it is reviewed again.
                strict_1.default.equal(code, last < 0 ? 'posted' : day < last ? LATER : STALE);
                if (code === 'posted')
                    last = day;
                if (code === STALE)
                    again.push(day);
                strict_1.default.equal(await o.onHand(item), found[last], said);
            }
            for (const day of again.toSorted()) {
                const step = steps[day];
                const revision = await c.command('reopen', step.recordId, step.expectedRevision);
                await o.post(await c.review({ recordId: step.recordId, revision }));
            }
            strict_1.default.equal(await o.onHand(item), order[0] === 0 || again.length ? '18' : found[last], said);
        }
    });
    await t.test('goods taken between Monday and Tuesday', async () => {
        const item = await twenty();
        const monday = await c.reviewed([{ item, physical: '19' }]);
        await p.take(item, '4');
        const tuesday = await c.reviewed([{ item, physical: '15' }]);
        strict_1.default.equal((await o.outcome(tuesday)).code, 'posted');
        strict_1.default.equal(await o.onHand(item), '15');
        strict_1.default.equal((await o.outcome(monday)).code, LATER);
        strict_1.default.equal(await o.onHand(item), '15');
        // The other way round nothing is lost either: Tuesday is read again.
        const other = await twenty();
        const first = await c.reviewed([{ item: other, physical: '19' }]);
        await p.take(other, '4');
        const second = await c.reviewed([{ item: other, physical: '15' }]);
        strict_1.default.equal((await o.outcome(first)).code, 'posted');
        strict_1.default.equal(await o.onHand(other), '15');
        strict_1.default.equal((await o.outcome(second)).code, STALE);
        strict_1.default.equal(await o.onHand(other), '15');
    });
    await t.test('two places are two shelves, two units one', async () => {
        const annex = await c.place('ANNEX');
        const item = await twenty();
        await o.adjust(item, '20', { location: annex });
        const here = await c.reviewed([{ item, physical: '19' }]);
        const there = await c.reviewed([{ item, physical: '19' }], {
            location: annex,
        });
        const thereLater = await c.reviewed([{ item, physical: '19' }], {
            location: annex,
        });
        strict_1.default.equal((await o.outcome(thereLater)).code, 'posted');
        strict_1.default.equal((await o.outcome(here)).code, 'posted');
        strict_1.default.equal((await o.outcome(there)).code, LATER);
        strict_1.default.deepEqual([await o.onHand(item), await o.onHand(item, annex)], ['19', '19']);
        // Kept in boxes.
        const box = await (0, count_order_world_js_1.itemIn)(w.world, w.ns, 'BOX');
        await o.adjust(box, '20', { unit: 'BOX' });
        const boxes = await o.pair([{ item: box, physical: '19', unit: 'BOX' }]);
        strict_1.default.equal((await o.outcome(boxes.tuesday)).code, 'posted');
        strict_1.default.equal((await o.outcome(boxes.monday)).code, LATER);
        strict_1.default.equal(await o.onHand(box), '19');
    });
    await t.test('one of several items was counted later', async () => {
        const [a, b] = [await twenty(), await twenty()];
        const both = (first, second) => [
            { item: a, physical: first },
            { item: b, physical: second },
        ];
        const monday = await c.reviewed(both('19', '19'));
        const equal = await c.reviewed(both('19', '20'));
        const tuesday = await c.reviewed([{ item: b, physical: '19' }]);
        strict_1.default.equal((await o.outcome(tuesday)).code, 'posted');
        const refused = await o.outcome(monday);
        strict_1.default.equal(refused.code, LATER);
        strict_1.default.match(refused.words, /posted: line 2, Part/u);
        strict_1.default.doesNotMatch(refused.words, /line 1/u);
        strict_1.default.deepEqual([await o.onHand(a), await o.onHand(b)], ['20', '19']);
        // A line that found no difference does no harm.
        strict_1.default.equal((await o.outcome(equal)).code, 'posted');
        strict_1.default.deepEqual([await o.onHand(a), await o.onHand(b)], ['19', '19']);
        // Counted later without a difference is counted all the same.
        const item = await twenty();
        const old = await c.reviewed([{ item, physical: '19' }]);
        await o.post(await c.reviewed([{ item, physical: '20' }]));
        strict_1.default.equal((await o.outcome(old)).code, LATER);
        strict_1.default.equal(await o.onHand(item), '20');
    });
    await t.test('a later count that was taken back does not stand', async () => {
        const item = await twenty();
        const { monday, tuesday } = await o.pair([{ item, physical: '19' }]);
        await o.post(tuesday);
        await o.post(await c.reversal(tuesday.recordId));
        strict_1.default.equal(await o.onHand(item), '20');
        strict_1.default.equal((await o.outcome(monday)).code, 'posted');
        strict_1.default.equal(await o.onHand(item), '19');
    });
    await t.test('a count is not taken back under a later one', async () => {
        const item = await twenty();
        const monday = await c.reviewed([{ item, physical: '19' }]);
        await o.post(monday);
        // Reviewed while nothing stood above it, pressed when something did.
        const early = await c.reversal(monday.recordId);
        const tuesday = await c.reviewed([{ item, physical: '19' }]);
        await o.post(tuesday);
        const number = await o.numberOf(tuesday);
        const words = new RegExp(`This count cannot be taken back alone\\. .*by count ${number} of .*Take the later count back first\\.`, 'u');
        const refused = await o.outcome(early);
        strict_1.default.deepEqual([refused.code, await o.onHand(item)], [LATER, '19']);
        strict_1.default.match(refused.words, words);
        await c.command('cancel', early.recordId, early.expectedRevision);
        await strict_1.default.rejects(c.reversal(monday.recordId), words);
        // The later one first, then this one.
        await o.post(await c.reversal(tuesday.recordId));
        await o.post(await c.reversal(monday.recordId));
        strict_1.default.equal(await o.onHand(item), '20');
    });
    await t.test('one that stands behind a later one from before can be taken back', async () => {
        const item = await twenty();
        const monday = await c.reviewed([{ item, physical: '19' }]);
        await o.post(monday);
        const tuesday = await c.reviewed([{ item, physical: '18' }]);
        await o.post(tuesday);
        // As the fault left it: Tuesday had been counted before Monday was
        // posted, so Tuesday's figures know nothing of Monday's piece.
        await w.pool.query(`UPDATE ${(0, fulfillment_js_1.fulfillmentTable)(o.count)} later
              SET ${o.field('counted_at')}=first.${o.field('recorded_at')}-interval '1 millisecond'
             FROM ${(0, fulfillment_js_1.fulfillmentTable)(o.count)} first
            WHERE later.record_id=$1 AND first.record_id=$2`, [tuesday.recordId, monday.recordId]);
        await o.post(await c.reversal(monday.recordId));
        strict_1.default.equal(await o.onHand(item), '19');
    });
    await t.test('two jobs beside each other, whoever is first', async () => {
        const items = [];
        for (let at = 0; at < 6; at += 1)
            items.push(await twenty());
        const pairs = [];
        for (const item of items)
            pairs.push(await o.pair([{ item, physical: '19' }]));
        const job = async (day) => {
            const codes = [];
            for (const pair of pairs)
                codes.push((await o.outcome(pair[day])).code);
            return codes;
        };
        const [monday, tuesday] = await Promise.all([
            job('monday'),
            job('tuesday'),
        ]);
        for (const [at, item] of items.entries()) {
            strict_1.default.equal(await o.onHand(item), '19');
            strict_1.default.deepEqual([monday[at], tuesday[at]], monday[at] === 'posted' ? ['posted', STALE] : [LATER, 'posted']);
        }
    });
    const moves = await (0, company_move_world_js_1.companyMoves)(w, p);
    await t.test('lots: the same lot once, another lot beside it', async () => {
        const item = await moves.numbered('batch', [agent_world_js_1.COMPANY]);
        for (const number of ['L-1', 'L-2'])
            await o.adjust(item, '20', { number });
        const first = await o.pair([{ item, physical: '19', number: 'L-1' }], 
        // The same lot, typed another way.
        [{ item, physical: '19', number: ' l-1 ' }]);
        const beside = await c.reviewed([
            { item, physical: '18', number: 'L-2' },
        ]);
        // Counted earlier than the other lot, which says nothing about it.
        strict_1.default.equal((await o.outcome(beside)).code, 'posted');
        strict_1.default.equal((await o.outcome(first.tuesday)).code, 'posted');
        const refused = await o.outcome(first.monday);
        strict_1.default.equal(refused.code, LATER);
        strict_1.default.match(refused.words, /line 1, Pump batch.* number L-1, by count/u);
        strict_1.default.deepEqual([
            await o.onHand(item, w.location, 'L-1'),
            await o.onHand(item, w.location, 'L-2'),
        ], ['19', '18']);
    });
    await t.test('serials: gone once, found once', async () => {
        const item = await moves.numbered('unit', [agent_world_js_1.COMPANY]);
        await o.adjust(item, '1', { number: 'S-1' });
        const gone = await o.pair([{ item, physical: '0', number: 'S-1' }]);
        strict_1.default.equal((await o.outcome(gone.tuesday)).code, 'posted');
        strict_1.default.equal((await o.outcome(gone.monday)).code, LATER);
        strict_1.default.equal(await o.onHand(item), '0');
        const found = await o.pair([{ item, physical: '1', number: 'S-2' }]);
        strict_1.default.equal((await o.outcome(found.tuesday)).code, 'posted');
        strict_1.default.equal((await o.outcome(found.monday)).code, LATER);
        strict_1.default.equal(await o.onHand(item), '1');
    });
    await t.test('another company is another shelf', async () => {
        await moves.company(company_move_world_js_1.VAN, 'Van', false);
        const world = (0, agent_world_js_1.worldOver)(w.runtime, w.pool.options.database, w.databaseUrl, w.slug, company_move_world_js_1.VAN);
        const theirs = (0, count_order_world_js_1.countOrder)(w.pool, w.f.storage, await (0, count_books_world_js_1.countBooks)({ ...w, world }, p, company_move_world_js_1.VAN), w.location, company_move_world_js_1.VAN);
        const item = await twenty();
        await theirs.adjust(item, '20');
        const ours = await o.pair([{ item, physical: '19' }]);
        const other = await theirs.pair([{ item, physical: '17' }]);
        strict_1.default.equal((await theirs.outcome(other.tuesday)).code, 'posted');
        // Theirs was counted last of all and stands: it says nothing about ours.
        strict_1.default.equal((await o.outcome(ours.tuesday)).code, 'posted');
        strict_1.default.equal((await o.outcome(ours.monday)).code, LATER);
        strict_1.default.equal((await theirs.outcome(other.monday)).code, LATER);
        strict_1.default.deepEqual([await o.onHand(item), await theirs.onHand(item)], ['19', '17']);
    });
    await t.test('written down late: the yes says the place was counted since', async () => {
        const item = await p.newItem();
        await o.adjust(item, '20', {
            at: new Date(Date.now() - 5 * 86_400_000).toISOString(),
        });
        const tuesday = await c.reviewed([{ item, physical: '20' }]);
        await o.post(tuesday);
        const number = await o.numberOf(tuesday);
        const ago = new Date(Date.now() - 2 * 86_400_000).toISOString();
        const said = new RegExp(`Counted later than the moment of this document: Part \\d+ \\(PART-\\d+\\) at [^;]+ on \\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2} \\(count ${number}\\); the stock there will differ from what was counted\\.$`, 'u');
        // A slip of a type that a company made itself.
        const slip = await w.draft('4', undefined, false, item, undefined, [], ago);
        const reviewed = await w.review(slip.id);
        strict_1.default.match(reviewed.review.summary, said);
        // The shipped stock document.
        const late = await c.adjustment([{ item, quantity: '3' }], 'FOUND', ago);
        const shown = c.said(await c.preview(late));
        strict_1.default.match(shown.summary, said);
        strict_1.default.deepEqual(shown.rows[0].slice(2), ['3 EA']);
        // Whoever may not read counts is told that, and not which or when.
        await c.without('stock_count_read', async () => {
            for (const summary of [
                (await w.review(slip.id)).review.summary,
                c.said(await c.preview(late)).summary,
            ]) {
                strict_1.default.match(summary, /Counted later than the moment of this/u);
                strict_1.default.doesNotMatch(summary, new RegExp(number, 'u'));
                strict_1.default.doesNotMatch(summary, /counted[^;]* on \d/iu);
            }
        });
        // It is a sentence, no refusal.
        strict_1.default.equal((await w.post(reviewed)).outcome, 'succeeded');
        strict_1.default.equal((await c.confirm(late, shown)).outcome, 'succeeded');
        strict_1.default.equal(await o.onHand(item), '19');
        // Dated now, or where nobody counted: nothing is said.
        const now = await c.adjustment([{ item, quantity: '1' }]);
        strict_1.default.equal(await c.preview(now), null);
        const fresh = await w.draft('1', undefined, false, item);
        strict_1.default.doesNotMatch((await w.review(fresh.id)).review.summary, /Counted later/u);
        // A count that was taken back is no count.
        await o.post(await c.reversal(tuesday.recordId));
        const after = await c.adjustment([{ item, quantity: '1' }], 'FOUND', ago);
        strict_1.default.equal(await c.preview(after), null);
    });
}));
