"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-350 (estimate 331 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const declared_report_v2_js_1 = require("../../packages/canonical-model/src/declared-report-v2.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const map_revision_js_1 = require("../../packages/customization/src/map-revision.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const planner_map_fixture_js_1 = require("../helpers/planner-map-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
// The trunk immediately before X24 shipped the grouped Map and report readers.
const predecessor = 'f980c37c2b41e389c534b15ad2d05854827b3cca';
const ns = 'northstar.app:';
const truck = ns + 'entity.custom_truck';
const link = ns + 'relation.custom_stop_truck';
const truckTitle = ns + 'field.custom_truck_name';
const truckKind = ns + 'field.custom_truck_kind';
const companyLink = ns + 'relation.custom_stop_company';
(0, node_test_1.default)('link grouping uses scoped target reads and requires the new Map and report readers', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('link-grouped-views', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const options = {
            databaseUrl,
            tenantSlug: 'link-grouped-views',
            compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflowWithCompanyList)().release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const activate = (change) => (0, planner_map_fixture_js_1.activateMapFixtureChange)(opened.service, change);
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
                    ...planner_map_fixture_js_1.stopSetup.patches,
                    {
                        kind: 'addLink',
                        entity: planner_map_fixture_js_1.stopEntity,
                        target: truck,
                        label: 'Truck',
                    },
                    // RB-1: a link to the company master, tenant-shared physically.
                    {
                        kind: 'addLink',
                        entity: planner_map_fixture_js_1.stopEntity,
                        target: ns + 'entity.legal_entity',
                        label: 'Company',
                        required: false,
                    },
                ],
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const companyB = (0, node_crypto_1.randomUUID)();
            const other = await world.invoke('legal_entity_create', {
                recordId: companyB,
                values: {
                    [ns + 'field.legal_entity_code']: 'LINK-GROUP-B',
                    [ns + 'field.legal_entity_name']: 'Other company',
                    [ns + 'field.legal_entity_is_default']: false,
                    [ns + 'field.legal_entity_status']: ns + 'option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(other.outcome, 'succeeded');
            const a = await world.create('custom_truck', {
                name: 'Shared title',
                kind: ns + 'option.custom_truck_kind_van',
            });
            const aa = await world.create('custom_truck', {
                name: 'Shared title',
                kind: ns + 'option.custom_truck_kind_lorry',
            });
            const b = (0, node_crypto_1.randomUUID)();
            strict_1.default.equal((await world.invoke('custom_truck_create', {
                recordId: b,
                legalEntityId: companyB,
                values: { [truckTitle]: 'Private title' },
            })).outcome, 'succeeded');
            const stop = (name, sequence, truckId, company) => world.create('custom_stop', {
                name,
                day: planner_map_fixture_js_1.dispatchDay,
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
            }, {
                ...(truckId && { truck: truckId }),
                ...(company && { company }),
            });
            const first = await stop('First stop', '1', a.recordId, agent_world_js_1.COMPANY);
            const second = await stop('Second stop', '2', a.recordId, agent_world_js_1.COMPANY);
            const sameTitle = await stop('Same title stop', '3', aa.recordId);
            const none = await stop('Unassigned stop', '4');
            const restricted = await stop('Restricted stop', '5');
            // Isolate the reader's company predicate using a historical bad link
            // that the current write-side foreign key correctly refuses.
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role = replica');
                const table = (0, storage_js_1.physicalNameFor)('table', planner_map_fixture_js_1.stopEntity);
                const relation = (0, storage_js_1.physicalNameFor)('column', link + '/target-record-id');
                const change = await client.query(`UPDATE north_star_module."${table}" SET "${relation}"=$1 WHERE record_id=$2`, [b, restricted.recordId]);
                strict_1.default.equal(change.rowCount, 1);
                // RB-1: a stop whose company link names the other company's
                // master row. A link group resolves the master only inside the
                // working company, so that row's title never reaches a report.
                const companyColumn = (0, storage_js_1.physicalNameFor)('column', companyLink + '/target-record-id');
                strict_1.default.equal((await client.query(`UPDATE north_star_module."${table}" SET "${companyColumn}"=$1 WHERE record_id=$2`, [companyB, sameTitle.recordId])).rowCount, 1);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
            const { maps, reports } = await opened.service.targets();
            const mapTarget = maps.find((t) => t.frame.entityId === planner_map_fixture_js_1.stopEntity);
            const existingMap = await (0, planner_map_fixture_js_1.fixtureMapRevision)(opened.service);
            const map = (0, map_revision_js_1.draftMapRevision)(mapTarget, {
                surface: mapTarget.frame.listSurfaceId,
                kind: 'addMapViewRevision',
                label: 'Truck map',
                addressFieldId: planner_map_fixture_js_1.stopAddress,
                orderFieldId: existingMap.body.order.field.fieldId,
                direction: 'asc',
                groupFieldId: link,
            });
            const reportTarget = reports.find((t) => t.source.entityId === planner_map_fixture_js_1.stopEntity);
            const report = (0, report_revision_js_1.draftReport)(reportTarget, 'Stops by truck', index_js_1.ReportChoicesSchema.parse({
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
            }));
            const identity = await app.runtime.entry.run(manager, (view) => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
            }));
            await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(predecessor, async (run) => {
                const read = () => run(archived_runtime_process_js_1.archivedStockCountQuery, {
                    databaseUrl,
                    identity,
                    queryId: map.body.listQueryId,
                    args: { [planner_map_fixture_js_1.stopScope]: agent_world_js_1.COMPANY },
                });
                const before = await read();
                strict_1.default.equal(before.outcome, 'queried', JSON.stringify(before));
                strict_1.default.ok(before.records?.some((r) => r.recordId === first.recordId));
                for (const [revision, floor] of [
                    [map, index_js_1.LINK_GROUP_SURFACE_READER],
                    [report, declared_report_v2_js_1.REPORT_LINK_GROUP_SURFACE_READER],
                ]) {
                    await activate(revision);
                    const after = await read();
                    strict_1.default.equal(after.code, 'UNSUPPORTED_RUNTIME_CAPABILITY', JSON.stringify(after));
                    strict_1.default.match(after.message, new RegExp(`surface-manifest requires version ${floor} `, 'u'));
                }
            });
            // RB-1: three v4 pivots. `byTruck` groups by the truck link (a
            // hidden truck is Restricted); `truckKinds` also lays the truck's
            // kind out as columns, so the truck link supplies a value and stays
            // required; `byCompany` groups by the company-master link.
            const pivotReport = (label, dimension, columns) => (0, report_revision_js_1.draftReport)(reportTarget, label, index_js_1.ReportChoicesSchema.parse({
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
            }));
            const byTruck = pivotReport('Stops by truck and route', { via: [link], fieldId: truckTitle }, { fieldId: planner_map_fixture_js_1.stopRoute });
            const truckKinds = pivotReport('Stops by truck and kind', { via: [link], fieldId: truckTitle }, { via: [link], fieldId: truckKind });
            const companyOffer = reportTarget.links.find((l) => l.link.via.join() === companyLink);
            strict_1.default.ok(companyOffer?.titleFieldId, JSON.stringify(reportTarget.links.map((l) => [
                l.link.via,
                l.titleFieldId,
                l.fields.map((f) => f.operand.fieldId),
            ])));
            const byCompany = pivotReport('Stops by company and route', { via: [companyLink], fieldId: companyOffer.titleFieldId }, { fieldId: planner_map_fixture_js_1.stopRoute });
            for (const pivot of [byTruck, truckKinds, byCompany])
                strict_1.default.equal(pivot.body.version, 'grouped-report/v4');
            await activate({
                kind: 'changeSet',
                patches: [byTruck, truckKinds, byCompany],
            });
            const pivotRead = (reportId) => app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.invokeGrouped(view, {
                company: agent_world_js_1.COMPANY,
                queryId: (0, declared_report_js_1.reportQueryId)(reportId),
                parameters: {},
                pageSize: 10,
            }));
            const mapRead = (route) => app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: map.body.listQueryId,
                arguments: {
                    [planner_map_fixture_js_1.stopScope]: agent_world_js_1.COMPANY,
                    mapPage: {
                        surfaceId: map.surfaceId,
                        revisionId: map.revisionId,
                        companyId: agent_world_js_1.COMPANY,
                        ...(route !== undefined && { route }),
                    },
                },
            }));
            const reportRead = () => app.runtime.entry.run(manager, (view) => app.runtime.queryGateway.invokeGrouped(view, {
                company: agent_world_js_1.COMPANY,
                queryId: (0, declared_report_js_1.reportQueryId)(report.reportId),
                parameters: {},
                pageSize: 10,
            }));
            const scopeManager = (company) => pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL', [
                identity.tenantId,
                identity.environmentId,
                identity.principalId,
                company,
            ]);
            // The Map page and its browser check run first, unscoped, so a
            // control that reds a later read never leaves the subtest unrun.
            await scopeManager(null);
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', map.surfaceId);
            url.searchParams.set(planner_map_fixture_js_1.stopScope, agent_world_js_1.COMPANY);
            const page = await fetch(url, manager);
            const html = await page.text();
            strict_1.default.equal(page.status, 200, html.slice(-600));
            strict_1.default.match(html, /Shared title/u);
            strict_1.default.match(html, /Unassigned/u);
            strict_1.default.match(html, /Restricted/u);
            strict_1.default.equal((html.match(/class="map-route group-/gu) ?? []).length, 1);
            strict_1.default.ok(!html.includes(b));
            strict_1.default.doesNotMatch(html, /Private title/u);
            // Evidence files mode runs node:test on a GitHub runner with Chrome.
            // A local PostgreSQL run can use Playwright's installed Chromium.
            const systemChrome = (0, node_fs_1.existsSync)('/usr/bin/google-chrome');
            const hasBrowser = systemChrome || (0, node_fs_1.existsSync)(test_1.chromium.executablePath());
            await t.test('filter duplicate titles by record ID in the compact script-off Map', { skip: !process.env.GITHUB_ACTIONS && !hasBrowser }, async () => {
                const browser = await test_1.chromium.launch(systemChrome ? { channel: 'chrome' } : {});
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
                        browserPage.waitForURL((value) => value.searchParams.get('route') === a.recordId),
                        browserPage
                            .getByRole('button', { name: 'Apply filters' })
                            .click(),
                    ]);
                    const stops = browserPage.locator('.map-stops');
                    strict_1.default.equal(await stops.getByRole('link').count(), 2);
                    strict_1.default.match(await stops.innerText(), /First stop.*Shared title/u);
                    strict_1.default.doesNotMatch(await stops.innerText(), /Same title stop|Private title/u);
                }
                finally {
                    await browser.close();
                }
            });
            strict_1.default.ok((await scopeManager(agent_world_js_1.COMPANY)).rowCount);
            const { mapCoverage: coverage } = await mapRead();
            strict_1.default.ok(coverage);
            const stopsById = new Map(coverage.stops.map((stop) => [stop.recordId, stop]));
            for (const [recordId, group, ordinal] of [
                [first.recordId, a.recordId, 1],
                [second.recordId, a.recordId, 2],
                [sameTitle.recordId, aa.recordId, 1],
                [none.recordId, null, 1],
                [restricted.recordId, index_js_1.RESTRICTED_LINK_GROUP, null],
            ]) {
                const found = stopsById.get(recordId);
                strict_1.default.equal(found?.group, group);
                strict_1.default.equal(found?.ordinal, ordinal);
            }
            strict_1.default.deepEqual(coverage.linkGroups
                ?.filter((g) => g.title === 'Shared title')
                .map((g) => g.id)
                .sort(), [a.recordId, aa.recordId].sort());
            for (const route of [a.recordId, b, '']) {
                const { records } = await mapRead(route);
                strict_1.default.deepEqual(records.map((r) => r.recordId), route === a.recordId
                    ? [first.recordId, second.recordId]
                    : route === b
                        ? []
                        : [none.recordId]);
            }
            strict_1.default.ok(!JSON.stringify(coverage).includes(b));
            strict_1.default.doesNotMatch(JSON.stringify(coverage), /Private title/u);
            const grouped = await reportRead();
            strict_1.default.ok(grouped.kind === 'page', 'a report run was refused (I0: its snapshot must be read-only): ' +
                JSON.stringify(grouped));
            strict_1.default.deepEqual(grouped.groups.find((r) => r.keys[0] === a.recordId)?.keyLabels, ['Shared title']);
            strict_1.default.deepEqual(grouped.groups.find((r) => r.keys[0] === aa.recordId)?.keyLabels, ['Shared title']);
            strict_1.default.equal(grouped.groups.find((r) => r.keys[0] === a.recordId)?.cells[0]
                ?.value, '2');
            strict_1.default.equal(grouped.groups.find((r) => r.keys[0] === null)?.cells[0]?.value, '1');
            strict_1.default.equal(grouped.groups.find((r) => typeof r.keys[0] === 'object' && r.keys[0] !== null)?.cells[0]?.value, '1');
            strict_1.default.ok(!JSON.stringify(grouped).includes(b));
            strict_1.default.doesNotMatch(JSON.stringify(grouped), /Private title/u);
            // RB-1: the v4 company-master link group resolves only the working
            // company's row; the stop pointing at the other company's master
            // row is Restricted, never that company's id or name.
            const kinds = await pivotRead(truckKinds.reportId);
            strict_1.default.ok(kinds.kind === 'page', JSON.stringify(kinds));
            await scopeManager(null);
            // RB-1: grant the first-party company name as a report column to
            // the roles that read the truck's title (idempotent).
            const fieldGrant = (fieldId) => fieldId.replace(':field.', ':permission.custom_report_field_');
            strict_1.default.ok((await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id,environment_id,role_id,permission_id,resource_id)
                   SELECT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_permission_grants
                    WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL
                   ON CONFLICT (tenant_id,environment_id,role_id,permission_id) DO UPDATE SET revoked_at=NULL`, [
                identity.tenantId,
                identity.environmentId,
                fieldGrant(truckTitle),
                fieldGrant(companyOffer.titleFieldId),
                companyOffer.titleFieldId,
            ])).rowCount);
            const companies = await pivotRead(byCompany.reportId);
            strict_1.default.ok(companies.kind === 'page', JSON.stringify(companies));
            strict_1.default.ok(!JSON.stringify(companies).includes(companyB) &&
                !/Other company/u.test(JSON.stringify(companies)), 'a v4 pivot resolved another company’s master row');
            strict_1.default.deepEqual(companies.groups.map((r) => [r.keys[0], r.cells[0]?.value]), [
                [agent_world_js_1.COMPANY, '2'],
                [index_js_1.RESTRICTED_KEY, '1'],
                [null, '2'],
            ]);
            const query = ns + 'query.custom_truck_list';
            const permission = query
                .replace(':query.', ':permission.')
                .replace(/_list$/u, '_read');
            const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id', [identity.tenantId, identity.environmentId, permission]);
            strict_1.default.ok(revoked.rowCount);
            const denied = await mapRead(index_js_1.RESTRICTED_LINK_GROUP);
            strict_1.default.deepEqual(denied.mapCoverage?.linkGroups, [
                { id: index_js_1.RESTRICTED_LINK_GROUP, title: null },
            ]);
            strict_1.default.ok(denied.mapCoverage?.stops
                .filter((s) => s.group === index_js_1.RESTRICTED_LINK_GROUP)
                .every((s) => s.ordinal === null));
            strict_1.default.doesNotMatch(JSON.stringify(denied), /Shared title|Private title/u);
            const deniedReport = await reportRead();
            strict_1.default.ok(deniedReport.kind === 'page', JSON.stringify(deniedReport));
            strict_1.default.deepEqual(deniedReport.groups.map((r) => [r.keys[0], r.cells[0]?.value]), [
                [index_js_1.RESTRICTED_KEY, '4'],
                [null, '1'],
            ]);
            // RB-1: a v4 pivot grouped by the hidden truck shows it Restricted,
            // as v3 does; one whose column axis reaches through the truck link
            // needs that link, so it is unavailable, never Restricted.
            const deniedPivot = await pivotRead(byTruck.reportId);
            strict_1.default.ok(deniedPivot.kind === 'page', 'a v4 pivot grouped by a hidden link was refused instead of Restricted: ' +
                JSON.stringify(deniedPivot));
            strict_1.default.deepEqual(deniedPivot.groups.map((r) => [r.keys[0], r.cells[0]?.value]), [
                [index_js_1.RESTRICTED_KEY, '4'],
                [null, '1'],
            ]);
            strict_1.default.deepEqual(await pivotRead(truckKinds.reportId), { kind: 'unavailable' }, 'an axis through a hidden link was served: the link was not kept required');
            await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])', [
                identity.tenantId,
                identity.environmentId,
                permission,
                revoked.rows.map((r) => r.role_id),
            ]);
            const table = (0, storage_js_1.physicalNameFor)('table', planner_map_fixture_js_1.stopEntity);
            const name = (0, storage_js_1.physicalNameFor)('column', planner_map_fixture_js_1.stopName);
            await pool.query(`INSERT INTO north_star_module."${table}"
              (tenant_id,environment_id,legal_entity_id,record_id,"${name}")
              SELECT $1,$2,$3,gen_random_uuid(),'Over budget ' || n FROM generate_series(1, 513) n`, [identity.tenantId, identity.environmentId, agent_world_js_1.COMPANY]);
            const broad = await mapRead();
            strict_1.default.equal(broad.mapCoverage?.partial, true);
            const filtered = await mapRead(a.recordId);
            strict_1.default.deepEqual(filtered.records.map((r) => r.recordId), [first.recordId, second.recordId]);
            strict_1.default.equal((await mapRead(b)).records.length, 0);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
