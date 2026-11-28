// BOOKING-2: the agent reads availability through the same declared query.
// The contract it is shown names the window argument; an ordinary get keeps
// its one-argument contract. Fake-model scripts read these contracts only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BOOKING_AVAILABILITY_CAPABILITY } from '../../packages/canonical-model/src/booking.js';
import {
  isAvailabilityQuery,
  queryContract,
  type PinnedCatalog,
  type QueryCatalogEntry,
} from '../../packages/operations-agent/src/catalog.js';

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
