"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-821 (estimate 120 s)
/**
 * IMPORT-BOOKS-1: rows that replace, where money could go wrong in silence:
 * two people with one list, a value changed between the check and the yes, a
 * person who may add but not edit, two records of one key, another company.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const mooring_rows_js_1 = require("../helpers/mooring-rows.js");
(0, node_test_1.default)('a row that replaces: once, by right, in one company, as it was read', async (t) => {
    await (0, file_import_world_js_1.withShop)(async (w) => {
        const second = await w.secondCompany();
        const { paste, keep, rows, sum, pageOf } = (0, mooring_rows_js_1.rowsOf)(w);
        const may = (html) => (0, file_import_world_js_1.hidden)(html, 'confirmToken') !== undefined;
        const add = (berth, month, fee) => w.f.invoke(`${mooring_rows_js_1.LIST}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: w.f.scope,
            values: {
                [(0, mooring_rows_js_1.field)('berth')]: berth,
                [(0, mooring_rows_js_1.field)('month')]: month,
                [(0, mooring_rows_js_1.field)('fee')]: fee,
            },
            relations: {},
        }, (0, node_crypto_1.randomUUID)(), 'manager');
        await t.test('two presses of two checks add a list once', async () => {
            const list = 'A-1\t2027-01\t2000.00\nA-1\t2027-02\t2000.00';
            const checks = [await paste(list), await paste(list)];
            const done = await Promise.all(checks.map(({ html }) => keep(html)));
            strict_1.default.equal(done.filter(({ html }) => /Added 2 records/u.test((0, file_import_world_js_1.said)(html))).length, 1, done.map(({ html }) => (0, file_import_world_js_1.said)(html).slice(0, 300)).join('\n'));
            strict_1.default.equal(await sum(), 4_000);
        });
        await t.test('a value changed since the check is not replaced', async () => {
            const old = await paste('A-1\t2027-01\t2100.00');
            const other = await paste('A-1\t2027-01\t2500.00');
            strict_1.default.match((0, file_import_world_js_1.said)((await keep(other.html)).html), /Changed 1 record/u);
            const late = await keep(old.html);
            strict_1.default.equal(late.status, 409, (0, file_import_world_js_1.said)(late.html));
            strict_1.default.equal(await sum(), 4_500, 'another person’s amount was lost');
        });
        await t.test('who may add but not edit replaces nothing', async () => {
            const buyer = await (0, item_cost_people_js_1.rolesOf)(w.f.pool, w.f.app.runtime.identity, w.principals.buyer);
            await buyer({ company: w.f.scope, without: [`${mooring_rows_js_1.LIST}_update`] });
            const at = { actor: 'buyer' };
            const list = 'A-1\t2027-01\t1.00\nA-1\t2027-03\t2000.00';
            const check = await paste(list, {}, at);
            strict_1.default.equal(check.status, 200, (0, file_import_world_js_1.said)(check.html));
            strict_1.default.doesNotMatch(check.html, /data-import-changes/u);
            if (may(check.html))
                await keep(check.html, at);
            strict_1.default.equal((await rows()).find(({ month }) => month === '2027-01')?.fee, 2_500);
        });
        await t.test('where two records fit, none is chosen', async () => {
            for (const fee of ['10', '20'])
                strict_1.default.equal((await add('B-7', '2027-05-01', fee)).outcome, 'succeeded');
            const before = await sum();
            const check = await paste('b-7\t2027-05\t99.00');
            strict_1.default.match((0, file_import_world_js_1.said)(check.html), /2 records have this Place and Month/u);
            strict_1.default.equal(may(check.html), false);
            strict_1.default.equal(await sum(), before);
        });
        await t.test('the same berth of another company is another', async () => {
            const before = await sum();
            const at = { company: second };
            const check = await paste('A-1\t2027-01\t7.00', {}, at);
            strict_1.default.doesNotMatch(check.html, /data-import-changes|2,500/u);
            const done = await keep(check.html, at);
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Added 1 record/u, (0, file_import_world_js_1.said)(done.html));
            strict_1.default.equal(await sum(), before + 7);
            strict_1.default.equal((await w.live(mooring_rows_js_1.MOORING)).length > 0, true);
        });
        await t.test('a row whose record got another name is not made twice', async () => {
            const list = 'C-1\t2027-01\t700.00\nC-2\t2027-01\t30.00';
            const before = await sum();
            const first = await keep((await paste(list)).html);
            strict_1.default.match((0, file_import_world_js_1.said)(first.html), /Added 2 records/u, (0, file_import_world_js_1.said)(first.html));
            const column = (0, storage_js_1.physicalNameFor)('column', (0, mooring_rows_js_1.field)('berth'));
            const made = (await w.live(mooring_rows_js_1.MOORING)).find((row) => row[column] === 'C-1');
            const recordId = String(made.record_id);
            const edited = await w.f.invoke(`${mooring_rows_js_1.LIST}_update`, {
                recordId,
                expectedRevision: Number(made.revision),
                patch: { [(0, mooring_rows_js_1.field)('berth')]: 'C-1 North' },
            }, (0, node_crypto_1.randomUUID)(), 'manager');
            strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
            const again = await paste(list);
            const words = (0, file_import_world_js_1.said)(again.html);
            if (may(again.html))
                await keep(again.html);
            strict_1.default.equal(await sum(), before + 730, 'the same row came in twice');
            strict_1.default.match(words, /This row was brought in before\. Its record is there as “.*”, and somebody changed its Place and Month since/u);
            strict_1.default.match(words, /not added again 1 \(rows 3\)/u, words);
        });
        const count = async () => (await w.live(mooring_rows_js_1.HAUL)).length;
        const HAULS = 'Hauls with their fees';
        const FEES = `total:${(0, mooring_rows_js_1.haul)('fee')}`;
        const CODE = { [`currency:${(0, mooring_rows_js_1.haul)('fee')}`]: 'CAD' };
        await t.test('each row makes its record and moves it on', async () => {
            const stage = async () => (await w.f.pool.query(`SELECT DISTINCT to_state AS s FROM platform.record_creation_occurrences WHERE kind='transitioned' AND record_type=$1`, [mooring_rows_js_1.HAUL])).rows.map(({ s }) => s.split('_').at(-1));
            // Without what makes two rows the same, a row goes by its own content.
            const plain = await pageOf('custom_haul', 'Hauls of the week');
            const list = 'Name,Fee\nSlow boat,\nOld tug,';
            const read = await plain.upload(list);
            const checked = await plain.post({
                importAction: 'check',
                artifact: Buffer.from(list).toString('base64'),
                fileName: 'rows.csv',
                'column-1': (0, mooring_rows_js_1.haul)('name'),
                'column-2': 'ignore',
            });
            strict_1.default.equal(read.status, 200, (0, file_import_world_js_1.said)(read.html));
            strict_1.default.match((0, file_import_world_js_1.said)(checked.html), /Ready to add 2 records/u, (0, file_import_world_js_1.said)(checked.html));
            strict_1.default.equal(await count(), 0, 'a check saved rows');
            const done = await plain.keep(checked.html);
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Added 2 records/u, (0, file_import_world_js_1.said)(done.html));
            strict_1.default.deepEqual(await stage(), ['released']);
            const twice = await plain.keep(checked.html);
            strict_1.default.match((0, file_import_world_js_1.said)(twice.html), /Already added/u, (0, file_import_world_js_1.said)(twice.html));
            strict_1.default.equal(await count(), 2);
        });
        await t.test('a real file, with its currency and its total', async () => {
            const page = await pageOf('custom_haul', HAULS);
            const list = 'Name,Fee\nNew tug,1200.00\nBarge,300.00';
            const wrong = await page.upload(list, { ...CODE, [FEES]: '1,600.00' });
            strict_1.default.equal(wrong.status, 200, (0, file_import_world_js_1.said)(wrong.html));
            strict_1.default.match((0, file_import_world_js_1.said)(wrong.html), /100\.00 CAD is missing/u);
            const good = await page.upload(list, { ...CODE, [FEES]: '1,500.00' });
            strict_1.default.match((0, file_import_world_js_1.said)(good.html), /The rows add up to 1,500\.00 CAD/u, (0, file_import_world_js_1.said)(good.html));
            const done = await page.keep(good.html);
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Added 2 records/u, (0, file_import_world_js_1.said)(done.html));
            strict_1.default.equal(await count(), 4);
            const again = await page.upload(list, { ...CODE, [FEES]: '1,500.00' });
            strict_1.default.match((0, file_import_world_js_1.said)(again.html), /Nothing to add/u, (0, file_import_world_js_1.said)(again.html));
            // What the page does not ask is no part of its form.
            const body = new FormData();
            body.append('importAction', 'upload');
            body.append('artifact', new File([list], 'rows.csv'));
            body.append('confirmToken', '0'.repeat(64));
            const odd = await fetch(w.f.app.baseUrl + w.importPath('custom_haul'), {
                method: 'POST',
                headers: {
                    cookie: 'northstar-demo-actor=manager',
                    'sec-fetch-site': 'same-origin',
                },
                body,
            });
            strict_1.default.equal(odd.status, 400);
        });
        await t.test('a typed total without its column saves nothing', async () => {
            const page = await pageOf('custom_haul', HAULS);
            const before = await count();
            const list = 'Name,Amout\nFerry,24000.00\nPilot,1.00';
            const read = await page.upload(list, { ...CODE, [FEES]: '24,000.00' });
            const checked = await page.post({
                importAction: 'check',
                artifact: Buffer.from(list).toString('base64'),
                fileName: 'rows.csv',
                'column-1': (0, mooring_rows_js_1.haul)('name'),
                'column-2': 'ignore',
                [FEES]: '24,000.00',
            });
            for (const { html } of [read, checked]) {
                if (may(html))
                    await page.keep(html);
                strict_1.default.equal(await count(), before, 'saved without its total');
            }
            strict_1.default.match((0, file_import_world_js_1.said)(checked.html), /You typed the total of “Fee”, and no column goes to it/u, (0, file_import_world_js_1.said)(checked.html));
        });
        await t.test('taking a list back shows no value the role does not see', async () => {
            const page = await pageOf('custom_locker', 'Import from a file');
            const bring = async (key, fee) => {
                const list = `Name,Key,Fee\nLocker 1,${key},${fee}`;
                const checked = await page.post({
                    importAction: 'check',
                    artifact: Buffer.from(list).toString('base64'),
                    fileName: 'lockers.csv',
                    'column-1': (0, mooring_rows_js_1.locker)('name'),
                    'column-2': (0, mooring_rows_js_1.locker)('key'),
                    'column-3': (0, mooring_rows_js_1.locker)('fee'),
                    'currency-3': 'CAD',
                });
                const done = await page.keep(checked.html);
                strict_1.default.equal(done.status, 200, (0, file_import_world_js_1.said)(done.html));
                return done.html;
            };
            await bring('K-1', '2000.00');
            const changed = await bring('K-2', '2100.00');
            strict_1.default.match((0, file_import_world_js_1.said)(changed), /Changed 1 record/u, (0, file_import_world_js_1.said)(changed));
            const importId = /name="importId" value="([^"]+)"/u.exec(changed)[1];
            const buyer = await (0, item_cost_people_js_1.rolesOf)(w.f.pool, w.f.app.runtime.identity, w.principals.buyer);
            await buyer({ company: null, without: [] });
            const back = async (actor) => (0, file_import_world_js_1.said)((await w.post('custom_locker', { importAction: 'takeBack', importId }, actor)).html);
            strict_1.default.match(await back(), /Before that stood on it: Key: K-1; Fee: 2,000\.00\. It is/u);
            await w.f.pool.query(`UPDATE platform.current_policy_roles r
              SET role_key='staff-business:'||$2||':'||r.role_id::text
             FROM platform.current_policy_memberships m
            WHERE (m.tenant_id,m.environment_id,m.role_id)=(r.tenant_id,r.environment_id,r.role_id)
              AND m.principal_id=$1 AND m.revoked_at IS NULL`, [w.principals.buyer, mooring_rows_js_1.CLERK]);
            const clerk = await back('buyer');
            strict_1.default.doesNotMatch(clerk, /2,000|Fee/u, 'a hidden value was told');
            strict_1.default.match(clerk, /Before that stood on it: Key: K-1; something you may not see\. It is/u, clerk);
            strict_1.default.equal((await w.live(mooring_rows_js_1.LOCKER)).length, 1);
        });
    }, (0, mooring_rows_js_1.harbour)());
});
