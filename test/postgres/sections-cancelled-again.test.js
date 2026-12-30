"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-376 (estimate 150 s)
/**
 * SECTIONS-ONE-BILL-1 on PostgreSQL, through the Customize service: a work
 * order that was cancelled for good makes room for another one. A later design
 * that lets a cancelled one be taken up again never gives a section two.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const SECTION = 'custom_sections';
const WORK = 'custom_work_orders';
const named = { label: 'Name', type: 'text', required: true };
const design = () => (0, three_in_one_setup_js_1.set)([
    (0, three_in_one_setup_js_1.recordType)('Sections', [named]),
    (0, three_in_one_setup_js_1.recordType)('Work orders', [named]),
    (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(WORK), 'Section', (0, proof_names_js_1.entity)(SECTION), false),
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(WORK),
        initial: 'New',
        states: ['New', 'Done', 'Shut', 'Cancelled'].map((label) => ({ label })),
        transitions: [
            { label: 'Finish', from: 'New', to: 'Done' },
            // An end nobody marked as cancelled, whatever it is called.
            { label: 'Shut it', from: 'New', to: 'Shut' },
            { label: 'Cancel', from: 'New', to: 'Cancelled', cancels: true },
        ],
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make work order',
        source: (0, proof_names_js_1.entity)(SECTION),
        target: {
            kind: 'create',
            entity: (0, proof_names_js_1.entity)(WORK),
            backLink: (0, proof_names_js_1.relation)(`${WORK}_section`),
            header: [{ from: (0, proof_names_js_1.field)(`${SECTION}_name`), to: (0, proof_names_js_1.field)(`${WORK}_name`) }],
            repeat: 'once',
        },
    },
]);
(0, node_test_1.default)('a cancelled work order makes room, and never comes back beside another', {
    timeout: 900_000,
}, (t) => (0, postgres_js_1.withEphemeralPostgres)('sections-cancelled-again', async ({ connection: c, pool }) => {
    const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'sections-cancelled-again',
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const opened = await (0, composition_root_js_1.openCustomizeService)(options);
    try {
        const ship = async (change) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const done = await opened.service.activate(drafted.patchId);
            strict_1.default.equal(done.status, 'activated', JSON.stringify(done));
        };
        await ship(design());
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), '', options.tenantSlug, agent_world_js_1.COMPANY);
        const press = async (operation, id, type) => world
            .invoke(operation, {
            recordId: id,
            expectedRevision: (await world.read(type, id)).revision,
        })
            .then((done) => done.outcome === 'succeeded' ? 'done' : JSON.stringify(done), (error) => error.message);
        const section = async (name) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await world.invoke(`${SECTION}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [(0, proof_names_js_1.field)(`${SECTION}_name`)]: name },
                relations: {},
            });
            return recordId;
        };
        const make = (id) => press(`${SECTION}_work_orders_generate`, id, SECTION);
        const move = (action, id) => press(`${WORK}_action_${action}`, id, WORK);
        const works = async (name) => (await world.list(`${proof_names_js_1.N}query.${WORK}_list`))
            .filter(({ values }) => values[(0, proof_names_js_1.field)(`${WORK}_name`)] === name)
            .map(({ recordId }) => recordId);
        const again = /this record already raised one/u;
        await t.test('cancelled: another one, once; done or only shut: none', async () => {
            const a = await section('A');
            strict_1.default.equal(await make(a), 'done');
            strict_1.default.match(await make(a), again);
            strict_1.default.equal(await move('cancel', (await works('A'))[0]), 'done');
            const said = await Promise.all([make(a), make(a)]);
            strict_1.default.deepEqual(said.map((one) => one === 'done').sort(), [false, true], String(said));
            strict_1.default.equal((await works('A')).length, 2);
            for (const [name, action] of [
                ['B', 'finish'],
                ['C', 'shut_it'],
            ]) {
                const id = await section(name);
                strict_1.default.equal(await make(id), 'done');
                strict_1.default.equal(await move(action, (await works(name))[0]), 'done');
                strict_1.default.match(await make(id), again, 'a work order that was not cancelled made room for another');
                strict_1.default.equal((await works(name)).length, 1);
            }
        });
        await t.test('the database lets go of a cancelled one only, whoever asks', async () => {
            const { rows } = await pool.query('SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.docgen_raised_records LIMIT 1');
            const { rows: tables } = await pool.query(`SELECT v->>'physicalTableName' AS name
                 FROM jsonb_array_elements(platform.document_storage($1,$2)->'entities') v
                WHERE v->>'entityId'=$3`, [rows[0].t, rows[0].e, (0, proof_names_js_1.entity)(WORK)]);
            const client = await pool.connect();
            try {
                for (const name of ['B', 'C']) {
                    await client.query('BEGIN');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [rows[0].t, rows[0].e]);
                    await strict_1.default.rejects(client.query('SELECT platform.docgen_release_raised($1,$2,$3::uuid[])', [tables[0].name, (0, proof_names_js_1.entity)(WORK), await works(name)]), /docgen\.releaseRefused/u, 'the database let go of a work order that stands');
                    await client.query('ROLLBACK');
                }
            }
            finally {
                client.release();
            }
        });
        await t.test('a design that takes a cancelled one up again: refused while another stands, and never two', async () => {
            await ship({
                kind: 'extendLifecycle',
                entity: (0, proof_names_js_1.entity)(WORK),
                states: [],
                transitions: [
                    { label: 'Take up again', from: 'Cancelled', to: 'New' },
                    {
                        // No mark any more: today's design does not call it cancelled.
                        label: 'Set aside',
                        from: 'Done',
                        to: 'Cancelled',
                    },
                ],
            });
            const cancelled = [];
            const live = [];
            for (const id of await works('A')) {
                const { values } = await world.read(WORK, id);
                (JSON.stringify(values).includes(`${WORK}_cancelled`)
                    ? cancelled
                    : live).push(id);
            }
            strict_1.default.deepEqual([cancelled.length, live.length], [1, 1]);
            strict_1.default.match(await move('take_up_again', cancelled[0]), /another one was made in its place\. Cancel or archive that one before taking this one up again\./u, 'two work orders stand for one section');
            // Now that a cancelled one can come back, it stands in the way.
            const d = await section('D');
            strict_1.default.equal(await make(d), 'done');
            strict_1.default.equal(await move('cancel', (await works('D'))[0]), 'done');
            strict_1.default.match(await make(d), again);
            strict_1.default.equal(await move('take_up_again', (await works('D'))[0]), 'done');
        });
    }
    finally {
        await opened.close();
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
