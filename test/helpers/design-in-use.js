"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.shippedApplication = exports.APPLICATION_NAMESPACE = void 0;
exports.composedApplicationDefinition = composedApplicationDefinition;
/**
 * The design a test is running on: the application as it ships, or, in a test
 * that asked for it with `use-orders-design`, the frozen design of before the
 * built-in orders went. For helpers that both kinds of test share.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
var builder_js_2 = require("../../packages/domain/src/app/builder.js");
Object.defineProperty(exports, "APPLICATION_NAMESPACE", { enumerable: true, get: function () { return builder_js_2.APPLICATION_NAMESPACE; } });
const FROZEN = 'test/fixtures/orders-design/app.authored.json';
/** The application as it ships, whatever design the test runs on. */
const shippedApplication = () => JSON.parse(JSON.stringify((0, builder_js_1.composedApplicationDefinition)()));
exports.shippedApplication = shippedApplication;
function composedApplicationDefinition() {
    const asked = globalThis[Symbol.for('north-star.test.orders-design')];
    return asked
        ? JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)(process.env.NORTH_STAR_TEST_ROOT ?? '.', FROZEN), 'utf8'))
        : (0, builder_js_1.composedApplicationDefinition)();
}
