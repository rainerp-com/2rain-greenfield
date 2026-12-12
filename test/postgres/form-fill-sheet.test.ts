// postgres-suite: postgres-89 (estimate 200 s)
// FILL-FROM-FILE slice s2a (docs/design-notes/FILL-FROM-FILE.md §4, §5; design read
// A14, A15): a CSV or XLSX file dropped on a form is staged as a `read` stage,
// parsed by code in the worker, shown to a scripted model (no network) as text,
// and the value proposed for a field is the CELL's, copied by the server. Each
// subtest isolates one claim with its own failure message, so each expected-red
// control (test/evidence/FILL-FROM-FILE-1-S2A.expected-red.json) kills one subtest.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  FORM_FILL_RECOMMENDED,
  type FileReaderModel,
  type FileReadModelPart,
} from '../../packages/runtime/src/file-read.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { sheetData, xlsx } from '../helpers/xlsx-fixture.js';

export const FORM_FILL_SHEET_TEST =
  'a spreadsheet fills a form with the exact values of the cells the model names, and is never attached';

const BUYER = 'northstar-demo-actor=buyer';
const PAY_SURFACE = 'northstar.app:surface.vendor_payment_form';
const PAY_CREATE = 'northstar.app:operation.vendor_payment_create';
const PAY_ENTITY = 'northstar.app:entity.vendor_payment';
const PAY_SCOPE =
  'northstar.app:parameter.vendor_payment_get_legal_entity_scope';
const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The key of the first field whose prompt line matches `kind`. */
function keyOf(system: string, label: RegExp): string {
  const line = system
    .split('\n')
    .find((l) => /^- f\d+: /u.test(l) && label.test(l));
  assert.ok(line, `no such field in the prompt:\n${system}`);
  return /^- (f\d+):/u.exec(line)![1]!;
}

/** A payment sheet: the amount 1234.5 sits in B2 under the header "Amount". */
const paymentBook = () =>
  xlsx({
    strings: ['Reference', 'Amount'],
    sheets: [
      {
        name: 'Payments',
        xml: sheetData([
          {
            r: 1,
            cells: [
              '<c r="A1" t="s"><v>0</v></c>',
              '<c r="B1" t="s"><v>1</v></c>',
            ],
          },
          {
            r: 2,
            cells: [
              '<c r="A2" t="inlineStr"><is><t>PAY-7</t></is></c>',
              '<c r="B2"><v>1234.5</v></c>',
            ],
          },
        ]),
      },
    ],
  });

