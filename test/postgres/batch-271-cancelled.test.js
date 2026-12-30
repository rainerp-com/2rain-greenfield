"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-352 (estimate 150 s)
/**
 * BATCH-271, a joined test on PostgreSQL: "cancelled" is one rule
 * (`isCalledOff`) for the button that makes a record once
 * (SECTIONS-ONE-BILL-1) and for the total of what that button made
 * (MADE-PLAN-1), in the pages and in the database: a stage that only
 * cancelling actions lead to, also where a record may be brought back from it.
 * A request that is cancelled and made again counts once, and one that is
 * brought back counts once; a second one never stands beside it.
 *
 * The first stage is never cancelled, though a cancelling action leads back to
 * it (join review, B1): a new call stands in the way of another and counts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const JOB = 'custom_visits';
const REQUEST = 'custom_requests';
const CALL = 'custom_calls';
const named = { label: 'Name', type: 'text', required: true };
const design = (0, three_in_one_setup_js_1.set)([
    (0, three_in_one_setup_js_1.recordType)('Visits', [named]),
    (0, three_in_one_setup_js_1.recordType)('Requests', [named]),
    (0, three_in_one_setup_js_1.recordType)('Calls', [named]),
    (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(REQUEST), 'Visit', (0, proof_names_js_1.entity)(JOB), false),
    (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(CALL), 'Visit', (0, proof_names_js_1.entity)(JOB), false),
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(CALL),
        initial: 'New',
        states: ['New', 'Planned', 'Dropped'].map((label) => ({ label })),
        transitions: [
            { label: 'Plan', from: 'New', to: 'Planned' },
            // Called off, it is a new one again.
            { label: 'Call off', from: 'Planned', to: 'New', cancels: true },
            { label: 'Drop', from: 'Planned', to: 'Dropped', cancels: true },
            { label: 'Take up again', from: 'Dropped', to: 'Planned' },
        ],
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make call',
        source: (0, proof_names_js_1.entity)(JOB),
        target: {
            kind: 'create',
            entity: (0, proof_names_js_1.entity)(CALL),
            backLink: (0, proof_names_js_1.relation)(`${CALL}_visit`),
            header: [{ from: (0, proof_names_js_1.field)(`${JOB}_name`), to: (0, proof_names_js_1.field)(`${CALL}_name`) }],
            repeat: 'once',
        },
    },
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(REQUEST),
        initial: 'New',
        states: ['New', 'Cancelled'].map((label) => ({ label })),
        transitions: [
            { label: 'Cancel', from: 'New', to: 'Cancelled', cancels: true },
            { label: 'Take up again', from: 'Cancelled', to: 'New' },
        ],
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make request',
        source: (0, proof_names_js_1.entity)(JOB),
        target: {
            kind: 'create',
            entity: (0, proof_names_js_1.entity)(REQUEST),
            backLink: (0, proof_names_js_1.relation)(`${REQUEST}_visit`),
            header: [{ from: (0, proof_names_js_1.field)(`${JOB}_name`), to: (0, proof_names_js_1.field)(`${REQUEST}_name`) }],
            repeat: 'once',
        },
    },
]);
const total = (now, made, label) => (0, index_js_2.draftMadeTotal)((0, index_js_2.madeTotalOffers)((0, index_js_1.normalizeApplicationPackage)(now)), {
    entityId: (0, proof_names_js_1.entity)(JOB),
    madeEntityId: (0, proof_names_js_1.entity)(made),
    measure: 'count',
    label,
});
const drawn = (0, part_for_record_designs_js_1.changed)(customization_fixture_js_1.firstPartyAuthored, design);
const requestsMade = total(drawn, REQUEST, 'Requests made');
const callsMade = total((0, part_for_record_designs_js_1.changed)(drawn, requestsMade), CALL, 'Calls made');
(0, node_test_1.default)('a request cancelled and made again counts once, and so does one brought back', { timeout: 900_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('batch-271-cancelled', async ({ connection: c, pool }) => {
    const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'batch-271-cancelled',
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const opened = await (0, composition_root_js_1.openCustomizeService)(options);
    try {
        for (const change of [design, (0, three_in_one_setup_js_1.set)([requestsMade, callsMade])]) {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const done = await opened.service.activate(drafted.patchId);
            strict_1.default.equal(done.status, 'activated', JSON.stringify(done));
        }
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), '', options.tenantSlug, agent_world_js_1.COMPANY);
        const press = async (operation, id, type) => world
            .invoke(operation, {
            recordId: id,
            expectedRevision: (await world.read(type, id)).revision,
        })
            .then((done) => done.outcome === 'succeeded' ? 'done' : JSON.stringify(done), (error) => error.message);
        const make = (id) => press(`${JOB}_requests_generate`, id, JOB);
        const move = (action, id) => press(`${REQUEST}_action_${action}`, id, REQUEST);
        const visit = async (name) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await world.invoke(`${JOB}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [(0, proof_names_js_1.field)(`${JOB}_name`)]: name },
                relations: {},
            });
            return recordId;
        };
        /** What the visit's own page counts. */
        const counted = async (id) => String((await world.read(JOB, id)).values[(0, proof_names_js_1.field)(`${JOB}_requests_made`)]);
        const requests = async (name) => (await world.list(`${proof_names_js_1.N}query.${REQUEST}_list`))
            .filter(({ values }) => values[(0, proof_names_js_1.field)(`${REQUEST}_name`)] === name)
            .map(({ recordId, values }) => ({
            recordId,
            stands: !JSON.stringify(values).includes(`${REQUEST}_cancelled`),
        }));
        const a = await visit('A');
        strict_1.default.equal(await make(a), 'done');
        strict_1.default.equal(await counted(a), '1');
        const [first] = await requests('A');
        strict_1.default.equal(await move('cancel', first.recordId), 'done');
        strict_1.default.equal(await counted(a), '0', 'a cancelled request is counted');
        strict_1.default.equal(await make(a), 'done', 'a cancelled request that may come back stands in the way');
        strict_1.default.equal(await counted(a), '1');
        // It comes back only while no other stands in its place.
        strict_1.default.match(await move('take_up_again', first.recordId), /another one was made in its place/u, 'two requests stand for one visit');
        const second = (await requests('A')).find(({ recordId }) => recordId !== first.recordId);
        strict_1.default.equal(await move('cancel', second.recordId), 'done');
        strict_1.default.equal(await move('take_up_again', first.recordId), 'done');
        strict_1.default.equal(await counted(a), '1', 'a request that was brought back does not count once');
        strict_1.default.match(await make(a), /this record already raised one/u);
        // Made again and brought back at one moment: one of the two.
        for (let round = 1; round <= 6; round += 1) {
            const name = `Round ${String(round)}`;
            const id = await visit(name);
            strict_1.default.equal(await make(id), 'done');
            const [one] = await requests(name);
            strict_1.default.equal(await move('cancel', one.recordId), 'done');
            const said = await Promise.all([
                make(id),
                move('take_up_again', one.recordId),
            ]);
            strict_1.default.equal(said.filter((answer) => answer === 'done').length, 1, said.join(' | '));
            strict_1.default.equal((await requests(name)).filter(({ stands }) => stands).length, 1, 'two requests stand for one visit after both at once');
            strict_1.default.equal(await counted(id), '1');
        }
        const { rows } = await pool.query(`SELECT count(*)::text AS n FROM platform.docgen_raised_records
              WHERE released_at IS NULL AND target_entity_id=$1
              GROUP BY source_record_id HAVING count(*) > 1`, [(0, proof_names_js_1.entity)(REQUEST)]);
        strict_1.default.deepEqual(rows, []);
        // B1: only a cancelling action leads back to New, where every new
        // call stands: it is made once, and it counts.
        const b = await visit('B');
        const call = () => press(`${JOB}_calls_generate`, b, JOB);
        const step = (action, id) => press(`${CALL}_action_${action}`, id, CALL);
        const calls = async () => String((await world.read(JOB, b)).values[(0, proof_names_js_1.field)(`${JOB}_calls_made`)]);
        const ids = async () => (await world.list(`${proof_names_js_1.N}query.${CALL}_list`)).map(({ recordId }) => recordId);
        const once = /this record already raised one/u;
        strict_1.default.equal(await call(), 'done');
        strict_1.default.equal(await calls(), '1', 'a new call is not counted');
        strict_1.default.match(await call(), once, 'a new call is made twice');
        const [one, ...more] = await ids();
        strict_1.default.deepEqual(more, []);
        strict_1.default.equal(await step('plan', one), 'done');
        strict_1.default.equal(await step('call_off', one), 'done');
        strict_1.default.equal(await calls(), '1', 'a call that is new again is lost');
        strict_1.default.match(await call(), once);
        // Dropped, it makes room; the new one then stands in its way at New.
        strict_1.default.equal(await step('plan', one), 'done');
        strict_1.default.equal(await step('drop', one), 'done');
        strict_1.default.equal(await calls(), '0');
        strict_1.default.equal(await call(), 'done');
        strict_1.default.match(await step('take_up_again', one), /another one was made in its place/u, 'the database let go of a new call');
        strict_1.default.equal(await calls(), '1');
        strict_1.default.equal((await ids()).length, 2);
    }
    finally {
        await opened.close();
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
