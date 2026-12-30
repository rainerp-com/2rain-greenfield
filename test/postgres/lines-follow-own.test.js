"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-768 (estimate 200 s)
/**
 * LINES-FOLLOW-1, "my own request", on PostgreSQL, for a repair and for a sale:
 * a role that adds lines and changes only the ones it made itself. Ben is a
 * helper; Eva is the office. 4 hoses are held for Eva's line all the way
 * through, whatever Ben presses and through whichever door.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const shared_names_js_1 = require("../../packages/canonical-model/src/shared-names.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const postgres_js_1 = require("../helpers/postgres.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const batch_279_lines_js_1 = require("../helpers/batch-279-lines.js");
const lines_follow_world_js_1 = require("../helpers/lines-follow-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const BEN = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const NOT_OWN = /^MODULE_NOT_OWN_LINE: Another person made this line, and your role changes only the lines it made itself\. Nothing was changed\./u;
(0, node_test_1.default)('LINES-FOLLOW-1: a role that changes only the lines it made itself', { timeout: 900_000 }, async (t) => {
    const authored = lines_follow_designs_js_1.TRADES.reduce(batch_279_lines_js_1.moving, (0, lines_follow_designs_js_1.withOwnLines)((0, lines_follow_designs_js_1.withFollowing)({ itemLater: true })));
    await (0, postgres_js_1.withEphemeralPostgres)('lines-follow-own', async ({ connection, pool }) => {
        const w = await (0, lines_follow_world_js_1.linesFollowWorld)(authored, 'lines-follow-own', connection, pool);
        const [tenant, environment, company] = w.scope;
        const idOf = (who) => w.runtime.entry.run(who, (view) => Promise.resolve(view.principalId));
        const ben = await idOf(BEN);
        /** Ben's roles from now on: every right the office has, by key. */
        const roles = async (...held) => {
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3 AND revoked_at IS NULL`, [tenant, environment, ben]);
            for (const [key, of] of held) {
                const role = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [tenant, environment, role, `staff-business:${key}:${role}`]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
               SELECT DISTINCT $1::uuid, $2::uuid, $3::uuid, g.permission_id, g.resource_id
                 FROM platform.current_policy_permission_grants g
                 JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
                WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $4
                  AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [tenant, environment, role, await idOf(w.manager)]);
                // He sees the names of items, as somebody of one company does.
                await pool.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING', [
                    tenant,
                    environment,
                    role,
                    shared_names_js_1.SHARED_NAMES_PERMISSION_ID,
                    shared_names_js_1.SHARED_NAMES_RESOURCE_ID,
                ]);
                await pool.query('INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1, $2, $3, $4, $5, $6)', [tenant, environment, (0, node_crypto_1.randomUUID)(), ben, role, of]);
            }
        };
        const act = async (who, operationId, input, channel = 'UI') => w.runtime.entry.run(who, (view) => w.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            confirmationGrant: /_(?:archive|set)$/u.test(operationId)
                ? w.runtime.operationMediation.issueOrdinaryGrant(view, operationId, input)
                : null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, w.runtime.operationMediation.issueInvocation(view, channel, company)));
        try {
            for (const type of lines_follow_designs_js_1.TRADES) {
                const r = w.of(type);
                const lineType = `${type}_lines`;
                const sku = (name) => w.item(`${name}-${type === part_for_record_designs_js_1.JOB ? 'R' : 'S'}`);
                const at = async (line) => ({
                    recordId: line,
                    expectedRevision: Number((await pool.query(`SELECT revision::text AS revision FROM ${w.table((0, part_for_record_designs_js_1.entity)(lineType)).name} WHERE record_id = $1`, [line])).rows[0].revision),
                });
                const change = async (who, line, needed, channel) => act(who, `${part_for_record_designs_js_1.ns}operation.${lineType}_update`, {
                    ...(await at(line)),
                    patch: { [(0, part_for_record_designs_js_1.field)(`${lineType}_needed`)]: needed },
                }, channel);
                const remove = async (who, line) => act(who, `${part_for_record_designs_js_1.ns}operation.${lineType}_archive`, await at(line));
                const restore = async (who, line) => act(who, `${part_for_record_designs_js_1.ns}operation.${lineType}_restore`, await at(line));
                const choose = async (who, line, target) => act(who, `${r.itemLink.replace(':relation.', ':operation.')}_set`, { ...(await at(line)), target });
                const asks = async (record, number) => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    const link = (name) => `${part_for_record_designs_js_1.ns}relation.${lineType}_${name}`;
                    const made = await act(BEN, `${part_for_record_designs_js_1.ns}operation.${lineType}_create`, {
                        recordId,
                        legalEntityId: company,
                        relations: { [link('parent')]: record },
                        values: {
                            [(0, part_for_record_designs_js_1.field)(`${lineType}_line_number`)]: number,
                            [(0, part_for_record_designs_js_1.field)(`${lineType}_description`)]: 'seal, about 40 mm',
                            [(0, part_for_record_designs_js_1.field)(`${lineType}_needed`)]: '1',
                        },
                    });
                    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                    return recordId;
                };
                await t.test(`${type}: Ben adds, changes, removes, brings back and gives an item to his own line, and touches none of Eva's`, async () => {
                    await roles([lines_follow_designs_js_1.HELPER, company]);
                    const hose = await sku('HOSE');
                    const seal = await sku('SEAL');
                    await w.shelve(hose, '4');
                    await w.shelve(seal, '3');
                    const a = await r.open('Office', [[hose, '4']]);
                    const eva = a.lines[0];
                    const mine = await asks(a.recordId, '2');
                    await change(BEN, mine, '2');
                    await choose(BEN, mine, seal);
                    strict_1.default.equal(await w.heldFor(mine), 2);
                    await remove(BEN, mine);
                    strict_1.default.equal(await w.heldFor(mine), 0);
                    await restore(BEN, mine);
                    strict_1.default.equal(await w.heldFor(mine), 2);
                    // The office changed it: it stays Ben's.
                    await change(w.manager, mine, '3');
                    await change(BEN, mine, '1');
                    strict_1.default.equal(await w.heldFor(mine), 1);
                    const stands = { here: 4, held: 4, free: 0 };
                    for (const [name, press] of [
                        ['lowers', () => change(BEN, eva, '1')],
                        ['removes', () => remove(BEN, eva)],
                        ['gives another item to', () => choose(BEN, eva, seal)],
                    ]) {
                        strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(press()), NOT_OWN, `Ben ${name}`);
                        strict_1.default.deepEqual(await w.shelf(hose), stands, name);
                    }
                    for (const channel of ['IMPORT', 'API', 'AGENT'])
                        strict_1.default.doesNotMatch(await (0, lines_follow_world_js_1.refusal)(change(BEN, eva, '1', channel)), /^saved/u, channel);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(change(BEN, eva, '1', 'IMPORT')), NOT_OWN);
                    await remove(w.manager, eva);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(restore(BEN, eva)), NOT_OWN);
                    strict_1.default.deepEqual(await w.shelf(hose), {
                        here: 4,
                        held: 0,
                        free: 4,
                    });
                    await restore(w.manager, eva);
                    strict_1.default.deepEqual(await w.shelf(hose), stands);
                });
                await t.test(`${type}: Ben moves his own line to another record, and none of Eva's`, async () => {
                    await roles([lines_follow_designs_js_1.HELPER, company]);
                    const { move } = (0, batch_279_lines_js_1.moverOf)(w, authored, type);
                    const belt = await sku('BELT');
                    const bolt = await sku('BOLT');
                    await w.shelve(belt, '4');
                    await w.shelve(bolt, '3');
                    const from = await r.open('Leaves', [[belt, '4']]);
                    const to = await r.open('Comes', [[bolt, '1']]);
                    const eva = from.lines[0];
                    const mine = await asks(from.recordId, '2');
                    await choose(BEN, mine, bolt);
                    const into = to.recordId;
                    strict_1.default.match(await move(from.recordId, { lines: [eva], into }, 'buyer'), /your role changes only the lines it made itself/u);
                    strict_1.default.match(await move(from.recordId, { lines: [mine, eva], into }, 'buyer'), /your role changes only the lines it made itself/u);
                    strict_1.default.equal(await w.heldFor(eva), 4);
                    const table = w.table((0, part_for_record_designs_js_1.entity)(lineType));
                    const parent = async (line) => (await pool.query(`SELECT ${table.link(`${part_for_record_designs_js_1.ns}relation.${lineType}_parent`)}::text AS parent FROM ${table.name} WHERE record_id = $1`, [line])).rows[0].parent;
                    strict_1.default.equal(await parent(mine), from.recordId);
                    strict_1.default.equal(await move(from.recordId, { lines: [mine], into }, 'buyer'), 'Moved: 1 line to Comes.');
                    strict_1.default.equal(await parent(mine), into);
                    strict_1.default.equal(await parent(eva), from.recordId);
                });
                await t.test(`${type}: another role lifts it only in the company of the record, and a line nobody is known to have made is not his`, async () => {
                    const hose = await sku('TUBE');
                    await w.shelve(hose, '4');
                    const a = await r.open('Elsewhere', [[hose, '4']]);
                    const eva = a.lines[0];
                    // The office in another company, a helper in this one.
                    await roles([lines_follow_designs_js_1.HELPER, company], ['office', (0, node_crypto_1.randomUUID)()]);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(change(BEN, eva, '1')), NOT_OWN);
                    // A line made together with its record has no maker of its own.
                    const table = w.table((0, part_for_record_designs_js_1.entity)(lineType));
                    const copied = (0, node_crypto_1.randomUUID)();
                    const mine = await asks(a.recordId, '2');
                    const columns = (await pool.query(`SELECT attname AS name FROM pg_attribute
                      WHERE attrelid = '${table.name}'::regclass AND attnum > 0
                        AND NOT attisdropped AND attgenerated = '' AND attname NOT IN ('record_id', $1)`, [table.column((0, part_for_record_designs_js_1.field)(`${lineType}_line_number`))])).rows.map(({ name }) => `"${name}"`);
                    await pool.query(`INSERT INTO ${table.name} (record_id, ${table.column((0, part_for_record_designs_js_1.field)(`${lineType}_line_number`))}, ${columns.join(', ')})
                   SELECT $1, 3, ${columns.join(', ')} FROM ${table.name} WHERE record_id = $2`, [copied, mine]);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(change(BEN, copied, '2')), NOT_OWN);
                    // That he changed it once, as the office, makes it no line of his.
                    await roles([lines_follow_designs_js_1.HELPER, company], ['office', company]);
                    await change(BEN, copied, '3');
                    await roles([lines_follow_designs_js_1.HELPER, company]);
                    strict_1.default.match(await (0, lines_follow_world_js_1.refusal)(change(BEN, copied, '2')), NOT_OWN, 'who changed a line is taken for who made it');
                    // The office here as well: every line.
                    await roles([lines_follow_designs_js_1.HELPER, company], ['office', company]);
                    await change(BEN, eva, '2');
                    strict_1.default.equal(await w.heldFor(eva), 2);
                    // Asked and answered with the office's right, and without it.
                    const input = {
                        ...(await at(eva)),
                    };
                    const operationId = `${part_for_record_designs_js_1.ns}operation.${lineType}_archive`;
                    const refused = await (0, lines_follow_world_js_1.refusal)(w.runtime.entry.run(BEN, async (view) => {
                        const grant = w.runtime.operationMediation.issueOrdinaryGrant(view, operationId, input);
                        await roles([lines_follow_designs_js_1.HELPER, company]);
                        return w.runtime.operationGateway.invoke(view, {
                            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId,
                            input,
                            confirmationGrant: grant,
                            idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        }, w.runtime.operationMediation.issueInvocation(view, 'UI', company));
                    }));
                    strict_1.default.doesNotMatch(refused, /^saved/u);
                    strict_1.default.deepEqual(await w.shelf(hose), {
                        here: 4,
                        held: 2,
                        free: 2,
                    });
                });
            }
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
