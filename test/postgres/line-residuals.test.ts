// postgres-suite: postgres-30 (estimate 150 s)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import type { Pool } from 'pg';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  AddressProjectionSchema,
  canonicalize,
  LINE_ADDRESS_READER,
  SavedAddressSchema,
} from '@north-star/canonical-model';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type {
  ProjectionManifestEnvelope,
  ReleaseManifestEnvelope,
} from '../../packages/compiler/src/index.js';
import { FakeAddressProvider } from '../../packages/postgres-provider/src/address-provider.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  withEphemeralPostgres,
  LINEAGE_INSTALL_VOLUME,
} from '../helpers/postgres.js';

const ns = 'northstar.app';
const header = 'custom_shipment';
const entity = ns + ':entity.' + header;
const tables = [header + '_lines', header + '_packages'];
const field = (local: string) => ns + ':field.' + local + '_arrival';
const headers = { cookie: 'northstar-demo-actor=manager' };
const site = (text: string) => ({
  schemaVersion: 'northstar.address-value/v1',
  text,
  city: 'Calgary',
});

test(
  'line addresses inherit the header guard and spend only their stored company’s quota for a distinct source',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-residuals',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          tenantSlug: 'line-residuals',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const draft = await opened.service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Shipment',
                  companyOwnership: 'entityOwned',
                  fields: [{ label: 'Name', type: 'text' }],
                },
                ...['Stops', 'Packages'].map((label) => ({
                  kind: 'addLineTable',
                  entity,
                  label,
                  fields: [{ label: 'Description', type: 'text' }],
                })),
                ...tables.map((local) => ({
                  kind: 'addAddressField',
                  schemaVersion: 'v6',
                  entity: ns + ':entity.' + local,
                  fieldId: field(local),
                  label: 'Arrival',
                  required: false,
                })),
                {
                  kind: 'declareLifecycle',
                  entity,
                  initial: 'Draft',
                  states: [{ label: 'Draft' }, { label: 'Posted' }],
                  transitions: [{ label: 'Post', from: 'Draft', to: 'Posted' }],
                },
              ],
            },
            'visualBuilder',
          );
          assert.equal(draft.status, 'drafted', JSON.stringify(draft));
          if (draft.status !== 'drafted') return;
          await opened.service.approve(draft.patchId);
          await opened.service.activate(draft.patchId);
          await t.test(
            'a line Address refuses an understated surface reader floor',
            (floorTest) =>
              app.runtime.entry.run({ headers }, (view) =>
                assertUnderstatedFloor(
                  floorTest,
                  pool,
                  options.databaseUrl,
                  view,
                ),
              ),
          );
          const world = worldOver(app.runtime, String(connection.database));
          const other = randomUUID();
          await world.invoke('legal_entity_create', {
            recordId: other,
            values: {
              [ns + ':field.legal_entity_code']: 'LINE-B',
              [ns + ':field.legal_entity_name']: 'Company B',
              [ns + ':field.legal_entity_is_default']: false,
              [ns + ':field.legal_entity_status']:
                ns + ':option.legal_entity_status_active',
            },
          });
          const first = await world.create(header, { name: 'First' });
          const second = await world.create(header, { name: 'Second' });
          const gateway = app.runtime.addresses;
          const account = (company: string) =>
            app.runtime.entry.run({ headers }, (view) =>
              gateway.configure(view, company, {
                provider: 'fake',
                account: 'dispatch',
                enrichment: true,
                calls: 1,
                budgetMicros: 0,
                enabled: true,
              }),
            );
          const installationId = await account(COMPANY);
          assert.ok(installationId);
          const otherInstallation = await account(other);
          assert.ok(otherInstallation);
          const locateFor = { companyId: COMPANY, installationId };
          const calls = t.mock.method(FakeAddressProvider.prototype, 'geocode');
          const suggestions = t.mock.method(
            FakeAddressProvider.prototype,
            'suggest',
          );
          const work = () =>
            app.runtime.entry.run({ headers }, (view) => gateway.workOne(view));
          const create = (
            local: string,
            parent: string,
            text: string,
            lineNumber = '1',
          ) =>
            world.create(
              local,
              {
                description: 'Arrival',
                line_number: lineNumber,
                arrival: { ...site(text), locateFor },
              },
              { parent },
            );
          const stop = await create(
            tables[0]!,
            first.recordId,
            '11 River Road',
          );
          const post = await world.invoke(header + '_action_post', {
            recordId: first.recordId,
            expectedRevision: first.revision,
          });
          assert.equal(post.outcome, 'succeeded');
          await t.test(
            'a geocode after posting updates only the enrichment',
            async () => {
              const local = tables[0]!;
              const before = await world.read(local, stop.recordId);
              assert.equal(before.revision, stop.revision);
              assert.equal(await work(), true);
              assert.equal(calls.mock.callCount(), 1);
              assert.deepEqual(await world.read(local, stop.recordId), before);
              const enrichment = await pool.query(
                "SELECT 1 FROM platform.address_geocodes WHERE record_id=$1 AND field_id=$2 AND state='ready'",
                [stop.recordId, field(local)],
              );
              assert.equal(enrichment.rowCount, 1);
            },
          );
          const copy = await create(
            tables[1]!,
            second.recordId,
            '11 River Road',
          );
          assert.equal(await work(), true);
          assert.equal(calls.mock.callCount(), 1, 'copy spent a second call');
          const rows = await pool.query(
            "SELECT latitude,longitude,expires_at FROM platform.address_geocodes WHERE record_id = ANY($1::uuid[]) AND state='ready' ORDER BY created_at",
            [[stop.recordId, copy.recordId]],
          );
          assert.equal(rows.rowCount, 2);
          assert.deepEqual(
            rows.rows[0],
            rows.rows[1],
            'copy must preserve original expiry',
          );
          for (const [index, stored] of [stop, copy].entries()) {
            const local = tables[index]!;
            const row = await world.read(local, stored.recordId);
            assert.equal(row.revision, stored.revision);
            assert.equal(
              SavedAddressSchema.parse(row.values[field(local)]).text,
              '11 River Road',
            );
            assert.equal(
              SavedAddressSchema.parse(row.values[field(local)]).pin,
              undefined,
            );
            for (const [i, parent] of [first, second].entries()) {
              const records = await world.list(
                ns + ':query.' + local + '_list',
                {
                  parentScope: {
                    relationId: ns + ':relation.' + local + '_parent',
                    recordId: parent.recordId,
                  },
                },
              );
              assert.deepEqual(
                records.map((r) => r.recordId),
                i === index ? [stored.recordId] : [],
              );
            }
          }
          const same = await world.invoke(tables[1] + '_update', {
            recordId: copy.recordId,
            expectedRevision: copy.revision,
            patch: {
              [field(tables[1]!)]: { ...site('11 River Road'), locateFor },
            },
          });
          assert.equal(same.outcome, 'succeeded');
          assert.equal(
            await work(),
            false,
            'unchanged address queued a geocode',
          );
          const limited = await create(
            tables[0]!,
            second.recordId,
            '22 Lake Road',
          );
          assert.equal(await work(), true);
          assert.equal(calls.mock.callCount(), 1);
          const stored = await world.read(tables[0]!, limited.recordId);
          assert.equal(
            SavedAddressSchema.parse(stored.values[field(tables[0]!)]).text,
            '22 Lake Road',
          );
          // Only the first line table is rendered in the document grid.
          await create(tables[0]!, second.recordId, '11 River Road', '2');
          assert.equal(await work(), true);
          assert.equal(calls.mock.callCount(), 1);
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', ns + ':surface.' + header + '_form');
          url.searchParams.set('record', second.recordId);
          url.searchParams.set(
            ns + ':parameter.' + header + '_get_legal_entity_scope',
            COMPANY,
          );
          const response = await fetch(url, { headers });
          const html = await response.text();
          assert.equal(response.status, 200, html.slice(0, 1000));
          assert.ok(html.includes('<small role="status">Pinned</small>'));
          assert.ok(
            html.includes('<small role="status">Map unavailable</small>'),
          );
          for (const coordinate of [
            rows.rows[0].latitude,
            rows.rows[0].longitude,
          ])
            assert.ok(
              !html.includes(Number(coordinate).toFixed(5)),
              'the line editor displayed a provider coordinate',
            );
          assert.ok(
            html.includes('data-record="' + limited.recordId + '"') &&
              html.includes('data-parent="' + second.recordId + '"'),
          );
          await assert.rejects(
            world.invoke(tables[0] + '_update', {
              recordId: stop.recordId,
              expectedRevision: stop.revision,
              patch: {
                [field(tables[0]!)]: {
                  ...site('33 Hill Road'),
                  pin: { kind: 'user', latitude: '1', longitude: '2' },
                },
              },
            }),
            { code: 'MODULE_OPERATION_PRECONDITION_REFUSED' },
          );
          await app.runtime.entry.run({ headers }, async (view) => {
            const b = AddressProjectionSchema.parse(
              view.projections.connector?.payload,
            ).bindings.find((v) => v.fieldId === field(tables[0]!))!;
            await assert.rejects(
              gateway.suggest(
                view,
                {
                  fieldId: b.fieldId,
                  recordId: stop.recordId,
                  companyId: COMPANY,
                },
                b.suggestQueryId,
                'River',
                randomUUID(),
              ),
              { code: 'MODULE_OPERATION_PRECONDITION_REFUSED' },
            );
          });
          const otherHeader = randomUUID();
          const createInOther = (
            local: string,
            recordId: string,
            values: Record<string, ImmutableJsonValue>,
            relations: Record<string, string> = {},
          ) =>
            world.invoke(local + '_create', {
              recordId,
              legalEntityId: other,
              values,
              relations,
            });
          assert.equal(
            (
              await createInOther(header, otherHeader, {
                [ns + ':field.' + header + '_name']: 'Other shipment',
              })
            ).outcome,
            'succeeded',
          );
          const bLine = randomUUID();
          const local = tables[0]!;
          assert.equal(
            (
              await createInOther(
                local,
                bLine,
                {
                  [ns + ':field.' + local + '_description']: 'Other stop',
                  [ns + ':field.' + local + '_line_number']: '1',
                  [field(local)]: {
                    ...site('11 River Road'),
                    locateFor: {
                      companyId: other,
                      installationId: otherInstallation,
                    },
                  },
                },
                { [ns + ':relation.' + local + '_parent']: otherHeader },
              )
            ).outcome,
            'succeeded',
          );
          assert.equal(await work(), true);
          assert.equal(
            calls.mock.callCount(),
            2,
            'B reused a pin charged to A',
          );
          const { tenantId, environmentId, principalId } =
            await app.runtime.entry.run({ headers }, async (view) => ({
              tenantId: view.tenantId,
              environmentId: view.environmentId,
              principalId: view.principalId,
            }));
          const scoped = await pool.query(
            'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL',
            [tenantId, environmentId, principalId, other],
          );
          assert.ok(scoped.rowCount);
          await app.runtime.entry.run({ headers }, async (view) => {
            assert.ok(
              (await gateway.installations(view)).some(
                (i) => i.companyId === other,
              ),
            );
            const b = AddressProjectionSchema.parse(
              view.projections.connector?.payload,
            ).bindings.find((v) => v.fieldId === field(tables[0]!))!;
            const t = {
              fieldId: b.fieldId,
              recordId: limited.recordId,
              companyId: other,
            };
            const read = (recordId: string) =>
              app.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: b.recordQueryId,
                arguments: {
                  recordId,
                  [ns + ':parameter.' + tables[0] + '_get_legal_entity_scope']:
                    other,
                },
              });
            assert.equal((await read(bLine)).records[0]?.recordId, bLine);
            assert.deepEqual((await read(limited.recordId)).records, []);
            await assert.rejects(gateway.pin(view, t, b.mapQueryId));
            await assert.rejects(
              gateway.suggest(view, t, b.suggestQueryId, 'Lake', randomUUID()),
            );
            await assert.rejects(
              gateway.suggest(
                view,
                { ...t, recordId: '', parentRecordId: second.recordId },
                b.suggestQueryId,
                'Lake',
                randomUUID(),
              ),
            );
          });
          await assert.rejects(
            world.invoke(tables[0] + '_update', {
              recordId: limited.recordId,
              expectedRevision: stored.revision,
              patch: { [field(tables[0]!)]: { ...site('Foreign'), locateFor } },
            }),
          );
          assert.equal(await work(), false);
          assert.equal(calls.mock.callCount(), 2);
          assert.equal(suggestions.mock.callCount(), 0);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

