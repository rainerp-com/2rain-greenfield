/**
 * FILE-ROOM-1: a year of photos of a busy shop in the store: what one more file,
 * a list and a small copy take beside them, and whether a copy of the database
 * comes back whole. Not in the suite.
 *   PATH=/tmp/fakebin:$PATH node --import tsx scripts/dev/measure-file-room.ts [files] [kilobytes each] [folder]
 * The copy is made and put back in a cluster of its own in the folder, with
 * writes made safe on disk; the first database is deleted before it is put
 * back, so the disk holds twice the files and no more.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import pg from 'pg';

import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import { fileOffWorld, photosOf } from '../../test/helpers/file-off-world.js';
import { photo } from '../../test/helpers/made-pictures.js';

const [files, kilobytes, folder] = [
  Number(process.argv[2] ?? 5_000),
  Number(process.argv[3] ?? 200),
  process.argv[4] ?? '/var/tmp/measure-file-room',
];
const BIN = '/usr/lib/postgresql/16/bin';
const said = (what: string, from: number) =>
  console.log(`${what}: ${((performance.now() - from) / 1000).toFixed(2)} s`);
const timed = async <T>(what: string, work: () => Promise<T> | T) => {
  const from = performance.now();
  const answer = await work();
  said(what, from);
  return answer;
};
const asPostgres = (line: string) =>
  execFileSync('su', ['postgres', '-c', line], { stdio: 'inherit' });

async function main() {
  const w = await fileOffWorld('measure-file-room');
  const documents = w.app.runtime.documents!;
  const at = await w.record('Repairs');
  const add = (width: number) => {
    const limit = documentDeadline();
    return w.owner.run((view) =>
      documents.upload(
        view,
        at,
        {
          retryKey: crypto.randomUUID(),
          ...photosOf(at),
          fileName: 'one.jpg',
          contentType: 'image/jpeg',
        },
        () => Promise.resolve(photo(width, 900)),
        limit.signal,
        limit,
      ),
    );
  };
  const first = await timed('one photo, the store empty', () => add(1200));
  const scope = [w.tenantId, w.environmentId];
  await w.pool.query(
    `UPDATE platform.file_room SET most_bytes=1125899906842624, most_by='a measurement', most_since=now()`,
  );
  // Three at a time, as many more as asked, each with bytes of its own on a
  // record of its own; the count goes the way of every file.
  const part = Math.ceil(files / 300);
  await timed(`${String(files)} files of ${String(kilobytes)} KB stored`, () =>
    Promise.all(
      [0, 1, 2].map(async (lane) => {
        const client = await w.pool.connect();
        try {
          await client.query(
            "CREATE TEMP TABLE noise AS SELECT string_agg(sha256((n||'-'||$1)::text::bytea),''::bytea) AS b FROM generate_series(1,200000) n",
            [lane],
          );
          for (let n = lane; n < 300; n += 3)
            await client.query(
              `WITH made AS MATERIALIZED (
               SELECT g, sha256(($1||':'||g)::bytea) || substring(b FROM 1+(g*7919)%5000000 FOR $2) AS bytes
                 FROM noise, generate_series($3::int,$4::int) g
             ), put AS (
               INSERT INTO platform.document_blobs (tenant_id,environment_id,owner_scope,digest,content_type,bytes,unversioned_reserve)
               SELECT v.tenant_id,v.environment_id,v.owner_scope,encode(sha256(m.bytes),'hex'),'image/jpeg',m.bytes,false
                 FROM made m, platform.document_versions v WHERE v.link_id=$5 RETURNING digest)
             INSERT INTO platform.document_versions (tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,digest,entity_id,
               record_id,record_revision,field_id,category_id,retention_class,file_name,actor_id,release_id,scan_policy_version)
             SELECT v.tenant_id,v.environment_id,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),v.owner_scope,p.digest,v.entity_id,
               gen_random_uuid(),1,v.field_id,v.category_id,v.retention_class,'photo.jpg',v.actor_id,v.release_id,v.scan_policy_version
               FROM put p, platform.document_versions v WHERE v.link_id=$5`,
              [
                lane,
                kilobytes * 1024,
                n * part + 1,
                Math.min(files, (n + 1) * part),
                first.linkId,
              ],
            );
        } finally {
          client.release();
        }
      }),
    ),
  );
  await w.pool.query(
    'ANALYZE platform.document_blobs, platform.document_versions',
  );
  const second = await timed('one photo more beside them', () => add(1210));
  await timed('its small copy, made', () =>
    w.owner.run((view) =>
      documents.listPicture!(view, at, second.linkId, second.versionId),
    ),
  );
  await timed('its small copy, there', () =>
    w.owner.run((view) =>
      documents.listPicture!(view, at, second.linkId, second.versionId),
    ),
  );
  await timed('the list of its record', () => w.owner.at(at).list());
  await timed('the photo opened', () => w.owner.at(at).open(second));

  /** Every file by its key, its length and what its bytes add up to now. */
  const MARK = `SELECT count(*)::text AS files, sum(b.byte_length)::text AS bytes,
    encode(sha256(string_agg(b.digest, '' ORDER BY b.owner_scope, b.digest)::bytea),'hex') AS digests,
    (SELECT kept_bytes::text FROM platform.file_room) AS counted,
    (SELECT count(*)::text FROM platform.document_versions) AS versions,
    count(*) FILTER (WHERE b.digest <> encode(sha256(b.bytes),'hex'))::text AS wrong
  FROM platform.document_blobs b`;
  const before = await timed(
    'every digest asked again',
    async () => (await w.pool.query<Record<string, string>>(MARK)).rows[0]!,
  );
  console.log(before, scope[0] ? '' : 'no tenant');

  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  execFileSync('chown', ['postgres', folder]);
  const url = new URL(w.databaseUrl);
  const source = `-h ${url.hostname} -p ${url.port} -U ${url.username} ${url.pathname.slice(1)}`;
  const copy = join(folder, 'copy');
  const cluster = join(folder, 'cluster');
  await timed('copied out (pg_dump, 3 at a time)', () =>
    asPostgres(`${BIN}/pg_dump -Fd -j3 -Z0 -f ${copy} ${source}`),
  );
  const roles = join(folder, 'roles.sql');
  asPostgres(
    `${BIN}/pg_dumpall -r -h ${url.hostname} -p ${url.port} -U ${url.username} -f ${roles}`,
  );
  await w.close();
  await w.closeDatabase();
  const PORT = 5571;
  const there = `-h 127.0.0.1 -p ${String(PORT)} -U postgres`;
  asPostgres(
    `${BIN}/initdb -D ${cluster} -U postgres --auth=trust -E UTF8 --locale=en_US.UTF-8 >/dev/null && ` +
      `${BIN}/pg_ctl -D ${cluster} -w -l ${folder}/log -o '-p ${String(PORT)} -c listen_addresses=127.0.0.1 -c unix_socket_directories=${folder} -c max_wal_size=4GB' start >/dev/null`,
  );
  try {
    asPostgres(
      `${BIN}/psql -q ${there} -f ${roles} >/dev/null 2>&1; ${BIN}/createdb ${there} back`,
    );
    await timed('put back (pg_restore, 3 at a time)', () =>
      asPostgres(
        `${BIN}/pg_restore ${there} -j3 --exit-on-error -d back ${copy}`,
      ),
    );
    const pool = new pg.Pool({
      connectionString: `postgresql://postgres@127.0.0.1:${String(PORT)}/back`,
    });
    const after = (await pool.query<Record<string, string>>(MARK)).rows[0]!;
    await pool.end();
    const same = JSON.stringify(after) === JSON.stringify(before);
    console.log(same ? 'the same, file for file' : after);
    if (!same || after.wrong !== '0' || after.counted === undefined)
      process.exitCode = 1;
  } finally {
    asPostgres(`${BIN}/pg_ctl -D ${cluster} -m immediate stop >/dev/null`);
    rmSync(folder, { recursive: true, force: true });
  }
}
void main();
