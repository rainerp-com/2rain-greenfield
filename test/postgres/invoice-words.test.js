"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-511 (estimate 220 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL: an invoice drafted from an order says WHAT is
 * billed, and a person may correct those words. The button is the one the
 * Customize form drafts (test/helpers/invoice-words-fixture.ts).
 *
 * - clicked in a browser: an order of two products, Bill lines, the words are
 *   on the draft; one is corrected; the button is pressed again and keeps it;
 *   Issue; the issued invoice and its PDF say the corrected words;
 * - an amount changed by hand is refused at Issue, in a sentence that names
 *   the line and the way out, and following it works;
 * - typed words survive a line drafted again while the button would still say
 *   the same, and never stay beside other goods; a dropped text is quoted;
 * - a button drafted before words existed writes none, as before;
 * - a name the person pressing may not read is left out, and said;
 * - one person corrects words while another issues: never an issue of a line
 *   nobody reviewed, and never a lost correction that was said to be saved.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const invoice_words_fixture_js_1 = require("../helpers/invoice-words-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const table = (local) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', (0, invoice_words_fixture_js_1.entity)(local));
const column = (local) => (0, storage_js_1.physicalNameFor)('column', (0, invoice_words_fixture_js_1.field)(local));
const parent = (0, storage_js_1.physicalNameFor)('column', `${(0, invoice_words_fixture_js_1.relation)('invoice_lines_parent')}/target-record-id`);
const notKept = (...words) => `Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: ${words.map((x) => `“${x}”`).join(', ')}. Read the new words, and type yours again if they still fit.`;
async function openWorld(pool, app, database) {
    const world = (0, agent_world_js_1.worldOver)(app.runtime, database);
    const scope = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => [view.tenantId, view.environmentId, agent_world_js_1.COMPANY]);
    await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
    await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
    for (const [code, role] of [
        ['1200', 'receivable'],
        ['4000', 'revenue'],
    ])
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, `northstar.ledger:role.${role}`]);
    const day = (await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone])).rows[0].day;
    const shared = async (local, values) => {
        const made = await world.invoke(`custom_${local}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: {},
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, invoice_words_fixture_js_1.field)(`${local}_${k}`), v])),
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return made.readBack.recordId;
    };
    const client = await shared('client', { name: 'Acme' });
    const chair = await shared('product', { name: 'Blue chair', code: 'CH-1' });
    const table1 = await shared('product', { name: 'Oak table', code: 'TB-2' });
    const revisionOf = async (local, recordId) => Number((await pool.query(`SELECT revision::text AS r FROM ${table(local)} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], recordId])).rows[0].r);
    const update = async (local, recordId, patch) => {
        const result = await world.invoke(`custom_${local}_update`, {
            recordId,
            expectedRevision: await revisionOf(local, recordId),
            patch: Object.fromEntries(Object.entries(patch).map(([k, v]) => [(0, invoice_words_fixture_js_1.field)(`${local}_${k}`), v])),
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    const order = async (name, lines, local = 'order') => {
        const head = await world.create(`custom_${local}`, { name, currency: 'CAD' }, { client });
        const ids = [];
        for (const [k, { product, ...values }] of lines.entries())
            ids.push((await world.create(`custom_${local}_lines`, { line_number: String(k + 1), quantity: '1', ...values }, { parent: head.recordId, ...(product && { product }) })).recordId);
        return { id: head.recordId, lines: ids, local };
    };
    const press = async (from) => {
        const result = await world.invoke(`custom_${from.local}_invoice_generate`, {
            recordId: from.id,
            expectedRevision: await revisionOf(from.local, from.id),
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.capabilityResult;
    };
    const lines = async (invoice) => (await pool.query(`SELECT record_id::text AS id, revision::int AS revision, ${column('invoice_lines_item')} AS item,
                trim_scale(${column('invoice_lines_amount')})::text AS amount
           FROM ${table('invoice_lines')}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${parent}=$3 AND archived_at IS NULL
          ORDER BY ${column('invoice_lines_amount')}`, [scope[0], scope[1], invoice])).rows;
    const said = async (invoice) => (await lines(invoice)).map((line) => [line.item, line.amount]);
    /** What Issue is confirmed with, as the person reviewed it. */
    const reviewed = async (invoice, total) => ({
        recordId: invoice,
        expectedRevision: await revisionOf('invoice', invoice),
        arguments: {
            total,
            postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, 'custom_invoice_action_issue', invoice)).postingDigest,
            lineSetDigest: (0, index_js_1.openItemLineSetDigest)((await lines(invoice)).map((l) => ({
                recordId: l.id,
                revision: l.revision,
            }))),
        },
    });
    const issueAs = (input) => world.invoke('custom_invoice_action_issue', input).then((result) => result.outcome, (error) => {
        const { message } = error;
        return `${message} · ${(0, plain_refusals_js_1.plainRefusalSentence)(error) ?? 'no sentence'}`;
    });
    const issue = async (invoice, total) => {
        await update('invoice', invoice, { document_date: day });
        return issueAs(await reviewed(invoice, total));
    };
    const nameOf = async (invoice) => (await pool.query(`SELECT ${column('invoice_name')} AS name FROM ${table('invoice')} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], invoice])).rows[0].name;
    /** Take these rights from everybody; the answer gives them back. */
    const withhold = async (...permissions) => {
        const { rows } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
        WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=ANY($3) AND revoked_at IS NULL
        RETURNING role_id::text AS role, permission_id AS permission`, [scope[0], scope[1], permissions]);
        strict_1.default.deepEqual([...new Set(rows.map((row) => row.permission))].sort(), [...permissions].sort());
        return async () => {
            await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
          WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=ANY($3) AND role_id::text=ANY($4)`, [scope[0], scope[1], permissions, rows.map((row) => row.role)]);
        };
    };
    return {
        world,
        scope,
        nameOf,
        withhold,
        shared,
        chair,
        table1,
        client,
        day,
        order,
        press,
        lines,
        said,
        update,
        issue,
        issueAs,
        reviewed,
        revisionOf,
    };
}
async function inBrowser(baseUrl, visit) {
    const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {});
    try {
        const context = await browser.newContext({
            viewport: { width: 1280, height: 900 },
        });
        await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
        ]);
        context.setDefaultTimeout(20_000);
        await visit(await context.newPage());
    }
    finally {
        await browser.close();
    }
}
(0, node_test_1.default)('an invoice drafted from an order says what is billed, and only its words may be corrected', { timeout: 900_000 }, async (t) => {
    const compiledApplication = (0, invoice_words_fixture_js_1.invoiceWordsApplication)();
    await (0, postgres_js_1.withEphemeralPostgres)('invoice-words', async ({ connection, pool }) => {
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication,
            databaseUrl,
            tenantSlug: 'invoice-words',
            port: 0,
            documentDemoScanner: true,
        });
        try {
            const w = await openWorld(pool, app, String(connection.database));
            const list = (local) => `${app.baseUrl}/?surface=${encodeURIComponent((0, invoice_words_fixture_js_1.id)('surface', `custom_${local}_list`))}`;
            const page = (local, recordId) => `${app.baseUrl}/?${new URLSearchParams({
                surface: (0, invoice_words_fixture_js_1.id)('surface', `custom_${local}_detail`),
                record: recordId,
                [(0, invoice_words_fixture_js_1.id)('parameter', `custom_${local}_get_legal_entity_scope`)]: agent_world_js_1.COMPANY,
            }).toString()}`;
            await t.test('clicked: the words are there, one is corrected and kept, issued and printed', async () => {
                const order = await w.order('Order 1', [
                    { product: w.chair, amount: '40' },
                    { product: w.table1, amount: '100' },
                ]);
                await inBrowser(app.baseUrl, async (p) => {
                    const o = (0, owner_clicks_js_1.ownerClicks)(p, app.baseUrl);
                    const bill = async () => {
                        await p.goto(page('order', order.id));
                        await o.press('Bill lines');
                        await o.press('Review Bill lines');
                    };
                    await p.goto(page('order', order.id));
                    await o.watch();
                    await bill();
                    await o.press('Confirm Bill lines');
                    strict_1.default.match(await o.text(), /Bill lines: done/u);
                    // The list calls the draft by its customer, amount and day.
                    await p.goto(list('invoice'));
                    const name = `Acme · CAD 140.00 on ${w.day}`;
                    await o.open(name);
                    // The name stands in the field that names an invoice only.
                    strict_1.default.equal((await pool.query(`SELECT ${column('invoice_customer_po')} AS po FROM ${table('invoice')} WHERE record_id=$1`, [o.record()])).rows[0].po, null);
                    const shown = (await o.table('Lines')).rows;
                    strict_1.default.deepEqual([...shown].sort(), [
                        ['—', 'Blue chair (CH-1)', '40.00 CAD', '—', '—'],
                        ['—', 'Oak table (TB-2)', '100.00 CAD', '—', '—'],
                    ]);
                    const chair = shown.findIndex((row) => /chair/u.test(row[1]));
                    const invoice = o.record();
                    await o.press('Edit');
                    await o.fill(`Line ${String(chair + 1)} item`, 'Blue chair, delivered to the hall');
                    await o.fill('Document date', w.day);
                    await o.press('Save draft');
                    // The button again: nothing new, and the typed words stay.
                    await bill();
                    await o.press('Confirm Bill lines');
                    strict_1.default.match(await o.text(), /Nothing new to bill on Order 1\./u);
                    await p.goto(page('invoice', invoice));
                    await o.press('Issue');
                    await o.press('Confirm Issue');
                    strict_1.default.match(await o.text(), /IN-?000001/u);
                    strict_1.default.deepEqual([...(await o.table('Lines')).rows].sort(), [
                        [
                            '—',
                            'Blue chair, delivered to the hall',
                            '40.00 CAD',
                            '—',
                            '—',
                        ],
                        ['—', 'Oak table (TB-2)', '100.00 CAD', '—', '—'],
                    ]);
                    o.assertClean('while billing and issuing');
                    o.stop();
                    // The PDF is made from the issued invoice's stored lines.
                    const files = (more) => {
                        const url = new URL('/documents', app.baseUrl);
                        url.search = new URLSearchParams({
                            surface: (0, invoice_words_fixture_js_1.id)('surface', 'custom_invoice_detail'),
                            record: invoice,
                            company: agent_world_js_1.COMPANY,
                            ...more,
                        }).toString();
                        return url;
                    };
                    const made = await fetch(files({
                        template: invoice_words_fixture_js_1.TEMPLATE,
                        mode: 'generate',
                        retryKey: (0, node_crypto_1.randomUUID)(),
                    }), { method: 'POST', headers: { origin: app.baseUrl } });
                    strict_1.default.equal(made.status, 201, await made.clone().text());
                    const { versionId, linkId } = (await made.json());
                    const printed = await fetch(files({ mode: 'download', version: versionId, link: linkId }));
                    strict_1.default.equal(printed.status, 200, await printed.clone().text());
                    const text = (0, document_pdf_text_js_1.documentPdfText)(Buffer.from(await printed.arrayBuffer()));
                    strict_1.default.match(text, /Blue chair, delivered to the hall/u);
                    strict_1.default.match(text, /Oak table \(TB-2\)/u);
                    // Words on an issued invoice never change.
                    const [line] = await w.lines(invoice);
                    await strict_1.default.rejects(w.update('invoice_lines', line.id, { item: 'Another' }));
                    strict_1.default.equal((await w.lines(invoice))[0].revision, line.revision);
                });
            });
            await t.test('an amount changed by hand is refused in words; the button puts it back', async () => {
                const order = await w.order('Order 2', [
                    { product: w.chair, amount: '40' },
                    { product: w.table1, amount: '100' },
                ]);
                const { documentId } = await w.press(order);
                strict_1.default.deepEqual(await w.said(documentId), [
                    ['Blue chair (CH-1)', '40'],
                    ['Oak table (TB-2)', '100'],
                ]);
                const [chair] = await w.lines(documentId);
                await w.update('invoice_lines', chair.id, { amount: '30' });
                const refused = await w.issue(documentId, '130');
                strict_1.default.equal(refused, 'openItem.lineSourceChanged · “Blue chair (CH-1)” was changed by hand after it was drafted (Amount), and that is part of what it bills. Use “Bill lines” again to put back what is billed.');
                const again = await w.press(order);
                strict_1.default.deepEqual([again.documentId, again.drafted, again.withdrawn], [documentId, 1, 1]);
                strict_1.default.deepEqual(await w.said(documentId), [
                    ['Blue chair (CH-1)', '40'],
                    ['Oak table (TB-2)', '100'],
                ]);
                strict_1.default.equal(await w.issue(documentId, '140'), 'succeeded');
            });
            await t.test('typed words stay while the button would still say the same', async () => {
                const order = await w.order('Order 3', [
                    { product: w.chair, amount: '40' },
                    { product: w.table1, amount: '100' },
                ]);
                const { documentId } = await w.press(order);
                const [chair, oak] = await w.lines(documentId);
                await w.update('invoice_lines', chair.id, {
                    item: 'Hall chair',
                    remark: 'Second floor',
                });
                await w.update('invoice_lines', oak.id, { item: 'Hall table' });
                // The order's lines both move; only the table's amount does.
                await w.update('order_lines', order.lines[0], {
                    site_note: 'By the window',
                });
                await w.update('order_lines', order.lines[1], { amount: '90' });
                strict_1.default.equal(await w.issue(documentId, '140'), 'openItem.lineSourceChanged · What “Hall chair” was billed from changed after the line was drafted. Use “Bill lines” again to draft it as it is now, then issue the invoice.');
                const again = await w.press(order);
                strict_1.default.deepEqual([again.drafted, again.withdrawn], [2, 2]);
                strict_1.default.deepEqual(await w.said(documentId), [
                    ['Hall chair', '40'],
                    ['Oak table (TB-2)', '90'],
                ]);
                strict_1.default.deepEqual(again.notes, [notKept('Hall table')]);
                // And drafted again once more: they are still a person's words.
                await w.update('order_lines', order.lines[0], {
                    site_note: 'By the door',
                });
                strict_1.default.deepEqual((await w.press(order)).notes, []);
                strict_1.default.deepEqual((await w.said(documentId))[0], [
                    'Hall chair',
                    '40',
                ]);
                // Kept words are the new line's own: they may be corrected again.
                const [kept] = await w.lines(documentId);
                await w.update('invoice_lines', kept.id, {
                    item: 'Hall chair 2',
                });
                strict_1.default.equal(await w.issue(documentId, '130'), 'succeeded');
                strict_1.default.deepEqual(await w.said(documentId), [
                    ['Hall chair 2', '40'],
                    ['Oak table (TB-2)', '90'],
                ]);
            });
            await t.test('typed words never stay beside other goods at the same amount', async () => {
                const order = await w.order('Order 3b', [
                    { description: 'Oak door', amount: '40' },
                    { product: w.chair, amount: '50' },
                    { description: 'Shelf', quantity: '2', amount: '60' },
                    { description: 'Pump', serial: 'SN-7', amount: '65' },
                    { description: 'Lamp', amount: '70' },
                ]);
                const { documentId } = await w.press(order);
                const drafted = await w.lines(documentId);
                const typed = [
                    'Oak door, left hinge',
                    'Hall chair',
                    'Two oak shelves',
                    'Pump, fitted',
                    'Lamp with a green shade',
                ];
                for (const [k, item] of typed.entries())
                    await w.update('invoice_lines', drafted[k].id, { item });
                const [door, seat, shelf, pump, lamp] = order.lines;
                await w.update('order_lines', door, {
                    description: 'Pine door',
                });
                // A link of an owner's own line table has no edit of its own here.
                await pool.query(`UPDATE ${table('order_lines')} SET ${(0, storage_js_1.physicalNameFor)('column', `${(0, invoice_words_fixture_js_1.relation)('order_lines_product')}/target-record-id`)}=$2, revision=revision+1 WHERE record_id=$1`, [seat, w.table1]);
                await w.update('order_lines', shelf, { quantity: '4' });
                await w.update('order_lines', pump, { serial: 'SN-8' });
                await w.update('order_lines', lamp, { site_note: 'Fragile' });
                const again = await w.press(order);
                strict_1.default.deepEqual(await w.said(documentId), [
                    ['Pine door', '40'],
                    ['Oak table (TB-2)', '50'],
                    ['Shelf', '60'],
                    ['Pump', '65'],
                    ['Lamp with a green shade', '70'],
                ]);
                strict_1.default.equal(again.notes.length, 1);
                for (const [k, words] of typed.entries())
                    strict_1.default.equal(again.notes[0].includes(`“${words}”`), k < 4);
                strict_1.default.equal(await w.issue(documentId, '285'), 'succeeded');
            });
            await t.test('where the button says nothing, typed words stay only while the billed line is as it was', async () => {
                const type = async (invoice, words) => {
                    const drafted = await w.lines(invoice);
                    strict_1.default.ok(drafted.every(({ item }) => item === null));
                    for (const [k, item] of words.entries())
                        await w.update('invoice_lines', drafted[k].id, { item });
                };
                const old = await w.order('Order 3d', [
                    { description: 'Oak door', amount: '40' },
                    { description: 'Lamp', amount: '50' },
                ], 'old_order');
                const { documentId } = await w.press(old);
                await type(documentId, ['Oak door, left hinge', 'Lamp, green']);
                await w.update('old_order_lines', old.lines[0], {
                    description: 'Pine door',
                });
                // A yes or no is nothing a person would have described.
                await w.update('old_order_lines', old.lines[1], {
                    urgent: true,
                });
                const again = await w.press(old);
                strict_1.default.deepEqual(await w.said(documentId), [
                    [null, '40'],
                    ['Lamp, green', '50'],
                ]);
                strict_1.default.deepEqual(again.notes, [notKept('Oak door, left hinge')]);
                strict_1.default.equal(await w.issue(documentId, '90'), 'succeeded');
                // The same button that writes words, where it found none.
                const blank = await w.order('Order 3e', [
                    { amount: '40' },
                    { amount: '50' },
                ]);
                const second = (await w.press(blank)).documentId;
                await type(second, ['A door', 'A lamp']);
                await w.update('order_lines', blank.lines[0], {
                    site_note: 'A window',
                });
                await w.update('order_lines', blank.lines[1], { urgent: true });
                const told = await w.press(blank);
                strict_1.default.deepEqual(await w.said(second), [
                    [null, '40'],
                    ['A lamp', '50'],
                ]);
                strict_1.default.ok(told.notes.includes(notKept('A door')));
                // A name the presser may not read, and another product.
                const hidden = await w.order('Order 3f', [
                    { product: w.chair, amount: '40' },
                ]);
                const restore = await w.withhold((0, invoice_words_fixture_js_1.id)('permission', 'custom_product_read'));
                try {
                    const third = (await w.press(hidden)).documentId;
                    await type(third, ['Hall chair']);
                    await pool.query(`UPDATE ${table('order_lines')} SET ${(0, storage_js_1.physicalNameFor)('column', `${(0, invoice_words_fixture_js_1.relation)('order_lines_product')}/target-record-id`)}=$2, revision=revision+1 WHERE record_id=$1`, [hidden.lines[0], w.table1]);
                    const { notes } = await w.press(hidden);
                    strict_1.default.deepEqual(await w.said(third), [[null, '40']]);
                    strict_1.default.ok(notes.includes(notKept('Hall chair')));
                }
                finally {
                    await restore();
                }
            });
            await t.test('where the button says nothing: a link, a number, a date, a choice or a note of the line loses them; a stage or a form saved as it was does not', async () => {
                const colour = (name) => (0, invoice_words_fixture_js_1.id)('option', `custom_old_order_lines_colour_${name}`);
                const order = await w.order('Old 1b', [
                    {
                        description: 'Oak door',
                        colour: colour('red'),
                        amount: '40',
                    },
                    { product: w.chair, amount: '50' },
                    { description: 'Shelf', quantity: '2', amount: '60' },
                    { description: 'Pump', wanted_on: w.day, amount: '65' },
                    { description: 'Crate', amount: '70' },
                    { description: 'Lamp', amount: '75' },
                    { description: 'Rug', amount: '80' },
                    { description: 'Vase', amount: '85' },
                ], 'old_order');
                const { documentId } = await w.press(order);
                const typed = [
                    'Red oak door',
                    'Hall chair',
                    'Two oak shelves',
                    'Pump for this week',
                    'Crate, unmarked',
                    'Lamp with a green shade',
                    'Rug, rolled',
                    'Vase, wrapped',
                ];
                const drafted = await w.lines(documentId);
                for (const [k, item] of typed.entries())
                    await w.update('invoice_lines', drafted[k].id, { item });
                const [door, seat, shelf, pump, crate, lamp, rug, vase] = order.lines;
                const line = (recordId, patch) => w.update('old_order_lines', recordId, patch);
                // A choice, a link, a number, a date and a note: other goods.
                await line(door, { colour: colour('blue') });
                await pool.query(`UPDATE ${table('old_order_lines')} SET ${(0, storage_js_1.physicalNameFor)('column', `${(0, invoice_words_fixture_js_1.relation)('old_order_lines_product')}/target-record-id`)}=$2, revision=revision+1 WHERE record_id=$1`, [seat, w.table1]);
                await line(shelf, { quantity: '4' });
                await line(pump, { wanted_on: '2030-01-31' });
                await line(crate, { site_note: 'Marked “A”' });
                // A yes/no, a stage, and a form saved as it was: the same goods.
                await line(lamp, { urgent: true });
                const pack = await w.world.invoke('custom_old_order_lines_action_pack', {
                    recordId: rug,
                    expectedRevision: await w.revisionOf('old_order_lines', rug),
                });
                strict_1.default.equal(pack.outcome, 'succeeded');
                await line(vase, { description: 'Vase', quantity: '1' });
                const again = await w.press(order);
                strict_1.default.equal(again.drafted, 8);
                strict_1.default.deepEqual(await w.said(documentId), [
                    [null, '40'],
                    [null, '50'],
                    [null, '60'],
                    [null, '65'],
                    [null, '70'],
                    ['Lamp with a green shade', '75'],
                    ['Rug, rolled', '80'],
                    ['Vase, wrapped', '85'],
                ]);
                strict_1.default.equal(again.notes.length, 1);
                for (const [k, words] of typed.entries())
                    strict_1.default.equal(again.notes[0].includes(`“${words}”`), k < 5);
                // Words carried over once are asked the same at the next press.
                await line(lamp, { urgent: false });
                await line(rug, { description: 'Mat' });
                strict_1.default.deepEqual((await w.press(order)).notes, [
                    notKept('Rug, rolled'),
                ]);
                strict_1.default.deepEqual((await w.said(documentId)).slice(5), [
                    ['Lamp with a green shade', '75'],
                    [null, '80'],
                    ['Vase, wrapped', '85'],
                ]);
                strict_1.default.equal(await w.issue(documentId, '525'), 'succeeded');
            });
            await t.test('what the button copies is billed, not words; a text nothing copies stays free', async () => {
                const order = await w.order('Order 3c', [
                    { description: 'Pump', serial: 'SN-1', amount: '40' },
                ]);
                const { documentId } = await w.press(order);
                const [line] = await w.lines(documentId);
                await w.update('invoice_lines', line.id, {
                    item: 'Pump, fitted',
                    remark: 'In the cellar',
                });
                await w.update('invoice_lines', line.id, { serial: 'SN-2' });
                strict_1.default.equal(await w.issue(documentId, '40'), 'openItem.lineSourceChanged · “Pump, fitted” was changed by hand after it was drafted (Serial), and that is part of what it bills. Use “Bill lines” again to put back what is billed.');
                const again = await w.press(order);
                strict_1.default.deepEqual(again.notes, [
                    notKept('Pump, fitted', 'In the cellar'),
                ]);
                const [fresh] = await w.lines(documentId);
                await w.update('invoice_lines', fresh.id, {
                    item: 'Pump, fitted',
                    remark: 'In the cellar',
                });
                strict_1.default.equal(await w.issue(documentId, '40'), 'succeeded');
            });
            await t.test('an amount changed and changed back, or beside new words, is still refused', async () => {
                const order = await w.order('Order 4', [
                    { description: 'Assembly', product: w.chair, amount: '40' },
                ]);
                const { documentId } = await w.press(order);
                strict_1.default.deepEqual(await w.said(documentId), [['Assembly', '40']]);
                const [line] = await w.lines(documentId);
                await w.update('invoice_lines', line.id, {
                    item: 'Assembly on site',
                    amount: '30',
                });
                await w.update('invoice_lines', line.id, { amount: '40' });
                strict_1.default.match(await w.issue(documentId, '40'), /^openItem\.lineSourceChanged · “Assembly on site” was changed by hand after it was drafted \(Amount\), and/u);
                await w.press(order);
                // Its claim was touched, so the words typed on it are not kept.
                strict_1.default.deepEqual(await w.said(documentId), [['Assembly', '40']]);
            });
            await t.test('a line that moved with no record of what changed is refused, and named only to who may read it', async () => {
                const order = await w.order('Order 4b', [
                    { product: w.chair, amount: '40' },
                ]);
                const { documentId } = await w.press(order);
                const [line] = await w.lines(documentId);
                await w.update('invoice_lines', line.id, { item: 'Hall chair' });
                await pool.query(`UPDATE ${table('invoice_lines')} SET revision=revision+1 WHERE tenant_id=$1 AND record_id=$2`, [w.scope[0], line.id]);
                const about = 'was changed by hand after it was drafted, and that is part of what it bills. Use “Bill lines” again to put back what is billed.';
                strict_1.default.equal(await w.issue(documentId, '40'), `openItem.lineSourceChanged · “Hall chair” ${about}`);
                const review = await w.reviewed(documentId, '40');
                const restore = await w.withhold((0, invoice_words_fixture_js_1.id)('permission', 'custom_invoice_lines_read'));
                strict_1.default.equal(await w.issueAs(review).finally(restore), `openItem.lineSourceChanged · A line of this invoice ${about}`);
            });
            await t.test('a line taken off by hand is refused in words; the button puts it back', async () => {
                const order = await w.order('Order 5', [
                    { product: w.chair, amount: '40' },
                    { product: w.table1, amount: '100' },
                ]);
                const { documentId } = await w.press(order);
                const [chair] = await w.lines(documentId);
                const gone = await w.world.invoke('custom_invoice_lines_archive', {
                    recordId: chair.id,
                    expectedRevision: chair.revision,
                });
                strict_1.default.equal(gone.outcome, 'succeeded');
                strict_1.default.equal(await w.issue(documentId, '100'), 'openItem.lineSourceChanged · A billed line was taken off this invoice by hand, so what it bills would be lost. Use “Bill lines” again: it drafts the line once more, or leaves it out when there is nothing left to bill.');
                await w.press(order);
                strict_1.default.equal(await w.issue(documentId, '140'), 'succeeded');
            });
            await t.test('a button drafted before words existed writes none and names nothing', async () => {
                const order = await w.order('Old 1', [{ product: w.chair, amount: '40' }], 'old_order');
                const result = await w.press(order);
                strict_1.default.deepEqual(result.notes, []);
                strict_1.default.deepEqual(await w.said(result.documentId), [[null, '40']]);
                strict_1.default.equal(await w.nameOf(result.documentId), null);
                // But its words may be typed, and the invoice issued.
                const [line] = await w.lines(result.documentId);
                await w.update('invoice_lines', line.id, { item: 'A chair' });
                await strict_1.default.rejects(w.press(order), /Nothing new to bill/u);
                strict_1.default.equal(await w.issue(result.documentId, '40'), 'succeeded');
                strict_1.default.deepEqual(await w.said(result.documentId), [
                    ['A chair', '40'],
                ]);
            });
            await t.test('a name the person pressing may not read is left out, and said', async () => {
                const order = await w.order('Order 6', [
                    { product: w.chair, amount: '40' },
                    { description: 'Delivery', product: w.table1, amount: '100' },
                ]);
                const restore = await w.withhold((0, invoice_words_fixture_js_1.id)('permission', 'custom_product_read'), (0, invoice_words_fixture_js_1.id)('permission', 'custom_client_read'));
                const result = await w.press(order).finally(restore);
                strict_1.default.deepEqual(await w.said(result.documentId), [
                    [null, '40'],
                    ['Delivery', '100'],
                ]);
                strict_1.default.deepEqual(result.notes, [
                    '1 line does not say what is billed, because you may not read the name. Type the words on the draft before you issue it.',
                ]);
                strict_1.default.equal(await w.nameOf(result.documentId), `CAD 140.00 on ${w.day}`);
            });
            await t.test('a long text is cut at a word, never refused', async () => {
                const long = 'A chair with a very long story '.repeat(7).trim();
                const order = await w.order('Order 7', [
                    { description: long, amount: '40' },
                ]);
                const { documentId } = await w.press(order);
                strict_1.default.deepEqual(await w.said(documentId), [[long, '40']]);
                const name = `${'Widget '.repeat(33)}ending`;
                const product = await w.shared('product', { name, code: 'W-1' });
                const second = await w.order('Order 8', [
                    { product, amount: '40' },
                ]);
                const [[words]] = (await w.said((await w.press(second)).documentId));
                strict_1.default.ok(words.length <= 240, String(words.length));
                strict_1.default.match(words, / (?:Widget|ending)\.\.\.$/u);
            });
            await t.test('Collect: each line says the record it is for; its words may be corrected and stay', async () => {
                const visit = await w.world.create('custom_visit', {
                    name: 'Visit 1',
                    currency: 'CAD',
                    hours: '2',
                    rate: '45',
                    done_on: w.day,
                }, { client: w.client });
                const moved = await w.world.invoke('custom_visit_action_finish', {
                    recordId: visit.recordId,
                    expectedRevision: visit.revision,
                });
                strict_1.default.equal(moved.outcome, 'succeeded');
                const invoice = (await w.world.create('custom_invoice', {
                    name: 'December',
                    currency: 'CAD',
                    period_from: w.day,
                    period_to: w.day,
                }, { client: w.client })).recordId;
                let told = [];
                const collect = async () => w.world
                    .invoke('custom_invoice_collect_generate', {
                    recordId: invoice,
                    expectedRevision: await w.revisionOf('invoice', invoice),
                })
                    .then((result) => {
                    const said = result.capabilityResult;
                    told = said.notes;
                    return said.drafted;
                }, (error) => error.message);
                strict_1.default.equal(await collect(), 1);
                strict_1.default.deepEqual(await w.said(invoice), [['Visit 1', '90']]);
                const [line] = await w.lines(invoice);
                await w.update('invoice_lines', line.id, {
                    item: 'Repair at the hall',
                });
                strict_1.default.match(String(await collect()), /^Nothing new to collect/u, 'corrected words made a collected record stale');
                await w.update('invoice_lines', line.id, { amount: '80' });
                strict_1.default.match(await w.issue(invoice, '80'), /“Repair at the hall” was changed by hand after it was drafted \(Amount\), .* Use “Collect visits” again/u);
                strict_1.default.equal(await collect(), 1);
                strict_1.default.deepEqual(await w.said(invoice), [['Visit 1', '90']]);
                // Another name, or other hours at the same amount: fresh words.
                for (const [patch, says] of [
                    [{ name: 'Visit 2' }, 'Visit 2'],
                    [{ hours: '3', rate: '30' }, 'Visit 2'],
                ]) {
                    const [old] = await w.lines(invoice);
                    await w.update('invoice_lines', old.id, {
                        item: 'Repair at the hall',
                    });
                    await w.update('visit', visit.recordId, patch);
                    strict_1.default.equal(await collect(), 1);
                    strict_1.default.deepEqual(await w.said(invoice), [[says, '90']]);
                    strict_1.default.deepEqual(told, [notKept('Repair at the hall')]);
                }
                const [fresh] = await w.lines(invoice);
                await w.update('invoice_lines', fresh.id, {
                    item: 'Repair at the hall',
                });
                strict_1.default.equal(await w.issue(invoice, '90'), 'succeeded');
            });
            await t.test('Collect: a record moved to a stage that is not billed is refused for its stage, never for a change', async () => {
                // A customer of its own: another test's records never join it.
                const client = await w.shared('client', { name: 'Birch' });
                const visit = await w.world.create('custom_visit', {
                    name: 'Visit 8',
                    currency: 'CAD',
                    hours: '2',
                    rate: '45',
                    done_on: w.day,
                }, { client });
                const move = async (step) => {
                    const moved = await w.world.invoke(`custom_visit_action_${step}`, {
                        recordId: visit.recordId,
                        expectedRevision: await w.revisionOf('visit', visit.recordId),
                    });
                    strict_1.default.equal(moved.outcome, 'succeeded');
                };
                await move('finish');
                const invoice = (await w.world.create('custom_invoice', {
                    name: 'January',
                    currency: 'CAD',
                    period_from: w.day,
                    period_to: w.day,
                }, { client })).recordId;
                const collect = async () => w.world.invoke('custom_invoice_collect_generate', {
                    recordId: invoice,
                    expectedRevision: await w.revisionOf('invoice', invoice),
                });
                await collect();
                await move('reopen');
                const planned = 'openItem.lineSourceChanged · What “Visit 8” was billed from is Planned: the invoice can be issued once it is Done or Checked. Press “Finish” first.';
                strict_1.default.equal(await w.issue(invoice, '90'), planned);
                // Who may not read visits is not told where this one stands.
                const restore = await w.withhold((0, invoice_words_fixture_js_1.id)('permission', 'custom_visit_read'));
                try {
                    strict_1.default.equal(await w.issue(invoice, '90'), 'openItem.lineSourceChanged · What a line of this invoice was billed from is in a stage in which the invoice cannot be issued. Ask someone who may open that record.');
                }
                finally {
                    await restore();
                }
                // Back where it is billed: now it is a change, and the button helps.
                await move('finish');
                strict_1.default.match(await w.issue(invoice, '90'), /What “Visit 8” was billed from changed after the line was drafted\. Use “Collect visits” again/u);
                await collect();
                strict_1.default.equal(await w.issue(invoice, '90'), 'succeeded');
            });
            await t.test('Collect that says nothing: typed words stay through a stage, not beside another name', async () => {
                // A customer of its own: another test's records never join it.
                const client = await w.shared('client', { name: 'Cedar' });
                const trip = await w.world.create('custom_trip', {
                    name: 'Trip 1',
                    currency: 'CAD',
                    hours: '2',
                    rate: '45',
                    done_on: w.day,
                }, { client });
                const move = async (step) => {
                    const moved = await w.world.invoke(`custom_trip_action_${step}`, {
                        recordId: trip.recordId,
                        expectedRevision: await w.revisionOf('trip', trip.recordId),
                    });
                    strict_1.default.equal(moved.outcome, 'succeeded');
                };
                await move('finish');
                const invoice = (await w.world.create('custom_invoice', {
                    name: 'Trips',
                    currency: 'CAD',
                    period_from: w.day,
                    period_to: w.day,
                }, { client })).recordId;
                const collect = async () => {
                    const result = await w.world.invoke('custom_invoice_collect_generate', {
                        recordId: invoice,
                        expectedRevision: await w.revisionOf('invoice', invoice),
                    });
                    return result.capabilityResult.notes;
                };
                await collect();
                const [line] = await w.lines(invoice);
                strict_1.default.equal(line.item, null);
                await w.update('invoice_lines', line.id, {
                    item: 'To the hall',
                });
                await move('check');
                strict_1.default.deepEqual(await collect(), []);
                strict_1.default.deepEqual(await w.said(invoice), [['To the hall', '90']]);
                await w.update('trip', trip.recordId, { name: 'Trip 2' });
                strict_1.default.deepEqual(await collect(), [notKept('To the hall')]);
                strict_1.default.deepEqual(await w.said(invoice), [[null, '90']]);
            });
            await t.test('two people: words saved while another issues are issued only after a new review', async () => {
                for (let round = 0; round < 4; round += 1) {
                    const order = await w.order(`Order 9.${String(round)}`, [
                        { product: w.chair, amount: '40' },
                    ]);
                    const { documentId } = await w.press(order);
                    await w.update('invoice', documentId, { document_date: w.day });
                    const review = await w.reviewed(documentId, '40');
                    const [line] = await w.lines(documentId);
                    const words = `Corrected ${String(round)}`;
                    const [issued, saved] = await Promise.all([
                        w.issueAs(review),
                        w.update('invoice_lines', line.id, { item: words }).then(() => 'saved', () => 'refused'),
                    ]);
                    const now = (await w.said(documentId))[0][0];
                    // One of them wins; what each was told is what is stored.
                    if (saved === 'saved') {
                        strict_1.default.equal(now, words);
                        strict_1.default.match(issued, /^openItem\.linesChanged/u);
                        strict_1.default.equal(await w.issue(documentId, '40'), 'succeeded');
                    }
                    else {
                        strict_1.default.equal(issued, 'succeeded');
                        strict_1.default.equal(now, 'Blue chair (CH-1)');
                    }
                }
            });
            await t.test('words added to a live button: the next press says them, on its open draft too, and an issued invoice keeps what it said', async () => {
                const before = await w.order('Old 2', [{ product: w.chair, amount: '40' }], 'old_order');
                const issued = (await w.press(before)).documentId;
                strict_1.default.equal(await w.issue(issued, '40'), 'succeeded');
                const open = await w.order('Old 3', [
                    { product: w.chair, amount: '40' },
                    { product: w.table1, amount: '100' },
                ], 'old_order');
                const draft = (await w.press(open)).documentId;
                const [, oak] = await w.lines(draft);
                await w.update('invoice_lines', oak.id, { item: 'Typed' });
                const opened = await (0, composition_root_js_1.openCustomizeService)({
                    compiledApplication,
                    databaseUrl,
                    tenantSlug: 'invoice-words',
                });
                try {
                    const { wordedButtons = [] } = await opened.service.targets();
                    const button = wordedButtons.find((one) => one.source === (0, invoice_words_fixture_js_1.entity)('old_order'));
                    const { member } = (0, index_js_2.draftButtonWords)(wordedButtons, button, undefined);
                    const drafted = await opened.service.draft(member, 'visualBuilder');
                    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                    strict_1.default.match(drafted.renderedDiff, /each line it drafts now carries words, saying in “Item” what is billed/u);
                    await opened.service.approve(drafted.patchId);
                    const live = await opened.service.activate(drafted.patchId);
                    strict_1.default.equal(live.status, 'activated');
                }
                finally {
                    await opened.close();
                }
                const again = await w.press(open);
                strict_1.default.equal(again.documentId, draft);
                strict_1.default.deepEqual(again.notes, [notKept('Typed')]);
                strict_1.default.deepEqual(await w.said(draft), [
                    ['Blue chair (CH-1)', '40'],
                    ['Oak table (TB-2)', '100'],
                ]);
                strict_1.default.deepEqual(await w.said(issued), [[null, '40']]);
                strict_1.default.equal(await w.issue(draft, '140'), 'succeeded');
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
