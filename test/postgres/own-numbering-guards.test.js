"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-438 (estimate 130 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: the promises a wrong number would break in
 * silence, each by itself. Two companies never share a series; many people at
 * once never get one number twice, also where the database has no unique key
 * to stop them; an archived record's number is not given again; and "Give
 * numbers" goes from the oldest record on, over more than one press.
 *
 * Jobs and agreements are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const active_numbering_js_1 = require("../../packages/postgres-provider/src/active-numbering.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const NUMBER = (0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_job_number`);
/** Shared by every company, so no company's row makes two people wait for each
 * other; and called by a field that was there, so no unique key helps either. */
const DEPOTS = 'custom_depots';
const DEPOT_STEPS = [
    {
        name: 'Depots, shared by every company',
        draft: () => ({
            kind: 'addRecordType',
            label: 'Depots',
            companyOwnership: 'tenantShared',
            fields: [
                { label: 'Depot number', type: 'text', required: true },
                { label: 'Place', type: 'text', required: false },
            ],
        }),
    },
    {
        name: 'Depots are numbered',
        draft: () => ({
            kind: 'declareNumbering',
            entity: `${proof_world_js_1.N}entity.${DEPOTS}`,
            numberField: (0, proof_world_js_1.field)(`${DEPOTS}_depot_number`),
            prefix: 'D',
            start: '0011',
            earlier: 'keep',
        }),
    },
];
(0, node_test_1.default)('numbers that would be wrong in silence', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-numbering-guards', async ({ connection: c, pool }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)([
                ...own_numbering_fixture_js_1.NUMBER_SETUP,
                own_numbering_fixture_js_1.NUMBERED.jobs,
                own_numbering_fixture_js_1.NUMBERED.agreements,
                ...DEPOT_STEPS,
            ]).changes.map(({ patch }) => patch)),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'own-numbering-guards',
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const company = async (code) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await world.invoke('legal_entity_create', {
                    recordId,
                    values: {
                        [(0, proof_world_js_1.field)('legal_entity_code')]: code,
                        [(0, proof_world_js_1.field)('legal_entity_name')]: `Company ${code}`,
                        [(0, proof_world_js_1.field)('legal_entity_is_default')]: false,
                        [(0, proof_world_js_1.field)('legal_entity_status')]: `${proof_world_js_1.N}option.legal_entity_status_active`,
                    },
                });
                return recordId;
            };
            const make = async (type, of, values) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await world.invoke(`${type}_create`, {
                    recordId,
                    ...(of === null ? {} : { legalEntityId: of }),
                    values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                        (0, proof_world_js_1.field)(`${type}_${k}`),
                        v,
                    ])),
                    relations: {},
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                return { recordId, values: done.readBack.values };
            };
            const job = async (of, title = 'Job') => {
                const { recordId, values } = await make(own_numbering_fixture_js_1.JOBS, of, { title });
                return { recordId, number: values[NUMBER] };
            };
            await t.test('two companies count apart', async () => {
                const [one, two] = [await company('G-1'), await company('G-2')];
                const given = [];
                for (const of of [one, one, one, two, one, two])
                    given.push((await job(of)).number);
                strict_1.default.deepEqual(given, [
                    'J-0101',
                    'J-0102',
                    'J-0103',
                    'J-0101',
                    'J-0104',
                    'J-0102',
                ]);
            });
            await t.test('twelve people at once get twelve numbers, with no unique key to help', async () => {
                const of = await company('G-3');
                const given = await Promise.all(Array.from({ length: 12 }, async (_, at) => (await make(own_numbering_fixture_js_1.AGREEMENTS, of, {
                    place: `Place ${String(at)}`,
                })).values[(0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.AGREEMENTS}_agreement_number`)]));
                strict_1.default.deepEqual(given.toSorted(), Array.from({ length: 12 }, (_, at) => `A-0${String(151 + at)}`), 'two people of one company got one number');
            });
            await t.test('twelve people at once in a type every company shares: twelve numbers, with nothing but the lock', async () => {
                const given = await Promise.all(Array.from({ length: 12 }, async (_, at) => (await make(DEPOTS, null, { place: `Yard ${String(at)}` }))
                    .values[(0, proof_world_js_1.field)(`${DEPOTS}_depot_number`)]));
                strict_1.default.deepEqual(given.toSorted(), Array.from({ length: 12 }, (_, at) => `D-00${String(11 + at)}`), 'two people got one number');
            });
            await t.test('the number of an archived record is not given again', async () => {
                const of = await company('G-4');
                await job(of);
                const last = await job(of);
                strict_1.default.equal(last.number, 'J-0102');
                const done = await world.invoke(`${own_numbering_fixture_js_1.JOBS}_archive`, {
                    recordId: last.recordId,
                    expectedRevision: 1,
                });
                strict_1.default.equal(done.outcome, 'succeeded');
                strict_1.default.equal((await job(of)).number, 'J-0103');
            });
            await t.test('a number that is there is never written over, whoever asks', async () => {
                const { recordId, number } = await job(agent_world_js_1.COMPANY);
                const answer = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => {
                    const assigned = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find(({ operationId }) => operationId === `${proof_world_js_1.N}operation.${own_numbering_fixture_js_1.JOBS}_create`).inputContract.assignedFields[0];
                    const operationId = `${proof_world_js_1.N}operation.${own_numbering_fixture_js_1.JOBS}_update`;
                    const input = { recordId, expectedRevision: 1, patch: {} };
                    // What the press does, for a record that needs none.
                    return (0, active_numbering_js_1.runNumbering)({
                        entityId: `${proof_world_js_1.N}entity.${own_numbering_fixture_js_1.JOBS}`,
                        recordId,
                        field: assigned,
                        number: 9000n,
                    }, () => app.runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: null,
                    }, app.runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY))).then((done) => `saved ${String(done.readBack?.values[NUMBER])}`, (error) => error.code);
                });
                strict_1.default.doesNotMatch(String(answer), /saved/u, 'a number that was there is written over');
                strict_1.default.equal((await world.read(own_numbering_fixture_js_1.JOBS, recordId)).values[NUMBER], number);
            });
            await t.test('old records get theirs oldest first, over two presses, a fault included, and the last press says there are none left', async () => {
                const of = await company('G-5');
                // Their IDs run against the order they were made in.
                const ids = Array.from({ length: 3 }, () => (0, node_crypto_1.randomUUID)())
                    .toSorted()
                    .reverse();
                for (const recordId of ids)
                    strict_1.default.equal((await world.invoke(`${own_numbering_fixture_js_1.JOBS}_create`, {
                        recordId,
                        legalEntityId: of,
                        values: { [(0, proof_world_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_title`)]: 'Old' },
                        relations: {},
                    })).outcome, 'succeeded');
                const { rows: tables } = await pool.query(`SELECT DISTINCT table_name AS name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND column_name = 'legal_entity_id'`);
                let table = '';
                for (const { name } of tables)
                    if (!table &&
                        (await pool.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`, [ids[0]])).rowCount)
                        table = name;
                const { rows: columns } = await pool.query(`SELECT column_name AS name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`, [table]);
                const [row] = (await pool.query(`SELECT * FROM north_star_module."${table}" WHERE record_id = $1`, [ids[0]])).rows;
                const number = columns.find(({ name }) => row[name] === 'J-0101');
                strict_1.default.ok(number, 'a new company did not start at J-0101');
                // As they were before the type was numbered, and 57 more.
                await pool.query(`UPDATE north_star_module."${table}" SET "${number.name}" = NULL WHERE legal_entity_id = $1`, [of]);
                const list = columns.map(({ name }) => `"${name}"`).join(', ');
                await pool.query(`INSERT INTO north_star_module."${table}" (${list})
               SELECT ${columns.map(({ name }) => (name === 'record_id' ? 'gen_random_uuid()' : `one."${name}"`)).join(', ')}
                 FROM north_star_module."${table}" one, generate_series(1, 82)
                WHERE one.record_id = $1`, [ids[0]]);
                const page = (0, engine_press_js_1.listPress)(app.baseUrl, { cookie: 'northstar-demo-actor=manager' }, own_numbering_fixture_js_1.JOBS, of);
                const numbers = (0, engine_press_js_1.numbersOf)(app.runtime, own_numbering_fixture_js_1.JOBS, of);
                const asManager = (run) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
                // 85 at first. The time of a press is used up at every look at
                // the clock, so a press ends after one part, or after two.
                const parts = async (many, run) => {
                    const now = performance.now.bind(performance);
                    let late = 0;
                    const clock = t.mock.method(performance, 'now', () => now() + (late += 4_000 / many));
                    try {
                        return await run();
                    }
                    finally {
                        clock.mock.restore();
                    }
                };
                // An answer that does not show the number, as for somebody who
                // may not see the field, still moves on to the next number.
                const gateway = app.runtime.operationGateway;
                const shown = gateway.invoke.bind(gateway);
                const blind = t.mock.method(gateway, 'invoke', async (...asked) => {
                    const done = await shown(...asked);
                    const { [NUMBER]: _hidden, ...values } = done.readBack?.values ?? {};
                    void _hidden;
                    return {
                        ...done,
                        readBack: done.readBack && { ...done.readBack, values },
                    };
                });
                const unseen = await parts(1, () => asManager(numbers.give));
                blind.mock.restore();
                strict_1.default.ok(unseen && typeof unseen === 'object');
                strict_1.default.deepEqual([unseen.given, unseen.first, unseen.last, unseen.leftOut], [25, null, null, {}], 'numbers nobody was shown were not counted');
                const first = await parts(2, () => asManager(numbers.give));
                strict_1.default.ok(first && typeof first === 'object');
                strict_1.default.deepEqual([first.given, first.first, first.last, first.leftOut], [50, 'J-0126', 'J-0175', {}]);
                strict_1.default.ok(first.next && !first.stopped);
                const oldest = [];
                for (const id of ids)
                    oldest.push((await pool.query(`SELECT "${number.name}" AS number FROM north_star_module."${table}" WHERE record_id = $1`, [id])).rows[0].number);
                strict_1.default.deepEqual(oldest, ['J-0101', 'J-0102', 'J-0103'], 'not the oldest first');
                // A fault at one record: what was given before it stays given,
                // and the page says how many, and that it stopped.
                const { rows: blank } = await pool.query(`SELECT record_id::text AS id FROM north_star_module."${table}"
                  WHERE legal_entity_id = $1 AND "${number.name}" IS NULL ORDER BY record_id::text COLLATE "C"`, [of]);
                strict_1.default.equal(blank.length, 10);
                await pool.query(`CREATE FUNCTION public.fault() RETURNS trigger LANGUAGE plpgsql AS $f$
                 BEGIN RAISE EXCEPTION 'a fault'; END $f$;
                 CREATE TRIGGER fault BEFORE UPDATE ON north_star_module."${table}"
                   FOR EACH ROW WHEN (OLD.record_id = '${blank[6].id}') EXECUTE FUNCTION public.fault()`);
                // The yes of the first part goes on, over the page.
                const goOn = () => page.post({
                    stepButton: page.actionId,
                    stepStage: 'confirm',
                    stepCarry: first.next.carry,
                    stepDigest: first.next.digest,
                    stepKey: (0, node_crypto_1.randomUUID)(),
                });
                const stopped = (await goOn()).html;
                strict_1.default.match((0, proof_world_js_1.words)(stopped), /56 records got their number: J-0126 to J-0181\. It stopped there because of a fault\. What was given stays\. Press again to go on\./u);
                strict_1.default.doesNotMatch(stopped, /<form[^>]*data-step-go-on/u);
                strict_1.default.match((0, proof_world_js_1.words)((await page.open()).html), /4 records of “Jobs”.*Number none J-0182 to J-0185/u);
                await pool.query(`DROP TRIGGER fault ON north_star_module."${table}"`);
                strict_1.default.match((0, proof_world_js_1.words)((await page.yes()).html), /4 records got their number: J-0182 to J-0185\. Every record has its number\./u);
                strict_1.default.equal((await job(of)).number, 'J-0186');
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
