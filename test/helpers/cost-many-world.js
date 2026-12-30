"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RENTED_UNIT = exports.entity = void 0;
exports.letsRelease = letsRelease;
exports.letsWorld = letsWorld;
/**
 * COST-MANY-1: Units and Lets that collect cost; a let books a unit and may
 * name it in a link that can stay empty. A test adds its own types to it.
 * Every name is an example; no runtime code knows them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
const entity = (local) => `${agent_world_js_1.NS}:entity.custom_${local}`;
exports.entity = entity;
exports.RENTED_UNIT = `${agent_world_js_1.NS}:relation.custom_lets_rented_unit`;
function letsRelease(more = {}) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const chain = ['Units', 'Lets', ...(more.types ?? [])].map((label) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }));
    const apply = () => {
        const result = (0, index_js_1.applyCustomizationPatches)(base, chain, undefined, true);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
        return result.authored;
    };
    for (const label of more.billed ?? []) {
        const change = (0, index_js_1.draftLinkedDocument)(apply(), `${agent_world_js_1.NS}:entity.location`, label, 'number', {
            linesLabel: 'Entries',
            valueLabel: 'Quantity',
            columns: [{ label: 'Charge', format: 'money' }],
            headerReference: { label: 'Customer', target: `${agent_world_js_1.NS}:entity.party` },
            reference: { label: 'Product', target: `${agent_world_js_1.NS}:entity.item` },
            stock: 'demandAndTake',
            invoice: {
                label: label + ' bill',
                amountLabel: 'Charge',
                prefix: label.slice(0, 2).toUpperCase(),
            },
        });
        strict_1.default.ok(change, label + ' was not drafted');
        chain.push((0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change)));
    }
    chain.push(...[['lets', 'Rented unit', 'units'], ...(more.links ?? [])].map(([from, label, to]) => ({
        kind: 'addLink',
        entity: (0, exports.entity)(from),
        label,
        target: (0, exports.entity)(to),
        required: false,
    })), ...['units', 'lets', ...(more.costs ?? [])].map((local) => ({
        kind: 'declareJournalCostObject',
        entityId: (0, exports.entity)(local),
    })));
    const before = apply();
    const resources = (0, index_js_1.bookableResourceTargets)(before);
    const resource = (0, index_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: (0, exports.entity)('units') },
    });
    chain.push(resource, ...['lets', ...(more.books ?? [])].map((local) => (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(before), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: (0, exports.entity)(local),
            resourceEntityId: (0, exports.entity)('units'),
            role: 'unit',
            roleLabel: 'Unit',
            fulfilment: 'tracked',
            maxBackdateDays: 1,
        },
    }, [resource])));
    const authored = apply();
    authored.package = base.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
/** What the tests do with lets and units, each as an ordinary invocation. */
function letsWorld(world, admin) {
    const make = async (local, name, links = {}) => (await world.create('custom_' + local, { name }, links)).recordId;
    const command = async (let_, verb, args) => (await world.invoke('custom_lets_unit_' + verb, {
        recordId: let_,
        expectedRevision: (await world.read('custom_lets', let_)).revision,
        arguments: args,
    })).capabilityResult;
    const book = async (let_, unit, from, to) => {
        const held = await command(let_, 'hold', {
            resourceId: unit,
            quantity: '1',
            interval: (0, booking_slot_ui_world_js_1.interval)(from, to),
        });
        return command(let_, 'confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
    };
    const figures = (unit) => (0, booking_slot_ui_world_js_1.run)(world, (view) => world.runtime.linkedFigures(view, agent_world_js_1.COMPANY, {
        entityId: (0, exports.entity)('units'),
        recordId: unit,
    }));
    /** The booking engine's own clock, from now on `minutes` into a booking. */
    const clock = async (bookingId) => {
        const { rows: [agreed], } = await admin.query('SELECT lower(agreed_interval) AS at FROM platform.booking_commitments WHERE booking_id=$1', [bookingId]);
        const at = (minutes) => new Date(agreed.at.getTime() + minutes * 60_000).toISOString();
        await admin.query('CREATE TABLE IF NOT EXISTS public.booking_test_clock(instant timestamptz NOT NULL)');
        const set = async (minutes) => {
            await admin.query('DELETE FROM public.booking_test_clock');
            await admin.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
                at(minutes),
            ]);
        };
        await set(10);
        await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        return { at, set };
    };
    return { make, command, book, figures, clock };
}
