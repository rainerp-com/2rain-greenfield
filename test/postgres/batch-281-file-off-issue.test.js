"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-831 (estimate 120 s)
/**
 * BATCH-281: FILE-OFF-1 against a real issue. A file is taken off an invoice
 * while the invoice is being issued, and the other way round: whichever comes
 * second reads what the first one did, so no invoice loses a file that was on
 * it when it went out. Invented names only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const file_off_world_js_1 = require("../helpers/file-off-world.js");
(0, node_test_1.default)('BATCH-281: an issue and a file that is taken off, both ways', { timeout: 600_000 }, async (t) => {
    const w = await (0, file_off_world_js_1.fileOffWorld)('batch-281-file-issue');
    try {
        await w.openTakeOff();
        const { owner, pool } = w;
        /** Until somebody waits for a lock; false when `done` came first. */
        const waits = async (done) => {
            while (!done()) {
                const { rows } = await pool.query('SELECT FROM pg_locks WHERE NOT granted');
                if (rows.length)
                    return true;
                await new Promise((go) => setTimeout(go, 20));
            }
            return false;
        };
        const withFile = async () => {
            const made = await w.invoice();
            const { linkId } = await owner.at(made.at).add('scan.png', false);
            return { ...made, linkId };
        };
        await t.test('the file goes first: the issue waits, and it is off', async () => {
            const { at, issue, linkId } = await withFile();
            const press = await pool.connect();
            try {
                await press.query('BEGIN');
                await press.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)", [w.tenantId, w.environmentId, owner.id]);
                await press.query(`SELECT platform.turn_document_link($1,'northstar.app:entity.custom_invoice',$2,$3,true,'wrong machine',0,
               (SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$4))`, [file_off_world_js_1.COMPANY, at.recordId, linkId, w.tenantId]);
                let done = false;
                const issued = issue().finally(() => (done = true));
                strict_1.default.ok(await waits(() => done), 'an invoice went out while a file was being taken off it');
                await press.query('COMMIT');
                strict_1.default.ok(await issued);
            }
            finally {
                press.release();
            }
            strict_1.default.deepEqual(await owner.at(at).list(), []);
        });
        await t.test('the issue goes first: the file waits, and it stays', async () => {
            const { at, issue, linkId } = await withFile();
            const hold = await pool.connect();
            try {
                // The issue is held at its number, with its record locked.
                await hold.query('BEGIN');
                await hold.query('LOCK TABLE platform.open_item_issued_numbers IN SHARE MODE');
                let done = false;
                const issued = issue().finally(() => (done = true));
                strict_1.default.ok(await waits(() => done), 'the issue was not held');
                let off = false;
                const press = owner
                    .at(at)
                    .off(linkId)
                    .finally(() => (off = true));
                // The record it was pressed on is another one by now.
                const refused = (0, file_off_world_js_1.refusedWith)(press, 404, /unavailable/u, 'a file went off an invoice that was going out');
                await new Promise((go) => setTimeout(go, 500));
                strict_1.default.equal(off, false, 'a file went while its invoice was issued');
                await hold.query('COMMIT');
                await issued;
                await refused;
            }
            finally {
                hold.release();
            }
            strict_1.default.deepEqual(await owner.at(at).list(), ['scan.png']);
            // Pressed again on the page as it is now, it says why.
            await (0, file_off_world_js_1.refusedWith)(owner.at(at).off(linkId), 409, /was issued with it/u, 'a file went off an issued invoice');
            strict_1.default.deepEqual(await owner.at(at).list(), ['scan.png']);
        });
    }
    finally {
        await w.close();
    }
});
