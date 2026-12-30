"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const tax_catalog_js_1 = require("../../packages/postgres-provider/src/tax-catalog.js");
// TAX-2: the policy bindings name exactly the permissions the catalog and
// document-tax SQL check, on the one resource the SQL's tax_granted reads.
const sql = ['0072_tax_catalog.sql', '0081_document_tax.sql']
    .map((name) => (0, node_fs_1.readFileSync)(`db/migrations/${name}`, 'utf8'))
    .join('\n');
(0, node_test_1.default)('every tax binding is a permission the SQL checks, on its resource', () => {
    strict_1.default.ok(sql.includes(`(g.permission_id, g.resource_id) = (permission, '${tax_catalog_js_1.TAX_CATALOG_RESOURCE_ID}')`));
    const checked = new Set([...sql.matchAll(/'(northstar\.tax:permission\.[a-z_]+)'/gu)].map((match) => match[1]));
    strict_1.default.deepEqual([...tax_catalog_js_1.TAX_CATALOG_BINDINGS.map((b) => b.permissionId)].sort(), [...checked].sort());
    for (const binding of tax_catalog_js_1.TAX_CATALOG_BINDINGS)
        strict_1.default.equal(binding.resourceId, tax_catalog_js_1.TAX_CATALOG_RESOURCE_ID);
});
(0, node_test_1.default)('the tax bindings register beside the runtime bindings without a duplicate', () => {
    strict_1.default.doesNotThrow(() => new current_policy_js_1.PostgresCurrentPolicyGateway(undefined, tax_catalog_js_1.TAX_CATALOG_BINDINGS));
});
