// postgres-suite: postgres-350 (estimate 331 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { applicationBeforeStockCountWorkflowWithCompanyList } from '../helpers/application-before-stock-count-workflow.js';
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
  archivedStockCountQuery,
  withArchivedCustomizationRuntime,
} from '../helpers/archived-runtime-process.js';
import {
  activateMapFixtureChange,
  dispatchDay,
  fixtureMapRevision,
  stopAddress,
  stopEntity,
  stopName,
  stopRoute,
  stopScope,
  stopSetup,
} from '../helpers/planner-map-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// The trunk immediately before X24 shipped the grouped Map and report readers.
const predecessor = 'f980c37c2b41e389c534b15ad2d05854827b3cca';
const ns = 'northstar.app:';
const truck = ns + 'entity.custom_truck';
const link = ns + 'relation.custom_stop_truck';
const truckTitle = ns + 'field.custom_truck_name';
const truckKind = ns + 'field.custom_truck_kind';
const companyLink = ns + 'relation.custom_stop_company';

test(
  'link grouping uses scoped target reads and requires the new Map and report readers',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'link-grouped-views',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const options = {
          databaseUrl,
          tenantSlug: 'link-grouped-views',
          compiledApplication:
            applicationBeforeStockCountWorkflowWithCompanyList().release,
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
                fields: [
                  { label: 'Name', type: 'text', required: true },
                  { label: 'Kind', type: 'choice', options: ['Van', 'Lorry'] },
                ],
              },
              ...stopSetup.patches,
              {
                kind: 'addLink',
                entity: stopEntity,
                target: truck,
                label: 'Truck',
              },
              // RB-1: a link to the company master, tenant-shared physically.
              {
                kind: 'addLink',
                entity: stopEntity,
                target: ns + 'entity.legal_entity',
                label: 'Company',
                required: false,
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
            kind: ns + 'option.custom_truck_kind_van',
          });
          const aa = await world.create('custom_truck', {
            name: 'Shared title',
            kind: ns + 'option.custom_truck_kind_lorry',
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
          const stop = (
            name: string,
            sequence: string,
            truckId?: string,
            company?: string,
          ) =>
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
              {
                ...(truckId && { truck: truckId }),
                ...(company && { company }),
              },
            );
          const first = await stop('First stop', '1', a.recordId, COMPANY);
          const second = await stop('Second stop', '2', a.recordId, COMPANY);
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
            // RB-1: a stop whose company link names the other company's
            // master row. A link group resolves the master only inside the
            // working company, so that row's title never reaches a report.
            const companyColumn = physicalNameFor(
              'column',
              companyLink + '/target-record-id',
            );
            assert.equal(
              (
                await client.query(
                  `UPDATE north_star_module."${table}" SET "${companyColumn}"=$1 WHERE record_id=$2`,
                  [companyB, sameTitle.recordId],
                )
              ).rowCount,
              1,
            );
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

          // RB-1: three v4 pivots. `byTruck` groups by the truck link (a
          // hidden truck is Restricted); `truckKinds` also lays the truck's
          // kind out as columns, so the truck link supplies a value and stays
          // required; `byCompany` groups by the company-master link.
          const pivotReport = (
            label: string,
            dimension: { via: string[]; fieldId: string },
            columns: { via?: string[]; fieldId: string },
          ) =>
            draftReport(
              reportTarget,
              label,
              ReportChoicesSchema.parse({
                dimensions: [{ kind: 'link', ...dimension }],
                columns: { kind: 'direct', ...columns },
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
          const byTruck = pivotReport(
            'Stops by truck and route',
            { via: [link], fieldId: truckTitle },
            { fieldId: stopRoute },
          );
          const truckKinds = pivotReport(
            'Stops by truck and kind',
            { via: [link], fieldId: truckTitle },
            { via: [link], fieldId: truckKind },
          );
          const companyOffer = reportTarget.links.find(
            (l) => l.link.via.join() === companyLink,
          );
          assert.ok(
            companyOffer?.titleFieldId,
            JSON.stringify(
              reportTarget.links.map((l) => [
                l.link.via,
                l.titleFieldId,
                l.fields.map((f) => f.operand.fieldId),
              ]),
            ),
          );
          const byCompany = pivotReport(
            'Stops by company and route',
            { via: [companyLink], fieldId: companyOffer.titleFieldId },
            { fieldId: stopRoute },
          );
          for (const pivot of [byTruck, truckKinds, byCompany])
            assert.equal(pivot.body.version, 'grouped-report/v4');
          await activate({
            kind: 'changeSet',
            patches: [byTruck, truckKinds, byCompany],
          });
          const pivotRead = (reportId: string) =>
            app.runtime.entry.run(manager, (view) =>
              app.runtime.queryGateway.invokeGrouped(view, {
                company: COMPANY,
                queryId: reportQueryId(reportId),
                parameters: {},
                pageSize: 10,
              }),
            );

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
          // The Map page and its browser check run first, unscoped, so a
          // control that reds a later read never leaves the subtest unrun.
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
          assert.ok(
            grouped.kind === 'page',
            'a report run was refused (I0: its snapshot must be read-only): ' +
              JSON.stringify(grouped),
          );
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
          // RB-1: the v4 company-master link group resolves only the working
          // company's row; the stop pointing at the other company's master
          // row is Restricted, never that company's id or name.
          const kinds = await pivotRead(truckKinds.reportId);
          assert.ok(kinds.kind === 'page', JSON.stringify(kinds));

          await scopeManager(null);
          // RB-1: grant the first-party company name as a report column to
          // the roles that read the truck's title (idempotent).
          const fieldGrant = (fieldId: string) =>
            fieldId.replace(':field.', ':permission.custom_report_field_');
          assert.ok(
            (
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants (tenant_id,environment_id,role_id,permission_id,resource_id)
                   SELECT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_permission_grants
                    WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL
                   ON CONFLICT (tenant_id,environment_id,role_id,permission_id) DO UPDATE SET revoked_at=NULL`,
                [
                  identity.tenantId,
                  identity.environmentId,
                  fieldGrant(truckTitle),
                  fieldGrant(companyOffer.titleFieldId),
                  companyOffer.titleFieldId,
                ],
              )
            ).rowCount,
          );
          const companies = await pivotRead(byCompany.reportId);
          assert.ok(companies.kind === 'page', JSON.stringify(companies));
          assert.ok(
            !JSON.stringify(companies).includes(companyB) &&
              !/Other company/u.test(JSON.stringify(companies)),
            'a v4 pivot resolved another company’s master row',
          );
          assert.deepEqual(
            companies.groups.map((r) => [r.keys[0], r.cells[0]?.value]),
            [
              [COMPANY, '2'],
              [RESTRICTED_KEY, '1'],
              [null, '2'],
            ],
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
          // RB-1: a v4 pivot grouped by the hidden truck shows it Restricted,
          // as v3 does; one whose column axis reaches through the truck link
          // needs that link, so it is unavailable, never Restricted.
          const deniedPivot = await pivotRead(byTruck.reportId);
          assert.ok(
            deniedPivot.kind === 'page',
            'a v4 pivot grouped by a hidden link was refused instead of Restricted: ' +
              JSON.stringify(deniedPivot),
          );
          assert.deepEqual(
            deniedPivot.groups.map((r) => [r.keys[0], r.cells[0]?.value]),
            [
              [RESTRICTED_KEY, '4'],
              [null, '1'],
            ],
          );
          assert.deepEqual(
            await pivotRead(truckKinds.reportId),
            { kind: 'unavailable' },
            'an axis through a hidden link was served: the link was not kept required',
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
