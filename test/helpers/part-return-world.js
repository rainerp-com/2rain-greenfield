"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.partReturns = partReturns;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const stock_books_fixture_js_1 = require("./stock-books-fixture.js");
const stock_operator_fixture_js_1 = require("./stock-operator-fixture.js");
/** RETURN-PART-1: slips of their own item, received at stated costs, taken and
 * put back in parts, with the frozen cents and the journal of each. */
async function partReturns(w, books) {
    const { world, pool, scope, ns, draft, review, post, createReturn, master } = w;
    const returnOp = w.f.fullReturn.operation.operationId;
    const accounts = {
        asset: (0, node_crypto_1.randomUUID)(),
        clearing: (0, node_crypto_1.randomUUID)(),
        cost: (0, node_crypto_1.randomUUID)(),
    };
    const principal = await w.runtime.entry.run(w.manager, async (view) => view.principalId);
    const scoped = async (run) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [scope.t, scope.e, principal]);
            const result = await run(db);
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
    const account = (db, id, code, role, active = true) => db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,$5)', [agent_world_js_1.COMPANY, id, code, 'northstar.ledger:role.' + role, active]);
    await scoped(async (db) => {
        await db.query('SELECT north_star_internal.ledger_provision_company($1)', [
            agent_world_js_1.COMPANY,
        ]);
        await db.query("SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')", [agent_world_js_1.COMPANY]);
        if (!books)
            return;
        await account(db, accounts.asset, '1200', 'inventory_asset');
        await account(db, accounts.clearing, '2100', 'accrued_liability');
        await account(db, accounts.cost, '5000', 'cost_of_sales');
        await (0, stock_operator_fixture_js_1.operatorDesignatesStockAccounts)(db, agent_world_js_1.COMPANY, accounts.asset, accounts.clearing);
        await (0, stock_operator_fixture_js_1.operatorDesignatesCostOfSales)(db, agent_world_js_1.COMPANY, accounts.cost);
        await (0, stock_operator_fixture_js_1.operatorEnablesStockBooksRoute)(db, agent_world_js_1.COMPANY, w.f.operation.operationId);
        await (0, stock_operator_fixture_js_1.operatorEnablesStockBooksRoute)(db, agent_world_js_1.COMPANY, returnOp);
    });
    const supplier = await master('party');
    await world.invoke('party_role_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        values: {
            [ns + 'field.party_role_kind']: ns + 'option.supplier',
            [ns + 'field.party_role_status']: ns + 'option.active',
        },
        relations: { [ns + 'relation.party_role_party']: supplier },
    });
    let made = 0;
    const newItem = async () => {
        const id = (0, node_crypto_1.randomUUID)();
        made += 1;
        const created = await world.invoke('item_create', {
            recordId: id,
            relations: {},
            values: {
                [ns + 'field.item_sku']: 'PART-' + String(made),
                [ns + 'field.item_name']: 'Part ' + String(made),
                [ns + 'field.item_base_unit']: 'EA',
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        return id;
    };
    /** Receive [quantity, unit cost] lines of one item; the receipt posted. */
    const receive = async (item, costs, at) => {
        const received = await (0, stock_books_fixture_js_1.stockReceipts)({ ...w, item }, supplier).receive(costs.map(([quantity, unitCost]) => ({ quantity, unitCost })), agent_world_js_1.COMPANY, at);
        strict_1.default.equal(received.result.outcome, 'succeeded', JSON.stringify(received.result));
        return received;
    };
    const take = async (item, quantity, at) => {
        const slip = await draft(quantity, undefined, false, item, undefined, [], at);
        strict_1.default.equal((await post(await review(slip.id))).outcome, 'succeeded');
        return { id: slip.id, line: slip.line, item };
    };
    /** Everything received of a new item, taken with one slip. */
    const slipOf = async (quantity, costs) => {
        const item = await newItem();
        await receive(item, costs);
        return take(item, quantity);
    };
    const reviewBack = async (slip, lines, at) => review(await createReturn(slip.id, at, lines), returnOp);
    const confirm = (reviewed, key = (0, node_crypto_1.randomUUID)()) => post(reviewed, key, reviewed.grant, returnOp);
    /** Put back a part of the slip's one line, or all that is out. */
    const putBack = async (slip, quantity, at) => {
        const reviewed = await reviewBack(slip, quantity === undefined ? [] : [{ line: slip.line, quantity }], at);
        const result = await confirm(reviewed);
        strict_1.default.equal(result.outcome, 'succeeded');
        return {
            reviewed,
            result,
            id: reviewed.review.input.recordId,
        };
    };
    /** Each return of the slip in book order: quantity, cents, outcome. */
    const returns = async (slip) => (await pool.query(`SELECT trim_scale(m.quantity_delta)::text AS quantity,k.minor_delta::text AS minor,m.source_line_id AS line,
            o.disposition AS outcome,m.transaction_id AS tx
           FROM platform.inventory_movement_facts m
           JOIN platform.inventory_movement_facts i ON i.movement_id=m.reversal_of_movement_id
           LEFT JOIN platform.inventory_cost_components k ON k.movement_id=m.movement_id
           LEFT JOIN platform.stock_accounting_outcomes o ON o.transaction_id=m.transaction_id
          WHERE m.effect='return' AND i.source_record_id=$1
          ORDER BY m.effective_at,m.recorded_at,m.transaction_id`, [slip.id])).rows;
    /** The stock journal of one document, line by line. */
    const journal = async (record) => (await pool.query(`SELECT DISTINCT x.reason_code AS reason,l.line_number AS line,l.account_id AS account,l.side,l.amount::text AS amount,
            s.members#>>'{0,recordId}' AS named,x.entry_number
           FROM platform.inventory_movement_facts m
           JOIN platform.ledger_entries x ON x.record_id=m.transaction_id AND x.source_type_id='northstar.stock:transaction'
           JOIN platform.ledger_lines l ON l.entry_id=x.entry_id
           LEFT JOIN platform.ledger_dimension_sets s ON s.set_id=l.dimension_set_id
          WHERE m.source_record_id=$1 ORDER BY x.entry_number,l.line_number`, [record])).rows.map(({ reason, line, account: id, side, amount, named }) => ({
        reason,
        line,
        account: Object.entries(accounts).find(([, value]) => value === id)?.[0] ?? id,
        side,
        amount,
        named,
    }));
    const reconcile = () => scoped(async (db) => (await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY])).rows);
    /** The stock books and the ledger agree, movement by movement. */
    const agrees = async (when) => {
        const [row, ...more] = await reconcile();
        strict_1.default.ok(row && !more.length);
        strict_1.default.deepEqual([row.first_movement, row.difference], [null, '0'], 'the stock books disagree ' + when);
        return row;
    };
    return {
        supplier,
        accounts,
        account,
        scoped,
        returnOp,
        newItem,
        receive,
        take,
        slipOf,
        reviewBack,
        confirm,
        putBack,
        returns,
        journal,
        reconcile,
        agrees,
    };
}
