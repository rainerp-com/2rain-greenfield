"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SECTION_STEPS = exports.SECTION_PRICE = exports.SECTION_BILL_STEPS = exports.PROJECT = void 0;
exports.sectionWorld = sectionWorld;
/**
 * PARTS-BY-SECTION-1: the workshop of PROOF-2 whose work orders and sections
 * belong to a project, and whose part lines name a section. Every step is a
 * change of Customize; nothing of it is known to the program.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
const parts_by_section_steps_js_1 = require("./parts-by-section-steps.js");
const proof2_make_build_js_1 = require("./proof2-make-build.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const engine_press_js_1 = require("./engine-press.js");
const proof_names_js_1 = require("./proof-names.js");
var parts_by_section_steps_js_2 = require("./parts-by-section-steps.js");
Object.defineProperty(exports, "PROJECT", { enumerable: true, get: function () { return parts_by_section_steps_js_2.PROJECT; } });
Object.defineProperty(exports, "SECTION_BILL_STEPS", { enumerable: true, get: function () { return parts_by_section_steps_js_2.SECTION_BILL_STEPS; } });
Object.defineProperty(exports, "SECTION_PRICE", { enumerable: true, get: function () { return parts_by_section_steps_js_2.SECTION_PRICE; } });
Object.defineProperty(exports, "SECTION_STEPS", { enumerable: true, get: function () { return parts_by_section_steps_js_2.SECTION_STEPS; } });
const { button } = step_catalog_js_1.STEP_CATALOG.moveLine;
const REFUSALS = typeof button === 'string' ? {} : button.refusals;
/** What the tests read and press of sections. */
function sectionWorld(w) {
    const project = (name) => w.create(parts_by_section_steps_js_1.PROJECT, { name });
    const section = (name, of) => w.create(proof2_make_build_js_1.SECTION, { name }, { project: of });
    const line = (job, n, product, needed, of) => w.create(proof2_make_build_js_1.PART, { line_number: String(n), description: 'Part', needed, charge: '0' }, { parent: job, product, ...(of && { for_section: of }) });
    const partsFor = async (type, id) => {
        const { partsFor: read } = await w.world.read(type, id);
        strict_1.default.ok(read?.status === 'available', JSON.stringify(read));
        strict_1.default.equal(read.waiting, 0);
        return read;
    };
    /** The sums, by currency. */
    const parts = async (type, id) => (await partsFor(type, id)).totals.map((one) => one.amount);
    /** Each section with its amount. */
    const on = async (type, id) => (await partsFor(type, id)).parts.map((one) => `${String(one.name)} ${one.amount}`);
    const months = async (id) => (await partsFor(proof2_make_build_js_1.SECTION, id)).months.map((one) => `${one.month} ${one.amount}`);
    const sectionOf = async (id) => {
        const { rows } = await w.pool.query('SELECT part_id::text AS part FROM platform.line_cost_places WHERE line_id=$1 ORDER BY position DESC LIMIT 1', [id]);
        strict_1.default.equal(rows.length, 1, 'where a line stands is not kept');
        return rows[0].part;
    };
    /** As the signed-in person, in the database. */
    const scoped = async (run) => {
        const db = await w.pool.connect();
        try {
            await db.query('BEGIN');
            const { rows } = await db.query(`SELECT (SELECT release_id::text FROM platform.active_release_pointers LIMIT 1) AS release,
            (SELECT principal_id::text FROM platform.staff_record_links LIMIT 1) AS who`);
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [w.scope[0], w.scope[1], rows[0].who]);
            const result = await run(db, rows[0].release);
            await db.query('COMMIT');
            return result;
        }
        catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
        finally {
            db.release();
        }
    };
    /** "Add cost to stock": an amount of an issued bill onto received goods. */
    const addCost = (bill, amount, receipt) => scoped(async (db, release) => {
        const { rows } = await db.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [receipt]);
        const of = [
            release,
            agent_world_js_1.COMPANY,
            (0, proof_names_js_1.entity)(proof2_make_build_js_1.OUTSIDE),
            bill,
            JSON.stringify({ amount, split: 'quantity', receipts: rows[0].id }),
        ];
        const { rows: planned } = await db.query("SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5)->>'digest' AS digest", of);
        const { rows: done } = await db.query("SELECT north_star_internal.stock_cost_add($1,'test:operation.add',$2,$3,$4,$5,$6,gen_random_uuid())->>'id' AS id", [...of, planned[0].digest]);
        return done[0].id;
    });
    /** That cost taken out again. */
    const undoCost = (bill, addition) => scoped(async (db, release) => {
        const { rows } = await db.query("SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4)->>'digest' AS digest", [agent_world_js_1.COMPANY, (0, proof_names_js_1.entity)(proof2_make_build_js_1.OUTSIDE), bill, addition]);
        await db.query("SELECT north_star_internal.stock_cost_undo($1,'test:operation.undo',$2,$3,$4,$5,$6,gen_random_uuid())", [release, agent_world_js_1.COMPANY, (0, proof_names_js_1.entity)(proof2_make_build_js_1.OUTSIDE), bill, addition, rows[0].digest]);
    });
    /**
     * The link of a saved line set to none, or of a section to another project,
     * with what the writer asks before and after it (`line-cost-for.ts`). No page
     * does either: a line only goes to another section (`moveLine`).
     */
    const set = (what, id, to) => scoped(async (db, release) => {
        const type = (0, proof_names_js_1.entity)(what === 'line' ? proof2_make_build_js_1.PART : proof2_make_build_js_1.SECTION);
        const { rows } = await db.query('SELECT * FROM north_star_internal.line_cost_rules($1)', [release]);
        const [table, column] = what === 'line'
            ? [rows[0].line_tab, rows[0].line_part]
            : [rows[0].part_tab, rows[0].part_above];
        const place = () => what === 'line' &&
            db.query('SELECT north_star_internal.line_cost_place($1,$2,$3)', [
                release,
                type,
                id,
            ]);
        await place();
        await db.query(`UPDATE north_star_module."${table}" SET "${column}"=$2 WHERE record_id=$1`, [id, to]);
        const { rows: after } = await db.query('SELECT north_star_internal.line_cost_stray($1,$2,$3) AS stray', [release, type, id]);
        if (after[0].stray)
            throw new Error(`stray ${JSON.stringify(after[0].stray)}`);
        await place();
    });
    const gateway = (0, engine_press_js_1.engineGateway)(w.app.runtime);
    const asManager = (run) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
    const press = (lineId) => ({
        surfaceId: `${engine_press_js_1.N}surface.${proof2_make_build_js_1.PART}_detail`,
        actionId: (0, engine_press_js_1.placedButton)('moveLine', proof2_make_build_js_1.PART, 'detail'),
        company: agent_world_js_1.COMPANY,
        recordId: lineId,
        rowId: null,
    });
    const told = (value) => (typeof value === 'string' ? null : value);
    /** The answer's words read back as what they are about. */
    const readBack = (answer) => {
        if (answer?.kind === 'refused') {
            const { reason, sentence } = answer;
            return {
                kind: 'refused',
                reason,
                ...(sentence !== REFUSALS[reason] && {
                    sentence,
                }),
            };
        }
        if (answer?.kind === 'ask') {
            const [to] = answer.asks;
            strict_1.default.ok(to && to.type === 'choice');
            return { kind: 'choose', choices: to.choices };
        }
        if (answer?.kind === 'done')
            return { kind: 'moved', says: answer.says };
        strict_1.default.ok(answer?.kind === 'review', JSON.stringify(answer));
        const [change] = (0, engine_press_js_1.partOf)(answer, 'changes').rows;
        const sentences = (0, engine_press_js_1.partOf)(answer, 'follows').sentences.map(String);
        const [cost] = sentences;
        const day = /counts from (.+? \d{4})\./u.exec(sentences.join(' '))[1];
        return {
            kind: 'preview',
            from: told(change.now),
            to: told(change.becomes),
            day: new Date(`${day} UTC`).toISOString().slice(0, 10),
            cost: cost.includes('not shown to you')
                ? null
                : [...cost.matchAll(/([A-Z]{3}) ([\d.]+\d)/gu)].map((one) => ({
                    currency: one[1],
                    amount: one[2],
                })),
            confirmation: { digest: answer.digest, proof: answer.proof },
        };
    };
    /** What the button of the line shows. */
    const lookAt = async (lineId, to) => readBack(await asManager((view) => gateway.read(view, press(lineId), to === null ? null : { to })));
    /** The yes to what was shown. */
    const agree = async (lineId, to, seen) => readBack(await asManager((view) => gateway.agree(view, press(lineId), { to }, seen)));
    /** Looked at and agreed to; what was shown. */
    const moveLine = async (lineId, to) => {
        const seen = await lookAt(lineId, to);
        strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
        const done = await agree(lineId, to, seen.confirmation);
        strict_1.default.equal(done.kind, 'moved', JSON.stringify(done));
        return seen;
    };
    return {
        lookAt,
        agree,
        moveLine,
        project,
        section,
        line,
        parts,
        on,
        months,
        sectionOf,
        scoped,
        addCost,
        undoCost,
        set,
    };
}
