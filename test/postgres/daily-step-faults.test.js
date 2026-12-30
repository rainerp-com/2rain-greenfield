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
// postgres-suite: postgres-372 (estimate 160 s)
/**
 * DAILY-STEP: what becomes of a record when the machinery fails INSIDE the
 * application's own operation gateway. The database itself makes each fault, in the
 * record's write or at its COMMIT, for the run's requests only. An unknown outcome is
 * never called a refusal: the item stays claimed, and the next attempt looks for the
 * receipt before it does anything.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const standing_authority_js_1 = require("../../packages/postgres-provider/src/standing-authority.js");
const operation_fault_js_1 = require("../../packages/runtime/src/operation-fault.js");
const arrange_js_1 = require("../agent/arrange.js");
const daily_step_run_js_1 = require("../helpers/daily-step-run.js");
let world;
let finish = () => undefined;
let finished = Promise.resolve();
(0, node_test_1.before)(() => {
    world = new Promise((resolve, reject) => {
        finished = (0, daily_step_run_js_1.withDailyRunWorld)('daily-step-faults', 8, async (w) => {
            await installFaults(w);
            resolve(w);
            await new Promise((done) => {
                finish = done;
            });
        }).catch(reject);
    });
});
(0, node_test_1.after)(async () => {
    finish();
    await finished;
});
/**
 * `public.daily_fault` names the fault the run's next write meets: an SQLSTATE to
 * raise, its connection ended before COMMIT or in it, or a finished commit whose answer
 * never leaves the server (it waits for a standby that does not exist, and its
 * connection is ended there: PostgreSQL has then committed).
 */
