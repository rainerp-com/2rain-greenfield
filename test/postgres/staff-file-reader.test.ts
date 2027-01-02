// postgres-suite: postgres-474 (estimate 95 s)
/**
 * OPEN-FOUR-1: the words of files behind the real sign-in, by the owner's yes of
 * 31 December 2026. `staff files` is a process of its own on its own login, and
 * runs only where the installer set both settings. Then a signed-in person finds
 * a record by a code in its file, an old one too; who may not open files, who is
 * in another company only and a caller with no sign-in learn nothing.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { stagedScannerClient } from '../../apps/api/src/staged-scanner-client.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { ObservabilityMetrics } from '../../packages/observability/src/index.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { FILE_READER_LOGIN } from '../../packages/postgres-provider/src/file-text-work.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import {
  composeServingGateways,
  loadServingRelease,
  readVerifiedServing,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  documentDeadline,
  type DocumentTarget,
} from '../../packages/runtime/src/document-gateway.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../packages/runtime/src/request-runtime-view.js';
import {
  background,
  virusScannerStandIn,
} from '../helpers/customer-signing-services.js';
import { readyList } from '../helpers/source-lists.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import { signedInOwnerOf } from '../helpers/staff-engine-part.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { sessionFor, transport } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';
const TYPE = 'custom_quarry_gap';
const LIST = `${N}surface.custom_find_anything_list`;
const POLICY = 'file-reader-proof';
const MAIN = 'apps/api/src/staff-main.ts';

/** A PDF of one page, written by hand. */
function sheet(words: string): Buffer {
  const content = `BT /F1 11 Tf 40 700 Td (${words}) Tj ET`;
  let out = '%PDF-1.4\n';
  const places = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [4 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
    `<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`,
  ].map((object, i) => {
    const at = out.length;
    out += `${String(i + 1)} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, '0')} 00000 n \n`;
  });
  return Buffer.from(
    `${out}xref\n0 6\n0000000000 65535 f \n${places.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${String(out.length)}\n%%EOF\n`,
    'latin1',
  );
}

/** Files as the staff server stores them, with the scanner a deployment runs. */
async function fileDoor(
  f: BrowserStaffFixture,
  handle: string,
  socketPath: string,
) {
  const pool = f.review!.runtime;
  const { tenantId, environmentId } = f.realm;
  const service = await new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId,
    environmentId,
    principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
  })).enter({});
  const pointer = await readVerifiedServing(pool, service);
  const { policy, documents } = composeServingGateways(
    pool,
    pool,
    service,
    await loadServingRelease(pool, service, pointer!.releaseId),
    new ObservabilityMetrics(),
    {
      approvalPool: f.review!.approvals,
      capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    },
    { scanner: stagedScannerClient(socketPath, POLICY) },
  );
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    staffRequestEntry(pool, () => ({
      tenantId,
      environmentId,
      digest: digest(handle),
      foreground: false,
    })),
    new PostgresRequestRuntimeViewService(pool),
    policy,
  );
  return (recordId: string, fileName: string, bytes: Buffer) => {
    const limit = documentDeadline();
    return entry.run({}, (view) =>
      documents!.upload(
        view,
        {
          surfaceId: `${N}surface.${TYPE}_detail`,
          recordId,
          companyId: f.company,
        } as DocumentTarget,
        {
          retryKey: randomUUID(),
          fieldId: null,
          categoryId: null,
          fileName,
          contentType: 'application/pdf',
        },
        () => Promise.resolve(bytes),
        limit.signal,
        limit,
      ),
    );
  };
}

