// postgres-suite: postgres-47 (estimate 175 s)
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  LINK_GROUP_SURFACE_READER,
  RESTRICTED_KEY,
  RESTRICTED_LINK_GROUP,
  ReportChoicesSchema,
} from '../../packages/canonical-model/src/index.js';
import { reportQueryId } from '../../packages/canonical-model/src/declared-report.js';
import { REPORT_LINK_GROUP_SURFACE_READER } from '../../packages/canonical-model/src/declared-report-v2.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { draftMapRevision } from '../../packages/customization/src/map-revision.js';
import { draftReport } from '../../packages/customization/src/report-revision.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  singleTransitionApplication,
  withoutBooks,
} from '../helpers/application-before-stock-count-workflow.js';
import {
  archivedStockCountQuery,
  withArchivedCustomizationRuntime,
} from '../helpers/archived-runtime-process.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  activateMapFixtureChange,
  dispatchDay,
  fixtureMapRevision,
  stopAddress,
  stopEntity,
  stopName,
  stopScope,
  stopSetup,
} from '../helpers/planner-map-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// Refresh when assigning the merge rungs.
const predecessor = 'f980c37c2b41e389c534b15ad2d05854827b3cca';
const ns = 'northstar.app:';
const truck = ns + 'entity.custom_truck';
const link = ns + 'relation.custom_stop_truck';
const truckTitle = ns + 'field.custom_truck_name';

