// postgres-suite: postgres-76 (estimate 200 s)
// FILL-FROM-FILE slice 1 (docs/design-notes/FILL-FROM-FILE.md §3, §5, §6): a file
// dropped on a form is staged as a `read` stage that belongs to no record, scanned,
// read by a scripted model (no network), and proposed into the unsaved form. Each
// subtest isolates one claim with its own failure message, so each expected-red
// control (test/evidence/FILL-FROM-FILE-1-S1.expected-red.json) kills one subtest.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { crc32, deflateSync } from 'node:zlib';

import type pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { createFormFillEndpoint } from '../../apps/web/src/form-fill.js';
import { assistantCompany } from '../../apps/web/src/surface-runtime.js';
import {
  FORM_FILL_RECOMMENDED,
  type FileReaderModel,
  type FormFillSettings,
} from '../../packages/runtime/src/file-read.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

export const FORM_FILL_TEST =
  'a file fills only the fields this person may edit, into an unsaved form, and writes no record';

const SURFACE = 'northstar.app:surface.party_form';
const OPERATION = 'northstar.app:operation.party_create';
const ENTITY = 'northstar.app:entity.party';
const BUYER = 'northstar-demo-actor=buyer';

/** A valid PNG (RGB, 2x2) whose pixels vary with `seed`, so digests differ. */
function png(seed: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(2, 4);
  header[8] = 8;
  header[9] = 2;
  const rows = Buffer.alloc(2 * (1 + 2 * 3), seed % 251);
  rows[0] = 0;
  rows[7] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The first text field key the system prompt names ("- f3: Name | text..."). */
function textKey(system: string): string {
  const line = system.split('\n').find((l) => /^- f\d+: [^|]+\| text/u.test(l));
  assert.ok(line, `no text field in the prompt:\n${system}`);
  return /^- (f\d+):/u.exec(line)![1]!;
}

test(FORM_FILL_TEST, { timeout: 1_200_000 }, async (t) => {
  await withEphemeralPostgres('form-fill', async ({ connection, pool }) => {
    const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    await pool.query(
      "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
    );
    let settings: FormFillSettings = FORM_FILL_RECOMMENDED;
    const replies: ((system: string) => string)[] = [];
    // A scripted reader (no network): each call takes the next reply the
    // subtest queued and streams it in small pieces.
    const requests: unknown[] = [];
    const readerCalls = () => requests.length;
    const model: FileReaderModel = {
      modelId: 'claude-haiku-5-5',
      read(request) {
        requests.push(request);
        const text = (replies.shift() ?? (() => '{"fields":[]}'))(
          request.system,
        );
        for (let i = 0; i < text.length; i += 16)
          request.onText?.(text.slice(i, i + 16));
        return Promise.resolve({
          text,
          stop: 'end' as const,
          usage: {
            inputTokens: 1000,
            outputTokens: 100,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          },
        });
      },
    };
    const app = await startComposedApplication({
      databaseUrl,
      tenantSlug: 'form-fill',
      port: 0,
      documentDemoScanner: true,
      fileReaderModel: () => Promise.resolve(model),
      formFillSettings: () => settings,
    });
    try {
      const T = app.runtime.identity;
      const fill = (
        base: string,
        path: string,
        init: { body?: BodyInit; headers?: Record<string, string> } = {},
      ) =>
        fetch(base + path, {
          method: 'POST',
          ...(init.body === undefined ? {} : { body: init.body }),
          headers: {
            cookie: BUYER,
            origin: base,
            'x-northstar-fill': '1',
            ...init.headers,
          },
        });
      const claim = { surface: SURFACE, operation: OPERATION, mode: 'create' };
      const stage = async (seed: number, base = app.baseUrl) => {
        const query = new URLSearchParams({
          ...claim,
          formFill: 'stage',
          fileName: `invoice-${String(seed)}.png`,
        });
        const response = await fill(base, `/?${query.toString()}`, {
          body: new Uint8Array(png(seed)),
          headers: { 'content-type': 'image/png' },
        });
        return {
          status: response.status,
          body: (await response.json()) as {
            stageId?: string;
            digest?: string;
            message?: string;
          },
        };
      };
      const start = async (
        stages: readonly string[],
        base = app.baseUrl,
        extra: Record<string, unknown> = {},
      ) => {
        const response = await fill(base, '/?formFill=start', {
          body: JSON.stringify({ ...claim, ...extra, stages }),
          headers: { 'content-type': 'application/json' },
        });
        const text = await response.text();
        return {
          status: response.status,
          events:
            response.status === 200
              ? text
                  .split('\n')
                  .filter(Boolean)
                  .map((line) => JSON.parse(line) as Record<string, unknown>)
              : [],
          text,
        };
      };
      const as = async <R>(
        principal: string,
        run: (client: pg.PoolClient) => Promise<R>,
      ): Promise<R> => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
               set_config('north_star.principal_id',$3,true)`,
            [T.tenantId, T.environmentId, principal],
          );
          await client.query('SET LOCAL ROLE north_star_runtime');
          const result = await run(client);
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      };
      const scanPolicy = async () =>
        (
          await pool.query<{ scan_policy: string }>(
            `SELECT scan_policy FROM platform.document_upload_staging
              WHERE stage_kind = 'read' AND scan_policy IS NOT NULL LIMIT 1`,
          )
        ).rows[0]!.scan_policy;

      await t.test(
        'the form marks exactly the fields the fill offers the model',
        async () => {
          const page = await fetch(
            `${app.baseUrl}/?surface=${encodeURIComponent(SURFACE)}`,
            { headers: { cookie: BUYER } },
          );
          const html = await page.text();
          const rendered = [...html.matchAll(/data-fillable="([^"]+)"/gu)].map(
            (m) => m[1]!.replaceAll('&#58;', ':'),
          );
          const button = /data-fill-fields="([^"]*)"/u.exec(html)?.[1];
          assert.ok(rendered.length > 0, 'the form marked no field fillable');
          assert.deepEqual(button?.split(' '), rendered);
          const staged = await stage(1);
          assert.equal(staged.status, 201, JSON.stringify(staged.body));
          replies.push(() => '{"fields":[]}');
          const run = await start([staged.body.stageId!]);
          assert.equal(run.status, 200, run.text);
          assert.deepEqual(
            run.events[0]?.fieldIds,
            rendered,
            'the fill offered the model other fields than the form marks',
          );
        },
      );

      await t.test(
        'a returned key outside the form or a value the field refuses is dropped',
        async () => {
          const staged = await stage(2);
          replies.push((system) => {
            const key = textKey(system);
            return JSON.stringify({
              fields: [
                {
                  key: 'f999',
                  value: 'x',
                  snippet: 'x',
                  confidence: 'sure',
                  file: 1,
                  page: 0,
                },
                {
                  key,
                  value: 'y'.repeat(5000),
                  snippet: 'y',
                  confidence: 'sure',
                  file: 1,
                  page: 0,
                },
                {
                  key,
                  value: 'Acme Supplies Ltd',
                  snippet: 'Supplier: Acme Supplies Ltd',
                  confidence: 'sure',
                  file: 1,
                  page: 0,
                },
              ],
            });
          });
          const run = await start([staged.body.stageId!]);
          const offered = run.events[0]!.fieldIds as string[];
          const fields = run.events.filter((e) => e.type === 'field');
          assert.equal(fields.length, 1, run.text);
          assert.ok(
            fields.every((e) => offered.includes(e.fieldId as string)),
            'a proposal named a field outside the form',
          );
          assert.equal(fields[0]!.value, 'Acme Supplies Ltd');
          assert.equal(fields[0]!.confidence, 'sure');
          assert.equal(run.events.at(-1)?.dropped, 2);
        },
      );

      await t.test(
        'a person who cannot save the form gets no fill and no model call',
        async () => {
          // The gateway answers this person ineligible for the form's
          // operation; everything else is the running app's.
          const endpoint = createFormFillEndpoint({
            entry: app.runtime.entry,
            operationGateway: Object.assign(
              Object.create(
                app.runtime.operationGateway,
              ) as typeof app.runtime.operationGateway,
              {
                previewTaskEligibility: () =>
                  Promise.resolve('ineligible' as const),
              },
            ),
            queryGateway: app.runtime.queryGateway,
            store: app.runtime.fileReads!,
            company: (view, page) =>
              assistantCompany(view, app.runtime.queryGateway, page),
            model: () => Promise.resolve(model),
            cost: () => 0,
          });
          const server = createServer((request, response) => {
            void endpoint.handle(
              request,
              response,
              new URL(request.url ?? '/', 'http://fill.local'),
            );
          });
          await new Promise<void>((resolve) =>
            server.listen(0, '127.0.0.1', resolve),
          );
          const address = server.address() as { port: number };
          const base = `http://127.0.0.1:${String(address.port)}`;
          try {
            const own = await stage(3);
            const before = readerCalls();
            const staged = await stage(4, base);
            const run = await start([own.body.stageId!], base);
            assert.equal(
              staged.status,
              403,
              'a person who cannot save the form staged a file for it',
            );
            assert.equal(
              run.status,
              403,
              'a person who cannot save the form had it filled',
            );
            assert.equal(
              readerCalls(),
              before,
              'the model was called for a person who cannot save the form',
            );
          } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
          }
        },
      );

      await t.test(
        'with sending files to the AI provider off, nothing is read or sent',
        async () => {
          const staged = await stage(5);
          const before = readerCalls();
          const sentBefore = (
            await pool.query<{ n: string }>(
              "SELECT count(*) AS n FROM platform.form_fill_log WHERE event = 'sent'",
            )
          ).rows[0]!.n;
          settings = { ...FORM_FILL_RECOMMENDED, sendFilesToProvider: false };
          try {
            const run = await start([staged.body.stageId!]);
            const refused = await stage(6);
            assert.equal(
              run.status,
              403,
              'a fill ran while the owner had turned off sending files',
            );
            assert.match(run.text, /turned off sending files/u);
            assert.equal(refused.status, 403);
            assert.equal(
              readerCalls(),
              before,
              'files went to the provider while the owner had turned it off',
            );
            const sentAfter = (
              await pool.query<{ n: string }>(
                "SELECT count(*) AS n FROM platform.form_fill_log WHERE event = 'sent'",
              )
            ).rows[0]!.n;
            assert.equal(sentAfter, sentBefore);
          } finally {
            settings = FORM_FILL_RECOMMENDED;
          }
          const page = await fetch(
            `${app.baseUrl}/?surface=${encodeURIComponent(SURFACE)}`,
            { headers: { cookie: BUYER } },
          );
          assert.match(await page.text(), /data-form-fill=""/u);
        },
      );

      await t.test(
        'a fill writes no business record and a read stage is never claimable by a record write',
        async () => {
          const storage = (
            await pool.query<{ value: { physicalTableName: string } }>(
              `SELECT value FROM jsonb_array_elements(platform.document_storage($1,$2)->'entities') value
                WHERE value->>'entityId' = $3`,
              [T.tenantId, T.environmentId, ENTITY],
            )
          ).rows[0]!.value;
          const counts = async () =>
            (
              await pool.query<{
                records: string;
                versions: string;
                receipts: string;
              }>(
                `SELECT (SELECT count(*) FROM north_star_module.${storage.physicalTableName}) AS records,
                        (SELECT count(*) FROM platform.document_versions) AS versions,
                        (SELECT count(*) FROM platform.semantic_operation_receipts) AS receipts`,
              )
            ).rows[0]!;
          const before = await counts();
          const staged = await stage(7);
          replies.push((system) =>
            JSON.stringify({
              fields: [
                {
                  key: textKey(system),
                  value: 'Beta Tools GmbH',
                  snippet: 'Beta Tools GmbH',
                  confidence: 'unsure',
                  file: 1,
                  page: 0,
                },
              ],
            }),
          );
          const run = await start([staged.body.stageId!]);
          assert.equal(
            run.events.filter((e) => e.type === 'field').length,
            1,
            run.text,
          );
          assert.deepEqual(
            await counts(),
            before,
            'a fill wrote a business record, receipt or document version',
          );
          const log = await pool.query<{
            event: string;
            file_digests: string[];
            model_id: string;
          }>(
            'SELECT event, file_digests, model_id FROM platform.form_fill_log WHERE file_digests = ARRAY[$1]::text[] ORDER BY logged_at',
            [staged.body.digest],
          );
          assert.deepEqual(
            log.rows.map((r) => r.event),
            ['sent', 'usage'],
          );
          assert.equal(log.rows[0]!.model_id, 'claude-haiku-5-5');
          const retired = await pool.query<{ retired: boolean }>(
            'SELECT retired_at IS NOT NULL AS retired FROM platform.document_upload_staging WHERE upload_id = $1',
            [staged.body.stageId],
          );
          assert.equal(
            retired.rows[0]?.retired,
            true,
            'the read stage outlived its fill',
          );
          await assert.rejects(
            pool.query('UPDATE platform.form_fill_log SET model_id = $1', [
              'x',
            ]),
            /immutable/u,
          );
          // The record writers' own staging entry point refuses the kind.
          await assert.rejects(
            as(T.principalId, (client) =>
              client.query(
                'SELECT platform.stage_document_upload($1,$2,$3,$4,NULL,NULL,$5,$6,$7,NULL,$8)',
                [
                  'shared',
                  ENTITY,
                  randomUUID(),
                  randomUUID(),
                  'a.png',
                  'image/png',
                  png(8),
                  'read',
                ],
              ),
            ),
            (error: { hint?: string }) =>
              error.hint === 'FILES_FIELD_UNAVAILABLE',
          );
        },
      );

      await t.test('another person cannot read my read stage', async () => {
        const staged = await stage(9);
        const policy = await scanPolicy();
        const mine = await as(T.principalId, (client) =>
          client.query('SELECT digest FROM platform.read_read_stage($1,$2)', [
            staged.body.stageId,
            policy,
          ]),
        );
        assert.equal(mine.rows[0]?.digest, staged.body.digest);
        await assert.rejects(
          as(randomUUID(), (client) =>
            client.query('SELECT digest FROM platform.read_read_stage($1,$2)', [
              staged.body.stageId,
              policy,
            ]),
          ),
          /no longer available/u,
        );
      });

      await t.test('an unscanned read stage is refused', async () => {
        const upload = randomUUID();
        const policy = await scanPolicy();
        await as(T.principalId, (client) =>
          client.query('SELECT platform.stage_read_upload($1,$2,$3,$4,$5,$6)', [
            'shared',
            ENTITY,
            upload,
            'unscanned.png',
            'image/png',
            png(10),
          ]),
        );
        await assert.rejects(
          as(T.principalId, (client) =>
            client.query('SELECT digest FROM platform.read_read_stage($1,$2)', [
              upload,
              policy,
            ]),
          ),
          /no longer available/u,
        );
      });

      await t.test(
        'read stages have their own pool, outside the form pool',
        async () => {
          const row = await pool.query<{
            record_id: string | null;
            field_id: string | null;
            stage_kind: string;
          }>(
            "SELECT record_id, field_id, stage_kind FROM platform.document_upload_staging WHERE stage_kind = 'read' LIMIT 1",
          );
          assert.equal(row.rows[0]?.record_id, null);
          assert.equal(row.rows[0]?.field_id, null);
          // Five live reads of one person are the most one fill takes.
          const uploads = [11, 12, 13, 14, 15, 16].map(() => randomUUID());
          const results: string[] = [];
          for (const [index, upload] of uploads.entries())
            results.push(
              await as(T.principalId, (client) =>
                client.query(
                  'SELECT platform.stage_read_upload($1,$2,$3,$4,$5,$6)',
                  [
                    'shared',
                    ENTITY,
                    upload,
                    'p.png',
                    'image/png',
                    png(20 + index),
                  ],
                ),
              ).then(
                () => 'ok',
                (error: { hint?: string }) => error.hint ?? 'error',
              ),
            );
          assert.ok(results.includes('FILL_MY_FILES_FULL'), results.join(','));
        },
      );
    } finally {
      await app.close();
    }
  });
});
