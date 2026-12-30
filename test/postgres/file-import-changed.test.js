"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-819 (estimate 110 s)
/**
 * IMPORT-FILE-1, after its review: somebody's work on an imported record never
 * goes with the import, also when it is done while the import goes back; and
 * an amount the design fills in is told, and stops nothing.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const CAD = { 'currency-2': 'CAD' };
(0, node_test_1.default)('what was changed since stays, and what the design fills in is said', async (t) => {
    await (0, file_import_world_js_1.withShop)(async (w) => {
        const takeBack = async (list, importId) => (0, file_import_world_js_1.said)((await w.post(list, { importAction: 'takeBack', importId })).html);
        await t.test('a customer put on credit hold after the import stays, with the hold', async () => {
            const made = await w.bring('party', 'Party number,Party name\nC-1,Maple Farm\nC-2,Elm Yard\n', { [`kind:${change_history_fixture_js_1.NS}:option.customer`]: 'yes' }, { name: 'customers.csv' });
            const maple = (await w.live(file_import_world_js_1.PARTY)).find((row) => Object.values(row).includes('Maple Farm'));
            const held = await w.f.invoke('party_update', {
                recordId: String(maple.record_id),
                expectedRevision: Number(maple.revision),
                patch: {
                    [`${change_history_fixture_js_1.NS}:field.party_credit_hold`]: true,
                    [`${change_history_fixture_js_1.NS}:field.party_credit_limit`]: '500',
                },
            });
            strict_1.default.equal(held.outcome, 'succeeded');
            const words = await takeBack('party', made.importId);
            strict_1.default.match(words, /Taken back: 1 record archived/u, words);
            strict_1.default.match(words, /1 record stays.*Maple Farm \(C-1\) It was changed after the import\./u, words);
            const names = (await w.live(file_import_world_js_1.PARTY)).flatMap((row) => Object.values(row));
            strict_1.default.ok(names.includes('Maple Farm') && !names.includes('Elm Yard'));
            const now = (await w.live(file_import_world_js_1.PARTY)).find((row) => Object.values(row).includes('Maple Farm'));
            strict_1.default.equal(now[(0, storage_js_1.physicalNameFor)('column', `${change_history_fixture_js_1.NS}:field.party_credit_hold`)], true);
            strict_1.default.equal(Number(now[(0, storage_js_1.physicalNameFor)('column', `${change_history_fixture_js_1.NS}:field.party_credit_limit`)]), 500);
        });
        await t.test('what is written while the import goes back keeps its record', async () => {
            const made = await w.bring('custom_pump', 'Code,Name\n' +
                Array.from({ length: 30 }, (_, i) => `W-${String(i + 1)},Pump ${String(i + 1)}\n`).join(''), {}, { name: 'thirty.csv' });
            const code = (0, storage_js_1.physicalNameFor)('column', (0, file_import_world_js_1.pumpField)('code'));
            const pumps = new Map((await w.live(file_import_world_js_1.PUMP)).map((row) => [String(row[code]), row]));
            // The first part of twenty waits for the first pump; the last pump, of
            // the second part, is changed meanwhile.
            const client = await w.f.pool.connect();
            let press;
            try {
                await client.query('BEGIN');
                await client.query(`SELECT FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', file_import_world_js_1.PUMP)} WHERE record_id=$1 FOR UPDATE`, [pumps.get('W-1').record_id]);
                press = takeBack('custom_pump', made.importId);
                for (let waits = false; !waits;) {
                    const { rows } = await w.f.pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND state='active'");
                    waits = rows[0].n > 0;
                }
                const last = pumps.get('W-30');
                await w.edit('custom_pump', {
                    recordId: String(last.record_id),
                    revision: Number(last.revision),
                }, { name: 'Repaired since' }, 'buyer');
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
            const words = await press;
            strict_1.default.match(words, /Taken back: 29 records archived/u, words);
            strict_1.default.match(words, /31 W-30 It was changed after the import\./u, words);
            strict_1.default.deepEqual((await w.live(file_import_world_js_1.PUMP)).map((row) => row[code]), ['W-30']);
        });
        await t.test('a price the design fills in is told beside the total, and the file is saved', async () => {
            await w.add('custom_maker', { name: 'Hale Works', standard_price: '80' }, {}, 'manager');
            const file = 'Name,Price,Maker\nHose,10.00,\nClamp,20.00,\nValve,,Hale Works\n';
            const check = (0, file_import_world_js_1.said)((await w.press('custom_part', 'check', file, CAD)).html);
            strict_1.default.match(check, /Ready to add 3 records/u, check);
            strict_1.default.match(check, /30\.00 CAD 30(?:\.00)? CAD/u, check);
            strict_1.default.match(check, /1 record has no Price in the file and starts at 80(?:\.00)? CAD\./u, check);
            strict_1.default.doesNotMatch(check, /differs/u);
            const done = await w.bring('custom_part', file, CAD);
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Added 3 records/u, (0, file_import_world_js_1.said)(done.html));
            const price = (0, storage_js_1.physicalNameFor)('column', `${change_history_fixture_js_1.NS}:field.custom_part_price`);
            strict_1.default.deepEqual((await w.live(file_import_world_js_1.PART))
                .map((row) => Number(row[price]))
                .sort((a, b) => a - b), [10, 20, 80]);
        });
    });
});
(0, node_test_1.default)('BATCH-281: a record whose link was changed later stays when its import goes back', async () => {
    await (0, file_import_world_js_1.withShop)(async (w) => {
        const { runtime } = w.f.app;
        const makers = await w.bring('party', 'Party number,Party name\nS-1,Harbour Supply\nS-2,Twin Parts\n', { [`kind:${change_history_fixture_js_1.NS}:option.supplier`]: 'yes' }, { name: 'suppliers.csv' });
        strict_1.default.match((0, file_import_world_js_1.said)(makers.html), /Added 2 records/u);
        const made = await w.bring('custom_pump', 'Code,Name,Supplier\nP-1,Pump 1,Harbour Supply\nP-2,Pump 2,Harbour Supply\n', {}, { name: 'two.csv' });
        strict_1.default.match((0, file_import_world_js_1.said)(made.html), /Added 2 records/u, (0, file_import_world_js_1.said)(made.html));
        const code = (0, storage_js_1.physicalNameFor)('column', (0, file_import_world_js_1.pumpField)('code'));
        const one = (await w.live(file_import_world_js_1.PUMP)).find((row) => row[code] === 'P-1');
        const twin = (await w.live(file_import_world_js_1.PARTY)).find((row) => Object.values(row).includes('Twin Parts'));
        const pages = (0, link_later_world_js_1.linkLaterPages)({
            run: (actor, body) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
            gateway: runtime.linkChanges,
        });
        const changed = await pages.change(pages.ask('custom_pump', 'supplier', String(one.record_id), String(twin.record_id), w.f.scope));
        strict_1.default.equal(changed.kind, 'changed', JSON.stringify(changed));
        const words = (0, file_import_world_js_1.said)((await w.post('custom_pump', {
            importAction: 'takeBack',
            importId: made.importId,
        })).html);
        strict_1.default.match(words, /Taken back: 1 record archived/u, words);
        strict_1.default.match(words, /P-1 It was changed after the import\./u, words);
        strict_1.default.deepEqual((await w.live(file_import_world_js_1.PUMP)).map((row) => row[code]), ['P-1'], 'a pump whose supplier was changed since went with its import');
    }, (0, file_import_world_js_1.shopRelease)([
        (0, file_import_world_js_1.takesFile)(file_import_world_js_1.PUMP),
        (0, file_import_world_js_1.takesFile)(file_import_world_js_1.PARTY),
        (0, file_import_world_js_1.takesFile)(file_import_world_js_1.PART),
        (0, link_later_change_js_1.mayChange)('custom_pump', ['supplier']),
    ]));
});
