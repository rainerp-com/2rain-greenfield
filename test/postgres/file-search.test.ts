// postgres-suite: postgres-595 (estimate 166 s)
/**
 * FILE-SEARCH-1 on PostgreSQL: a file on a record of a made-up type is read
 * after it is saved, and the search over everything finds the record by a code
 * in it, with the file, the page and the words. Who may not open the file, or
 * not see the record, learns nothing, not even that there is more.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';

import pg from 'pg';
import type * as PdfLib from '../../packages/postgres-provider/node_modules/pdf-lib/cjs/index.js';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { filesPlace } from '../../packages/postgres-provider/src/file-text-place.js';
import { parseServerTiming } from '../../packages/postgres-provider/src/request-work-meter.js';
import { registerFindPlace } from '../../packages/postgres-provider/src/search-places.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import {
  MISSED_UNKNOWN,
  NO_FILE_READ,
} from '../../packages/runtime/src/file-text-missed.js';
import {
  FILE_READER_LOGIN,
  fileTextWorker,
} from '../../packages/postgres-provider/src/file-text-work.js';
import {
  filePictures,
  noPictureProgram,
} from '../../packages/postgres-provider/src/file-picture-work.js';
import type { PicturesRead } from '../../packages/postgres-provider/src/file-picture-read.js';
import {
  documentDeadline,
  type DocumentTarget,
} from '../../packages/runtime/src/document-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  JOB,
  keyedRoleReadsRelease,
  MACHINE,
  ownJobs,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { assistantReads, readyList } from '../helpers/source-lists.js';

const { PDFDocument } = createRequire(
  resolve('packages/postgres-provider/package.json'),
)('pdf-lib') as typeof PdfLib;

const LIST = `${NS}:surface.custom_find_anything_list`;
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const plain = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();

/** A PDF as the upload takes it today, written by hand: one page a text. */
function manual(...pages: string[]) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${String(pages.length)} /Kids [${pages.map((_, i) => `${String(4 + 2 * i)} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ...pages.flatMap((words, i) => {
      const content = `BT /F1 11 Tf 40 700 Td (${words}) Tj ET`;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${String(5 + 2 * i)} 0 R >>`,
        `<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`,
      ];
    }),
  ];
  let out = '%PDF-1.4\n';
  const places = objects.map((object, i) => {
    const at = out.length;
    out += `${String(i + 1)} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, '0')} 00000 n \n`;
  });
  const size = String(objects.length + 1);
  return Buffer.from(
    `${out}xref\n0 ${size}\n0000000000 65535 f \n${places.join('')}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${String(out.length)}\n%%EOF\n`,
    'latin1',
  );
}