test(FORM_FILL_SHEET_TEST, { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'form-fill-sheet',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const replies: ((system: string) => string)[] = [];
      const requests: {
        system: string;
        parts: readonly FileReadModelPart[];
        schema: Record<string, unknown>;
      }[] = [];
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
        tenantSlug: 'form-fill-sheet',
        port: 0,
        documentDemoScanner: true,
        fileReaderModel: () => Promise.resolve(model),
        formFillSettings: () => FORM_FILL_RECOMMENDED,
      });
      try {
        const T = app.runtime.identity;
        const fill = (
          path: string,
          init: { body?: BodyInit; headers?: Record<string, string> } = {},
        ) =>
          fetch(app.baseUrl + path, {
            method: 'POST',
            ...(init.body === undefined ? {} : { body: init.body }),
            headers: {
              cookie: BUYER,
              origin: app.baseUrl,
              'x-northstar-fill': '1',
              ...init.headers,
            },
          });
        // The page of the vendor payment form in the buyer's own company.
        const shell = await (
          await fetch(
            `${app.baseUrl}/?surface=${encodeURIComponent(PAY_SURFACE)}`,
            { headers: { cookie: BUYER } },
          )
        ).text();
        const company = /data-legal-entity-id="([^"]+)"/u.exec(shell)?.[1];
        assert.ok(company, 'the person has no company to fill in');
        const page = new URL('/', app.baseUrl);
        page.searchParams.set('surface', PAY_SURFACE);
        page.searchParams.set(PAY_SCOPE, company);
        const target = {
          surface: PAY_SURFACE,
          operation: PAY_CREATE,
          mode: 'create',
          page: page.search,
        };
        const stage = async (bytes: Buffer, fileName: string, type: string) => {
          const query = new URLSearchParams({
            ...target,
            formFill: 'stage',
            fileName,
          });
          const response = await fill(`/?${query.toString()}`, {
            body: new Uint8Array(bytes),
            headers: { 'content-type': type },
          });
          return {
            status: response.status,
            body: (await response.json()) as {
              stageId?: string;
              digest?: string;
              contentType?: string;
              message?: string;
            },
          };
        };
        const start = async (stages: readonly string[]) => {
          const response = await fill('/?formFill=start', {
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
          tenant: { tenantId: string; environmentId: string },
          principal: string,
          run: (client: pg.PoolClient) => Promise<R>,
        ): Promise<R> => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
               set_config('north_star.principal_id',$3,true)`,
              [tenant.tenantId, tenant.environmentId, principal],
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
          'a spreadsheet’s number is the cell’s, never the model’s',
          async () => {
            const staged = await stage(paymentBook(), 'payments.xlsx', XLSX);
            assert.equal(staged.status, 201, JSON.stringify(staged.body));
            assert.equal(staged.body.contentType, XLSX);
            replies.push((system) =>
              JSON.stringify({
                fields: [
                  {
                    key: keyOf(system, /amount \| number/iu),
                    value: '9999.99',
                    snippet: 'Amount 9999.99',
                    confidence: 'sure',
                    file: 1,
                    page: 0,
                    cell: '1!B2',
                  },
                ],
              }),
            );
            const run = await start([staged.body.stageId!]);
            assert.equal(run.status, 200, run.text);
            const amount = run.events.find(
              (e) =>
                e.type === 'field' &&
                e.fieldId === 'northstar.app:field.vendor_payment_amount',
            );
            assert.equal(
              amount?.value,
              '1234.5',
              'the model’s number reached the form instead of the cell’s',
            );
            assert.deepEqual(amount?.source, {
              stageId: staged.body.stageId,
              fileName: 'payments.xlsx',
              page: null,
              sheet: 'Payments',
              cell: 'B2',
            });
            assert.equal(amount?.check, undefined);
            // The model read the sheet as text with cell references: no bytes.
            const request = requests.at(-1)!;
            assert.deepEqual(
              request.parts.map((p) => p.kind),
              ['text', 'text'],
            );
            assert.match(
              request.parts[1]!.kind === 'text' ? request.parts[1]!.text : '',
              /Row 2: A2="PAY-7" \| B2=1234\.5/u,
            );
            const log = await pool.query<{ file_digests: string[] }>(
              "SELECT file_digests FROM platform.form_fill_log WHERE event = 'sent' ORDER BY logged_at DESC LIMIT 1",
            );
            assert.deepEqual(log.rows[0]?.file_digests, [staged.body.digest]);
          },
        );

        await t.test(
          'a CSV fills the same way, and a refused spreadsheet is refused by name before it is staged',
          async () => {
            const csv = await stage(
              Buffer.from('Reference;Amount\nPAY-8;1.234,56\n'),
              'payments.csv',
              'application/vnd.ms-excel',
            );
            assert.equal(csv.status, 201, JSON.stringify(csv.body));
            assert.equal(csv.body.contentType, 'text/csv');
            replies.push((system) =>
              JSON.stringify({
                fields: [
                  {
                    key: keyOf(system, /amount \| number/iu),
                    value: '1.234,56',
                    snippet: '',
                    confidence: 'sure',
                    file: 1,
                    page: 0,
                    cell: '1!B2',
                  },
                ],
              }),
            );
            const run = await start([csv.body.stageId!]);
            assert.equal(
              run.events.find((e) => e.type === 'field')?.value,
              '1234.56',
              'a CSV number reached the form from the model, not the cell',
            );
            const long = await stage(
              Buffer.from('n\n'.repeat(501)),
              'long.csv',
              'text/csv',
            );
            assert.equal(long.status, 413);
            assert.match(long.body.message ?? '', /more than 500 rows/u);
            const macro = await stage(
              xlsx({
                sheets: [{ name: 'A', xml: sheetData([]) }],
                extra: [{ name: 'xl/vbaProject.bin', data: Buffer.from([1]) }],
              }),
              'macro.xlsx',
              XLSX,
            );
            assert.equal(macro.status, 415);
            assert.match(macro.body.message ?? '', /contains macros/u);
            const staged = await pool.query<{ n: string }>(
              "SELECT count(*) AS n FROM platform.document_upload_staging WHERE file_name IN ('long.csv','macro.xlsx')",
            );
            assert.equal(staged.rows[0]!.n, '0');
          },
        );

        await t.test(
          'only a read stage may hold a spreadsheet, so it can never be attached',
          async () => {
            const csv = await stage(
              Buffer.from('a,b\n1,2\n'),
              'attach.csv',
              'text/csv',
            );
            assert.equal(csv.status, 201, JSON.stringify(csv.body));
            const columns = (
              await pool.query<{ column_name: string }>(
                `SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'platform' AND table_name = 'document_upload_staging'
                  AND is_generated = 'NEVER' ORDER BY ordinal_position`,
              )
            ).rows.map((r) => r.column_name);
            const copy = (kind: string, record: string) =>
              `INSERT INTO platform.document_upload_staging (${columns.join(',')})
             SELECT ${columns
               .map((c) =>
                 c === 'upload_id'
                   ? 'gen_random_uuid()'
                   : c === 'stage_kind'
                     ? `'${kind}'`
                     : c === 'record_id'
                       ? record
                       : c,
               )
               .join(',')}
             FROM platform.document_upload_staging WHERE upload_id = $1`;
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              // The same spreadsheet as a read stage is allowed ...
              await client.query(copy('read', 'NULL'), [csv.body.stageId]);
              await client.query('ROLLBACK');
              await client.query('BEGIN');
              // ... and as an attach stage refused by the table itself.
              await assert.rejects(
                client.query(copy('attach', 'gen_random_uuid()'), [
                  csv.body.stageId,
                ]),
                (error: { code?: string; constraint?: string }) =>
                  error.code === '23514' &&
                  error.constraint === 'document_stage_content_type',
                'an attach stage held a spreadsheet',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
            // Documents themselves stay PDF, JPEG and PNG (0044, untouched).
            const blob = await pool.query<{ definition: string }>(
              `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
              WHERE conrelid = 'platform.document_blobs'::regclass AND contype = 'c'
                AND pg_get_constraintdef(oid) LIKE '%content_type%'`,
            );
            assert.doesNotMatch(blob.rows[0]!.definition, /csv|spreadsheet/u);
          },
        );

        await t.test(
          'a spreadsheet staged under another company never fills this company’s form',
          async () => {
            const upload = randomUUID();
            const bytes = Buffer.from('Amount\n5\n');
            await as(T, T.principalId, (client) =>
              client.query(
                'SELECT platform.stage_read_upload($1,$2,$3,$4,$5,$6)',
                [
                  randomUUID(),
                  PAY_ENTITY,
                  upload,
                  'other.csv',
                  'text/csv',
                  bytes,
                ],
              ),
            );
            // A clean verdict, as the scanner would record it.
            await pool.query(
              `UPDATE platform.document_upload_staging
                SET scan_clean = true, scan_policy = $2, scan_digest = digest
              WHERE upload_id = $1`,
              [upload, await scanPolicy()],
            );
            const before = readerCalls();
            const run = await start([upload]);
            assert.equal(
              run.status,
              404,
              'a file staged under another company was read into this company’s form',
            );
            assert.match(run.text, /no longer available/u);
            assert.equal(readerCalls(), before);
          },
        );

        await t.test(
          'another tenant or environment never reads a spreadsheet stage',
          async () => {
            const staged = await stage(
              Buffer.from('a\n1\n'),
              'tenant.csv',
              'text/csv',
            );
            const policy = await scanPolicy();
            for (const other of [
              { tenantId: randomUUID(), environmentId: T.environmentId },
              { tenantId: T.tenantId, environmentId: randomUUID() },
            ])
              await assert.rejects(
                as(other, T.principalId, (client) =>
                  client.query(
                    'SELECT digest FROM platform.read_read_stage($1,$2)',
                    [staged.body.stageId, policy],
                  ),
                ),
              );
            const mine = await as(T, T.principalId, (client) =>
              client.query(
                'SELECT digest FROM platform.read_read_stage($1,$2)',
                [staged.body.stageId, policy],
              ),
            );
            assert.equal(mine.rows[0]?.digest, staged.body.digest);
          },
        );
      } finally {
        await app.close();
      }
    },
  );
});
