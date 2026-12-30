"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.configure = exports.baseApp = void 0;
exports.ownerChain = ownerChain;
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const progress_chain_js_1 = require("./progress-chain.js");
const app = (kind, name) => 'northstar.app:' + kind + '.' + name;
// The inputs are strict owner changes. No authored metadata is added by hand.
function ownerChain(names = progress_chain_js_1.SALES_CHAIN) {
    const entity = (label) => app('entity', (0, progress_chain_js_1.local)(label));
    const lineField = (label, field) => app('field', (0, progress_chain_js_1.local)(label) + '_lines_' + field);
    const records = (label) => [
        {
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLineTable',
            entity: entity(label),
            label: 'Lines',
            fields: [
                { label: 'Hours', type: 'decimal', scale: 2, required: true },
                { label: 'Unit', type: 'text', required: true },
            ],
        },
    ];
    const count = (label, cap) => [
        ...records(label),
        {
            kind: 'addLink',
            entity: entity(label) + '_lines',
            target: entity(names.source) + '_lines',
            label: 'Authority',
            required: true,
        },
        {
            kind: 'declareLifecycle',
            entity: entity(label),
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Counted' }],
            transitions: [
                { label: 'Issue', from: 'Draft', to: 'Counted' },
                { label: 'Reopen', from: 'Counted', to: 'Draft' },
            ],
            progress: {
                sourceLink: app('relation', (0, progress_chain_js_1.local)(label) + '_lines_authority'),
                quantity: lineField(label, 'hours'),
                unit: lineField(label, 'unit'),
                apply: 'Issue',
                undo: 'Reopen',
                cap,
            },
        },
    ];
    const received = entity(names.receive);
    return [
        {
            kind: 'changeSet',
            patches: [
                ...records(names.source),
                ...count(names.receive, {
                    kind: 'stored',
                    quantity: lineField(names.source, 'hours'),
                    unit: lineField(names.source, 'unit'),
                }),
                ...count(names.giveBack, { kind: 'net', from: received }),
                ...count(names.bill, {
                    kind: 'net',
                    from: received,
                    minus: entity(names.giveBack),
                }),
            ],
        },
        {
            kind: 'changeSet',
            patches: [
                ...count(names.reverse, { kind: 'reduce', of: received }),
                ...count(names.credit, { kind: 'reduce', of: entity(names.bill) }),
            ],
        },
    ];
}
const baseApp = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
exports.baseApp = baseApp;
const configure = (changes) => (0, index_js_1.applyCustomizationPatches)((0, exports.baseApp)(), changes.map((change) => index_js_1.CustomizationPatchSchema.parse(change)), undefined, true);
exports.configure = configure;
