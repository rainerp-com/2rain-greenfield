"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-224 (estimate 68 s)
/**
 * UNIVERSAL-CALCULATIONS-2 (a) on PostgreSQL: a formula reads a number of
 * the record its record links to (the client's discount percent and rebate
 * rate through the contract's Client link), in the record's own company, and
 * the rental line's discount share reads that copy on its header. Each
 * silent-harm assertion names its control
 * (test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const universal_calculations_2_fixture_js_1 = require("../helpers/universal-calculations-2-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
(0, node_test_1.default)('UNIVERSAL-CALCULATIONS-2: a formula reads the linked record in its own company', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('universal-calculations-2', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // S1 (review): the package also holds the link-collision cases.
        // Ruling 3: and the stored formula over the lines total.
        const authored = (0, universal_calculations_2_fixture_js_1.storedTotalAuthored)();
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'universal-calculations-2', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored)),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const outcomeOf = async (run) => {
                try {
                    return await run();
                }
                catch (error) {
                    return { code: error.code };
                }
            };
            const client = async (values, legalEntityId = agent_world_js_1.COMPANY) => {
                const result = await world.invoke('custom_client_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId,
                    values: { [(0, universal_calculations_2_fixture_js_1.c)('name')]: 'Client', ...values },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack.recordId;
            };
            const contract = (values, clientId, legalEntityId = agent_world_js_1.COMPANY) => world.invoke('custom_rental_contract_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId,
                values: {
                    [(0, universal_calculations_2_fixture_js_1.h)('name')]: 'Contract',
                    [(0, universal_calculations_2_fixture_js_1.h)('currency')]: 'USD',
                    ...values,
                },
                relations: clientId ? { [universal_calculations_2_fixture_js_1.CLIENT_LINK]: clientId } : {},
            });
            const stored = async (entity, recordId) => {
                const record = await world.read(entity, recordId);
                return Object.fromEntries(Object.entries(record.values).map(([key, value]) => [
                    key,
                    canonical(value),
                ]));
            };
            const acme = await client({
                [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '10',
                [(0, universal_calculations_2_fixture_js_1.c)('rebate_rate')]: '0.0125',
            });
            const created = await contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '1000.5' }, acme);
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const contractId = created.readBack.recordId;
            await t.test("the contract stores the client's discount and rebate; the line reads it through its header", async () => {
                const head = await stored('custom_rental_contract', contractId);
                strict_1.default.equal(head[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '10', "a formula did not read the linked client's discount");
                // 1000.5 x 0.0125 = 12.50625 -> 12.51 (half even, not a tie)
                strict_1.default.equal(head[(0, universal_calculations_2_fixture_js_1.h)('client_rebate')], '12.51');
                const line = await world.invoke('custom_rental_contract_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, universal_calculations_2_fixture_js_1.l)('line_number')]: '1',
                        [(0, universal_calculations_2_fixture_js_1.l)('item')]: 'Lift',
                        [(0, universal_calculations_2_fixture_js_1.l)('start')]: '2026-12-18',
                        [(0, universal_calculations_2_fixture_js_1.l)('end')]: '2026-12-21',
                        [(0, universal_calculations_2_fixture_js_1.l)('minimum_days')]: '5',
                        [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: '40.35',
                        [(0, universal_calculations_2_fixture_js_1.l)('weekend_rate')]: '25',
                    },
                    relations: { [universal_calculations_2_fixture_js_1.PARENT]: contractId },
                });
                strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                const values = await stored('custom_rental_contract_lines', line.readBack.recordId);
                strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.l)('discount_share')], '0.1');
                strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.l)('rental_net')], '153.94');
            });
            await t.test('(b) a formula over the total of the lines is computed on read, exact and half even', async () => {
                const head = await contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '10', [(0, universal_calculations_2_fixture_js_1.h)('commission_rate')]: '0.1' }, acme);
                strict_1.default.equal(head.outcome, 'succeeded', JSON.stringify(head));
                const id = head.readBack.recordId;
                for (const number of ['1', '2']) {
                    const line = await world.invoke('custom_rental_contract_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [(0, universal_calculations_2_fixture_js_1.l)('line_number')]: number,
                            [(0, universal_calculations_2_fixture_js_1.l)('item')]: 'Lift',
                            [(0, universal_calculations_2_fixture_js_1.l)('start')]: '2026-12-18',
                            [(0, universal_calculations_2_fixture_js_1.l)('end')]: '2026-12-21',
                            [(0, universal_calculations_2_fixture_js_1.l)('minimum_days')]: '5',
                            [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: '40.35',
                            [(0, universal_calculations_2_fixture_js_1.l)('weekend_rate')]: '25',
                        },
                        relations: { [universal_calculations_2_fixture_js_1.PARENT]: id },
                    });
                    strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                }
                // A derived total is computed when read: the record's get.
                const values = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                    const result = await world.runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_get`,
                        arguments: {
                            recordId: id,
                            [`${line_totals_fixture_js_1.NS}:parameter.custom_rental_contract_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        },
                    });
                    strict_1.default.equal(result.records.length, 1, JSON.stringify(result));
                    return Object.fromEntries(Object.entries(result.records[0].values).map(([key, value]) => [key, canonical(value)]));
                });
                // 2 x 153.94 = 307.88; x 0.9 = 277.092 -> 277.09
                strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.h)('net_of_commission')], '277.09', 'the formula over the lines total is not the exact amount');
            });
            await t.test('without a client the linked values stay empty, never a silent 0', async () => {
                const bare = await contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '100' }, null);
                strict_1.default.equal(bare.outcome, 'succeeded', JSON.stringify(bare));
                const head = await stored('custom_rental_contract', bare.readBack.recordId);
                strict_1.default.equal(head[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')] ?? null, null);
                strict_1.default.equal(head[(0, universal_calculations_2_fixture_js_1.h)('client_rebate')] ?? null, null);
            });
            await t.test('ruling 3: a stored formula over the lines total is current after every line write, exact and half even', async () => {
                const head = await contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '10' }, acme);
                strict_1.default.equal(head.outcome, 'succeeded', JSON.stringify(head));
                const id = head.readBack.recordId;
                strict_1.default.equal((await stored('custom_rental_contract', id))[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '0');
                const addLine = async (number, weekday) => {
                    const line = await world.invoke('custom_rental_contract_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [(0, universal_calculations_2_fixture_js_1.l)('line_number')]: number,
                            [(0, universal_calculations_2_fixture_js_1.l)('item')]: 'Lift',
                            [(0, universal_calculations_2_fixture_js_1.l)('start')]: '2026-12-18',
                            [(0, universal_calculations_2_fixture_js_1.l)('end')]: '2026-12-21',
                            [(0, universal_calculations_2_fixture_js_1.l)('minimum_days')]: '5',
                            [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: weekday,
                            [(0, universal_calculations_2_fixture_js_1.l)('weekend_rate')]: '25',
                        },
                        relations: { [universal_calculations_2_fixture_js_1.PARENT]: id },
                    });
                    strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                    return line.readBack.recordId;
                };
                const eighth = async () => (await stored('custom_rental_contract', id))[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')];
                await addLine('1', '40.35');
                // 153.94 / 8 = 19.2425 -> 19.24
                strict_1.default.equal(await eighth(), '19.24', "a line write left its header's stored total formula stale");
                const second = await addLine('2', '40.35');
                // 307.88 / 8 = 38.485 -> half even 38.48 (never 38.49)
                strict_1.default.equal(await eighth(), '38.48', "a line write left its header's stored total formula stale");
                // An edit of a line, then its archive and restore, each refresh it.
                const before = await world.read('custom_rental_contract_lines', second);
                const edited = await world.invoke('custom_rental_contract_lines_update', {
                    recordId: second,
                    expectedRevision: before.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: '50' },
                });
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                // 153.94 + 180.00 = 333.94 / 8 = 41.7425 -> 41.74
                strict_1.default.equal(await eighth(), '41.74', "a line edit left its header's stored total formula stale");
                const archived = await world.invoke('custom_rental_contract_lines_archive', {
                    recordId: second,
                    expectedRevision: (await world.read('custom_rental_contract_lines', second)).revision,
                });
                strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
                strict_1.default.equal(await eighth(), '19.24', "a line archive left its header's stored total formula stale");
                const restored = await world.invoke('custom_rental_contract_lines_restore', {
                    recordId: second,
                    expectedRevision: archived.readBack.revision,
                });
                strict_1.default.equal(restored.outcome, 'succeeded', JSON.stringify(restored));
                strict_1.default.equal(await eighth(), '41.74', "a line restore left its header's stored total formula stale");
                const rearchived = await world.invoke('custom_rental_contract_lines_archive', {
                    recordId: second,
                    expectedRevision: (await world.read('custom_rental_contract_lines', second)).revision,
                });
                strict_1.default.equal(rearchived.outcome, 'succeeded', JSON.stringify(rearchived));
                // A save of the contract itself re-reads the total too.
                const headBefore = await world.read('custom_rental_contract', id);
                const saved = await world.invoke('custom_rental_contract_update', {
                    recordId: id,
                    expectedRevision: headBefore.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '11' },
                });
                strict_1.default.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
                strict_1.default.equal(await eighth(), '19.24');
                // BATCH-260: two equal lines under the stored total are not two
                // records to merge: refused, and nothing leaves the total.
                const third = await addLine('3', '40.35');
                const fourth = await addLine('4', '40.35');
                // 3 x 153.94 = 461.82 / 8 = 57.7275 -> 57.73
                strict_1.default.equal(await eighth(), '57.73');
                strict_1.default.deepEqual(await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.recordMerges.preview(view, {
                    entityId: `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
                    duplicateId: fourth,
                    keepId: third,
                })), { kind: 'refused', reason: 'unavailable' }, 'a line was offered for a merge under its stored total');
                strict_1.default.equal(await eighth(), '57.73');
            });
            await t.test('fix round 3 (1a): a header save that re-derives its lines refreshes its stored total over them in the same write', async () => {
                const beta = await client({
                    [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '10',
                    [(0, universal_calculations_2_fixture_js_1.c)('rebate_rate')]: '0.01',
                });
                const head = await contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '10' }, beta);
                strict_1.default.equal(head.outcome, 'succeeded', JSON.stringify(head));
                const id = head.readBack.recordId;
                for (const [number, weekday] of [
                    ['1', '40.35'],
                    ['2', '50'],
                ]) {
                    const line = await world.invoke('custom_rental_contract_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [(0, universal_calculations_2_fixture_js_1.l)('line_number')]: number,
                            [(0, universal_calculations_2_fixture_js_1.l)('item')]: 'Lift',
                            [(0, universal_calculations_2_fixture_js_1.l)('start')]: '2026-12-18',
                            [(0, universal_calculations_2_fixture_js_1.l)('end')]: '2026-12-21',
                            [(0, universal_calculations_2_fixture_js_1.l)('minimum_days')]: '5',
                            [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: weekday,
                            [(0, universal_calculations_2_fixture_js_1.l)('weekend_rate')]: '25',
                        },
                        relations: { [universal_calculations_2_fixture_js_1.PARENT]: id },
                    });
                    strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                }
                // 153.94 + 180.00 = 333.94 / 8 = 41.7425 -> 41.74
                strict_1.default.equal((await stored('custom_rental_contract', id))[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '41.74', 'the stored total over the lines is not their amount as written');
                const current = await world.read('custom_client', beta);
                const raised = await world.invoke('custom_client_update', {
                    recordId: beta,
                    expectedRevision: current.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '20' },
                });
                strict_1.default.equal(raised.outcome, 'succeeded', JSON.stringify(raised));
                // The contract's save re-reads the client (20 %), which
                // re-derives both lines: 136.84 + 160.00 = 296.84 / 8 =
                // 37.105 -> half even 37.10, in this same write.
                const before = await world.read('custom_rental_contract', id);
                const saved = await world.invoke('custom_rental_contract_update', {
                    recordId: id,
                    expectedRevision: before.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '11' },
                });
                strict_1.default.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
                const after = await world.read('custom_rental_contract', id);
                strict_1.default.equal(canonical(after.values[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')]), '20', 'the header save did not re-read the linked client');
                strict_1.default.equal(canonical(after.values[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')]), '37.1', 'a header save that re-derived its lines left its stored total over them stale');
                // The write's read-back is the row as committed.
                strict_1.default.equal(saved.readBack.revision, after.revision);
                strict_1.default.equal(canonical(saved.readBack.values[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')]), '37.1');
            });
            await t.test('fix round 4 (A): a line write refreshes only the totals; the linked snapshot moves with a header save, all lines together', async () => {
                const gamma = await client({
                    [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '10',
                    [(0, universal_calculations_2_fixture_js_1.c)('rebate_rate')]: '0.01',
                });
                const head = await contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '10' }, gamma);
                strict_1.default.equal(head.outcome, 'succeeded', JSON.stringify(head));
                const id = head.readBack.recordId;
                const addLine = async (number, weekday) => {
                    const line = await world.invoke('custom_rental_contract_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [(0, universal_calculations_2_fixture_js_1.l)('line_number')]: number,
                            [(0, universal_calculations_2_fixture_js_1.l)('item')]: 'Lift',
                            [(0, universal_calculations_2_fixture_js_1.l)('start')]: '2026-12-18',
                            [(0, universal_calculations_2_fixture_js_1.l)('end')]: '2026-12-21',
                            [(0, universal_calculations_2_fixture_js_1.l)('minimum_days')]: '5',
                            [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: weekday,
                            [(0, universal_calculations_2_fixture_js_1.l)('weekend_rate')]: '25',
                        },
                        relations: { [universal_calculations_2_fixture_js_1.PARENT]: id },
                    });
                    strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                    return line.readBack.recordId;
                };
                const first = await addLine('1', '40.35');
                const second = await addLine('2', '50');
                const header = async () => stored('custom_rental_contract', id);
                const nets = async (ids) => Promise.all(ids.map(async (lineId) => (await stored('custom_rental_contract_lines', lineId))[(0, universal_calculations_2_fixture_js_1.l)('rental_net')]));
                // 153.94 + 180.00 = 333.94 / 8 = 41.7425 -> 41.74
                strict_1.default.equal((await header())[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '41.74', 'the stored total over the lines is not their amount as written');
                const current = await world.read('custom_client', gamma);
                const raised = await world.invoke('custom_client_update', {
                    recordId: gamma,
                    expectedRevision: current.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '20' },
                });
                strict_1.default.equal(raised.outcome, 'succeeded', JSON.stringify(raised));
                // A line edit (not a contract save): the line reads the stored
                // 10 %, and the refresh re-reads the totals only.
                const before = await world.read('custom_rental_contract_lines', first);
                const edited = await world.invoke('custom_rental_contract_lines_update', {
                    recordId: first,
                    expectedRevision: before.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: '50' },
                });
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                const third = await addLine('3', '40.35');
                const afterLines = await header();
                strict_1.default.equal(afterLines[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '10', "a line write re-read the header's linked value; its lines were priced at the stored one");
                strict_1.default.deepEqual(await nets([first, second, third]), [
                    '180',
                    '180',
                    '153.94',
                ]);
                // 180.00 + 180.00 + 153.94 = 513.94 / 8 = 64.2425 -> 64.24
                strict_1.default.equal(afterLines[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '64.24', "a line write left its header's stored total formula stale");
                // The contract's save re-reads the client and re-derives every
                // line at 20 % together: 160.00 + 160.00 + 136.84 = 456.84 / 8
                // = 57.105 -> half even 57.10.
                const headBefore = await world.read('custom_rental_contract', id);
                const saved = await world.invoke('custom_rental_contract_update', {
                    recordId: id,
                    expectedRevision: headBefore.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '11' },
                });
                strict_1.default.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
                const afterSave = await header();
                strict_1.default.equal(afterSave[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '20', 'the header save did not re-read the linked client');
                strict_1.default.deepEqual(await nets([first, second, third]), ['160', '160', '136.84'], 'a contract save left lines priced at the earlier linked value');
                strict_1.default.equal(afterSave[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '57.1', 'a header save that re-derived its lines left its stored total over them stale');
            });
            await t.test('fix round 3 (2a): a line whose record id also names a line of another company refreshes and reads only its own company', async () => {
                const otherCompany = '00000000-0000-4000-8000-0000000000c3';
                const made = await world.invoke('legal_entity_create', {
                    recordId: otherCompany,
                    values: {
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_code`]: 'CALC2-C',
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_name`]: 'Third company',
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_status`]: `${line_totals_fixture_js_1.NS}:option.legal_entity_status_active`,
                    },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                const shared = (0, node_crypto_1.randomUUID)();
                const lineIn = async (headerId, legalEntityId) => {
                    const line = await world.invoke('custom_rental_contract_lines_create', {
                        recordId: shared,
                        legalEntityId,
                        values: {
                            [(0, universal_calculations_2_fixture_js_1.l)('line_number')]: '1',
                            [(0, universal_calculations_2_fixture_js_1.l)('item')]: 'Lift',
                            [(0, universal_calculations_2_fixture_js_1.l)('start')]: '2026-12-18',
                            [(0, universal_calculations_2_fixture_js_1.l)('end')]: '2026-12-21',
                            [(0, universal_calculations_2_fixture_js_1.l)('minimum_days')]: '5',
                            [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: '40.35',
                            [(0, universal_calculations_2_fixture_js_1.l)('weekend_rate')]: '25',
                        },
                        relations: { [universal_calculations_2_fixture_js_1.PARENT]: headerId },
                    });
                    strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                    return line;
                };
                // The other company's contract (client discount 50 %) holds a
                // line with the same record id, archived, stored first.
                const foreignClient = await client({ [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '50', [(0, universal_calculations_2_fixture_js_1.c)('rebate_rate')]: '0.5' }, otherCompany);
                const foreign = await contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '10' }, foreignClient, otherCompany);
                strict_1.default.equal(foreign.outcome, 'succeeded', JSON.stringify(foreign));
                const foreignLine = await lineIn(foreign.readBack.recordId, otherCompany);
                const archived = await world.invoke('custom_rental_contract_lines_archive', {
                    recordId: shared,
                    expectedRevision: foreignLine.readBack.revision,
                });
                strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
                const ownClient = await client({
                    [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '10',
                    [(0, universal_calculations_2_fixture_js_1.c)('rebate_rate')]: '0.01',
                });
                const own = await contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '10' }, ownClient);
                strict_1.default.equal(own.outcome, 'succeeded', JSON.stringify(own));
                const ownId = own.readBack.recordId;
                await lineIn(ownId, agent_world_js_1.COMPANY);
                strict_1.default.equal((await stored('custom_rental_contract', ownId))[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '19.24', "the stored total over the lines is not its own company's lines as written");
                const edited = await world.invoke('custom_rental_contract_lines_update', {
                    recordId: shared,
                    expectedRevision: (await world.read('custom_rental_contract_lines', shared)).revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.l)('weekday_rate')]: '50' },
                });
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                // 200.00 less 10 % = 180.00 (never the other company's 50 %).
                strict_1.default.equal((await stored('custom_rental_contract_lines', shared))[(0, universal_calculations_2_fixture_js_1.l)('rental_net')], '180', "a line edit read another company's header through a colliding record id");
                // 180.00 / 8 = 22.50.
                strict_1.default.equal((await stored('custom_rental_contract', ownId))[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '22.5', "a line edit refreshed another company's header through a colliding record id");
                // Fix round 4 (C3): the header save's re-derive of that line
                // reads its header in the line's own company: the own client
                // at 20 % (200.00 less 20 % = 160.00), never the other
                // company's 50 % header through the colliding line id.
                const clientNow = await world.read('custom_client', ownClient);
                const raised = await world.invoke('custom_client_update', {
                    recordId: ownClient,
                    expectedRevision: clientNow.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '20' },
                });
                strict_1.default.equal(raised.outcome, 'succeeded', JSON.stringify(raised));
                const saved = await world.invoke('custom_rental_contract_update', {
                    recordId: ownId,
                    expectedRevision: (await world.read('custom_rental_contract', ownId)).revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '11' },
                });
                strict_1.default.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
                strict_1.default.equal((await stored('custom_rental_contract', ownId))[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '20', 'the header save did not re-read the linked client');
                strict_1.default.equal((await stored('custom_rental_contract_lines', shared))[(0, universal_calculations_2_fixture_js_1.l)('rental_net')], '160', "a header save re-derived its line from another company's header through a colliding record id");
                // 160.00 / 8 = 20.00.
                strict_1.default.equal((await stored('custom_rental_contract', ownId))[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '20', 'a header save that re-derived its lines left its stored total over them stale');
            });
            await t.test("a formula's link read never reads another company's record", async () => {
                const second = (0, node_crypto_1.randomUUID)();
                const company = await world.invoke('legal_entity_create', {
                    recordId: second,
                    values: {
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_code`]: 'CALC2-B',
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_name`]: 'Second company',
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_status`]: `${line_totals_fixture_js_1.NS}:option.legal_entity_status_active`,
                    },
                });
                strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
                const foreign = await client({ [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '50', [(0, universal_calculations_2_fixture_js_1.c)('rebate_rate')]: '0.5' }, second);
                const crossed = await outcomeOf(() => contract({ [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '100' }, foreign));
                strict_1.default.deepEqual(crossed, { code: 'MODULE_DERIVED_LINK_NOT_FOUND' }, "a formula read another company's client");
            });
            await t.test("a later change of the client alone does not recalculate the contract; an edit of the contract's own operand reads the client then", async () => {
                const current = await world.read('custom_client', acme);
                const edited = await world.invoke('custom_client_update', {
                    recordId: acme,
                    expectedRevision: current.revision,
                    patch: {
                        [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '20',
                        [(0, universal_calculations_2_fixture_js_1.c)('rebate_rate')]: '0.02',
                    },
                });
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                const head = await stored('custom_rental_contract', contractId);
                strict_1.default.equal(head[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '10');
                strict_1.default.equal(head[(0, universal_calculations_2_fixture_js_1.h)('client_rebate')], '12.51');
                const before = await world.read('custom_rental_contract', contractId);
                const revenue = await world.invoke('custom_rental_contract_update', {
                    recordId: contractId,
                    expectedRevision: before.revision,
                    patch: { [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '500' },
                });
                strict_1.default.equal(revenue.outcome, 'succeeded', JSON.stringify(revenue));
                const after = await stored('custom_rental_contract', contractId);
                strict_1.default.equal(after[(0, universal_calculations_2_fixture_js_1.h)('client_rebate')], '10'); // 500 x 0.02
                // L1 / orchestrator ruling 2: one snapshot per save. The copy
                // of the discount is re-read in the same save as the rebate,
                // so the record never holds two values of the client's numbers.
                strict_1.default.equal(after[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '20', 'two formulas of one save read two different snapshots');
            });
            await t.test('S1: two links to one record type each store their own record (Client and Ship to)', async () => {
                const billTo = await client({ [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '7' });
                const shipTo = await client({ [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '31' });
                const created = await world.invoke('custom_rental_contract_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, universal_calculations_2_fixture_js_1.h)('name')]: 'Two clients',
                        [(0, universal_calculations_2_fixture_js_1.h)('currency')]: 'USD',
                        [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '100',
                    },
                    relations: { [universal_calculations_2_fixture_js_1.CLIENT_LINK]: billTo, [universal_calculations_2_fixture_js_1.SHIP_TO]: shipTo },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                const head = await stored('custom_rental_contract', created.readBack.recordId);
                strict_1.default.equal(head[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '7', "a formula stored another link's record");
                strict_1.default.equal(head[(0, universal_calculations_2_fixture_js_1.h)('ship_discount')], '31', "a formula stored another link's record");
            });
            await t.test("S1: a record's link to its own type stores the linked record, never its own field", async () => {
                const parent = await client({ [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '30' });
                const created = await world.invoke('custom_client_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, universal_calculations_2_fixture_js_1.c)('name')]: 'Child',
                        [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '10',
                    },
                    relations: { [universal_calculations_2_fixture_js_1.PARENT_CLIENT]: parent },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                const child = await stored('custom_client', created.readBack.recordId);
                strict_1.default.equal(child[(0, universal_calculations_2_fixture_js_1.c)('parent_discount')], '30', "a formula stored another link's record");
                strict_1.default.equal(child[(0, universal_calculations_2_fixture_js_1.c)('own_share')], '0.1');
            });
            await t.test("S1: a line's link to its header's type stores that record, not its header", async () => {
                const job = async (rate) => {
                    const result = await world.invoke('custom_job_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: { [(0, universal_calculations_2_fixture_js_1.j)('name')]: 'Job', [(0, universal_calculations_2_fixture_js_1.j)('rate')]: rate },
                    });
                    strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                    return result.readBack.recordId;
                };
                const header = await job('40');
                const original = await job('55');
                const line = await world.invoke('custom_job_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, universal_calculations_2_fixture_js_1.jl)('line_number')]: '1',
                        [(0, universal_calculations_2_fixture_js_1.jl)('task')]: 'Fit',
                        [(0, universal_calculations_2_fixture_js_1.jl)('hours')]: '2',
                    },
                    relations: { [universal_calculations_2_fixture_js_1.JOB_PARENT]: header, [universal_calculations_2_fixture_js_1.ORIGINAL]: original },
                });
                strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                const values = await stored('custom_job_lines', line.readBack.recordId);
                strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.jl)('header_rate')], '40', "a formula stored another link's record");
                strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.jl)('original_rate')], '55', "a formula stored another link's record");
            });
            void universal_calculations_2_fixture_js_1.CONTRACT;
            void universal_calculations_2_fixture_js_1.LINES;
        }
        finally {
            await runtime.close();
        }
    });
});
