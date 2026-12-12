// postgres-suite: postgres-85 (estimate 330 s)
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

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { createFormFillEndpoint } from '../../apps/web/src/app-server.js';
import { assistantCompany } from '../../apps/web/src/surface-runtime.js';
import {
  FORM_FILL_RECOMMENDED,
  type FileReaderModel,
  type FormFillSettings,
} from '../../packages/runtime/src/file-read.js';
import { worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

export const FORM_FILL_TEST =
  'a file fills only the fields this person may edit, into an unsaved form, and writes no record';

const SURFACE = 'northstar.app:surface.party_form';
const OPERATION = 'northstar.app:operation.party_create';
const ENTITY = 'northstar.app:entity.party';
const BUYER = 'northstar-demo-actor=buyer';
const PAYMENT_TERMS = 'northstar.app:field.party_payment_terms';
const PAY_SURFACE = 'northstar.app:surface.vendor_payment_form';
const PAY_CREATE = 'northstar.app:operation.vendor_payment_create';
const PAY_SCOPE =
  'northstar.app:parameter.vendor_payment_get_legal_entity_scope';
const ITEM_SURFACE = 'northstar.app:surface.item_detail';
const ITEM_UPDATE = 'northstar.app:operation.item_update';
const ITEM_DESCRIPTION = 'northstar.app:field.item_description';
const MiB = 1024 * 1024;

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

/** Every text field key the system prompt names ("- f3: Name | text..."). */
function textKeys(system: string): string[] {
  return system
    .split('\n')
    .flatMap((l) => /^- (f\d+): [^|]+\| text/u.exec(l)?.[1] ?? []);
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
      const stage = async (
        seed: number,
        base = app.baseUrl,
        target: Record<string, string> = claim,
      ) => {
        const query = new URLSearchParams({
          ...target,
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
        target: Record<string, unknown> = claim,
      ) => {
        const response = await fill(base, '/?formFill=start', {
          body: JSON.stringify({ ...target, stages }),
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
      const live = async (stageIds: readonly string[]) =>
        (
          await pool.query<{ n: string }>(
            'SELECT count(*) AS n FROM platform.document_upload_staging WHERE upload_id = ANY($1::uuid[]) AND retired_at IS NULL',
            [stageIds],
          )
        ).rows[0]!.n;
      const sqlStage = (principal: string, size: number, seed = 0) =>
        as(principal, (client) =>
          client.query('SELECT platform.stage_read_upload($1,$2,$3,$4,$5,$6)', [
            'shared',
            ENTITY,
            randomUUID(),
            'p.png',
            'image/png',
            Buffer.alloc(size, seed % 251),
          ]),
        ).then(
          () => 'ok',
          (error: { hint?: string }) => error.hint ?? 'error',
        );
      const retireAllReads = () =>
        pool.query(
          "UPDATE platform.document_upload_staging SET bytes = NULL, retired_at = clock_timestamp() WHERE stage_kind = 'read' AND retired_at IS NULL",
        );
      const fillable = (html: string) =>
        [...html.matchAll(/data-fillable="([^"]+)"/gu)].map((m) =>
          m[1]!.replaceAll('&#58;', ':'),
        );
      const buttonFields = (html: string) =>
        /data-fill-fields="([^"]*)"/u
          .exec(html)?.[1]
          ?.replaceAll('&#58;', ':')
          .split(' ');
      const manager = await app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) => Promise.resolve(view.principalId),
      );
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
          const rendered = fillable(html);
          assert.ok(rendered.length > 0, 'the form marked no field fillable');
          assert.deepEqual(buttonFields(html), rendered);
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
          assert.equal(
            fields.length,
            1,
            'a value the field refuses or a key outside the form was proposed',
          );
          assert.ok(
            fields.every((e) => offered.includes(e.fieldId as string)),
            'a proposal named a field outside the form',
          );
          assert.equal(
            fields[0]!.value,
            'Acme Supplies Ltd',
            'a value the field refuses was proposed in place of the one it admits',
          );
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
            const offPage = await (
              await fetch(
                `${app.baseUrl}/?surface=${encodeURIComponent(SURFACE)}`,
                { headers: { cookie: BUYER } },
              )
            ).text();
            assert.match(
              offPage,
              /data-form-fill-off/u,
              'the page offered a live button while sending files was off',
            );
            assert.doesNotMatch(offPage, /data-form-fill=""/u);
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
          // Every text field the form offers is filled, so a route that
          // saved the fill would have a whole record to save.
          replies.push((system) =>
            JSON.stringify({
              fields: textKeys(system).map((key) => ({
                key,
                value: 'Beta Tools GmbH',
                snippet: 'Beta Tools GmbH',
                confidence: 'unsure',
                file: 1,
                page: 0,
              })),
            }),
          );
          const run = await start([staged.body.stageId!]);
          assert.ok(
            run.events.some((e) => e.type === 'field'),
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
        // Another person first: a read hands the bytes out once.
        await assert.rejects(
          as(manager, (client) =>
            client.query('SELECT digest FROM platform.read_read_stage($1,$2)', [
              staged.body.stageId,
              policy,
            ]),
          ),
          /no longer available/u,
        );
        const mine = await as(T.principalId, (client) =>
          client.query('SELECT digest FROM platform.read_read_stage($1,$2)', [
            staged.body.stageId,
            policy,
          ]),
        );
        assert.equal(mine.rows[0]?.digest, staged.body.digest);
        await assert.rejects(
          as(T.principalId, (client) =>
            client.query('SELECT digest FROM platform.read_read_stage($1,$2)', [
              staged.body.stageId,
              policy,
            ]),
          ),
          /no longer available/u,
          'one staged file was read twice (it could feed two fills)',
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
        'read stages have their own pool and limits, outside the form pool',
        async () => {
          const row = await pool.query<{
            record_id: string | null;
            field_id: string | null;
          }>(
            "SELECT record_id, field_id FROM platform.document_upload_staging WHERE stage_kind = 'read' LIMIT 1",
          );
          assert.equal(row.rows[0]?.record_id, null);
          assert.equal(row.rows[0]?.field_id, null);
          // Each limit on a clean state: no live read stage of anyone.
          await retireAllReads();
          assert.equal(
            await sqlStage(T.principalId, 10 * MiB + 1),
            'FILL_FILE_TOO_BIG',
          );
          const five = [1, 2, 3, 4, 5].map(() => sqlStage(T.principalId, 1024));
          for (const result of five) assert.equal(await result, 'ok');
          assert.equal(
            await sqlStage(T.principalId, 1024),
            'FILL_MY_FILES_FULL',
            'a sixth live file of one person was staged',
          );
          await retireAllReads();
          assert.equal(await sqlStage(T.principalId, 10 * MiB), 'ok');
          assert.equal(
            await sqlStage(T.principalId, 3 * MiB),
            'FILL_MY_FILES_FULL',
            "one person's read stages passed 12 MiB",
          );
          assert.equal(await sqlStage(manager, 5 * MiB), 'ok');
          assert.equal(
            await sqlStage(manager, 2 * MiB),
            'FILL_FILES_FULL',
            "the business's read stages passed 16 MiB",
          );
          await retireAllReads();
          // Form stages filling the whole 12 MiB form pool do not block a read.
          const form = await pool.query<{ upload_id: string }>(
            `INSERT INTO platform.document_upload_staging (tenant_id,environment_id,upload_id,principal_id,
               owner_scope,entity_id,record_id,field_id,category_id,file_name,content_type,digest,bytes,
               authority_fence,authority_policy_version,stage_kind,expires_at)
             SELECT tenant_id,environment_id,gen_random_uuid(),principal_id,owner_scope,entity_id,gen_random_uuid(),
               'northstar.app:field.form_pool_probe',NULL,'f.png','image/png',encode(sha256($1),'hex'),$1,
               authority_fence,authority_policy_version,'formEdit',clock_timestamp() + interval '1 hour'
             FROM platform.document_upload_staging WHERE stage_kind = 'read' ORDER BY expires_at DESC LIMIT 1
             RETURNING upload_id`,
            [Buffer.alloc(12 * MiB, 7)],
          );
          try {
            assert.equal(
              await sqlStage(T.principalId, 8 * MiB),
              'ok',
              'a full form pool blocked a read stage',
            );
          } finally {
            await pool.query(
              'UPDATE platform.document_upload_staging SET bytes = NULL, retired_at = clock_timestamp() WHERE upload_id = $1',
              [form.rows[0]!.upload_id],
            );
            await retireAllReads();
          }
        },
      );

      await t.test(
        'no attempt leaves read stages behind or locks the person out',
        async () => {
          await retireAllReads();
          // A start refused before any file is read retires what it names.
          const a = await stage(31);
          const b = await stage(32);
          const ids = [a.body.stageId!, b.body.stageId!];
          const refused = await start(ids, app.baseUrl, {
            ...claim,
            operation: 'northstar.app:operation.no_such_form',
          });
          assert.equal(
            refused.status,
            404,
            'the refused start was not refused',
          );
          assert.equal(
            await live(ids),
            '0',
            'a refused fill left its read stages live',
          );
          // A batch the browser could not finish is discarded.
          const c = await stage(33);
          const discarded = await fill(app.baseUrl, '/?formFill=discard', {
            body: JSON.stringify({ stages: [c.body.stageId] }),
            headers: { 'content-type': 'application/json' },
          });
          assert.equal(discarded.status, 200);
          assert.equal(
            await live([c.body.stageId!]),
            '0',
            'a discarded read stage stayed live',
          );
          // TRAIN-10 (confirm ruling 7): a discard and a start retire read
          // stages only; this person's own form stage named there stays live.
          await retireAllReads();
          assert.equal(await sqlStage(T.principalId, 512), 'ok');
          const formStage = (
            await pool.query<{ upload_id: string }>(
              `INSERT INTO platform.document_upload_staging (tenant_id,environment_id,upload_id,principal_id,
                 owner_scope,entity_id,record_id,field_id,category_id,file_name,content_type,digest,bytes,
                 authority_fence,authority_policy_version,stage_kind,expires_at)
               SELECT tenant_id,environment_id,gen_random_uuid(),principal_id,owner_scope,entity_id,gen_random_uuid(),
                 'northstar.app:field.form_pool_probe',NULL,'f.png','image/png',encode(sha256($1),'hex'),$1,
                 authority_fence,authority_policy_version,'formEdit',clock_timestamp() + interval '1 hour'
               FROM platform.document_upload_staging
               WHERE stage_kind = 'read' AND principal_id = $2 AND retired_at IS NULL
               ORDER BY expires_at DESC LIMIT 1
               RETURNING upload_id`,
              [Buffer.alloc(64, 3), T.principalId],
            )
          ).rows[0]!.upload_id;
          try {
            const named = await fill(app.baseUrl, '/?formFill=discard', {
              body: JSON.stringify({ stages: [formStage] }),
              headers: { 'content-type': 'application/json' },
            });
            assert.equal(named.status, 200);
            assert.equal(
              await live([formStage]),
              '1',
              'a discard retired a form stage',
            );
            await start([formStage]);
            assert.equal(
              await live([formStage]),
              '1',
              'a fill retired a form stage',
            );
          } finally {
            await pool.query(
              'UPDATE platform.document_upload_staging SET bytes = NULL, retired_at = clock_timestamp() WHERE upload_id = $1',
              [formStage],
            );
            await retireAllReads();
          }
          // Stages a closed page left behind free themselves on the next try.
          await retireAllReads();
          const left = [1, 2, 3, 4, 5].map(() => sqlStage(T.principalId, 512));
          for (const result of left) assert.equal(await result, 'ok');
          assert.equal(
            await sqlStage(T.principalId, 512),
            'FILL_MY_FILES_FULL',
          );
          await pool.query(
            "UPDATE platform.document_upload_staging SET expires_at = clock_timestamp() + interval '50 minutes' WHERE stage_kind = 'read' AND retired_at IS NULL",
          );
          assert.equal(
            await sqlStage(T.principalId, 512),
            'ok',
            'stale read stages of an earlier attempt locked the person out',
          );
          await retireAllReads();
        },
      );

      await t.test(
        'bank and payment fields are never offered to the AI',
        async () => {
          const html = await (
            await fetch(
              `${app.baseUrl}/?surface=${encodeURIComponent(SURFACE)}`,
              {
                headers: { cookie: BUYER },
              },
            )
          ).text();
          assert.match(
            html,
            /party_payment_terms/u,
            'the form shows no payment terms, so this proves nothing',
          );
          const staged = await stage(41);
          const run = await start([staged.body.stageId!]);
          assert.equal(run.status, 200, run.text);
          const offered = run.events[0]!.fieldIds as string[];
          assert.ok(
            !offered.includes(PAYMENT_TERMS) &&
              !fillable(html).includes(PAYMENT_TERMS),
            'a payment-terms field was offered to the AI',
          );
        },
      );

      await t.test(
        'an edit fill reads the record as this person first',
        async () => {
          const party = app.seededRecords.find((r) =>
            r.operationId.endsWith(':operation.party_create'),
          )!.recordId;
          const editClaim = {
            surface: SURFACE,
            operation: 'northstar.app:operation.party_update',
            mode: 'edit',
            record: party,
          };
          const page = await (
            await fetch(
              `${app.baseUrl}/?surface=${encodeURIComponent(SURFACE)}&record=${party}`,
              { headers: { cookie: BUYER } },
            )
          ).text();
          assert.match(page, /data-fill-mode="edit"/u);
          const staged = await stage(51, app.baseUrl, editClaim);
          assert.equal(staged.status, 201, JSON.stringify(staged.body));
          const run = await start(
            [staged.body.stageId!],
            app.baseUrl,
            editClaim,
          );
          assert.equal(run.status, 200, run.text);
          assert.deepEqual(run.events[0]?.fieldIds, buttonFields(page));
          const before = readerCalls();
          const unknown = { ...editClaim, record: randomUUID() };
          const own = await stage(52);
          const refused = await start(
            [own.body.stageId!],
            app.baseUrl,
            unknown,
          );
          assert.equal(
            refused.status,
            404,
            'a record this person cannot read was filled for edit',
          );
          assert.equal(readerCalls(), before);
        },
      );

      await t.test(
        'the company is the page’s, never one the request names',
        async () => {
          const shell = await (
            await fetch(
              `${app.baseUrl}/?surface=${encodeURIComponent(PAY_SURFACE)}`,
              { headers: { cookie: BUYER } },
            )
          ).text();
          const company = /data-legal-entity-id="([^"]+)"/u.exec(shell)?.[1];
          assert.ok(company, 'the person has no company to fill in');
          const parameter = PAY_SCOPE;
          const page = new URL('/', app.baseUrl);
          page.searchParams.set('surface', PAY_SURFACE);
          page.searchParams.set(parameter, company);
          const html = await (
            await fetch(page, { headers: { cookie: BUYER } })
          ).text();
          assert.match(html, /data-fill-surface="[^"]*vendor_payment_form"/u);
          const target = {
            surface: PAY_SURFACE,
            operation: PAY_CREATE,
            mode: 'create',
            page: page.search,
          };
          // A company the request names beside the page's is ignored.
          const named = await stage(61, app.baseUrl, {
            ...target,
            company: randomUUID(),
          });
          assert.equal(
            named.status,
            201,
            'the fill took the company the request named instead of the page’s',
          );
          const scope = await pool.query<{ owner_scope: string }>(
            'SELECT owner_scope FROM platform.document_upload_staging WHERE upload_id = $1',
            [named.body.stageId],
          );
          // The storage floor admits any company the operation's grant
          // covers, so the route is the one company guard here.
          assert.equal(
            scope.rows[0]?.owner_scope,
            company,
            'the fill took the company the request named instead of the page’s',
          );
          const run = await start([named.body.stageId!], app.baseUrl, target);
          assert.equal(run.status, 200, run.text);
          assert.deepEqual(run.events[0]?.fieldIds, buttonFields(html));
          // A page naming a company that is not this person's is refused
          // before anything is staged or read.
          const other = new URL(page);
          other.searchParams.set(parameter, randomUUID());
          const before = readerCalls();
          const refused = await stage(62, app.baseUrl, {
            ...target,
            page: other.search,
          });
          assert.equal(refused.status, 404);
          assert.match(
            refused.body.message ?? '',
            /cannot be filled from a file here/u,
          );
          const own = await stage(63, app.baseUrl, target);
          const crossed = await start([own.body.stageId!], app.baseUrl, {
            ...target,
            page: other.search,
          });
          assert.equal(crossed.status, 404);
          assert.equal(readerCalls(), before);
        },
      );

      await t.test(
        'a real company and a real record this person cannot fill from are refused (TRAIN-10)',
        async () => {
          // Confirm ruling 6: real records, not random IDs. The buyer's
          // membership is tenant-wide, so a company the person cannot select
          // is a real archived one (the page offers active companies only).
          const world = worldOver(
            app.runtime,
            'form-fill',
            databaseUrl,
            'form-fill',
          );
          const company = async (code: string, status: string) => {
            const recordId = randomUUID();
            const made = await world.invoke('legal_entity_create', {
              recordId,
              relations: {},
              values: {
                'northstar.app:field.legal_entity_code': code,
                'northstar.app:field.legal_entity_name': code,
                'northstar.app:field.legal_entity_is_default': false,
                'northstar.app:field.legal_entity_status': `northstar.app:option.legal_entity_status_${status}`,
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return recordId;
          };
          const shell = await (
            await fetch(
              `${app.baseUrl}/?surface=${encodeURIComponent(PAY_SURFACE)}`,
              { headers: { cookie: BUYER } },
            )
          ).text();
          const own = /data-legal-entity-id="([^"]+)"/u.exec(shell)?.[1];
          assert.ok(own, 'the person has no company to fill in');
          const other = await company('FILL-OTHER', 'active');
          const archived = await company('FILL-ARCHIVED', 'archived');
          assert.notEqual(own, other);
          const page = new URL('/', app.baseUrl);
          page.searchParams.set('surface', PAY_SURFACE);
          page.searchParams.set(PAY_SCOPE, own);
          const target = {
            surface: PAY_SURFACE,
            operation: PAY_CREATE,
            mode: 'create',
            page: page.search,
          };
          // A real company the request names beside the page's is ignored.
          const named = await stage(64, app.baseUrl, {
            ...target,
            company: other,
          });
          assert.equal(named.status, 201, JSON.stringify(named.body));
          const scope = await pool.query<{ owner_scope: string }>(
            'SELECT owner_scope FROM platform.document_upload_staging WHERE upload_id = $1',
            [named.body.stageId],
          );
          assert.equal(
            scope.rows[0]?.owner_scope,
            own,
            'the fill took a real company the request named instead of the page’s',
          );
          // A page naming a real company the person cannot select is refused
          // before anything is staged or read.
          const before = readerCalls();
          const closed = new URL(page);
          closed.searchParams.set(PAY_SCOPE, archived);
          const refused = await stage(65, app.baseUrl, {
            ...target,
            page: closed.search,
          });
          assert.equal(
            refused.status,
            404,
            'a page naming a company this person cannot select was filled',
          );
          // A real record that is not a record of the form's type is not
          // read for edit: no fill, no model call.
          const item = app.seededRecords.find((r) =>
            r.operationId.endsWith(':operation.item_create'),
          )!.recordId;
          const editClaim = {
            surface: SURFACE,
            operation: 'northstar.app:operation.party_update',
            mode: 'edit',
            record: item,
          };
          const mine = await stage(66);
          const notMine = await start(
            [mine.body.stageId!],
            app.baseUrl,
            editClaim,
          );
          assert.equal(
            notMine.status,
            404,
            'a real record this person cannot edit on the form was filled',
          );
          assert.equal(readerCalls(), before);
          await retireAllReads();
        },
      );

      await t.test(
        'a pop-up offers only what the person types, and only while it is offered',
        async () => {
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'form-fill',
          });
          const { popupCommand, popupOptionId } =
            await import('../../packages/customization/src/popup-revision.js');
          const options = async () =>
            (await opened.service.targets()).popupActions!.filter(
              (o) =>
                o.surface === ITEM_SURFACE &&
                o.target.kind === 'update' &&
                o.target.operationId === ITEM_UPDATE,
            );
          const activate = async (change: unknown) => {
            const draft = await opened.service.draft(change, 'visualBuilder');
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
          };
          const place = (await options())[0]!;
          const constant = place.fields.find(
            (f) => f.automatic && f.id !== ITEM_DESCRIPTION,
          );
          await activate(
            popupCommand([place], {
              option: popupOptionId(place),
              label: 'Note from file',
              inputs: [
                { binding: ITEM_DESCRIPTION, source: 'entry' },
                ...(constant
                  ? [{ binding: constant.id, source: 'constant', value: 'X1' }]
                  : []),
              ],
            }),
          );
          const revision = (await options())[0]!.existing[0]!;
          const item = app.seededRecords.find((r) =>
            r.operationId.endsWith(':operation.item_create'),
          )!.recordId;
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', ITEM_SURFACE);
          url.searchParams.set('record', item);
          const pageUrl = new URL(
            (await fetch(url, { headers: { cookie: BUYER } })).url,
          );
          const dialog = await (
            await fetch(pageUrl, {
              method: 'POST',
              headers: { origin: pageUrl.origin, cookie: BUYER },
              body: new URLSearchParams({
                compositionAction: revision.actionId,
              }),
            })
          ).text();
          assert.match(dialog, /data-fill-mode="popup"/u);
          assert.deepEqual(
            buttonFields(dialog),
            [ITEM_DESCRIPTION],
            'a pop-up offered an input the person does not type',
          );
          const target = {
            surface: ITEM_SURFACE,
            mode: 'popup',
            action: revision.actionId,
            record: item,
            page: pageUrl.search,
          };
          const staged = await stage(71, app.baseUrl, target);
          assert.equal(staged.status, 201, JSON.stringify(staged.body));
          const run = await start([staged.body.stageId!], app.baseUrl, target);
          assert.equal(run.status, 200, run.text);
          assert.deepEqual(
            run.events[0]?.fieldIds,
            [ITEM_DESCRIPTION],
            'a pop-up offered an input the person does not type',
          );
          // TRAIN-10 (confirm ruling 5): an input on the never-fill list is
          // not offered from a pop-up either.
          settings = {
            ...FORM_FILL_RECOMMENDED,
            neverFill: [ITEM_DESCRIPTION],
          };
          try {
            const never = await stage(73, app.baseUrl, target);
            const neverRun =
              never.status === 201
                ? await start([never.body.stageId!], app.baseUrl, target)
                : null;
            const neverOffered =
              neverRun?.status === 200
                ? ((neverRun.events[0]?.fieldIds as string[] | undefined) ?? [])
                : [];
            assert.ok(
              !neverOffered.includes(ITEM_DESCRIPTION),
              'a pop-up offered a never-fill input to the AI',
            );
          } finally {
            settings = FORM_FILL_RECOMMENDED;
            await retireAllReads();
          }
          // Retired, the pop-up is no longer offered: no fill, no model call.
          await activate(
            popupCommand(await options(), {
              option: popupOptionId(place),
              label: 'Note from file',
              inputs: [],
              actionId: revision.actionId,
              predecessor: revision.revisionId,
              retire: true,
            }),
          );
          // Nothing is staged for it (a stage of another record type would
          // be refused for that reason instead, so the file is the pop-up's).
          const before = readerCalls();
          const gone = await stage(72, app.baseUrl, target);
          assert.equal(
            gone.status,
            404,
            'a pop-up no longer offered on this record was filled',
          );
          const read = await start([], app.baseUrl, target);
          assert.equal(read.status, 404, read.text);
          assert.equal(readerCalls(), before);
        },
      );
    } finally {
      await app.close();
    }
  });
});
