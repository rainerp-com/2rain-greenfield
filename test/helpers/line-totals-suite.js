"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.outcome = exports.canonical = void 0;
exports.tableHolding = tableHolding;
exports.deadlocks = deadlocks;
exports.lockWaiters = lockWaiters;
exports.withRental = withRental;
exports.arrange = arrange;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = require("pg");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
exports.canonical = canonical;
const outcome = (promise) => promise.then((result) => JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
exports.outcome = outcome;
async function tableHolding(pool, recordId) {
    const tables = await pool.query(`SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`);
    for (const { table_name } of tables.rows) {
        const hit = await pool.query(`SELECT 1 FROM north_star_module.${(0, pg_1.escapeIdentifier)(table_name)} WHERE record_id = $1`, [recordId]);
        if (hit.rowCount)
            return table_name;
    }
    throw new Error(`no module table holds ${recordId}`);
}
async function deadlocks(pool, previous) {
    const read = async () => {
        const client = await pool.connect();
        try {
            await client.query('SELECT pg_stat_clear_snapshot()');
            const result = await client.query(`SELECT deadlocks::text AS n FROM pg_stat_database
          WHERE datname = current_database()`);
            return Number(result.rows[0]?.n ?? 0);
        }
        finally {
            client.release();
        }
    };
    if (previous === undefined)
        return read();
    for (let attempt = 0; attempt < 24; attempt += 1) {
        const count = await read();
        if (count !== previous)
            return count;
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return read();
}
async function lockWaiters(pool, count) {
    for (let attempt = 0; attempt < 400; attempt += 1) {
        const waiting = await pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`);
        if ((waiting.rows[0]?.n ?? 0) >= count)
            return;
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`fewer than ${String(count)} sessions waited on a lock`);
}
async function withRental(label, options, run) {
    await (0, postgres_js_1.withEphemeralPostgres)(label, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the declaring release.
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)((0, line_totals_fixture_js_1.rentalContractAuthored)(options));
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, label, {
            compiledApplication,
        }).catch((error) => strict_1.default.fail(`a declaring release failed to install: ${String(error.code)} ${error.message}`));
        try {
            await run((0, agent_world_js_1.worldOver)(runtime, String(connection.database)), pool, {
                databaseUrl,
                compiledApplication,
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
function arrange(world, shared = false) {
    const scope = (company) => (shared ? {} : { legalEntityId: company });
    const contract = async (company = agent_world_js_1.COMPANY, currency = 'USD', name = 'Spring hire') => {
        const created = await world.invoke('custom_rental_contract_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            ...scope(company),
            values: { [(0, line_totals_fixture_js_1.h)('name')]: name, [(0, line_totals_fixture_js_1.h)('currency')]: currency },
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        return created.readBack;
    };
    let number = 0;
    const line = (parent, values, company = agent_world_js_1.COMPANY) => world.invoke('custom_rental_contract_lines_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        ...scope(company),
        values: {
            [(0, line_totals_fixture_js_1.l)('line_number')]: String(++number),
            [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator',
            ...Object.fromEntries(Object.entries(values).map(([local, value]) => [(0, line_totals_fixture_js_1.l)(local), value])),
        },
        relations: { [line_totals_fixture_js_1.PARENT]: parent },
    });
    const lifecycle = (verb, record, patch) => world.invoke(`custom_rental_contract_lines_${verb}`, {
        recordId: record.recordId,
        expectedRevision: record.revision,
        ...(patch
            ? {
                patch: Object.fromEntries(Object.entries(patch).map(([local, value]) => [(0, line_totals_fixture_js_1.l)(local), value])),
            }
            : {}),
    });
    /** A get as the demo manager, in one company's scope (owned records). */
    const get = (local, recordId, company = shared ? null : agent_world_js_1.COMPANY) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${line_totals_fixture_js_1.NS}:query.${local}_get`,
        arguments: {
            recordId,
            ...(company
                ? { [`${line_totals_fixture_js_1.NS}:parameter.${local}_get_legal_entity_scope`]: company }
                : {}),
        },
    }));
    const read = async (recordId) => {
        const result = await get('custom_rental_contract_lines', recordId);
        strict_1.default.equal(result.records.length, 1, JSON.stringify(result));
        return result.records[0];
    };
    const header = async (recordId, company) => {
        const result = await get('custom_rental_contract', recordId, company);
        strict_1.default.equal(result.records.length, 1, JSON.stringify(result));
        return result.records[0];
    };
    return { contract, line, lifecycle, read, header, get };
}
