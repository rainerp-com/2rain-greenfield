"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.visitId = exports.bookingRuleDrafts = exports.statusValue = exports.parentId = exports.linesQuery = exports.lineZoneId = exports.alternateId = exports.workZoneId = exports.zoneId = exports.statusId = exports.holdId = exports.equipmentId = void 0;
exports.bookingRuleChain = bookingRuleChain;
exports.bookingRuleBase = bookingRuleBase;
exports.bookingRuleRelease = bookingRuleRelease;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const id = (local) => 'northstar.app:' + local;
exports.equipmentId = id('entity.custom_equipment');
exports.holdId = id('operation.custom_visit_equipment_hold');
exports.statusId = id('field.custom_equipment_status');
exports.zoneId = id('field.custom_equipment_zone');
exports.workZoneId = id('field.custom_visit_zone');
exports.alternateId = id('field.custom_visit_alternate');
exports.lineZoneId = id('field.custom_equipment_lines_zone');
exports.linesQuery = id('query.custom_equipment_lines_list');
exports.parentId = id('relation.custom_equipment_lines_parent');
const statusValue = (name) => id('option.custom_equipment_status_' + name);
exports.statusValue = statusValue;
exports.bookingRuleDrafts = {
    RB01: {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: exports.equipmentId,
            fieldId: exports.statusId,
            values: [(0, exports.statusValue)('down')],
        },
    },
    RB02: {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: exports.equipmentId,
            fieldId: exports.statusId,
            values: [(0, exports.statusValue)('down'), (0, exports.statusValue)('held')],
        },
    },
    RE01: {
        kind: 'declareResourceEligibility',
        eligibility: {
            action: 'declare',
            holdOperationId: exports.holdId,
            condition: {
                source: 'candidate',
                required: true,
                fieldId: exports.zoneId,
                workFields: [exports.workZoneId, exports.alternateId],
            },
        },
    },
    RE02: {
        kind: 'declareResourceEligibility',
        eligibility: {
            action: 'declare',
            holdOperationId: exports.holdId,
            condition: {
                source: 'related',
                required: false,
                fieldId: exports.lineZoneId,
                workFields: [exports.workZoneId],
                relationId: exports.parentId,
                queryId: exports.linesQuery,
            },
        },
    },
};
exports.visitId = id('entity.custom_visit');
const records = [
    {
        kind: 'addRecordType',
        label: 'Equipment',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            {
                label: 'Status',
                type: 'choice',
                required: true,
                options: ['Ready', 'Down', 'Held'],
            },
            { label: 'Zone', type: 'text' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.equipmentId,
        label: 'Qualifications',
        fields: [{ label: 'Zone', type: 'text' }],
    },
    {
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Zone', type: 'text' },
            { label: 'Alternate', type: 'text' },
        ],
    },
];
/** BOOKING-SLOT-1: the Visit -> Equipment slot, drafted through the members. */
function bookingRuleChain(base) {
    const types = (0, index_js_1.applyCustomizationPatches)(base, records);
    strict_1.default.equal(types.status, 'applied');
    const resources = (0, index_js_1.bookableResourceTargets)(types.authored);
    const resource = (0, index_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: exports.equipmentId },
    });
    const slot = (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(types.authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: exports.visitId,
            resourceEntityId: exports.equipmentId,
            role: 'equipment',
            roleLabel: 'Equipment',
        },
    }, [resource]);
    return [...records, resource, slot];
}
/** A released unit reservation, its scoped availability query, and a related list.
 * The tests add and remove both predicates through the ordinary tenant editor. */
function bookingRuleBase(base) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, bookingRuleChain(base));
    strict_1.default.equal(result.status, 'applied');
    const d = result.authored;
    d.package = base.package;
    return d;
}
let fixture;
function bookingRuleRelease() {
    if (!fixture) {
        const authored = bookingRuleBase(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
