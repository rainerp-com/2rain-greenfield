"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-170 (estimate 457 s)
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const record_template_library_js_1 = require("../helpers/record-template-library.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('publish and assign company templates for inspections, print tickets and school enrolments', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('record-templates', async ({ connection: c, pool }) => {
        await (0, record_template_library_js_1.exerciseTemplateLibrary)(`postgresql://${c.user}@${c.host}:${c.port}/${c.database}`, pool);
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
