"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.holders = exports.NOTE = exports.JOB = exports.RENTAL = exports.LINE = exports.HIRE = exports.TRAILER = void 0;
exports.hasNowWorld = hasNowWorld;
exports.moneyWorld = moneyWorld;
/**
 * HAS-NOW-1: the shipped application with two types an owner built.
 * Trailers stand Available, Out or Lost, the last of which nothing leaves. A
 * hire can book one, take one by its own step, and is clocked on; a line of it
 * can book one too. "Drop" ends a hire without giving anything back; "Write
 * off" is the only way on for one that was lent. With a second trailer it
 * stands in Both out, whose two ends give back one each, or in a Convoy, where
 * both come back one after the other.
 * A rental takes a trailer with Start and gives it back with Return; its Close
 * also sets the job it names Done, and Write off ends it directly. On site it
 * ends by a list of steps: Wrap up gives the trailer back and sets the job
 * Done, Sign off also clocks the person out; Abandon does neither.
 * `moneyWorld`: a type with money owed whose records book a trailer.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const pg_1 = __importDefault(require("pg"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const who_has_js_1 = require("../../packages/postgres-provider/src/who-has.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
exports.TRAILER = 'custom_trailers';
exports.HIRE = 'custom_hires';
exports.LINE = 'custom_hires_lines';
exports.RENTAL = 'custom_rentals';
exports.JOB = 'custom_jobs';
exports.NOTE = 'custom_fee_note';
const entity = (type) => `${agent_world_js_1.NS}:entity.${type}`;
/** The booking role "Loader" on a type, for a trailer that is handed over. */
const draftRole = (authored, owner, resource) => customization.draftBookingSlot(customization.bookableResourceTargets(authored), customization.bookingOwnerTargets(authored), {
    kind: 'declareBookingSlot',
    bookingSlot: {
        action: 'declare',
        ownerEntityId: entity(owner),
        resourceEntityId: entity(exports.TRAILER),
        role: 'loader',
        roleLabel: 'Loader',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
    },
}, [resource]);
function changes(base) {
    const more = [];
    const add = (...patches) => more.push(...patches);
    const now = () => {
        const applied = customization.applyCustomizationPatches(base, more);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const type = (label, local, stages, moves) => add({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }, {
        kind: 'declareLifecycle',
        entity: entity(local),
        initial: stages[0],
        states: stages.map((stage) => ({ label: stage, role: 'inProgress' })),
        transitions: moves.map(([action, from, to, cancels]) => ({
            label: action,
            from,
            to,
            ...(cancels ? { cancels } : {}),
        })),
    });
    type('Trailers', exports.TRAILER, ['Available', 'Out', 'Lost'], [
        ['Hand out', 'Available', 'Out'],
        ['Lend out', 'Available', 'Out'],
        ['Take back', 'Out', 'Available'],
        ['Miss', 'Available', 'Lost'],
    ]);
    type('Hires', exports.HIRE, [
        'Open',
        'On hire',
        'Lent',
        'Closed',
        'Dropped',
        'Called off',
        'Both out',
        'Convoy',
        'Loader left',
    ], [
        ['Close', 'Open', 'Closed'],
        ['Call off', 'Open', 'Called off', true],
        ['Start', 'Open', 'On hire'],
        ['End', 'On hire', 'Closed'],
        ['Drop', 'On hire', 'Dropped'],
        ['Lend', 'Open', 'Lent'],
        ['Write off', 'Lent', 'Dropped'],
        ['Add trailer', 'On hire', 'Both out'],
        ['End with loader', 'Both out', 'Closed'],
        ['End with trailer', 'Both out', 'Closed'],
        ['Add escort', 'On hire', 'Convoy'],
        ['Unhitch', 'Convoy', 'Loader left'],
        ['Finish', 'Loader left', 'Closed'],
        ['Give up', 'Convoy', 'Dropped'],
    ]);
    type('Jobs', exports.JOB, ['Planned', 'Done'], [['Finish', 'Planned', 'Done']]);
    type('Rentals', exports.RENTAL, ['Open', 'On hire', 'Returned', 'Closed', 'Written off', 'On site'], [
        ['Start', 'Open', 'On hire'],
        ['Return', 'On hire', 'Returned'],
        ['Close', 'Returned', 'Closed'],
        ['Write off', 'On hire', 'Written off'],
        ['Go to site', 'On hire', 'On site'],
        ['Wrap up', 'On site', 'Closed'],
        ['Sign off', 'On site', 'Closed'],
        ['Abandon', 'On site', 'Written off'],
    ]);
    for (const [owner, label, target] of [
        [exports.HIRE, 'Loader', exports.TRAILER],
        [exports.HIRE, 'Trailer', exports.TRAILER],
        [exports.RENTAL, 'Loader', exports.TRAILER],
        [exports.RENTAL, 'Job', exports.JOB],
    ])
        add({
            kind: 'addLink',
            entity: entity(owner),
            label,
            target: entity(target),
            required: false,
        });
    add({
        kind: 'addLineTable',
        entity: entity(exports.HIRE),
        label: 'Lines',
        fields: [{ label: 'Note', type: 'text' }],
    });
    const resource = customization.draftBookableResource(customization.bookableResourceTargets(now()), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(exports.TRAILER) },
    });
    const [slot, lineSlot] = [exports.HIRE, exports.LINE].map((owner) => draftRole(now(), owner, resource));
    add(resource, slot, lineSlot);
    // After the role: a type with a clock has two rights to change it, and the
    // role's form then asks which one is meant (BLOCK-GAPS, section 2).
    const time = customization.draftTimeEntries(now(), { entityId: entity(exports.HIRE) }, more);
    add(...time);
    // BATCH-263: a rental is clocked on too, and its Sign off stops the clock.
    add(...customization.draftTimeEntries(now(), { entityId: entity(exports.RENTAL) }, more));
    add(customization.draftResourceBlock((0, booking_rules_js_1.bookingRuleTargets)(now()), {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: entity(exports.TRAILER),
            fieldId: `${agent_world_js_1.NS}:derived_state_field.machine.${exports.TRAILER}`,
            values: [`${agent_world_js_1.NS}:state.${exports.TRAILER}_out`, `${agent_world_js_1.NS}:state.${exports.TRAILER}_lost`],
        },
    }));
    add((0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)(now()), {
        action: 'allowExchange',
        slotId: slot.slotId,
    }), ...[
        ['Start', 'hand_out', 'loader'],
        ['End', 'take_back', 'loader'],
        ['Lend', 'lend_out', 'loader'],
        ['Add trailer', 'hand_out', 'trailer'],
        ['End with loader', 'take_back', 'loader'],
        ['End with trailer', 'take_back', 'trailer'],
        ['Add escort', 'lend_out', 'trailer'],
        ['Unhitch', 'take_back', 'trailer'],
        ['Finish', 'take_back', 'loader'],
        ['Start', 'hand_out', 'loader', exports.RENTAL],
        ['Return', 'take_back', 'loader', exports.RENTAL],
        ['Close', 'finish', 'job', exports.RENTAL, exports.JOB],
        ['Wrap up', 'take_back', 'loader', exports.RENTAL],
        ['Wrap up', 'finish', 'job', exports.RENTAL, exports.JOB],
        ['Sign off', 'take_back', 'loader', exports.RENTAL],
        ['Sign off', 'finish', 'job', exports.RENTAL, exports.JOB],
    ].map(([action, move, link, owner = exports.HIRE, moved = exports.TRAILER]) => ({
        kind: 'addLinkedStep',
        entity: entity(owner),
        action,
        link: `${agent_world_js_1.NS}:relation.${owner}_${link}`,
        operation: (0, booking_edges_world_js_1.op)(`${moved}_action_${move}`),
    })), {
        kind: 'addLinkedStep',
        entity: entity(exports.RENTAL),
        action: 'Sign off',
        operation: (0, booking_edges_world_js_1.op)(`${exports.RENTAL}_clock_out`),
    });
    return more;
}
async function hasNowWorld(name) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const applied = customization.applyCustomizationPatches(base, changes(base));
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    // Installed as the application's own release, as the time clock's world is.
    authored.package = base.package;
    const release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, customization.customPermissionBindings(authored));
    const w = await (0, booking_edges_world_js_1.edgesWorld)(name, release);
    // The container of the edges world closes the database; the clock's hook
    // would come after it.
    const time = await (0, time_clock_world_js_1.timeWorld)(name, release, {
        ...w.world,
        close: () => Promise.resolve(),
    });
    await time.link(time.ana);
    await time.link(time.ben);
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    // The database's own hook runs first and ends these connections.
    for (const pool of [admin, time.admin])
        pool.on('error', () => undefined);
    let next = 0;
    return {
        ...w,
        time,
        admin,
        trailer: async () => (await w.world.create(exports.TRAILER, { name: `Loader ${String((next += 1))}` }, {})).recordId,
        hire: async (unit, trailer) => (await w.world.create(exports.HIRE, { name: `Hire ${String((next += 1))}` }, { ...(unit && { loader: unit }), ...(trailer && { trailer }) })).recordId,
        /** A rental of this trailer, for a job that is planned, if one is named. */
        rental: async (unit, named = true) => {
            const name = `Rental ${String((next += 1))}`;
            const job = (await w.world.create(exports.JOB, { name }, {})).recordId;
            const { recordId } = await w.world.create(exports.RENTAL, { name }, { loader: unit, ...(named && { job }) });
            return { id: recordId, job };
        },
        line: async (hire) => (await w.world.create(exports.LINE, { line_number: String((next += 1)), note: 'Extra' }, { parent: hire })).recordId,
        archive: async (type, recordId) => w.world.invoke(`${type}_archive`, {
            recordId,
            expectedRevision: (await w.world.read(type, recordId)).revision,
        }),
        /** What the one reader says of a record, as the serving login. */
        now: (type, recordId) => time.asRuntime('manager', (client, view) => (0, who_has_js_1.hasNow)(client, view.release.releaseId, {
            entityId: entity(type),
            recordId,
        })),
        /** One of a hire's own actions that also moves the trailer. */
        step: async (hire, action) => w.confirm(exports.HIRE, action, await w.review(exports.HIRE, hire, action)),
        /** The record's own page, as the manager opens it. */
        page: (type, recordId) => w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => {
            const { queryGateway, operationGateway, operationMediation, whoHas } = w.world.runtime;
            const scope = `${agent_world_js_1.NS}:parameter.${type}_get_legal_entity_scope`;
            const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(`${agent_world_js_1.NS}:surface.${type}_detail`)}&record=${recordId}&${encodeURIComponent(scope)}=${agent_world_js_1.COMPANY}`, { queryGateway, operationGateway, operationMediation, whoHas });
            return page.html;
        }),
        async close() {
            await admin.end();
            await time.close();
            await w.world.close();
        },
    };
}
/** Who has it, as short words: which block, and which record. */
const holders = (now) => now.who.map((one) => [one.source, one.holder.recordId]);
exports.holders = holders;
/** Fee notes with lines, receipts and their applications, as Customize builds
 * them (`open-item-fixture.ts`); a note books a trailer. */
async function moneyWorld(name) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const more = [...open_item_fixture_js_1.patches, ...open_item_fixture_js_1.rolePatches];
    const now = () => {
        const applied = customization.applyCustomizationPatches(base, more.map((one) => customization.CustomizationPatchSchema.parse(one)));
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    more.push({
        kind: 'addRecordType',
        label: 'Trailers',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    });
    const resource = customization.draftBookableResource(customization.bookableResourceTargets(now()), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(exports.TRAILER) },
    });
    const slot = draftRole(now(), exports.NOTE, resource);
    more.push(resource, slot);
    const authored = now();
    authored.package = base.package;
    const w = await (0, booking_edges_world_js_1.edgesWorld)(name, (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, customization.customPermissionBindings(authored)));
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    admin.on('error', () => undefined);
    // Every company shares the accounts, so one is created for none.
    const party = (0, node_crypto_1.randomUUID)();
    await w.world.invoke('custom_account_create', {
        recordId: party,
        values: { [`${agent_world_js_1.NS}:field.custom_account_name`]: 'Harbour' },
        relations: {},
    });
    const press = async (operation, recordId, type, args) => {
        const done = await w.world.invoke(operation, {
            recordId,
            expectedRevision: (await w.world.read(type, recordId)).revision,
            arguments: args,
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    return {
        ...w,
        admin,
        trailer: async () => (await w.world.create(exports.TRAILER, { name: 'Loader' }, {})).recordId,
        /** A draft over 100.00 with one line. */
        note: async () => {
            const { recordId } = await w.world.create(exports.NOTE, { name: 'Hire billed', currency: 'CAD' }, { account: party });
            const line = await w.world.create(`${exports.NOTE}_lines`, { line_number: '1', item: 'Hire', amount: '100' }, { parent: recordId });
            return {
                id: recordId,
                issue: () => press(`${exports.NOTE}_action_issue`, recordId, exports.NOTE, {
                    total: '100.00',
                    lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                        { recordId: line.recordId, revision: line.revision },
                    ]),
                }),
                void: () => press(`${exports.NOTE}_action_void`, recordId, exports.NOTE, {}),
            };
        },
        /** What the customer pays on it: a receipt, issued and applied. */
        pay: async (note, amount) => {
            const type = 'custom_receipt';
            const { recordId } = await w.world.create(type, { name: 'Bank transfer', currency: 'CAD', amount }, { account: party });
            await press(`${type}_action_issue`, recordId, type, {
                total: `${amount}.00`,
            });
            await press(`${type}_application_create`, recordId, type, {
                lines: [
                    {
                        applicationId: (0, node_crypto_1.randomUUID)(),
                        target: note,
                        amount: `${amount}.00`,
                    },
                ],
            });
        },
        async close() {
            await admin.end();
            await w.world.close();
        },
    };
}
