// postgres-suite: postgres-185 (estimate 438 s)
import '../helpers/use-orders-design.js';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOKING_ELIGIBILITY_OPERATION_READER,
  BOOKING_ELIGIBILITY_QUERY_READER,
  BOOKING_RESOURCE_BLOCK_OPERATION_READER,
  BOOKING_RESOURCE_BLOCK_QUERY_READER,
} from '../../packages/canonical-model/src/booking.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { withArchivedCustomizationRuntime } from '../helpers/archived-runtime-process.js';
import { applicationBeforeStockCountWorkflow } from '../helpers/application-before-stock-count-workflow.js';
import {
  bookingRelease,
  availabilityField,
  availabilityQuery,
  demoItem,
  usageField,
  usageQuery,
  withBookingApplication,
} from '../helpers/booking-release.js';

test('the compiler requires a distinct steward write for a correction and admits its separate 90-day age', () => {
  bookingRelease('operation', true);
  bookingRelease('operation');
});

test('the compiler admits availability only over a bound resource type behind its own read, at query floor 8', () => {
  bookingRelease('availability');
  bookingRelease('availability', false, 'unbound');
  bookingRelease('availability', false, 'sharedPermission');
});

test('resource blocking requires an own-row choice selected under availability and agrees across slots', () => {
  for (const fault of ['hidden', 'unknownValue', 'conflict'] as const)
    bookingRelease('availability', false, undefined, fault);
});

test('eligibility compiles a readable comparison and rejects an unavailable operand', () => {
  bookingRelease('availability', false, undefined, undefined, 'candidate');
  bookingRelease('availability', false, undefined, undefined, 'related');
  bookingRelease('availability', false, undefined, undefined, 'unknownField');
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
test(
  'the preceding serving binary answers an item query and refuses each new booking protocol by reader name',
  { skip: !process.env.CI },
  async () => {
    await withArchivedCustomizationRuntime(
      '0a9f7ca52304969c65092893f50375c90f8c2265',
      async (run) => {
        for (const mode of ['baseline', 'operation', 'query'] as const) {
          await withBookingApplication(
            mode === 'baseline'
              ? applicationBeforeStockCountWorkflow().release
              : bookingRelease(mode),
            async (f) => {
              const probe = (await run(archivedQuery, {
                databaseUrl: f.databaseUrl,
                identity: f.app.runtime.identity,
                recordId: demoItem,
              })) as {
                outcome: string;
                code?: string;
                message?: string;
                id?: string;
              };
              if (mode === 'baseline')
                assert.deepEqual(probe, { outcome: 'exact', id: demoItem });
              else {
                assert.equal(
                  probe.code,
                  'UNSUPPORTED_RUNTIME_CAPABILITY',
                  JSON.stringify(probe),
                );
                assert.match(
                  probe.message ?? '',
                  mode === 'operation'
                    ? /operation-catalog requires version 6/u
                    : /query-catalog requires version 5/u,
                );
              }
            },
          );
        }
      },
    );
  },
);

test(
  'the preceding reader serves the prior release and refuses a resource block before serving a query',
  { skip: !process.env.CI },
  async () => {
    await withArchivedCustomizationRuntime(
      '64f6c8231e066d677649bf38bd895912304ffa9c',
      async (run) => {
        for (const blocked of [false, true]) {
          await withBookingApplication(
            bookingRelease(
              'availability',
              false,
              undefined,
              blocked ? 'active' : undefined,
            ),
            async (f) => {
              const answer = (await run(archivedQuery, {
                databaseUrl: f.databaseUrl,
                identity: f.app.runtime.identity,
                recordId: demoItem,
              })) as {
                outcome: string;
                id?: string;
                code?: string;
                message?: string;
              };
              if (blocked) {
                assert.equal(
                  answer.code,
                  'UNSUPPORTED_RUNTIME_CAPABILITY',
                  JSON.stringify(answer),
                );
                assert.match(
                  answer.message ?? '',
                  new RegExp(
                    `(?:operation-catalog requires version ${String(BOOKING_RESOURCE_BLOCK_OPERATION_READER)}|query-catalog requires version ${String(BOOKING_RESOURCE_BLOCK_QUERY_READER)})\\b`,
                    'u',
                  ),
                );
              } else
                assert.deepEqual(answer, { outcome: 'exact', id: demoItem });
            },
          );
        }
      },
    );
  },
);

test(
  'the X20 serving binary answers a baseline query and refuses work matching at its declared reader floor',
  { skip: !process.env.CI },
  async () => {
    await withArchivedCustomizationRuntime(
      'ced1832c3ee4f1753af00acb0fda1c1372d48e32',
      async (run) => {
        for (const eligible of [false, true]) {
          await withBookingApplication(
            bookingRelease(
              'availability',
              false,
              undefined,
              undefined,
              eligible ? 'candidate' : undefined,
            ),
            async (f) => {
              const answer = (await run(archivedQuery, {
                databaseUrl: f.databaseUrl,
                identity: f.app.runtime.identity,
                recordId: demoItem,
              })) as {
                outcome: string;
                code?: string;
                message?: string;
              };
              if (!eligible) {
                assert.deepEqual(answer, { outcome: 'exact', id: demoItem });
                return;
              }
              assert.equal(
                answer.code,
                'UNSUPPORTED_RUNTIME_CAPABILITY',
                JSON.stringify(answer),
              );
              assert.match(
                answer.message ?? '',
                new RegExp(
                  `(?:operation-catalog requires version ${String(BOOKING_ELIGIBILITY_OPERATION_READER)}|query-catalog requires version ${String(BOOKING_ELIGIBILITY_QUERY_READER)})\\b`,
                  'u',
                ),
              );
              const result = await f.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=buyer' } },
                (view) =>
                  f.app.runtime.queryGateway.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: availabilityQuery,
                    arguments: {
                      recordId: demoItem,
                      availability: {
                        from: '2030-02-10T00:00:00Z',
                        until: '2030-02-11T00:00:00Z',
                        work: {
                          operationId: 'northstar.app:operation.hold_eligible',
                          recordId: demoItem,
                        },
                      },
                    },
                  }),
              );
              assert.equal(result.outcome, 'exact');
              assert.equal(
                (
                  result.records[0]!.values[availabilityField] as {
                    resources: { fits: boolean }[];
                  }
                ).resources[0]?.fits,
                true,
              );
            },
          );
        }
      },
    );
  },
);

