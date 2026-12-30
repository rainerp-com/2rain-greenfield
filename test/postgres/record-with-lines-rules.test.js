"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-852 (estimate 120 s)
/**
 * LINES-AT-ONCE-1: a rule of the company's own on every line. What it reads is
 * a part of what the person said yes to: a change of that alone, between the
 * look and the press, is said and nothing is made. So is every link the design
 * fills in by itself, and a moment is taken whole or not at all.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const record_with_lines_js_1 = require("../../packages/runtime/src/record-with-lines.js");
const given_record_world_js_1 = require("../helpers/given-record-world.js");
const ready = (found) => {
    strict_1.default.equal(found.status, 'ready', JSON.stringify(found).slice(0, 2000));
    return found;
};
(0, node_test_1.default)('a record with its lines, and a rule on every line', async (t) => {
    await (0, given_record_world_js_1.withFestival)(async (w) => {
        let maker = await w.add('custom_kite_maker', {
            name: 'Breeze Works',
            code: 'BW',
            usual_price: '11.5',
            most_pieces: '1000',
        });
        const makes = async (most) => {
            maker = await w.edit('custom_kite_maker', maker, { most_pieces: most }, 'manager');
        };
        const lines = (count) => [
            {
                entityId: given_record_world_js_1.KITES,
                rows: (0, given_record_world_js_1.kites)(count).map((row) => ({
                    ...row,
                    links: { [(0, given_record_world_js_1.of)(given_record_world_js_1.KITES, 'relation', 'maker')]: 'BW' },
                })),
            },
        ];
        await w.counts();
        await t.test('what a rule reads is a part of the yes', async () => {
            const request = w.ask({ lines: lines(20) });
            const first = ready(await w.look(request));
            // It would come out the same, and yet it is not what was read.
            await makes('900');
            const press = await w.make(request, first.seen);
            strict_1.default.ok(press.status === 'changed', JSON.stringify(press));
            strict_1.default.equal(press.rules, true);
            // Now the rule refuses the lines above eighteen, each by its number.
            await makes('18');
            const refused = await w.make(request, press.now.seen);
            strict_1.default.ok(refused.status === 'doubts', JSON.stringify(refused));
            strict_1.default.deepEqual(refused.doubts.map(record_with_lines_js_1.doubtWords), [
                'Line 19 of Kites, Pieces: The maker does not make so many.',
                'Line 20 of Kites, Pieces: The maker does not make so many.',
            ]);
            strict_1.default.deepEqual(await w.counts(), [0, 0, 0]);
            await makes('1000');
        });
        await t.test('five hundred lines with a rule on each', async () => {
            const request = w.ask({ lines: lines(500) });
            let at = performance.now();
            const seen = ready(await w.look(request));
            const looked = performance.now() - at;
            at = performance.now();
            const made = await w.make(request, seen.seen);
            t.diagnostic(`500 lines with a rule each: look ${String(Math.round(looked))} ms, press ${String(Math.round(performance.now() - at))} ms`);
            strict_1.default.equal(made.status, 'made', JSON.stringify(made).slice(0, 900));
        });
    }, (0, given_record_world_js_1.festivalRelease)([given_record_world_js_1.mostPieces]));
});
(0, node_test_1.default)('what the design fills in, and a moment on the clock of the place', async (t) => {
    await (0, given_record_world_js_1.withFestival)(async (w) => {
        const keeper = async (name) => (await w.add('custom_kite_keeper', { name })).recordId;
        const [ana, ben] = [await keeper('Ana Invented'), await keeper('Ben Made')];
        const maker = await w.add('custom_kite_maker', { name: 'Breeze Works', code: 'BW' }, { usual_keeper: ana });
        // Nobody may change this link on a saved maker here, so it is changed where
        // it is kept, as a company that may change it would leave it.
        const usual = async (target) => {
            const { rowCount } = await w.f.pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', given_record_world_js_1.MAKER)}
            SET ${(0, storage_js_1.physicalNameFor)('column', `${(0, given_record_world_js_1.of)(given_record_world_js_1.MAKER, 'relation', 'usual_keeper')}/target-record-id`)} = $2
          WHERE record_id = $1`, [maker.recordId, target]);
            strict_1.default.equal(rowCount, 1);
        };
        const name = { [(0, given_record_world_js_1.of)(given_record_world_js_1.FESTIVAL, 'field', 'name')]: 'Harbour kites' };
        const host = { [(0, given_record_world_js_1.of)(given_record_world_js_1.FESTIVAL, 'relation', 'host')]: 'BW' };
        const made = { [(0, given_record_world_js_1.of)(given_record_world_js_1.KITES, 'relation', 'maker')]: 'BW' };
        const HEAD_KEEPER = (0, given_record_world_js_1.of)(given_record_world_js_1.FESTIVAL, 'relation', 'keeper');
        const lines = (...links) => [
            {
                entityId: given_record_world_js_1.KITES,
                rows: (0, given_record_world_js_1.kites)(links.length).map((row, i) => ({
                    ...row,
                    links: links[i],
                })),
            },
        ];
        const cells = (one, column) => one.cells.filter((cell) => cell.column === column).map((c) => c.value);
        await w.counts();
        await t.test('a link the design fills in is read, and is in the yes', async () => {
            const request = w.ask({
                values: name,
                links: host,
                lines: lines(made, {}, made),
            });
            const first = ready(await w.look(request));
            strict_1.default.deepEqual(cells(first.record, 'Keeper'), ['Ana Invented']);
            strict_1.default.deepEqual(first.lines[0].rows.map((row) => cells(row, 'Keeper')), [['Ana Invented'], [], ['Ana Invented']]);
            strict_1.default.deepEqual((0, record_with_lines_js_1.filledWords)(first), ['Keeper', 'Keeper (Kites 1, 3)']);
            // Another keeper before the press: nothing is made, and it is read again.
            const before = await w.counts();
            await usual(ben);
            const press = await w.make(request, first.seen);
            strict_1.default.ok(press.status === 'changed', JSON.stringify(press));
            strict_1.default.equal(press.rules, undefined);
            strict_1.default.deepEqual(cells(press.now.record, 'Keeper'), ['Ben Made']);
            strict_1.default.deepEqual(await w.counts(), before);
            const done = await w.make(request, press.now.seen);
            strict_1.default.equal(done.status, 'made', JSON.stringify(done));
            await usual(ana);
        });
        await t.test('a given link stays, and ours stands beside it', async () => {
            const request = w.ask({
                values: name,
                links: { ...host, [HEAD_KEEPER]: 'Ben Made' },
                lines: lines({ ...made, [(0, given_record_world_js_1.of)(given_record_world_js_1.KITES, 'relation', 'keeper')]: 'Ben Made' }, { ...made, [(0, given_record_world_js_1.of)(given_record_world_js_1.KITES, 'relation', 'keeper')]: 'Ana Invented' }),
            });
            const seen = ready(await w.look(request));
            strict_1.default.deepEqual(seen.differs.map(({ line, column, given, ours, kept }) => [
                line,
                column,
                given,
                ours,
                kept,
            ]), [
                [null, 'Keeper', 'Ben Made', 'Ana Invented', 'given'],
                [1, 'Keeper', 'Ben Made', 'Ana Invented', 'given'],
            ]);
            strict_1.default.deepEqual((0, record_with_lines_js_1.filledWords)(seen), []);
            const done = await w.make(request, seen.seen);
            strict_1.default.equal(done.status, 'made', JSON.stringify(done));
            // The same form with another keeper: that link is named.
            const other = await w.look({
                ...request,
                links: { ...host, [HEAD_KEEPER]: 'Ana Invented' },
            });
            strict_1.default.ok(other.status === 'there', JSON.stringify(other));
            strict_1.default.equal((0, record_with_lines_js_1.thereWords)(other), 'This was made already, from other values: Kite festival Harbour kites. Keeper: given Ana Invented, there Ben Made. Nothing was made or changed now.');
        });
        await t.test('one line without an answer of ours hides no other', async () => {
            const keeper = { [(0, given_record_world_js_1.of)(given_record_world_js_1.STALLS, 'relation', 'keeper')]: 'Ben Made' };
            const seen = ready(await w.look(w.ask({
                values: name,
                lines: [
                    {
                        entityId: given_record_world_js_1.STALLS,
                        rows: (0, given_record_world_js_1.stalls)(3).map((row, i) => ({
                            ...row,
                            links: {
                                ...keeper,
                                // The second has no host, so nothing could be filled in.
                                ...(i !== 1 && {
                                    [(0, given_record_world_js_1.of)(given_record_world_js_1.STALLS, 'relation', 'host')]: 'BW',
                                }),
                            },
                        })),
                    },
                ],
            })));
            strict_1.default.deepEqual(seen.differs.map(({ line, given, ours }) => [line, given, ours]), [
                [1, 'Ben Made', 'Ana Invented'],
                [3, 'Ben Made', 'Ana Invented'],
            ]);
        });
        await t.test('a moment is taken whole, or it is a doubt', async () => {
            const at = (opens) => w.look(w.ask({
                values: {
                    ...name,
                    [(0, given_record_world_js_1.of)(given_record_world_js_1.FESTIVAL, 'field', 'opens')]: opens,
                },
                lines: lines({}),
            }));
            for (const zoned of [
                '2026-12-10T15:00:00Z',
                '2026-12-10T15:00-06:00',
                '2026-12-10T15:00:00.000+02:00',
                '2026-12-10',
                '2026-02-30T09:00',
            ]) {
                const found = await at(zoned);
                strict_1.default.ok(found.status === 'doubts', `${zoned} was taken`);
                strict_1.default.equal(found.doubts.length, 1);
                strict_1.default.match((0, record_with_lines_js_1.doubtWords)(found.doubts[0]), /^Opens: .*on the clock of the place itself, without “Z”/u);
            }
            for (const [typed, shown] of [
                ['2026-12-10T09:00', '2026-12-10 09:00'],
                ['2026-12-10T09:00:00', '2026-12-10 09:00'],
                ['2026-12-10T09:00:30', '2026-12-10 09:00:30'],
            ])
                strict_1.default.deepEqual(cells(ready(await at(typed)).record, 'Opens'), [
                    shown,
                ]);
            // An hour the clock skips is the create's own refusal, in its words.
            const skipped = await at('2026-03-08T02:30');
            strict_1.default.ok(skipped.status === 'doubts', JSON.stringify(skipped));
            strict_1.default.match((0, record_with_lines_js_1.doubtWords)(skipped.doubts[0]), /^Opens: .*the clocks skip that time/u);
            // The same moment sent again is no other value.
            const request = w.ask({
                values: {
                    ...name,
                    [(0, given_record_world_js_1.of)(given_record_world_js_1.FESTIVAL, 'field', 'opens')]: '2026-12-10T09:00',
                },
                lines: lines({}),
            });
            const done = await w.make(request, ready(await w.look(request)).seen);
            strict_1.default.equal(done.status, 'made', JSON.stringify(done));
            const other = await w.look({
                ...request,
                values: {
                    ...request.values,
                    [(0, given_record_world_js_1.of)(given_record_world_js_1.FESTIVAL, 'field', 'name')]: 'Another',
                },
            });
            strict_1.default.ok(other.status === 'there');
            strict_1.default.deepEqual(other.other?.differs.map(({ column }) => column), ['Name']);
        });
    }, (0, given_record_world_js_1.festivalRelease)((0, given_record_world_js_1.keepers)()));
});