async function assertUnderstatedFloor(
  t: TestContext,
  admin: Pool,
  databaseUrl: string,
  view: RequestRuntimeView,
): Promise<void> {
  const rootHash = view.release.contentHash;
  const surfaceHash = view.projections.surface.artifactRoot;
  const artifacts = await admin.query<{
    content_hash: string;
    domain_tag: string;
    canonical_bytes: Buffer;
  }>(
    'SELECT content_hash, domain_tag, canonical_bytes FROM platform.release_artifact_blobs WHERE content_hash = ANY($1::text[])',
    [[rootHash, surfaceHash]],
  );
  const root = artifacts.rows.find((row) => row.content_hash === rootHash);
  const surface = artifacts.rows.find(
    (row) => row.content_hash === surfaceHash,
  );
  assert.ok(root && surface);

  const encode = (manifest: unknown, domain: string) => {
    const bytes = Buffer.from(canonicalize(manifest));
    const hash = createHash('sha256')
      .update(domain)
      .update('\0')
      .update(bytes)
      .digest('hex');
    return { bytes, hash };
  };
  const surfaceManifest = JSON.parse(
    surface.canonical_bytes.toString(),
  ) as ProjectionManifestEnvelope;
  assert.equal(
    surfaceManifest.requiredRuntimeCapability.minimumVersion,
    LINE_ADDRESS_READER,
  );
  surfaceManifest.requiredRuntimeCapability.minimumVersion =
    LINE_ADDRESS_READER - 1;
  const forgedSurface = encode(surfaceManifest, surface.domain_tag);
  const releaseManifest = JSON.parse(
    root.canonical_bytes.toString(),
  ) as ReleaseManifestEnvelope;
  const reference = releaseManifest.projections.find(
    (p) => p.artifactRoot === surfaceHash,
  );
  assert.ok(reference);
  reference.requiredRuntimeCapability =
    surfaceManifest.requiredRuntimeCapability;
  reference.artifactRoot = forgedSurface.hash;
  releaseManifest.artifactClosure = releaseManifest.artifactClosure
    .map((hash) => (hash === surfaceHash ? forgedSurface.hash : hash))
    .sort();
  const forgedRoot = encode(releaseManifest, root.domain_tag);
  const replacements = new Map([
    [rootHash, forgedRoot],
    [surfaceHash, forgedSurface],
  ]);

  // Keep the release in PostgreSQL intact and substitute just the two
  // manifests and their hashes in the rows delivered to the reader.
  const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 1);
  runtimePool.on('connect', (client) => {
    const query = client.query.bind(client);
    t.mock.method(
      client,
      'query',
      async (sql: string, parameters?: unknown[]) => {
        const result = await query<{
          release_content_hash?: string;
          artifact_content_hash?: string;
          artifact_canonical_bytes?: Buffer;
        }>(sql, parameters);
        for (const row of result.rows) {
          if (row.release_content_hash !== rootHash) continue;
          row.release_content_hash = forgedRoot.hash;
          const replacement = replacements.get(row.artifact_content_hash ?? '');
          if (replacement) {
            row.artifact_content_hash = replacement.hash;
            row.artifact_canonical_bytes = replacement.bytes;
          }
        }
        return result;
      },
    );
  });
  try {
    await assert.rejects(
      new PostgresRequestRuntimeViewService(runtimePool).load(
        trustedContextForRequestRuntimeView(view),
      ),
      {
        code: 'MALFORMED_REQUIRED_PROJECTION',
        message: 'A line Address requires the line Address surface reader.',
      },
      'reader accepted a line Address below its surface floor',
    );
  } finally {
    await runtimePool.end();
  }
}
