"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const dispatch_definition_js_1 = require("../helpers/dispatch-definition.js");
for (const business of dispatch_definition_js_1.businesses)
    (0, node_test_1.default)(business.job + ' releases its own exact set and Operation reader', () => {
        const { authored } = (0, dispatch_definition_js_1.exactSetDefinition)(business);
        const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, dispatch_definition_js_1.dispatchRelease)(authored));
        const floor = application.compiled.bundle.releaseManifest.projections.find((p) => p.requiredRuntimeCapability.capabilityId.endsWith('operation-catalog'));
        strict_1.default.equal(floor?.requiredRuntimeCapability.minimumVersion, booking_js_1.BOOKING_EXACT_SET_OPERATION_READER);
    });
(0, node_test_1.default)('a repeated slot and a member with another effect each refuse compilation', () => {
    for (const key of ['slots', 'memberOperations']) {
        const { authored } = (0, dispatch_definition_js_1.exactSetDefinition)();
        const ops = authored.operations;
        const sets = ops.flatMap((op) => op.booking?.bindingVersion === 'booking.exactSet/v1' ? [op.booking] : []);
        sets[0][key][1] =
            key === 'slots' ? sets[0].slots[0] : sets[1].memberOperations[1];
        strict_1.default.throws(() => (0, dispatch_definition_js_1.dispatchRelease)(authored));
    }
});
(0, node_test_1.default)('a set cannot silently grant cancellation to a role allowed to hold', () => {
    const { authored, job } = (0, dispatch_definition_js_1.exactSetDefinition)();
    const operations = authored.operations;
    const root = (verb) => operations.find((op) => op.operationId.endsWith('.' + job + '_set_' + verb));
    root('cancel').permission = root('hold').permission;
    strict_1.default.throws(() => (0, dispatch_definition_js_1.dispatchRelease)(authored));
});
