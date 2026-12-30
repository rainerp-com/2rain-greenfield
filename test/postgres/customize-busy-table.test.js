"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-190 (estimate 230 s)
/**
 * ROLLBACK-DRIFT-2 slice 5 on PostgreSQL, through the Customize service: a
 * table somebody holds (a backup, a stuck session) does not end an approved
 * change. It waits, however often it is tried, and the same approval goes live
 * once the table is free.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const taken_back_world_js_1 = require("../helpers/taken-back-world.js");
(0, node_test_1.default)('a busy table never ends an approved change; it goes live when the table is free', { timeout: 1_200_000 }, () => (0, taken_back_world_js_1.twoCompanies)('busy-table', async (a, _b, admin) => {
    await a.makeZorbles();
    const kept = await a.add({ name: 'One' });
    const patch = await a.draft((0, taken_back_world_js_1.field)('Gate', { type: 'choice', options: ['Open', 'Shut'] }));
    await a.service.approve(patch);
    const { rows } = await admin.query(`SELECT DISTINCT relation.relname AS name
           FROM pg_class AS relation
           JOIN pg_namespace AS space ON space.oid = relation.relnamespace
           JOIN pg_attribute AS column_ ON column_.attrelid = relation.oid
          WHERE space.nspname = 'north_star_module' AND relation.relkind = 'r'
            AND column_.attname = 'record_id'`);
    const holding = [];
    for (const { name } of rows)
        if ((await admin.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`, [kept])).rowCount)
            holding.push(name);
    strict_1.default.equal(holding.length, 1);
    const holder = await admin.connect();
    try {
        await holder.query('BEGIN');
        await holder.query(`LOCK TABLE north_star_module."${holding[0]}" IN ACCESS SHARE MODE`);
        for (const tried of ['first', 'second']) {
            const refusal = await a.service.activate(patch).then((outcome) => strict_1.default.fail(JSON.stringify(outcome)), (error) => (0, staff_decisions_js_1.describeRefusal)(error));
            strict_1.default.equal(refusal.status, 'WAITING', `a busy table counts as a failure the ${tried} time: ${refusal.reason}`);
            strict_1.default.match(refusal.owner, /^Waiting for the database, tried again/u);
        }
    }
    finally {
        await holder.query('ROLLBACK');
        holder.release();
    }
    const live = await a.service.activate(patch);
    strict_1.default.equal(live.status, 'activated');
}));
