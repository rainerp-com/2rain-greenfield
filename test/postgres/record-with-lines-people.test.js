"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-851 (estimate 120 s)
/**
 * LINES-AT-ONCE-1: whose record it is. A second company finds nothing of it, a
 * person makes only what their role may, a source whose record was archived may
 * come again, and five hundred lines go in at once.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const given_record_world_js_1 = require("../helpers/given-record-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
(0, node_test_1.default)('a record with its lines: companies, rights, again, and five hundred', async (t) => {
    await (0, given_record_world_js_1.withFestival)(async (w) => {
        const second = await w.secondCompany();
        const buyer = await (0, item_cost_people_js_1.rolesOf)(w.f.pool, w.f.app.runtime.identity, w.principals.buyer);
        await w.add('custom_kite_maker', { name: 'Breeze Works', code: 'BW' });
        await w.counts();
        const source = { kind: 'basket', id: 'B-17' };
        const small = {
            source,
            lines: [
                { entityId: given_record_world_js_1.KITES, rows: (0, given_record_world_js_1.kites)(2) },
                { entityId: given_record_world_js_1.STALLS, rows: (0, given_record_world_js_1.stalls)(1) },
            ],
        };
        const press = async (request) => {
            const seen = await w.look(request);
            strict_1.default.equal(seen.status, 'ready', JSON.stringify(seen));
            const made = await w.make(request, seen.seen);
            strict_1.default.ok(made.status === 'made', JSON.stringify(made));
            return made;
        };
        await t.test('a second company finds nothing of it', async () => {
            const mine = await press(w.ask(small));
            // The same source there is another record: it is told of none.
            const there = w.ask({ ...small, company: second });
            const theirs = await w.look(there);
            strict_1.default.equal(theirs.status, 'ready', JSON.stringify(theirs));
            // Our key in their company is not our record either.
            const key = w.ask(small).key;
            await press(w.ask({ ...small, key, source: { kind: 'x', id: '1' } }));
            strict_1.default.equal((await w.look(w.ask({ company: second, key }))).status, 'ready');
            // Their line cannot name our maker, by name, by code or by ID.
            const { recordId } = await w.add('custom_kite_maker', { name: 'Ours' });
            for (const name of ['Breeze Works', 'BW', recordId]) {
                const rows = (0, given_record_world_js_1.kites)(1);
                rows[0].links[(0, given_record_world_js_1.of)(given_record_world_js_1.KITES, 'relation', 'maker')] = name;
                const refused = await w.look(w.ask({ company: second, lines: [{ entityId: given_record_world_js_1.KITES, rows }] }));
                strict_1.default.equal(refused.status, 'doubts', name);
                strict_1.default.doesNotMatch(JSON.stringify(refused), /11\.50|Harbour/u);
            }
            // And a press of theirs makes theirs, beside ours.
            const made = await w.make(there, theirs.seen);
            strict_1.default.equal(made.status, 'made');
            strict_1.default.notEqual(made.status === 'made' && made.recordId, mine.recordId);
            const rows = await w.live(given_record_world_js_1.FESTIVAL);
            const companyOf = (id) => rows.find((row) => row.record_id === id)?.legal_entity_id;
            strict_1.default.equal(companyOf(made.status === 'made' && made.recordId), second);
            strict_1.default.equal(companyOf(mine.recordId), w.f.scope);
        });
        await t.test('a person makes only what their role may', async () => {
            const before = await w.counts();
            const request = w.ask({ ...small, source: { kind: 'x', id: '2' } });
            const seen = (await w.look(request));
            try {
                for (const [change, words] of [
                    [
                        { company: w.f.scope, without: ['custom_kite_festival_create'] },
                        /^You may not add Kite festival/u,
                    ],
                    [
                        {
                            company: w.f.scope,
                            without: ['custom_kite_festival_stalls_create'],
                        },
                        /^You may not add .*stalls/iu,
                    ],
                    [{ company: second }, /^You may not add Kite festival/u],
                ]) {
                    await buyer(change);
                    for (const answer of [
                        await w.look(request, 'buyer'),
                        await w.make(request, seen.seen, 'buyer'),
                        // Not even that this source has its record is told to them.
                        await w.look(w.ask(small), 'buyer'),
                    ]) {
                        strict_1.default.equal(answer.status, 'refused', JSON.stringify(answer));
                        strict_1.default.match(answer.reason, words);
                    }
                }
                strict_1.default.deepEqual(await w.counts(), before, 'made without the right');
            }
            finally {
                await buyer({ company: w.f.scope });
            }
            strict_1.default.equal((await w.look(request, 'buyer')).status, 'ready');
        });
        await t.test('an archived record lets its source come again', async () => {
            const again = w.ask({ ...small, source: { kind: 'x', id: '3' } });
            const first = await press(again);
            const other = w.ask({ ...small, source: { kind: 'x', id: '3' } });
            strict_1.default.equal((await w.look(other)).status, 'there');
            for (const { entityId, recordIds } of [
                ...first.lines,
                { entityId: given_record_world_js_1.FESTIVAL, recordIds: [first.recordId] },
            ])
                for (const recordId of recordIds) {
                    const local = entityId.split(':entity.')[1];
                    const row = (await w.live(entityId)).find((one) => one.record_id === recordId);
                    await w.f.invoke(`${local}_archive`, {
                        recordId,
                        expectedRevision: Number(row.revision),
                    });
                }
            const next = await press(other);
            strict_1.default.notEqual(next.recordId, first.recordId);
            // The first form, sent once more, is still the first.
            const late = await w.look(again);
            strict_1.default.ok(late.status === 'there' && late.by === 'key');
            strict_1.default.equal(late.record?.recordId, first.recordId);
        });
        await t.test('a document that ships is made the same way', async () => {
            const id = (kind, name) => `northstar.app:${kind}.inventory_transaction${name}`;
            const { rows } = await w.f.pool.query(`SELECT ${(0, storage_js_1.physicalNameFor)('column', 'northstar.app:field.item_name')} AS item,
                (SELECT ${(0, storage_js_1.physicalNameFor)('column', 'northstar.app:field.location_name')}
                   FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', 'northstar.app:entity.location')} WHERE record_id = $2) AS place
           FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', 'northstar.app:entity.item')}
          WHERE record_id = $1`, 
            // The place that the fixture receives at.
            [w.f.item, '71000000-0000-4000-8000-000000000021']);
            const { item, place } = rows[0];
            strict_1.default.ok(place, 'the company has a place');
            const moment = '2026-12-01T09:00:00.000Z';
            const document = (product, at = moment) => w.ask({
                entityId: id('entity', ''),
                values: {
                    [id('field', '_type')]: id('option', '_type_adjustment'),
                    [id('field', '_state')]: id('option', '_state_draft'),
                    [id('field', '_source_type')]: 'inventoryTransaction',
                    [id('field', '_effective_at')]: at,
                },
                lines: [
                    {
                        entityId: id('entity', '_line'),
                        rows: [1, 2].map((n) => ({
                            values: {
                                [id('field', '_line_item_id')]: product,
                                [id('field', '_line_to_location_id')]: place,
                                [id('field', '_line_unit_id')]: 'EA',
                                [id('field', '_line_quantity')]: String(n),
                            },
                        })),
                    },
                ],
            });
            const nobody = await w.look(document('Nobody & Sons'));
            strict_1.default.ok(nobody.status === 'doubts', JSON.stringify(nobody));
            strict_1.default.match(nobody.doubts[0].reason, /called "Nobody & Sons"/u);
            // A moment kept in UTC is never guessed from a clock without a zone.
            const zoneless = await w.look(document(item, '2026-12-01T09:00'));
            strict_1.default.ok(zoneless.status === 'doubts', JSON.stringify(zoneless));
            strict_1.default.equal(zoneless.doubts.length, 1, JSON.stringify(zoneless.doubts));
            strict_1.default.match(zoneless.doubts[0].reason, /in UTC, such as 2026-12-10T/u);
            const made = await press(document(item));
            const line = (await w.live(id('entity', '_line'))).find((one) => one.record_id === made.lines[0].recordIds[0]);
            strict_1.default.equal(line[(0, storage_js_1.physicalNameFor)('column', id('field', '_line_item_id'))], w.f.item);
            strict_1.default.equal(made.lines[0].recordIds.length, 2);
            // Its number is the next of the series, whoever looked at it before.
            strict_1.default.match(made.label, /\d/u);
        });
        await t.test('five hundred lines at once, and not one more', async () => {
            const before = await w.counts();
            const lines = [
                { entityId: given_record_world_js_1.KITES, rows: (0, given_record_world_js_1.kites)(300) },
                { entityId: given_record_world_js_1.STALLS, rows: (0, given_record_world_js_1.stalls)(200) },
            ];
            const request = w.ask({ lines });
            let at = performance.now();
            const seen = await w.look(request);
            const looked = performance.now() - at;
            strict_1.default.equal(seen.status, 'ready', JSON.stringify(seen).slice(0, 900));
            at = performance.now();
            const made = await w.make(request, seen.seen);
            t.diagnostic(`500 lines: look ${String(Math.round(looked))} ms, press ${String(Math.round(performance.now() - at))} ms`);
            strict_1.default.equal(made.status, 'made', JSON.stringify(made).slice(0, 900));
            strict_1.default.deepEqual(await w.counts(), before.map((n, i) => n + [1, 300, 200][i]));
            const more = await w.look(w.ask({ lines: [lines[0], { entityId: given_record_world_js_1.STALLS, rows: (0, given_record_world_js_1.stalls)(201) }] }));
            strict_1.default.deepEqual(more, {
                status: 'refused',
                reason: 'At most 500 lines can be made at once; these are 501.',
            });
        });
    });
});