test(
  'link grouping uses scoped target reads and requires the new Map and report readers',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'link-grouped-views',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        // Keep the baseline readable by the archived reader so the test
        // observes the surface floor raised by each grouping revision.
        const authored = withoutBooks(firstPartyAuthored);
        delete authored.staffRoles;
        const { release: compiledApplication } =
          singleTransitionApplication(authored);
        const options = {
          databaseUrl,
          tenantSlug: 'link-grouped-views',
          compiledApplication,
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const activate = (change: unknown) =>
          activateMapFixtureChange(opened.service, change);
        const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
        try {
          await activate({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Truck',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
              },
              ...stopSetup.patches,
              {
                kind: 'addLink',
                entity: stopEntity,
                target: truck,
                label: 'Truck',
              },
            ],
          });
          const world = worldOver(app.runtime, String(connection.database));
          const companyB = randomUUID();
          const other = await world.invoke('legal_entity_create', {
            recordId: companyB,
            values: {
              [ns + 'field.legal_entity_code']: 'LINK-GROUP-B',
              [ns + 'field.legal_entity_name']: 'Other company',
              [ns + 'field.legal_entity_is_default']: false,
              [ns + 'field.legal_entity_status']:
                ns + 'option.legal_entity_status_active',
            },
          });
          assert.equal(other.outcome, 'succeeded');
          const a = await world.create('custom_truck', {
            name: 'Shared title',
          });
          const aa = await world.create('custom_truck', {
            name: 'Shared title',
          });
          const b = randomUUID();
          assert.equal(
            (
              await world.invoke('custom_truck_create', {
                recordId: b,
                legalEntityId: companyB,
                values: { [truckTitle]: 'Private title' },
              })
            ).outcome,
            'succeeded',
          );
          const stop = (name: string, sequence: string, truckId?: string) =>
            world.create(
              'custom_stop',
              {
                name,
                day: dispatchDay,
                sequence,
                address: {
                  schemaVersion: 'northstar.address-value/v1',
                  text: name,
                  pin: {
                    kind: 'user',
                    latitude: '53.51',
                    longitude: '-113.53',
                  },
                },
              },
              truckId ? { truck: truckId } : {},
            );
          const first = await stop('First stop', '1', a.recordId);
          const second = await stop('Second stop', '2', a.recordId);
          const sameTitle = await stop('Same title stop', '3', aa.recordId);
          const none = await stop('Unassigned stop', '4');
          const restricted = await stop('Restricted stop', '5');
          // Isolate the reader's company predicate using a historical bad link
          // that the current write-side foreign key correctly refuses.
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            const table = physicalNameFor('table', stopEntity);
            const relation = physicalNameFor(
              'column',
              link + '/target-record-id',
            );
            const change = await client.query(
              `UPDATE north_star_module."${table}" SET "${relation}"=$1 WHERE record_id=$2`,
              [b, restricted.recordId],
            );
            assert.equal(change.rowCount, 1);
            await client.query('COMMIT');
          } finally {
            client.release();
          }

          const { maps, reports } = await opened.service.targets();
          const mapTarget = maps!.find((t) => t.frame.entityId === stopEntity)!;
          const existingMap = await fixtureMapRevision(opened.service);
          const map = draftMapRevision(mapTarget, {
            surface: mapTarget.frame.listSurfaceId,
            kind: 'addMapViewRevision',
            label: 'Truck map',
            addressFieldId: stopAddress,
            orderFieldId: existingMap.body.order.field.fieldId,
            direction: 'asc',
            groupFieldId: link,
          });
          const reportTarget = reports!.find(
            (t) => t.source.entityId === stopEntity,
          )!;
          const report = draftReport(
            reportTarget,
            'Stops by truck',
            ReportChoicesSchema.parse({
              dimensions: [{ kind: 'link', via: [link], fieldId: truckTitle }],
              measures: [
                {
                  kind: 'inline',
                  measureId: ns + 'measure.custom_count',
                  label: 'Count',
                  operator: { kind: 'count' },
                },
              ],
              filters: [],
              outputs: [{ kind: 'table' }],
            }),
          );
          const identity = await app.runtime.entry.run(manager, (view) => ({
            tenantId: view.tenantId,
            environmentId: view.environmentId,
            principalId: view.principalId,
          }));
          await withArchivedCustomizationRuntime(predecessor, async (run) => {
            const read = () =>
              run(archivedStockCountQuery, {
                databaseUrl,
                identity,
                queryId: map.body.listQueryId,
                args: { [stopScope]: COMPANY },
              }) as Promise<{
                outcome: string;
                records?: { recordId: string }[];
                code?: string;
                message?: string;
              }>;
            const before = await read();
            assert.equal(before.outcome, 'queried', JSON.stringify(before));
            assert.ok(
              before.records?.some((r) => r.recordId === first.recordId),
            );
            for (const [revision, floor] of [
              [map, LINK_GROUP_SURFACE_READER],
              [report, REPORT_LINK_GROUP_SURFACE_READER],
            ] as const) {
              await activate(revision);
              const after = await read();
              assert.equal(
                after.code,
                'UNSUPPORTED_RUNTIME_CAPABILITY',
                JSON.stringify(after),
              );
              assert.match(
                after.message!,
                new RegExp(`surface-manifest requires version ${floor} `, 'u'),
              );
            }
          });

          const mapRead = (route?: string) =>
            app.runtime.entry.run(manager, (view) =>
              app.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: map.body.listQueryId,
                arguments: {
                  [stopScope]: COMPANY,
                  mapPage: {
                    surfaceId: map.surfaceId,
                    revisionId: map.revisionId,
                    companyId: COMPANY,
                    ...(route !== undefined && { route }),
                  },
                },
              }),
            );
          const reportRead = () =>
            app.runtime.entry.run(manager, (view) =>
              app.runtime.queryGateway.invokeGrouped(view, {
                company: COMPANY,
                queryId: reportQueryId(report.reportId),
                parameters: {},
                pageSize: 10,
              }),
            );
          const scopeManager = (company: string | null) =>
            pool.query(
              'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL',
              [
                identity.tenantId,
                identity.environmentId,
                identity.principalId,
                company,
              ],
            );
          assert.ok((await scopeManager(COMPANY)).rowCount);
          const { mapCoverage: coverage } = await mapRead();
          assert.ok(coverage);
          const stopsById = new Map(
            coverage.stops.map((stop) => [stop.recordId, stop]),
          );
          for (const [recordId, group, ordinal] of [
            [first.recordId, a.recordId, 1],
            [second.recordId, a.recordId, 2],
            [sameTitle.recordId, aa.recordId, 1],
            [none.recordId, null, 1],
            [restricted.recordId, RESTRICTED_LINK_GROUP, null],
          ] as const) {
            const found = stopsById.get(recordId);
            assert.equal(found?.group, group);
            assert.equal(found?.ordinal, ordinal);
          }
          assert.deepEqual(
            coverage.linkGroups
              ?.filter((g) => g.title === 'Shared title')
              .map((g) => g.id)
              .sort(),
            [a.recordId, aa.recordId].sort(),
          );
          for (const route of [a.recordId, b, '']) {
            const { records } = await mapRead(route);
            assert.deepEqual(
              records.map((r) => r.recordId),
              route === a.recordId
                ? [first.recordId, second.recordId]
                : route === b
                  ? []
                  : [none.recordId],
            );
          }
          assert.ok(!JSON.stringify(coverage).includes(b));
          assert.doesNotMatch(JSON.stringify(coverage), /Private title/u);
          const grouped = await reportRead();
          assert.ok(grouped.kind === 'page', JSON.stringify(grouped));
          assert.deepEqual(
            grouped.groups.find((r) => r.keys[0] === a.recordId)?.keyLabels,
            ['Shared title'],
          );
          assert.deepEqual(
            grouped.groups.find((r) => r.keys[0] === aa.recordId)?.keyLabels,
            ['Shared title'],
          );
          assert.equal(
            grouped.groups.find((r) => r.keys[0] === a.recordId)?.cells[0]
              ?.value,
            '2',
          );
          assert.equal(
            grouped.groups.find((r) => r.keys[0] === null)?.cells[0]?.value,
            '1',
          );
          assert.equal(
            grouped.groups.find(
              (r) => typeof r.keys[0] === 'object' && r.keys[0] !== null,
            )?.cells[0]?.value,
            '1',
          );
          assert.ok(!JSON.stringify(grouped).includes(b));
          assert.doesNotMatch(JSON.stringify(grouped), /Private title/u);

          await scopeManager(null);
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', map.surfaceId);
          url.searchParams.set(stopScope, COMPANY);
          const page = await fetch(url, manager);
          const html = await page.text();
          assert.equal(page.status, 200, html.slice(-600));
          assert.match(html, /Shared title/u);
          assert.match(html, /Unassigned/u);
          assert.match(html, /Restricted/u);
          assert.equal(
            (html.match(/class="map-route group-/gu) ?? []).length,
            1,
          );
          assert.ok(!html.includes(b));
          assert.doesNotMatch(html, /Private title/u);
          // Evidence files mode runs node:test on a GitHub runner with Chrome.
          // A local PostgreSQL run can use Playwright's installed Chromium.
          const systemChrome = existsSync('/usr/bin/google-chrome');
          const hasBrowser =
            systemChrome || existsSync(chromium.executablePath());
          await t.test(
            'filter duplicate titles by record ID in the compact script-off Map',
            { skip: !process.env.GITHUB_ACTIONS && !hasBrowser },
            async () => {
              const browser = await chromium.launch(
                systemChrome ? { channel: 'chrome' } : {},
              );
              try {
                const context = await browser.newContext({
                  javaScriptEnabled: false,
                  viewport: { width: 390, height: 844 },
                });
                await context.addCookies([
                  {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                  },
                ]);
                const browserPage = await context.newPage();
                await browserPage.goto(url.href);
                await browserPage
                  .getByRole('combobox', { name: 'Truck' })
                  .selectOption(a.recordId);
                await Promise.all([
                  browserPage.waitForURL(
                    (value) => value.searchParams.get('route') === a.recordId,
                  ),
                  browserPage
                    .getByRole('button', { name: 'Apply filters' })
                    .click(),
                ]);
                const stops = browserPage.locator('.map-stops');
                assert.equal(await stops.getByRole('link').count(), 2);
                assert.match(
                  await stops.innerText(),
                  /First stop.*Shared title/u,
                );
                assert.doesNotMatch(
                  await stops.innerText(),
                  /Same title stop|Private title/u,
                );
              } finally {
                await browser.close();
              }
            },
          );

          const query = ns + 'query.custom_truck_list';
          const permission = query
            .replace(':query.', ':permission.')
            .replace(/_list$/u, '_read');
          const revoked = await pool.query<{ role_id: string }>(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id',
            [identity.tenantId, identity.environmentId, permission],
          );
          assert.ok(revoked.rowCount);
          const denied = await mapRead(RESTRICTED_LINK_GROUP);
          assert.deepEqual(denied.mapCoverage?.linkGroups, [
            { id: RESTRICTED_LINK_GROUP, title: null },
          ]);
          assert.ok(
            denied.mapCoverage?.stops
              .filter((s) => s.group === RESTRICTED_LINK_GROUP)
              .every((s) => s.ordinal === null),
          );
          assert.doesNotMatch(
            JSON.stringify(denied),
            /Shared title|Private title/u,
          );
          const deniedReport = await reportRead();
          assert.ok(deniedReport.kind === 'page', JSON.stringify(deniedReport));
          assert.deepEqual(
            deniedReport.groups.map((r) => [r.keys[0], r.cells[0]?.value]),
            [
              [RESTRICTED_KEY, '4'],
              [null, '1'],
            ],
          );
          await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
            [
              identity.tenantId,
              identity.environmentId,
              permission,
              revoked.rows.map((r) => r.role_id),
            ],
          );
          const table = physicalNameFor('table', stopEntity);
          const name = physicalNameFor('column', stopName);
          await pool.query(
            `INSERT INTO north_star_module."${table}"
              (tenant_id,environment_id,legal_entity_id,record_id,"${name}")
              SELECT $1,$2,$3,gen_random_uuid(),'Over budget ' || n FROM generate_series(1, 513) n`,
            [identity.tenantId, identity.environmentId, COMPANY],
          );
          const broad = await mapRead();
          assert.equal(broad.mapCoverage?.partial, true);
          const filtered = await mapRead(a.recordId);
          assert.deepEqual(
            filtered.records.map((r) => r.recordId),
            [first.recordId, second.recordId],
          );
          assert.equal((await mapRead(b)).records.length, 0);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
