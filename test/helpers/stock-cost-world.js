"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BILL_TYPE = void 0;
exports.stockCosts = stockCosts;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
exports.BILL_TYPE = 'northstar.app:entity.custom_bill';
/**
 * FREIGHT-COST-1: bills charged to an expense account, and their cost added to
 * received lines, straight on the ledger's own functions: the arithmetic and
 * the locks, without a page. The bill is one journal entry as an owner-built
 * supplier bill posts it.
 */
async function stockCosts(w, p) {
    const { pool, scope } = w;
    const accounts = {
        freight: (0, node_crypto_1.randomUUID)(),
        owed: (0, node_crypto_1.randomUUID)(),
        ...p.accounts,
    };
    const released = (await pool.query('SELECT release_id AS id FROM platform.active_release_pointers LIMIT 1')).rows[0].id;
    await p.scoped(async (db) => {
        if (!p.accounts.freight)
            await p.account(db, accounts.freight, '5200', 'expense');
        if (!p.accounts.owed)
            await p.account(db, accounts.owed, '2000', 'payable');
    });
    const today = async (db) => (await db.query('SELECT north_star_internal.ledger_business_day($1,now())::text AS day', [agent_world_js_1.COMPANY])).rows[0].day;
    /** The company's own business day, `offset` days from today. */
    const dayFrom = (offset) => p.scoped(async (db) => (await db.query("SELECT north_star_internal.ledger_business_day($1,now()+$2*interval '1 day')::text AS day", [agent_world_js_1.COMPANY, offset])).rows[0].day);
    /** A moment inside that business day. */
    const moment = (day) => p.scoped(async (db) => (await db.query('SELECT north_star_internal.stock_cost_instant($1,$2) AS at', [agent_world_js_1.COMPANY, day])).rows[0].at.toISOString());
    /**
     * An issued bill, all on the freight account: `cents` on one line, or one
     * line for each record it was for.
     */
    const bill = async (cents, day) => {
        const id = (0, node_crypto_1.randomUUID)();
        const parts = typeof cents === 'number' ? [{ cents }] : cents;
        await p.scoped(async (db) => {
            const leg = (account, role, side, amount) => ({
                accountId: account,
                roleId: 'northstar.ledger:role.' + role,
                side,
                amount,
            });
            await db.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',$4,$5,NULL)`, [
                released,
                agent_world_js_1.COMPANY,
                JSON.stringify({ civil: day ?? (await today(db)) }),
                JSON.stringify([
                    ...parts.map((part) => ({
                        ...leg(accounts.freight, 'expense', 'D', part.cents),
                        ...('record' in part && {
                            costObject: {
                                dimensionId: 'costObject',
                                entityId: part.entity,
                                recordId: part.record,
                            },
                        }),
                    })),
                    leg(accounts.owed, 'payable', 'C', parts.reduce((sum, part) => sum + part.cents, 0)),
                ]),
                JSON.stringify({
                    sourceTypeId: exports.BILL_TYPE,
                    recordId: id,
                    sourceHeaderRevision: 1,
                    sourceLineSetVersion: 1,
                    ruleId: 'test:bill',
                    ruleVersion: 1,
                    reasonCode: 'openItem.issue',
                }),
            ]);
        });
        return id;
    };
    const voidBill = (id, held) => {
        const run = async (db) => {
            const { rows } = await db.query("SELECT entry_id AS entry,accounting_date::text AS day FROM platform.ledger_entries WHERE record_id=$1 AND reason_code='openItem.issue'", [id]);
            await db.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',NULL,$4,$5)`, [
                released,
                agent_world_js_1.COMPANY,
                JSON.stringify({ civil: rows[0].day }),
                JSON.stringify({
                    sourceTypeId: exports.BILL_TYPE,
                    recordId: id,
                    sourceHeaderRevision: 2,
                    sourceLineSetVersion: 1,
                    ruleId: 'test:bill',
                    ruleVersion: 1,
                    reasonCode: 'openItem.void',
                }),
                rows[0].entry,
            ]);
        };
        return held ? run(held) : p.scoped(run);
    };
    const plan = (record, args, db) => {
        const read = async (client) => (await client.query('SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5) AS plan', [released, agent_world_js_1.COMPANY, exports.BILL_TYPE, record, JSON.stringify(args)])).rows[0].plan;
        return db ? read(db) : p.scoped(read);
    };
    const write = async (db, record, args, digest) => (await db.query('SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8) AS r', [
        released,
        'test:operation.add',
        agent_world_js_1.COMPANY,
        exports.BILL_TYPE,
        record,
        JSON.stringify(args),
        digest,
        (0, node_crypto_1.randomUUID)(),
    ])).rows[0].r;
    const add = async (record, args) => {
        const reviewed = await plan(record, args);
        return {
            plan: reviewed,
            ...(await p.scoped((db) => write(db, record, args, reviewed.digest))),
        };
    };
    const undoPlan = (record, addition) => p.scoped(async (db) => (await db.query('SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan', [agent_world_js_1.COMPANY, exports.BILL_TYPE, record, addition])).rows[0].plan);
    const undo = (record, addition) => p.scoped(async (db) => {
        const { rows } = await db.query('SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan', [agent_world_js_1.COMPANY, exports.BILL_TYPE, record, addition]);
        const { r } = (await db.query('SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8) AS r', [
            released,
            'test:operation.undo',
            agent_world_js_1.COMPANY,
            exports.BILL_TYPE,
            record,
            addition,
            rows[0].plan.digest,
            (0, node_crypto_1.randomUUID)(),
        ])).rows[0];
        return { ...r, plan: rows[0].plan };
    });
    /** The received lines of one item, oldest first. */
    const received = async (item) => (await pool.query(`SELECT movement_id AS id FROM platform.inventory_movement_facts
          WHERE item_id=$1 AND effect='receipt' AND reversal_of_movement_id IS NULL ORDER BY effective_at,recorded_at,source_line_id`, [item])).rows.map((r) => r.id);
    /** What each record carries of the freight account, in cents. */
    const freightOn = async (record) => Number((await pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS minor
             FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.company_id,s.set_id)=(l.tenant_id,l.company_id,l.dimension_set_id)
            WHERE l.account_id=$1 AND s.members @> jsonb_build_array(jsonb_build_object('recordId',$2::text))`, [accounts.freight, record])).rows[0].minor);
    /** What each day changed in the stock account, in cents, days without change left out. */
    const stockByDay = async () => (await pool.query(`SELECT x.accounting_date::text AS day,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS minor
           FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
          WHERE l.account_id=$1 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0 ORDER BY 1`, [accounts.asset])).rows.map((row) => [row.day, row.minor]);
    /** The lowest the stock account stood at the end of any day, in cents. */
    const lowestDay = async () => Number((await pool.query(`SELECT min(stands)::text AS low FROM (
             SELECT sum(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)) OVER (ORDER BY x.accounting_date) AS stands
               FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
              WHERE l.account_id=$1 GROUP BY x.accounting_date) d`, [accounts.asset])).rows[0].low ?? 0);
    /** The lowest one item's own cents stood in the books at the end of any day: a journal counts from its own day. */
    const lowestOf = async (item) => Number((await pool.query(`SELECT min(stands)::text AS low FROM (SELECT sum(sum(minor)) OVER (ORDER BY day) AS stands FROM (
             SELECT x.accounting_date AS day,k.minor_delta AS minor FROM platform.inventory_movement_facts m
               JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
               JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
               LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
               JOIN platform.ledger_entries x ON x.entry_id=coalesce(o.entry_id,r.entry_id) WHERE m.item_id=$1
             UNION ALL SELECT a.accounting_date,s.stocked_minor FROM platform.stock_cost_shares s
               JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id) WHERE s.item_id=$1) d
           GROUP BY day) e`, [item])).rows[0].low ?? 0);
    /** An ordinary credit note of a supplier: less owed, less expense, no goods. */
    const creditNote = (cents) => p.scoped(async (db) => {
        const leg = (account, role, side) => ({
            accountId: account,
            roleId: 'northstar.ledger:role.' + role,
            side,
            amount: cents,
        });
        await db.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',$4,$5,NULL)`, [
            released,
            agent_world_js_1.COMPANY,
            JSON.stringify({ civil: await today(db) }),
            JSON.stringify([
                leg(accounts.owed, 'payable', 'D'),
                leg(accounts.freight, 'expense', 'C'),
            ]),
            JSON.stringify({
                sourceTypeId: 'northstar.app:entity.custom_credit',
                recordId: (0, node_crypto_1.randomUUID)(),
                sourceHeaderRevision: 1,
                sourceLineSetVersion: 1,
                ruleId: 'test:credit',
                ruleVersion: 1,
                reasonCode: 'openItem.issue',
            }),
        ]);
    });
    /** Every account's balance in cents, debits positive, from the lines. */
    const balances = async () => {
        const { rows } = await pool.query(`SELECT account_id AS account,sum(CASE side WHEN 'D' THEN amount ELSE -amount END)::text AS minor
         FROM platform.ledger_lines WHERE (tenant_id,company_id)=($1,$2) GROUP BY 1`, [scope.t, agent_world_js_1.COMPANY]);
        const of = (id) => Number(rows.find((r) => r.account === id)?.minor ?? 0);
        strict_1.default.equal(rows.reduce((sum, r) => sum + Number(r.minor), 0), 0, 'the trial balance does not balance');
        return {
            stock: of(accounts.asset),
            sales: of(accounts.cost),
            clearing: of(accounts.clearing),
            freight: of(accounts.freight),
            owed: of(accounts.owed),
        };
    };
    return {
        accounts,
        released,
        bill,
        voidBill,
        plan,
        write,
        add,
        undo,
        received,
        balances,
        dayFrom,
        moment,
        freightOn,
        lowestDay,
        lowestOf,
        creditNote,
        undoPlan,
        stockByDay,
    };
}
