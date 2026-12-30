"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LINES = exports.companyDay = exports.WORK_OF = void 0;
exports.madeCostWorld = madeCostWorld;
/**
 * MADE-COST-1: the business of finish-world.ts whose jobs gather hours and
 * other costs. The acts are pressed through the gateway a page uses. Clocked
 * time and rates are written as the clock and "Add a pay rate" leave them:
 * their own writers are tested in rate-asks.test.ts and time-rules.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("./engine-press.js");
const stock_setup_fixture_js_1 = require("./stock-setup-fixture.js");
const finish_world_js_1 = require("./finish-world.js");
const made_cost_designs_js_1 = require("./made-cost-designs.js");
Object.defineProperty(exports, "LINES", { enumerable: true, get: function () { return made_cost_designs_js_1.LINES; } });
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
Object.defineProperty(exports, "companyDay", { enumerable: true, get: function () { return part_for_record_designs_js_1.companyDay; } });
const WORK_OF = (name) => `${part_for_record_designs_js_1.ns}option.${part_for_record_designs_js_1.JOB}_work_${name}`;
exports.WORK_OF = WORK_OF;
async function madeCostWorld(slug, connection, pool, authored = (0, made_cost_designs_js_1.madeCostDesign)()) {
    const w = await (0, finish_world_js_1.finishWorld)(slug, connection, pool, authored);
    const [tenant, environment, company] = w.scope;
    const accounts = new Map();
    const account = async (code, role, label) => {
        const id = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$7)', [
            tenant,
            environment,
            company,
            id,
            code,
            `northstar.ledger:role.${role}`,
            label,
        ]);
        accounts.set(code, id);
    };
    // Bills that name no account keep going to the one they went to.
    await pool.query(`INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
       SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
        WHERE tenant_id=$1 AND account_code='6000'`, [tenant]);
    await account('1410', 'other_current_asset', 'Being built');
    await account('6100', 'expense', 'Wages');
    await account('6190', 'expense', 'Overhead charged');
    await account('6195', 'other_expense', 'Setup charged');
    await (0, stock_setup_fixture_js_1.nameStockSetupForDemoManager)(pool, { tenantId: tenant, environmentId: environment }, await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId)));
    const quietly = async (sql, values) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SET LOCAL session_replication_role='replica'");
            const { rows } = await db.query(sql, [...values]);
            await db.query('COMMIT');
            return rows;
        }
        catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
        finally {
            db.release();
        }
    };
    const block = `${part_for_record_designs_js_1.ns}time.${part_for_record_designs_js_1.JOB}`;
    const worker = (0, node_crypto_1.randomUUID)();
    /** So many minutes on a job, on a day, answered with the work it was. */
    const clocked = async (job, minutes, more = {}) => {
        const entry = (0, node_crypto_1.randomUUID)();
        const day = more.day ?? (0, part_for_record_designs_js_1.companyDay)();
        await quietly(`WITH v AS (INSERT INTO platform.time_entry_revisions(tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
           started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,release_id,request_key,invocation_id)
         SELECT $1,$2,$3,1,$4,$5,$6,$7,gen_random_uuid(),$8,$9,at,at+make_interval(mins=>$10::int),$10::int*60,$11::date,gen_random_uuid(),1,'closed','clockOut','clock','clock',gen_random_uuid(),
             clock_timestamp(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid() FROM (SELECT ($11::date+time '15:00') AT TIME ZONE 'UTC' AS at) x RETURNING *)
       INSERT INTO platform.time_entry_heads(tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at)
         SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at FROM v`, [
            tenant,
            environment,
            entry,
            block,
            more.company ?? company,
            (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            job,
            (0, part_for_record_designs_js_1.entity)('party'),
            worker,
            minutes,
            day,
        ]);
        if (more.work)
            await quietly(`INSERT INTO platform.time_entry_words(tenant_id,environment_id,entry_id,about,seq,value,said_by,said_at,request_key,invocation_id)
           VALUES($1,$2,$3,$4,1,$5,gen_random_uuid(),clock_timestamp(),gen_random_uuid(),gen_random_uuid())`, [tenant, environment, entry, made_cost_designs_js_1.WORK, (0, exports.WORK_OF)(more.work)]);
        return entry;
    };
    /** The same entry put right to so many minutes. */
    const corrected = (entry, minutes) => quietly(`WITH v AS (INSERT INTO platform.time_entry_revisions(tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
           started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,release_id,request_key,invocation_id)
         SELECT tenant_id,environment_id,entry_id,revision+1,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,started_at,started_at+make_interval(mins=>$2::int),
             $2::int*60,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,clock_timestamp(),release_id,gen_random_uuid(),gen_random_uuid()
           FROM platform.time_entry_revisions WHERE entry_id=$1 ORDER BY revision DESC LIMIT 1 RETURNING *)
       UPDATE platform.time_entry_heads h SET revision=v.revision,ended_at=v.ended_at FROM v WHERE h.entry_id=v.entry_id`, [entry, minutes]);
    const rate = (amount, more = {}) => quietly(`INSERT INTO platform.labour_rate_lines(tenant_id,environment_id,line_id,block_id,entity_id,company_id,worker_entity_id,worker_record_id,effective_from,rate,currency,recorded_at,recorded_by,
           release_id,request_key,invocation_id,matches,names_person)
         VALUES($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,'2020-01-01',$8,$9,clock_timestamp(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$10,$11)`, [
        tenant,
        environment,
        block,
        (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        more.company ?? company,
        (0, part_for_record_designs_js_1.entity)('party'),
        more.person ? worker : null,
        amount,
        more.currency ?? 'CAD',
        JSON.stringify(more.work ? { [made_cost_designs_js_1.WORK]: (0, exports.WORK_OF)(more.work) } : {}),
        more.person === true,
    ]);
    const gateway = (0, engine_press_js_1.engineGateway)(w.runtime);
    const pressOf = (action, job) => ({
        surfaceId: `${part_for_record_designs_js_1.ns}surface.${part_for_record_designs_js_1.JOB}_detail`,
        actionId: (0, engine_press_js_1.placedButton)(action, part_for_record_designs_js_1.JOB, 'detail'),
        company: agent_world_js_1.COMPANY,
        recordId: job,
        rowId: null,
    });
    /** What a person reads of an act; the yes is `done`. */
    const read = async (action, job, values) => {
        const press = pressOf(action, job);
        const seen = await w.runtime.entry.run(w.manager, (view) => gateway.read(view, press, values));
        return {
            seen,
            text: JSON.stringify(seen),
            done: () => {
                strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen).slice(0, 900));
                return w.runtime.entry.run(w.manager, (view) => gateway.agree(view, press, values ?? {}, seen));
            },
        };
    };
    const agreed = async (...given) => {
        const answer = await (await read(...given)).done();
        strict_1.default.equal(answer?.kind, 'done', JSON.stringify(answer).slice(0, 900));
    };
    /** What the company uses, from a day on; `waits`: on Being built. */
    const choose = (job, lines, from = (0, part_for_record_designs_js_1.companyDay)(-300)) => agreed('chooseCosts', job, {
        from,
        ...Object.fromEntries(lines.flatMap((one, at) => Object.entries({
            line: one.line,
            account: one.account && accounts.get(one.account),
            value: one.value,
            currency: one.currency,
            waits: one.waits ? accounts.get('1410') : undefined,
        }).flatMap(([key, value]) => value ? [[`lines.${String(at)}.${key}`, value]] : []))),
    });
    /** Only the accounts these tests are about. */
    const books = async (...codes) => {
        const all = await w.ledger();
        return codes.map((code) => all[code] ?? '0.00');
    };
    const labour = (job) => w.scoped(async (db, release) => (await db.query('SELECT north_star_internal.labour_cost_for_record($1,$2,$3,$4) AS told', [release, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), job, company])).rows[0].told);
    /** The job says another number of pieces to make. */
    const planned = async (job, count) => {
        const t = w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
        const changed = await pool.query(`UPDATE ${t.name} SET ${t.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_how_many`))}=$2 WHERE record_id=$1`, [job, count]);
        strict_1.default.equal(changed.rowCount, 1);
    };
    const nothingApart = async () => strict_1.default.deepEqual(await w.reconciled(), [{ difference: '0', first: null }]);
    return {
        ...w,
        /** What the company's stock books are switched on for. */
        stockBooks: w.books,
        account,
        accounts,
        clocked,
        corrected,
        rate,
        read,
        agreed,
        choose,
        books,
        labour,
        nothingApart,
        planned,
        put: (job, day = (0, part_for_record_designs_js_1.companyDay)()) => agreed('costsWait', job, { day }),
        back: (job, much = '', day = (0, part_for_record_designs_js_1.companyDay)()) => agreed('costsBack', job, { day, ...(much && { much }) }),
        /** Finishes so many: reads the sentence and says yes. */
        finish: async (job, item, quantity, more = {}) => {
            const id = await w.finished(job, item, quantity, more);
            const { summary } = await w.review('northstar.app:operation.custom_finished_goods_action_receive_stock', id);
            await w.putIn(id);
            return { id, summary };
        },
    };
}
