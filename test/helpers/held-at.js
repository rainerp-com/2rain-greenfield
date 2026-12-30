"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.heldAt = heldAt;
const strict_1 = __importDefault(require("node:assert/strict"));
/**
 * EVERY-LINKED-1: holds one advisory key of the database while the presses of
 * `start` run up to it, checks that all of them wait there, and lets go. So
 * each has read what it found before the other wrote, every time.
 */
async function heldAt(pool, key, start) {
    const holder = await pool.connect();
    let pressed = [];
    try {
        const { rows } = await holder.query('SELECT pg_backend_pid() AS pid, pg_advisory_lock(hashtextextended($1,0))', [key]);
        pressed = start();
        void Promise.allSettled(pressed);
        const until = performance.now() + 20_000;
        for (;;) {
            const waiting = await pool.query(`SELECT 1 FROM pg_locks w JOIN pg_locks h
           ON (h.locktype,h.classid,h.objid,h.objsubid)=(w.locktype,w.classid,w.objid,w.objsubid)
         WHERE w.locktype='advisory' AND NOT w.granted AND h.granted AND h.pid=$1`, [rows[0].pid]);
            if (waiting.rowCount === pressed.length)
                break;
            strict_1.default.ok(performance.now() < until, `the presses do not wait for one another at ${key.split(':')[0]}`);
            await new Promise((done) => setTimeout(done, 25));
        }
    }
    finally {
        await holder.query('SELECT pg_advisory_unlock_all()');
        holder.release();
    }
    return Promise.all(pressed);
}
