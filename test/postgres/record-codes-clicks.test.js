"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-722 (estimate 260 s)
/**
 * SCAN-1 in Chromium, on record types no line of the program names: a tea house
 * keeps its kettles, each of one company, and its shelves, which all companies
 * share. By clicking alone the owner turns codes on, words a button her own way
 * and names the part that lists them; then a kettle gets the bars it came with,
 * one more code is made, and a scan in the box at the top of a page about
 * something else opens the kettle. A code moves to a shelf in one press, is
 * taken off, and is free. Two people put one code on two kettles at the same
 * moment: one of them does. The other company has the same code on a kettle of
 * its own, and nobody here hears of it. Who may not edit kettles sees the codes
 * and no button.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const postgres_js_1 = require("../helpers/postgres.js");
const scanner_keys_js_1 = require("../helpers/scanner-keys.js");
const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const SHELVES = 'custom_shelves';
const GUESTS = 'custom_guests';
const type = (label, companyOwnership) => ({
    kind: 'addRecordType',
    label,
    companyOwnership,
    fields: [{ label: 'Name', type: 'text', required: true }],
});
(0, node_test_1.default)('a tea house puts codes on its kettles, by clicking', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('record-codes-clicks', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)([
                type('Kettles', 'entityOwned'),
                type('Shelves', 'tenantShared'),
                type('Guests', 'entityOwned'),
            ]),
            databaseUrl,
            port: 0,
            tenantSlug: 'record-codes-clicks',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const made = async (of, name, company = agent_world_js_1.COMPANY) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await world.invoke(`${of}_create`, {
                    recordId,
                    ...(company && { legalEntityId: company }),
                    values: { [`${N}field.${of}_name`]: name },
                    relations: {},
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                return recordId;
            };
            const second = (0, node_crypto_1.randomUUID)();
            const opened = await world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [`${N}field.legal_entity_name`]: 'Second tea house',
                    [`${N}field.legal_entity_code`]: 'SECOND',
                    [`${N}field.legal_entity_is_default`]: false,
                    [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(opened.outcome, 'succeeded', JSON.stringify(opened));
            const red = await made(KETTLES, 'Red kettle');
            const blue = await made(KETTLES, 'Blue kettle');
            const theirs = await made(KETTLES, 'Their kettle', second);
            const shelf = await made(SHELVES, 'Top shelf', null);
            const guest = await made(GUESTS, 'Guest of the day');
            const as = async (actor) => {
                const context = await browser.newContext();
                await context.addCookies([
                    { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(20_000);
                return page;
            };
            const page = await as('manager');
            const said = async (of = page) => (await of.locator('main').innerText()).replace(/\s+/gu, ' ');
            const open = (of, id, on = page, company = agent_world_js_1.COMPANY) => on.goto(`${app.baseUrl}/?surface=${N}surface.${of}_detail&record=${id}${company ? `&${N}parameter.${of}_get_legal_entity_scope=${company}` : ''}`);
            const loaded = (on = page) => on.waitForLoadState('load', { timeout: 180_000 });
            const publish = async (press) => {
                await press.click({ timeout: 180_000 });
                await loaded();
                const review = await said();
                for (const step of ['Approve', 'Activate now']) {
                    const button = page
                        .getByRole('button', { name: step, exact: true })
                        .first();
                    await button.waitFor().catch(async () => {
                        strict_1.default.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
                    });
                    await button.click({ timeout: 180_000 });
                    await loaded();
                }
                return review;
            };
            /** A button of the page, also one folded away under a heading. */
            const press = async (name, on = page) => {
                await on
                    .locator('main details')
                    .evaluateAll((all) => all.forEach((one) => (one.open = true)));
                await on.locator('main').getByRole('button', { name }).click();
                await loaded(on);
            };
            /** Types as a handheld scanner does: the signs, then Enter. */
            const typed = async (box, code, on = page) => {
                await box.click();
                await Promise.all([on.waitForNavigation(), (0, scanner_keys_js_1.scannerTypes)(on, code)]);
            };
            const scan = (code, on = page) => typed(on.locator('.shell-search input[name="scan"]'), code, on);
            const part = (title, on = page) => on.getByRole('region', { name: title, exact: true });
            const heading = (on = page) => on.locator('main h1').first().innerText();
            await t.test('turned on in Customize: the approver reads the buttons it brings', async () => {
                for (const [label, way] of [
                    ['Kettles', 'its records can have codes, also ones made here'],
                    ['Shelves', 'its records can have the codes they came with'],
                ]) {
                    await page.goto(`${app.baseUrl}/?customize`);
                    const form = page.locator('form', {
                        has: page.locator('input[name="changeKind"]'),
                        hasText: 'Codes to scan',
                    });
                    await form.evaluate((element) => {
                        for (let up = element; up; up = up.parentElement)
                            if (up instanceof HTMLDetailsElement)
                                up.open = true;
                    });
                    await form
                        .locator('select[name="offer"]')
                        .selectOption({ label: `${label}: ${way}` });
                    await form.getByRole('button', { name: 'Continue' }).click();
                    await loaded();
                    const review = await publish(page.getByRole('button', { name: 'Draft change' }));
                    strict_1.default.match(review, /Whoever may edit the record may add/u);
                    strict_1.default.match(review, /add the button "Add a code"/u);
                    strict_1.default.match(review, /add the button "Take off"/u);
                    strict_1.default.equal(/add the button "Make a code"/u.test(review), label === 'Kettles');
                }
            });
            await t.test('the bars a kettle came with, put on by a scan and read before the yes', async () => {
                await open(KETTLES, red);
                strict_1.default.match(await part('Codes').innerText(), /No code yet\./u);
                await press(/^Add a code$/u);
                await typed(page.getByLabel(/^Code/u), 'kt-100');
                const review = await said();
                strict_1.default.match(review, /Code kt-100 Record Red kettle/u);
                strict_1.default.match(review, /A code gives nobody a right/u);
                await press(/^Add a code$/u);
                strict_1.default.match(await said(), /kt-100 is on Red kettle now\./u);
                await open(KETTLES, red);
                strict_1.default.match(await part('Codes').innerText(), /kt-100\s+Came with it/u);
            });
            await t.test('scanned on a page about something else, it opens the kettle', async () => {
                await open(GUESTS, guest);
                await scan('KT-100');
                strict_1.default.equal(await heading(), 'Red kettle');
            });
            await t.test('a code is made, once for each press', async () => {
                await open(KETTLES, blue);
                await press(/^Make a code$/u);
                strict_1.default.match(await said(), /Codes it has now 0/u);
                await press(/^Make a code$/u);
                const [, code] = /([0-9A-HJKMNP-TV-Z]{10}) was made and is on Blue kettle now\./u.exec(await said()) ?? [];
                strict_1.default.ok(code, await said());
                await open(GUESTS, guest);
                await scan(code);
                strict_1.default.equal(await heading(), 'Blue kettle');
                strict_1.default.match(await part('Codes').innerText(), new RegExp(`${code}\\s+Made here`, 'u'));
                // A shelf takes only what it came with.
                await open(SHELVES, shelf, page, null);
                strict_1.default.equal(await page.getByRole('button', { name: 'Make a code' }).count(), 0);
            });
            await t.test('moved to a shelf in one press, and taken off there', async () => {
                await open(KETTLES, red);
                await press(/^Move to another record: kt-100$/u);
                // The label of the other record may be scanned here as well.
                await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, { entityId: `${N}entity.${SHELVES}`, recordId: shelf }, 'SH-9'));
                await typed(page.getByLabel('Search To'), 'sh-9');
                const to = page.getByRole('combobox', { name: 'To' });
                const offered = await to.locator('option').allInnerTexts();
                const [found, ...others] = offered.filter((one) => one.includes('Top shelf'));
                strict_1.default.deepEqual(others, []);
                strict_1.default.match(found ?? offered.join(' | '), /^Shelves.*: Top shelf$/u);
                await to.selectOption({ label: found });
                await press(/^Review$/u);
                strict_1.default.match(await said(), /It is on Red kettle Top shelf/u);
                await press(/^Move to another record$/u);
                strict_1.default.match(await said(), /kt-100 went from Red kettle to Top shelf\./u);
                await open(GUESTS, guest);
                await scan('kt-100');
                strict_1.default.equal(await heading(), 'Top shelf');
                // It had the code: that stays readable on its page.
                await open(KETTLES, red);
                strict_1.default.match(await part('Codes').innerText(), /No code yet\.\s+Taken off[\s\S]*kt-100/u);
                await open(SHELVES, shelf, page, null);
                await press(/^Take off: kt-100$/u);
                strict_1.default.match(await said(), /Code kt-100 Record Top shelf/u);
                await press(/^Take off$/u);
                strict_1.default.match(await said(), /kt-100 is off Top shelf now\./u);
                await open(GUESTS, guest);
                await scan('kt-100');
                strict_1.default.match(await said(), /kt-100|not find|nothing/iu);
                strict_1.default.equal(await page.locator('[data-message="SCAN_NO_MATCH"]').count(), 1);
            });
            await t.test('two people put one code on two kettles at the same moment: one of them does', async () => {
                const other = await as('manager');
                const pages = [page, other];
                for (const [at, on] of pages.entries()) {
                    await open(KETTLES, [red, blue][at], on);
                    await press(/^Add a code$/u, on);
                    await typed(on.getByLabel(/^Code/u), 'KT-200', on);
                }
                // Where it was before is told, and only while it is free.
                await Promise.all(pages.map((on) => press(/^Add a code$/u, on)));
                const answers = await Promise.all(pages.map((on) => said(on)));
                strict_1.default.equal(answers.filter((one) => /KT-200 is on .* now\./u.test(one))
                    .length, 1, answers.join('\n'));
                strict_1.default.equal(answers.filter((one) => /already in use here, on another record/u.test(one)).length, 1, answers.join('\n'));
                const { rows } = await pool.query("SELECT count(*)::text AS live FROM platform.record_codes WHERE code_key='KT-200' AND removed_at IS NULL");
                strict_1.default.equal(rows[0].live, '1');
                await other.context().close();
            });
            await t.test('the same form twice at the same moment makes one code', async () => {
                await open(KETTLES, blue);
                await press(/^Make a code$/u);
                const form = page.locator('form[data-step-review]');
                const fields = await form
                    .locator('input[type="hidden"]')
                    .evaluateAll((all) => all.map((one) => [
                    one.name,
                    one.value,
                ]));
                const path = (await form.getAttribute('action'));
                const send = async () => (await fetch(new URL(path, app.baseUrl), {
                    method: 'POST',
                    headers: {
                        cookie: 'northstar-demo-actor=manager',
                        origin: new URL(app.baseUrl).origin,
                        'content-type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams(fields),
                })).text();
                const codes = (await Promise.all([send(), send()])).map((html) => /\b[0-9A-HJKMNP-TV-Z]{10}\b(?= was)/u.exec(html)?.[0]);
                strict_1.default.ok(codes[0]);
                strict_1.default.equal(codes[0], codes[1]);
                // Sent once more when the answer was lost: told, not done again.
                strict_1.default.match(await send(), new RegExp(`done already.*${codes[0]} was put on Blue kettle`, 'su'));
            });
            await t.test('the other company has the same code on a kettle of its own, and neither hears of the other', async () => {
                await open(KETTLES, theirs, page, second);
                await press(/^Add a code$/u);
                await typed(page.getByLabel(/^Code/u), 'KT-200');
                await press(/^Add a code$/u);
                strict_1.default.match(await said(), /KT-200 is on Their kettle now\./u);
                // Its former place is not told either: that was another company's.
                await open(KETTLES, theirs, page, second);
                await scan('KT-200');
                strict_1.default.equal(await heading(), 'Their kettle');
                await open(GUESTS, guest);
                await scan('KT-200');
                strict_1.default.match(await heading(), /^(?:Red|Blue) kettle$/u);
                // Their record, asked for with this company, takes no code.
                await open(KETTLES, theirs);
                strict_1.default.doesNotMatch(await said(), /Their kettle/u);
            });
            await t.test('a kettle that was removed still has its code: its page offers to take it off or move it, and nothing else', async () => {
                const old = await made(KETTLES, 'Old kettle');
                await open(KETTLES, old);
                await press(/^Add a code$/u);
                await typed(page.getByLabel(/^Code/u), 'KT-800');
                await press(/^Add a code$/u);
                const gone = await world.invoke(`${KETTLES}_archive`, {
                    recordId: old,
                    expectedRevision: 1,
                });
                strict_1.default.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
                // Put on the kettle that stays, it says where it is.
                await open(KETTLES, blue);
                await press(/^Add a code$/u);
                await typed(page.getByLabel(/^Code/u), 'KT-800');
                strict_1.default.match(await said(), /on another record already.*it can be moved here, or taken off\. Old kettle/u);
                await page
                    .locator('main')
                    .getByRole('link', { name: 'Old kettle' })
                    .click();
                await loaded();
                strict_1.default.equal(await heading(), 'Old kettle');
                strict_1.default.equal(await page
                    .locator('main button', {
                    hasText: /Add a code|Make a code/u,
                })
                    .count(), 0);
                // What does not fit beside the row stands behind its “…”.
                await part('Codes')
                    .locator('details')
                    .evaluateAll((all) => {
                    for (const one of all)
                        one.open = true;
                });
                strict_1.default.equal(await part('Codes').locator('td button').count(), 2, await part('Codes').innerText());
                await press(/^Move to another record: KT-800$/u);
                await typed(page.getByLabel('Search To'), 'Blue kettle');
                await page
                    .getByRole('combobox', { name: 'To' })
                    .selectOption({ label: 'Kettles: Blue kettle' });
                await press(/^Review$/u);
                await press(/^Move to another record$/u);
                strict_1.default.match(await said(), /KT-800 went from Old kettle to Blue kettle\./u);
                await open(GUESTS, guest);
                await scan('KT-800');
                strict_1.default.equal(await heading(), 'Blue kettle');
            });
            await t.test('a removed kettle of the other company is told to nobody here', async () => {
                const gone = await made(KETTLES, 'Their old kettle', second);
                await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordCodes.add(view, second, { entityId: `${N}entity.${KETTLES}`, recordId: gone }, 'KT-850'));
                const done = await world.invoke(`${KETTLES}_archive`, {
                    recordId: gone,
                    expectedRevision: 1,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                await open(GUESTS, guest);
                await scan('KT-850');
                strict_1.default.match(await said(), /Nothing matches that code/u);
                strict_1.default.doesNotMatch(await said(), /Their old/u);
                // Here it is free, and nothing says that it stands anywhere.
                await open(KETTLES, blue);
                await press(/^Add a code$/u);
                await typed(page.getByLabel(/^Code/u), 'KT-850');
                strict_1.default.doesNotMatch(await said(), /Their old|another record/u);
                await press(/^Add a code$/u);
                strict_1.default.match(await said(), /KT-850 is on Blue kettle now\./u);
            });
            await t.test('one kettle has the code, but the items cannot be read just now: a scan says so and opens nothing', async () => {
                const { rows } = await pool.query(`SELECT DISTINCT e->>'physicalTableName' AS name
                   FROM platform.release_artifact_blobs blob
                  CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') e
                  WHERE blob.artifact_kind = 'projectionChunk' AND e->>'entityId' = $1 AND e ? 'physicalTableName'`, [`${N}entity.item`]);
                const table = `north_star_module.${(0, pg_1.escapeIdentifier)(rows[0].name)}`;
                await open(GUESTS, guest);
                // An item could have it as its number: then the page would ask.
                await pool.query(`ALTER TABLE ${table} RENAME TO items_away`);
                try {
                    await page.locator('h1').first().click();
                    await (0, scanner_keys_js_1.scannerTypes)(page, 'KT-850');
                    await page
                        .locator('[data-scan-said]', {
                        hasText: 'could not be looked up',
                    })
                        .waitFor();
                    strict_1.default.equal(await heading(), 'Guest of the day');
                    await scan('KT-850');
                    strict_1.default.match(await said(), /That code could not be looked up.*Nothing was opened/u);
                    strict_1.default.doesNotMatch(await said(), /Nothing matches that code/u);
                }
                finally {
                    await pool.query(`ALTER TABLE north_star_module.items_away RENAME TO ${(0, pg_1.escapeIdentifier)(rows[0].name)}`);
                }
                await open(GUESTS, guest);
                await scan('KT-850');
                strict_1.default.equal(await heading(), 'Blue kettle');
            });
            await t.test('the owner names the part and the button her way, and takes one button off', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                await page
                    .getByRole('link', { name: 'Edit Add a code on Kettles' })
                    .first()
                    .click();
                await loaded();
                await page.getByLabel('Button label').fill('Stick a label on');
                await publish(page.getByRole('button', { name: 'Draft button' }));
                await page.goto(`${app.baseUrl}/?customize`);
                const choose = page.locator('#customize-layout-page');
                await choose.evaluate((element) => {
                    for (let up = element; up; up = up.parentElement)
                        if (up instanceof HTMLDetailsElement)
                            up.open = true;
                });
                await choose.selectOption(`${N}surface.${KETTLES}_detail/detail`);
                await page.getByRole('button', { name: 'Choose page' }).click();
                await loaded();
                const codes = page.locator('[data-layout-part]', {
                    has: page.locator('h2', { hasText: /^Codes$/u }),
                });
                await codes.locator('summary').first().click();
                await codes.locator('input[name="label"]').first().fill('Labels');
                await publish(codes.getByRole('button', { name: 'Save this part' }));
                await open(KETTLES, blue);
                strict_1.default.equal(await part('Codes').count(), 0);
                strict_1.default.match(await part('Labels').innerText(), /Made here/u);
                await press(/^Stick a label on$/u);
                strict_1.default.match(await said(), /Record Blue kettle/u);
                // Taken off, it is gone; the engine and the codes stay.
                await page.goto(`${app.baseUrl}/?customize`);
                await page
                    .getByRole('link', { name: 'Edit Make a code on Kettles' })
                    .first()
                    .click();
                await loaded();
                await publish(page.getByRole('button', { name: 'Draft retirement' }));
                await open(KETTLES, blue);
                strict_1.default.equal(await page
                    .locator('main button', { hasText: 'Make a code' })
                    .count(), 0);
                strict_1.default.match(await part('Labels').innerText(), /Made here/u);
            });
            await t.test('who may open kettles and not edit them sees the codes and no button, and a forged press does nothing', async () => {
                const { rowCount } = await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=statement_timestamp()
                   FROM platform.current_policy_memberships m
                  WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                    AND m.principal_id=$1 AND g.permission_id=$2 AND g.revoked_at IS NULL`, [
                    await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => Promise.resolve(view.principalId)),
                    `${N}permission.${KETTLES}_update`,
                ]);
                strict_1.default.ok(rowCount, 'the buyer had no such right before');
                const his = await as('buyer');
                await open(KETTLES, blue, his);
                strict_1.default.match(await part('Labels', his).innerText(), /Made here/u);
                strict_1.default.equal(await his
                    .locator('main')
                    .getByRole('button', {
                    name: /Stick a label|Take off|Move to|Make a code/u,
                })
                    .count(), 0);
                const answer = await fetch(his.url(), {
                    method: 'POST',
                    headers: {
                        cookie: 'northstar-demo-actor=buyer',
                        origin: new URL(app.baseUrl).origin,
                        'content-type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams({
                        stepButton: `${N}action.custom_add_code_${KETTLES}_detail`,
                        stepStage: 'review',
                        'ask:code': 'KT-900',
                    }),
                });
                strict_1.default.equal(answer.status, 403);
                strict_1.default.match(await answer.text(), /do not have the right to change the codes/u);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
