"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-707 (estimate 150 s)
/**
 * CODE-READ-1 on PostgreSQL: a company's own query over record types that no
 * code names, in two trades, read as the person who asks. Ana sees everything;
 * Ben is a technician of company A alone.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const company_code_js_1 = require("../../packages/canonical-model/src/company-code.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_runtime_js_1 = require("../../packages/postgres-provider/src/logic-block-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const company_query_engine_js_1 = require("../helpers/company-query-engine.js");
const company_query_world_js_1 = require("../helpers/company-query-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
(0, node_test_1.default)('a pottery: idle 25, 12 and 40 days in two shops, two refused requests', async (t) => {
    const w = await (0, company_query_world_js_1.companyQueryWorld)('company-query', ...(0, company_query_fixture_js_1.QUERIES)(), ...[
        (0, company_query_engine_js_1.woodByKiln)(),
        (0, company_query_engine_js_1.woodByKiln)(true),
        (0, company_query_engine_js_1.woodByKiln)(false, 'unit'),
        (0, company_query_engine_js_1.woodByKiln)(false, 'title'),
    ].map((block) => ({
        kind: 'saveLogicBlock',
        block,
    })), company_query_fixture_js_1.hideWorth);
    await w.benInOneCompany();
    // The company's own day, as the platform hands it in.
    const none = await w.ask(w.ana, 'cold-kilns');
    strict_1.default.equal(none.outcome, 'done', JSON.stringify(none));
    const { day } = none.about.company;
    const ago = (days) => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000)
        .toISOString()
        .slice(0, 10);
    const kiln = (name, days, company = agent_world_js_1.COMPANY) => w.made(company_query_fixture_js_1.KILN, { name, kind: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.KILN}_kind_gas`), last_fired: ago(days) }, {}, w.ana, company);
    const request = (days, answer, company) => w.made(company_query_fixture_js_1.REQUEST, {
        name: `Request ${(0, node_crypto_1.randomUUID)().slice(0, 4)}`,
        kind: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.REQUEST}_kind_gas`),
        day: ago(days),
        answer: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.REQUEST}_answer_${answer}`),
    }, {}, w.ana, company);
    const tall = await kiln('Tall kiln', 25);
    await kiln('Small kiln', 12);
    await kiln('Old kiln', 40, w.companyB);
    for (const company of [agent_world_js_1.COMPANY, w.companyB]) {
        await request(10, 'refused', company);
        await request(5, 'refused', company);
        await request(3, 'taken', company);
    }
    await t.test('who sees both shops gets two rows, who sees one gets one, and nothing says there was another', async () => {
        const both = await w.queries(w.ana, (asked) => asked.askAll({ plan: asked.of('cold-kilns') }, [agent_world_js_1.COMPANY, w.companyB]));
        strict_1.default.ok(Array.isArray(both), JSON.stringify(both));
        strict_1.default.deepEqual(both.flatMap((one) => (0, company_query_world_js_1.rowsOf)(one, 'kiln', 'days')), [
            ['Tall kiln', '25'],
            ['Old kiln', '40'],
        ]);
        const hers = await w.ask(w.ana, 'cold-kilns');
        const his = await w.ask(w.ben, 'cold-kilns');
        strict_1.default.deepEqual((0, company_query_world_js_1.rowsOf)(his, 'kiln', 'days'), [['Tall kiln', '25']]);
        strict_1.default.ok(his.outcome === 'done' && hers.outcome === 'done');
        strict_1.default.deepEqual({ ...his, about: { ...his.about, asAt: '' } }, { ...hers, about: { ...hers.about, asAt: '' } });
        strict_1.default.equal(his.rows[0].values.kiln, tall);
        strict_1.default.equal(his.rows[0].values.missed, '2');
        strict_1.default.doesNotMatch(JSON.stringify(his), /Old kiln|not shown/u);
    });
    await t.test('company B, asked for by hand, is told as anything that is not shown', async () => {
        strict_1.default.deepEqual(await w.ask(w.ben, 'cold-kilns', w.companyB), company_query_world_js_1.NOT_SHOWN);
    });
    await t.test('another answer to the question gives other rows', async () => {
        const answer = await w.ask(w.ana, 'cold-kilns', agent_world_js_1.COMPANY, {
            longerThan: 0,
        });
        strict_1.default.deepEqual((0, company_query_world_js_1.rowsOf)(answer, 'kiln', 'days'), [
            ['Tall kiln', '25'],
            ['Small kiln', '12'],
        ]);
    });
    await t.test('no transaction is open in the database while the program runs', async () => {
        const seen = [];
        const answer = await w.queries(w.ana, (asked) => asked.ask({ plan: asked.of('cold-kilns'), company: agent_world_js_1.COMPANY }), {
            execute: async (...given) => {
                const { rows } = await w.admin.query(`SELECT usename || ' ' || state || ': ' || left(query, 200) AS held FROM pg_stat_activity
              WHERE datname = current_database() AND backend_type = 'client backend'
                AND xact_start IS NOT NULL AND pid <> pg_backend_pid()`);
                seen.push(rows.map(({ held }) => held));
                return (0, logic_block_runtime_js_1.runLogicBlockIsolate)(...given);
            },
        });
        strict_1.default.equal(answer.outcome, 'done');
        strict_1.default.deepEqual(seen, [[], []]);
    });
    await t.test('an ordinary list shows, sorts, counts and adds up its rows, and a person without the right is told nothing', async () => {
        const list = (who, id, more = {}) => w.list(who, company_query_fixture_js_1.KILN, {
            source: (0, index_js_1.companyQuerySourceId)(id),
            pageSize: 25,
            ...more,
        });
        const days = (0, index_js_1.companyQueryColumnId)('cold-kilns', 'days');
        const shown = await list(w.ben, 'cold-kilns', {
            sort: [{ fieldId: days, direction: 'descending' }],
            totals: [days],
        });
        strict_1.default.deepEqual(shown.records.map(({ recordId, values }) => [
            recordId,
            values[(0, index_js_1.companyQueryTitleId)('cold-kilns', 'kiln')],
            values[days],
        ]), [[tall, 'Tall kiln', '25']]);
        strict_1.default.equal(shown.listCoverage.totalCount, 1);
        strict_1.default.match(JSON.stringify(shown.listCoverage), /"value":"25"/u);
        // A field he may not see is in the query: the list itself is refused.
        strict_1.default.equal(await list(w.ben, 'dear-skiffs').then(() => 'shown', (error) => error.name), 'SemanticQueryPolicyDeniedError');
        strict_1.default.equal((await list(w.ana, 'cold-kilns')).records.length, 1);
    });
    await t.test('rows and figures of an engine are read beside records, and only whole', async () => {
        company_query_engine_js_1.firings.push({ kiln: tall, name: 'Tall kiln', wood: '1.25', heat: '900' }, { kiln: tall, name: 'Tall kiln', wood: '0.5', heat: '900' });
        const his = await w.ask(w.ben, 'wood-by-kiln');
        strict_1.default.ok(his.outcome === 'done', JSON.stringify(his));
        strict_1.default.deepEqual(his.rows.map(({ titles, values }) => [
            titles.kiln,
            values.wood,
            values.unit,
            values.heat,
        ]), [['Tall kiln', '1.75', 'cord', '900']]);
        // A list's own five seconds begin when its query has answered.
        company_query_engine_js_1.slowness.ms = 5_200;
        const late = await w.list(w.ana, company_query_fixture_js_1.KILN, {
            source: (0, index_js_1.companyQuerySourceId)('wood-by-kiln'),
            pageSize: 25,
        });
        company_query_engine_js_1.slowness.ms = 0;
        strict_1.default.equal(late.records.length, 1);
        // The cost rests on what is kept from him: no part of it is worked out.
        strict_1.default.deepEqual(await w.ask(w.ben, 'wood-and-cost'), company_query_world_js_1.NOT_SHOWN);
        strict_1.default.equal((await w.ask(w.ana, 'wood-and-cost')).outcome, 'done');
        // Nor is what stands beside a column he may read: its unit, its name.
        for (const id of ['wood-unit-kept', 'wood-title-kept']) {
            strict_1.default.deepEqual(await w.ask(w.ben, id), company_query_world_js_1.NOT_SHOWN, id);
            strict_1.default.equal((await w.ask(w.ana, id)).outcome, 'done', id);
        }
    });
    await t.test('a boat yard: a field hidden from the technician stops the whole query before it runs', async () => {
        const skiff = await w.made(company_query_fixture_js_1.SKIFF, { name: 'Heron', worth: '100' }, { keeper: w.ana.worker });
        for (const [at, cost] of ['60', '45.5'].entries())
            await w.made(company_query_fixture_js_1.REPAIR, { line_number: String(at + 1), what: 'Planks', cost }, { parent: skiff });
        const hers = await w.ask(w.ana, 'dear-skiffs');
        strict_1.default.deepEqual((0, company_query_world_js_1.rowsOf)(hers, 'skiff', 'over'), [['Heron', '5.5']]);
        strict_1.default.match(String(hers.rows[0].values.keeper), /^Ana Ruiz worker/u);
        let runs = 0;
        const his = await w.queries(w.ben, (asked) => asked.ask({ plan: asked.of('dear-skiffs'), company: agent_world_js_1.COMPANY }), {
            execute: () => {
                runs += 1;
                return Promise.resolve({ kind: 'execution-failed' });
            },
        });
        strict_1.default.deepEqual([his, runs], [company_query_world_js_1.NOT_SHOWN, 0]);
    });
    await t.test('a list over a query, without one list, each in turn: no other value', async () => {
        const { asked } = await (0, one_list_away_js_1.oneListAway)({
            admin: w.admin,
            gateway: w.world.runtime.queryGateway,
            run: (work) => w.run(w.ana.actor, (view) => work(view)),
            company: agent_world_js_1.COMPANY,
        });
        strict_1.default.deepEqual(asked.filter((one) => one.startsWith(company_code_js_1.COMPANY_QUERY_SOURCE)).sort(), ['cold-kilns', 'dear-skiffs', 'wood-by-kiln'].map(index_js_1.companyQuerySourceId));
    });
    await t.test('an automation is not a person who asks', async () => {
        await w.admin.query(`
      ALTER TABLE platform.workflow_definitions DISABLE TRIGGER USER;
      SET session_replication_role = replica;
      INSERT INTO platform.workflow_definitions (tenant_id, environment_id, release_id, workflow_id, event_type,
        body_digest, executable, executable_digest, sdk_digest, engine_build, host_version, sdk_version,
        automation_principal_id, authored_by, grants)
      SELECT '${w.tenant}', '${w.environment}', gen_random_uuid(), 'nightly', 'test:event.never', repeat('0', 64),
        'x'::bytea, encode(sha256('x'::bytea), 'hex'), repeat('0', 64), 'x', 'x', 'x',
        '${w.ana.principal}', '${w.ana.principal}', '{"queries":[],"operations":[]}';
      SET session_replication_role = origin;
      ALTER TABLE platform.workflow_definitions ENABLE TRIGGER USER;`);
        const answer = await w.ask(w.ana, 'cold-kilns');
        strict_1.default.ok(answer.outcome === 'refused');
        strict_1.default.equal(answer.reason, 'notAPerson');
    });
});