test(
  'in the real sign-in the words of files are read by a process of its own, once the installer set both settings, for who may open the file',
  { timeout: 900_000 },
  async () => {
    const at = await mkdtemp(join(tmpdir(), 'staff-files-'));
    const closing: (() => Promise<void>)[] = [
      () => rm(at, { recursive: true }),
    ];
    try {
      await withStaffBrowser(
        async (f) => {
          const db = f.review!.databaseUrl;
          const who = await signedInOwnerOf(f);
          const handle = await sessionFor(f, who.owner);
          closing.push(await virusScannerStandIn(join(at, 'clamd'), []));
          const socket = join(at, 'scan');
          const scanner = background([MAIN, 'scanner'], {
            DOCUMENT_SCANNER_DATABASE_URL: db('north_star_document_scanner'),
            DOCUMENT_SCANNER_SOCKET: socket,
            DOCUMENT_CLAMD_SOCKET: join(at, 'clamd'),
            DOCUMENT_SCANNER_POLICY_REVISION: POLICY,
          });
          closing.push(scanner.stop);
          for (const until = Date.now() + 60_000; ; await wait(200)) {
            assert.ok(!scanner.ended() && Date.now() < until, scanner.output());
            const there = await new Promise<boolean>((resolve) => {
              const probe = connect(socket, () => {
                probe.destroy();
                resolve(true);
              });
              probe.once('error', () => resolve(false));
            });
            if (there) break;
          }
          const { create } = await staffStockCommands(f, handle);
          const record = await create(TYPE, { name: 'Harrow kiln' });
          const add = await fileDoor(f, handle, socket);
          await add(record, 'kiln manual.pdf', sheet('Error code ZK-4471'));

          const scope = [f.realm.tenantId, f.realm.environmentId];
          const params = async () => {
            const { html } = await who.visit(
              `/?${new URLSearchParams({
                surface: `${N}surface.${TYPE}_list`,
                [`${N}parameter.${TYPE}_list_legal_entity_scope`]: f.company,
              }).toString()}`,
            );
            const search = /<form class="shell-search"[\s\S]*?<\/form>/u.exec(
              html,
            )?.[0];
            return [...(search ?? '').matchAll(/name="([^"]+)" value/gu)]
              .map(([, name]) => name!)
              .find((name) => name.startsWith(`${N}parameter.`))!;
          };
          const company = await params();
          assert.ok(company, 'no search box on the page');
          type Go = (path: string) => Promise<{ status: number; html: string }>;
          /** What the search says, with what was typed taken out of it. */
          const find = async (go: Go, q: string) => {
            const { html } = await go(
              `/?${new URLSearchParams({ surface: LIST, [company]: f.company, q }).toString()}`,
            );
            return (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
              .replaceAll(/<script[\s\S]*?<\/script>|<[^>]+>/gu, ' ')
              .replaceAll(/\s+/gu, ' ')
              .replaceAll(q, 'TYPED');
          };
          const known = async () =>
            (
              await f.pool.query<{ n: number }>(
                'SELECT count(*)::int AS n FROM platform.file_texts',
              )
            ).rows[0]!.n;

          // 1. Off, as every installation begins: a file waits and has no words.
          assert.doesNotMatch(await find(who.visit, 'ZK-4471'), /Harrow/u);
          assert.equal(await known(), 0);
          // One setting alone, or another login, does not start it, in words.
          for (const [settings, words] of [
            [{}, /is off, so it will not start/u],
            [
              { NORTH_STAR_FILE_TEXT_DATABASE_URL: db(FILE_READER_LOGIN) },
              /is off, so it will not start/u,
            ],
            [
              { NORTH_STAR_FILE_TEXT: 'on' },
              /must sign in as north_star_file_reader/u,
            ],
            [
              {
                NORTH_STAR_FILE_TEXT: 'on',
                NORTH_STAR_FILE_TEXT_DATABASE_URL: db('north_star_runtime'),
              },
              /must sign in as north_star_file_reader/u,
            ],
            // Another login within reach of a process that opens files.
            [
              {
                NORTH_STAR_FILE_TEXT: 'on',
                NORTH_STAR_FILE_TEXT_DATABASE_URL: db(FILE_READER_LOGIN),
                STAFF_INSTALLER_DATABASE_URL: db('postgres'),
              },
              /will not start files while its environment holds STAFF_INSTALLER_DATABASE_URL/u,
            ],
          ] as const) {
            const refused = background([MAIN, 'files'], { ...settings });
            closing.push(refused.stop);
            for (const until = Date.now() + 60_000; !refused.ended();) {
              assert.ok(Date.now() < until, 'it started: ' + refused.output());
              await wait(100);
            }
            assert.match(refused.output(), words);
            assert.doesNotMatch(refused.output(), /postgresql:/u);
          }
          assert.equal(await known(), 0, 'words were read while it was off');

          // 2. Both set: the old file is read, and a signed-in person finds it.
          const reader = background([MAIN, 'files'], {
            NORTH_STAR_FILE_TEXT: 'on',
            NORTH_STAR_FILE_TEXT_DATABASE_URL: db(FILE_READER_LOGIN),
          });
          closing.push(reader.stop);
          const readBy = async (n: number) => {
            for (const until = Date.now() + 60_000; (await known()) < n;) {
              assert.ok(
                !reader.ended() && Date.now() < until,
                'nothing was read: ' + reader.output(),
              );
              await wait(200);
            }
          };
          await readBy(1);
          assert.match(reader.output(), /STAFF_FILE_READER_STARTED/u);
          assert.doesNotMatch(reader.output(), /FAILED|postgresql:/u);
          const hit = await find(who.visit, 'ZK-4471');
          assert.match(hit, /Harrow kiln/u);
          assert.match(hit, /kiln manual\.pdf, page 1/u);

          // 3. Everybody else is told what is told of a code that is nowhere.
          const colleague = await anotherApprover(f.pool, {
            tenantId: f.realm.tenantId,
            environmentId: f.realm.environmentId,
          });
          /** All the owner's seat may do, but this; in one company, or in all. */
          const hold = async (without: string, only?: string): Promise<Go> => {
            const role = randomUUID();
            await f.pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL',
              [colleague],
            );
            await f.pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
              [...scope, role, `test-${role}`],
            );
            const { rowCount } = await f.pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT DISTINCT g.tenant_id,g.environment_id,$3::uuid,g.permission_id,g.resource_id
                 FROM platform.current_policy_permission_grants g JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
                WHERE (g.tenant_id,g.environment_id)=($1,$2) AND r.role_key='staff-owner' AND g.revoked_at IS NULL
                  AND g.permission_id !~ $4`,
              [...scope, role, without],
            );
            assert.ok(rowCount);
            await f.pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
              [...scope, colleague, role, only ?? null],
            );
            return transport(f, await sessionFor(f, colleague));
          };
          const told = async (go: Go) => {
            assert.equal(
              await find(go, 'ZK-4471'),
              await find(go, 'ZK-4472'),
              'the search leaves a hint of a file',
            );
          };
          // With the same rights as the owner the colleague finds it.
          assert.match(await find(await hold('^$'), 'ZK-4471'), /Harrow kiln/u);
          await told(await hold('^northstar\\.documents:'));
          await told(await hold(`:permission\\.${TYPE}_read$`));
          const second = randomUUID();
          const { invoke } = await staffStockCommands(f, handle);
          await invoke('legal_entity_create', {
            recordId: second,
            values: {
              [`${N}field.legal_entity_code`]: 'TWO',
              [`${N}field.legal_entity_name`]: 'Second company',
              [`${N}field.legal_entity_is_default`]: false,
              [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
            },
          });
          await told(await hold('^$', second));
          // An app with a key of its own has no sign-in here.
          const nobody = transport(f, 'x'.repeat(43));
          assert.doesNotMatch(
            await find(
              (path) =>
                nobody(path, undefined, {
                  authorization: `Bearer ${'k'.repeat(43)}`,
                }),
              'ZK-4471',
            ),
            /Harrow|manual/u,
          );

          // 4. Its login can do nothing beside.
          const login = await f.pool.query<{ may: string[] }>(
            `SELECT array_agg(p.proname::text ORDER BY p.proname) AS may FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
              WHERE n.nspname='platform' AND EXISTS (SELECT FROM aclexplode(p.proacl) a
                WHERE a.grantee=(SELECT oid FROM pg_roles WHERE rolname=$1))`,
            [FILE_READER_LOGIN],
          );
          assert.deepEqual(login.rows[0]!.may, [
            // FILE-SEARCH-2: and the same for the pages that gave no words.
            'file_pictures_back',
            'file_pictures_keep',
            'file_pictures_no_program',
            'file_pictures_take',
            'file_text_back',
            'file_text_bytes',
            'file_text_keep',
            'file_text_take',
          ]);

          // 5. A new file is read by itself; stopped, the next one waits.
          await add(record, 'second sheet.pdf', sheet('Valve QV-1204'));
          await readBy(2);
          assert.match(await find(who.visit, 'QV-1204'), /second sheet\.pdf/u);
          // FILE-SEARCH-2: this service has no limits around it, so no picture is
          // read; it says why, once, and goes on with the words of files.
          assert.equal(
            reader.output().split('FILE_PICTURES not read').length,
            2,
          );
          // The database is away for a while: it says so, stays, and goes on.
          await f.pool.query(`ALTER ROLE ${FILE_READER_LOGIN} NOLOGIN`);
          await f.pool.query(
            'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename=$1',
            [FILE_READER_LOGIN],
          );
          await wait(12_000);
          assert.ok(!reader.ended(), 'it ended: ' + reader.output());
          assert.match(reader.output(), /FILE_TEXT_READER_FAILED/u);
          await f.pool.query(`ALTER ROLE ${FILE_READER_LOGIN} LOGIN`);
          await add(record, 'after it.pdf', sheet('Gasket QG-3318'));
          await readBy(3);
          await reader.stop();
          await add(record, 'third sheet.pdf', sheet('Nozzle QN-7730'));
          await wait(6_000);
          assert.equal(await known(), 3, 'read after it was stopped');
        },
        {
          drafts: true,
          customize: {},
          initial: initialOf(
            composeSteps([
              {
                name: 'Quarry gap',
                draft: () => ({
                  kind: 'addRecordType',
                  label: 'Quarry gap',
                  companyOwnership: 'entityOwned',
                  fields: [{ label: 'Name', type: 'text', required: true }],
                }),
              },
              { name: 'Find anything', draft: readyList(FIND_SOURCE) },
            ]),
          ),
        },
      );
    } finally {
      for (const close of closing.reverse()) await close();
    }
  },
);
