"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-169 (estimate 457 s)
require("../helpers/use-orders-design.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const planner_map_fixture_js_1 = require("../helpers/planner-map-fixture.js");
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
const catalog_parse_count_js_1 = require("../../packages/runtime/src/catalog-parse-count.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const map_viewport_js_1 = require("../../packages/canonical-model/src/map-viewport.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const map_revision_js_1 = require("../../packages/customization/src/map-revision.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const postgres_js_1 = require("../helpers/postgres.js");
// This is the serving binary at the preceding main tip. Refresh it when assigning the merge rungs.
const predecessor = '44c4b6aca1bd03fa44038188f72c6764a56da2dc';
(0, node_test_1.default)('serve a published Map through the dispatcher’s collection, connector and preceding reader', { timeout: 900_000 }, async (t) => {
    // Count rows returned by PostgreSQL, before the application applies its work ceiling.
    const query = pg_1.default.Client.prototype.query;
    const candidateReads = [];
    t.mock.method(pg_1.default.Client.prototype, 'query', function (...args) {
        const response = Reflect.apply(query, this, args);
        if (typeof args[0] !== 'string' || !args[0].includes('AS map_ordinal'))
            return response;
        return response.then((result) => {
            candidateReads.push(result.rows.length);
            return result;
        });
    });
    await (0, postgres_js_1.withEphemeralPostgres)('planner-map', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const options = { databaseUrl, tenantSlug: 'planner-map' };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const customize = await (0, composition_root_js_1.openCustomizeService)(options);
        const activate = (change) => (0, planner_map_fixture_js_1.activateMapFixtureChange)(customize.service, change);
        try {
            await activate(planner_map_fixture_js_1.stopSetup);
            const revision = await (0, planner_map_fixture_js_1.fixtureMapRevision)(customize.service);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database)), other = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('legal_entity_create', {
                recordId: other,
                values: {
                    'northstar.app:field.legal_entity_code': 'MAP-B',
                    'northstar.app:field.legal_entity_name': 'Map company B',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded');
            async function stop(company, label, latitude, sequence = '2', route = planner_map_fixture_js_1.northRoute, day = planner_map_fixture_js_1.dispatchDay) {
                const recordId = (0, node_crypto_1.randomUUID)(), saved = await world.invoke('custom_stop_create', {
                    recordId,
                    legalEntityId: company,
                    values: {
                        [planner_map_fixture_js_1.stopName]: label,
                        [planner_map_fixture_js_1.stopSequence]: sequence,
                        [planner_map_fixture_js_1.stopRoute]: route,
                        [planner_map_fixture_js_1.stopDay]: day,
                        [planner_map_fixture_js_1.stopAddress]: {
                            schemaVersion: 'northstar.address-value/v1',
                            text: label,
                            pin: { kind: 'user', latitude, longitude: '-113.5' },
                        },
                    },
                });
                strict_1.default.equal(saved.outcome, 'succeeded');
                return recordId;
            }
            const alpha = await stop(agent_world_js_1.COMPANY, 'North warehouse', '53.52'), beta = await stop(other, 'South private yard', '47.20', '1', planner_map_fixture_js_1.southRoute);
            const manager = { cookie: 'northstar-demo-actor=manager' };
            for (const id of [agent_world_js_1.COMPANY, other])
                await app.runtime.entry.run({ headers: manager }, async (view) => strict_1.default.ok(await app.runtime.addresses.configure(view, id, {
                    provider: 'fake',
                    account: 'dispatch',
                    enrichment: true,
                    enabled: true,
                    calls: 50,
                    budgetMicros: 0,
                })));
            await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(predecessor, async (run) => {
                // The predecessor compiles from the first-party release this
                // test installed (this tree's release files and acknowledgement),
                // never from its own copies: a train that advances the release
                // lineage then moves both sides alike, and byte identity still
                // compares the same inputs.
                // X30: the composed release declares capability moves, requiring the operation
                // catalog's staged-amendment reader, so the preceding binary cannot compile or answer on the
                // current first-party base; that half is owed in
                // FIRST-TENANT-OWED.md (older-reader "answers" proofs, 2026-11-28).
                const readAsPredecessor = () => run(archived_runtime_process_js_1.archivedStockCountQuery, {
                    databaseUrl,
                    identity: app.runtime.identity,
                    queryId: revision.body.listQueryId,
                    args: { [planner_map_fixture_js_1.stopScope]: agent_world_js_1.COMPANY },
                });
                await activate(revision);
                const refused = await readAsPredecessor();
                strict_1.default.ok(refused.outcome === 'refused', JSON.stringify(refused));
                strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.match(refused.message ?? '', new RegExp(`operation-catalog requires version ${move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER} `, 'u'));
            });
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', revision.surfaceId);
            url.searchParams.set(planner_map_fixture_js_1.stopScope, agent_world_js_1.COMPANY);
            url.searchParams.set('day', planner_map_fixture_js_1.dispatchDay);
            const navigation = {
                ...manager,
                'sec-fetch-dest': 'document',
                'sec-fetch-user': '?1',
            };
            const serve = () => fetch(url, { headers: navigation });
            for (const headers of [
                manager,
                { ...navigation, purpose: 'prefetch' },
            ]) {
                const nonInteractive = await fetch(url, { headers });
                strict_1.default.equal(nonInteractive.status, 200);
                const text = await nonInteractive.text();
                strict_1.default.ok(text.includes(alpha));
                strict_1.default.doesNotMatch(text, /href="\/map\/image/u);
            }
            await (await serve()).arrayBuffer();
            await (await serve()).arrayBuffer();
            const before = (0, catalog_parse_count_js_1.catalogParseCount)(), response = await serve(), html = await response.text(), after = (0, catalog_parse_count_js_1.catalogParseCount)();
            strict_1.default.equal(response.status, 200, html.slice(-1200));
            strict_1.default.match(html, /data-map-drag/u);
            strict_1.default.match(html, /North warehouse/u);
            strict_1.default.ok(html.includes(alpha));
            strict_1.default.ok(!html.includes(beta));
            strict_1.default.doesNotMatch(html, /South private yard/u);
            const counts = (0, request_work_meter_js_1.parseServerTiming)(response.headers.get('server-timing'));
            strict_1.default.ok(counts);
            strict_1.default.ok(counts.transactions <= 2 &&
                counts.statements <= 40 &&
                counts.authorization <= 3, JSON.stringify(counts));
            strict_1.default.equal(counts.repeats, 0);
            for (const key of [
                'operationCatalog',
                'queryCatalog',
                'surfaceManifest',
            ])
                strict_1.default.equal(after[key], before[key], key);
            const surfaceCount = await app.runtime.entry.run({ headers: manager }, (view) => (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.length);
            const sparseBindings = after.surfaceBinding - before.surfaceBinding;
            strict_1.default.ok(sparseBindings <= surfaceCount);
            const src = html
                .match(/href="(\/map\/image\?[^"]+)"/u)?.[1]
                ?.replaceAll('&amp;', '&');
            strict_1.default.ok(src);
            const image = new URL(src, app.baseUrl);
            const quotaCalls = async () => Number((await pool.query('SELECT coalesce(sum(calls),0) AS n FROM platform.address_quota WHERE tenant_id=$1 AND environment_id=$2', [
                app.runtime.identity.tenantId,
                app.runtime.identity.environmentId,
            ])).rows[0].n);
            const beforeFirstImage = await quotaCalls();
            const firstImage = await fetch(image, { headers: manager });
            strict_1.default.equal(firstImage.status, 200);
            const firstRaster = Buffer.from(await firstImage.arrayBuffer());
            const afterFirstImage = await quotaCalls();
            strict_1.default.equal(afterFirstImage, beforeFirstImage + 1);
            image.searchParams.set('company', other);
            strict_1.default.equal((await fetch(image, { headers: manager })).status, 404);
            const bUrl = new URL(url);
            bUrl.searchParams.set(planner_map_fixture_js_1.stopScope, other);
            const fitted = (0, map_viewport_js_1.fitMap)([{ latitude: 53.52, longitude: -113.5 }], 'medium');
            for (const [param, value] of Object.entries({
                cx: fitted.x,
                cy: fitted.y,
                zoom: fitted.zoom,
                size: fitted.size,
            }))
                bUrl.searchParams.set(param, String(value));
            const bHtml = await (await fetch(bUrl, { headers: navigation })).text();
            strict_1.default.ok(bHtml.includes(beta) && !bHtml.includes(alpha));
            const alphaPoint = { latitude: 53.52, longitude: -113.5 };
            const bSrc = bHtml
                .match(/href="(\/map\/image\?[^"]+)"/u)?.[1]
                ?.replaceAll('&amp;', '&');
            strict_1.default.ok(bSrc && bSrc !== src);
            const reused = await fetch(new URL(bSrc, app.baseUrl), {
                headers: manager,
            });
            strict_1.default.equal(reused.status, 200);
            strict_1.default.deepEqual(Buffer.from(await reused.arrayBuffer()), firstRaster);
            strict_1.default.equal(await quotaCalls(), afterFirstImage);
            const canonical = new URL(html
                .match(/data-map-state="([^"]+)"/u)[1]
                .replaceAll('&amp;', '&'), app.baseUrl);
            for (const [key, expected] of [
                ['cx', fitted.x],
                ['cy', fitted.y],
                ['zoom', fitted.zoom],
            ])
                strict_1.default.equal(canonical.searchParams.get(key), String(expected));
            const observed = t.mock.method(app.runtime.queryGateway, 'invoke');
            try {
                const fragment = await fetch(canonical, {
                    method: 'POST',
                    headers: {
                        ...manager,
                        origin: canonical.origin,
                        'x-rain-fragment': 'map',
                    },
                    body: new URLSearchParams(),
                });
                strict_1.default.equal(fragment.status, 200);
                strict_1.default.equal(fragment.headers.get('x-rain-fragment'), 'fragment');
                strict_1.default.match(await fragment.text(), /data-map-state=/u);
                strict_1.default.equal(observed.mock.callCount(), 1);
                strict_1.default.partialDeepStrictEqual(observed.mock.calls[0].arguments[1], {
                    queryId: revision.body.listQueryId,
                });
            }
            finally {
                observed.mock.restore();
            }
            const mapRead = (company, cut = {}, headers = manager) => app.runtime.entry.run({ headers }, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: revision.body.listQueryId,
                arguments: {
                    [planner_map_fixture_js_1.stopScope]: company,
                    mapPage: {
                        surfaceId: revision.surfaceId,
                        revisionId: revision.revisionId,
                        companyId: company,
                        day: planner_map_fixture_js_1.dispatchDay,
                        ...cut,
                    },
                },
            }));
            const { tenantId, environmentId, principalId } = app.runtime.identity;
            const membership = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL', [tenantId, environmentId, principalId, agent_world_js_1.COMPANY]);
            strict_1.default.ok(membership.rowCount);
            const buyer = { cookie: 'northstar-demo-actor=buyer' };
            const permitted = await mapRead(agent_world_js_1.COMPANY, {}, buyer);
            strict_1.default.equal(permitted.records[0]?.values[planner_map_fixture_js_1.stopDay], planner_map_fixture_js_1.dispatchDay);
            strict_1.default.deepEqual(permitted.mapCoverage?.stops, [
                {
                    recordId: alpha,
                    group: planner_map_fixture_js_1.northRoute,
                    ordinal: 1,
                    point: alphaPoint,
                    provenance: 'User pin',
                },
            ]);
            await strict_1.default.rejects(mapRead(other, {}, buyer));
            await strict_1.default.rejects(mapRead(agent_world_js_1.COMPANY, { companyId: other }, buyer));
            strict_1.default.equal((await fetch(image, { headers: buyer })).status, 404);
            // Use ordinary writes for the contrasting records. Fill the page in one fixture statement.
            const tail = await stop(agent_world_js_1.COMPANY, 'Last north stop', '60', '1000');
            const south = await stop(agent_world_js_1.COMPANY, 'South route depot', '48', '1', planner_map_fixture_js_1.southRoute);
            await stop(agent_world_js_1.COMPANY, 'Tomorrow only', '61', '1', planner_map_fixture_js_1.northRoute, '2026-11-22');
            const table = (0, storage_js_1.physicalNameFor)('table', planner_map_fixture_js_1.stopEntity);
            const column = (field) => (0, storage_js_1.physicalNameFor)('column', field);
            const fillRoute = (company, route, from, through) => pool.query(`INSERT INTO north_star_module."${table}"
              (tenant_id,environment_id,legal_entity_id,record_id,"${column(planner_map_fixture_js_1.stopName)}","${column(planner_map_fixture_js_1.stopSequence)}","${column(planner_map_fixture_js_1.stopRoute)}","${column(planner_map_fixture_js_1.stopDay)}")
            SELECT $1,$2,$3,gen_random_uuid(),'Pickup ' || n,n,$4,$5::date FROM generate_series($6::integer,$7::integer) n`, [
                tenantId,
                environmentId,
                company,
                route,
                planner_map_fixture_js_1.dispatchDay,
                from,
                through,
            ]);
            await fillRoute(agent_world_js_1.COMPANY, planner_map_fixture_js_1.northRoute, 3, 101);
            // Even a private route larger than the work ceiling cannot crowd out company A.
            await fillRoute(other, planner_map_fixture_js_1.southRoute, 1, 520);
            const first = await mapRead(agent_world_js_1.COMPANY);
            strict_1.default.equal(first.records.length, 100);
            strict_1.default.deepEqual(first.mapCoverage?.stops.map((s) => s.ordinal), Array.from({ length: 100 }, (_, i) => i + 1));
            strict_1.default.deepEqual(first.records.map((r) => Number(r.values[planner_map_fixture_js_1.stopSequence])), Array.from({ length: 100 }, (_, i) => i + 2));
            const cursor = first.mapCoverage?.hasNext;
            strict_1.default.ok(cursor);
            await stop(other, 'Private route addition', '47', '3', planner_map_fixture_js_1.southRoute);
            const second = await mapRead(agent_world_js_1.COMPANY, { cursor });
            strict_1.default.equal(second.mapCoverage?.restarted, undefined);
            strict_1.default.deepEqual(second.records.map((r) => r.recordId), [tail, south]);
            strict_1.default.deepEqual(second.mapCoverage?.stops.map((s) => s.ordinal), [101, 1]);
            strict_1.default.equal(second.mapCoverage?.hasNext, undefined);
            const onlySouth = await mapRead(agent_world_js_1.COMPANY, {
                route: planner_map_fixture_js_1.southRoute,
                cursor,
            });
            strict_1.default.equal(onlySouth.mapCoverage?.restarted, true);
            strict_1.default.deepEqual(onlySouth.records.map((r) => r.recordId), [south]);
            const inArea = await mapRead(agent_world_js_1.COMPANY, {
                area: (0, map_viewport_js_1.fitMap)([{ latitude: 60, longitude: -113.5 }], 'small'),
            });
            strict_1.default.deepEqual(inArea.mapCoverage?.stops.map((s) => [s.recordId, s.ordinal]), [[tail, 101]]);
            await (await serve()).arrayBuffer();
            await (await serve()).arrayBuffer();
            const timings = [];
            for (let i = 0; i < 5; i++) {
                const parsesBefore = (0, catalog_parse_count_js_1.catalogParseCount)();
                const start = performance.now();
                const full = await serve();
                const body = await full.text();
                timings.push(performance.now() - start);
                const parsesAfter = (0, catalog_parse_count_js_1.catalogParseCount)();
                for (const key of [
                    'operationCatalog',
                    'queryCatalog',
                    'surfaceManifest',
                ])
                    strict_1.default.equal(parsesAfter[key], parsesBefore[key], key);
                strict_1.default.equal(parsesAfter.surfaceBinding - parsesBefore.surfaceBinding, sparseBindings);
                strict_1.default.equal(full.status, 200);
                strict_1.default.match(body, /Showing 100 of \d+ in this filter — choose a Route or Day/u);
                strict_1.default.doesNotMatch(body, /South private yard|Tomorrow only|class="map-route group-/u);
                const fullCounts = (0, request_work_meter_js_1.parseServerTiming)(full.headers.get('server-timing'));
                strict_1.default.ok(fullCounts);
                for (const key of [
                    'transactions',
                    'statements',
                    'authorization',
                    'repeats',
                ])
                    strict_1.default.equal(fullCounts[key], counts[key], key);
            }
            t.diagnostic(`warm Map sparse/full ${JSON.stringify(counts)}, full p95 ${Math.ceil(timings.sort((a, b) => a - b).at(-1))}ms (5 samples, 400ms target)`);
            await fillRoute(agent_world_js_1.COMPANY, planner_map_fixture_js_1.northRoute, 200, 620);
            const broad = await mapRead(agent_world_js_1.COMPANY);
            strict_1.default.equal(candidateReads.at(-1), 513);
            strict_1.default.equal(broad.mapCoverage?.partial, true);
            strict_1.default.equal(broad.records.length, 0);
            const narrowed = await mapRead(agent_world_js_1.COMPANY, { route: planner_map_fixture_js_1.southRoute });
            strict_1.default.deepEqual(narrowed.records.map((r) => r.recordId), [south]);
            strict_1.default.equal(candidateReads.at(-1), 1);
            // The sales collection has a released currency filter and a governed
            // Record read model. Exercise its saved view independently of day and route.
            const orderList = 'northstar.app:surface.sales_order_list';
            const orderAddress = 'northstar.app:field.custom_order_site';
            await activate({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addAddressField',
                        schemaVersion: 'v6',
                        entity: 'northstar.app:entity.sales_order',
                        fieldId: orderAddress,
                        label: 'Delivery site',
                        required: false,
                    },
                    {
                        kind: 'saveListView',
                        surface: orderList,
                        label: 'Euro deliveries',
                        columns: ['northstar.app:list_column.sales_order_list_number'],
                        filters: [
                            {
                                field: 'northstar.app:field.sales_order_currency',
                                value: 'EUR',
                            },
                        ],
                        sort: [],
                    },
                ],
            });
            const orderTarget = (await customize.service.targets()).maps?.find((m) => m.frame.listSurfaceId === orderList);
            strict_1.default.ok(orderTarget);
            const savedViewId = orderTarget.savedViews.find((id) => id.endsWith('_euro_deliveries'));
            strict_1.default.ok(savedViewId);
            const deliveries = (0, map_revision_js_1.draftMapRevision)(orderTarget, {
                kind: 'addMapViewRevision',
                surface: orderList,
                label: 'Euro deliveries map',
                addressFieldId: orderAddress,
                orderFieldId: orderTarget.frame.label.fieldId,
                direction: 'asc',
                savedViewId,
            });
            await activate(deliveries);
            const createOrder = (currency) => world.create('sales_order', {
                customer_party_id: (0, agent_world_js_1.seededId)('Northwind Goods'),
                order_date: `${planner_map_fixture_js_1.dispatchDay}T12:00:00.000Z`,
                currency,
            });
            const euro = await createOrder('EUR');
            const canadian = await createOrder('CAD');
            const orders = await app.runtime.entry.run({ headers: manager }, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: deliveries.body.listQueryId,
                arguments: {
                    'northstar.app:parameter.sales_order_list_legal_entity_scope': agent_world_js_1.COMPANY,
                    mapPage: {
                        companyId: agent_world_js_1.COMPANY,
                        surfaceId: deliveries.surfaceId,
                        revisionId: deliveries.revisionId,
                    },
                },
            }));
            strict_1.default.ok(orders.records.some((row) => row.recordId === euro.recordId));
            strict_1.default.ok(!orders.records.some((row) => row.recordId === canadian.recordId));
            strict_1.default.equal(candidateReads.at(-1), orders.records.length);
        }
        finally {
            await customize.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
