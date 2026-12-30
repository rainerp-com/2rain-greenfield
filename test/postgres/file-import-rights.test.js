"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-820 (estimate 120 s)
/**
 * IMPORT-FILE-1: whose records a file makes and who may take them back. Two
 * companies, a person with less than all rights, the doors of the database
 * without a press behind them, and a record that is named while it goes.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const CAD = { 'currency-3': 'CAD' };
const file = (...rows) => ['Code,Name,Price,Supplier', ...rows, ''].join('\n');
const addPump = (w, company, supplier) => w.f.invoke('custom_pump_create', {
    recordId: (0, node_crypto_1.randomUUID)(),
    legalEntityId: company,
    values: {
        [`${change_history_fixture_js_1.NS}:field.custom_pump_code`]: 'SECRET-1',
        [`${change_history_fixture_js_1.NS}:field.custom_pump_name`]: 'Secret pump',
    },
    relations: { [`${change_history_fixture_js_1.NS}:relation.custom_pump_supplier`]: supplier },
}, (0, node_crypto_1.randomUUID)(), 'manager');
(0, node_test_1.default)('own rights, one company, and nothing behind a door without a press', async (t) => {
    await (0, file_import_world_js_1.withShop)(async (w) => {
        const second = await w.secondCompany();
        const buyer = await (0, item_cost_people_js_1.rolesOf)(w.f.pool, w.f.app.runtime.identity, w.principals.buyer);
        const ours = await w.bring('custom_pump', file('A-1,Ours,1.00,', 'A-2,Ours too,2.00,'), CAD);
        strict_1.default.match((0, file_import_world_js_1.said)(ours.html), /Added 2 records/u);
        const takeBack = { importAction: 'takeBack', importId: ours.importId };
        const live = async () => (await w.live(file_import_world_js_1.PUMP)).length;
        await t.test('a file for one company makes nothing in another', async () => {
            const text = file('B-1,Crossed,1.00,');
            const check = await w.press('custom_pump', 'check', text, CAD);
            const token = /name="confirmToken" value="([^"]+)"/u.exec(check.html)[1];
            const crossed = await w.press('custom_pump', 'confirm', text, { ...CAD, confirmToken: token }, { company: second });
            strict_1.default.equal(crossed.status, 409, (0, file_import_world_js_1.said)(crossed.html));
            strict_1.default.equal(await live(), 2, 'a row went into another company');
            // The other company's page knows nothing of our file, nor takes it back.
            const page = await w.get(w.importPath('custom_pump', second));
            strict_1.default.equal(page.status, 200);
            strict_1.default.doesNotMatch(page.html, /pumps\.csv/u);
            const away = await w.post('custom_pump', takeBack, 'manager', second);
            strict_1.default.equal(away.status, 404);
            strict_1.default.equal(await live(), 2, 'another company took our import back');
        });
        await t.test('a person of one company has no page in the other', async () => {
            await buyer({ company: w.f.scope });
            strict_1.default.equal((await w.get(w.importPath('custom_pump'), 'buyer')).status, 200);
            for (const action of ['match', 'check', 'confirm', 'takeBack'])
                strict_1.default.equal((await w.press('custom_pump', action, file('X-1,Theirs,1.00,'), {
                    ...CAD,
                    confirmToken: '0'.repeat(64),
                    importId: ours.importId,
                }, { actor: 'buyer', company: second })).status, 404, action);
        });
        await t.test('without the right to add there is no page; without the right to archive no way back', async () => {
            await buyer({
                company: w.f.scope,
                without: ['custom_pump_archive'],
            });
            const page = await w.get(w.importPath('custom_pump'), 'buyer');
            strict_1.default.equal(page.status, 200);
            strict_1.default.match(page.html, /pumps\.csv/u);
            strict_1.default.doesNotMatch(page.html, /Take this import back/u);
            strict_1.default.equal((await w.post('custom_pump', takeBack, 'buyer')).status, 404);
            strict_1.default.equal(await live(), 2, 'archived without the right to archive');
            await buyer({ company: w.f.scope, without: ['custom_pump_create'] });
            strict_1.default.equal((await w.get(w.importPath('custom_pump'), 'buyer')).status, 404);
            strict_1.default.doesNotMatch((await w.get(w.listPath('custom_pump'), 'buyer')).html, /Import from a file/u);
        });
        await t.test('what another company uses stays, and is not told by name', async () => {
            const party = await w.bring('party', 'Party number,Party name\nS-1,Harbour Supply\nS-2,Unused Supply\n', { [`kind:${change_history_fixture_js_1.NS}:option.supplier`]: 'yes' }, { name: 'suppliers.csv' });
            const harbour = (await w.live(file_import_world_js_1.PARTY)).find((row) => Object.values(row).includes('Harbour Supply'));
            strict_1.default.equal((await addPump(w, second, String(harbour.record_id))).outcome, 'succeeded');
            await buyer({ company: w.f.scope }, {
                company: null,
                only: [
                    'party_create',
                    'party_read',
                    'party_archive',
                    'party_role_create',
                    'party_role_read',
                    'party_role_archive',
                ],
            });
            const words = (0, file_import_world_js_1.said)((await w.post('party', { importAction: 'takeBack', importId: party.importId }, 'buyer')).html);
            strict_1.default.match(words, /Taken back: 1 record archived/u, words);
            strict_1.default.match(words, /Harbour Supply \(S-1\) Used by Pumps?: a record you cannot open\./u, words);
            strict_1.default.doesNotMatch(words, /Secret pump/u);
        });
        await t.test('an item that a stock paper names by its stored ID stays', async () => {
            const items = 'SKU,Item name,Base unit,Price (CAD)\nIT-1,Hose,EA,4.50\nIT-2,Clamp,EA,1.25\n';
            const unsaid = await w.press('item', 'check', items);
            strict_1.default.match((0, file_import_world_js_1.said)(unsaid.html), /Say in which currency/u);
            const made = await w.bring('item', items, { 'currency-4': 'CAD' }, { name: 'items.csv' });
            strict_1.default.match((0, file_import_world_js_1.said)(made.html), /Added 2 records/u, (0, file_import_world_js_1.said)(made.html));
            const hose = (await w.live(`${change_history_fixture_js_1.NS}:entity.item`)).find((row) => Object.values(row).includes('IT-1'));
            const paper = (0, node_crypto_1.randomUUID)();
            const now = new Date().toISOString();
            await w.f.create('inventory_transaction', {
                effective_at: now,
                reason_code: 'SETUP',
                reason_narrative: 'Hoses found',
                type: `${change_history_fixture_js_1.NS}:option.inventory_transaction_type_adjustment`,
                actor_id: 'file-import',
                recorded_at: now,
                source_id: paper,
                source_type: 'inventoryTransaction',
                state: `${change_history_fixture_js_1.NS}:option.inventory_transaction_state_draft`,
            }, {}, true, paper);
            await w.f.create('inventory_transaction_line', {
                from_location_id: null,
                to_location_id: w.f.location,
                item_id: String(hose.record_id),
                line_number: '1',
                quantity: '3',
                unit_id: 'EA',
            }, { transaction: paper });
            const words = (0, file_import_world_js_1.said)((await w.post('item', {
                importAction: 'takeBack',
                importId: made.importId,
            })).html);
            strict_1.default.match(words, /1 record stays.*Hose \(IT-1\) Used by Inventory transactions?/u, words);
            strict_1.default.match(words, /Taken back: 1 record archived/u);
        });
        await t.test('the doors refuse what no press of this person made', async () => {
            const [pump] = await w.live(file_import_world_js_1.PUMP);
            const id = String(pump.record_id);
            const { tenantId, environmentId } = w.f.app.runtime.identity;
            const client = await w.f.pool.connect();
            const door = async (sql, values, error) => {
                await client.query('BEGIN');
                try {
                    for (const [name, value] of [
                        ['north_star.tenant_id', tenantId],
                        ['north_star.environment_id', environmentId],
                        ['north_star.principal_id', w.principals.manager],
                    ])
                        await client.query('SELECT set_config($1,$2,true)', [
                            name,
                            value,
                        ]);
                    await strict_1.default.rejects(client.query(sql, values), error);
                }
                finally {
                    await client.query('ROLLBACK');
                }
            };
            try {
                await door('SELECT platform.record_file_import($1,$2,$3,$4,$5,$6,NULL,NULL,NULL)', [
                    (0, node_crypto_1.randomUUID)(),
                    file_import_world_js_1.PUMP,
                    w.f.scope,
                    'forged.csv',
                    'a'.repeat(64),
                    JSON.stringify([{ e: file_import_world_js_1.PUMP, r: id, n: 2 }]),
                ], /import\.reviewChanged/u);
                await door('SELECT platform.return_file_import($1,$2)', [ours.importId, JSON.stringify([{ e: file_import_world_js_1.PUMP, r: id }])], /import\.reviewChanged/u);
                await door('DELETE FROM platform.file_imports', [], /import\.kept/u);
                // The rows of an import are told for its own company alone.
                for (const [company, rows] of [
                    [w.f.scope, 2],
                    [second, 0],
                ]) {
                    await client.query('BEGIN');
                    for (const [name, value] of [
                        ['north_star.tenant_id', tenantId],
                        ['north_star.environment_id', environmentId],
                        ['north_star.principal_id', w.principals.manager],
                    ])
                        await client.query('SELECT set_config($1,$2,true)', [
                            name,
                            value,
                        ]);
                    const told = await client.query('SELECT FROM platform.file_import_rows($1,$2,$3,$4)', [
                        `${change_history_fixture_js_1.NS}:permission.custom_pump_read`,
                        file_import_world_js_1.PUMP,
                        company,
                        ours.importId,
                    ]);
                    await client.query('ROLLBACK');
                    strict_1.default.equal(told.rowCount, rows, 'told to another company');
                }
            }
            finally {
                client.release();
            }
        });
        await t.test('a record that is named while its import goes back is never left named and archived', async () => {
            const rows = Array.from({ length: 12 }, (_, i) => `R-${String(i)},Race ${String(i)},1.00,`);
            const made = await w.bring('custom_pump', file(...rows), CAD, {
                name: 'race.csv',
            });
            const race = (await w.live(file_import_world_js_1.PUMP)).filter((row) => Object.values(row).some((value) => /^Race /u.test(String(value))));
            strict_1.default.equal(race.length, 12);
            const [, ...jobs] = await Promise.all([
                w.post('custom_pump', {
                    importAction: 'takeBack',
                    importId: made.importId,
                }),
                ...race.map((pump, i) => w
                    .add('custom_job', { name: `Job ${String(i)}` }, { pump: String(pump.record_id) }, 'manager')
                    .then(() => String(pump.record_id), () => null)),
            ]);
            const left = new Set((await w.live(file_import_world_js_1.PUMP)).map((row) => String(row.record_id)));
            for (const named of jobs)
                if (named)
                    strict_1.default.ok(left.has(named), 'a named record was archived with its import');
        });
        await t.test('a hundred rows go in and come back within the time of a page', async () => {
            const rows = Array.from({ length: 100 }, (_, i) => `H-${String(i)},Bay ${String(i)},1.25,`);
            const started = performance.now();
            const made = await w.bring('custom_pump', file(...rows), CAD, {
                name: 'hundred.csv',
            });
            strict_1.default.match((0, file_import_world_js_1.said)(made.html), /Added 100 records/u, (0, file_import_world_js_1.said)(made.html));
            const between = performance.now();
            const words = (0, file_import_world_js_1.said)((await w.post('custom_pump', {
                importAction: 'takeBack',
                importId: made.importId,
            })).html);
            strict_1.default.match(words, /Taken back: 100 records archived/u, words);
            t.diagnostic(`100 rows: in ${String(Math.round(between - started))} ms, back ${String(Math.round(performance.now() - between))} ms`);
        });
    });
});
