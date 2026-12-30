"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-822 (estimate 150 s)
// IMPORT-FILE-1 (from AI-IMPORT-S1), over the signed-in staff ERP's own HTTPS
// pages: a column with no field becomes the Builder's ordinary added field,
// reviewed by another person and live before any row uses it; rows that repeat
// are asked about; a hostile file is refused quickly. The part itself is closed
// in the real sign-in, so the installed release brings it here.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const ns = 'northstar.app:';
/** The page's own words, one space between what separate elements say. */
const said = (html) => (0, visible_text_js_1.visibleText)((/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html).replaceAll('<', ' <'))
    .replace(/\s+/gu, ' ')
    .trim();
/** The company the page says its records go into. */
const companyOn = (html) => {
    const name = /data-import-company>Into <strong>([^<]+)</u.exec(html)?.[1];
    strict_1.default.ok(name, 'the page does not name the company');
    return name;
};
const depot = ns + 'entity.custom_depot';
const own = (name) => ns + 'field.custom_depot_' + name;
/** The installed app already has one owner-built, company-owned record type. */
function installed() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const applied = (0, index_js_1.applyCustomizationPatches)(base, [
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addRecordType',
            label: 'Depot',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Code', type: 'text', unique: 'company' },
                { label: 'Site name', type: 'text', required: true },
                {
                    label: 'Monthly fee',
                    type: 'money',
                    currency: { kind: 'fixed', code: 'CAD' },
                },
            ],
        }),
        // Nothing on it is unique: only the import itself keeps a row single.
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addRecordType',
            label: 'Yard',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Site name', type: 'text' }],
        }),
        ...[depot, ns + 'entity.custom_yard'].map((entity) => index_js_1.CustomizationPatchSchema.parse({
            kind: 'declareFileImport',
            entity,
            take: true,
        })),
        // A page of the company's own, which asks a currency and a total.
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'declareFileImport',
            entity: depot,
            take: true,
            title: 'Depot fees',
            columns: [own('code'), own('site_name'), own('monthly_fee')],
            totals: [own('monthly_fee')],
            mustTotal: 'yes',
        }),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    if (applied.status !== 'applied')
        throw new Error('fixture');
    const authored = {
        ...applied.authored,
        // The installed base, not a tenant's change to it.
        package: {
            ...applied.authored.package,
            provenance: 'firstParty',
        },
    };
    return {
        authored,
        compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, applied.permissionBindings),
    };
}
(0, node_test_1.default)('signed in: a missing column becomes a reviewed field, and then the file goes in once', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, handle, visit, tenantId, environmentId } = session;
        const listPath = (company) => '/?' +
            new URLSearchParams({
                surface: ns + 'surface.custom_depot_list',
                [ns + 'parameter.custom_depot_list_legal_entity_scope']: company,
            }).toString();
        const importPath = (company, type = 'depot') => '/?' +
            new URLSearchParams({
                importFile: ns + 'surface.custom_' + type + '_list',
                importCompany: company,
            }).toString();
        const post = (action, text, more = {}, company = f.company, type = 'depot') => visit(importPath(company, type), new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            importAction: action,
            artifact: Buffer.from(text).toString('base64'),
            fileName: 'depots.csv',
            'currency-3': 'CAD',
            ...more,
        }));
        // The release check's own probe rows are archived; none of ours is.
        const stored = async () => {
            const { rows } = await pool.query(`SELECT * FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', depot)}
            WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`, [tenantId, environmentId]);
            return rows.map((row) => ({
                company: String(row.legal_entity_id),
                code: row[(0, storage_js_1.physicalNameFor)('column', own('code'))],
                fee: row[(0, storage_js_1.physicalNameFor)('column', own('monthly_fee'))],
                gate: row[(0, storage_js_1.physicalNameFor)('column', own('gate_code'))],
            }));
        };
        const matching = (html) => Object.fromEntries([
            ...html.matchAll(/<select id="(column-\d+)"[^>]*>([\s\S]*?)<\/select>/gu),
        ].map(([, name, options]) => [
            name,
            /value="([^"]+)" selected/u.exec(options)?.[1] ?? 'ignore',
        ]));
        const file = 'Code,Site name,Monthly fee,Gate code\r\n' +
            'D-1,"Harbour, west","1,250.10",A-17\r\n' +
            'D-2,Hill top,900.20,B-02\r\n' +
            'D-3,Old mill,,\r\n' +
            'Total,,"2,150.30",\r\n';
        // The list offers it beside New, and opening it reads nothing new.
        const list = await visit(listPath(f.company));
        strict_1.default.equal(list.status, 200);
        strict_1.default.match(list.html, /Import from a file/u);
        strict_1.default.ok(list.html.includes(importPath(f.company).replaceAll('&', '&amp;')));
        strict_1.default.equal((await visit(importPath(f.company))).status, 200);
        // A page of its own, its real form with a real file: what it asks beside
        // the file arrives, and only that.
        const ownPage = [
            ...list.html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]*)</gu),
        ]
            .find(([, , words]) => words === 'Depot fees')?.[1]
            ?.replaceAll('&amp;', '&');
        strict_1.default.ok(ownPage, 'the page of its own is not on the list');
        const multipart = (fields) => {
            const edge = 'file-import-edge';
            const parts = Object.entries(fields).map(([name, value]) => `--${edge}\r\nContent-Disposition: form-data; name="${name}"${name === 'artifact' ? '; filename="fees.csv"\r\nContent-Type: text/csv' : ''}\r\n\r\n${value}\r\n`);
            return visit(ownPage, { toString: () => `${parts.join('')}--${edge}--\r\n` }, { 'content-type': `multipart/form-data; boundary=${edge}` });
        };
        const real = {
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            importAction: 'upload',
            [`currency:${own('monthly_fee')}`]: 'CAD',
            [`total:${own('monthly_fee')}`]: '1,600.00',
            artifact: 'Code,Site name,Monthly fee\r\nD-9,West quay,1500.00\r\n',
        };
        const uploaded = await multipart(real);
        strict_1.default.equal(uploaded.status, 200, said(uploaded.html));
        strict_1.default.match(said(uploaded.html), /add up to 1,500\.00 CAD, and the total you typed is 1,600\.00 CAD/u, said(uploaded.html));
        strict_1.default.equal((await multipart({ ...real, tenantId: 'x' })).status, 403);
        strict_1.default.equal((await multipart({ ...real, _csrf: 'x' })).status, 403);
        // Matching: three columns by name, one ordinary field proposed.
        const read = await post('upload', file);
        strict_1.default.equal(read.status, 200, said(read.html));
        strict_1.default.match(said(read.html), /Proposed: Gate code, text/u);
        const columns = matching(read.html);
        strict_1.default.deepEqual(columns, {
            'column-1': own('code'),
            'column-2': own('site_name'),
            'column-3': own('monthly_fee'),
            'column-4': 'ignore',
        });
        // The field: preview, draft and review; each is its own press, and
        // nothing is drafted by reading, matching or previewing.
        const drafts = async () => (await pool.query('SELECT FROM platform.customization_patches'))
            .rowCount;
        const gate = { fieldLabel: 'Gate code', fieldType: 'text' };
        const preview = await post('fieldPreview', file, gate);
        strict_1.default.equal(preview.status, 200, said(preview.html));
        strict_1.default.match(said(preview.html), /Add Gate code as optional text on Depot/u);
        strict_1.default.equal(await drafts(), 0, 'reading or previewing drafted a change');
        const token = (0, staff_preview_client_js_1.field)(preview.html, 'fieldToken');
        for (const [fields, status] of [
            [{ ...gate, fieldToken: '0'.repeat(64) }, 409],
            [{ ...gate, fieldLabel: 'Site secret', fieldToken: token }, 409],
            [{ ...gate, fieldType: 'number', fieldToken: token }, 409],
            [{ ...gate, fieldType: 'money', fieldToken: token }, 404],
        ])
            strict_1.default.equal((await post('fieldSave', file, fields)).status, status, 'another field was saved on this preview');
        strict_1.default.equal(await drafts(), 0, 'another field was saved on this preview');
        const saved = await post('fieldSave', file, {
            ...gate,
            fieldToken: token,
        });
        strict_1.default.equal(saved.status, 200, said(saved.html));
        strict_1.default.equal(await drafts(), 1);
        const before = await session.active();
        const has = (definition) => definition.fields.some((one) => one.fieldId === own('gate_code'));
        const reviewToken = (0, staff_preview_client_js_1.field)(saved.html, 'fieldToken');
        const sent = await post('fieldSubmit', file, {
            ...gate,
            fieldToken: reviewToken,
        });
        strict_1.default.equal(sent.status, 200, said(sent.html));
        strict_1.default.match(said(sent.html), /Sent for review/u);
        // Nobody approved it: the application and the matching are as before.
        strict_1.default.deepEqual(await review.activations(), []);
        strict_1.default.equal((await session.active()).release, before.release);
        strict_1.default.ok(!has((await session.active()).definition));
        strict_1.default.equal(matching((await post('match', file)).html)['column-4'], 'ignore', 'a field nobody approved was offered');
        const { rows } = await pool.query(`SELECT preparation_id AS preparation FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, reviewToken.split('.')[0]]);
        strict_1.default.equal(rows.length, 1, 'expected one prepared review');
        await review.approve(rows[0].preparation, session.actor.principalId);
        await review.activations();
        strict_1.default.ok(has((await session.active()).definition), 'the field is not live');
        // The same file again: its column finds the field that is now live.
        const again = await post('match', file);
        const mapped = matching(again.html);
        strict_1.default.equal(mapped['column-4'], own('gate_code'));
        // A check says what it would do and saves nothing.
        const bad = file.replace('900.20', '900.205').replace('Old mill', '');
        const refused = await post('check', bad, mapped);
        strict_1.default.equal(refused.status, 200);
        const words = said(refused.html);
        // Its total no longer adds up either: nothing of the file is offered.
        strict_1.default.match(words, /Nothing can be added yet/u, words);
        strict_1.default.match(words, /Row 5 is (?:a total|called a total)/u, words);
        strict_1.default.doesNotMatch(refused.html, /confirmToken/u);
        const checked = await post('check', file, mapped);
        const shown = said(checked.html);
        strict_1.default.match(shown, /Ready to add 3 records/u, shown);
        strict_1.default.match(shown, /Rows that are wrong 0/u);
        strict_1.default.match(shown, /row 5, total row/u);
        strict_1.default.match(shown, /2150\.30 CAD 2150\.30 CAD/u, shown);
        strict_1.default.deepEqual(await stored(), [], 'a check saved records');
        const confirmToken = (0, staff_preview_client_js_1.field)(checked.html, 'confirmToken');
        strict_1.default.ok(checked.html.includes('Add 3 records to ' + companyOn(checked.html)), 'Confirm does not name the company');
        // A small file with long runs of spaces is refused, and quickly.
        const hostile = performance.now();
        const long = await post('upload', 'Fee\n' + ('1' + ' '.repeat(8_000) + 'x\n').repeat(30));
        strict_1.default.equal(long.status, 200);
        strict_1.default.ok(performance.now() - hostile < 5_000, 'a small file took long');
        strict_1.default.match(said((await post('upload', 'Fee\n1' + ' '.repeat(9_000) + 'x\n')).html), /more than 8 KB/u);
        // Confirm adds exactly what was checked: another file, matching or
        // token changes nothing.
        for (const [text, more] of [
            [bad, {}],
            [file.replace('900.20', '800.20').replace('2,150', '2,050'), {}],
            [file, { 'column-4': 'ignore' }],
            [file, { confirmToken: '0'.repeat(64) }],
        ]) {
            const other = await post('confirm', text, {
                ...mapped,
                confirmToken,
                ...more,
            });
            strict_1.default.deepEqual(await stored(), [], 'an unchecked file was added');
            strict_1.default.equal(other.status, 409, said(other.html));
        }
        // Two presses at once, then one more: the rows are added once.
        const presses = await Promise.all([0, 1].map(() => post('confirm', file, { ...mapped, confirmToken })));
        const outcomes = presses.map((p) => said(p.html));
        const into = companyOn(checked.html);
        strict_1.default.ok(outcomes.some((o) => o.includes('Added 3 records to ' + into)), outcomes.join('\n'));
        // The other press says what the first one added, never "nothing".
        strict_1.default.ok(outcomes.some((o) => o.includes('Already added to ' + into + ': 3 records')), 'a double click was told nothing was added: ' + outcomes.join('\n'));
        const rowsNow = await stored();
        strict_1.default.deepEqual(rowsNow.sort((a, b) => (String(a.code) < String(b.code) ? -1 : 1)), [
            {
                company: f.company,
                code: 'D-1',
                fee: rowsNow[0].fee,
                gate: 'A-17',
            },
            {
                company: f.company,
                code: 'D-2',
                fee: rowsNow[1].fee,
                gate: 'B-02',
            },
            { company: f.company, code: 'D-3', fee: null, gate: null },
        ]);
        strict_1.default.deepEqual(rowsNow.slice(0, 2).map((r) => Number(r.fee)), [1250.1, 900.2]);
        const repeated = await post('confirm', file, { ...mapped, confirmToken });
        strict_1.default.equal(repeated.status, 409);
        strict_1.default.match(said(repeated.html), /Already added to .*: 3 records/u);
        const same = said((await post('check', file, mapped)).html);
        strict_1.default.match(same, /Nothing to add/u);
        strict_1.default.match(same, /not added again 3 \(rows 2, 3, 4\)/u, same);
        // Rows with nothing unique: two alike are two records, and the same
        // file, its columns turned round, adds neither again.
        const yards = async () => (await pool.query(`SELECT legal_entity_id AS company
               FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.custom_yard')}
              WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`, [tenantId, environmentId])).rows.map((row) => row.company);
        const add = async (text, choices, company = f.company, repeats) => {
            choices = { ...choices, ...(repeats ? { repeats } : {}) };
            const check = await post('check', text, choices, company, 'yard');
            const offer = /name="confirmToken" value="([a-f0-9]{64})"/u.exec(check.html)?.[1];
            return offer
                ? said((await post('confirm', text, { ...choices, confirmToken: offer }, company, 'yard')).html)
                : said(check.html);
        };
        const plain = {
            'column-1': ns + 'field.custom_yard_site_name',
            'column-2': 'ignore',
        };
        const twice = 'Site name,Note\nLay-by,x\nLay-by,x\n';
        const question = await add(twice, plain);
        strict_1.default.deepEqual(await yards(), [], 'a repeated row was added unasked');
        strict_1.default.match(question, /rows 2, 3\. Are they separate records/u);
        const single = await post('check', twice, { ...plain, repeats: 'one' }, f.company, 'yard');
        strict_1.default.match(said(single.html), /Ready to add 1 record /u);
        strict_1.default.match(said(single.html), /row 3, the same as row 2/u);
        strict_1.default.match(await add(twice, plain, f.company, 'each'), /Added 2 records/u);
        // Even when asked for each of them again.
        const turned = await add('Note,Site name\nx,Lay-by\nx,Lay-by\n', {
            'column-1': 'ignore',
            'column-2': ns + 'field.custom_yard_site_name',
        }, f.company, 'each');
        strict_1.default.equal((await yards()).length, 2, 'a row was added twice');
        strict_1.default.match(turned, /Nothing to add/u);
        // A record that a person archived still stands for its row: the file does
        // not bring a second one in its place, and the row is named.
        await pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.custom_yard')}
            SET archived_at=clock_timestamp()
          WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`, [tenantId, environmentId]);
        const archived = await add('Site name,Note\nLay-by,x\nLay-by,x\n', plain);
        strict_1.default.deepEqual(await yards(), [], 'an archived row was added again');
        strict_1.default.match(archived, /Rows that are wrong 2/u, archived);
        strict_1.default.equal(archived.match(/is archived, and not because/gu)?.length, 2);
        const size = await pool.query("SELECT (pg_database_size('postgres')/1048576)::text AS mb");
        t.diagnostic('database MB: ' + size.rows[0].mb);
    }, { drafts: true, initial: installed() });
});
