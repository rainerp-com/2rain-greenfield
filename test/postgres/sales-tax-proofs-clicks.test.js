"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-355 (estimate 330 s)
/**
 * SALES-TAX-T5 clicked in a real browser: a proof that a customer is not
 * charged a tax, found by the customer's name, looked at and confirmed on the
 * page "Sales tax"; an invoice issued with it by clicking; its last day; two
 * people at once. Then who may enter and read one, what the storage itself
 * refuses, and a customer with a proof that is merged. Every number and name
 * is invented: tax A 10 %, tax B 4 %.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const tax_proofs_world_js_1 = require("../helpers/tax-proofs-world.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Time rates',
    units: ['day'],
    prices: ['100'],
};
const NS = 'northstar.app:';
const TAX_RIGHTS = [
    'tax_catalog_read',
    'tax_catalog_write',
    'registration_read',
    'registration_write',
].map((name) => `northstar.tax:permission.${name}`);
const outcome = (work) => work.then(() => 'done', (error) => error.message);
(0, node_test_1.default)('SALES-TAX-T5 clicks', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('sales-tax-proofs-clicks', [HIRES], false, async (hires) => {
        const { app, pool, world, customer } = hires;
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const proofs = (0, tax_proofs_world_js_1.taxProofs)(hires);
        const [tenant, environment] = books.scope;
        const harbour = await customer('Harbour Works');
        const quay = await customer('Quay Works');
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            const person = async () => {
                const context = await browser.newContext();
                await context.addCookies([
                    {
                        name: 'northstar-demo-actor',
                        value: 'manager',
                        url: app.baseUrl,
                    },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(20_000);
                return page;
            };
            const page = await person();
            const said = async (on = page) => (await on.locator('main').innerText()).replace(/\s+/gu, ' ');
            const section = async (on = page) => (await on.locator('[data-tax-proofs]').innerText()).replace(/\s+/gu, ' ');
            const open = async (on = page) => {
                await on.goto(app.baseUrl);
                await on.locator('.shell-account > summary').click();
                await on
                    .getByRole('link', { name: 'Sales tax', exact: true })
                    .click();
                await on
                    .getByRole('heading', { name: /^Customers without a tax/u })
                    .waitFor();
            };
            const press = async (name, on = page) => {
                await on.getByRole('button', { name }).click();
                await on.waitForLoadState('load');
                return said(on);
            };
            const count = async () => Number((await pool.query('SELECT count(*) AS n FROM platform.tax_customer_proofs')).rows[0].n);
            /** The form filled as a person does: find, choose, type, look. */
            const add = async (name, typed, on = page) => {
                await open(on);
                await on.getByRole('link', { name: 'Add a proof' }).click();
                await on
                    .getByLabel('Part of the customer’s name')
                    .fill(name.slice(0, 4));
                await press('Find', on);
                const choice = on.locator('select[name=customer]');
                strict_1.default.deepEqual((await choice.locator('option').allInnerTexts())
                    .slice(1)
                    .map((one) => one.split(' · ')[0]), [name]);
                await choice.selectOption({ index: 1 });
                await on
                    .locator('select[name=tax]')
                    .selectOption({ label: 'Tax B (Place 1)' });
                await on.getByLabel('Number or paper').fill(typed.proof);
                await on.getByLabel('First day it counts').fill(typed.from);
                await on
                    .getByLabel('Last day it counts, empty if there is none')
                    .fill(typed.last ?? '');
                return press('Look at it', on);
            };
            await t.test('the list starts empty; a proof is looked at, confirmed and listed', async () => {
                await open();
                strict_1.default.match(await section(), /No proof yet: every customer is charged every tax\./u);
                const looked = await add('Harbour Works', {
                    proof: 'Paper <4471>',
                    from: '2026-01-01',
                });
                strict_1.default.match(looked, /Customer — Harbour Works Not charged — Tax B \(Place 1\) Number or paper — Paper <4471> Counts — from 2026-01-01/u);
                strict_1.default.match(looked, /Bills that are already issued stay/u);
                strict_1.default.equal(await count(), 0, 'a proof was entered before the yes');
                await press(/^Yes, enter this proof/u);
                strict_1.default.equal(await count(), 1);
                strict_1.default.match(await section(), /Harbour Works Tax B \(Place 1\) Paper <4471> from 2026-01-01/u);
            });
            await t.test('a second proof on the same days is refused before the yes, and what was typed stays', async () => {
                const refused = await add('Harbour Works', {
                    proof: 'Paper 2',
                    from: '2026-06-01',
                });
                strict_1.default.match(refused, /Harbour Works already has the proof “Paper <4471>” for Tax B/u);
                strict_1.default.equal(await page.getByLabel('Number or paper').inputValue(), 'Paper 2');
            });
            await t.test('an invoice issued by clicking says why tax B is not charged', async () => {
                const { invoice } = await tax.byHand(harbour, '2026-01-15', [
                    { amount: '100', code: 'BOTH', item: 'Work' },
                ]);
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `${NS}surface.${sales_tax_world_js_1.INVOICE}_detail`);
                url.searchParams.set('record', invoice);
                url.searchParams.set(`${NS}parameter.${sales_tax_world_js_1.INVOICE}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                await page.goto(url.href);
                const told = page.locator('[data-record-part]', {
                    has: page.locator('[data-known="northstar.tax:source.not_charged"]'),
                });
                strict_1.default.match((await told.innerText()).replace(/\s+/gu, ' '), /not charged Tax B: “Paper <4471>” Keep the ordinary tax code/u, 'the draft does not say that its customer has a proof');
                await page.getByLabel('More record actions').click();
                await page
                    .getByRole('button', { name: /^Issue\b/u })
                    .first()
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /Total CAD 110\.00.*Tax B is not charged: “Paper <4471>”\. The lines keep their tax code BOTH: a proof takes its tax away by itself\./u);
                await page
                    .getByRole('button', { name: /^(?:Confirm|Issue|Yes)/u })
                    .first()
                    .click();
                await page.waitForLoadState('load');
                await page.goto(url.href);
                strict_1.default.equal(await told.count(), 0);
                strict_1.default.deepEqual((await tax.figure(sales_tax_world_js_1.INVOICE, invoice)).slice(0, 3), [
                    '100.00',
                    '10.00',
                    '110.00',
                ]);
            });
            await t.test('a last day by clicking; the proof is found by the name of its customer', async () => {
                await proofs.enter(quay, { proof: 'Paper Q' });
                await open();
                await page.getByLabel('Proofs of customer').fill('Harb');
                await press('Find');
                strict_1.default.match(await section(), /Harbour Works/u);
                strict_1.default.doesNotMatch(await section(), /Quay Works/u);
                await page
                    .getByRole('link', { name: /^Enter its last day: Paper/u })
                    .click();
                await page.getByLabel('has a last day').check();
                await page.getByLabel('Last day it counts').fill('2026-03-31');
                strict_1.default.match(await press('Look at it'), /from 2026-01-01 from 2026-01-01 up to and including 2026-03-31/u);
                await press(/^Yes, enter the last day/u);
                await open();
                strict_1.default.match(await section(), /Harbour Works .*up to and including 2026-03-31/u);
                // The next one starts the day after.
                await add('Harbour Works', {
                    proof: 'Paper 5',
                    from: '2026-04-01',
                });
                await press(/^Yes, enter this proof/u);
                strict_1.default.match(await section(), /Paper 5 from 2026-04-01/u);
                strict_1.default.match(await page
                    .locator('[data-tax-history]')
                    .textContent()
                    .then(String), /Proof ended.*Paper <4471>/su);
            });
            await t.test('a proof taken back reads so in the history; one of an archived customer is found', async () => {
                const gone = await customer('Gone Works');
                await proofs.end(await proofs.enter(gone, { proof: 'Paper G' }), '2020-01-01');
                await proofs.enter(gone, { proof: 'Paper H' });
                await books.invoke('party_archive', {
                    recordId: gone,
                    expectedRevision: await books.revision('party', gone),
                });
                await open();
                strict_1.default.match(await page
                    .locator('[data-tax-history]')
                    .textContent()
                    .then(String), /Paper G, taken back from its first day/u);
                await page.getByLabel('Proofs of customer').fill('Gone');
                await press('Find');
                strict_1.default.match(await section(), /Gone Works .*Paper H/u);
            });
            await t.test('two people at once: the second yes is told', async () => {
                const third = await customer('Third Works');
                const second = await person();
                await add('Third Works', { proof: 'First', from: '2026-01-01' });
                await add('Third Works', { proof: 'Second', from: '2026-01-01' }, second);
                await press(/^Yes, enter this proof/u);
                strict_1.default.match(await press(/^Yes, enter this proof/u, second), /Somebody else changed this after you looked at it/u);
                const { proofs: held } = await proofs.read([third]);
                strict_1.default.deepEqual(held.map((one) => one.proof), ['First']);
            });
            // ------------------------------------------------- what cannot be typed
            await t.test('the database refuses in words what no form would send', async () => {
                const refused = (over) => outcome(proofs.enter(harbour, over));
                strict_1.default.equal(await refused({ from: '2026-05-01' }), 'tax.proofOverlap', 'two proofs of one customer share a day');
                strict_1.default.equal(await refused({ tax: 'tax-z' }), 'tax.taxUnknown');
                strict_1.default.equal(await refused({ type: `${NS}entity.item`, tax: sales_tax_world_js_1.TAX_A }), 'tax.customerUnavailable');
                strict_1.default.equal(await outcome(proofs.enter((0, node_crypto_1.randomUUID)())), 'tax.customerUnavailable');
                for (const over of [
                    { proof: ' ' },
                    { proof: 'two\nlines' },
                    { proof: 'x'.repeat(201) },
                    { from: 'infinity' },
                    { from: '2026-02-01', until: '2026-02-01' },
                ])
                    strict_1.default.equal(await refused({ tax: sales_tax_world_js_1.TAX_A, ...over }), 'tax.invalidProof', JSON.stringify(over));
                strict_1.default.equal(await outcome(proofs.enter(harbour, { company: (0, node_crypto_1.randomUUID)() })), 'tax.companyUnavailable');
                const ended = (await proofs.read([harbour])).proofs.find((one) => one.effectiveTo !== null);
                strict_1.default.equal(await outcome(proofs.end(ended.proofId, '2026-08-01')), 'tax.proofNotOpen', 'the days of a proof were made longer');
                strict_1.default.equal(await outcome(proofs.end(ended.proofId, '2025-01-01')), 'tax.invalidProof');
            });
            await t.test('the table itself keeps what was entered', async () => {
                const change = (what) => outcome(pool.query(`${what} WHERE customer_id='${harbour}'`));
                for (const what of [
                    "UPDATE platform.tax_customer_proofs SET proof='Other'",
                    "UPDATE platform.tax_customer_proofs SET effective_to='2030-01-01', ended_receipt_id=receipt_id",
                    'UPDATE platform.tax_customer_proofs SET effective_from=effective_from-1',
                    'DELETE FROM platform.tax_customer_proofs',
                ])
                    strict_1.default.equal(await change(what), 'tax.appendOnly', what);
            });
            // ------------------------------------------------------- who may do it
            await t.test('whoever may keep one company’s tax numbers enters and reads its proofs, and no other company’s', async () => {
                const second = (0, node_crypto_1.randomUUID)();
                await books.invoke('legal_entity_create', {
                    recordId: second,
                    relations: {},
                    values: {
                        [NS + 'field.legal_entity_name']: 'Company Two',
                        [NS + 'field.legal_entity_code']: 'TWO',
                        [NS + 'field.legal_entity_is_default']: false,
                        [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
                    },
                });
                const as = { headers: { cookie: 'northstar-demo-actor=buyer' } };
                const buyer = await app.runtime.entry.run(as, async (view) => (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId);
                // Every tax right the second person had, for every company, ends.
                await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
                 FROM platform.current_policy_memberships m
                WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                  AND m.principal_id=$1 AND g.permission_id=ANY($2) AND g.revoked_at IS NULL
                  AND NOT EXISTS (SELECT FROM platform.current_policy_memberships o
                    WHERE o.role_id=m.role_id AND o.principal_id<>m.principal_id AND o.revoked_at IS NULL)`, [buyer, TAX_RIGHTS]);
                const { taxSettings } = app.runtime;
                const enter = (company) => outcome(app.runtime.entry.run(as, async (view) => taxSettings.confirm(view, await taxSettings.review(view, 'putProof', {
                    companyId: company,
                    customerEntityId: tax_proofs_world_js_1.CUSTOMER_TYPE,
                    customerId: quay,
                    componentId: sales_tax_world_js_1.TAX_A,
                    proof: 'Paper of two',
                    effectiveFrom: '2026-01-01',
                }, company), company)));
                const read = (company) => app.runtime.entry
                    .run(as, (view) => taxSettings.readProofs(view, company, null))
                    .then((held) => held.proofs.map((one) => one.proof), (error) => error.message);
                strict_1.default.equal(await enter(second), 'tax.writeDenied');
                strict_1.default.equal(await read(second), 'tax.readUnavailable');
                const role = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenant, environment, role, `proofs-${role.slice(0, 8)}`]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT $1,$2,$3,p,'northstar.tax:capability.tax_catalog' FROM unnest($4::text[]) p`, [tenant, environment, role, TAX_RIGHTS]);
                await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [tenant, environment, buyer, role, second]);
                strict_1.default.equal(await enter(second), 'done');
                strict_1.default.deepEqual(await read(second), ['Paper of two'], "a company reads another company's proof");
                // A bill this person may not read tells nothing of its customer.
                const { invoice } = await tax.byHand(harbour, '2026-01-15', [
                    { amount: '100', code: 'BOTH', item: 'Work' },
                ]);
                const told = (headers) => app.runtime.entry.run(headers, async (view) => (await app.runtime.draftProofs(view, { entityId: `${NS}entity.${sales_tax_world_js_1.INVOICE}`, recordId: invoice }, `${NS}query.${sales_tax_world_js_1.INVOICE}_get`)).map((one) => one.proof));
                await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=now()
                WHERE principal_id=$1 AND role_id<>$2 AND revoked_at IS NULL`, [buyer, role]);
                strict_1.default.deepEqual(await told({
                    headers: { cookie: 'northstar-demo-actor=manager' },
                }), ['Paper <4471>']);
                strict_1.default.deepEqual(await told(as), [], 'the proof of a customer was told on a bill this person may not read');
                strict_1.default.equal(await enter(agent_world_js_1.COMPANY), 'tax.writeDenied', 'a proof was entered for a company without the right');
                strict_1.default.equal(await read(agent_world_js_1.COMPANY), 'tax.readUnavailable', 'the proofs of a company were read without the right');
                // A proof of company two is not ended in the name of company one.
                const other = (await pool.query("SELECT proof_id::text AS id FROM platform.tax_customer_proofs WHERE proof='Paper of two'")).rows[0].id;
                strict_1.default.equal(await outcome(proofs.end(other, '2026-02-01')), 'tax.proofNotOpen', "a company ended another company's proof");
                strict_1.default.ok(!(await proofs.read()).proofs.some((one) => one.proof === 'Paper of two'), "a company reads another company's proof");
            });
            await t.test('a customer with a proof that counts is not merged away; after its end it is', async () => {
                const [old, kept] = [
                    await customer('Elm Works'),
                    await customer('Elm Works Ltd'),
                ];
                const id = await proofs.enter(old, { proof: 'Paper E' });
                const guards = () => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                    const answer = await app.runtime.recordMerges.preview(view, {
                        entityId: tax_proofs_world_js_1.CUSTOMER_TYPE,
                        duplicateId: old,
                        keepId: kept,
                    });
                    strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
                    return answer.guards;
                });
                strict_1.default.deepEqual(await guards(), ['taxProof'], 'a customer was merged away with the proof it has');
                const day = (offset) => new Date(Date.now() + offset * 86_400_000)
                    .toISOString()
                    .slice(0, 10);
                await proofs.end(id, day(3));
                strict_1.default.deepEqual(await guards(), ['taxProof']);
                // The first day that no longer counts is today or yesterday.
                await proofs.end(id, day(-1));
                strict_1.default.deepEqual(await guards(), [], 'a proof that has ended still stops the merge');
            });
            await t.test('the application’s own database role reads no proof but through the page’s function', async () => {
                const { rows } = await pool.query(`SELECT has_table_privilege(r,'platform.tax_customer_proofs','SELECT') OR has_table_privilege(r,'platform.tax_customer_proofs','INSERT') AS may
                 FROM unnest(ARRAY['north_star_runtime','north_star_module_runtime']) r`);
                strict_1.default.deepEqual(rows.map((row) => row.may), [false, false]);
                strict_1.default.ok((await proofs.read([harbour])).count > 0);
            });
        }
        finally {
            await browser.close();
        }
    }, { credits: true, more: sales_tax_world_js_1.TAX_ON });
});
