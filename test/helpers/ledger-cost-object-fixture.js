"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CLASS_LINK = exports.DEPARTMENT_LINK = exports.CLASS = exports.DEPARTMENT = exports.UNIT_LINK = exports.UNIT = void 0;
exports.manualRepairDefinition = manualRepairDefinition;
exports.manualDimensionsDefinition = manualDimensionsDefinition;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
exports.UNIT = 'northstar.app:entity.custom_unit';
exports.UNIT_LINK = 'northstar.app:relation.custom_journal_unit';
function manualRepairDefinition(scope = 'line') {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const change = index_js_1.CustomizationPatchSchema.parse({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Unit',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name' }],
            },
            {
                kind: 'declareJournalCostObject',
                entityId: exports.UNIT,
                scope,
                relationId: exports.UNIT_LINK,
                operationId: 'northstar.app:operation.bookkeeping_draft_post',
            },
        ],
    });
    const result = (0, index_js_1.applyCustomizationPatches)(base, [change]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status !== 'applied' && result));
    return { authored: result.authored, bindings: result.permissionBindings };
}
exports.DEPARTMENT = 'northstar.app:entity.custom_department';
exports.CLASS = 'northstar.app:entity.custom_class';
exports.DEPARTMENT_LINK = 'northstar.app:relation.custom_journal_department';
exports.CLASS_LINK = 'northstar.app:relation.custom_journal_class';
/** ME-3a: the manual repair journal with three kinds on each line: Class
 * (company-owned), the X21 Unit cost object and Department (tenant-shared). */
function manualDimensionsDefinition() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const change = index_js_1.CustomizationPatchSchema.parse({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Unit',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name' }],
            },
            {
                kind: 'addRecordType',
                label: 'Class',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name' }],
            },
            {
                kind: 'addRecordType',
                label: 'Department',
                companyOwnership: 'tenantShared',
                fields: [{ type: 'text', label: 'Name' }],
            },
            {
                kind: 'declareJournalCostObject',
                entityId: exports.UNIT,
                scope: 'line',
                relationId: exports.UNIT_LINK,
                operationId: 'northstar.app:operation.bookkeeping_draft_post',
            },
        ],
    });
    const result = (0, index_js_1.applyCustomizationPatches)(base, [change]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status !== 'applied' && result));
    const authored = structuredClone(result.authored);
    const relations = authored.relations;
    const unitLink = relations.find((r) => r.relationId === exports.UNIT_LINK);
    for (const [relationId, target, orderKey] of [
        [exports.CLASS_LINK, exports.CLASS, 1],
        [exports.DEPARTMENT_LINK, exports.DEPARTMENT, 2],
    ])
        relations.push({
            ...unitLink,
            relationId,
            targetEntity: { ...unitLink.targetEntity, targetId: target },
            orderKey: Number(unitLink.orderKey) + orderKey,
            // A company-owned line may point at a tenant-shared Department.
            ...(target === exports.DEPARTMENT ? { recipientScope: 'tenantShared' } : {}),
        });
    authored.ledgerDimensions = [
        { dimensionId: 'class', entityId: exports.CLASS },
        { dimensionId: 'department', entityId: exports.DEPARTMENT },
    ];
    const op = authored.operations.find((o) => o.operationId === 'northstar.app:operation.bookkeeping_draft_post');
    const binding = op.documentPosting;
    delete binding.costObject;
    binding.bindingVersion = 'documentPosting/v3';
    binding.dimensions = [
        { dimensionId: 'class', scope: 'line', relationId: exports.CLASS_LINK },
        { dimensionId: 'costObject', scope: 'line', relationId: exports.UNIT_LINK },
        { dimensionId: 'department', scope: 'line', relationId: exports.DEPARTMENT_LINK },
    ];
    return { authored, bindings: result.permissionBindings };
}
