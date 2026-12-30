"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-486 (estimate 200 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: a type with many records is numbered too. The
 * table holds 12,000 jobs of this company and as many of another customer
 * before anybody asks for numbers; the change is drafted, approved and goes
 * live, a new field and a typed one alike, and the next record gets the next
 * number. No index is built and no limit of the storage step is raised.
 *
 * Jobs and agreements are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const many_rows_js_1 = require("../helpers/many-rows.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ANOTHER = `'00000000-0000-4000-8000-00000000beef'::uuid`;
(0, node_test_1.default)('a type with many records is numbered', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-numbering-large', async ({ connection: c, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'own-numbering-large',
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)(own_numbering_fixture_js_1.NUMBER_SETUP).changes.map(({ patch }) => patch)),
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const publish = async (member) => {
                const change = await service.draft(member, 'visualBuilder');
                strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
                await service.approve(change.patchId);
                strict_1.default.equal((await service.activate(change.patchId)).status, 'activated');
            };
            const { recordId } = await world.create(own_numbering_fixture_js_1.JOBS, { title: 'Old' });
            const jobs = await (0, many_rows_js_1.tableOf)(pool, recordId);
            await (0, many_rows_js_1.manyRows)(pool, jobs, 12_000);
            await (0, many_rows_js_1.manyRows)(pool, jobs, 10_001, { tenant_id: ANOTHER });
            await t.test('in a new field, called by it', async () => {
                await publish(own_numbering_fixture_js_1.NUMBERED.jobs.draft());
                const made = await world.create(own_numbering_fixture_js_1.JOBS, { title: 'New' });
                strict_1.default.equal((await world.read(own_numbering_fixture_js_1.JOBS, made.recordId)).values[(0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_job_number`)], 'J-0101');
                const offer = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, engine_press_js_1.numbersOf)(app.runtime, own_numbering_fixture_js_1.JOBS, agent_world_js_1.COMPANY).offer(view));
                strict_1.default.ok(offer && offer !== 'notAllowed');
                strict_1.default.equal(offer.count, 12_001);
                strict_1.default.equal(offer.last, 'J-12102');
            });
            await t.test('in the field people typed in', async () => {
                const typed = await world.create(own_numbering_fixture_js_1.AGREEMENTS, {
                    agreement_number: 'A-0009',
                });
                const agreements = await (0, many_rows_js_1.tableOf)(pool, typed.recordId);
                const number = agreements.columns.find((name) => agreements.row[name] === 'A-0009');
                await (0, many_rows_js_1.manyRows)(pool, agreements, 12_000, {
                    [number]: `'A-' || (1000 + n)`,
                });
                // Another customer's higher number is not this one's.
                await (0, many_rows_js_1.manyRows)(pool, agreements, 10_001, {
                    tenant_id: ANOTHER,
                    [number]: `'A-' || (900000 + n)`,
                });
                await publish({
                    ...own_numbering_fixture_js_1.NUMBERED.agreements.draft(),
                    start: '13001',
                    name: 'yes',
                });
                const made = await world.create(own_numbering_fixture_js_1.AGREEMENTS, { place: 'Yard' });
                strict_1.default.equal((await world.read(own_numbering_fixture_js_1.AGREEMENTS, made.recordId)).values[(0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.AGREEMENTS}_agreement_number`)], 'A-13001');
            });
            await t.test('taken off again, and found by its number before and after', async () => {
                const finds = async () => {
                    const page = await fetch(`${app.baseUrl}/?surface=northstar.app:surface.${own_numbering_fixture_js_1.JOBS}_list&q=j-0101`, { headers: { cookie: 'northstar-demo-actor=manager' } });
                    const html = await page.text();
                    strict_1.default.equal(page.status, 200);
                    strict_1.default.match(html, /J-0101/u, 'the number finds nothing');
                    strict_1.default.doesNotMatch(html, />Old</u, 'the search finds all');
                };
                await finds();
                await publish(own_numbering_fixture_js_1.NUMBERED.jobsStop.draft());
                await finds();
            });
        }
        finally {
            await close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
