"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-821 (estimate 120 s)
/**
 * IMPORT-FILE-1: a list of records from a file, on PostgreSQL over the page's
 * own forms. Twelve pumps of which two are wrong: ten are saved, two come back
 * as a file, and nothing is ever added twice; an import is taken back in one
 * press, and what is used stays.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const published_photo_js_1 = require("../helpers/published-photo.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const HEAD = 'Code,Name,Bought on,Price,Supplier\n';
/** Row 7 of the twelve has no name; row 11 a date that is none. */
const TWELVE = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    return [
        `P-${String(n)}`,
        n === 7 ? '' : `Pump ${String(n)}`,
        n === 11 ? '2026-02-31' : `2026-01-${String(n).padStart(2, '0')}`,
        `${String(n * 10)}.50`,
        n === 1 ? 'Harbour Supply' : '',
    ].join(',');
});
const twelve = HEAD + TWELVE.join('\n') + '\n';
const CAD = { 'currency-4': 'CAD' };
const customer = { [`kind:${change_history_fixture_js_1.NS}:option.customer`]: 'yes' };
const supplier = { [`kind:${change_history_fixture_js_1.NS}:option.supplier`]: 'yes' };
(0, node_test_1.default)('a file of records: good rows, wrong rows, links, money, and the way back', async (t) => {
    await (0, file_import_world_js_1.withShop)(async (w) => {
        const pumps = async () => (await w.live(file_import_world_js_1.PUMP)).map((row) => ({
            id: String(row.record_id),
            code: String(row[(0, storage_js_1.physicalNameFor)('column', (0, file_import_world_js_1.pumpField)('code'))]),
            price: row[(0, storage_js_1.physicalNameFor)('column', (0, file_import_world_js_1.pumpField)('price'))],
            supplier: row[(0, storage_js_1.physicalNameFor)('column', file_import_world_js_1.SUPPLIER + '/target-record-id')],
        }));
        const posted = async () => (await w.f.pool.query('SELECT FROM platform.ledger_entries')).rows.length;
        const before = await posted();
        const codes = async () => (await pumps()).map(({ code }) => code).sort();
        await t.test('only a list whose design says so takes a file', async () => {
            const list = (name) => w.get(w.listPath(name));
            strict_1.default.match((await list('custom_pump')).html, /Import from a file/u);
            const jobs = await list('custom_job');
            strict_1.default.match(jobs.html, />New</u);
            strict_1.default.doesNotMatch(jobs.html, /Import from a file/u);
            strict_1.default.equal((await w.get(w.importPath('custom_job'))).status, 404);
            strict_1.default.equal((await w.get(w.importPath('custom_pump'))).status, 200);
        });
        await t.test('suppliers from a file are suppliers', async () => {
            const file = 'Party number,Party name\nS-1,Harbour Supply\nS-2,Twin Parts\nS-3,Twin Parts\n';
            const unsaid = await w.press('party', 'check', file);
            strict_1.default.match((0, file_import_world_js_1.said)(unsaid.html), /Say what the records of this file are/u);
            const done = await w.bring('party', file, supplier, {
                name: 'suppliers.csv',
            });
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Added 3 records/u);
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /For all companies/u);
            const { rows } = await w.f.pool.query(`SELECT count(*)::int AS n FROM platform.file_import_records WHERE entity_id=$1`, [`${change_history_fixture_js_1.NS}:entity.party_role`]);
            strict_1.default.equal(rows[0].n, 3);
        });
        await t.test('the two wrong rows are named, and the ten good ones saved', async () => {
            const unsaid = (0, file_import_world_js_1.said)((await w.press('custom_pump', 'check', twelve)).html);
            strict_1.default.match(unsaid, /Say in which currency the amounts of "Price" are/u);
            const other = (0, file_import_world_js_1.said)((await w.press('custom_pump', 'check', twelve, {
                'currency-4': 'USD',
            })).html);
            strict_1.default.match(other, /are in USD, and Price is in CAD/u);
            strict_1.default.doesNotMatch(other, /Save the/u);
            const check = await w.press('custom_pump', 'check', twelve, CAD);
            const words = (0, file_import_world_js_1.said)(check.html);
            strict_1.default.match(words, /10 of 12 rows are good/u, words);
            strict_1.default.match(words, /8 Name This value is required/u, words);
            strict_1.default.match(words, /12 Bought on "2026-02-31" is not a date/u, words);
            strict_1.default.match(words, /Save the 10 good rows/u);
            // 10.50 to 120.50, without the 70.50 and 110.50 of the wrong rows.
            strict_1.default.match(words, /605\.00 CAD 605\.00 CAD/u, words);
            strict_1.default.deepEqual(await codes(), [], 'a check saved records');
            const done = await w.bring('custom_pump', twelve, CAD);
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Added 10 records/u, (0, file_import_world_js_1.said)(done.html));
            strict_1.default.equal((await codes()).length, 10);
            strict_1.default.ok(!(await codes()).includes('P-7'));
            const one = (await pumps()).find(({ code }) => code === 'P-1');
            strict_1.default.equal(Number(one.price), 10.5);
            strict_1.default.ok(one.supplier, 'the supplier was not linked');
            const back = w.givenBack(done.html);
            strict_1.default.equal(back.name, 'pumps - to correct.csv');
            strict_1.default.match(back.text, /"P-7","","2026-01-07".*"Name: This value is required\."/u);
            strict_1.default.match(back.text, /"P-11".*is not a date/u);
            strict_1.default.equal(back.text.trim().split('\r\n').length, 3);
            // The same file again adds nothing, and gives the two back again.
            const again = (0, file_import_world_js_1.said)((await w.press('custom_pump', 'check', twelve, CAD)).html);
            strict_1.default.match(again, /Nothing to add/u);
            strict_1.default.match(again, /not added again 10/u);
            // The two, corrected in the file that was given back, then the first
            // file corrected the same way: they are the same two rows.
            const corrected = back.text
                .replace('"P-7",""', '"P-7","Pump 7"')
                .replace('2026-02-31', '2026-01-11');
            const two = await w.bring('custom_pump', corrected, CAD, {
                name: back.name,
            });
            strict_1.default.match((0, file_import_world_js_1.said)(two.html), /Added 2 records/u);
            const whole = twelve
                .replace('P-7,,', 'P-7,Pump 7,')
                .replace('2026-02-31', '2026-01-11');
            const last = (0, file_import_world_js_1.said)((await w.press('custom_pump', 'check', whole, CAD)).html);
            strict_1.default.match(last, /Nothing to add/u);
            strict_1.default.match(last, /not added again 12/u, last);
            strict_1.default.equal((await codes()).length, 12);
            strict_1.default.equal(await posted(), before, 'a file posted something');
        });
        await t.test('a link is one record of that name, or the row says which', async () => {
            const read = (0, file_import_world_js_1.said)((await w.press('custom_pump', 'check', HEAD +
                'L-1,A,,,Harbour Supply\nL-2,B,,,Nobody Ltd\nL-3,C,,,Twin Parts\nL-4,D,,,s-2\n', CAD)).html);
            strict_1.default.match(read, /3 Supplier No Supplier called "Nobody Ltd"/u, read);
            strict_1.default.match(read, /4 Supplier More than one Supplier is called "Twin Parts": Twin Parts \(S-2\), Twin Parts \(S-3\)|Twin Parts \(S-3\), Twin Parts \(S-2\)/u, read);
            strict_1.default.match(read, /Save the 2 good rows/u, read);
        });
        await t.test('another currency anywhere in the file is refused', async () => {
            const check = async (text) => (0, file_import_world_js_1.said)((await w.press('custom_pump', 'check', text, {
                'column-3': (0, file_import_world_js_1.pumpField)('price'),
                'currency-3': 'CAD',
            })).html);
            const total = await check('Code,Name,price_usd\nU-1,A,1.00\n');
            strict_1.default.match(total, /the heading names USD/u, total);
            const label = await check('Code,Name,Price\nU-1,A,100.00\nU-2,B,200.00\nTotal USD,,300.00\n');
            strict_1.default.match(label, /a total in USD/u, label);
            const devise = await check('Code,Name,Price,Devise\nU-1,A,100.00,usd\nU-2,B,200.00,cad\n');
            strict_1.default.match(devise, /2 Price The file says USD here/u, devise);
            strict_1.default.match(devise, /Save the 1 good row/u, devise);
        });
        await t.test('the page of a record names its file, the person and the day', async () => {
            const [pump] = await pumps();
            const list = await w.get(w.listPath('custom_pump'));
            const href = new RegExp(`href="([^"]*${pump.id}[^"]*)"`, 'u').exec(list.html)?.[1];
            strict_1.default.ok(href, (0, file_import_world_js_1.said)(list.html));
            const page = (0, file_import_world_js_1.said)((await w.get(href.replaceAll('&amp;', '&'))).html);
            strict_1.default.match(page, new RegExp(`Brought in from a file From “pumps.*\\.csv”, row \\d+, by ${change_history_world_js_1.PEOPLE.manager}`, 'u'), page);
        });
        await t.test('taking it back archives what nothing uses and names what stays', async () => {
            const used = (await pumps()).find(({ code }) => code === 'P-3');
            await w.add('custom_job', { name: 'Repair of the yard' }, { pump: used.id }, 'manager');
            // A file on a record is use too, though nothing links to it.
            const filed = (await pumps()).find(({ code }) => code === 'P-5');
            await (0, published_photo_js_1.publishedPhoto)(w.f, 'custom_pump', filed.id);
            const page = await w.get(w.importPath('custom_pump'));
            const rows = [
                ...page.html.matchAll(/<tr data-import-id="([^"]+)">([\s\S]*?)<\/tr>/gu),
            ];
            strict_1.default.equal(rows.length, 2);
            const ten = rows.find(([, , row]) => row.includes('>pumps.csv<'))[1];
            const press = await w.post('custom_pump', {
                importAction: 'takeBack',
                importId: ten,
            });
            const words = (0, file_import_world_js_1.said)(press.html);
            strict_1.default.match(words, /Taken back: 8 records archived/u, words);
            strict_1.default.match(words, /2 records stay.*4 P-3 Used by Job: Repair of the yard\. 6 P-5 A file or a paper was added to it/u, words);
            // Exactly that import: the two of the other file stay.
            strict_1.default.deepEqual(await codes(), ['P-11', 'P-3', 'P-5', 'P-7']);
            const twice = (0, file_import_world_js_1.said)((await w.post('custom_pump', {
                importAction: 'takeBack',
                importId: ten,
            })).html);
            strict_1.default.match(twice, /Taken back: 0 records archived/u, twice);
            strict_1.default.match(twice, /8 records had been archived before/u, twice);
            // The rows that went may come again; the ones that are there do not.
            const again = await w.press('custom_pump', 'check', twelve, CAD);
            strict_1.default.match((0, file_import_world_js_1.said)(again.html), /Save the 8 good rows/u, (0, file_import_world_js_1.said)(again.html));
            const anew = await w.bring('custom_pump', twelve, CAD);
            strict_1.default.match((0, file_import_world_js_1.said)(anew.html), /Added 8 records/u);
            strict_1.default.equal((await codes()).length, 12);
            const third = (0, file_import_world_js_1.said)((await w.press('custom_pump', 'check', twelve, CAD)).html);
            strict_1.default.match(third, /Nothing to add/u, third);
        });
        await t.test('two presses of one Confirm add the rows once', async () => {
            const file = HEAD + 'D-1,Twice,2026-01-01,5.00,\n';
            const check = await w.press('custom_pump', 'check', file, CAD);
            const token = /name="confirmToken" value="([^"]+)"/u.exec(check.html)[1];
            const both = await Promise.all([0, 1].map(() => w.press('custom_pump', 'confirm', file, {
                ...CAD,
                confirmToken: token,
            })));
            const words = both.map(({ html }) => (0, file_import_world_js_1.said)(html));
            strict_1.default.ok(words.some((one) => /Added 1 record/u.test(one)), words.join('\n'));
            strict_1.default.ok(words.some((one) => /Already added/u.test(one)), words.join('\n'));
            strict_1.default.equal((await codes()).filter((code) => code === 'D-1').length, 1);
        });
        await t.test('a customer goes with the role the file gave them', async () => {
            const file = 'Party number,Party name\nC-1,Elm Yard\nC-2,Maple Farm\n';
            const done = await w.bring('party', file, customer, {
                name: 'customers.csv',
            });
            const elm = (await w.live(file_import_world_js_1.PARTY)).find((row) => Object.values(row).includes('Elm Yard'));
            const address = await w.f.invoke('party_address_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: Object.fromEntries(Object.entries({
                    label: 'Yard',
                    recipient: 'Elm Yard',
                    street: '1 Example Road',
                    city: 'Calgary',
                    region: 'AB',
                    postal_code: 'T2P 0A1',
                    country: 'Canada',
                }).map(([name, value]) => [
                    `${change_history_fixture_js_1.NS}:field.party_address_${name}`,
                    value,
                ])),
                relations: {
                    [`${change_history_fixture_js_1.NS}:relation.party_address_party`]: String(elm.record_id),
                },
            });
            strict_1.default.equal(address.outcome, 'succeeded');
            const words = (0, file_import_world_js_1.said)((await w.post('party', {
                importAction: 'takeBack',
                importId: done.importId,
            })).html);
            strict_1.default.match(words, /Taken back: 1 record archived/u, words);
            strict_1.default.match(words, /Elm Yard.*Lines or addresses were added to it/u, words);
            const { rows } = await w.f.pool.query('SELECT count(*)::int AS n FROM platform.file_import_returns WHERE entity_id = ANY($1)', [[file_import_world_js_1.PARTY, `${change_history_fixture_js_1.NS}:entity.party_role`]]);
            strict_1.default.equal(rows[0].n, 2, 'the role stayed without its customer');
        });
    });
});
