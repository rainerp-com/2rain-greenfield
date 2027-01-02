// postgres-suite: postgres-659 (estimate 131 s)
/**
 * FILE-ROOM-1 on PostgreSQL, on record types made up here: photos are stored
 * smaller and without their notes, lists get small copies, what a company keeps
 * is counted, and its room ends where the installer said.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { fileRoom, fileRoomSaid } from '../../apps/api/src/staff-file-room.js';
import {
  documentDeadline,
  type DocumentTarget,
} from '../../packages/runtime/src/document-gateway.js';
import {
  fileOffWorld,
  photosOf,
  refusedWith,
} from '../helpers/file-off-world.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { looked, photo, SECRETS } from '../helpers/made-pictures.js';

const MiB = 1024 * 1024;
const FULL =
  'The room for files is full. Whoever runs this system can give your business more.';

test(
  'files have room: photos are made smaller, lists show small ones, what is kept is counted, and the room ends where it was said',
  { timeout: 900_000 },
  async (t) => {
    const w = await fileOffWorld('file-room');
    const { owner, ilse, pool, tenantId, environmentId } = w;
    const documents = w.app.runtime.documents!;
    const scope = [tenantId, environmentId];
    const add = (
      at: DocumentTarget,
      bytes: Buffer,
      fileName = 'front.jpg',
      contentType = 'image/jpeg',
      retryKey: string = randomUUID(),
      who = owner,
    ) => {
      const limit = documentDeadline(undefined, undefined, undefined, 60_000);
      const place = photosOf(at);
      return who.run((view) =>
        documents.upload(
          view,
          at,
          { retryKey, ...place, fileName, contentType },
          () => Promise.resolve(bytes),
          limit.signal,
          limit,
        ),
      );
    };
    const stored = async (
      at: DocumentTarget,
      { linkId, versionId }: { linkId: string; versionId: string },
    ) => {
      let found = Buffer.alloc(0);
      await owner.run((view) =>
        documents.read(view, at, linkId, versionId, (_, bytes) => {
          found = Buffer.from(bytes);
        }),
      );
      return found;
    };
    const small = (
      at: DocumentTarget,
      file: { linkId: string; versionId: string },
      who = owner,
    ) =>
      who.run((view) =>
        documents.listPicture!(view, at, file.linkId, file.versionId),
      );
    /** What the count says, and what the files themselves add up to. */
    const kept = async () =>
      (
        await pool.query<{ counted: string; there: string }>(
          `SELECT coalesce((SELECT kept_bytes FROM platform.file_room WHERE (tenant_id,environment_id)=($1,$2)),0) AS counted,
             (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
               JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
              WHERE (v.tenant_id,v.environment_id)=($1,$2)) AS there`,
          scope,
        )
      ).rows.map(({ counted, there }) => [Number(counted), Number(there)])[0]!;
    const roomOf = (bytes: number | null) =>
      pool.query(
        `INSERT INTO platform.file_room (tenant_id,environment_id,most_bytes,most_by,most_since)
         VALUES ($1,$2,$3,CASE WHEN $3::bigint IS NOT NULL THEN 'a test' END,CASE WHEN $3::bigint IS NOT NULL THEN now() END)
         ON CONFLICT (tenant_id,environment_id) DO UPDATE SET most_bytes=excluded.most_bytes,
           most_by=excluded.most_by, most_since=excluded.most_since`,
        [...scope, bytes],
      );
    const used = (at: DocumentTarget, who = owner) =>
      who.run((view) => documents.roomUsed!(view, at));
    try {
      // The sign-in the installer's command asks for.
      await pool.query(
        `INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING`,
        scope,
      );
      await w.hold(['addFiles', 'openFiles']);
      const large = photo(3000, 1500, { turn: 6 });
      const at = await w.record('Repairs');

      await t.test(
        'BATCH-303: until the installer opens more, a file is what it was before, and the person is told',
        async () => {
          const before = await w.record('Repairs');
          const SHUT =
            'A file here is a PDF, a JPEG or a PNG of at most 20 MB. Whoever runs this system can open more.';
          const words = Buffer.from('Clean the nozzle.\n');
          await refusedWith(
            add(before, words, 'note.txt', 'text/plain'),
            415,
            SHUT,
          );
          // What the design allows is not asked first: the door says why.
          await refusedWith(
            add(
              before,
              Buffer.concat([
                Buffer.from('%PDF-1.7\n'),
                Buffer.alloc(21 * MiB, 32),
              ]),
              'manual.pdf',
              'application/pdf',
            ),
            413,
            SHUT,
          );
          assert.equal(
            await owner.run((view) => documents.takesMoreFiles!(view)),
            false,
          );
          // And behind the door the database holds the same line for every way in.
          for (const [type, bytes] of [
            ['text/plain', 10],
            ['application/pdf', 20_971_521],
          ] as const) {
            const put = pool.query(
              `INSERT INTO platform.document_blobs (tenant_id,environment_id,owner_scope,digest,content_type,bytes)
                 VALUES ($1,$2,'shared',$3,$4,convert_to(repeat('x',$5),'UTF8'))`,
              [...scope, 'f'.repeat(64), type, bytes],
            );
            await assert.rejects(
              put,
              new RegExp(SHUT, 'u'),
              'BATCH-303 a kind or a size that is closed was stored',
            );
          }
          // 100 MiB a company, as before, and the photos of today still come in.
          await add(before, photo(400, 300));
          const { rows } = await pool.query<{ most: string }>(
            'SELECT most FROM north_star_internal.file_rooms($1,$2)',
            scope,
          );
          assert.equal(Number(rows[0]!.most), 100 * MiB);
          // The installer's own command says that number, and warns by it.
          const told = await fileRoom(
            pool as never,
            { tenantId, environmentId },
            {},
          );
          assert.equal(told.most, 100 * MiB);
          await openStockDifferences(pool as never, true, 'moreFiles');
          const open = await pool.query<{ most: string }>(
            'SELECT most FROM north_star_internal.file_rooms($1,$2)',
            scope,
          );
          assert.equal(Number(open.rows[0]!.most), 2048 * MiB);
        },
      );

      await t.test(
        'a large photo is stored at most 2000 points long, upright and without its notes; a second try finds the first',
        async () => {
          const key = randomUUID();
          const file = await add(at, large, 'IMG 1.HEIC', 'image/jpeg', key);
          const bytes = await stored(at, file);
          const { width, height } = looked(bytes);
          assert.deepEqual([width, height], [1000, 2000]);
          assert.equal(file.fileName, 'IMG 1.jpg');
          for (const secret of Object.values(SECRETS))
            assert.ok(!bytes.includes(secret), `${secret} was stored`);
          const again = await add(at, large, 'IMG 1.HEIC', 'image/jpeg', key);
          assert.equal(again.linkId, file.linkId);
        },
      );

      await t.test(
        'a small photo keeps its points and loses its place',
        async () => {
          const plain = photo(400, 300);
          const bytes = await stored(at, await add(at, plain));
          assert.ok(!bytes.includes(SECRETS.place), 'the place was stored');
          assert.ok(!bytes.includes(SECRETS.device));
          assert.deepEqual(
            looked(bytes).at(0.25, 0.25),
            looked(plain).at(0.25, 0.25),
          );
        },
      );

      await t.test(
        'a list gets a small copy, made once, and only who may open the file gets it',
        async () => {
          const at = await w.record('Repairs');
          const file = await add(at, large);
          const one = await small(at, file);
          assert.ok('copy' in one);
          assert.deepEqual(
            [looked(one.copy).width, looked(one.copy).height],
            [120, 240],
          );
          assert.deepEqual(await small(at, file, ilse), one);
          const made = await pool.query(
            'SELECT made_at FROM platform.file_small_pictures WHERE copy=$1',
            [one.copy],
          );
          assert.equal(made.rowCount, 1);
          // Another record of the same type, and a role that may not open files.
          await refusedWith(
            small(await w.record('Repairs'), file),
            404,
            /unavailable/u,
            'a small copy was given for another record',
          );
          await w.hold(['addFiles']);
          await assert.rejects(
            small(at, file, ilse),
            'a role without the right to open files saw a small copy',
          );
          // The database says so by itself, whoever asks it.
          const told = (who: string) =>
            w.session(async (client) => {
              await client.query('SET LOCAL ROLE north_star_runtime');
              return (
                await client.query(
                  'SELECT * FROM platform.file_small_picture($1,$2,$3,$4,$5)',
                  [
                    at.companyId,
                    at.surfaceId
                      .replace(':surface.', ':entity.')
                      .slice(0, -'_detail'.length),
                    at.recordId,
                    file.linkId,
                    file.versionId,
                  ],
                )
              ).rowCount;
            }, who);
          assert.equal(await told(owner.id), 1);
          assert.equal(
            await told(ilse.id),
            0,
            'the database gave a small copy to who may not open the file',
          );
          await w.hold(['addFiles', 'openFiles']);
        },
      );

      await t.test(
        'the count is the sum of the files, papers made here too, and the same bytes on two records count twice',
        async () => {
          const before = await kept();
          assert.equal(before[0], before[1], 'the count is not what is kept');
          const [one, two] = [await w.record('Loads'), await w.record('Loads')];
          const same = photo(200, 100);
          await add(one, same);
          await add(two, same);
          const invoice = await w.invoice();
          await invoice.issue();
          await w.paper(invoice.at);
          const after = await kept();
          assert.ok(after[0]! > before[0]!);
          assert.equal(after[0], after[1], 'the count is not what is kept');
        },
      );

      await t.test(
        'people are told from four fifths on; at the end nothing goes in and nothing is lost; the installer gives one company more',
        async () => {
          await w.hold(['addFiles', 'openFiles']);
          const [now] = await kept();
          const next = await w.record('Loads');
          await roomOf(now! * 2);
          assert.equal(await used(next), null);
          await roomOf(Math.ceil(now! / 0.85));
          assert.equal(await used(next), 84);
          assert.equal(await used(next, ilse), 84);
          await w.hold(['openFiles']);
          assert.equal(
            await used(next, ilse),
            null,
            'told to who adds no files',
          );
          await w.hold(['addFiles', 'openFiles']);
          await roomOf(now! + 10);
          await refusedWith(
            add(next, photo(300, 100)),
            413,
            FULL,
            'a full room took a file',
          );
          assert.deepEqual(await owner.at(next).list(), []);
          assert.equal((await owner.at(at).list()).length, 2);
          const more = await fileRoom(
            pool as never,
            { tenantId, environmentId },
            {
              gib: 3,
              ruling: 'a test, today',
            },
          );
          assert.equal(more.most, 3 * 1024 * MiB);
          await add(next, photo(300, 100));
          assert.equal((await owner.at(next).list()).length, 1);
        },
      );

      await t.test(
        'what the whole server may keep ends the room of every company, also of one with room of its own',
        async () => {
          const next = await w.record('Loads');
          const realm = { tenantId, environmentId };
          // Room enough of its own, whatever the case before left.
          await w.hold(['addFiles', 'openFiles']);
          await roomOf(3 * 1024 * MiB);
          const said = await fileRoom(pool as never, realm, {
            serverGib: 1,
            ruling: 'a test, today',
          });
          assert.match(
            fileRoomSaid(said),
            /More is promised than this server/u,
          );
          await pool.query(
            'UPDATE north_star_internal.file_room_server SET most_bytes=$1',
            [(await kept())[0]! + 10],
          );
          await refusedWith(
            add(next, photo(310, 100)),
            413,
            FULL,
            'a full server took a file',
          );
          await pool.query('DELETE FROM north_star_internal.file_room_server');
          await add(next, photo(310, 100));
        },
      );

      await t.test(
        'when the bytes of a file go, its small copy goes and the count falls',
        async () => {
          const at = await w.record('Repairs');
          const file = await add(at, photo(500, 200));
          await small(at, file);
          const of = async (query: typeof pool.query) =>
            (
              await query<{ kept: string; small: string }>(
                `SELECT (SELECT kept_bytes FROM platform.file_room WHERE (tenant_id,environment_id)=($1,$2)) AS kept,
                   (SELECT count(*) FROM platform.file_small_pictures p JOIN platform.document_versions v
                      USING (tenant_id,environment_id,owner_scope,digest) WHERE v.link_id=$3 AND p.copy IS NOT NULL) AS small`,
                [...scope, file.linkId],
              )
            ).rows[0]!;
          await w.session(async (client) => {
            const query = client.query.bind(client) as typeof pool.query;
            const before = await of(query);
            assert.equal(before.small, '1');
            // As a later piece will do it: the row stays, its bytes go.
            await query(
              'ALTER TABLE platform.document_blobs ALTER COLUMN bytes DROP NOT NULL',
            );
            const gone = await query<{ size: number }>(
              `UPDATE platform.document_blobs b SET bytes=NULL FROM platform.document_versions v
                WHERE v.link_id=$1 AND (b.tenant_id,b.environment_id,b.owner_scope,b.digest)
                  =(v.tenant_id,v.environment_id,v.owner_scope,v.digest) RETURNING $2::integer AS size`,
              [file.linkId, file.byteLength],
            );
            assert.equal(gone.rowCount, 1);
            const after = await of(query);
            assert.equal(after.small, '0', 'the small copy outlived its file');
            assert.equal(
              Number(before.kept) - Number(after.kept),
              file.byteLength,
              'the count did not fall',
            );
          });
        },
      );

      await t.test(
        'a piece of a file is read without the rest, and by no login',
        async () => {
          const at = await w.record('Repairs');
          const file = await add(at, photo(640, 200));
          const bytes = await stored(at, file);
          const piece = `SELECT north_star_internal.file_piece($1,$2,v.owner_scope,v.digest,$4,$5) AS part
          FROM platform.document_versions v WHERE v.link_id=$3`;
          const read = async (from: number, size: number) =>
            (
              await pool.query<{ part: Buffer | null }>(piece, [
                ...scope,
                file.linkId,
                from,
                size,
              ])
            ).rows[0]!.part;
          assert.deepEqual(await read(100, 50), bytes.subarray(100, 150));
          assert.equal(await read(bytes.length, 50), null);
          const { rows } = await pool.query<{ login: string }>(
            `SELECT r.rolname AS login FROM pg_roles r WHERE r.rolname LIKE 'north_star%'
             AND NOT r.rolsuper AND has_function_privilege(r.oid,
               'north_star_internal.file_piece(uuid,uuid,text,text,integer,integer)','EXECUTE')`,
          );
          assert.deepEqual(rows, []);
        },
      );
    } finally {
      await w.close();
    }
  },
);
