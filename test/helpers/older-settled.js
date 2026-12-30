"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.olderSettled = exports.CONTRACTS = void 0;
exports.olderSettledFile = olderSettledFile;
/**
 * GREEN-TAG-1 (review round 3, the GENERAL RULE): a company whose changes were
 * recorded before this packet let an owner open further stages for editing.
 * Its contracts have lines, a locked stage, an approval of a move, one of a
 * line and one of edits of a line: all that `openedStagesProblem` now judges.
 * `test/fixtures/stored-reads/older-settled.json` holds the changes with the
 * root each had in batch 259 (9a92a6bd8). To make it again, copy this file and
 * `older-designs.ts` into a checkout of that commit and run there
 * `node --import tsx -e "console.log(require('./test/helpers/older-settled.ts').olderSettledFile())"`.
 */
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const older_designs_js_1 = require("./older-designs.js");
const PATH = 'test/fixtures/stored-reads/older-settled.json';
exports.CONTRACTS = 'northstar.app:entity.custom_contracts';
const LINES = `${exports.CONTRACTS}_lines`;
const olderSettled = () => JSON.parse((0, node_fs_1.readFileSync)(PATH, 'utf8'));
exports.olderSettled = olderSettled;
const made = () => [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Contracts',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLineTable',
                entity: exports.CONTRACTS,
                label: 'Lines',
                fields: [{ label: 'Description', type: 'text', required: true }],
            },
            {
                kind: 'declareLifecycle',
                entity: exports.CONTRACTS,
                initial: 'Draft',
                states: [
                    { label: 'Draft' },
                    { label: 'Offered' },
                    { label: 'Agreed', locked: true },
                    { label: 'Closed', role: 'success' },
                ],
                transitions: [
                    { label: 'Offer', from: 'Draft', to: 'Offered' },
                    { label: 'Agree', from: 'Offered', to: 'Agreed' },
                    { label: 'Revise', from: 'Agreed', to: 'Draft' },
                    { label: 'Close', from: 'Agreed', to: 'Closed' },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: LINES,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Settled' }],
                transitions: [{ label: 'Settle', from: 'Open', to: 'Settled' }],
            },
        ],
    },
    {
        kind: 'changeSet',
        patches: [
            { kind: 'requireApproval', entity: exports.CONTRACTS, action: 'Agree' },
            { kind: 'requireApproval', entity: LINES, action: 'Settle' },
            {
                kind: 'requireApproval',
                entity: LINES,
                changes: true,
                whileIn: ['Settled'],
            },
        ],
    },
].map((change) => (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change)));
/** The file, as the compiler of the checkout it runs in makes it. */
function olderSettledFile() {
    const changes = made();
    const out = (0, older_designs_js_1.compiled)(changes);
    if (out.status !== 'compiled')
        throw new Error(JSON.stringify(out).slice(0, 900));
    return JSON.stringify({
        shipped: (0, older_designs_js_1.shippedNow)(),
        changes: changes.map((change, index) => ({
            change,
            releaseRoot: out.steps[index].release.releaseRoot,
        })),
    });
}
