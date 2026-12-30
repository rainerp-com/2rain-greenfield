"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.acknowledgementFor = acknowledgementFor;
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
/**
 * The acknowledgement of a first-party base, narrowed to the permissions it
 * declares, as the release build narrows it. A base recorded while the
 * built-in orders stood declares permissions the shipped app no longer has;
 * the design frozen with them still acknowledges those.
 */
function acknowledgementFor(permissionIds, packageId = 'northstar.app:package.application') {
    const declared = new Set(permissionIds);
    const read = (release) => (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)((0, node_path_1.resolve)(release, 'app.authored.json'), packageId);
    const shipped = read('apps/web/release');
    const known = new Set(shipped.entries.map((entry) => entry.permissionId));
    return (0, unbound_permission_acknowledgement_js_1.narrowAcknowledgementToDeclared)([...declared].every((id) => known.has(id))
        ? shipped
        : read('test/fixtures/orders-design'), declared);
}