async function installFaults({ admin, orders }) {
    await admin.query(`CREATE TABLE public.daily_fault (mode text NOT NULL, place text NOT NULL);
    CREATE FUNCTION public.daily_fault() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
    DECLARE wanted text; BEGIN
      SELECT mode INTO wanted FROM public.daily_fault WHERE place = TG_ARGV[0];
      IF wanted IS NULL OR coalesce(current_setting('north_star.standing_work', true), '') NOT LIKE 'item:%' THEN RETURN NEW; END IF;
      IF wanted = 'ended' THEN PERFORM pg_terminate_backend(pg_backend_pid()); PERFORM pg_sleep(5);
      ELSIF wanted = 'answer' THEN PERFORM set_config('synchronous_commit', 'on', true);
      ELSE RAISE EXCEPTION 'private words of the record' USING ERRCODE = wanted; END IF;
      RETURN NEW; END $$;
    DO $$ DECLARE name text; held boolean; hung integer := 0; BEGIN
      -- Storage names are hashes: the orders' table is the one that holds this order.
      FOR name IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='north_star_module' AND c.relkind='r' LOOP
        EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I x WHERE x::text LIKE %L)', name, '%${orders[0]}%') INTO held;
        IF held THEN hung := hung + 1;
          EXECUTE format('CREATE TRIGGER daily_fault_record BEFORE UPDATE ON north_star_module.%I FOR EACH ROW EXECUTE FUNCTION public.daily_fault(''record'')', name); END IF; END LOOP;
      IF hung <> 1 THEN RAISE EXCEPTION 'the orders are held in % tables', hung; END IF; END $$;
    CREATE TRIGGER daily_fault_receipt BEFORE INSERT ON platform.semantic_operation_receipts FOR EACH ROW EXECUTE FUNCTION public.daily_fault('receipt');
    CREATE CONSTRAINT TRIGGER daily_fault_commit AFTER INSERT ON platform.semantic_operation_receipts
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.daily_fault('commit');`);
    await admin.query("ALTER SYSTEM SET synchronous_commit = 'local'");
    await admin.query("ALTER SYSTEM SET synchronous_standby_names = 'nobody'");
    await admin.query('SELECT pg_reload_conf()');
}
/** One item is carried out while the fault stands; what the gateway said is kept. */
async function meets(w, mode, place, then = async () => undefined) {
    await w.admin.query('INSERT INTO public.daily_fault VALUES ($1,$2)', [
        mode,
        place,
    ]);
    const ender = setInterval(() => {
        void w.admin
            .query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE wait_event='SyncRep'")
            .catch(() => undefined);
    }, 100);
    const said = [];
    const act = async (view, request) => {
        try {
            return await w.act(view, request);
        }
        catch (error) {
            said.push(error);
            await then();
            throw error;
        }
    };
    const report = await w.drain(act, 1).catch((error) => {
        strict_1.default.ok(error instanceof AggregateError);
        return null;
    });
    clearInterval(ender);
    await w.admin.query('DELETE FROM public.daily_fault');
    strict_1.default.equal(said.length, 1, 'the gateway was asked once');
    return { report, error: said[0] };
}
const expire = (w) => w.admin.query("UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE state='claimed'");
const itemOf = async (w, record) => (await w.admin.query('SELECT state, reason, attempts, result FROM platform.daily_items WHERE record_id=$1 ORDER BY listed_at DESC LIMIT 1', [record])).rows[0];
/** The records still to do, in the order they are done. */
const waiting = async (w) => (await w.admin.query("SELECT record_id AS record FROM platform.daily_items WHERE state='waiting' ORDER BY occurrence_key, record_id")).rows.map(({ record }) => record);
const DAYS = ['2027-05-03', '2027-05-04', '2027-05-05', '2027-05-06'];
let day = 0;
/** A new schedule lists every order again, for a new cause, once nothing is left over. */
async function listAfresh(w) {
    await w.drain();
    w.cause.text = `no note on ${DAYS[day]}`;
    for (const recordId of w.orders) {
        const order = await w.world.read('purchase_order', recordId);
        if (order.values[(0, arrange_js_1.f)('purchase_order_notes')] === daily_step_run_js_1.NOTE)
            await w.world.invoke('purchase_order_update', {
                recordId,
                expectedRevision: order.revision,
                patch: { [(0, arrange_js_1.f)('purchase_order_notes')]: 'again' },
            });
    }
    const scheduleId = await w.start(w.ann);
    await w.list(scheduleId, DAYS[day++]);
    return scheduleId;
}
(0, node_test_1.default)('a deadlock, a timeout, a lost connection inside the gateway: tried again, never called refused', async () => {
    const w = await world;
    await listAfresh(w);
    const seen = new Set();
    for (const [mode, place] of [
        ['40P01', 'record'],
        ['55P03', 'receipt'],
        ['57014', 'record'],
        ['40001', 'receipt'],
        ['ended', 'record'],
        ['ended', 'commit'],
    ]) {
        const [record] = await waiting(w);
        const before = await w.written();
        const { report, error } = await meets(w, mode, place);
        seen.add(String(error.code));
        const label = `${mode} at the ${place}`;
        strict_1.default.equal((await itemOf(w, record)).state, 'claimed', `${label}: a fault is not an ending`);
        strict_1.default.equal(report, null, `${label}: the pass says that something failed`);
        strict_1.default.equal((0, operation_fault_js_1.operationFaultOf)(error), place === 'commit' ? 'unknown' : 'passing', label);
        strict_1.default.equal(await w.written(), before, `${label}: nothing was done`);
        await expire(w);
        strict_1.default.equal((await w.drain(w.act, 1)).done, 1, label);
        const item = await itemOf(w, record);
        strict_1.default.deepEqual([item.state, item.attempts], ['done', 2], label);
        strict_1.default.equal(await w.written(), before + 1, `${label}: done once`);
    }
    strict_1.default.ok(seen.has('SEMANTIC_OPERATION_EXECUTION_FAILED') &&
        seen.has('MODULE_PROVIDER_FAILURE'), `the faults came through both wrappers: ${[...seen].join()}`);
});
(0, node_test_1.default)('a refusal inside the gateway is final, and said once in words', async () => {
    const w = await world;
    await listAfresh(w);
    for (const [mode, place] of [
        ['P0001', 'record'],
        ['23514', 'receipt'],
    ]) {
        const [record] = await waiting(w);
        const { report } = await meets(w, mode, place);
        strict_1.default.equal(report?.failed, 1, 'a refusal ends the item at once');
        const item = await itemOf(w, record);
        strict_1.default.deepEqual([item.state, item.attempts], ['failed', 1]);
        strict_1.default.match(item.reason, /^The app refused this step \([A-Z0-9_]+\)\.$/u);
    }
});
(0, node_test_1.default)('the answer to COMMIT is lost: the receipt is found and nothing is asked again', async () => {
    const w = await world;
    await listAfresh(w);
    const [first, second, third] = await waiting(w);
    const before = await w.written();
    const { error } = await meets(w, 'answer', 'receipt');
    strict_1.default.equal(await w.written(), before + 1, 'the write was committed');
    strict_1.default.equal((0, operation_fault_js_1.operationFaultOf)(error), 'unknown');
    strict_1.default.equal((await itemOf(w, first)).state, 'claimed', 'an outcome nobody knows is not an ending');
    await expire(w);
    let asked = 0;
    const count = async (view, request) => {
        asked += 1;
        return w.act(view, request);
    };
    strict_1.default.equal((await w.drain(count, 1)).done, 1);
    strict_1.default.equal(asked, 0, 'the receipt answers before the gateway is asked');
    const done = await itemOf(w, first);
    strict_1.default.equal(done.state, 'done');
    strict_1.default.equal(done.result.recordId, first);
    const { rows } = await w.admin.query('SELECT invocation_id AS at FROM platform.semantic_operation_receipts WHERE invocation_id=$1', [done.result.invocationId]);
    strict_1.default.equal(rows.length, 1, 'the result is the receipt’s own');
    // Nobody is left to ask again: three attempts are used up.
    await meets(w, 'answer', 'receipt');
    await w.admin.query("UPDATE platform.daily_items SET attempts=3 WHERE state='claimed'");
    await expire(w);
    await w.drain(count, 1);
    strict_1.default.deepEqual([(await itemOf(w, second)).state, (await itemOf(w, second)).reason], ['done', null], 'the third attempt used up is not a failure when the receipt is there');
    // The owner takes the permission back before the answer is known.
    const authority = w.lastAuthority.id;
    const { report } = await meets(w, 'answer', 'receipt', () => new standing_authority_js_1.PostgresStandingAuthorities(w.runtime).end(w.ann.context, authority));
    strict_1.default.equal((await itemOf(w, third)).state, 'done', 'stopped, but done');
    strict_1.default.equal(report?.done, 1);
    strict_1.default.equal(await w.written(), before + 4);
});
(0, node_test_1.default)('one lease is one request: another key or another record is refused by the database', async () => {
    const w = await world;
    await listAfresh(w);
    const [record] = await waiting(w);
    const before = await w.written();
    const codes = [];
    await w.drain(async (view, request) => {
        await w
            .act(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() })
            .catch((error) => codes.push(error));
        return { succeeded: false, result: {} };
    }, 1);
    strict_1.default.equal(await w.written(), before, 'another key was let through');
    strict_1.default.equal(codes.length, 1);
    strict_1.default.equal((0, operation_fault_js_1.operationFaultOf)(codes[0]), null);
    strict_1.default.equal((await itemOf(w, record)).state, 'failed');
});
