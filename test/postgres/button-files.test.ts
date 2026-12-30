// postgres-suite: postgres-878 (estimate 60 s)
/**
 * OUTSIDE-1-A6: a button that makes a record takes files along, on types that
 * no line of the program names. Each new record holds a link of its own to the
 * same checked bytes; what a person may not have does not go, and is said.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { filedHouse, takesFiles } from '../helpers/button-files-design.js';
import { filesOf, notes } from '../helpers/button-files-world.js';
import {
  LENT,
  link,
  N,
  QUIL,
  SOLD,
  THINGS,
  ZIB,
} from '../helpers/button-lists-design.js';
import { house, type Thing } from '../helpers/button-lists-world.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { COMPANY, withTeaHouse } from '../helpers/record-copy-world.js';

const things: readonly Thing[] = [
  ['Ladder', '1', 'lend'],
  ['Rope', '4', 'sell'],
  ['Bell', '1', 'look_at'],
];
test(
  'OUTSIDE-1-A6: the files go along, or nothing is made',
  { timeout: 600_000 },
  async (t) => {
    await withTeaHouse(
      'button-files',
      async (w) => {
        const { zibbet, press, quillons, all } = house(w);
        const f = filesOf(w);
        await openStockDifferences(w.pool as never, true, 'takeOffFiles');
        /** A zibbet with a front and a back, a paper, and shots of two things. */
        const full = async () => {
          const from = await zibbet(things, { name: 'Full' });
          await f.add(ZIB, from.recordId, 'front', 'front.png');
          await f.add(ZIB, from.recordId, 'back', 'back.png');
          await f.add(ZIB, from.recordId, 'papers', 'paper.png');
          await f.add(THINGS, from.lines[0]!, 'shots', 'ladder.png');
          await f.add(THINGS, from.lines[1]!, 'shots', 'rope.png');
          await f.add(THINGS, from.lines[2]!, 'shots', 'bell.png');
          return from;
        };
        const lineIds = async (of: string, parent: string) =>
          (
            await w.world.list(`${N}query.${of}_list`, {
              parentScope: { recordId: parent, relationId: link(of, 'parent') },
            })
          ).map(({ recordId }) => recordId);

        await t.test('each to its own place, and no byte twice', async () => {
          const from = await full();
          const [links, blobs] = [await f.links(), await f.blobs()];
          const began = performance.now();
          const done = await press(from);
          t.diagnostic(
            `a press with four files: ${String(Math.round(performance.now() - began))} ms`,
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          assert.match(notes(done), /4 files went along\./u);
          assert.doesNotMatch(notes(done), /Left behind/u);
          const [made] = await quillons(from.recordId);
          assert.deepEqual(await f.names(QUIL, made!.recordId), [
            'front.png',
            'paper.png',
          ]);
          const [lent] = await lineIds(LENT, made!.recordId);
          const [sold] = await lineIds(SOLD, made!.recordId);
          assert.deepEqual(await f.names(LENT, lent!), ['ladder.png']);
          assert.deepEqual(await f.names(SOLD, sold!), ['rope.png']);
          assert.equal(await f.links(), links + 4);
          assert.equal(await f.blobs(), blobs, 'the bytes were written again');
          assert.ok((await f.open(QUIL, made!.recordId, 'front.png')) > 0);
        });

        await t.test('each side has a file of its own', async () => {
          const from = await full();
          await press(from);
          const [made] = await quillons(from.recordId);
          const file = async (of: string, id: string) =>
            (await f.files(of, id)).find((one) => one.fileName === 'front.png');
          const there = (await file(ZIB, from.recordId))!;
          const here = (await file(QUIL, made!.recordId))!;
          assert.notEqual(there.linkId, here.linkId);
          await f.turn(ZIB, from.recordId, there.linkId, true, 0);
          assert.ok(await file(QUIL, made!.recordId), 'it went with the first');
          assert.ok((await f.open(QUIL, made!.recordId, 'front.png')) > 0);
          await f.turn(ZIB, from.recordId, there.linkId, false, 1);
          await f.turn(QUIL, made!.recordId, here.linkId, true, 0);
          assert.equal(await file(QUIL, made!.recordId), undefined);
          assert.ok(await file(ZIB, from.recordId), 'it went with the second');
        });

        await t.test(
          'one that was taken off, is not checked or did not pass stops the press',
          async () => {
            const from = await full();
            const files = await f.files(ZIB, from.recordId);
            const paper = files.find((one) => one.fileName === 'paper.png')!;
            const before = [await all(), await f.links()];
            await f.turn(ZIB, from.recordId, paper.linkId, true, 0);
            const refusal = async (words: RegExp) => {
              await assert.rejects(press(from), (error: Error) => {
                assert.match(error.message, words);
                assert.match(error.message, /Nothing was made/u);
                assert.doesNotMatch(error.message, /\.png/u, 'a name is told');
                return true;
              });
              assert.deepEqual([await all(), await f.links()], before);
              assert.equal((await quillons(from.recordId)).length, 0);
            };
            await refusal(/not all of them can go: 1 file that was taken off/u);
            await f.turn(ZIB, from.recordId, paper.linkId, false, 1);
            const checked = await f.waiting(ZIB, from.recordId, 'front', null);
            await refusal(
              /not all of them can go: 1 file that is not checked yet/u,
            );
            const gone = await f.waiting(
              THINGS,
              from.lines[0]!,
              'shots',
              false,
            );
            await refusal(
              /not all of them can go: 1 file that is not checked yet, 1 file that did not pass the check/u,
            );
            await checked();
            await gone();
            assert.equal((await press(from)).outcome, 'succeeded');
          },
        );

        await t.test('a kind that does not go stops nothing', async () => {
          const from = await full();
          const done = await f.waiting(ZIB, from.recordId, 'back', null);
          assert.equal((await press(from)).outcome, 'succeeded');
          await done();
        });

        await t.test('no room there, nothing is made', async () => {
          const from = await zibbet([], { name: 'Many' });
          for (const n of [1, 2, 3, 4])
            await f.add(ZIB, from.recordId, 'front', `${String(n)}.png`);
          const before = [await all(), await f.links()];
          await assert.rejects(
            press(from),
            /the new record has no room for all files that go along\. Nothing was made/u,
          );
          assert.deepEqual([await all(), await f.links()], before);
        });

        await t.test('the store counts each link as a file', async () => {
          const from = await zibbet([], { name: 'Store' });
          await f.add(ZIB, from.recordId, 'front', 'one.png');
          // Bytes nobody links to, up to the last pixel of the store.
          const view = await w.as('manager', (one) => Promise.resolve(one));
          const { rows } = await w.pool.query<{ left: number }>(
            `SELECT (104857600 - sum(b.byte_length))::int AS left FROM platform.document_versions v
               JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)`,
          );
          const fill = async (bytes: number) => {
            for (let left = bytes; left > 0; left -= 20_000_000)
              await w.pool.query(
                `INSERT INTO platform.document_blobs (tenant_id,environment_id,owner_scope,digest,content_type,bytes)
                 SELECT $1,$2,'shared',encode(sha256(x),'hex'),'image/png',x
                   FROM (SELECT convert_to(rpad($3,$4::int,'x'),'UTF8') AS x) y`,
                [
                  view.tenantId,
                  view.environmentId,
                  randomUUID(),
                  Math.min(left, 20_000_000),
                ],
              );
          };
          try {
            await fill(rows[0]!.left - 10);
            await assert.rejects(
              press(from),
              /there is no more room for files in this business\. Nothing was made/u,
            );
            assert.equal((await quillons(from.recordId)).length, 0);
          } finally {
            await w.pool.query(
              "DELETE FROM platform.document_blobs WHERE owner_scope='shared'",
            );
          }
          assert.equal((await press(from)).outcome, 'succeeded');
        });

        await t.test(
          'three presses at once: one record, each file once; the same press again too',
          async () => {
            const from = await full();
            const [records, links] = [await all(), await f.links()];
            const pressed = await Promise.allSettled([
              press(from),
              press(from),
              press(from),
            ]);
            assert.equal(
              pressed.filter(({ status }) => status === 'fulfilled').length,
              1,
            );
            assert.equal((await all()).quillons, records.quillons + 1);
            assert.equal(await f.links(), links + 4);
            const one = await full();
            const key = { idempotencyKey: randomUUID() };
            await press(one, key);
            const now = await f.links();
            const again = await press(one, key);
            assert.equal(again.outcome, 'succeeded');
            assert.match(notes(again), /This press was made before/u);
            assert.equal(await f.links(), now);
          },
        );

        await t.test(
          'a file the presser may not open does not go, nor one they may not add',
          async () => {
            const from = await full();
            const before = [await all(), await f.links()];
            const without = async (permission: string) => {
              await w.roles({ company: null });
              await w.pool.query(
                `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
                   FROM platform.current_policy_roles r
                  WHERE r.role_id=g.role_id AND r.role_key LIKE 'clerk-%' AND g.permission_id=$1`,
                [permission],
              );
            };
            await without('northstar.documents:permission.download');
            await assert.rejects(
              press(from, { actor: 'buyer' }),
              /not all of them can go: 4 files that you may not open\. Nothing was made/u,
            );
            await without(`${N}permission.document_attach_${QUIL}`);
            await assert.rejects(
              press(from, { actor: 'buyer' }),
              /not all of them can go: 2 files that you may not add to the new record\. Nothing/u,
            );
            assert.deepEqual([await all(), await f.links()], before);
            await w.roles({ company: null });
            assert.equal(
              (await press(from, { actor: 'buyer' })).outcome,
              'succeeded',
            );
          },
        );

        await t.test('an error between two files leaves nothing', async () => {
          const from = await full();
          const before = [await all(), await f.links()];
          await w.pool.query(`
            CREATE FUNCTION platform.test_second_file() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
              IF (SELECT count(*) FROM platform.document_versions WHERE carried_from IS NOT NULL
                  AND xmin = pg_current_xact_id()::xid) > 1 THEN RAISE EXCEPTION 'the second file broke'; END IF;
              RETURN NEW; END $$;
            CREATE TRIGGER test_second_file BEFORE INSERT ON platform.document_attachment_audit
              FOR EACH ROW EXECUTE FUNCTION platform.test_second_file()`);
          try {
            await assert.rejects(press(from));
          } finally {
            await w.pool.query(
              'DROP TRIGGER test_second_file ON platform.document_attachment_audit; DROP FUNCTION platform.test_second_file()',
            );
          }
          assert.deepEqual([await all(), await f.links()], before);
          assert.equal((await press(from)).outcome, 'succeeded');
          assert.equal(await f.links(), (before[1] as number) + 4);
        });

        await t.test('a hundred lines, each with a file', async () => {
          const from = await zibbet(
            Array.from({ length: 99 }, (_, k) => [
              `T${String(k)}`,
              '1',
              'lend',
            ]),
          );
          const timed = async (on: typeof from) => {
            const began = performance.now();
            const done = await press(on);
            assert.equal(done.outcome, 'succeeded');
            return [
              Math.round(performance.now() - began),
              notes(done),
            ] as const;
          };
          const bare = await zibbet(
            Array.from({ length: 99 }, (_, k) => [
              `T${String(k)}`,
              '1',
              'lend',
            ]),
          );
          for (const line of from.lines)
            await f.add(THINGS, line, 'shots', 'shot.png');
          const [none] = await timed(bare);
          const [all99, said] = await timed(from);
          assert.match(said, /99 files went along/u);
          t.diagnostic(
            `99 lines: ${String(none)} ms without a file, ${String(all99)} ms with one each`,
          );
        });

        await t.test('it stays in the company of the record', async () => {
          const company = await w.secondCompany();
          const from = await zibbet([], { company });
          await f.add(ZIB, from.recordId, 'front', 'theirs.png', { company });
          assert.equal((await press(from)).outcome, 'succeeded');
          const [made] = await quillons(from.recordId);
          assert.deepEqual(await f.names(QUIL, made!.recordId, company), [
            'theirs.png',
          ]);
        });

        await t.test(
          'the database takes files only into a record of this very act and company',
          async () => {
            const one = await full();
            const two = await zibbet([], { name: 'Old' });
            await press(two);
            const [old] = await quillons(two.recordId);
            const view = await w.as('manager', (now) => Promise.resolve(now));
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)",
                [view.tenantId, view.environmentId, view.principalId],
              );
              await assert.rejects(
                client.query('SELECT platform.carry_record_files($1,$2,$3)', [
                  COMPANY,
                  JSON.stringify([
                    {
                      fromEntity: `${N}entity.${ZIB}`,
                      fromRecord: one.recordId,
                      toEntity: `${N}entity.${QUIL}`,
                      toRecord: old!.recordId,
                      stop: false,
                      places: [],
                    },
                  ]),
                  view.release.releaseId,
                ]),
                /This attachment or record is unavailable/u,
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
      },
      filedHouse([takesFiles('stop')]),
      true,
    );
  },
);
