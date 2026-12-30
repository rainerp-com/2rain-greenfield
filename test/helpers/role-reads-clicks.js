"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.technicianShop = technicianShop;
exports.technicianClicks = technicianClicks;
exports.technicianFiles = technicianFiles;
/**
 * READ-SCOPE-1: the clicks of the technician, apart from the company they are
 * made in, so that both can be run alone.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("./happened-world.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const role_reads_world_js_1 = require("./role-reads-world.js");
const RATE = (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.TASK}_rate`);
const CHOICES = [(0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE), (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.TASK, RATE), role_reads_fixture_js_1.ownJobs];
const FIGURES = /731\.25|168\.75/u;
async function technicianShop() {
    const w = await (0, role_reads_world_js_1.roleReadsWorld)('role-reads-clicks', ...CHOICES);
    const machine = await w.made(role_reads_fixture_js_1.MACHINE, {
        name: 'Loader',
        purchase_price: '731.25',
        sell_price: '900',
        remark: 'In the yard',
    });
    const job = async (name, value, technician) => {
        const id = await w.made(role_reads_fixture_js_1.JOB, { name, value }, { machine, technician });
        await w.made(role_reads_fixture_js_1.TASK, { line_number: '1', what: `Task of ${name}`, hours: '2', rate: '417.35' }, { parent: id });
        return {
            id,
            visit: await w.made(role_reads_fixture_js_1.VISIT, { name: `Visit ${value}` }, { job: id }),
        };
    };
    const his = await job('Alpha', '200', w.ben.worker);
    const hers = await job('Bravo', '3000', w.ana.worker);
    // The demo's own scanner, so that files can be added.
    await w.admin.query(`ALTER DATABASE ${new URL(w.world.databaseUrl).pathname.slice(1)} SET north_star.isolated_document_demo = 'on'`);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        documentDemoScanner: true,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: (0, role_reads_fixture_js_1.roleReadsRelease)(...CHOICES),
    });
    return {
        w,
        machine,
        his,
        hers,
        baseUrl: app.baseUrl,
        end: () => app.close(),
    };
}
async function technicianClicks({ w, machine, his, hers, baseUrl, }) {
    // The second start of the application gave the demo roles their own names.
    await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
    const { o, page, close } = await (0, happened_world_js_1.clicksOn)(baseUrl);
    const at = (surface, more = {}) => {
        const local = surface.replace(/_(?:list|detail|form)$/u, '');
        const query = surface.endsWith('_list') ? `${local}_list` : `${local}_get`;
        return `${baseUrl}/?${new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${surface}`,
            [`${agent_world_js_1.NS}:parameter.${query}_legal_entity_scope`]: agent_world_js_1.COMPANY,
            ...more,
        }).toString()}`;
    };
    const signIn = (actor) => page
        .context()
        .addCookies([
        { name: 'northstar-demo-actor', value: actor, url: baseUrl },
    ]);
    /** What stands around a figure on the page as it was sent, or nothing. */
    const leak = async () => /.{0,160}(?:731\.25|168\.75).{0,80}/su.exec(await page.content())?.[0] ??
        null;
    const html = () => page.content();
    try {
        // The owner's pages show the figures, so that their absence means something.
        await o.visit(at(`${role_reads_fixture_js_1.MACHINE}_detail`, { record: machine }));
        strict_1.default.match(await html(), /731\.25/u);
        await signIn('buyer');
        await o.visit(at(`${role_reads_fixture_js_1.MACHINE}_list`));
        strict_1.default.match(await o.text(), /Loader/u);
        strict_1.default.equal(await leak(), null);
        strict_1.default.match(await page.locator('[data-withheld-fields]').innerText(), /Purchase price, Margin: not shown for your role\./u);
        // A list the company built offers no download; its address gives none.
        const file = await page
            .context()
            .request.get(at(`${role_reads_fixture_js_1.MACHINE}_list`, { export: 'csv' }));
        strict_1.default.doesNotMatch(await file.text(), FIGURES);
        // The record: neither the price, nor a total over everybody's jobs.
        await o.open('Loader');
        strict_1.default.equal(await leak(), null);
        strict_1.default.match(await page.locator('[data-withheld-fields]').innerText(), /not shown for your role/u);
        // An address that sorts by the hidden price tells nothing.
        const sorted = await page
            .context()
            .request.get(at(`${role_reads_fixture_js_1.MACHINE}_list`, { sort: `-${role_reads_fixture_js_1.PRICE}` }));
        strict_1.default.doesNotMatch(await sorted.text(), FIGURES);
        // The form does not offer it, and saving leaves it alone.
        await o.visit(at(`${role_reads_fixture_js_1.MACHINE}_form`, { record: machine }));
        strict_1.default.equal(await page.locator(`[name="value:${role_reads_fixture_js_1.PRICE}"]`).count(), 0);
        strict_1.default.equal(await leak(), null);
        await o.fill('Remark', 'At the gate');
        await o.press('Save');
        const saved = (await w.get(w.ana, role_reads_fixture_js_1.MACHINE, machine));
        strict_1.default.equal(saved.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_remark`)], 'At the gate');
        strict_1.default.equal(Number(saved.values[role_reads_fixture_js_1.PRICE]), 731.25);
        // Jobs: only the technician's own; a visit to another one names none.
        await o.visit(at(`${role_reads_fixture_js_1.JOB}_list`));
        strict_1.default.match(await o.text(), /Alpha/u);
        strict_1.default.doesNotMatch(await html(), /Bravo/u);
        await o.visit(at(`${role_reads_fixture_js_1.VISIT}_detail`, { record: hers.visit }));
        strict_1.default.match(await o.text(), /not visible to you/u);
        strict_1.default.equal(new RegExp(`.{0,200}(?:Bravo|${hers.id}).{0,60}`, 'su').exec(await html())?.[0], undefined);
        const other = await page
            .context()
            .request.get(at(`${role_reads_fixture_js_1.JOB}_detail`, { record: hers.id }));
        strict_1.default.doesNotMatch(await other.text(), /Bravo|3,?000/u);
        // Saving a line does not empty the rate that is not shown to him.
        await o.visit(at(`${role_reads_fixture_js_1.JOB}_form`, { record: his.id }));
        strict_1.default.doesNotMatch(await html(), /417\.35/u);
        await page.getByLabel('Line 1 hours', { exact: true }).fill('3');
        await o.press('Save draft');
        const [line] = (await w.list(w.ana, role_reads_fixture_js_1.TASK, {
            parentScope: {
                recordId: his.id,
                relationId: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.TASK}_parent`),
            },
        })).records;
        strict_1.default.equal(Number(line.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.TASK}_hours`)]), 3);
        strict_1.default.equal(Number(line.values[RATE]), 417.35);
        // A new job starts with the technician, and says what naming another means.
        await o.visit(at(`${role_reads_fixture_js_1.JOB}_form`));
        strict_1.default.match(await page.locator('[data-own-records]').innerText(), /shows you only the records that name you as “Technician”\. If you name somebody else there, or nobody, you will not see this one any more once it is saved\./u);
        const name = `Charlie ${(0, node_crypto_1.randomUUID)().slice(0, 8)}`;
        await o.fill('Name', name);
        await o.fill('Value', '5');
        await page.getByLabel('Line 1 what', { exact: true }).fill('Look');
        await page.getByLabel('Line 1 hours', { exact: true }).fill('1');
        await o.press('Save draft');
        const mine = await w.list(w.ben, role_reads_fixture_js_1.JOB, { search: name });
        strict_1.default.equal(mine.records.length, 1, await o.text());
        // The choice is taken away and made again while the page stands open.
        await o.visit(at(`${role_reads_fixture_js_1.MACHINE}_detail`, { record: machine }));
        strict_1.default.equal(await leak(), null);
        await w.roleKey(w.ben, null);
        await o.reload();
        strict_1.default.match(await html(), /731\.25/u);
        await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
        await o.reload();
        strict_1.default.equal(await leak(), null);
        // The owner's own choice, in Customize, while that page stands open.
        const draft = async (on, ...ticks) => {
            await page.goto(`${baseUrl}/?customize`);
            const form = page.locator('form', {
                has: page.locator('input[name="changeKind"]'),
                hasText: 'What a role does not see',
            });
            await form.locator('select[name="offer"]').selectOption({ label: on });
            await form.getByRole('button', { name: 'Continue' }).click();
            for (const tick of ticks)
                await page.getByLabel(tick, { exact: true }).check();
            await page.getByRole('button', { name: 'Draft change' }).click();
            await page.waitForLoadState('load', { timeout: 180_000 });
            return page.locator('body').innerText();
        };
        await signIn('manager');
        strict_1.default.match(await draft('Technician: Jobs', 'Value'), /“Value” cannot be hidden from “Technician”: it must be filled in when a record is added/u);
        strict_1.default.match(await draft('Technician: Machines', 'Purchase price (hidden now)', 'Remark'), /Access change: “Technician” no longer sees “Remark” of Machines\./u);
        for (const step of ['Approve', 'Activate now']) {
            await page
                .getByRole('button', { name: step, exact: true })
                .first()
                .click({ timeout: 180_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
        }
        // Going live names the demo's own roles anew; the person's is as it was.
        await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
        await signIn('buyer');
        await o.visit(at(`${role_reads_fixture_js_1.MACHINE}_detail`, { record: machine }));
        strict_1.default.doesNotMatch(await html(), /At the gate/u);
        strict_1.default.equal(await leak(), null);
        strict_1.default.match(await page.locator('[data-withheld-fields]').innerText(), /Remark/u);
    }
    finally {
        await close();
    }
}
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGOoBwAAgQCA05RTSgAAAABJRU5ErkJggg==', 'base64');
/** Ben's role may open files as Ana's may. */
async function technicianFiles({ w, his, hers, baseUrl, }) {
    await w.admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     SELECT DISTINCT g.tenant_id, g.environment_id, b.role_id, g.permission_id, g.resource_id
       FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
       JOIN platform.current_policy_memberships b USING (tenant_id, environment_id)
      WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $3 AND b.principal_id = $4
        AND g.permission_id LIKE 'northstar.documents:permission.%'
        AND m.revoked_at IS NULL AND b.revoked_at IS NULL AND g.revoked_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.current_policy_permission_grants h
             WHERE (h.tenant_id, h.environment_id, h.role_id, h.permission_id) = (g.tenant_id, g.environment_id, b.role_id, g.permission_id)
               AND h.revoked_at IS NULL)`, [w.tenant, w.environment, w.ana.principal, w.ben.principal]);
    await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
    const ask = (actor, record, more, body) => fetch(`${baseUrl}/documents?${new URLSearchParams({
        surface: `${agent_world_js_1.NS}:surface.${role_reads_fixture_js_1.JOB}_detail`,
        record,
        company: agent_world_js_1.COMPANY,
        ...more,
    }).toString()}`, {
        headers: {
            cookie: `northstar-demo-actor=${actor}`,
            origin: baseUrl,
            ...(body && { 'content-type': 'image/png' }),
        },
        ...(body && { method: 'POST', body: new Uint8Array(body) }),
    });
    const added = async (record, fileName) => {
        const answer = await ask('manager', record, { mode: 'upload', retryKey: (0, node_crypto_1.randomUUID)(), fileName }, PIXEL);
        strict_1.default.equal(answer.status, 201, await answer.clone().text());
        const file = (await answer.json());
        return { mode: 'download', link: file.linkId, version: file.versionId };
    };
    const ofHis = await added(his.id, 'alpha.png');
    const ofHers = await added(hers.id, 'bravo.png');
    const status = async (...asked) => {
        const answer = await ask(...asked);
        return [answer.status, (await answer.text()).includes('bravo')];
    };
    // Ana opens both; Ben the one of his own job, so he may open files.
    strict_1.default.deepEqual(await status('manager', hers.id, ofHers), [200, false]);
    strict_1.default.deepEqual(await status('buyer', his.id, ofHis), [200, false]);
    strict_1.default.equal((await ask('buyer', his.id, { mode: 'list' })).status, 200);
    // Hers: not listed, not opened by its ID, nor by its ID beside his own job.
    const none = [404, false];
    strict_1.default.deepEqual(await status('buyer', hers.id, { mode: 'list' }), none);
    strict_1.default.deepEqual(await status('buyer', hers.id, ofHers), none);
    strict_1.default.deepEqual(await status('buyer', his.id, ofHers), none);
}
