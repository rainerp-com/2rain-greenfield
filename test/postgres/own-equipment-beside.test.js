"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-741 (estimate 190 s)
/**
 * MADE-COST-1, part 4, what happens beside own equipment: its place changes,
 * its item is merged, two people press at once, a step is called alone. Each
 * piece stands at 450.00:
 *
 * | step                              | MAIN       | NORTH      | stock  | equipment |
 * | it is own equipment, kept at MAIN | 0 for 0    |            |   0.00 |    450.00 |
 * | "Kept at" becomes NORTH           | 0 for 0    | 0 for 0    |   0.00 |    450.00 |
 * | back into stock the same day      | 0 for 0    | 1 for 1    | 450.00 |      0.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const own_equipment_world_js_1 = require("../helpers/own-equipment-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('MADE-COST-1: own equipment changes its place, its item is merged, and two press at once', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-equipment-beside', async ({ connection, pool }) => {
        const w = await (0, own_equipment_world_js_1.ownEquipmentWorld)('own-beside', connection, pool);
        try {
            const company = w.scope[2];
            const [north, out] = [await w.place('NORTH'), await w.place('OUT')];
            const nothingApart = async () => strict_1.default.deepEqual(await w.reconciled(), [
                { difference: '0', first: null },
            ]);
            const equipmentBooks = async () => (await w.ledger())['1500'] ?? '0.00';
            const numbered = { tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_unit` };
            let n = 0;
            /** One made for 450.00, and the record of it at MAIN. */
            const made = async (item, followed = true) => {
                const name = `SN-${String(++n)}`;
                const { recordId: job } = await w.making(`Job ${name}`, item, '1', []);
                await w.outside(job, '450');
                const finish = await w.finished(job, item, '1', followed ? { serial: name } : {});
                await w.putIn(finish);
                const { recordId } = await w.world.create(own_equipment_world_js_1.UNIT, { name }, { stock_item: item, available_at: w.main, out_at: out });
                return { unit: recordId, name };
            };
            const today = (await pool.query("SELECT (now() AT TIME ZONE 'America/Edmonton')::date::text AS day")).rows[0].day;
            const account = (await pool.query("SELECT account_id::text AS id FROM platform.ledger_accounts WHERE account_code='1500'")).rows[0].id;
            const FORM = { months: '45', ready: today, account };
            const become = (unit) => w.agreed('becomeEquipment', unit, FORM);
            const back = (unit) => w.agreed('backToStock', unit, {});
            await t.test('F3: own equipment is kept at another place, and goes back into stock there', async () => {
                const item = await w.item('GRINDER', numbered);
                const { unit, name } = await made(item);
                await become(unit);
                await w.keptAt(unit, north);
                strict_1.default.deepEqual(await w.counted(item, name), {});
                const text = await back(unit);
                strict_1.default.match(text, /CAD 450\.00/u);
                strict_1.default.deepEqual(await w.counted(item, name), { [north]: '1 for 1' }, 'the piece and its unit stand at two places');
                strict_1.default.deepEqual(await w.held(item), ['1', '450.00']);
                strict_1.default.equal(await equipmentBooks(), '0.00');
                await nothingApart();
                // In stock again, its place follows its piece as before.
                await strict_1.default.rejects(w.keptAt(unit, w.main));
            });
            await t.test('F3: of an item not followed by number, the piece of the other unit stays where it is', async () => {
                const item = await w.item('LAMP');
                const [own, other] = [
                    await made(item, false),
                    await made(item, false),
                ];
                await become(own.unit);
                await w.keptAt(own.unit, north);
                strict_1.default.deepEqual(await w.counted(item, null), {
                    [w.main]: '1 for 1',
                });
                await strict_1.default.rejects(w.keptAt(other.unit, north), 'a unit in stock leaves its piece behind');
                await back(own.unit);
                strict_1.default.deepEqual(await w.counted(item, null), {
                    [w.main]: '1 for 1',
                    [north]: '1 for 1',
                });
                strict_1.default.deepEqual(await w.held(item), ['2', '900.00']);
                await nothingApart();
            });
            await t.test('F3: kept at the first place again it is still the exact opposite', async () => {
                const item = await w.item('SAW', numbered);
                const { unit, name } = await made(item);
                const before = await w.ledger();
                await become(unit);
                await w.keptAt(unit, north);
                await w.keptAt(unit, w.main);
                strict_1.default.match(await back(unit), /taken back exactly/u);
                strict_1.default.deepEqual(await w.ledger(), before);
                strict_1.default.deepEqual(await w.counted(item, name), {
                    [w.main]: '1 for 1',
                });
            });
            await t.test('its item was merged meanwhile: it goes back as the item that stayed', async () => {
                const [old, kept] = [
                    await w.item('DRILL-OLD'),
                    await w.item('DRILL'),
                ];
                const { unit } = await made(old, false);
                await become(unit);
                // What still names the old item is pointed at the other first.
                for (const [type, link] of [
                    [own_equipment_world_js_1.UNIT, `${own_equipment_world_js_1.UNIT}_stock_item`],
                    [part_for_record_designs_js_1.JOB, `${part_for_record_designs_js_1.JOB}_makes`],
                ]) {
                    const table = w.table((0, part_for_record_designs_js_1.entity)(type));
                    const column = table.link(`${part_for_record_designs_js_1.ns}relation.${link}`);
                    await pool.query(`UPDATE ${table.name} SET ${column}=$2 WHERE ${column}=$1`, [old, kept]);
                }
                const pair = {
                    entityId: (0, part_for_record_designs_js_1.entity)('item'),
                    duplicateId: old,
                    keepId: kept,
                };
                const merges = w.runtime.recordMerges;
                const seen = await w.runtime.entry.run(w.manager, (view) => merges.preview(view, pair));
                strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
                const { confirmation } = seen;
                const done = await w.runtime.entry.run(w.manager, (view) => merges.confirm(view, {
                    ...pair,
                    ...confirmation,
                    requestKey: (0, node_crypto_1.randomUUID)(),
                }));
                strict_1.default.equal(done.kind, 'merged', JSON.stringify(done));
                await back(unit);
                strict_1.default.deepEqual(await w.held(kept), ['1', '450.00']);
                strict_1.default.deepEqual(await w.counted(kept, null), {
                    [w.main]: '1 for 1',
                });
                await nothingApart();
            });
            await t.test('its place was archived meanwhile: said in words, and nothing is lost', async () => {
                const item = await w.item('PRESS', numbered);
                const { unit } = await made(item);
                await become(unit);
                const yard = await w.place('YARD');
                await w.keptAt(unit, yard);
                const table = w.table((0, part_for_record_designs_js_1.entity)('location')).name;
                await pool.query(`UPDATE ${table} SET archived_at=now() WHERE record_id=$1`, [yard]);
                strict_1.default.match((await w.read('backToStock', unit, {})).text, /place this record names is archived/u);
                await w.keptAt(unit, north);
                await back(unit);
                strict_1.default.deepEqual(await w.held(item), ['1', '450.00']);
            });
            await t.test('taken back exactly, its record can be merged; as equipment it cannot', async () => {
                const item = await w.item('LATHE', numbered);
                const { unit } = await made(item);
                const mergeable = () => w.scoped(async (db) => {
                    await db.query("SELECT set_config('north_star.merging_record',$1,true)", [unit]);
                    await db.query('SELECT north_star_internal.require_record_archivable($1,$2)', [`${part_for_record_designs_js_1.ns}entity.${own_equipment_world_js_1.UNIT}`, unit]);
                });
                await become(unit);
                await strict_1.default.rejects(mergeable(), /merge\.fixedAsset/u);
                await back(unit);
                await mergeable();
            });
            await t.test('two press “Becomes own equipment” at once: one does it, the other is refused, and one piece left', async () => {
                const item = await w.item('CRANE', numbered);
                const { unit } = await made(item);
                const before = Number(await equipmentBooks());
                const both = [
                    await w.read('becomeEquipment', unit, FORM),
                    await w.read('becomeEquipment', unit, FORM),
                ];
                const answers = await Promise.all(both.map((one) => one.done()));
                strict_1.default.deepEqual(answers.map((answer) => answer?.kind).sort(), ['done', 'refused'], JSON.stringify(answers).slice(0, 900));
                strict_1.default.equal((await w.register(unit)).length, 1);
                strict_1.default.equal(Number(await equipmentBooks()) - before, 450);
                strict_1.default.deepEqual(await w.held(item), ['0', '0.00']);
                await nothingApart();
            });
            await t.test('the last step called alone, or for another piece, books nothing', async () => {
                const item = await w.item('HOIST', numbered);
                const [one, two] = [await made(item), await made(item)];
                const finish = (move, grant) => w.scoped((db) => db.query(`SELECT platform.own_equipment_apply('finish',NULL,NULL,NULL,NULL,NULL,NULL,$1,NULL,NULL,NULL,$2,gen_random_uuid())`, [move, grant]));
                await strict_1.default.rejects(finish((0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()), /stockAccounting\.approvalRequired/u);
                await become(one.unit);
                await become(two.unit);
                const moves = (await pool.query(`SELECT m.move_id::text AS move,p.grant_id::text AS grant FROM platform.own_equipment_moves m
                     JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,transaction_id)
                    WHERE m.record_id=ANY($1) ORDER BY m.record_id=$2 DESC`, [[one.unit, two.unit], one.unit])).rows;
                strict_1.default.equal(moves.length, 2);
                const before = await w.ledger();
                // Its own yes, once more; and the yes to one piece for the other.
                for (const [move, grant] of [
                    [moves[0].move, moves[0].grant],
                    [moves[1].move, moves[0].grant],
                    [(0, node_crypto_1.randomUUID)(), moves[0].grant],
                ])
                    await strict_1.default.rejects(finish(move, grant), /ownEquipment\.changed/u, 'a step called alone books');
                strict_1.default.deepEqual(await w.ledger(), before);
                await nothingApart();
            });
            await t.test('a piece that is booked stays booked; one that is lost, or of another company, is refused', async () => {
                const item = await w.item('TRUCK', numbered);
                const { unit } = await made(item);
                const read = () => w.read('becomeEquipment', unit, FORM);
                const table = w.table(`${part_for_record_designs_js_1.ns}entity.${own_equipment_world_js_1.UNIT}`).name;
                const belongsTo = (owner) => w.scoped(async (db) => {
                    await db.query("SET LOCAL session_replication_role='replica'");
                    await db.query(`UPDATE ${table} SET legal_entity_id=$2 WHERE record_id=$1`, [unit, owner]);
                });
                await belongsTo((0, node_crypto_1.randomUUID)());
                const foreign = await read();
                strict_1.default.match(foreign.text, /"kind":"refused"/u);
                strict_1.default.doesNotMatch(foreign.text, /450/u);
                await strict_1.default.rejects(w.scoped(async (db, release) => {
                    await db.query(`SELECT platform.own_equipment_review($1,1,'','','',$2::jsonb)`, [
                        release,
                        JSON.stringify({
                            act: 'become',
                            entity: `${part_for_record_designs_js_1.ns}entity.${own_equipment_world_js_1.UNIT}`,
                            record: unit,
                        }),
                    ]);
                }), /ownEquipment\.unavailable/u);
                await belongsTo(company);
                const visit = await w.u.confirmedVisit(unit);
                // Whether a unit is lost has its own tests; here it says so.
                const name = 'north_star_internal.booking_unit_lost(uuid)';
                const { rows } = await pool.query(`SELECT pg_get_functiondef('${name}'::regprocedure) AS text`);
                await pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_unit_lost(of_key uuid) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT true'`);
                strict_1.default.match((await read()).text, /This piece is lost/u);
                await pool.query(rows[0].text);
                await become(unit);
                const shelf = await w.u.onHand(w.main, item);
                const gone = await visit.handOver();
                strict_1.default.equal(gone.state, 'inUse');
                strict_1.default.equal(await w.u.onHand(w.main, item), shelf);
                await visit.giveBack(gone.revision);
                await back(unit);
                strict_1.default.deepEqual(await w.held(item), ['1', '450.00']);
                await nothingApart();
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
