"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.workLogTypes = exports.deliveryId = exports.repairOrderId = exports.WORK_NS = void 0;
exports.workLogChain = workLogChain;
exports.workLogAuthored = workLogAuthored;
exports.workLogRelease = workLogRelease;
/**
 * WORK-LOG slice 1: a compiled platform release on the first-party app plus two
 * Customize-built, company-owned record types that keep a work log -- a Repair
 * order (kinds Found / Did / Next, required; anyone with the permission writes)
 * and a Delivery (no kinds; only people linked to a worker write).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.WORK_NS = 'northstar.app';
const at = (local) => `${exports.WORK_NS}:${local}`;
exports.repairOrderId = at('entity.custom_repair_order');
exports.deliveryId = at('entity.custom_delivery');
exports.workLogTypes = [
    {
        kind: 'addRecordType',
        label: 'Repair order',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Status', type: 'choice', options: ['Open', 'Done'] },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Delivery',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
];
function authoredOf(base, chain) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
function workLogChain(base) {
    const chain = [...exports.workLogTypes];
    const blocks = [
        {
            entityId: exports.repairOrderId,
            categories: { required: true, labels: ['Found', 'Did', 'Next'] },
            writers: 'permitted',
        },
        {
            entityId: exports.deliveryId,
            categories: null,
            writers: 'permittedLinkedWorkers',
        },
    ];
    for (const block of blocks) {
        const drafted = (0, index_js_1.draftWorkLog)(authoredOf(base, chain), block, chain);
        chain.push(drafted);
    }
    return chain;
}
function workLogAuthored(base) {
    const authored = authoredOf(base, workLogChain(base));
    authored.package = base.package;
    return authored;
}
const readApp = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const readCompiled = () => (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
let fixture;
function workLogRelease() {
    if (!fixture) {
        const authored = workLogAuthored(readApp());
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(readCompiled(), authored, (0, index_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