test(
  'a record is found by the words in its files',
  { timeout: 900_000 },
  async (t) => {
    const release = keyedRoleReadsRelease(
      // FILE-SEARCH-3: a type whose records every company shares.
      {
        kind: 'addRecordType',
        label: 'Handbooks',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      ownJobs,
      readyList(FIND_SOURCE) as never,
    );
    const w = await roleReadsWorldOf('file-search', release);
    const { admin } = w;
    await admin.query(
      `ALTER DATABASE "${w.world.databaseName}" SET north_star.isolated_document_demo='on'`,
    );
    const app = await startComposedApplication({
      databaseUrl: w.world.databaseUrl,
      port: 0,
      tenantSlug: w.world.tenantSlug,
      compiledApplication: release as never,
      documentDemoScanner: true,
    });
    const readerUrl = new URL(w.world.databaseUrl);
    readerUrl.username = FILE_READER_LOGIN;
    const readerPool = new pg.Pool({
      connectionString: readerUrl.href,
      max: 2,
    });
    const reader = fileTextWorker(readerPool);
    try {
      const find = async (
        q: string,
        actor: string = w.ana.actor,
        company: string = COMPANY,
        again = 3,
      ): Promise<{
        body: string;
        rows: string[][];
        more: boolean;
        /** FILE-SEARCH-3: what the page says it did not look into. */
        missed: string;
      }> => {
        const response = await fetch(
          `${app.baseUrl}/?${new URLSearchParams({ surface: LIST, [scope]: company, q }).toString()}`,
          {
            headers: { cookie: `northstar-demo-actor=${actor}` },
            redirect: 'manual',
          },
        );
        const body = await response.text();
        assert.equal(response.status, 200, `${q}: ${String(response.status)}`);
        // On a busy machine the page says that a part was not read in time: then
        // nothing found proves nothing, so it is asked again.
        if (/<p[^>]*data-list-unread/u.test(body)) {
          t.diagnostic(`${q}: a part was not read in time`);
          assert.ok(again > 0, `${q}: could not be read`);
          return find(q, actor, company, again - 1);
        }
        return {
          body: plain(body).replaceAll(q, 'X'),
          more: /<p[^>]*data-list-more/u.test(body),
          missed:
            /<p[^>]*data-list-untold[^>]*>([^<]*)<\/p>/u.exec(body)?.[1] ?? '',
          rows: [
            ...body.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu),
          ]
            .map(([, row]) =>
              [
                ...row!.matchAll(
                  /<td data-column-label="[^"]+"[^>]*>([\s\S]*?)<\/td>/gu,
                ),
              ].map(([, cell]) => plain(cell!)),
            )
            // The type's own values, and what nearly fits, others prove.
            .filter(([, , where]) => /\.(?:pdf|png)\b/u.test(where ?? '')),
        };
      };
      const start = await fetch(
        `${app.baseUrl}/?${new URLSearchParams({
          surface: `${NS}:surface.${MACHINE}_list`,
          [`${NS}:parameter.${MACHINE}_list_legal_entity_scope`]: COMPANY,
        }).toString()}`,
        { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } },
      );
      const scope = [
        .../<form class="shell-search"[\s\S]*?<\/form>/u
          .exec(await start.text())![0]
          .matchAll(/name="([^"]+)" value/gu),
      ]
        .map(([, name]) => name!)
        .find((name) => name.startsWith(`${NS}:parameter.`))!;
      const documents = app.runtime.documents!;
      const target = (
        local: string,
        recordId: string,
        companyId: string = COMPANY,
      ) =>
        ({
          surfaceId: `${NS}:surface.${local}_detail`,
          recordId,
          companyId,
        }) as DocumentTarget;
      const as = <T>(work: Parameters<typeof app.runtime.entry.run<T>>[1]) =>
        app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } },
          work,
        );
      const add = (
        at: DocumentTarget,
        fileName: string,
        bytes: Buffer,
        contentType = 'application/pdf',
      ) => {
        const limit = documentDeadline();
        return as((view) =>
          documents.upload(
            view,
            at,
            {
              retryKey: randomUUID(),
              fieldId: null,
              categoryId: null,
              fileName,
              contentType,
            },
            () => Promise.resolve(bytes),
            limit.signal,
            limit,
          ),
        );
      };
      /** The list of a record's files, as its page asks for it. */
      const beside = async (
        actor: string,
        local: string,
        recordId: string,
        companyId: string | null = COMPANY,
      ) => {
        const response = await fetch(
          `${app.baseUrl}/documents?${new URLSearchParams({
            surface: `${NS}:surface.${local}_detail`,
            record: recordId,
            ...(companyId && { company: companyId }),
            mode: 'list',
          }).toString()}`,
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
        );
        const files = (await response.json()) as {
          fileName: string;
          notSearched?: string;
        }[];
        return {
          status: response.status,
          off: response.headers.get('x-files-unread'),
          notes: response.ok
            ? Object.fromEntries(
                files.flatMap(({ fileName, notSearched }) =>
                  notSearched === undefined ? [] : [[fileName, notSearched]],
                ),
              )
            : null,
        };
      };
      const readAll = async () => {
        while (await reader.next());
      };

      const kiln = await w.made(MACHINE, { name: 'Harrow kiln' });
      const press = await w.made(MACHINE, { name: 'Tamber press' });
      const far = await w.made(MACHINE, { name: 'Far' }, {}, w.ana, w.companyB);
      const visit = await w.made(VISIT, { name: 'Morning round' });

      await t.test(
        'saved first, read after: then the code gives record, file, page and words',
        async () => {
          await add(
            target(MACHINE, kiln),
            'kiln manual.pdf',
            manual(
              'Before you begin',
              'Error code E47: burner blocked, clean the QV-1204 nozzle',
            ),
          );
          assert.deepEqual(
            (await find('E47')).rows,
            [],
            'saving a file read it',
          );
          // Nothing reads files yet: said once, and beside no file.
          assert.equal((await find('E47')).missed, NO_FILE_READ);
          assert.deepEqual(await beside(w.ana.actor, MACHINE, kiln), {
            status: 200,
            ...{ off: '1', notes: {} },
          });
          await readAll();
          assert.equal((await find('E47')).missed, '');
          assert.equal((await beside(w.ana.actor, MACHINE, kiln)).off, null);
          const hit = [
            'Harrow kiln',
            'Machines',
            'kiln manual.pdf, page 2: Error code E47: burner blocked, clean the QV-1204 nozzle',
            'Has it in it',
          ];
          for (const asked of [
            'E47',
            'e-47',
            'qv1204',
            'burner nozzle',
            'fault E47',
          ])
            assert.deepEqual((await find(asked)).rows, [hit], asked);
          for (const asked of ['E4', 'E470', 'QV-120', 'burner motor'])
            assert.deepEqual((await find(asked)).rows, [], asked);
        },
      );
      await t.test(
        'the assistant names the record, the file and the page',
        async () => {
          const ask = async (
            words: Record<string, string>,
            actor = w.ana.actor,
          ) =>
            JSON.stringify(
              (
                await assistantReads(
                  app.runtime,
                  actor,
                  COMPANY,
                  FIND_SOURCE,
                  words,
                )
              ).content,
            ).replaceAll('\\', '');
          const said = await ask({ text: 'E47' });
          assert.match(said, /Harrow kiln/u, said);
          assert.match(said, /kiln manual\.pdf, page 2: Error code E47/u, said);
          assert.ok(
            said.includes(kiln),
            'the record cannot be opened from the answer',
          );
          assert.match(await ask({}), /the words to look for/u);
          assert.match(await ask({ text: 'E47', by: 'x' }), /nothing else/u);
          assert.match(await ask({ text: 'QZXJ-90' }), /nothing-there/u);
        },
      );

      await t.test(
        'one content on two records: both; the same content is read once',
        async () => {
          const same = manual('Winch W-88 rated load');
          await add(target(MACHINE, press), 'winch.pdf', same);
          await add(target(VISIT, visit), 'seen.pdf', same);
          await readAll();
          assert.deepEqual(
            (await find('W-88')).rows
              .map(([name, type]) => [name, type])
              .sort(),
            [
              ['Morning round', 'Visits'],
              ['Tamber press', 'Machines'],
            ],
          );
        },
      );

      await t.test(
        'another company finds nothing of it, and the first nothing of the other',
        async () => {
          await add(
            target(MACHINE, far, w.companyB),
            'far.pdf',
            manual('Gauge ZK-31'),
          );
          await readAll();
          assert.equal(
            (await find('ZK-31', w.ana.actor, w.companyB)).rows.length,
            1,
          );
          const [there, never] = [await find('ZK-31'), await find('ZK-32')];
          assert.deepEqual(there.rows, []);
          assert.equal(
            there.body,
            never.body,
            'another company’s file leaves a hint',
          );
        },
      );

      await t.test(
        'BATCH-303: where the host keeps it closed the assistant is told so, in words, and nothing else',
        async () => {
          const ask = (findAnything: boolean) =>
            assistantReads(
              app.runtime,
              w.ana.actor,
              COMPANY,
              FIND_SOURCE,
              { text: 'E47' },
              { findAnything },
            );
          assert.match(JSON.stringify(await ask(true)), /manual\.pdf/u);
          const shut = JSON.stringify(await ask(false));
          assert.match(
            shut,
            /is not open to the assistant here\. Tell the person to type the words into that list/u,
            'BATCH-303 a closed search answered',
          );
          assert.doesNotMatch(shut, /manual\.pdf|burner|Kiln/u);
        },
      );

      await t.test(
        'who may see the record and not open its files learns nothing',
        async () => {
          for (const right of ['permission.download', 'permission.view']) {
            await w.holdsOnly(w.ben, {
              key: 'clerk',
              may: (id) => id !== `northstar.documents:${right}`,
            });
            const [there, never] = [
              await find('E47', w.ben.actor),
              await find('QZ-99', w.ben.actor),
            ];
            assert.deepEqual(there.rows, [], `without ${right} a file is told`);
            assert.equal(there.body, never.body, 'a closed file leaves a hint');
            const asked = await assistantReads(
              app.runtime,
              w.ben.actor,
              COMPANY,
              FIND_SOURCE,
              { text: 'E47' },
            );
            assert.doesNotMatch(
              JSON.stringify(asked.content),
              /manual\.pdf|burner/u,
              'the assistant tells of a closed file',
            );
          }
          await w.holdsOnly(w.ben, { key: 'clerk', may: () => true });
          assert.equal((await find('E47', w.ben.actor)).rows.length, 1);
        },
      );

      await t.test(
        'a type a person may not open; and of their own records only theirs',
        async () => {
          await w.holdsOnly(w.ben, {
            key: 'clerk',
            may: (id) => !id.includes(`permission.${VISIT}`),
          });
          assert.deepEqual(
            (await find('W-88', w.ben.actor)).rows.map(([name]) => name),
            ['Tamber press'],
          );
          const job = await w.made(
            JOB,
            { name: 'Not for Ben', value: '10' },
            { machine: kiln },
          );
          await add(target(JOB, job), 'job.pdf', manual('Seal VQXJ-19'));
          await readAll();
          assert.equal((await find('VQXJ-19')).rows.length, 1);
          await w.holdsOnly(w.ben, { key: 'technician', may: () => true });
          const [there, never] = [
            await find('VQXJ-19', w.ben.actor),
            await find('VQXJ-77', w.ben.actor),
          ];
          assert.deepEqual(
            there.rows,
            [],
            'a file on somebody else’s record is told',
          );
          assert.equal(there.body, never.body);
        },
      );

      await t.test(
        'of a type with only their own records it is never said that there is more',
        async () => {
          const word = 'KVXJ-4417';
          const others = await w.made(
            JOB,
            { name: 'Of others', value: '10' },
            { machine: kiln },
          );
          const mine = await w.made(
            JOB,
            { name: 'Own job', value: '10' },
            { machine: kiln, technician: w.ben.worker },
          );
          await add(target(JOB, mine), 'own.pdf', manual(`Own ${word}`));
          await add(target(JOB, others), 'many.pdf', manual(`Many ${word}`));
          await readAll();
          // The same file 120 times more on the other job, each newer than Ben's own.
          const many = async (statement: string) => {
            const client = await admin.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                'SET LOCAL session_replication_role = replica',
              );
              await client.query(statement);
              await client.query('COMMIT');
            } finally {
              client.release();
            }
          };
          const { rows: columns } = await admin.query<{ name: string }>(
            `SELECT quote_ident(attname) AS name FROM pg_attribute
            WHERE attrelid = 'platform.document_versions'::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`,
          );
          const names = columns.map(({ name }) => name);
          const values = names.map((name) =>
            ['link_id', 'version_id', 'upload_id'].includes(name)
              ? 'gen_random_uuid()'
              : name === 'created_at'
                ? "created_at + interval '1 second'"
                : name === 'file_name'
                  ? "'copy.pdf'"
                  : name,
          );
          await many(
            `INSERT INTO platform.document_versions (${names.join(',')})
           SELECT ${values.join(',')} FROM platform.document_versions, generate_series(1,120) WHERE file_name = 'many.pdf'`,
          );
          try {
            await w.holdsOnly(w.ben, { key: 'technician', may: () => true });
            const seen = await find(word, w.ben.actor);
            assert.deepEqual(
              seen.rows.map(([name]) => name),
              ['Own job'],
              'their own older file is lost behind those of others',
            );
            assert.equal(
              seen.more,
              false,
              'more is said of files on records of others',
            );
            assert.equal(
              (await find(word)).more,
              true,
              'who sees all is not told that there is more',
            );
          } finally {
            await many(
              `DELETE FROM platform.document_versions WHERE file_name = 'copy.pdf'`,
            );
          }
        },
      );

      await t.test(
        'a paper made here is not read: it may show what the reader may not see',
        async () => {
          const waits = `SELECT count(*)::int AS n FROM platform.file_text_reads r JOIN platform.document_versions v
         USING (tenant_id, environment_id, owner_scope, digest) WHERE v.generated_source IS NOT NULL`;
          assert.equal((await admin.query<{ n: number }>(waits)).rows[0]!.n, 0);
          // Also where a person added the very bytes of it: only their file is told.
          const client = await admin.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            await client.query(
              'ALTER TABLE platform.document_versions DROP CONSTRAINT generated_document_source_shape',
            );
            await client.query(
              `UPDATE platform.document_versions SET generated_source = '{}' WHERE file_name = 'winch.pdf'`,
            );
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`,
              [w.tenant, w.environment, w.ana.principal],
            );
            const { rows } = await client.query<{ file_name: string }>(
              'SELECT file_name FROM platform.file_text_find($1,$2,$3,$4,10)',
              [
                COMPANY,
                [`${NS}:entity.${MACHINE}`, `${NS}:entity.${VISIT}`],
                'w88',
                [],
              ],
            );
            assert.deepEqual(
              rows,
              [{ file_name: 'seen.pdf' }],
              'a paper made here is told by its words',
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        },
      );

      await t.test(
        'a photo is kept as not read, and a file that is taken off is not found',
        async () => {
          await add(target(MACHINE, press), 'plate.png', PIXEL, 'image/png');
          await readAll();
          const { rows } = await admin.query<{ unseen_pages: number[] }>(
            `SELECT r.unseen_pages FROM platform.file_text_reads r JOIN platform.document_blobs b
           USING (tenant_id, environment_id, owner_scope, digest) WHERE b.content_type = 'image/png'`,
          );
          assert.deepEqual(rows, [{ unseen_pages: [1] }]);
          const off = `INSERT INTO platform.document_link_events
          (tenant_id, environment_id, link_id, event_no, taken_off, reason, actor_id, record_revision, release_id)
        SELECT tenant_id, environment_id, link_id, 1, true, 'wrong machine', actor_id, record_revision, release_id
          FROM platform.document_versions WHERE file_name = 'winch.pdf'`;
          await admin.query(off);
          assert.deepEqual(
            (await find('W-88')).rows.map(([name]) => name),
            ['Morning round'],
            'a file that was taken off is still found',
          );
        },
      );

      // The program itself is tried in test/integration/file-pictures.test.ts.
      await t.test(
        'the words on a photo and a scan: found, marked less sure, and only by who may open the file',
        async () => {
          const line = async () =>
            (
              await admin.query<{
                name: string;
                left: number[];
                unseen: number[];
                why: string | null;
              }>(
                `SELECT DISTINCT v.file_name AS name, r.pictures_left AS left, r.unseen_pages AS unseen, r.pictures_why AS why
                   FROM platform.file_text_reads r JOIN platform.document_versions v USING (tenant_id, environment_id, owner_scope, digest)
                  WHERE r.pictures_why IS NOT NULL ORDER BY 1`,
              )
            ).rows;
          // Four pages that show a picture and say nothing.
          const scan = await PDFDocument.create();
          const picture = await scan.embedPng(PIXEL);
          for (let i = 0; i < 4; i += 1)
            scan
              .addPage([600, 800])
              .drawImage(picture, { width: 600, height: 800 });
          await add(
            target(MACHINE, kiln),
            'scan.pdf',
            Buffer.from(await scan.save({ useObjectStreams: false })),
          );
          await readAll();
          const waits = (name: string, pages: number[], why: string) => ({
            ...{ name, left: pages, unseen: pages, why },
          });
          assert.deepEqual(await line(), [
            waits('plate.png', [1], 'waiting'),
            waits('scan.pdf', [1, 2, 3, 4], 'waiting'),
          ]);
          await noPictureProgram(readerPool);
          assert.deepEqual(
            await line(),
            [
              waits('plate.png', [1], 'noProgram'),
              waits('scan.pdf', [1, 2, 3, 4], 'noProgram'),
            ],
            'a server without the program does not say so',
          );
          // When the reader asks for it a photo goes before every scan.
          const { rows: first } = await readerPool.query<{ pages: number[] }>(
            'SELECT pages FROM platform.file_pictures_take(true)',
          );
          await admin.query(
            'UPDATE platform.file_text_reads SET ticket = NULL, taken_until = NULL, pictures_tries = 0 WHERE ticket IS NOT NULL',
          );
          const seen: number[][] = [];
          const said = (
            page: number,
            text: string,
            answer: Partial<PicturesRead> = {},
          ) => ({
            ...{ looked: [page], read: [page], why: null },
            pieces: [
              {
                place: { page, sheet: null, heading: null, line: null },
                // Whatever a reader claims, a picture is never sure.
                ...{ text, sure: true },
              },
            ],
            ...answer,
          });
          const turn = filePictures(readerPool, (bytes, pages) => {
            seen.push([...pages]);
            if (bytes.subarray(0, 4).toString() !== '%PDF')
              return Promise.resolve(said(1, 'Type HK-2200 Serial 48-10736'));
            return Promise.resolve(
              pages[0] === 1
                ? said(1, 'Fault F-118 fan motor', {
                    looked: [1, 2],
                    why: 'noWords',
                  })
                : { looked: [3, 4], read: [], pieces: [], why: 'unsupported' },
            );
          });
          while (await turn());
          // The first turn of the scan came before the photo, which was older.
          assert.deepEqual(
            seen,
            [[1, 2, 3, 4], [3, 4], [1]],
            'a photo was read before a scan',
          );
          assert.deepEqual(first, [{ pages: [1] }]);
          assert.deepEqual(
            (await find('F-118')).rows,
            [
              [
                'Harrow kiln',
                'Machines',
                'scan.pdf, page 1 (read from a picture, less sure): Fault F-118 fan motor',
                'Has it in it',
              ],
            ],
            'a picture is told as sure',
          );
          assert.deepEqual(await line(), [
            {
              ...{ name: 'scan.pdf', left: [], unseen: [2, 3, 4] },
              why: 'unsupported',
            },
          ]);
          assert.deepEqual((await find('48-10736')).rows, [
            [
              'Tamber press',
              'Machines',
              'plate.png, page 1 (read from a picture, less sure): Type HK-2200 Serial 48-10736',
              'Has it in it',
            ],
          ]);
          assert.match(
            JSON.stringify(
              (
                await assistantReads(
                  app.runtime,
                  w.ana.actor,
                  COMPANY,
                  FIND_SOURCE,
                  { text: 'HK-2200' },
                )
              ).content,
            ),
            /plate\.png, page 1 \(read from a picture, less sure\)/u,
            'the assistant does not say that it is less sure',
          );
          await w.holdsOnly(w.ben, {
            key: 'clerk',
            may: (id) => id !== 'northstar.documents:permission.download',
          });
          const [there, never] = [
            await find('HK-2200', w.ben.actor),
            await find('QZ-98', w.ben.actor),
          ];
          assert.deepEqual(there.rows, [], 'a closed photo is told');
          assert.equal(there.body, never.body);
          await w.holdsOnly(w.ben, { key: 'clerk', may: () => true });
          assert.deepEqual(
            (await find('HK-2200', w.ana.actor, w.companyB)).rows,
            [],
            'a photo of another company is told',
          );
        },
      );

      await t.test(
        'pictures: a fault of the server is not held against the file, a reader that dies three times is, and nobody hands in what was not asked',
        async () => {
          const over = () =>
            admin.query(
              `UPDATE platform.file_text_reads SET taken_until = now() - interval '1 second' WHERE ticket IS NOT NULL`,
            );
          await add(
            target(MACHINE, press),
            'second.jpg',
            readFileSync('test/fixtures/file-pictures/type-plate.jpg'),
            'image/jpeg',
          );
          await readAll();
          const ill = filePictures(readerPool, () =>
            Promise.reject(new Error('no room')),
          );
          for (let i = 0; i < 4; i += 1) {
            await assert.rejects(
              ill(),
              /no room/u,
              'a good picture was given up',
            );
            await over();
          }
          const take = () =>
            readerPool.query<{ ticket: string }>(
              'SELECT * FROM platform.file_pictures_take(false)',
            );
          const [one, two] = await Promise.all([take(), take()]);
          assert.equal(
            one.rows.length + two.rows.length,
            1,
            'a good picture was given up',
          );
          const { ticket } = [...one.rows, ...two.rows][0]!;
          const keep = (looked: number[]) =>
            readerPool.query<{ ok: boolean }>(
              'SELECT platform.file_pictures_keep($1,$2) AS ok',
              [ticket, JSON.stringify({ looked, read: looked, pieces: [] })],
            );
          for (const odd of [[2], [1, 2], []])
            await assert.rejects(keep(odd), /not asked for/u);
          await over();
          assert.equal((await keep([1])).rows[0]!.ok, false);
          for (const left of [1, 1, 0]) {
            assert.equal((await take()).rows.length, left);
            await over();
          }
          const { rows } = await admin.query(
            `SELECT pictures_left AS left, unseen_pages AS unseen FROM platform.file_text_reads WHERE pictures_why = 'failed'`,
          );
          assert.deepEqual(rows, [{ left: [], unseen: [1] }]);
        },
      );

      await t.test(
        'FILE-SEARCH-3: which files were not searched, and why: beside the file, under the answer and from the assistant',
        async () => {
          const none = 'QZXJ-91';
          const missed = async (actor = w.ana.actor, company?: string) =>
            (await find(none, actor, company)).missed;
          const two =
            '2 files on records you may open could not be read, or not all of them.';
          assert.equal(await missed(), two);
          // Also where something was found.
          assert.equal((await find('E47')).missed, two);
          assert.match((await find(none)).body, /Nothing found in what was/u);
          const told = await assistantReads(
            app.runtime,
            w.ana.actor,
            COMPANY,
            FIND_SOURCE,
            { text: none },
          );
          assert.ok(JSON.stringify(told.content).includes(two), 'assistant');
          assert.equal(await missed(w.ana.actor, w.companyB), '');
          const notes = async () => ({
            ...(await beside(w.ana.actor, MACHINE, kiln)).notes,
            ...(await beside(w.ana.actor, MACHINE, press)).notes,
          });
          const scan =
            'Not all of it is searched: no words could be read on pages 2 to 4.';
          const photo = 'Not searched: the picture could not be read.';
          assert.deepEqual(await notes(), {
            'scan.pdf': scan,
            'second.jpg': photo,
          });
          const become = (name: string, change: string) =>
            admin.query(
              `UPDATE platform.file_text_reads r SET ${change} FROM platform.document_versions v
                WHERE (v.tenant_id, v.environment_id, v.owner_scope, v.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest)
                  AND v.file_name = '${name}'`,
            );
          await become('second.jpg', `pictures_why = 'noWords'`);
          assert.deepEqual(
            [await missed(), await notes()],
            [
              '1 file on a record you may open could not be read, or not all of it.',
              { 'scan.pdf': scan },
            ],
            'a photo without words is told as a fault',
          );
          await become('second.jpg', `pictures_why = 'noProgram'`);
          await become('scan.pdf', `pictures_why = 'waiting'`);
          assert.equal(
            await missed(),
            '1 file on a record you may open is not read yet: search again later. ' +
              '1 file on a record you may open has pictures whose words cannot be read here. Whoever runs this system can add that.',
          );
          assert.deepEqual(await notes(), {
            'scan.pdf':
              'Not all of it is searched yet: the words in the pictures on pages 2 to 4 are still to be read.',
            'second.jpg':
              'Not searched: words in pictures cannot be read here. Whoever runs this system can add that.',
          });
          await become('second.jpg', `pictures_why = 'failed'`);
          await become(
            'scan.pdf',
            `pictures_why = 'unsupported', why = 'encrypted'`,
          );
          assert.equal(await missed(), two);
          assert.equal(
            (await notes())['scan.pdf'],
            'Not searched: it is locked with a password.',
          );
          await become('scan.pdf', 'why = NULL');
          // The count fails: the words that were found are told all the same.
          await admin.query(
            'ALTER FUNCTION platform.file_missed(uuid,text[],text[]) RENAME TO file_missed_away',
          );
          try {
            const found = await find('E47');
            assert.equal(found.rows.length, 1, 'a failed count lost the words');
            assert.equal(found.missed, MISSED_UNKNOWN);
          } finally {
            await admin.query(
              'ALTER FUNCTION platform.file_missed_away(uuid,text[],text[]) RENAME TO file_missed',
            );
          }
          assert.equal(await missed(), two);
        },
      );

      await t.test(
        'FILE-SEARCH-3: who may not open the files learns nothing of them, not even a number',
        async (caseTest) => {
          // Pending reads belong to this case even if a count is wrong.
          caseTest.after(readAll);
          for (const right of ['permission.download', 'permission.view']) {
            await w.holdsOnly(w.ben, {
              key: 'clerk',
              may: (id) => id !== `northstar.documents:${right}`,
            });
            assert.equal(
              (await find('QZXJ-91', w.ben.actor)).missed,
              '',
              `without ${right} a number is told`,
            );
            assert.deepEqual(
              (await beside(w.ben.actor, MACHINE, kiln)).notes ?? {},
              {},
              `without ${right} it is said beside the file`,
            );
          }
          // Of a type they may not see, and of a type of which only theirs.
          await w.holdsOnly(w.ben, {
            key: 'clerk',
            may: (id) => !id.includes(`permission.${MACHINE}`),
          });
          assert.equal((await find('QZXJ-91', w.ben.actor)).missed, '');
          await w.holdsOnly(w.ben, { key: 'technician', may: () => true });
          const before = (await find('QZXJ-91', w.ben.actor)).missed;
          const job = (name: string, technician?: string) =>
            w.made(
              JOB,
              { name, value: '10' },
              { machine: kiln, ...(technician && { technician }) },
            );
          const theirs = await job('Unread of others');
          await add(target(JOB, theirs), 'theirs.pdf', manual('Never told'));
          assert.equal(
            (await find('QZXJ-91', w.ben.actor)).missed,
            before,
            'a file on somebody else’s record is counted',
          );
          const mine = await job('Unread of Ben', w.ben.worker);
          await add(target(JOB, mine), 'mine.pdf', manual('Told to Ben'));
          const one =
            '1 file on a record you may open is not read yet: search again later.';
          assert.equal(
            (await find('QZXJ-91', w.ben.actor)).missed,
            `${before} ${one}`,
          );
          assert.deepEqual((await beside(w.ben.actor, JOB, mine)).notes, {
            'mine.pdf': 'Not searched yet: its words are still to be read.',
          });
          assert.match(
            (await find('QZXJ-91')).missed,
            /2 files on records you may open are not read yet/u,
          );
          // An archived record is not searched, so its files are not missed.
          const gone = await w.act(w.ana, JOB, 'archive', theirs);
          assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
          assert.ok(
            (await find('QZXJ-91')).missed.endsWith(one),
            'a file on an archived record is counted',
          );
          await admin.query(
            `INSERT INTO platform.document_link_events
               (tenant_id, environment_id, link_id, event_no, taken_off, reason, actor_id, record_revision, release_id)
             SELECT tenant_id, environment_id, link_id, 1, true, 'wrong job', actor_id, record_revision, release_id
               FROM platform.document_versions WHERE file_name = 'mine.pdf'`,
          );
          assert.equal(
            (await find('QZXJ-91', w.ben.actor)).missed,
            before,
            'a file that was taken off is counted',
          );
        },
      );

      await t.test(
        'FILE-SEARCH-3: on a shared record the right to open in one company alone is none',
        async (caseTest) => {
          caseTest.after(async () => {
            // A missed picture on the shared handbook must not follow
            // somebody else's search into the next case.
            await admin.query(
              `UPDATE platform.file_text_reads SET pictures_left = '{}', pictures_why = 'noWords' WHERE owner_scope = 'shared' AND pictures_why = 'waiting'`,
            );
          });
          const handbook = randomUUID();
          const made = await w.invokeAs(w.ana, 'custom_handbooks_create', {
            recordId: handbook,
            values: { [`${NS}:field.custom_handbooks_name`]: 'Yard rules' },
            relations: {},
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          const shared = {
            surfaceId: `${NS}:surface.custom_handbooks_detail`,
            recordId: handbook,
            companyId: null,
          } as DocumentTarget;
          await add(shared, 'shared.pdf', manual('Badge SHXJ-71'));
          await add(shared, 'shared.png', PIXEL, 'image/png');
          await readAll();
          const three =
            '2 files on records you may open could not be read, or not all of them. 1 file on a record you may open is not read yet: search again later.';
          const seen = await find('SHXJ-71');
          assert.equal(seen.rows.length, 1);
          assert.equal(seen.missed, three);
          await w.holdsOnly(
            w.ben,
            {
              key: 'clerk',
              may: (id) => id !== 'northstar.documents:permission.download',
            },
            { key: 'helper', may: () => true, in: COMPANY },
          );
          const [there, never] = [
            await find('SHXJ-71', w.ben.actor),
            await find('SHXJ-72', w.ben.actor),
          ];
          assert.deepEqual(there.rows, [], 'a file on a shared record is told');
          assert.equal(there.body, never.body);
          assert.equal(
            there.missed,
            '2 files on records you may open could not be read, or not all of them.',
            'a file on a shared record is counted',
          );
          assert.deepEqual(
            (await beside(w.ben.actor, 'custom_handbooks', handbook, null))
              .notes,
            {},
          );
          await w.holdsOnly(w.ben, { key: 'clerk', may: () => true });
          assert.equal((await find('SHXJ-71', w.ben.actor)).missed, three);
        },
      );

      await t.test(
        'the reader can take, read and hand in, and nothing else',
        async () => {
          for (const statement of [
            'SELECT * FROM platform.file_texts',
            'SELECT * FROM platform.document_blobs',
            `SELECT * FROM platform.file_text_find('${COMPANY}', '{}', 'e47', '{}', 1)`,
          ])
            await assert.rejects(
              readerPool.query(statement),
              /permission denied/u,
              statement,
            );
          assert.deepEqual(
            (
              await readerPool.query<{ b: null }>(
                'SELECT platform.file_text_bytes($1,0) AS b',
                [randomUUID()],
              )
            ).rows,
            [{ b: null }],
          );
          const { rows } = await admin.query<{
            grantee: string;
            routine_name: string;
          }>(
            `SELECT p.proname AS routine_name, r.rolname AS grantee FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace CROSS JOIN pg_roles r
          WHERE p.proname LIKE 'file\\_%' AND n.nspname IN ('platform','north_star_internal') AND NOT r.rolsuper
            AND (p.proname LIKE 'file\\_pictures\\_%' OR p.proname LIKE 'file\\_missed%' OR p.proname IN ('file_text_take','file_text_back','file_text_fields','file_text_opens','file_text_askers','file_text_open_to','file_text_bytes','file_text_keep','file_text_find','file_text_wanted'))
            AND r.rolname LIKE 'north%' AND has_function_privilege(r.oid, p.oid, 'EXECUTE') ORDER BY 2, 1`,
          );
          assert.deepEqual(
            rows.map((row) => `${row.grantee} ${row.routine_name}`),
            [
              'north_star_file_reader file_pictures_back',
              'north_star_file_reader file_pictures_keep',
              'north_star_file_reader file_pictures_no_program',
              'north_star_file_reader file_pictures_take',
              'north_star_file_reader file_text_back',
              'north_star_file_reader file_text_bytes',
              'north_star_file_reader file_text_keep',
              'north_star_file_reader file_text_take',
              'north_star_runtime file_missed',
              'north_star_runtime file_missed_on',
              'north_star_runtime file_text_find',
            ],
          );
        },
      );
      await t.test(
        'an AI employee tells only what the person who asks may open too',
        async (caseTest) => {
          caseTest.after(async () => {
            await w.holdsOnly(w.ben, { key: 'clerk', may: () => true });
            await readAll();
          });
          const as = (actor: string) => ({
            headers: { cookie: `northstar-demo-actor=${actor}` },
          });
          const ai = app.runtime.aiEmployees;
          const rae = await ai.create(as(w.ana.actor), 'Rae');
          await ai.assignRole(
            as(w.ana.actor),
            rae,
            'local-demo-full-release',
            null,
          );
          const told = async () => {
            const employee = await ai.open(as(w.ben.actor), rae, COMPANY);
            try {
              const { content } = await assistantReads(
                { ...app.runtime, entry: employee.entry },
                w.ben.actor,
                COMPANY,
                FIND_SOURCE,
                { text: 'E47' },
              );
              return JSON.stringify(content);
            } finally {
              await employee.end();
            }
          };
          for (const right of ['permission.download', 'permission.view']) {
            await w.holdsOnly(w.ben, {
              key: 'clerk',
              may: (id) => id !== `northstar.documents:${right}`,
            });
            const said = await told();
            assert.match(
              said,
              /nothing-there/u,
              'an AI employee tells of a file its person may not open',
            );
            assert.doesNotMatch(said, /manual\.pdf|burner|Harrow/u);
            assert.doesNotMatch(
              said,
              /could not be read/u,
              'an AI employee counts files its person may not open',
            );
          }
          await w.holdsOnly(w.ben, { key: 'clerk', may: () => true });
          const open = await told();
          assert.match(open, /kiln manual\.pdf, page 2/u);
          assert.match(open, /2 files on records you may open could not be/u);
          // Of a type of which its person sees only their own records.
          await w.holdsOnly(w.ben, { key: 'technician', may: () => true });
          const job = await w.made(
            JOB,
            { name: 'Asked for Ben', value: '10' },
            { machine: kiln },
          );
          await add(target(JOB, job), 'asked.pdf', manual('Not of Ben'));
          assert.match((await find('E47')).missed, /is not read yet/u);
          const own = await told();
          assert.match(own, /2 files on records you may open could not be/u);
          assert.doesNotMatch(
            own,
            /not read yet/u,
            'an AI employee counts a file on a record its person may not see',
          );
        },
      );

      await t.test(
        'the search asks little for it: once for the words, and rights only where they are',
        async () => {
          const count = async (q: string) => {
            // The first asking fills what is kept between requests.
            await work(q);
            return (await work(q)).transactions;
          };
          const work = async (q: string) => {
            const response = await fetch(
              `${app.baseUrl}/?${new URLSearchParams({ surface: LIST, [scope]: COMPANY, q }).toString()}`,
              { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } },
            );
            await response.text();
            return parseServerTiming(response.headers.get('server-timing'))!;
          };
          const nothing = await count('QZXJ-90');
          // A word that a list finds too, so that both ways ask the same of it.
          await add(target(VISIT, visit), 'round.pdf', manual('Tamber wheel'));
          await readAll();
          const hit = await count('Tamber');
          const off = registerFindPlace(filesPlace);
          off();
          let without: number;
          let named: number;
          try {
            without = await count('QZXJ-90');
            named = await count('Tamber');
          } finally {
            registerFindPlace(filesPlace);
          }
          const { rows } = await admin.query<{ n: number }>(
            `SELECT count(DISTINCT q #>> '{sourceEntity,targetId}')::int AS n
             FROM platform.document_app($1,$2) app, jsonb_array_elements(app->'queries') q`,
            [w.tenant, w.environment],
          );
          const client = await admin.connect();
          let each: number;
          let missed: number;
          let bytes: number;
          try {
            await client.query('BEGIN');
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                      set_config('north_star.principal_id',$3,true)`,
              [w.tenant, w.environment, w.ana.principal],
            );
            const ask = () =>
              client.query(
                'SELECT north_star_internal.file_text_fields($1,$2,$3)',
                [COMPANY, `${NS}:entity.${MACHINE}`, w.ana.principal],
              );
            await ask();
            const start = performance.now();
            for (let i = 0; i < 20; i += 1) await ask();
            each = (performance.now() - start) / 20;
            const from = performance.now();
            for (let i = 0; i < 5; i += 1)
              await client.query(
                'SELECT * FROM platform.file_missed($1,$2,$3)',
                [
                  COMPANY,
                  [`${NS}:entity.${MACHINE}`, `${NS}:entity.${VISIT}`],
                  [],
                ],
              );
            missed = (performance.now() - from) / 5;
            bytes = (
              await client.query<{ n: number }>(
                'SELECT length(platform.document_app($1,$2)::text) AS n',
                [w.tenant, w.environment],
              )
            ).rows[0]!.n;
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
          t.diagnostic(
            `types ${String(rows[0]!.n)}, design ${String(bytes)} letters; transactions: no file ${String(without)} and ${String(nothing)}, one file ${String(named)} and ${String(hit)}; rights of one type ${each.toFixed(1)} ms; what was not read ${missed.toFixed(1)} ms`,
          );
          assert.ok(
            nothing - without <= 2,
            `${String(nothing - without)} transactions more for a word in no file`,
          );
          assert.ok(
            hit - named <= 8,
            `${String(hit - named)} transactions more for one file`,
          );
        },
      );

      await t.test(
        'a fault of the server is not held against the file',
        async () => {
          await add(target(MACHINE, press), 'later.pdf', manual('Later JJ-55'));
          const ill = fileTextWorker(readerPool, () =>
            Promise.reject(new Error('no room')),
          );
          for (let i = 0; i < 4; i += 1) {
            await assert.rejects(ill.next(), /no room/u);
            await admin.query(
              `UPDATE platform.file_text_reads SET taken_until = now() - interval '1 second' WHERE ticket IS NOT NULL`,
            );
          }
          await readAll();
          assert.equal(
            (await find('JJ-55')).rows.length,
            1,
            'a good file was given up',
          );
        },
      );

      await t.test(
        'two readers never take one file; one that dies three times is left alone',
        async () => {
          await add(
            target(MACHINE, press),
            'bad.pdf',
            manual('Never read BB-1'),
          );
          const take = () =>
            readerPool.query<{ ticket: string }>(
              'SELECT * FROM platform.file_text_take(1)',
            );
          const [one, two] = await Promise.all([take(), take()]);
          assert.equal(one.rows.length + two.rows.length, 1);
          const old = [...one.rows, ...two.rows][0]!.ticket;
          const over = () =>
            admin.query(
              `UPDATE platform.file_text_reads SET taken_until = now() - interval '1 second' WHERE ticket IS NOT NULL`,
            );
          await over();
          const { rows: late } = await readerPool.query<{ ok: boolean }>(
            `SELECT platform.file_text_keep($1, 1, '{}') AS ok`,
            [old],
          );
          assert.equal(
            late[0]!.ok,
            false,
            'a reader whose time was over handed in',
          );
          assert.equal((await take()).rows.length, 1);
          await over();
          assert.equal((await take()).rows.length, 1);
          await over();
          assert.equal((await take()).rows.length, 0);
          const { rows } = await admin.query<{ why: string }>(
            'SELECT why FROM platform.file_text_reads WHERE why IS NOT NULL',
          );
          assert.deepEqual(rows, [{ why: 'failed' }]);
        },
      );

      await t.test(
        'a better reader reads all again, and what was found stays until then',
        async () => {
          const better = fileTextWorker(
            readerPool,
            () =>
              Promise.resolve({
                kind: 'read',
                text: {
                  format: 'pdf',
                  pieces: [
                    {
                      place: {
                        page: 1,
                        sheet: null,
                        heading: null,
                        line: null,
                      },
                      text: 'Now NN-77',
                      sure: false,
                    },
                  ],
                  gaps: { unseenPages: [], hidden: false, cut: false },
                },
              }),
            2,
          );
          assert.equal((await find('E47')).rows.length, 1);
          while (await better.next());
          assert.equal((await find('E47')).rows.length, 0);
          const { rows } = await find('NN-77');
          assert.ok(rows.length > 1);
          assert.match(
            rows[0]![2]!,
            /, page 1 \(read from a picture, less sure\): Now NN-77$/u,
          );
        },
      );

      await t.test('when the bytes of a file go, its words go', async () => {
        // Both ways: the row goes, or (as an erasing does it) only its bytes.
        for (const erase of [
          'DELETE FROM platform.document_blobs',
          'UPDATE platform.document_blobs SET bytes = NULL',
        ]) {
          const client = await admin.connect();
          try {
            const left = async () =>
              (
                await client.query<{ n: number }>(
                  'SELECT count(*)::int AS n FROM platform.file_texts',
                )
              ).rows[0]!.n;
            assert.ok((await left()) > 0);
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            if (erase.startsWith('DELETE'))
              await client.query('DELETE FROM platform.document_versions');
            await client.query('SET LOCAL session_replication_role = origin');
            // Nothing erases a file yet; what holds its bytes steps aside.
            await client.query(
              `ALTER TABLE platform.document_blobs ALTER bytes DROP NOT NULL, DISABLE TRIGGER USER,
                 ENABLE TRIGGER document_blobs_text_goes`,
            );
            await client.query(erase);
            assert.equal(
              await left(),
              0,
              'the words of an erased file are still here',
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        }
      });
    } finally {
      await readerPool.end();
      await app.close();
      await w.close();
    }
  },
);
