"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.holdRecord = exports.endOf = exports.untilTheyWait = exports.anyoneWaits = exports.endWriters = void 0;
exports.openWriter = openWriter;
exports.untilItWaits = untilItWaits;
/**
 * SEVERAL-UNITS-1: two writers of one order, step by step on connections of
 * their own, with the locks the product takes and through the product's own
 * functions. A step that waits is seen to wait by the database, not by a clock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:timers/promises");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
class Undone extends Error {
}
const open = new Set();
/** Ends every writer a failed proof left open: none may hold up the next. */
const endWriters = async () => {
    for (const writer of [...open])
        await writer.undo();
};
exports.endWriters = endWriters;
async function openWriter(pool, observer, context) {
    let client;
    let end;
    const ended = new Promise((resolve) => (end = resolve));
    let opened;
    const started = new Promise((resolve) => (opened = resolve));
    const whole = (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (c) => {
        client = c;
        opened();
        if (await ended)
            throw new Undone();
    }).catch((error) => {
        if (!(error instanceof Undone))
            throw error;
    });
    await Promise.race([started, whole]);
    const pid = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const writer = {
        step: (run) => run(client),
        waits: async () => (await observer.query('SELECT cardinality(pg_blocking_pids($1)) > 0 AS waits', [pid])).rows[0].waits,
        commit: async () => {
            open.delete(writer);
            end(false);
            await whole;
        },
        undo: async () => {
            open.delete(writer);
            end(true);
            await whole;
        },
    };
    open.add(writer);
    return writer;
}
/** The step has reached a lock of another writer; fails if it ends instead. */
async function untilItWaits(waits, step) {
    let ended = false;
    const mark = () => {
        ended = true;
    };
    step.then(mark, mark);
    for (let k = 0; k < 400; k += 1) {
        if (await waits())
            return;
        strict_1.default.ok(!ended, 'the step ended and never waited');
        await (0, promises_1.setTimeout)(25);
    }
    strict_1.default.fail('the step neither waited nor ended');
}
/** Whether any session of this database waits for a lock. */
const anyoneWaits = (observer) => async () => (await observer.query(`SELECT EXISTS (SELECT FROM pg_stat_activity
         WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid)) > 0) AS waits`)).rows[0].waits;
exports.anyoneWaits = anyoneWaits;
/** Until so many sessions of this database wait for a lock at once. */
const untilTheyWait = async (observer, many) => {
    for (let k = 0; k < 800; k += 1) {
        const { rows } = await observer.query(`SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid)) > 0`);
        if (rows[0].waiting >= many)
            return;
        await (0, promises_1.setTimeout)(10);
    }
    strict_1.default.fail(`fewer than ${String(many)} sessions wait`);
};
exports.untilTheyWait = untilTheyWait;
/** 'done', or the code the database ended the step with ('40P01': a circle). */
const endOf = (step) => step.then(() => 'done', (error) => String(error.code ?? error));
exports.endOf = endOf;
/** One record held as a source, as Generate and Issue hold it. */
const holdRecord = (client, table, recordId, how = 'FOR SHARE') => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, async () => {
    const { rows } = await client.query(`SELECT revision::int AS revision FROM north_star_module."${table}" WHERE record_id=$1 AND archived_at IS NULL ${how}`, [recordId]);
    return rows[0]?.revision;
});
exports.holdRecord = holdRecord;
