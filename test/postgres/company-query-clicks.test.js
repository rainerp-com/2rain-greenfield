"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-634 (estimate 330 s)
/**
 * CODE-READ-1 by clicking, in a real browser: a pottery, a trade no code names,
 * writes its own query in Customize, tries it with its own kilns, reads what it
 * does, puts it live, and takes it off again. Nothing of it was made by us.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
(0, node_test_1.default)('a pottery writes, tries, publishes and takes off a query of its own', async () => {
    const compiledApplication = (0, company_query_fixture_js_1.tradesRelease)();
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('company-query-clicks', compiledApplication);
    // Long ago by any calendar: the page says days, the test only the kiln.
    await w.made(company_query_fixture_js_1.KILN, {
        name: 'Tall kiln',
        kind: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.KILN}_kind_gas`),
        last_fired: '2020-01-10',
    });
    await w.made(company_query_fixture_js_1.KILN, { name: 'New kiln', kind: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.KILN}_kind_gas`) });
    await w.made(company_query_fixture_js_1.REQUEST, {
        name: 'Forty bowls',
        kind: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.REQUEST}_kind_gas`),
        day: '2020-02-01',
        answer: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.REQUEST}_answer_refused`),
    });
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication,
    });
    const { page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
    const publish = async () => {
        await page.getByRole('button', { name: 'Approve', exact: true }).click();
        await page.getByRole('button', { name: 'Activate now' }).click();
        await page.locator('[data-customize-result="activated"]').waitFor();
    };
    const live = () => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const queries = await app.runtime.companyQueries(view);
        return queries.ask({
            plan: queries.of('cold-kilns'),
            company: agent_world_js_1.COMPANY,
        });
    });
    try {
        page.setDefaultTimeout(180_000);
        await page.goto(`${app.baseUrl}/?customize`);
        await page.getByRole('button', { name: 'Set up a calculation' }).click();
        const { compiled, ...query } = (0, company_query_fixture_js_1.coldKilns)();
        void compiled;
        const { uses, draws, ...typed } = (0, index_js_1.logicBlockForm)(query);
        strict_1.default.equal(uses + draws, '');
        const form = page.locator('[data-customize-form="logicBlock"]');
        for (const [name, value] of Object.entries(typed))
            await form.locator(`[name="${name}"]`).fill(value);
        await form
            .getByRole('button', { name: 'Try it with your records' })
            .click();
        const rows = page.locator('[data-query-trial="done"]');
        await rows.waitFor();
        const tried = await rows.innerText();
        strict_1.default.match(tried, /1 row, as you may see them/u);
        strict_1.default.match(tried, /Tall kiln/u);
        strict_1.default.doesNotMatch(tried, /New kiln/u);
        await form.getByRole('button', { name: 'Draft calculation' }).click();
        const said = (await page.locator('[data-customize-diff]').innerText()).replace(/\s+/gu, ' ');
        strict_1.default.match(said, /Adds query “Cold kilns while we refused a firing”/u);
        strict_1.default.match(said, /only where Answer \([^)]*\) is Refused/u);
        strict_1.default.match(said, /It changes nothing/u);
        // The rows of the trial are in no text that is stored.
        strict_1.default.doesNotMatch(said, /Tall kiln/u);
        await publish();
        const answer = await live();
        strict_1.default.ok(answer.outcome === 'done', JSON.stringify(answer));
        strict_1.default.deepEqual(answer.rows.map(({ titles }) => titles.kiln), ['Tall kiln']);
        await page.goto(`${app.baseUrl}/?customize`);
        await page
            .locator('[data-program="cold-kilns"]')
            .getByRole('button', { name: 'Take off' })
            .click();
        await publish();
        const gone = await live();
        strict_1.default.ok(gone.outcome === 'refused');
        strict_1.default.equal(gone.reason, 'idle');
    }
    finally {
        await close();
        await app.close();
    }
});
