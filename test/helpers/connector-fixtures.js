"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CONNECTOR_FIXTURE_ROOT = void 0;
exports.loadConnectorFixtures = loadConnectorFixtures;
exports.connectorFixtureScenarios = connectorFixtureScenarios;
/**
 * INT-1b recorded-response harness: fixtures live at
 * `test/fixtures/connectors/<connector>/<scenario>/exchanges.json` as a list of
 * request -> response pairs (no credential, no Authorization header: a fixture
 * that carries one is refused by `RecordedTransport`). Tests bind
 * `RecordedTransport` over them; an unrecorded request fails the test.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
exports.CONNECTOR_FIXTURE_ROOT = (0, node_path_1.resolve)(process.cwd(), 'test/fixtures/connectors');
function loadConnectorFixtures(connector, scenario) {
    return JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(exports.CONNECTOR_FIXTURE_ROOT, connector, scenario, 'exchanges.json'), 'utf8'));
}
/** Every committed scenario, as `[connector, scenario]`. */
function connectorFixtureScenarios() {
    return (0, node_fs_1.readdirSync)(exports.CONNECTOR_FIXTURE_ROOT).flatMap((connector) => (0, node_fs_1.readdirSync)((0, node_path_1.join)(exports.CONNECTOR_FIXTURE_ROOT, connector)).map((scenario) => [connector, scenario]));
}