test('the serving booking queries read a saved owner at cursor zero and a free unit through their released permissions', async () => {
  await withBookingApplication(bookingRelease('availability'), async (f) => {
    const result = await f.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=buyer' } },
      (view) =>
        f.app.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: usageQuery,
          arguments: {
            recordId: demoItem,
            usage: {
              from: '2030-02-10T00:00:00Z',
              until: '2030-02-20T00:00:00Z',
            },
          },
        }),
    );
    assert.equal(result.kind, 'semanticQueryResult');
    assert.equal(result.outcome, 'exact');
    assert.deepEqual(
      (
        result.records[0]!.values[usageField] as {
          cursor: string;
          bookings: unknown[];
        }
      ).cursor,
      '0',
    );
    // BOOKING-2 through the same boot.
    const ask = (among: string[]) =>
      f.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=buyer' } },
        (view) =>
          f.app.runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: availabilityQuery,
            arguments: {
              recordId: demoItem,
              availability: {
                from: '2030-02-10T00:00:00Z',
                until: '2030-02-11T00:00:00Z',
                among,
              },
            },
          }),
      );
    const free = await ask([randomUUID()]);
    assert.equal(free.kind, 'semanticQueryResult');
    assert.equal(free.outcome, 'exact');
    const answer = free.records[0]!.values[availabilityField] as {
      schemaVersion: string;
      omitted: number;
      resources: { recordId: string; kind: string; fits: boolean }[];
    };
    assert.equal(answer.schemaVersion, 'booking.availability/v1');
    // A never-booked unit is free; an unknown candidate is dropped, not named.
    assert.deepEqual(
      answer.resources.map((r) => [r.recordId, r.kind, r.fits]),
      [[demoItem, 'unit', true]],
    );
    assert.equal(answer.omitted, 1);
  });
});
