"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-722 (estimate 200 s)
/**
 * KIND-COUNT-1, a second trade: jobs take jigs from a store. Two companies
 * share the jigs, and neither learns what the other asked for; and a company
 * with two shops counts only what stands in the job's own shop.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const day = (n) => `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T09:00`;
const verb = (name) => `${kind_count_steps_js_1.JOB}_jig_kind_${name}`;
function store(w) {
    const make = async (type, values, of) => {
        if (of)
            return of.create(type, values);
        const recordId = (0, node_crypto_1.randomUUID)();
        await w.press(`${type}_create`, {
            recordId,
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, proof_names_js_1.field)(`${type}_${k}`), v])),
        });
        return recordId;
    };
    const add = async (kind, jig) => w.press(verb('add'), {
        recordId: kind,
        expectedRevision: 1,
        arguments: { resourceId: jig, reason: 'Ours', asNow: true },
    });
    /** What is asked for by a job of this company. */
    const ask = async (of, job, kind, n) => of.press(verb('hold'), {
        ...(await of.onRecord(kind_count_steps_js_1.JOB, job)),
        arguments: {
            resourceId: kind,
            quantity: n,
            interval: { kind: 'time', start: day(5), end: day(7) },
        },
    });
    const free = (kind, company, job) => w.app.runtime.entry.run(manager, async (view) => {
        const queryId = `${proof_names_js_1.N}query.${kind_count_steps_js_1.JIG_KIND}_availability`;
        const scope = view.projections.query.payload.queries.find((q) => q.queryId === queryId).legalEntityScope;
        const { records } = await w.app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
                recordId: kind,
                ...(scope
                    ? { [`${proof_names_js_1.N}parameter.${kind_count_steps_js_1.JIG_KIND}_get_legal_entity_scope`]: company }
                    : {}),
                availability: {
                    from: new Date(Date.now() + 5.5 * 86_400_000).toISOString(),
                    until: new Date(Date.now() + 6 * 86_400_000).toISOString(),
                    ...(job && {
                        work: {
                            operationId: `${proof_names_js_1.N}operation.${verb('hold')}`,
                            recordId: job,
                            companyId: company,
                        },
                    }),
                },
            },
        });
        const answer = Object.values(records[0].values).find((one) => typeof one === 'object' && one !== null && 'resources' in one);
        return Number(answer.resources[0].available);
    });
    const short = (company, kind) => w.app.runtime.entry.run(manager, (view) => w.app.runtime.kindShort(view, company, {
        entityId: `${proof_names_js_1.N}entity.${kind_count_steps_js_1.JIG_KIND}`,
        recordId: kind,
    }));
    return { make, add, ask, free, short };
}
(0, node_test_1.default)('jigs that two companies share', { timeout: 600_000 }, () => (0, proof2_repair_world_js_1.withRepairWorld)('kind-shared', (0, kind_count_steps_js_1.jigSteps)({ shared: true }), async (w) => {
    const s = store(w);
    const northId = await w.secondCompany('North', 'NORTH');
    const north = w.over(northId);
    const kind = await s.make(kind_count_steps_js_1.JIG_KIND, { name: 'Frame jig' });
    for (const name of ['J-1', 'J-2'])
        await s.add(kind, await s.make(kind_count_steps_js_1.JIG, { name }));
    const [ours, theirs] = [
        await w.create(kind_count_steps_js_1.JOB, { name: 'Gate' }),
        await north.create(kind_count_steps_js_1.JOB, { name: 'Secret stair' }),
    ];
    await s.ask(north, theirs, kind, '1');
    // One count over both companies: the thing can only be in one place.
    strict_1.default.equal(await s.free(kind, agent_world_js_1.COMPANY), 1);
    // A job has no lines, so it could never get more than one.
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(s.ask(w, ours, kind, '2')), /booking\.kindNeedsLines/u);
    await s.ask(w, ours, kind, '1');
    strict_1.default.equal(await s.free(kind, agent_world_js_1.COMPANY), 0);
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(s.ask(w, await w.create(kind_count_steps_js_1.JOB, { name: 'Fence' }), kind, '1')), /booking\.classCapacityTaken/u);
    // Both go: each company reads of its own booking, and not even the number
    // of the other one's.
    await w.pool.query(`UPDATE platform.booking_class_member_rows SET removed_revision=99 WHERE removed_revision IS NULL`);
    const mine = await s.short(agent_world_js_1.COMPANY, kind);
    strict_1.default.deepEqual([mine?.lines.map((one) => one.by.name), mine?.hidden], [['Gate'], 0]);
    const other = await s.short(northId, kind);
    strict_1.default.deepEqual([other?.lines.map((one) => one.by.name), other?.hidden], [['Secret stair'], 0]);
}));
(0, node_test_1.default)('two shops, each with its own', { timeout: 600_000 }, () => (0, proof2_repair_world_js_1.withRepairWorld)('kind-shops', (0, kind_count_steps_js_1.jigSteps)({ shops: true }), async (w) => {
    const s = store(w);
    const kind = await w.create(kind_count_steps_js_1.JIG_KIND, { name: 'Frame jig' });
    const jig = async (name, shop) => {
        const id = await w.create(kind_count_steps_js_1.JIG, { name, shop });
        await s.add(kind, id);
        return id;
    };
    const eastern = await jig('J-1', 'East');
    await jig('J-2', 'West');
    await jig('J-3', 'West');
    const job = (name, shop) => w.create(kind_count_steps_js_1.JOB, { name, shop });
    const [east, west] = [await job('Gate', 'East'), await job('Rail', 'West')];
    strict_1.default.equal(await s.free(kind, agent_world_js_1.COMPANY, east), 1);
    strict_1.default.equal(await s.free(kind, agent_world_js_1.COMPANY, west), 2);
    await s.ask(w, east, kind, '1');
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(s.ask(w, await job('Hatch', 'East'), kind, '1')), /booking\.classCapacityTaken/u);
    // The one in the east is spoken for; the west has both of its own.
    const byName = async (jobId, jigId) => (0, proof2_repair_world_js_1.said)(w.press(`${kind_count_steps_js_1.JOB}_jig_hold`, {
        ...(await w.onRecord(kind_count_steps_js_1.JOB, jobId)),
        arguments: {
            resourceId: jigId,
            quantity: '1',
            interval: { kind: 'time', start: day(5), end: day(7) },
        },
    }));
    strict_1.default.match(await byName(await job('Door', 'East'), eastern), /booking\.classCapacityTaken/u);
    for (const one of [west, await job('Post', 'West')])
        await s.ask(w, one, kind, '1');
    strict_1.default.equal(await s.free(kind, agent_world_js_1.COMPANY, await job('Step', 'West')), 0);
    // Nobody picked anything yet: every one of them is still asked for.
    const { rows } = await w.pool.query(`SELECT slot_id, count(*)::int AS n FROM platform.booking_commitments GROUP BY 1`);
    strict_1.default.deepEqual(rows, [{ slot_id: `${kind_count_steps_js_1.JIG_SLOT}_kind`, n: 3 }]);
}));
