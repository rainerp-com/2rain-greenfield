"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-487 (estimate 200 s)
/**
 * NUMBER-OWN-1 on PostgreSQL, the other half: a number people typed until now
 * goes on by itself, a first number that is taken is refused in words, a type
 * every company shares has one series, somebody typing at the moment of the
 * switch cannot take a number twice, and a rollback takes nothing from anybody.
 *
 * Agreements and zones are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NUMBER = (0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.AGREEMENTS}_agreement_number`);
(0, node_test_1.default)('a typed number goes on by itself', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-numbering-typed', async ({ connection: c, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'own-numbering-typed',
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)(own_numbering_fixture_js_1.NUMBER_SETUP).changes.map(({ patch }) => patch)),
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const press = async (operation, input) => {
                const done = await world.invoke(operation, input);
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            const create = async (type, values) => (await world.create(type, values)).recordId;
            const agreement = (number) => create(own_numbering_fixture_js_1.AGREEMENTS, { agreement_number: number });
            const read = async (id) => (await world.read(own_numbering_fixture_js_1.AGREEMENTS, id)).values[NUMBER];
            const draft = (member) => service.draft(member, 'visualBuilder');
            const zone = async (name) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await press(`${own_numbering_fixture_js_1.ZONES}_create`, {
                    recordId,
                    values: { [(0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.ZONES}_name`)]: name },
                    relations: {},
                });
                return recordId;
            };
            const old = [
                await agreement('A-0149'),
                await agreement('Smith 7'),
                await agreement('Smith 7'),
                await agreement('a-0150'),
            ];
            const cancelled = await agreement('B-20260001');
            await press(`${own_numbering_fixture_js_1.AGREEMENTS}_archive`, {
                recordId: cancelled,
                expectedRevision: (await world.read(own_numbering_fixture_js_1.AGREEMENTS, cancelled)).revision,
            });
            await t.test('a first number that is taken already is refused, and the refusal says which to take', async () => {
                const low = await draft({
                    ...own_numbering_fixture_js_1.NUMBERED.agreements.draft(),
                    start: '0101',
                });
                strict_1.default.equal(low.status, 'refused');
                strict_1.default.match(low.message, /A-0150 is already in “Agreement number” \(archived records count too\), so the numbers cannot start at A-0101\. Start at 0151 or higher, choose other letters, or correct that number first if it is a mistake\./u);
                // Far off, on an archived record.
                const far = await draft({
                    ...own_numbering_fixture_js_1.NUMBERED.agreements.draft(),
                    prefix: 'B',
                    start: '0001',
                });
                strict_1.default.match(far.message, /B-20260001 is already in “Agreement number”.*Start at 20260002 or higher/u);
            });
            await t.test('who types at the moment of the switch cannot take a number the series then gives', async () => {
                const change = await draft(own_numbering_fixture_js_1.NUMBERED.agreements.draft());
                strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
                await service.approve(change.patchId);
                const typed = {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [NUMBER]: 'A-0151' },
                    relations: {},
                };
                const { rows } = await pool.query(`SELECT DISTINCT table_name AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`);
                let companies = '';
                for (const { name } of rows)
                    if ((await pool.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`, [agent_world_js_1.COMPANY])).rowCount)
                        companies ||= name;
                const late = {
                    ...typed,
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: { [NUMBER]: 'A-0152' },
                };
                const holder = await pool.connect();
                const lateAnswer = await app.runtime.entry.run(MANAGER, async (view) => {
                    const pressed = (input) => app.runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: `${proof_names_js_1.N}operation.${own_numbering_fixture_js_1.AGREEMENTS}_create`,
                        input: input,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: null,
                    }, app.runtime.operationMediation.issueInvocation(view, 'UI'));
                    // One save by the old release stands in the middle of its work...
                    await holder.query('BEGIN');
                    await holder.query(`SELECT 1 FROM north_star_module."${companies}" WHERE record_id = $1 FOR UPDATE`, [agent_world_js_1.COMPANY]);
                    const inFlight = pressed(typed);
                    await new Promise((resolve) => setTimeout(resolve, 300));
                    const live = service.activate(change.patchId);
                    await new Promise((resolve) => setTimeout(resolve, 700));
                    await holder.query('ROLLBACK');
                    strict_1.default.equal((await inFlight).outcome, 'succeeded');
                    strict_1.default.equal((await live).status, 'activated');
                    // ...and one page of the old release is sent after the switch.
                    return pressed(late).then(({ outcome }) => outcome, (error) => String(error));
                });
                holder.release();
                strict_1.default.notEqual(lateAnswer, 'succeeded');
                strict_1.default.equal(await read(typed.recordId), 'A-0151');
                const next = await create(own_numbering_fixture_js_1.AGREEMENTS, { place: 'Yard' });
                strict_1.default.equal(await read(next), 'A-0152');
            });
            await t.test('typed numbers stay as they are; new ones differ from every one', async () => {
                strict_1.default.deepEqual(await Promise.all(old.map(read)), [
                    'A-0149',
                    'Smith 7',
                    'Smith 7',
                    'a-0150',
                ]);
                const made = await Promise.all(['Shop', 'Site', 'Dock'].map((place) => create(own_numbering_fixture_js_1.AGREEMENTS, { place })));
                strict_1.default.deepEqual((await Promise.all(made.map(read))).sort(), [
                    'A-0153',
                    'A-0154',
                    'A-0155',
                ]);
            });
            await t.test('a type every company shares has one series, and a rollback keeps every number', async () => {
                const north = await zone('North');
                const change = await draft(own_numbering_fixture_js_1.NUMBERED.zones.draft());
                strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
                await service.approve(change.patchId);
                strict_1.default.equal((await service.activate(change.patchId)).status, 'activated');
                const zoneNumber = async (id) => (await world.read(own_numbering_fixture_js_1.ZONES, id)).values[(0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.ZONES}_zone_number`)] ?? null;
                const east = await zone('East');
                strict_1.default.equal(await zoneNumber(north), null);
                strict_1.default.equal(await zoneNumber(east), 'Z-1');
                strict_1.default.equal(await zoneNumber(await zone('South')), 'Z-2');
                // Back to the release before: nobody loses a number, work goes on.
                await service.rollback();
                const west = await zone('West');
                await press(`${own_numbering_fixture_js_1.ZONES}_update`, {
                    recordId: west,
                    expectedRevision: 1,
                    patch: { [(0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.ZONES}_name`)]: 'Far west' },
                });
                strict_1.default.equal((await world.read(own_numbering_fixture_js_1.ZONES, west)).revision, 2);
                const again = await create(own_numbering_fixture_js_1.AGREEMENTS, { place: 'Quay' });
                strict_1.default.equal(await read(again), 'A-0156');
                // The change once more: the numbers are still there, and it says so.
                const back = await draft(own_numbering_fixture_js_1.NUMBERED.zones.draft());
                strict_1.default.match(back.message ?? '', /Z-2 is already in “Zone number”.*Start at 3 or higher/u);
            });
        }
        finally {
            await close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
