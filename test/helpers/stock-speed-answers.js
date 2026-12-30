"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.answersBeforeAndNow = answersBeforeAndNow;
/**
 * STOCK-SPEED-1: every stock statement a press sends is answered twice, by the
 * functions as they stood before (stock-speed-before.ts) and by those that are
 * live. The old answer is worked out first, inside a savepoint that is undone,
 * so both start from the same rows and the press itself goes on as always.
 * Compared: the rows sent back or the refusal, word for word; for a statement
 * that writes, also every stock fact, cost and journal line, and the locks held.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
const stock_speed_before_js_1 = require("./stock-speed-before.js");
/** What a press asks of the repaired functions, by a short name. */
const ASKED = [
    ['book', /inventory_(?:press|book)_history\(/u],
    ['basis', /inventory_return_basis\(/u],
    ['check', /stock_check_document\(/u],
    ['finish', /inventory_finish_document\(/u],
    ['unseen', /stock_cost_unseen\(/u],
    ['cost', /inventory_document_cost_read\(/u],
    [
        'constraints',
        /^SET CONSTRAINTS (?:ALL|.*stock_movement_complete.*) IMMEDIATE/u,
    ],
    // What waits for the end of the transaction, asked just before it.
    ['commit', /^\s*COMMIT\b/iu],
];
const WRITES = new Set(['check', 'finish', 'constraints', 'commit']);
const SETUP = `
CREATE SCHEMA stock_speed;
CREATE FUNCTION stock_speed.before() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
  AS $before$ BEGIN EXECUTE $texts$${stock_speed_before_js_1.STOCK_BEFORE}$texts$; END $before$;
CREATE FUNCTION stock_speed.state() RETURNS jsonb
  LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $state$
  SELECT jsonb_build_object(
    'facts',(SELECT jsonb_agg(to_jsonb(x) ORDER BY x.movement_id)
      FROM platform.inventory_movement_facts x),
    'costs',(SELECT jsonb_agg(to_jsonb(x) ORDER BY x.movement_id,x.currency)
      FROM platform.inventory_cost_components x),
    'outcomes',(SELECT jsonb_agg(to_jsonb(x)-'entry_id' ORDER BY x.transaction_id)
      FROM platform.stock_accounting_outcomes x),
    'journal',(SELECT jsonb_agg(line ORDER BY line) FROM (
      SELECT jsonb_build_array(l.company_id,l.line_number,l.account_id,l.side,l.amount,
        (SELECT d.members FROM platform.ledger_dimension_sets d WHERE d.set_id=l.dimension_set_id)) AS line
        FROM platform.ledger_lines l) y),
    'locks',(SELECT jsonb_agg(DISTINCT jsonb_build_array(
        k.locktype,k.relation::regclass::text,k.classid,k.objid,k.mode))
      FROM pg_locks k LEFT JOIN pg_class held ON held.oid=k.relation
      WHERE k.pid=pg_backend_pid() AND (k.locktype='advisory'
        OR k.locktype='relation' AND held.relkind IN ('r','p') AND k.mode<>'AccessShareLock'
          AND held.relnamespace IN ('platform'::regnamespace,'north_star_module'::regnamespace))))
$state$;
GRANT USAGE ON SCHEMA stock_speed TO PUBLIC;
GRANT EXECUTE ON FUNCTION stock_speed.before(),stock_speed.state() TO PUBLIC;`;
/** From here to `stop()`, each such statement of this process is compared. Begin
 * before the first connection: the program keeps a client's `query` as it is then. */
function answersBeforeAndNow(
/** False where the application is published first: `begin()` comes after, since
 * publishing refuses a database with functions it does not know. */
begun = true) {
    let comparing = begun;
    const seen = {};
    const refusals = new Set();
    const differences = [];
    const ready = new Map();
    const proto = pg_1.default.Client.prototype;
    const real = proto.query;
    /** The old texts, put beside the database once, by its owner. */
    const prepared = (client) => {
        const at = `${client.host}:${String(client.port)}/${String(client.database)}`;
        const made = ready.get(at) ??
            (async () => {
                const owner = new pg_1.default.Client({
                    host: client.host,
                    port: client.port,
                    database: client.database ?? 'postgres',
                    user: 'postgres',
                });
                await owner.connect();
                try {
                    await real.call(owner, SETUP);
                }
                finally {
                    await owner.end();
                }
            })();
        ready.set(at, made);
        return made;
    };
    const answer = async (client, writes, run) => {
        let result;
        try {
            result = await run();
        }
        catch (error) {
            const { code, message, detail, hint } = error;
            return { said: { refused: { code, message, detail, hint } }, error };
        }
        const state = writes
            ? (await real.call(client, 'SELECT stock_speed.state() AS left_behind'))
            : undefined;
        return {
            said: { rows: result.rows },
            left: state?.rows[0].left_behind,
            result,
        };
    };
    proto.query = function (...given) {
        const [first, second, third] = given;
        const text = typeof first === 'string'
            ? first
            : first?.text;
        // A migration names these functions too; it is not a press.
        const name = comparing && text && !/\bCREATE\b/u.test(text)
            ? ASKED.find(([, asks]) => asks.test(text))?.[0]
            : undefined;
        if (!name || typeof second === 'function' || typeof third === 'function')
            return real.apply(this, given);
        const writes = WRITES.has(name);
        const send = () => real.apply(this, given);
        const ask = name === 'commit'
            ? () => real.call(this, 'SET CONSTRAINTS ALL IMMEDIATE')
            : send;
        const say = (sql) => real.call(this, sql);
        return (async () => {
            try {
                const { rows } = (await say(`SELECT current_setting('transaction_read_only')='on' OR ${name === 'commit'
                    ? "NOT EXISTS (SELECT FROM pg_stat_xact_user_tables WHERE relname='inventory_movement_facts' AND n_tup_ins>0)"
                    : 'false'} AS skip`));
                // A read-only page cannot put the old texts in place.
                if (rows[0].skip)
                    return send();
                await say('SAVEPOINT stock_speed_before');
            }
            catch {
                // No transaction, or one that has failed already: not a press.
                return send();
            }
            await prepared(this);
            await say('SELECT stock_speed.before()');
            const before = await answer(this, writes, ask);
            await say('ROLLBACK TO SAVEPOINT stock_speed_before');
            await say('RELEASE SAVEPOINT stock_speed_before');
            const live = await answer(this, writes, ask);
            seen[name] = (seen[name] ?? 0) + 1;
            if (live.error) {
                seen.refused = (seen.refused ?? 0) + 1;
                refusals.add(String(live.error.message));
            }
            try {
                strict_1.default.deepEqual({ said: live.said, left: live.left }, { said: before.said, left: before.left });
            }
            catch (error) {
                differences.push(`${name}: ${String(error.message)}`);
            }
            if (live.error)
                throw live.error;
            return name === 'commit' ? send() : live.result;
        })();
    };
    return {
        begin() {
            comparing = true;
        },
        /** How often each statement was compared; `refused` counts refusals. */
        seen,
        refusals,
        /** No answer differs, and at least so many of each were compared. */
        same(atLeast = {}) {
            strict_1.default.deepEqual(differences.slice(0, 3), [], 'an answer changed');
            for (const [name, count] of Object.entries(atLeast))
                strict_1.default.ok((seen[name] ?? 0) >= count, `${name}: ${String(seen[name] ?? 0)} compared, not ${String(count)}`);
        },
        stop() {
            proto.query = real;
        },
    };
}
