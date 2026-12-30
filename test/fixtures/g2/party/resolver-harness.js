"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolvePartyName = resolvePartyName;
const resolve_by_name_js_1 = require("../../../../packages/runtime/src/resolve-by-name.js");
const definition_js_1 = require("./definition.js");
function resolvePartyName(runtime, view, text) {
    return (0, resolve_by_name_js_1.resolveByName)(runtime.queryGateway, view, {
        exactIdentifierFieldIds: [definition_js_1.PARTY_IDS.fieldIds.number],
        listQueryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_list`,
        nameFieldIds: [definition_js_1.PARTY_IDS.fieldIds.name],
        resolveQueryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_resolve`,
    }, text);
}
