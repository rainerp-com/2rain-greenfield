"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.note = exports.compiled = exports.shippedNow = exports.olderDesigns = void 0;
exports.olderChanges = olderChanges;
exports.olderDesignsFile = olderDesignsFile;
/**
 * BOOKING-EDGES-1, review round 9: three companies whose changes were recorded
 * before this packet asked its two new questions (`undecidedSteps`,
 * `mutualWaits`). `test/fixtures/stored-reads/older-designs.json` holds the
 * changes with the root each had in batch 259 (9a92a6bd8). To make it again,
 * copy this file into a checkout of that commit and run there
 * `node --import tsx -e "console.log(require('./test/helpers/older-designs.ts').olderDesignsFile())"`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const sandbox_chain_js_1 = require("../../packages/customization/src/sandbox-chain.js");
const combined_business_js_1 = require("./combined-business.js");
const NS = 'northstar.app';
const PATH = 'test/fixtures/stored-reads/older-designs.json';
const entity = (type) => `${NS}:entity.custom_${type}`;
const relation = (local) => `${NS}:relation.custom_${local}`;
const LOADER = entity('loaders');
const JOB = entity('jobs');
const VISIT = entity('visits');
const olderDesigns = () => JSON.parse((0, node_fs_1.readFileSync)(PATH, 'utf8'));
exports.olderDesigns = olderDesigns;
/** The shipped application a stored root rests on. */
const shippedNow = () => (0, node_crypto_1.createHash)('sha256')
    .update((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json'))
    .digest('hex');
exports.shippedNow = shippedNow;
/** What the service sends to the isolated compile, in process. */
const compiled = (chain, extra = {}) => (0, sandbox_chain_js_1.compileChain)({ acknowledgement: combined_business_js_1.acknowledgement, base: combined_business_js_1.base, chain, tip: (0, index_js_1.serializeRelease)(combined_business_js_1.tip), ...extra }, {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 2 * 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 120_000,
});
exports.compiled = compiled;
const type = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const link = (from, label, target) => ({
    kind: 'addLink',
    entity: from,
    label,
    target,
    required: false,
});
const stages = (of, states, moves) => ({
    kind: 'declareLifecycle',
    entity: of,
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const step = (action, move) => ({
    kind: 'addLinkedStep',
    entity: JOB,
    action,
    link: relation('jobs_loader'),
    operation: `${NS}:operation.custom_loaders_action_${move}`,
});
const waits = (of, action, over, stage) => ({
    kind: 'guardMove',
    entity: of,
    action,
    requires: { kind: 'linkedIn', link: relation(over), states: [stage] },
});
const colour = (of) => ({
    kind: 'addField',
    entity: of,
    field: { label: 'Colour', type: 'text' },
});
const set = (patches) => ({ kind: 'changeSet', patches });
/** A shop that hires loaders out and has jobs on them, in one change, and the
 * list of stages in which a loader cannot be booked. */
function shop(loader, job, steps, blocked) {
    const own = [
        type('Loaders'),
        stages(LOADER, ...loader),
        type('Hires'),
        type('Jobs'),
        link(JOB, 'Loader', LOADER),
        stages(JOB, ...job),
        ...steps,
    ];
    const design = (...patches) => {
        const applied = (0, index_js_1.applyCustomizationPatches)(combined_business_js_1.base, patches);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const authored = design(set(own));
    const resources = (0, booking_slot_js_1.bookableResourceTargets)(authored);
    const resource = (0, booking_slot_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: LOADER },
    });
    const slot = (0, booking_slot_js_1.draftBookingSlot)(resources, (0, booking_slot_js_1.bookingOwnerTargets)(authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: entity('hires'),
            resourceEntityId: LOADER,
            role: 'unit',
            roleLabel: 'Loader',
            fulfilment: 'tracked',
            maxBackdateDays: 31,
        },
    }, [resource]);
    const first = set([...own, resource, slot]);
    const machine = authored.stateMachines.find((m) => m.entity.targetId === LOADER);
    const list = (0, booking_rules_js_1.draftResourceBlock)((0, booking_rules_js_1.bookingRuleTargets)(design(first)), {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: LOADER,
            fieldId: (0, booking_rules_js_1.lifecycleStateField)(String(machine.machineId)),
            values: blocked.map((stage) => `${NS}:state.custom_loaders_${stage}`),
        },
    });
    return [first, list];
}
/** A change that has nothing to do with any of it. */
exports.note = {
    kind: 'addField',
    entity: entity('jobs'),
    field: { label: 'Remark', type: 'text' },
};
/** The changes, made anew. */
function olderChanges() {
    const made = (changes, offending) => ({
        changes: changes.map((change) => (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change))),
        offending,
    });
    return {
        // The list is the last word on "To paint", and nobody was asked who has
        // the loader after it.
        paint: made([
            ...shop([
                ['Available', 'In repair', 'In paint'],
                [
                    ['Send to repair', 'Available', 'In repair'],
                    ['Paint', 'In repair', 'In paint'],
                    ['Paint is dry', 'In paint', 'Available'],
                ],
            ], [
                ['Open', 'Loader in repair', 'Painting', 'Closed'],
                [
                    ['Take loader in', 'Open', 'Loader in repair'],
                    ['To paint', 'Loader in repair', 'Painting'],
                    ['Finish', 'Painting', 'Closed'],
                ],
            ], [
                step('Take loader in', 'send_to_repair'),
                step('To paint', 'paint'),
                step('Finish', 'paint_is_dry'),
            ], ['in_repair', 'in_paint']),
            colour(LOADER),
        ], 1),
        // Two plain rules that wait for each other. Nothing takes a rule off.
        waiting: made([
            set([
                type('Jobs'),
                type('Visits'),
                link(JOB, 'Visit', VISIT),
                link(VISIT, 'Job', JOB),
                stages(JOB, ['Open', 'Closed'], [['Close', 'Open', 'Closed']]),
                stages(VISIT, ['Planned', 'Finished'], [['Finish', 'Planned', 'Finished']]),
            ]),
            waits(JOB, 'Close', 'jobs_visit', 'Finished'),
            waits(VISIT, 'Finish', 'visits_job', 'Closed'),
            colour(VISIT),
        ], 2),
        // "Ready" waits for what only "Hand back" brings, put right by taking the
        // step off "Hand back", as the sentence of today advises.
        putRight: made([
            set(shop([
                ['Available', 'In repair'],
                [
                    ['Send to repair', 'Available', 'In repair'],
                    ['Back in service', 'In repair', 'Available'],
                ],
            ], [
                ['Open', 'Loader in repair', 'Done', 'Closed'],
                [
                    ['Take loader in', 'Open', 'Loader in repair'],
                    ['Ready', 'Loader in repair', 'Done'],
                    ['Hand back', 'Done', 'Closed'],
                ],
            ], [
                step('Take loader in', 'send_to_repair'),
                step('Hand back', 'back_in_service'),
            ], ['in_repair']).flatMap((change) => change.kind === 'changeSet' ? change.patches : [change])),
            waits(JOB, 'Ready', 'jobs_loader', 'Available'),
            {
                kind: 'addLinkedStep',
                entity: JOB,
                action: 'Hand back',
                remove: true,
            },
        ], 1),
    };
}
/** The file, as the compiler of the checkout it runs in makes it. */
function olderDesignsFile() {
    const designs = Object.fromEntries(Object.entries(olderChanges()).map(([name, { changes, offending }]) => {
        const out = (0, exports.compiled)(changes);
        if (out.status !== 'compiled')
            throw new Error(`${name}: ${JSON.stringify(out).slice(0, 900)}`);
        return [
            name,
            {
                offending,
                changes: changes.map((change, index) => ({
                    change,
                    releaseRoot: out.steps[index].release.releaseRoot,
                })),
            },
        ];
    }));
    return JSON.stringify({ shipped: (0, exports.shippedNow)(), ...designs });
}
