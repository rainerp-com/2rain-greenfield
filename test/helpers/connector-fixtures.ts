/**
 * INT-1b recorded-response harness: fixtures live at
 * `test/fixtures/connectors/<connector>/<scenario>/exchanges.json` as a list of
 * request -> response pairs (no credential, no Authorization header: a fixture
 * that carries one is refused by `RecordedTransport`). Tests bind
 * `RecordedTransport` over them; an unrecorded request fails the test.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { RecordedExchange } from '../../packages/postgres-provider/src/connector-transport.js';

export const CONNECTOR_FIXTURE_ROOT = resolve(
  process.cwd(),
  'test/fixtures/connectors',
);

export function loadConnectorFixtures(
  connector: string,
  scenario: string,
): RecordedExchange[] {
  return JSON.parse(
    readFileSync(
      join(CONNECTOR_FIXTURE_ROOT, connector, scenario, 'exchanges.json'),
      'utf8',
    ),
  ) as RecordedExchange[];
}

/** Every committed scenario, as `[connector, scenario]`. */
export function connectorFixtureScenarios(): [string, string][] {
  return readdirSync(CONNECTOR_FIXTURE_ROOT).flatMap((connector) =>
    readdirSync(join(CONNECTOR_FIXTURE_ROOT, connector)).map(
      (scenario) => [connector, scenario] as [string, string],
    ),
  );
}
