"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const diagnostics_js_1 = require("../../../packages/canonical-model/src/diagnostics.js");
(0, node_test_1.default)('diagnostic ordering uses structural coordinates and never prose', () => {
    const first = new diagnostics_js_1.CanonicalModelError([
        (0, diagnostics_js_1.diagnostic)('CANON_SCHEMA_INVALID', '$.fields[0]', 'copy beginning with a sorts first under the old defect', 'alternative beginning with a', 'northstar.example:field.name', 'schemaCheck', 1),
        (0, diagnostics_js_1.diagnostic)('CANON_SCHEMA_INVALID', '$.fields[0]', 'copy beginning with z sorts last under the old defect', 'alternative beginning with z', 'northstar.example:field.name', 'schemaCheck', 0),
    ]);
    const second = new diagnostics_js_1.CanonicalModelError([
        (0, diagnostics_js_1.diagnostic)('CANON_SCHEMA_INVALID', '$.fields[0]', 'completely different prose', 'completely different alternative', 'northstar.example:field.name', 'schemaCheck', 1),
        (0, diagnostics_js_1.diagnostic)('CANON_SCHEMA_INVALID', '$.fields[0]', 'another copy edit', 'another alternative', 'northstar.example:field.name', 'schemaCheck', 0),
    ]);
    strict_1.default.deepEqual(first.diagnostics.map((entry) => entry.occurrenceIndex), [0, 1]);
    strict_1.default.deepEqual(second.diagnostics.map((entry) => entry.occurrenceIndex), [0, 1]);
    strict_1.default.deepEqual(first.diagnostics.map(({ code, objectId, occurrenceIndex, path, phase }) => ({
        code,
        objectId,
        occurrenceIndex,
        path,
        phase,
    })), second.diagnostics.map(({ code, objectId, occurrenceIndex, path, phase }) => ({
        code,
        objectId,
        occurrenceIndex,
        path,
        phase,
    })));
});
