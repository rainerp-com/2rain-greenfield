"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * NUMBER-OWN-1 (D6, B1): numbering goes live on a type that has many records,
 * and what the next number costs while its lock is held. In a throwaway
 * database, in no suite; about four minutes:
 *
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx test/performance/own-number-next.ts
 *
 * One company has 50,000 records with a typed number, another one 200,000,
 * before anybody asks for numbers. Then the change is drafted, approved and
 * goes live; in a new field with KIND=new. It prints how long each step took,
 * the plan of the query that finds the highest number, and the time of a
 * create, of what the list asks, and of twenty people at once.
 *
 * With WHOLE=1 the page goes on, as after one yes, until no record is without
 * a number, and nothing else is timed after it. Each record without one has the
 * history line of its creation. 200,000 records, 50,000 without a number:
 *
 *   WHOLE=1 MINE=150000 BLANK=50000 THEIRS=0 (and the same command)
 */
const node_console_1 = __importDefault(require("node:console"));
const node_crypto_1 = require("node:crypto");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_process_1 = __importDefault(require("node:process"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const many_rows_js_1 = require("../helpers/many-rows.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const MINE = Number(node_process_1.default.env.MINE ?? 50_000);
const THEIRS = Number(node_process_1.default.env.THEIRS ?? 200_000);
const BLANK = Number(node_process_1.default.env.BLANK ?? 5_000);
const WHOLE = node_process_1.default.env.WHOLE === '1';
const middle = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
/** The history line of its creation, for each record without a number: the one
 * of `like`, a second apart. Past the runtime, as `manyRows` writes. */
const historyOf = async (pool, { name }, number, like) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role = 'replica'");
        const { rowCount } = await client.query(`INSERT INTO platform.trust_business_change_documents
       SELECT (jsonb_populate_record(d, jsonb_build_object(
                'change_document_id', gen_random_uuid(), 'invocation_id', gen_random_uuid(),
                'domain_event_id', gen_random_uuid(), 'outbox_id', gen_random_uuid(),
                'record_id', r.record_id, 'recorded_at', d.recorded_at - r.n * interval '1 second'))).*
         FROM platform.trust_business_change_documents d,
              (SELECT record_id, row_number() OVER () AS n
                 FROM north_star_module."${name}" WHERE "${number}" IS NULL) r
        WHERE d.record_id = $1`, [like]);
        await client.query('COMMIT');
        await client.query('ANALYZE platform.trust_business_change_documents');
        node_console_1.default.log('history lines written:', rowCount);
    }
    finally {
        client.release();
    }
};
const timed = async (what, run) => {
    const start = node_perf_hooks_1.performance.now();
    const result = await run();
    node_console_1.default.log(`${what}: ${(node_perf_hooks_1.performance.now() - start).toFixed(0)} ms`);
    return result;
};
const repeated = async (what, rounds, run) => {
    const times = [];
    for (let round = 0; round < rounds; round += 1) {
        const start = node_perf_hooks_1.performance.now();
        await run();
        times.push(node_perf_hooks_1.performance.now() - start);
    }
    node_console_1.default.log(`${what}, the middle one: ${middle(times).toFixed(0)} ms`);
};
(0, postgres_js_1.withEphemeralPostgres)('own-number-next', async ({ connection: c, pool }) => {
    const options = {
        compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)(own_numbering_fixture_js_1.NUMBER_SETUP).changes.map(({ patch }) => patch)),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'own-number-next',
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
    try {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const other = (0, node_crypto_1.randomUUID)();
        await world.invoke('legal_entity_create', {
            recordId: other,
            values: {
                [(0, proof_names_js_1.field)('legal_entity_code')]: 'PERF-B',
                [(0, proof_names_js_1.field)('legal_entity_name')]: 'Company B',
                [(0, proof_names_js_1.field)('legal_entity_is_default')]: false,
                [(0, proof_names_js_1.field)('legal_entity_status')]: `${proof_names_js_1.N}option.legal_entity_status_active`,
            },
        });
        const { recordId } = await world.create(own_numbering_fixture_js_1.JOBS, {
            title: 'First',
            old_number: 'J-100',
        });
        const jobs = await (0, many_rows_js_1.tableOf)(pool, recordId);
        const number = jobs.columns.find((name) => jobs.row[name] === 'J-100');
        await (0, many_rows_js_1.manyRows)(pool, jobs, MINE - 1, { [number]: `'J-' || (100 + n)` });
        // Old ones without a number, for the press.
        await (0, many_rows_js_1.manyRows)(pool, jobs, BLANK, { [number]: 'NULL' });
        if (WHOLE)
            await historyOf(pool, jobs, number, recordId);
        await (0, many_rows_js_1.manyRows)(pool, jobs, THEIRS, {
            legal_entity_id: `'${other}'::uuid`,
            [number]: `'J-' || (100 + n)`,
        });
        await repeated('a create before, without a number', 15, () => world.create(own_numbering_fixture_js_1.JOBS, { title: 'Before' }));
        const member = node_process_1.default.env.KIND === 'new'
            ? own_numbering_fixture_js_1.NUMBERED.jobs.draft()
            : {
                kind: 'declareNumbering',
                entity: `${proof_names_js_1.N}entity.${own_numbering_fixture_js_1.JOBS}`,
                numberField: (0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_old_number`),
                prefix: 'J',
                start: '300000',
                earlier: 'inOrder',
            };
        const change = await timed('drafted', () => service.draft(member, 'visualBuilder'));
        if (change.status !== 'drafted')
            throw new Error(JSON.stringify(change));
        await timed('approved', () => service.approve(change.patchId));
        await timed('live', () => service.activate(change.patchId));
        const pattern = (0, module_runtime_interpreter_js_1.typedNumberPattern)('J').replaceAll("'", "''");
        const { rows: plan } = await pool.query(`EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF)
         SELECT max(((regexp_match("${number}", '${pattern}'))[1])::numeric)::text
           FROM north_star_module."${jobs.name}"
          WHERE tenant_id = '${String(jobs.row.tenant_id)}'
            AND environment_id = '${String(jobs.row.environment_id)}'
            AND legal_entity_id = '${agent_world_js_1.COMPANY}'`);
        node_console_1.default.log(plan.map((line) => line['QUERY PLAN']).join('\n'));
        await repeated('a create', 15, () => world.create(own_numbering_fixture_js_1.JOBS, { title: 'After' }));
        const numbers = (0, engine_press_js_1.numbersOf)(app.runtime, own_numbering_fixture_js_1.JOBS, agent_world_js_1.COMPANY);
        await repeated('asked by the list', 5, () => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => numbers.offer(view)));
        const press = (after) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (after ? numbers.goOn(view, after) : numbers.give(view)));
        if (WHOLE) {
            const took = [];
            const start = node_perf_hooks_1.performance.now();
            let given = 0;
            let after;
            do {
                const began = node_perf_hooks_1.performance.now();
                const done = await press(after);
                took.push(node_perf_hooks_1.performance.now() - began);
                if (!done || typeof done !== 'object' || done.stopped)
                    throw new Error(JSON.stringify(done));
                given += done.given;
                after = done.next ?? undefined;
                if (took.length % 20 === 0)
                    node_console_1.default.log(`after ${String(took.length)} presses: ${String(given)}`);
            } while (after);
            const seconds = (node_perf_hooks_1.performance.now() - start) / 1_000;
            node_console_1.default.log(`the whole run: ${String(given)} numbers, ${String(took.length)} presses, ${seconds.toFixed(0)} s;`, `a press: the middle one ${middle(took).toFixed(0)} ms, the longest ${Math.max(...took).toFixed(0)} ms`);
            const { rows } = await pool.query(`SELECT count(*)::integer AS all, count(DISTINCT "${number}")::integer AS apart
             FROM north_star_module."${jobs.name}" WHERE legal_entity_id = $1`, [agent_world_js_1.COMPANY]);
            node_console_1.default.log('records, and different numbers:', rows[0]);
            return;
        }
        const pressed = await timed('one press of “Give numbers”', () => press());
        node_console_1.default.log('it gave', pressed && typeof pressed === 'object' && pressed.given);
        await timed('20 people at once, all of them', () => Promise.all(Array.from({ length: 20 }, () => world.create(own_numbering_fixture_js_1.JOBS, { title: 'Together' }))));
    }
    finally {
        await close();
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME).catch((error) => {
    node_console_1.default.error(error);
    node_process_1.default.exitCode = 1;
});
