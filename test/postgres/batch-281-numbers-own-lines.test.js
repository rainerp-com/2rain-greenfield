"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-631 (estimate 120 s)
/**
 * BATCH-281: NUMBERS-MANY-1 for somebody whose role changes only the lines it
 * made itself (LINES-FOLLOW-1). Ben gives five numbers on his own finish: the
 * line he saved keeps the first, four are added, and one press puts them into
 * stock at 96.90 each. On a line that somebody else made he is refused, and
 * nothing of that finish changes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const finish_world_js_1 = require("../helpers/finish-world.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const numbers_many_world_js_1 = require("../helpers/numbers-many-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const LINES = `${finish_world_js_1.FINISHED}_lines`;
const BEN = { actor: 'buyer' };
(0, node_test_1.default)('BATCH-281: five numbers on lines of one’s own, and none on somebody else’s', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('batch-281-own-numbers', async ({ connection, pool }) => {
        const w = await (0, numbers_many_world_js_1.numbersManySteps)(await (0, finish_world_js_1.finishWorld)('batch-281-own-numbers', connection, pool, (0, part_for_record_designs_js_1.changed)((0, finish_world_js_1.finishDesign)(), (0, lines_follow_designs_js_1.ownLinesChange)(finish_world_js_1.FINISHED))), pool);
        try {
            const set = await w.item('SET');
            const frame = await w.followed('FRAME', 'unit');
            await w.shelf([[set, '10', '96.9']]);
            const job = await w.making('Job 1', frame, '10', [[set, '10']]);
            await w.take(job.recordId);
            // Ben holds the helper's role and no other, with every right.
            const [tenant, environment] = w.scope;
            const idOf = (who) => w.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${who}` } }, (view) => Promise.resolve(view.principalId));
            const [ben, office] = [await idOf('buyer'), await idOf('manager')];
            const role = (0, node_crypto_1.randomUUID)();
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [tenant, environment, ben]);
            await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3::uuid, 'staff-business:' || $4 || ':' || $3::text)`, [tenant, environment, role, lines_follow_designs_js_1.HELPER]);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
             SELECT DISTINCT $1::uuid, $2::uuid, $3::uuid, g.permission_id, g.resource_id
               FROM platform.current_policy_permission_grants g
               JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
              WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $4
                AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [tenant, environment, role, office]);
            await pool.query('INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id) VALUES ($1, $2, gen_random_uuid(), $3, $4)', [tenant, environment, ben, role]);
            const press = async (operation, input, who) => {
                const done = await w.world.invoke(operation, input, who);
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                return done;
            };
            const document = async (who) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await press(`${finish_world_js_1.FINISHED}_create`, {
                    recordId,
                    legalEntityId: w.scope[2],
                    values: {
                        [(0, part_for_record_designs_js_1.field)(`${finish_world_js_1.FINISHED}_name`)]: 'Finish',
                        [(0, part_for_record_designs_js_1.field)(`${finish_world_js_1.FINISHED}_finished_at`)]: w.instant(),
                    },
                    relations: { [(0, part_for_record_designs_js_1.relation)(`${finish_world_js_1.FINISHED}_made_on`)]: job.recordId },
                }, who);
                return recordId;
            };
            const line = async (finish, at, number, who) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await press(`${LINES}_create`, {
                    recordId,
                    legalEntityId: w.scope[2],
                    values: {
                        [(0, part_for_record_designs_js_1.field)(`${LINES}_line_number`)]: String(at),
                        [(0, part_for_record_designs_js_1.field)(`${LINES}_quantity`)]: '1',
                        [(0, part_for_record_designs_js_1.field)(`${LINES}_unit`)]: 'EA',
                        ...(number && {
                            [(0, part_for_record_designs_js_1.field)(`${LINES}_lot_or_serial_number`)]: number,
                        }),
                    },
                    relations: {
                        [(0, part_for_record_designs_js_1.relation)(`${LINES}_parent`)]: finish,
                        [(0, part_for_record_designs_js_1.relation)(`${LINES}_item`)]: frame,
                        [(0, part_for_record_designs_js_1.relation)(`${LINES}_stock_location`)]: w.main,
                    },
                }, who);
                return recordId;
            };
            /** Five numbers on a saved line, as its form saves them. */
            const five = async (finish, saved, first) => {
                await press(`${LINES}_update`, {
                    recordId: saved,
                    expectedRevision: 1,
                    patch: {
                        [(0, part_for_record_designs_js_1.field)(`${LINES}_lot_or_serial_number`)]: `${first}1`,
                    },
                }, BEN);
                for (const at of [2, 3, 4, 5])
                    await line(finish, at, `${first}${String(at)}`, BEN);
            };
            const own = await document(BEN);
            await five(own, await line(own, 1, null, BEN), 'F-00');
            await w.move(finish_world_js_1.FINISHED, own, 'mark_ready');
            await w.putIn(own);
            strict_1.default.deepEqual(await w.held(frame), ['5', '484.50']);
            strict_1.default.deepEqual(await w.costs(own), Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`F-00${String(n)}`, '9690'])));
            const theirs = await document(undefined);
            const saved = await line(theirs, 1, null, undefined);
            await strict_1.default.rejects(five(theirs, saved, 'G-00'), { code: 'MODULE_NOT_OWN_LINE' }, 'five numbers were given on a line that somebody else made');
            strict_1.default.deepEqual([
                (await w.linesOf(finish_world_js_1.FINISHED, theirs)).length,
                (await w.world.read(LINES, saved)).values[`${part_for_record_designs_js_1.ns}field.${LINES}_lot_or_serial_number`] ?? null,
            ], [1, null]);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
