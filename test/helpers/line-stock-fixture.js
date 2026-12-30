"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serializeRelease = exports.applyChainWithArrivals = exports.baseWithArrivals = exports.acknowledgement = exports.tip = exports.base = exports.authoredPath = exports.op = exports.rel = exports.fld = exports.ent = exports.NS = void 0;
exports.hostChange = hostChange;
exports.lineStockMember = lineStockMember;
exports.parse = parse;
exports.applyChain = applyChain;
/**
 * PARTS-FROM-STOCK slice 1: a repair order built through Customize (the
 * design's RP-4, §1) and the "Lines take stock" member on its lines. A
 * repair order is a test case only (rule 17); a fabrication job with
 * `noun: "material"` is the second business (§12).
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
Object.defineProperty(exports, "serializeRelease", { enumerable: true, get: function () { return index_js_1.serializeRelease; } });
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const cost_home_designs_js_1 = require("./cost-home-designs.js");
exports.NS = 'northstar.app';
const ent = (local) => `${exports.NS}:entity.custom_${local}`;
exports.ent = ent;
const fld = (local) => `${exports.NS}:field.custom_${local}`;
exports.fld = fld;
const rel = (local) => `${exports.NS}:relation.custom_${local}`;
exports.rel = rel;
const op = (local) => `${exports.NS}:operation.custom_${local}`;
exports.op = op;
exports.authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = () => JSON.parse((0, node_fs_1.readFileSync)(exports.authoredPath, 'utf8'));
exports.base = base;
const tip = () => (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
exports.tip = tip;
const acknowledgement = () => (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(exports.authoredPath, 'northstar.app:package.application');
exports.acknowledgement = acknowledgement;
/** The record type with lines (one change), as an owner builds it. */
function hostChange(options = {}) {
    const label = options.label ?? 'Repair order';
    const lines = options.lines ?? 'Lines';
    const local = label.toLowerCase().replaceAll(' ', '_');
    // Customize names a record type's first line table `<record>_lines`,
    // whatever its label (apply/shared.ts lineTableEntityId).
    const lineLocal = `${local}_lines`;
    const lifecycle = options.lifecycle ?? true;
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            ...(options.locationOn === 'line'
                ? []
                : [
                    {
                        kind: 'addLink',
                        entity: (0, exports.ent)(local),
                        label: 'Take from',
                        target: `${exports.NS}:entity.location`,
                    },
                ]),
            {
                kind: 'addLineTable',
                entity: (0, exports.ent)(local),
                label: lines,
                fields: [
                    { label: 'Description', type: 'text' },
                    { label: 'Qty', type: 'decimal', scale: 2 },
                    { label: 'Price', type: 'decimal', scale: 2 },
                    ...(options.unit ? [{ label: 'Unit', type: 'text' }] : []),
                ],
            },
            {
                kind: 'addLink',
                entity: `${(0, exports.ent)(lineLocal)}`,
                label: 'Item',
                target: `${exports.NS}:entity.item`,
            },
            ...(options.locationOn === 'line'
                ? [
                    {
                        kind: 'addLink',
                        entity: `${(0, exports.ent)(lineLocal)}`,
                        label: 'Take from',
                        target: `${exports.NS}:entity.location`,
                    },
                ]
                : []),
            ...(lifecycle
                ? [
                    {
                        kind: 'declareLifecycle',
                        entity: (0, exports.ent)(local),
                        initial: 'Open',
                        states: [
                            { label: 'Open' },
                            { label: 'Parts used', role: 'inProgress' },
                            { label: 'Done', role: 'success' },
                            { label: 'Invoiced', role: 'success' },
                            { label: 'Cancelled', role: 'blocked' },
                        ],
                        transitions: [
                            { label: 'Parts used', from: 'Open', to: 'Parts used' },
                            { label: 'Done', from: 'Parts used', to: 'Done' },
                            { label: 'Reopen', from: 'Parts used', to: 'Open' },
                            { label: 'Invoice', from: 'Done', to: 'Invoiced' },
                            { label: 'Cancel', from: 'Open', to: 'Cancelled' },
                        ],
                    },
                ]
                : []),
        ],
    };
}
/** The "Lines take stock" member on that record type's lines. */
function lineStockMember(options = {}, overrides = {}) {
    const label = options.label ?? 'Repair order';
    const local = label.toLowerCase().replaceAll(' ', '_');
    // Customize names a record type's first line table `<record>_lines`,
    // whatever its label (apply/shared.ts lineTableEntityId).
    const lineLocal = `${local}_lines`;
    return {
        kind: 'declareLineStock',
        schemaVersion: 'v6',
        recordType: (0, exports.ent)(local),
        lines: (0, exports.rel)(`${lineLocal}_parent`),
        ...(options.noun ? { noun: options.noun } : {}),
        item: (0, exports.rel)(`${lineLocal}_item`),
        quantity: (0, exports.fld)(`${lineLocal}_qty`),
        ...(options.unit ? { unit: (0, exports.fld)(`${lineLocal}_unit`) } : {}),
        location: options.locationOn === 'line'
            ? { on: 'line', link: (0, exports.rel)(`${lineLocal}_take_from`) }
            : { on: 'header', link: (0, exports.rel)(`${local}_take_from`) },
        take: { when: 'button' },
        costing: 'quantityOnly',
        ...overrides,
    };
}
function parse(input) {
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed')
        throw new Error(`not parsed: ${'message' in parsed ? parsed.message : parsed.issues.join(' | ')}`);
    return parsed.patch;
}
/** Apply a chain over the first-party base. */
function applyChain(chain, from = (0, exports.base)()) {
    return (0, index_js_1.applyCustomizationPatches)(from, chain.map(parse), undefined, true);
}
/**
 * The first-party base of a company that says how goods come in at a cost:
 * its own purchases and deliveries. Taking stock at cost needs that first.
 */
let arrivals;
const baseWithArrivals = () => structuredClone((arrivals ??= (0, cost_home_designs_js_1.withDeliveries)((0, cost_home_designs_js_1.withPurchases)((0, exports.base)()))));
exports.baseWithArrivals = baseWithArrivals;
const applyChainWithArrivals = (chain, from = (0, exports.baseWithArrivals)()) => applyChain(chain, from);
exports.applyChainWithArrivals = applyChainWithArrivals;
