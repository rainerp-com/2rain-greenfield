"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-14 (estimate 846 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const stock_counts_suite_js_1 = require("../helpers/stock-counts-suite.js");
/**
 * A stock document posted through its own route: one line of the demo item,
 * into `location` when the quantity is positive and out of it when negative,
 * effective at `effectiveAt`.
 */
async function postAdjustment(fixture, input) {
    const adjustment = (0, node_crypto_1.randomUUID)();
    const negative = input.quantity.startsWith('-');
    const header = await fixture.create('inventory_transaction', {
        actor_id: 'stock-count-test',
        effective_at: input.effectiveAt,
        recorded_at: new Date().toISOString(),
        reason_code: input.reason,
        reason_narrative: input.narrative,
        source_type: 'inventoryTransaction',
        source_id: adjustment,
        state: `${stock_counts_suite_js_1.ns}:option.inventory_transaction_state_draft`,
        type: `${stock_counts_suite_js_1.ns}:option.inventory_transaction_type_adjustment`,
    }, {}, true, adjustment);
    await fixture.create('inventory_transaction_line', {
        from_location_id: negative ? input.location : null,
        to_location_id: negative ? null : input.location,
        item_id: fixture.item,
        line_number: '1',
        quantity: input.quantity,
        unit_id: 'EA',
    }, { transaction: adjustment });
    await fixture.invoke('inventory_transaction_post', {
        recordId: adjustment,
        expectedRevision: header.revision,
    });
}
(0, node_test_1.default)('STOCK-COUNTS: a recount retains physical entries and clears the stored review figures', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const read = await (0, stock_counts_suite_js_1.storage)(fixture);
        const count = (0, stock_counts_suite_js_1.counts)(fixture);
        const created = await count.create(fixture.location, { mode: 'blind' });
        const started = await count.command('start', created.recordId, created.revision);
        const line = (await read.lines(created.recordId)).find((row) => row.item === fixture.item);
        await count.enter(line, '2');
        for (const other of await read.lines(created.recordId)) {
            if (other.item !== fixture.item)
                await count.enter(other, '0');
        }
        const reviewed = await count.command('review', created.recordId, started.readBack.revision);
        const frozen = (await read.lines(created.recordId)).find((row) => row.item === fixture.item);
        strict_1.default.notEqual(frozen.expected, '0');
        strict_1.default.equal(frozen.counted, '2');
        strict_1.default.notEqual(frozen.variance, '0');
        const reopened = await count.command('reopen', created.recordId, reviewed.readBack.revision);
        strict_1.default.equal(reopened.readBack?.values[(0, stock_counts_suite_js_1.countField)('state')], (0, stock_counts_suite_js_1.state)('counting'));
        const recount = (await read.lines(created.recordId)).find((row) => row.item === fixture.item);
        strict_1.default.deepEqual([recount.expected, recount.counted, recount.variance], ['0', '0', '0'], 'reopen clears every stored review figure');
        strict_1.default.equal(recount.physical, '2');
        strict_1.default.equal(recount.revision, frozen.revision + 1);
        await count.enter(recount, '3');
        await count.command('review', created.recordId, reopened.readBack.revision);
        const recounted = (await read.lines(created.recordId)).find((row) => row.item === fixture.item);
        strict_1.default.equal(recounted.counted, '3');
    });
});
(0, node_test_1.default)('STOCK-COUNTS: counting mode is fixed after Start even through a state reset', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const count = (0, stock_counts_suite_js_1.counts)(fixture);
        const created = await count.create(fixture.location);
        const save = (revision, patch) => fixture.invoke('stock_count_update', {
            recordId: created.recordId,
            expectedRevision: revision,
            patch,
        });
        const blind = `${stock_counts_suite_js_1.ns}:option.stock_count_counting_mode_blind`;
        const open = `${stock_counts_suite_js_1.ns}:option.stock_count_counting_mode_open`;
        const draft = await save(created.revision, {
            [(0, stock_counts_suite_js_1.countField)('counting_mode')]: blind,
        });
        strict_1.default.equal(draft.readBack?.values[(0, stock_counts_suite_js_1.countField)('counting_mode')], blind);
        const started = await count.command('start', created.recordId, draft.readBack.revision);
        const revision = started.readBack.revision;
        await strict_1.default.rejects(save(revision, { [(0, stock_counts_suite_js_1.countField)('counting_mode')]: open }), (0, stock_counts_suite_js_1.moduleRefusal)('MODULE_OPERATION_PRECONDITION_REFUSED'), 'the mode cannot change during counting');
        await strict_1.default.rejects(save(revision, { [(0, stock_counts_suite_js_1.countField)('state')]: (0, stock_counts_suite_js_1.state)('draft') }), (0, stock_counts_suite_js_1.moduleRefusal)('MODULE_OPERATION_PRECONDITION_REFUSED'), 'the header cannot be reset to draft to change the mode');
        const saved = await save(revision, {
            [(0, stock_counts_suite_js_1.countField)('counting_mode')]: blind,
            [(0, stock_counts_suite_js_1.countField)('reason_narrative')]: 'Check the adjacent bay again',
        });
        strict_1.default.equal(saved.readBack?.values[(0, stock_counts_suite_js_1.countField)('counting_mode')], blind);
    });
});
for (const [scenario, physical, delta] of [
    ['posts a fractional downward count', '9.5', '-0.5'],
    ['reverses a fractional upward count', '10.5', '0.5'],
]) {
    (0, node_test_1.default)(`STOCK-COUNTS: ${scenario}`, { timeout: 300_000 }, async () => {
        await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
            const read = await (0, stock_counts_suite_js_1.storage)(fixture);
            const count = (0, stock_counts_suite_js_1.counts)(fixture);
            const location = stock_counts_suite_js_1.VANCOUVER_WAREHOUSE;
            await postAdjustment(fixture, {
                location,
                quantity: '10',
                effectiveAt: new Date().toISOString(),
                reason: 'FOUND',
                narrative: 'Stock in the second warehouse',
            });
            const original = await count.create(location);
            const started = await count.command('start', original.recordId, original.revision);
            const [line] = await read.lines(original.recordId);
            strict_1.default.ok(line);
            await count.enter(line, physical);
            const reviewed = await count.command('review', original.recordId, started.readBack.revision);
            await count.command('post', original.recordId, reviewed.readBack.revision);
            const [movement] = await read.movements(original.recordId);
            strict_1.default.equal(movement?.delta, delta);
            strict_1.default.equal((await read.onHand(location)).get(fixture.item), physical);
            if (delta === '0.5') {
                const reversal = await count.create(location, {
                    kind: 'reversal',
                    state: 'counting',
                    supersedes: original.recordId,
                });
                const reversed = await count.command('review', reversal.recordId, reversal.revision);
                await count.command('post', reversal.recordId, reversed.readBack.revision);
                const [inverse] = await read.movements(reversal.recordId);
                strict_1.default.equal(inverse?.delta, '-0.5');
                strict_1.default.equal((await read.lines(reversal.recordId))[0]?.reversal, movement?.movementId);
                strict_1.default.equal((await read.onHand(location)).get(fixture.item), '10');
            }
        });
    });
}
(0, node_test_1.default)('STOCK-COUNTS: a count of one location starts from posted stock, takes what was found, reviews against the ledger and posts the difference', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const read = await (0, stock_counts_suite_js_1.storage)(fixture);
        const count = (0, stock_counts_suite_js_1.counts)(fixture);
        const main = fixture.location;
        const before = await read.onHand(main);
        const book = before.get(fixture.item);
        strict_1.default.ok(book !== undefined && book !== '0', 'Calgary holds the item');
        // Vancouver warehouse holds none of the demo item until six are found
        // there, well before any count below is reviewed.
        strict_1.default.equal((await read.onHand(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE)).get(fixture.item) ?? '0', '0');
        await postAdjustment(fixture, {
            location: stock_counts_suite_js_1.VANCOUVER_WAREHOUSE,
            quantity: '6',
            effectiveAt: new Date().toISOString(),
            reason: 'FOUND',
            narrative: 'Found in the Vancouver warehouse',
        });
        // A new count is numbered by the server, a draft, with no lines.
        const created = await count.create(main);
        const countId = created.recordId;
        strict_1.default.match(String(created.values[(0, stock_counts_suite_js_1.countField)('number')]), /^CNT-\d{6}$/u);
        strict_1.default.deepEqual(await read.lines(countId), []);
        // Start counting: one line for every product posted above zero here,
        // none counted yet.
        const started = await count.command('start', countId, created.revision);
        strict_1.default.equal(started.outcome, 'succeeded');
        strict_1.default.equal(started.readBack?.values[(0, stock_counts_suite_js_1.countField)('state')], (0, stock_counts_suite_js_1.state)('counting'));
        const stocked = [...before.entries()]
            .filter(([, quantity]) => !quantity.startsWith('-') && quantity !== '0')
            .map(([item]) => item)
            .sort();
        const prefilled = await read.lines(countId);
        const creations = await fixture.pool.query(`SELECT c.record_id, c.company_id, c.record_type, c.occurrence_id, b.record_count::integer
           FROM platform.record_creation_occurrences c
           JOIN platform.record_creation_batches b USING (tenant_id, environment_id, writer_xid, request_id, action_id)
          WHERE b.outbox_id = $1 AND b.domain_event_id = $2 ORDER BY c.record_id`, [started.trust.outboxId, started.trust.domainEventId]);
        strict_1.default.ok(prefilled.length >= 1, 'starting the count creates its lines');
        strict_1.default.deepEqual(creations.rows.map((row) => row.record_id), prefilled.map((line) => line.recordId).sort());
        strict_1.default.equal(new Set(creations.rows.map((row) => row.occurrence_id)).size, prefilled.length);
        strict_1.default.ok(creations.rows.every((row) => row.record_type === `${stock_counts_suite_js_1.ns}:entity.stock_count_line` &&
            row.company_id === fixture.scope &&
            row.record_count === prefilled.length));
        strict_1.default.deepEqual(prefilled.map((value) => value.item).sort(), stocked, 'Start counting lists exactly the products posted here');
        strict_1.default.ok(prefilled.every((value) => value.physical === null));
        // While counting, the record page's lines state the live book.
        const live = await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', {
            parentScope: {
                relationId: `${stock_counts_suite_js_1.ns}:relation.stock_count_line_session`,
                recordId: countId,
            },
        });
        const liveLine = live.records.find((record) => record.values[(0, stock_counts_suite_js_1.lineField)('item_id')] === fixture.item);
        strict_1.default.equal(liveLine.values[`${stock_counts_suite_js_1.ns}:metric.count_book`], book);
        strict_1.default.equal(liveLine.values[`${stock_counts_suite_js_1.ns}:metric.count_variance`], null);
        // Review refuses a count with a line not counted yet.
        await strict_1.default.rejects(count.command('review', countId, started.readBack.revision), (0, stock_counts_suite_js_1.refusal)('INVENTORY_POSTING_INPUT_INVALID', /not counted yet/u));
        // Count everything: one fewer of the demo item than its book, the rest
        // as booked, and a product found that the location did not list.
        for (const value of prefilled)
            await count.enter(value, value.item === fixture.item
                ? String(Number(book) - 1)
                : before.get(String(value.item)));
        const extra = await fixture.create('item', { sku: 'COUNT-FOUND', name: 'Found during the count', base_unit: 'EA' }, {}, false);
        await count.found(countId, extra.recordId, String(prefilled.length + 1), '2');
        // Review: expected from the ledger, counted from what was entered.
        const reviewed = await count.command('review', countId, started.readBack.revision);
        strict_1.default.equal(reviewed.readBack?.values[(0, stock_counts_suite_js_1.countField)('state')], (0, stock_counts_suite_js_1.state)('reviewed'));
        const frozen = await read.lines(countId);
        const demoLine = frozen.find((value) => value.item === fixture.item);
        strict_1.default.deepEqual([demoLine.expected, demoLine.counted, demoLine.variance], [book, String(Number(book) - 1), '-1']);
        const foundLine = frozen.find((value) => value.item === extra.recordId);
        strict_1.default.deepEqual([foundLine.expected, foundLine.counted, foundLine.variance], ['0', '2', '2']);
        // C4: a reviewed count is frozen -- neither it nor its lines change
        // generically -- and the companion relations are in no generic input.
        await strict_1.default.rejects(fixture.invoke('stock_count_update', {
            recordId: countId,
            expectedRevision: reviewed.readBack.revision,
            patch: { [(0, stock_counts_suite_js_1.countField)('state')]: (0, stock_counts_suite_js_1.state)('counting') },
        }), (0, stock_counts_suite_js_1.moduleRefusal)('MODULE_OPERATION_PRECONDITION_REFUSED'));
        await strict_1.default.rejects(count.enter(demoLine, '0'), (0, stock_counts_suite_js_1.moduleRefusal)('MODULE_OPERATION_PRECONDITION_REFUSED'));
        await strict_1.default.rejects(fixture.invoke('stock_count_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: fixture.scope,
            values: {
                [(0, stock_counts_suite_js_1.countField)('kind')]: (0, stock_counts_suite_js_1.kind)('initial'),
                [(0, stock_counts_suite_js_1.countField)('state')]: (0, stock_counts_suite_js_1.state)('draft'),
                [(0, stock_counts_suite_js_1.countField)('location_id')]: main,
                [(0, stock_counts_suite_js_1.countField)('counted_at')]: new Date().toISOString(),
            },
            relations: {
                [`${stock_counts_suite_js_1.ns}:relation.stock_count_transaction`]: (0, node_crypto_1.randomUUID)(),
            },
        }), (error) => error instanceof Error);
        // ...nor can one be created already reviewed.
        await strict_1.default.rejects(count.create(main, { state: 'reviewed' }), (0, stock_counts_suite_js_1.moduleRefusal)('MODULE_OPERATION_PRECONDITION_REFUSED'));
        // Post: the kernel posts each line's variance at the count's instant.
        const posted = await count.command('post', countId, reviewed.readBack.revision);
        strict_1.default.equal(posted.readBack?.values[(0, stock_counts_suite_js_1.countField)('state')], (0, stock_counts_suite_js_1.state)('posted'));
        const after = await read.onHand(main);
        strict_1.default.equal(after.get(fixture.item), String(Number(book) - 1));
        strict_1.default.equal(after.get(extra.recordId), '2');
        const byItem = (left, right) => String(left[0]).localeCompare(String(right[0]));
        strict_1.default.deepEqual((await read.movements(countId))
            .filter((value) => value.delta !== '0')
            .map((value) => [value.item, value.location, value.delta, value.role])
            .sort(byItem), [
            [fixture.item, main, '-1', 'count'],
            [extra.recordId, main, '2', 'count'],
        ].sort(byItem));
        // The counts List names each count's location, read through a
        // reference label over a location id the storage keeps as a uuid.
        const countList = await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_list', {
            referenceLabels: [
                {
                    fieldId: `${stock_counts_suite_js_1.ns}:field.location_name`,
                    queryId: `${stock_counts_suite_js_1.ns}:query.location_list`,
                    referenceId: `${stock_counts_suite_js_1.ns}:list_column.stock_count_list_location`,
                    sourceFieldId: (0, stock_counts_suite_js_1.countField)('location_id'),
                },
            ],
        });
        strict_1.default.equal(countList.records.find((record) => record.recordId === countId)
            ?.relationLabels?.[`${stock_counts_suite_js_1.ns}:list_column.stock_count_list_location`]
            ?.label, 'Calgary warehouse');
        // ADR-0049 condition 3, proven by the List's query: the count's
        // companion is written, and the stock documents List does not show it.
        const [companion] = (await read.companions()).filter(Boolean);
        strict_1.default.ok(companion, 'the kernel wrote the count companion');
        const documents = await (0, stock_counts_suite_js_1.listed)(fixture, 'inventory_document_list');
        strict_1.default.ok(documents.records.every((record) => !String(record.values[`${stock_counts_suite_js_1.ns}:field.inventory_transaction_number`]).startsWith('SC-')), 'the stock documents List lists no posting companion');
        const everything = await (0, stock_counts_suite_js_1.listed)(fixture, 'inventory_transaction_list');
        strict_1.default.ok(everything.records.some((record) => record.recordId === companion.recordId), 'the entity list still holds it: the filter is the List’s');
        // A movement posted after review with the same effective instant
        // changes the reviewed ledger. Post refuses the stale count.
        const second = await count.create(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE);
        const secondStarted = await count.command('start', second.recordId, second.revision);
        const vancouver = await read.onHand(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE);
        for (const value of await read.lines(second.recordId))
            await count.enter(value, vancouver.get(String(value.item)));
        const secondReviewed = await count.command('review', second.recordId, secondStarted.readBack.revision);
        const countedAt = String((await read.stored(second.recordId)).countedAt);
        await postAdjustment(fixture, {
            location: stock_counts_suite_js_1.VANCOUVER_WAREHOUSE,
            quantity: '1',
            effectiveAt: countedAt,
            reason: 'FOUND',
            narrative: 'Found stock effective at the reviewed instant',
        });
        await strict_1.default.rejects(count.command('post', second.recordId, secondReviewed.readBack.revision), (0, stock_counts_suite_js_1.refusal)('INVENTORY_COUNT_EXPECTED_STALE'));
        strict_1.default.equal((await read.stored(second.recordId)).state, (0, stock_counts_suite_js_1.state)('reviewed'), 'a stale count stays reviewed');
        strict_1.default.deepEqual(await read.movements(second.recordId), []);
        // Return to counting, count again and review: the count now speaks for
        // the ledger as it stands, and posts.
        const reopened = await count.command('reopen', second.recordId, secondReviewed.readBack.revision);
        strict_1.default.equal(reopened.readBack?.values[(0, stock_counts_suite_js_1.countField)('state')], (0, stock_counts_suite_js_1.state)('counting'));
        const recounted = await read.onHand(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE);
        for (const value of await read.lines(second.recordId))
            await count.enter(value, recounted.get(String(value.item)));
        const rereviewed = await count.command('review', second.recordId, reopened.readBack.revision);
        await count.command('post', second.recordId, rereviewed.readBack.revision);
        strict_1.default.deepEqual((await read.onHand(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE)).get(fixture.item), recounted.get(fixture.item), 'a count that agrees with the ledger leaves it as it is');
        // A blind count states no expectation until it is reviewed.
        const blind = await count.create(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE, { mode: 'blind' });
        const blindStarted = await count.command('start', blind.recordId, blind.revision);
        const concealed = await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', {
            parentScope: {
                relationId: `${stock_counts_suite_js_1.ns}:relation.stock_count_line_session`,
                recordId: blind.recordId,
            },
        });
        strict_1.default.ok(concealed.records.length > 0);
        strict_1.default.ok(concealed.records.every((record) => record.values[`${stock_counts_suite_js_1.ns}:metric.count_book`] === null &&
            record.values[`${stock_counts_suite_js_1.ns}:metric.count_variance`] === null), 'a blind count hides what is expected while counting');
        const blindLines = await read.lines(blind.recordId);
        strict_1.default.ok(blindLines.every((value) => value.expected === '0'), 'and stores no expectation a line page could show');
        const blindBook = await read.onHand(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE);
        for (const value of blindLines)
            await count.enter(value, blindBook.get(String(value.item)));
        await count.command('review', blind.recordId, blindStarted.readBack.revision);
        const revealed = await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', {
            parentScope: {
                relationId: `${stock_counts_suite_js_1.ns}:relation.stock_count_line_session`,
                recordId: blind.recordId,
            },
        });
        strict_1.default.equal(revealed.records.find((record) => record.values[(0, stock_counts_suite_js_1.lineField)('item_id')] === fixture.item).values[`${stock_counts_suite_js_1.ns}:metric.count_book`], blindBook.get(fixture.item), 'review shows what was expected');
        // Cancel it: a count not posted can be cancelled, and then nothing
        // about it changes.
        const blindStored = await read.stored(blind.recordId);
        const cancelled = await count.command('cancel', blind.recordId, Number(blindStored.revision));
        strict_1.default.equal(cancelled.readBack?.values[(0, stock_counts_suite_js_1.countField)('state')], (0, stock_counts_suite_js_1.state)('cancelled'));
        await strict_1.default.rejects(fixture.invoke('stock_count_update', {
            recordId: blind.recordId,
            expectedRevision: cancelled.readBack.revision,
            patch: { [(0, stock_counts_suite_js_1.countField)('reason_narrative')]: 'Reopened by hand' },
        }), (0, stock_counts_suite_js_1.moduleRefusal)('MODULE_OPERATION_PRECONDITION_REFUSED'));
        strict_1.default.deepEqual(await read.movements(blind.recordId), []);
        // A quick correction starts empty: the counter adds what is counted.
        const quick = await count.create(main, { type: 'correction' });
        await count.command('start', quick.recordId, quick.revision);
        strict_1.default.deepEqual(await read.lines(quick.recordId), []);
        // Correct: a correction of the posted count, at the same location,
        // started from the products it counted.
        const correction = await count.create(main, {
            kind: 'correction',
            supersedes: countId,
        });
        const correcting = await count.command('start', correction.recordId, correction.revision);
        const correctionLines = await read.lines(correction.recordId);
        strict_1.default.deepEqual(correctionLines.map((value) => value.item).sort(), frozen.map((value) => value.item).sort(), 'a correction lists the products the corrected count named');
        const now = await read.onHand(main);
        for (const value of correctionLines)
            await count.enter(value, value.item === fixture.item
                ? String(Number(now.get(fixture.item)) + 1)
                : now.get(String(value.item)));
        const correctionReviewed = await count.command('review', correction.recordId, correcting.readBack.revision);
        await count.command('post', correction.recordId, correctionReviewed.readBack.revision);
        strict_1.default.equal((await read.onHand(main)).get(fixture.item), String(Number(now.get(fixture.item)) + 1), 'a correction posts what is counted less what is posted now');
        // Reverse the correction: its movements, exactly undone.
        const reversal = await count.create(main, {
            kind: 'reversal',
            state: 'counting',
            supersedes: correction.recordId,
            narrative: 'Correction entered against the wrong bay',
        });
        const reversed = await count.command('review', reversal.recordId, reversal.revision);
        // A reversal is never returned to counting: its lines are derived from
        // the count it reverses, not counted, so a reviewed reversal is posted
        // or cancelled (SC-6). The route refuses it by name, ahead of the
        // declared precondition (pinned in inventory-definition.test.ts).
        await strict_1.default.rejects(count.command('reopen', reversal.recordId, reversed.readBack.revision), (0, stock_counts_suite_js_1.refusal)('INVENTORY_POSTING_INPUT_INVALID', /^INVENTORY_POSTING_INPUT_INVALID: a reversal is not counted, so it is not returned to counting; post or cancel it$/u), 'returning a reviewed reversal to counting must be refused by name');
        strict_1.default.equal((await read.stored(reversal.recordId))?.state, (0, stock_counts_suite_js_1.state)('reviewed'), 'the refused reversal stays reviewed');
        const reversalLines = await read.lines(reversal.recordId);
        const correctionMovements = await read.movements(correction.recordId);
        strict_1.default.deepEqual(reversalLines.map((value) => [value.reversal, value.variance]).sort(), correctionMovements
            .map((value) => [value.movementId, (0, stock_counts_suite_js_1.canonical)(-Number(value.delta))])
            .sort(), 'each reversal line undoes one movement of the reversed count');
        await count.command('post', reversal.recordId, reversed.readBack.revision);
        strict_1.default.deepEqual((await read.onHand(main)).get(fixture.item), now.get(fixture.item), 'the reversal restores the stock the correction changed');
        // The corrected count was compensated once; a second correction of it
        // is refused by the kernel at Post.
        const again = await count.create(main, {
            kind: 'correction',
            supersedes: countId,
        });
        const againStarted = await count.command('start', again.recordId, again.revision);
        const latest = await read.onHand(main);
        for (const value of await read.lines(again.recordId))
            await count.enter(value, latest.get(String(value.item)) ?? '0');
        const againReviewed = await count.command('review', again.recordId, againStarted.readBack.revision);
        await strict_1.default.rejects(count.command('post', again.recordId, againReviewed.readBack.revision), (0, stock_counts_suite_js_1.refusal)('INVENTORY_COUNT_COMPENSATION_CONFLICT', /already has a posted compensation/u));
    });
});
// Review round 1, defect 1: a count command that committed is reported again
// under its own key after the count has moved on; the receipt decides, not
// the count's revision.
(0, node_test_1.default)('STOCK-COUNTS: a committed count command replays under its key after the count moved on', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const read = await (0, stock_counts_suite_js_1.storage)(fixture);
        const count = (0, stock_counts_suite_js_1.counts)(fixture);
        const created = await count.create(fixture.location);
        const startKey = (0, node_crypto_1.randomUUID)();
        const started = await count.command('start', created.recordId, created.revision, startKey);
        strict_1.default.equal(started.outcome, 'succeeded');
        strict_1.default.ok(started.trust?.changeDocumentId);
        // The count moves on under another key.
        const cancelled = await count.command('cancel', created.recordId, started.readBack.revision);
        strict_1.default.equal(cancelled.readBack?.values[(0, stock_counts_suite_js_1.countField)('state')], (0, stock_counts_suite_js_1.state)('cancelled'));
        const after = await read.stored(created.recordId);
        // The committed Start, retried unchanged under its key, is reported as
        // it was, and nothing changes.
        const replayed = await count.command('start', created.recordId, created.revision, startKey);
        strict_1.default.equal(replayed.outcome, 'succeeded');
        strict_1.default.equal(replayed.trust?.changeDocumentId, started.trust?.changeDocumentId, 'the replay reports the committed Start');
        strict_1.default.deepEqual(await read.stored(created.recordId), after);
        // A fresh key with that revision is a new Start, refused as stale.
        await strict_1.default.rejects(count.command('start', created.recordId, created.revision), (0, stock_counts_suite_js_1.refusal)('INVENTORY_TRANSACTION_STATE_CONFLICT'));
        // The committed key with changed input is a conflict.
        await strict_1.default.rejects(count.command('start', created.recordId, Number(after.revision), startKey), (error) => error instanceof Error &&
            'code' in error &&
            error.code === 'SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT');
        // Review, Return to counting, Review again: the first Review, retried
        // under its key after Return to counting, and Return to counting,
        // retried under its key after the second Review, each replay.
        const second = await count.create(fixture.location);
        const counting = await count.command('start', second.recordId, second.revision);
        const book = await read.onHand(fixture.location);
        for (const value of await read.lines(second.recordId))
            await count.enter(value, book.get(String(value.item)) ?? '0');
        const reviewKey = (0, node_crypto_1.randomUUID)();
        const reviewed = await count.command('review', second.recordId, counting.readBack.revision, reviewKey);
        const reopenKey = (0, node_crypto_1.randomUUID)();
        const reopened = await count.command('reopen', second.recordId, reviewed.readBack.revision, reopenKey);
        await count.command('review', second.recordId, reopened.readBack.revision);
        const settled = await read.stored(second.recordId);
        const settledLines = await read.lines(second.recordId);
        strict_1.default.equal(settled?.state, (0, stock_counts_suite_js_1.state)('reviewed'));
        for (const [action, revision, key, original] of [
            ['review', counting.readBack.revision, reviewKey, reviewed],
            ['reopen', reviewed.readBack.revision, reopenKey, reopened],
        ]) {
            const retried = await count.command(action, second.recordId, revision, key);
            strict_1.default.equal(retried.outcome, 'succeeded');
            strict_1.default.ok(original.trust?.changeDocumentId);
            strict_1.default.equal(retried.trust?.changeDocumentId, original.trust?.changeDocumentId, `the ${action} replay reports the committed ${action}`);
            strict_1.default.deepEqual(await read.stored(second.recordId), settled);
            strict_1.default.deepEqual(await read.lines(second.recordId), settledLines);
        }
    });
});
