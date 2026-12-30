"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.installed = exports.releaseWithGiving = exports.keyedRoleReadsRelease = exports.roleReadsRelease = exports.shop = exports.clockOnJobs = exports.visitCalendar = exports.FEE = exports.bookMachines = exports.jobApprovals = exports.ESTIMATE = exports.ownJobs = exports.hide = exports.technicianRole = exports.SHOP = exports.TECHNICIAN = exports.MARGIN = exports.PRICE = exports.VISIT = exports.TASK = exports.JOB = exports.MACHINE = exports.permission = exports.relation = exports.field = exports.entity = void 0;
exports.shopOf = shopOf;
/**
 * READ-SCOPE-1: machines with a purchase price and jobs with tasks, on the
 * shipped application, and a role that is kept from some of it. Test words
 * only: no runtime code knows them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const keyed_release_js_1 = require("./keyed-release.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const N = 'northstar.app:';
const entity = (local) => `${N}entity.${local}`;
exports.entity = entity;
const field = (local) => `${N}field.${local}`;
exports.field = field;
const relation = (local) => `${N}relation.${local}`;
exports.relation = relation;
const permission = (local) => `${N}permission.${local}`;
exports.permission = permission;
exports.MACHINE = 'custom_machines';
exports.JOB = 'custom_jobs';
exports.TASK = `${exports.JOB}_lines`;
exports.VISIT = 'custom_visits';
exports.PRICE = (0, exports.field)(`${exports.MACHINE}_purchase_price`);
exports.MARGIN = (0, exports.field)(`${exports.MACHINE}_margin`);
exports.TECHNICIAN = 'technician';
const set = (patches) => ({ kind: 'changeSet', patches });
const type = (label, more = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const link = (from, label, to) => ({
    kind: 'addLink',
    entity: (0, exports.entity)(from),
    label,
    target: (0, exports.entity)(to),
    required: false,
});
const number = (label) => ({ label, type: 'decimal', scale: 2 });
const total = (on, label, relationId, aggregandFieldId) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, exports.entity)(on),
    value: { kind: 'total', label, relationId, aggregandFieldId },
});
const read = (fieldId) => ({ kind: 'field', fieldId });
exports.SHOP = [
    set([
        type('Machines', [
            number('Purchase price'),
            number('Sell price'),
            number('Margin'),
            { label: 'Remark', type: 'text' },
        ]),
        type('Jobs', [{ ...number('Value'), required: true }, number('Estimate')]),
        link(exports.JOB, 'Technician', 'party'),
        link(exports.JOB, 'Machine', exports.MACHINE),
        {
            kind: 'addLineTable',
            entity: (0, exports.entity)(exports.JOB),
            label: 'Tasks',
            fields: [
                { label: 'What', type: 'text', required: true },
                { ...number('Hours'), required: true },
                number('Rate'),
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)(exports.JOB),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Done' }],
            transitions: [
                { label: 'Finish', from: 'Open', to: 'Done' },
                { label: 'Reopen', from: 'Done', to: 'Open' },
            ],
        },
        type('Visits'),
        link(exports.VISIT, 'Job', exports.JOB),
    ]),
    set([
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, exports.entity)(exports.MACHINE),
            value: {
                kind: 'derived',
                fieldId: exports.MARGIN,
                expression: {
                    kind: 'arithmetic',
                    operator: 'subtract',
                    left: read((0, exports.field)(`${exports.MACHINE}_sell_price`)),
                    right: read(exports.PRICE),
                },
            },
        },
        total(exports.JOB, 'Hours done', (0, exports.relation)(`${exports.TASK}_parent`), (0, exports.field)(`${exports.TASK}_hours`)),
        total(exports.MACHINE, 'Worth of jobs', (0, exports.relation)(`${exports.JOB}_machine`), (0, exports.field)(`${exports.JOB}_value`)),
    ]),
];
/** A role that may do everything with the three types. */
const technicianRole = (authored, also = []) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey: exports.TECHNICIAN,
        label: 'Technician',
        applicationPermissions: authored.permissions
            .map((one) => String(one.permissionId))
            .filter((id) => id.includes(':permission.custom_') || also.includes(id)),
    },
});
exports.technicianRole = technicianRole;
const hide = (type, ...fields) => ({
    kind: 'declareRoleReads',
    roleKey: exports.TECHNICIAN,
    entity: (0, exports.entity)(type),
    hiddenFields: fields,
});
exports.hide = hide;
exports.ownJobs = {
    ...(0, exports.hide)(exports.JOB),
    ownBy: (0, exports.relation)(`${exports.JOB}_technician`),
};
exports.ESTIMATE = (0, exports.field)(`${exports.JOB}_estimate`);
/** Finishing a job needs a yes, and so does a change of a finished one. */
exports.jobApprovals = [
    { kind: 'requireApproval', entity: (0, exports.entity)(exports.JOB), action: 'Finish' },
    {
        kind: 'requireApproval',
        entity: (0, exports.entity)(exports.JOB),
        changes: true,
        whileIn: ['Done'],
    },
];
/** A visit books a machine. */
const bookMachines = (authored) => {
    const resources = (0, index_js_1.bookableResourceTargets)(authored);
    const machine = (0, index_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: (0, exports.entity)(exports.MACHINE) },
    });
    return set([
        machine,
        (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(authored), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: (0, exports.entity)(exports.VISIT),
                resourceEntityId: (0, exports.entity)(exports.MACHINE),
                role: 'machine',
                roleLabel: 'Machine',
                writePermission: (0, exports.permission)(`${exports.VISIT}_update`),
                fulfilment: 'scheduled',
            },
        }, [machine]),
    ]);
};
exports.bookMachines = bookMachines;
exports.FEE = (0, exports.field)(`${exports.VISIT}_fee`);
/** Visits have a fee, and a calendar of their bookings with its own right. */
exports.visitCalendar = [
    exports.bookMachines,
    { kind: 'addField', entity: (0, exports.entity)(exports.VISIT), field: number('Fee') },
    (authored) => (0, index_js_1.draftResourceRowsRevision)(authored, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Machines day by day',
        entity: (0, exports.entity)(exports.VISIT),
    }),
];
/** Design data no change kind writes yet: a saved job is given to somebody. */
const giveJobs = (authored) => {
    const operations = authored.operations;
    const { changeApproval, ...update } = operations.find((one) => one.operationId === `${N}operation.${exports.JOB}_update`);
    void changeApproval;
    return {
        ...authored,
        operations: [
            ...operations,
            {
                ...update,
                operationId: `${N}operation.${exports.JOB}_set_technician`,
                label: 'Give to somebody',
                confirmation: 'humanRequired',
                effect: {
                    ...update.effect,
                    kind: 'setRelationEffect',
                    relationId: (0, exports.relation)(`${exports.JOB}_technician`),
                },
            },
        ],
    };
};
/** People clock in and out on a job. */
const clockOnJobs = (authored, chain) => {
    const drafted = (0, index_js_1.draftTimeEntries)(authored, { entityId: (0, exports.entity)(exports.JOB) }, chain);
    return drafted.length === 1 ? drafted[0] : set(drafted);
};
exports.clockOnJobs = clockOnJobs;
let shipped;
const recorded = (change) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(change);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return (0, index_js_1.preparePatchForRecording)(parsed.patch);
};
/** The shop after `changes`, or what the last one is refused with. */
const shop = (...changes) => shopOf(exports.SHOP, exports.technicianRole, ...changes);
exports.shop = shop;
function shopOf(first, ...changes) {
    shipped ??= JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const chain = first.map(recorded);
    let done = (0, index_js_1.applyCustomizationPatches)(shipped, chain);
    strict_1.default.equal(done.status, 'applied', JSON.stringify(done).slice(0, 900));
    let authored = done.authored;
    for (const given of changes) {
        const change = typeof given === 'function' ? given(authored, chain) : given;
        chain.push(recorded(change));
        done = (0, index_js_1.applyCustomizationPatches)(shipped, chain);
        if (done.status !== 'applied')
            return { authored, said: done.message };
        // As Save does: the buttons an engine brings are written into the change.
        const plain = chain.at(-1);
        const written = (0, index_js_1.withEngineButtons)(plain, authored, done.authored);
        if (written !== plain) {
            chain.splice(-1, 1, written);
            done = (0, index_js_1.applyCustomizationPatches)(shipped, chain);
            strict_1.default.equal(done.status, 'applied', JSON.stringify(done).slice(0, 900));
        }
        authored = done.authored;
    }
    return { authored, said: null };
}
const roleReadsRelease = (...changes) => (0, exports.installed)((authored) => authored, changes);
exports.roleReadsRelease = roleReadsRelease;
/** FIND-AND-NOTICE-1: the same, with the stored search key of every type. */
const keyedRoleReadsRelease = (...changes) => {
    const { authored, said } = (0, exports.shop)(...changes);
    strict_1.default.equal(said, null);
    return (0, keyed_release_js_1.keyedRelease)({ ...authored, package: shipped.package });
};
exports.keyedRoleReadsRelease = keyedRoleReadsRelease;
const releaseWithGiving = (...changes) => (0, exports.installed)(giveJobs, changes);
exports.releaseWithGiving = releaseWithGiving;
const installed = (revise, changes) => {
    const { authored, said } = (0, exports.shop)(...changes);
    strict_1.default.equal(said, null);
    // Installed as a next version of the shipped application.
    return (0, time_billing_fixture_js_1.releaseOf)({ ...revise(authored), package: shipped.package });
};
exports.installed = installed;
