import assert from 'node:assert/strict';
import test from 'node:test';

import { BOOKING_AVAILABILITY_CAPABILITY } from '../../packages/canonical-model/src/booking.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  isAvailabilityQuery,
  queryContract,
  type PinnedCatalog,
  type QueryCatalogEntry,
} from '../../packages/operations-agent/src/catalog.js';
import { CATALOG_IDS } from '../../packages/domain/src/catalog/index.js';
import {
  compileCatalogFixture,
  projectionPayload,
} from '../fixtures/g2/catalog/compiler.js';

test('Catalog agent discovery is compiler data over the same Q0/O0 item DTO', () => {
  const { compiled } = compileCatalogFixture();
  const agent = projectionPayload<{
    kind: string;
    operations: Array<{ operationId: string; readBackQueryId: string }>;
    queries: Array<{ fieldIds: string[]; queryId: string }>;
    surfaces: string[];
    toolIds: string[];
  }>(compiled, PROJECTION_FAMILY_IDS.agentDiscovery);
  assert.equal(agent.kind, 'agentDiscoveryPayload');
  assert.deepEqual(
    agent.queries.map((query) => query.queryId),
    ['item_get', 'item_list', 'item_resolve', 'item_search'].map(
      (local) => `${CATALOG_IDS.namespace}:query.${local}`,
    ),
  );
  assert.equal(agent.operations.length, 4);
  assert.equal(agent.surfaces.length, 3);
  assert.equal(
    agent.operations.every(
      (operation) =>
        operation.readBackQueryId === `${CATALOG_IDS.namespace}:query.item_get`,
    ),
    true,
  );
  assert.equal(
    agent.operations.some((operation) =>
      /delete|purge|destroy/i.test(operation.operationId),
    ),
    false,
  );
  assert.ok(agent.toolIds.length > 0, 'agent discovery emitted no tools');
});

// BOOKING-2: the agent reads availability through the same declared query;
// the contract it is shown names the window argument.
const catalog = { preset: () => undefined } as unknown as PinnedCatalog;
const entry = (
  readModel?: QueryCatalogEntry['readModel'],
): QueryCatalogEntry => ({
  queryId: 'example.app:query.resource_free',
  queryType: 'get',
  sourceEntityId: 'example.app:entity.resource',
  lifecycle: 'active',
  selections: [{ fieldId: 'example.app:field.name' }],
  ...(readModel ? { readModel } : {}),
});

test('an availability get tells the model to send a window and candidates', () => {
  const query = entry({
    capability: { targetId: BOOKING_AVAILABILITY_CAPABILITY },
  });
  assert.equal(isAvailabilityQuery(query), true);
  const contract = queryContract(catalog, query);
  assert.match(String(contract.arguments), /"availability": \{"from"/u);
  assert.match(String(contract.arguments), /"among"/u);
  assert.match(String(contract.arguments), /"work"\?: \{"operationId"/u);
  assert.match(String(contract.arguments), /not a promise/u);
});

test('an ordinary get and another read model keep the record-only contract', () => {
  for (const query of [
    entry(),
    entry({
      capability: { targetId: 'northstar.booking:capability.owner_usage' },
    }),
  ]) {
    assert.equal(isAvailabilityQuery(query), false);
    assert.equal(
      queryContract(catalog, query).arguments,
      '{"recordId": "<uuid>"}',
    );
  }
});
