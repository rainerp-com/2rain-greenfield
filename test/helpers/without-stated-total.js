"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withoutStatedTotal = withoutStatedTotal;
exports.withoutCommerceReaders = withoutCommerceReaders;
const stated_total_js_1 = require("../../packages/canonical-model/src/stated-total.js");
/** Isolate a lower operation reader on the composed fixture. The comparison
 * query becomes a stored query, so omit the detail layout that reads its metrics. */
function withoutStatedTotal(authored) {
    const source = structuredClone(authored);
    const overridePermissions = new Set();
    for (const rule of source.resolvedValues ?? []) {
        if (rule.selectionPolicy)
            overridePermissions.add(rule.selectionPolicy.overridePermissionId);
        delete rule.selectionPolicy;
        for (const match of rule.tiers.tables.match)
            delete match.allowedValues;
    }
    source.permissions = source.permissions.filter((permission) => !overridePermissions.has(permission.permissionId));
    source.capabilityRequirements = source.capabilityRequirements.filter((requirement) => requirement.capabilityId !== stated_total_js_1.STATED_TOTAL_CAPABILITY);
    for (const query of source.queries) {
        if (query.readModel?.binding !== stated_total_js_1.STATED_TOTAL_CAPABILITY)
            continue;
        delete query.readModel;
        for (const surface of source.surfaces) {
            if (surface.dataSource?.targetId === query.queryId)
                delete surface.composition;
        }
    }
    return source;
}
/** A fixture that measures readers below ranked price resolution. */
function withoutCommerceReaders(authored) {
    const source = withoutStatedTotal(authored);
    delete source.resolvedValues;
    return source;
}
