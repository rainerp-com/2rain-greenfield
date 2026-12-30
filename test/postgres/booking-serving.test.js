"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-185 (estimate 438 s)
require("../helpers/use-orders-design.js");
const node_crypto_1 = require("node:crypto");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const booking_release_js_1 = require("../helpers/booking-release.js");
(0, node_test_1.default)('the compiler requires a distinct steward write for a correction and admits its separate 90-day age', () => {
    (0, booking_release_js_1.bookingRelease)('operation', true);
    (0, booking_release_js_1.bookingRelease)('operation');
});
(0, node_test_1.default)('the compiler admits availability only over a bound resource type behind its own read, at query floor 8', () => {
    (0, booking_release_js_1.bookingRelease)('availability');
    (0, booking_release_js_1.bookingRelease)('availability', false, 'unbound');
    (0, booking_release_js_1.bookingRelease)('availability', false, 'sharedPermission');
});
(0, node_test_1.default)('resource blocking requires an own-row choice selected under availability and agrees across slots', () => {
    for (const fault of ['hidden', 'unknownValue', 'conflict'])
        (0, booking_release_js_1.bookingRelease)('availability', false, undefined, fault);
});
(0, node_test_1.default)('eligibility compiles a readable comparison and rejects an unavailable operand', () => {
    (0, booking_release_js_1.bookingRelease)('availability', false, undefined, undefined, 'candidate');
    (0, booking_release_js_1.bookingRelease)('availability', false, undefined, undefined, 'related');
    (0, booking_release_js_1.bookingRelease)('availability', false, undefined, undefined, 'unknownField');
});
const archivedQuery = `
import { readFile } from 'node:fs/promises';
import { ObservabilityMetrics } from './packages/observability/src/index.ts';
import { AuthenticatedRequestEntryAdapter } from './packages/runtime/src/request-context.ts';
import { AuthenticatedRequestRuntimeEntryAdapter } from './packages/runtime/src/request-runtime-view.ts';
import { SEMANTIC_QUERY_REQUEST_VERSION } from './packages/runtime/src/semantic-query-gateway.ts';
import { rolePool, trustedContext } from './packages/postgres-provider/src/composed-application-runtime.ts';
import { composeServingGateways, loadServingRelease } from './packages/postgres-provider/src/serving-gateways.ts';
import { PostgresRequestRuntimeViewService } from './packages/postgres-provider/src/request-runtime-view-service.ts';
const {databaseUrl,identity,recordId}=JSON.parse(await readFile(process.argv[2],'utf8'));
const pool=rolePool(databaseUrl,'north_star_runtime',2);
try {
  const loader=new PostgresRequestRuntimeViewService(pool), context=await trustedContext(identity);
  const definition=await loader.load(context);
  const serving=await loadServingRelease(pool,context,definition.release.releaseId);
  const {policy,queryGateway}=composeServingGateways(pool,pool,context,serving,new ObservabilityMetrics(),{providerErrorMappings:[],writeInvariants:[]});
  const entry=new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(async()=>identity),loader,policy);
  const dto=await entry.run({},view=>queryGateway.invoke(view,{schemaVersion:SEMANTIC_QUERY_REQUEST_VERSION,queryId:'northstar.app:query.item_get',arguments:{recordId}}));
  console.log(JSON.stringify({outcome:dto.outcome,id:dto.records[0]?.recordId}));
} catch(error){console.log(JSON.stringify({outcome:'refused',code:error.code,message:error.message}));}
finally {await pool.end();}
`;
(0, node_test_1.default)('the preceding serving binary answers an item query and refuses each new booking protocol by reader name', { skip: !process.env.CI }, async () => {
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)('0a9f7ca52304969c65092893f50375c90f8c2265', async (run) => {
        for (const mode of ['baseline', 'operation', 'query']) {
            await (0, booking_release_js_1.withBookingApplication)(mode === 'baseline'
                ? (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release
                : (0, booking_release_js_1.bookingRelease)(mode), async (f) => {
                const probe = (await run(archivedQuery, {
                    databaseUrl: f.databaseUrl,
                    identity: f.app.runtime.identity,
                    recordId: booking_release_js_1.demoItem,
                }));
                if (mode === 'baseline')
                    strict_1.default.deepEqual(probe, { outcome: 'exact', id: booking_release_js_1.demoItem });
                else {
                    strict_1.default.equal(probe.code, 'UNSUPPORTED_RUNTIME_CAPABILITY', JSON.stringify(probe));
                    strict_1.default.match(probe.message ?? '', mode === 'operation'
                        ? /operation-catalog requires version 6/u
                        : /query-catalog requires version 5/u);
                }
            });
        }
    });
});
(0, node_test_1.default)('the preceding reader serves the prior release and refuses a resource block before serving a query', { skip: !process.env.CI }, async () => {
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)('64f6c8231e066d677649bf38bd895912304ffa9c', async (run) => {
        for (const blocked of [false, true]) {
            await (0, booking_release_js_1.withBookingApplication)((0, booking_release_js_1.bookingRelease)('availability', false, undefined, blocked ? 'active' : undefined), async (f) => {
                const answer = (await run(archivedQuery, {
                    databaseUrl: f.databaseUrl,
                    identity: f.app.runtime.identity,
                    recordId: booking_release_js_1.demoItem,
                }));
                if (blocked) {
                    strict_1.default.equal(answer.code, 'UNSUPPORTED_RUNTIME_CAPABILITY', JSON.stringify(answer));
                    strict_1.default.match(answer.message ?? '', new RegExp(`(?:operation-catalog requires version ${String(booking_js_1.BOOKING_RESOURCE_BLOCK_OPERATION_READER)}|query-catalog requires version ${String(booking_js_1.BOOKING_RESOURCE_BLOCK_QUERY_READER)})\\b`, 'u'));
                }
                else
                    strict_1.default.deepEqual(answer, { outcome: 'exact', id: booking_release_js_1.demoItem });
            });
        }
    });
});
(0, node_test_1.default)('the X20 serving binary answers a baseline query and refuses work matching at its declared reader floor', { skip: !process.env.CI }, async () => {
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)('ced1832c3ee4f1753af00acb0fda1c1372d48e32', async (run) => {
        for (const eligible of [false, true]) {
            await (0, booking_release_js_1.withBookingApplication)((0, booking_release_js_1.bookingRelease)('availability', false, undefined, undefined, eligible ? 'candidate' : undefined), async (f) => {
                const answer = (await run(archivedQuery, {
                    databaseUrl: f.databaseUrl,
                    identity: f.app.runtime.identity,
                    recordId: booking_release_js_1.demoItem,
                }));
                if (!eligible) {
                    strict_1.default.deepEqual(answer, { outcome: 'exact', id: booking_release_js_1.demoItem });
                    return;
                }
                strict_1.default.equal(answer.code, 'UNSUPPORTED_RUNTIME_CAPABILITY', JSON.stringify(answer));
                strict_1.default.match(answer.message ?? '', new RegExp(`(?:operation-catalog requires version ${String(booking_js_1.BOOKING_ELIGIBILITY_OPERATION_READER)}|query-catalog requires version ${String(booking_js_1.BOOKING_ELIGIBILITY_QUERY_READER)})\\b`, 'u'));
                const result = await f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => f.app.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: booking_release_js_1.availabilityQuery,
                    arguments: {
                        recordId: booking_release_js_1.demoItem,
                        availability: {
                            from: '2030-02-10T00:00:00Z',
                            until: '2030-02-11T00:00:00Z',
                            work: {
                                operationId: 'northstar.app:operation.hold_eligible',
                                recordId: booking_release_js_1.demoItem,
                            },
                        },
                    },
                }));
                strict_1.default.equal(result.outcome, 'exact');
                strict_1.default.equal(result.records[0].values[booking_release_js_1.availabilityField].resources[0]?.fits, true);
            });
        }
    });
});
(0, node_test_1.default)('the serving booking queries read a saved owner at cursor zero and a free unit through their released permissions', async () => {
    await (0, booking_release_js_1.withBookingApplication)((0, booking_release_js_1.bookingRelease)('availability'), async (f) => {
        const result = await f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => f.app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: booking_release_js_1.usageQuery,
            arguments: {
                recordId: booking_release_js_1.demoItem,
                usage: {
                    from: '2030-02-10T00:00:00Z',
                    until: '2030-02-20T00:00:00Z',
                },
            },
        }));
        strict_1.default.equal(result.kind, 'semanticQueryResult');
        strict_1.default.equal(result.outcome, 'exact');
        strict_1.default.deepEqual(result.records[0].values[booking_release_js_1.usageField].cursor, '0');
        // BOOKING-2 through the same boot.
        const ask = (among) => f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => f.app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: booking_release_js_1.availabilityQuery,
            arguments: {
                recordId: booking_release_js_1.demoItem,
                availability: {
                    from: '2030-02-10T00:00:00Z',
                    until: '2030-02-11T00:00:00Z',
                    among,
                },
            },
        }));
        const free = await ask([(0, node_crypto_1.randomUUID)()]);
        strict_1.default.equal(free.kind, 'semanticQueryResult');
        strict_1.default.equal(free.outcome, 'exact');
        const answer = free.records[0].values[booking_release_js_1.availabilityField];
        strict_1.default.equal(answer.schemaVersion, 'booking.availability/v1');
        // A never-booked unit is free; an unknown candidate is dropped, not named.
        strict_1.default.deepEqual(answer.resources.map((r) => [r.recordId, r.kind, r.fits]), [[booking_release_js_1.demoItem, 'unit', true]]);
        strict_1.default.equal(answer.omitted, 1);
    });
});
