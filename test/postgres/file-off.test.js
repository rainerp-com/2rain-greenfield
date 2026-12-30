"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-647 (estimate 240 s)
/**
 * FILE-OFF-1 on PostgreSQL: a file is taken off a record with a reason and put
 * back, by the person who added it or by who holds all rights on the record's
 * files. Nothing is erased, and what rests on a file holds it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const file_off_pages_js_1 = require("../helpers/file-off-pages.js");
const file_off_world_js_1 = require("../helpers/file-off-world.js");
const NOT_YOURS = 'Only the person who added this file, or somebody with all rights on the files of this record, can do that.';
const CHANGED = 'Somebody changed this file a moment ago. Look at the list again.';
const GONE = 'This attachment or record is unavailable.';
(0, node_test_1.default)('a file is taken off with a reason and put back, and nothing is erased', { timeout: 900_000 }, async (t) => {
    const w = await (0, file_off_world_js_1.fileOffWorld)('file-off');
    try {
        const { owner, ilse, pool } = w;
        // Each part gives Ben his role itself, so that none leans on another.
        const part = (name, run) => t.test(name, async () => {
            await w.hold(['addFiles', 'openFiles']);
            await run();
        });
        await part('closed, nothing is told and nothing is done', async () => {
            const at = await w.record('Repairs');
            const file = await ilse.at(at).add('front.png');
            strict_1.default.equal(await ilse.at(at).changes(), null);
            await (0, file_off_pages_js_1.closedPage)(w, at);
            await (0, file_off_world_js_1.refusedWith)(ilse.at(at).off(file.linkId), 404, GONE, 'a closed part took a file off');
            strict_1.default.deepEqual(await ilse.at(at).list(), ['front.png']);
        });
        await w.openTakeOff();
        await part('two photos, one taken off for “wrong machine”: one is left, the history says it; put back: two', async () => {
            for (const trade of file_off_world_js_1.TRADES) {
                const at = await w.record(trade);
                const mine = ilse.at(at);
                await mine.add('front.png');
                const plate = await mine.add('plate.png');
                await mine.off(plate.linkId, '  wrong machine ');
                strict_1.default.deepEqual(await mine.list(), ['front.png']);
                strict_1.default.deepEqual(await owner.at(at).list(), ['front.png']);
                const told = (await owner.at(at).changes());
                strict_1.default.equal(told.files.length, 1);
                const [one] = told.files;
                strict_1.default.deepEqual([one.fileName, one.linkId, one.off, one.seen], ['plate.png', plate.linkId, true, 1]);
                strict_1.default.deepEqual(one.turns.map(({ off, by, reason }) => ({ off, by, reason })), [{ off: true, by: 'Ben Okafor', reason: 'wrong machine' }]);
                strict_1.default.ok(Math.abs(Date.parse(one.turns[0].at) - Date.now()) < 120_000);
                // Who may read the file opens it from there.
                strict_1.default.equal(await owner.at(at).open(one), file_off_world_js_1.PIXEL.length);
                await mine.back(plate.linkId);
                strict_1.default.deepEqual(await mine.list(), ['front.png', 'plate.png']);
                strict_1.default.deepEqual((await mine.changes()).files[0].turns.map(({ off }) => off), [true, false]);
            }
        });
        await part('a reason is asked, and it is a sentence', async () => {
            const at = await w.record('Repairs');
            const { linkId } = await ilse.at(at).add('front.png');
            for (const reason of ['', '   ', 'x'.repeat(501)])
                await (0, file_off_world_js_1.refusedWith)(ilse.at(at).off(linkId, reason), 422, 'Say why the file is taken off, in 1 to 500 characters.');
            strict_1.default.deepEqual(await ilse.at(at).list(), ['front.png']);
        });
        await part('the one who added it, while they may add files; who holds all rights; nobody else', async () => {
            const at = await w.record('Loads');
            const own = await ilse.at(at).add('hers.png');
            const other = await owner.at(at).add('his.png');
            strict_1.default.deepEqual((await ilse.at(at).changes()).mayTakeOff, [own.linkId], 'a colleague’s file is offered to a role');
            await (0, file_off_world_js_1.refusedWith)(ilse.at(at).off(other.linkId), 403, NOT_YOURS, 'a colleague’s file was taken off by a role');
            // Both ticks taken away but the one to open: she no longer adds files.
            await w.hold(['openFiles']);
            await (0, file_off_world_js_1.refusedWith)(ilse.at(at).off(own.linkId), 403, NOT_YOURS, 'who may not add files took one off');
            strict_1.default.deepEqual((await ilse.at(at).changes()).mayTakeOff, []);
            // The owner takes off what she added, and she does not put it back.
            await owner.at(at).off(own.linkId, 'blurred');
            await (0, file_off_world_js_1.refusedWith)(ilse.at(at).back(own.linkId), 403, NOT_YOURS);
            strict_1.default.equal((await ilse.at(at).changes()).files[0].may, false);
            await owner.at(at).back(own.linkId);
            strict_1.default.deepEqual(await owner.at(at).list(), ['hers.png', 'his.png']);
        });
        await part('a stage that demands a photo asks again', async () => {
            const at = await w.record('Repairs', 'J-7');
            const { linkId } = await ilse.at(at).add('front.png');
            await ilse.at(at).off(linkId);
            strict_1.default.match(await w.putInOrder('Repairs', at.recordId), /“Photos” is empty\. Add a file there first/u, 'a photo that was taken off let the record pass');
            await ilse.at(at).back(linkId);
            strict_1.default.equal(await w.putInOrder('Repairs', at.recordId), 'succeeded');
            // Past it, the record stays where it is.
            const there = await w.stage('Repairs', at.recordId);
            await ilse.at(at).off(linkId, 'wrong machine', 2);
            strict_1.default.equal(await w.stage('Repairs', at.recordId), there);
            strict_1.default.deepEqual(await ilse.at(at).list(), []);
        });
        await part('a full field has room again, and then none', async () => {
            const at = await w.record('Loads');
            const mine = ilse.at(at);
            const first = await mine.add('1.png');
            await mine.add('2.png');
            await (0, file_off_world_js_1.refusedWith)(mine.add('3.png'), 409, 'This file field or category is full.');
            await mine.off(first.linkId);
            await mine.add('3.png');
            await (0, file_off_world_js_1.refusedWith)(mine.back(first.linkId), 409, 'There is no room for this file: its place holds as many as it may. Take one off first.', 'more files than the field holds');
            strict_1.default.deepEqual(await mine.list(), ['2.png', '3.png']);
        });
        await part('an approval that waits sees the change', async () => {
            const at = await w.record('Repairs');
            const { linkId } = await ilse.at(at).add('front.png');
            const image = () => w.session(async (client) => (await client.query('SELECT north_star_internal.move_approval_attachments($1,$2,$3) AS image', [w.entityOf('Repairs'), at.recordId, file_off_world_js_1.COMPANY])).rows[0].image);
            const before = await image();
            await ilse.at(at).off(linkId);
            strict_1.default.equal(await image(), '[]', 'an approval still counts the file');
            await ilse.at(at).back(linkId);
            strict_1.default.equal(await image(), before);
        });
        await part('two people at one moment', async () => {
            const at = await w.record('Loads');
            const { linkId } = await ilse.at(at).add('front.png');
            const done = await Promise.allSettled([
                ilse.at(at).off(linkId, 'wrong machine'),
                owner.at(at).off(linkId, 'blurred'),
            ]);
            strict_1.default.deepEqual(done.map(({ status }) => status).sort(), [
                'fulfilled',
                'rejected',
            ]);
            const lost = done.find(({ status }) => status === 'rejected');
            strict_1.default.equal(lost.reason.message, CHANGED, 'two people took one file off');
            const [one] = (await owner.at(at).changes()).files;
            strict_1.default.equal(one.turns.length, 1);
            // A press that is sent twice is one press; an old page is told so.
            const { reason } = one.turns[0];
            const winner = reason === 'blurred' ? owner : ilse;
            await winner.at(at).off(linkId, reason);
            strict_1.default.equal((await owner.at(at).changes()).files[0].turns.length, 1);
            await (0, file_off_world_js_1.refusedWith)(owner.at(at).back(linkId, 0), 409, CHANGED);
            await owner.at(at).back(linkId);
            await (0, file_off_world_js_1.refusedWith)(ilse.at(at).off(linkId, 'late'), 409, CHANGED);
        });
        await part('a move that is under way goes first', async () => {
            const at = await w.record('Loads');
            const { linkId } = await ilse.at(at).add('front.png');
            const table = (await pool.query(`SELECT e->>'physicalTableName' AS name FROM jsonb_array_elements(platform.document_storage($1,$2)->'entities') e
              WHERE e->>'entityId'='northstar.app:entity.custom_loads'`, [w.tenantId, w.environmentId])).rows[0].name;
            const move = await pool.connect();
            try {
                await move.query('BEGIN');
                await move.query(`SELECT FROM north_star_module.${table} WHERE record_id=$1 FOR UPDATE`, [at.recordId]);
                let done = false;
                const press = ilse
                    .at(at)
                    .off(linkId)
                    .then(() => (done = true));
                for (;;) {
                    const { rows } = await pool.query('SELECT FROM pg_locks WHERE NOT granted');
                    if (rows.length || done)
                        break;
                }
                strict_1.default.equal(done, false, 'a file went while its record moved');
                await move.query('COMMIT');
                await press;
            }
            finally {
                move.release();
            }
            strict_1.default.deepEqual(await ilse.at(at).list(), []);
        });
        await part('another company and another business', async () => {
            const at = await w.record('Repairs');
            const { linkId, versionId } = await ilse.at(at).add('front.png');
            // The same role, held in another company only.
            await w.hold(['addFiles', 'openFiles'], (0, node_crypto_1.randomUUID)());
            await (0, file_off_world_js_1.refusedWith)(ilse.at(at).off(linkId), 404, GONE);
            await (0, file_off_world_js_1.refusedWith)(ilse.at(at).changes(), 404, GONE);
            const turn = (scope, who, tenant) => w.session((client) => client.query(`SELECT platform.turn_document_link($1,'northstar.app:entity.custom_repairs',$2,$3,true,'x',0,
                   (SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$4))`, [scope, at.recordId, linkId, w.tenantId]), who, tenant);
            for (const [name, work] of [
                ['her own company’s name', () => turn(file_off_world_js_1.COMPANY, ilse.id)],
                ['another company’s name', () => turn((0, node_crypto_1.randomUUID)(), owner.id)],
                ['the shared records', () => turn('shared', owner.id)],
                ['another business', () => turn(file_off_world_js_1.COMPANY, owner.id, (0, node_crypto_1.randomUUID)())],
            ])
                await strict_1.default.rejects(work(), { code: 'D0404' }, name);
            const changes = (client, who) => client
                .query("SELECT set_config('north_star.principal_id',$1,true)", [
                who,
            ])
                .then(() => client.query('SELECT platform.document_link_changes($1,$2,$3) AS changes', [file_off_world_js_1.COMPANY, w.entityOf('Repairs'), at.recordId]))
                .then(({ rows }) => rows[0].changes);
            strict_1.default.equal(await w.session((client) => changes(client, ilse.id)), null, 'what was taken off is told to another company');
            await w.hold(['addFiles', 'openFiles']);
            // A press of somebody who works for another company only, as on a
            // record that companies share: it is told, and the name is not.
            const told = await w.session(async (client) => {
                const stranger = (0, node_crypto_1.randomUUID)();
                await client.query("SET LOCAL session_replication_role = 'replica'");
                await client.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,sha256('stranger'),'Somebody Else','attended','active')`, [w.tenantId, w.environmentId, stranger]);
                await client.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
             SELECT tenant_id,environment_id,gen_random_uuid(),$1,role_id,gen_random_uuid() FROM platform.current_policy_memberships
              WHERE principal_id=$2 AND revoked_at IS NULL`, [stranger, ilse.id]);
                await client.query(`INSERT INTO platform.document_link_events(tenant_id,environment_id,link_id,event_no,taken_off,reason,actor_id,record_revision,release_id)
             SELECT tenant_id,environment_id,link_id,1,true,'theirs',$2,1,release_id FROM platform.document_versions WHERE link_id=$1`, [linkId, stranger]);
                return changes(client, ilse.id);
            });
            strict_1.default.deepEqual(told.files[0].turns.map(({ by, elsewhere, reason }) => ({
                by,
                elsewhere,
                reason,
            })), [{ by: null, elsewhere: true, reason: 'theirs' }], 'a person of another company is named');
            // The address of a file on another record opens nothing there.
            const elsewhere = await w.record('Repairs');
            await (0, file_off_world_js_1.refusedWith)(ilse.at(elsewhere).off(linkId), 404, 'This file is not on this record.');
            strict_1.default.equal(await ilse.at(at).open({ linkId, versionId }), file_off_world_js_1.PIXEL.length);
        });
        await part('what rests on a file holds it, by name', async () => {
            const held = (at, linkId, words, name = 'front.png') => (0, file_off_world_js_1.refusedWith)(owner.at(at).off(linkId), 409, `“${name}” stays: ${words}.`);
            // An invoice holds what was on it when it was issued, and nothing else.
            const bill = await w.invoice();
            const files = owner.at(bill.at);
            const on = await files.add('front.png', false);
            const before = await files.add('before.png', false);
            await files.off(before.linkId);
            const number = await bill.issue();
            await held(bill.at, on.linkId, `invoice ${number} was issued with it`);
            strict_1.default.deepEqual(await files.list(), ['front.png']);
            await files.back(before.linkId);
            await files.off(before.linkId, 'after all', 2);
            const later = await files.add('later.png', false);
            await files.off(later.linkId);
            // A paper made here.
            const paper = await w.paper(bill.at);
            await held(bill.at, paper.linkId, 'it is a paper made here', paper.fileName);
            strict_1.default.ok(!(await files.changes()).mayTakeOff.includes(paper.linkId), 'a paper made here is offered to be taken off');
            // Every table that names a version is asked, whatever wrote it: the
            // row alone, in a transaction that is rolled back.
            const at = await w.record('Repairs');
            const { linkId, versionId } = await ilse.at(at).add('front.png');
            for (const [table, row, words] of [
                [
                    'contact_grants',
                    { definition_id: 'gone', issued_at: '2026-06-01T00:00:00Z' },
                    'a link for a customer was made with it',
                ],
                ['contact_decisions', {}, 'a customer answered on it'],
                [
                    'signature_obligations',
                    {},
                    'a signature was asked for or given on it',
                ],
                [
                    'signature_outcomes',
                    {},
                    'a signature was asked for or given on it',
                ],
                [
                    'document_emails',
                    { email_no: 3 },
                    'email no. 3 of this record was sent to a customer with it',
                ],
                [null, {}, null],
            ])
                strict_1.default.equal(await w.session(async (client) => {
                    if (table !== null) {
                        await client.query("SET LOCAL session_replication_role = 'replica'");
                        await client.query(`DO $$ DECLARE one record; BEGIN
                  FOR one IN SELECT conname FROM pg_constraint WHERE conrelid='platform.${table}'::regclass AND contype IN ('c','p') LOOP
                    EXECUTE format('ALTER TABLE platform.${table} DROP CONSTRAINT %I CASCADE',one.conname); END LOOP;
                  FOR one IN SELECT attname FROM pg_attribute WHERE attrelid='platform.${table}'::regclass AND attnum>0 AND attnotnull LOOP
                    EXECUTE format('ALTER TABLE platform.${table} ALTER %I DROP NOT NULL',one.attname); END LOOP; END $$`);
                        const values = {
                            tenant_id: w.tenantId,
                            environment_id: w.environmentId,
                            version_id: versionId,
                            ...row,
                        };
                        const columns = Object.keys(values).join(',');
                        await client.query(`INSERT INTO platform.${table} (${columns}) SELECT ${columns}
                     FROM jsonb_populate_record(NULL::platform.${table},$1::jsonb)`, [JSON.stringify(values)]);
                    }
                    return (await client.query('SELECT platform.document_link_held(v) AS held FROM platform.document_versions v WHERE v.link_id=$1', [linkId])).rows[0].held;
                }), words, `${String(table)} does not hold a file`);
        });
        await part('on the pages, by clicking', () => (0, file_off_pages_js_1.clickedPages)(w));
        await part('what was written down is never changed', async () => {
            for (const sql of [
                "UPDATE platform.document_link_events SET reason='other'",
                'DELETE FROM platform.document_link_events',
                'TRUNCATE platform.document_link_events',
            ])
                await strict_1.default.rejects(pool.query(sql), { code: '55000' });
            strict_1.default.deepEqual((await pool.query(`SELECT grantee, privilege_type FROM information_schema.role_table_grants
                WHERE table_name='document_link_events' AND grantee<>'postgres'`)).rows, []);
        });
    }
    finally {
        await w.close();
    }
});
