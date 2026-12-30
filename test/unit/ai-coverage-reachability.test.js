"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * AI-COVERAGE-AUDIT-1: every Semantic Operation and Semantic Query of the
 * checked-in release is reachable by the assistant (the five-tool profile,
 * ADR-0009) or sits in the dated gap list of
 * `docs/execution/audits/AI-COVERAGE.md` (section G). A new block cannot ship
 * without agent coverage silently: it fails here until it is reachable, or
 * until a person adds a dated `catalog:<id>` row, and it must have a row in
 * the audit's appendix tables. A gap row for something now reachable is stale.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const capability_children_js_1 = require("../../packages/domain/src/app/capability-children.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const business_map_js_1 = require("../../packages/operations-agent/src/business-map.js");
const catalog_js_1 = require("../../packages/operations-agent/src/catalog.js");
const tools_js_1 = require("../../packages/operations-agent/src/tools.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const compiled_view_js_1 = require("../agent/compiled-view.js");
const AUDIT = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)('docs/execution/audits/AI-COVERAGE.md'), 'utf8');
/** Section G rows: gap id -> ISO date. */
function gapList() {
    const section = AUDIT.split(/^## G\./mu)[1] ?? '';
    const gaps = new Map();
    for (const line of section.split('\n')) {
        const cells = line.split('|').map((cell) => cell.trim());
        const id = cells[1];
        const since = cells[2];
        if (id && /^(catalog|surface):/u.test(id) && since)
            gaps.set(id, since);
    }
    return gaps;
}
function unreachable() {
    const view = (0, compiled_view_js_1.compiledAppView)();
    const catalog = (0, catalog_js_1.pinnedCatalog)(view);
    const map = (0, business_map_js_1.businessMapStructure)(view);
    const mappedOperations = new Set(map.entities.flatMap((entity) => entity.operations.map((operation) => operation.operationId)));
    const mappedQueries = new Set(map.entities.flatMap((entity) => entity.queries.map((query) => query.queryId)));
    const queries = new Set(catalog.queries.map((q) => (0, catalog_js_1.localName)(q.queryId)));
    const missing = new Map();
    for (const operation of catalog.operations) {
        const id = `catalog:${(0, catalog_js_1.localName)(operation.operationId)}`;
        if (!mappedOperations.has(operation.operationId))
            missing.set(id, 'not in the assistant business map');
        else if ((0, semantic_operation_gateway_js_1.requiresIssueReview)(view, operation.operationId))
            missing.set(id, 'issue review: existing draft only, person approves');
        else if ((0, semantic_operation_gateway_js_1.moveDeclaresLinkedStep)(view, operation.operationId))
            missing.set(id, 'linked step: refused for the assistant');
        else if ((0, catalog_js_1.effectKind)(operation) === 'registeredCapabilityEffect') {
            try {
                for (const read of (0, capability_children_js_1.capabilityChildren)((0, catalog_js_1.localName)(operation.operationId)))
                    if (!queries.has(read.query))
                        missing.set(id, `capability reads absent query ${read.query}`);
            }
            catch {
                missing.set(id, 'capability the planner cannot plan');
            }
        }
        if (!operation.readBackQueryId)
            missing.set(id, 'no declared read-back, so erp_verify cannot check it');
    }
    for (const query of catalog.queries)
        if (!mappedQueries.has(query.queryId))
            missing.set(`catalog:${(0, catalog_js_1.localName)(query.queryId)}`, 'not in the assistant business map');
    return { catalog, missing };
}
(0, node_test_1.default)('the agent profile is exactly the five ADR-0009 tools', () => {
    strict_1.default.deepEqual(tools_js_1.OPERATIONS_AGENT_TOOLS.map((tool) => tool.name), ['erp_discover', 'erp_query', 'erp_plan', 'erp_execute', 'erp_verify']);
});
(0, node_test_1.default)('every operation and query is reachable by the agent or in the dated gap list', () => {
    const { catalog, missing } = unreachable();
    strict_1.default.ok(catalog.operations.length > 0 && catalog.queries.length > 0);
    const gaps = gapList();
    const unlisted = [...missing].filter(([id]) => !gaps.has(id));
    strict_1.default.deepEqual(unlisted, [], 'not reachable by the assistant and not in AI-COVERAGE.md section G: add agent coverage, or a dated catalog:<id> row');
    const stale = [...gaps.keys()].filter((id) => id.startsWith('catalog:') && !missing.has(id));
    strict_1.default.deepEqual(stale, [], 'gap rows for things now reachable');
    for (const [id, since] of gaps)
        strict_1.default.match(since, /^\d{4}-\d{2}-\d{2}$/u, `${id}: gap needs an ISO date`);
});
(0, node_test_1.default)('every operation and query has a row in the audit tables', () => {
    const { catalog } = unreachable();
    const rows = new Set(AUDIT.split('\n').flatMap((line) => {
        const cell = line.split('|')[1]?.trim();
        return cell ? [cell] : [];
    }));
    const absent = [
        ...catalog.operations.map((o) => (0, catalog_js_1.localName)(o.operationId)),
        ...catalog.queries.map((q) => (0, catalog_js_1.localName)(q.queryId)),
    ].filter((name) => !rows.has(name));
    strict_1.default.deepEqual(absent, [], 'add rows to docs/execution/audits/AI-COVERAGE.md');
});
(0, node_test_1.default)('every customization patch kind has a row in the audit drafter table', () => {
    const rows = new Set(AUDIT.split('\n').flatMap((line) => {
        const cell = line.split('|')[1]?.trim();
        return cell ? [cell] : [];
    }));
    strict_1.default.deepEqual(patch_js_1.CUSTOMIZATION_PATCH_KINDS.filter((kind) => !rows.has(kind)), []);
});
