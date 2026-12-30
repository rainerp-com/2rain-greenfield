"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withLinkChange = exports.op = exports.STATE = exports.edgesRelease = void 0;
exports.edgesWorld = edgesWorld;
exports.edgesOver = edgesOver;
exports.pageOf = pageOf;
/**
 * BOOKING-EDGES-1: the three-in-one company (`three-in-one-setup.ts`) opened
 * without a browser, for what its journeys are too slow to try one by one.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const booking_binding_schema_js_1 = require("../../packages/canonical-model/src/booking-binding-schema.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
const booking_edges_release_js_1 = require("./booking-edges-release.js");
Object.defineProperty(exports, "edgesRelease", { enumerable: true, get: function () { return booking_edges_release_js_1.edgesRelease; } });
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const STATE = (type) => `${agent_world_js_1.NS}:derived_state_field.machine.${type}`;
exports.STATE = STATE;
const op = (local) => `${agent_world_js_1.NS}:operation.${local}`;
exports.op = op;
/** “Change the unit” of a record type: no Customize change makes this action
 * yet, so it is added to the design as `unit-link-later` does. */
const withLinkChange = (...links) => (authored) => {
    const pairs = (typeof links[0] === 'string' ? [links] : links);
    const operations = authored.operations;
    for (const [type, link] of pairs) {
        const update = structuredClone(operations.find((o) => o.operationId === (0, exports.op)(`${type}_update`)));
        delete update.precondition;
        operations.push({
            ...update,
            operationId: (0, exports.op)(`${type}_set_${link}`),
            label: 'Change the unit',
            confirmation: 'humanRequired',
            effect: {
                entity: update.effect.entity,
                kind: 'setRelationEffect',
                relationId: `${agent_world_js_1.NS}:relation.${type}_${link}`,
                schemaVersion: update.effect.schemaVersion,
            },
        });
    }
};
exports.withLinkChange = withLinkChange;
async function edgesWorld(name, release = (0, booking_edges_release_js_1.edgesRelease)()) {
    const { world } = await (0, booking_slot_ui_world_js_1.visitWorld)(name, release);
    return { world, ...edgesOver(world) };
}
/** The manager asks for the move on the record as it is; a second person, who
 * holds the named role and nothing else, approves it. */
async function approve(world, operationId, record) {
    const url = new URL(world.databaseUrl);
    const admin = new pg_1.default.Pool({ connectionString: url.toString() });
    url.username = 'north_star_runtime';
    const runtime = new pg_1.default.Pool({ connectionString: url.toString() });
    for (const pool of [admin, runtime])
        pool.on('error', () => undefined);
    try {
        const service = new move_approval_service_js_1.PostgresMoveApprovalService(runtime);
        const decider = (0, node_crypto_1.randomUUID)();
        await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => {
            const scope = [view.tenantId, view.environmentId];
            // The named role, with the one right to approve this move.
            const approval = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((one) => one.operationId === operationId).effect.approval;
            const role = (0, node_crypto_1.randomUUID)();
            await admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
         VALUES ($1,$2,$3,'rental-approver') ON CONFLICT DO NOTHING`, [...scope, role]);
            const named = (await admin.query(`SELECT role_id FROM platform.current_policy_roles
            WHERE tenant_id=$1 AND environment_id=$2 AND role_key='rental-approver'`, scope)).rows[0].role_id;
            // One right for each approved move the test asks about.
            const held = await admin.query(`SELECT 1 FROM platform.current_policy_permission_grants
          WHERE tenant_id=$1 AND environment_id=$2 AND role_id=$3 AND permission_id=$4`, [...scope, named, approval.deciderPermissionId]);
            if (!held.rowCount)
                await admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           VALUES ($1,$2,$3,$4,$5)`, [
                    ...scope,
                    named,
                    approval.deciderPermissionId,
                    approval.deciderResourceId,
                ]);
            await admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1,$2,$3,$4,$5,$6)`, [...scope, (0, node_crypto_1.randomUUID)(), decider, named, agent_world_js_1.COMPANY]);
            const as = (principalId) => new request_context_js_1.AuthenticatedRequestEntryAdapter(() => Promise.resolve({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId,
            })).enter({});
            const approvalId = await service.request(view, await as(view.principalId), {
                operationId,
                recordId: record.recordId,
                expectedRevision: record.revision,
            });
            const decided = await service.decide(view, await as(decider), {
                operationId,
                recordId: record.recordId,
                approvalId,
                decision: 'APPROVED',
            });
            if (decided !== 'decided')
                throw new Error(`approval: ${decided}`);
        });
    }
    finally {
        await admin.end();
        await runtime.end();
    }
}
function edgesOver(world) {
    /** A record every company shares: it is created for no company. */
    const shared = async (local, values) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await world.invoke(`${local}_create`, {
            recordId,
            values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                `${agent_world_js_1.NS}:field.${local}_${name}`,
                value,
            ])),
        });
        return { recordId };
    };
    const item = (sku) => shared('item', { sku, name: `Item ${sku}`, base_unit: 'EA' });
    const place = (code) => shared('location', {
        code,
        name: `Place ${code}`,
        type: `${agent_world_js_1.NS}:option.warehouse`,
    });
    const party = (number) => shared('party', { number, name: `Party ${number}` });
    /** What every unit, job and rental of the tests points at. */
    const setting = async (code) => {
        const [stock, kept, out, customer] = [
            await item(`SKU-${code}`),
            await place(`IN-${code}`),
            await place(`OUT-${code}`),
            await party(`P-${code}`),
        ];
        return {
            customer: customer.recordId,
            place: kept.recordId,
            item: stock.recordId,
            stock: stock.recordId,
            kept: kept.recordId,
            out: out.recordId,
            unit: (name, more = {}) => world.create(three_in_one_setup_js_1.TYPES.unit, { name }, {
                ...more,
                stock_item: stock.recordId,
                kept_at: kept.recordId,
                out_at: out.recordId,
            }),
            job: (name, fleetUnit) => world.create(three_in_one_setup_js_1.TYPES.job, { name, currency: 'CAD' }, {
                location: kept.recordId,
                customer: customer.recordId,
                ...(fleetUnit ? { fleet_unit: fleetUnit } : {}),
            }),
            rental: (name, starts, ends, links = {}) => world.create(three_in_one_setup_js_1.TYPES.rental, {
                name,
                currency: 'CAD',
                starts_at: {
                    schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
                    civil: starts,
                },
                ends_at: { schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION, civil: ends },
            }, { customer: customer.recordId, ...links }),
        };
    };
    const move = async (type, recordId, action) => world.invoke(`${type}_action_${action}`, {
        recordId,
        expectedRevision: (await world.read(type, recordId)).revision,
    });
    const review = (type, recordId, action) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), (0, exports.op)(`${type}_action_${action}`), recordId, agent_world_js_1.COMPANY));
    const confirm = (type, action, reviewed, 
    /** The same key again is the same confirmation arriving twice. */
    idempotencyKey = (0, node_crypto_1.randomUUID)()) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: (0, exports.op)(`${type}_action_${action}`),
        input: reviewed.input ?? null,
        idempotencyKey,
        confirmationGrant: reviewed.grant ?? null,
    }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
    /** Presses the action `withLinkChange` adds. */
    const relink = async (action, type, recordId, target) => {
        const input = {
            recordId,
            expectedRevision: (await world.read(type, recordId)).revision,
            target,
        };
        const { entry, operationGateway, operationMediation } = world.runtime;
        const done = await entry.run(booking_slot_ui_world_js_1.manager, (view) => operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: (0, exports.op)(action),
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operationMediation.issueConfirmationGrant(view, (0, exports.op)(action), input),
        }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY)));
        if (done.outcome !== 'succeeded')
            throw new Error(JSON.stringify(done));
    };
    /** `archive` is an operation of its own, any other name an action. */
    const warnings = (type, recordId, action) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.previewMoveWarnings(view, (0, exports.op)(action === 'archive' ? `${type}_archive` : `${type}_action_${action}`), recordId, agent_world_js_1.COMPANY));
    /** A rental order the manager asked for and another person approved. */
    const agreedRental = async (make, name, starts, ends, links) => {
        const rental = await make.rental(name, starts, ends, links);
        await approve(world, (0, exports.op)(`${three_in_one_setup_js_1.TYPES.rental}_action_agree`), rental);
        await move(three_in_one_setup_js_1.TYPES.rental, rental.recordId, 'agree');
        return rental.recordId;
    };
    /** Holds and confirms `unit` for the order, for these wall times. */
    const book = async (rental, unit, start, end) => {
        const press = async (verb, args) => (await world.invoke(`${three_in_one_setup_js_1.TYPES.rental}_unit_${verb}`, {
            recordId: rental,
            expectedRevision: (await world.read(three_in_one_setup_js_1.TYPES.rental, rental)).revision,
            arguments: args,
        })).capabilityResult;
        const held = await press('hold', {
            resourceId: unit,
            quantity: '1',
            interval: { kind: 'time', start, end },
        });
        return press('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
    };
    const setDate = async (rental, name, civil) => world.invoke(`${three_in_one_setup_js_1.TYPES.rental}_update`, {
        recordId: rental,
        expectedRevision: (await world.read(three_in_one_setup_js_1.TYPES.rental, rental)).revision,
        patch: {
            [`${agent_world_js_1.NS}:field.${three_in_one_setup_js_1.TYPES.rental}_${name}`]: {
                schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
                civil,
            },
        },
    });
    /** Runs `run` while nobody holds the permission, then gives it back. */
    const without = async (permission, run) => {
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const set = (value) => admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`, [`${agent_world_js_1.NS}:permission.${permission}`]);
        try {
            await set('now()');
            return await run();
        }
        finally {
            await set('NULL');
            await admin.end();
        }
    };
    /** What takes each unit between the two instants, as the page reads it. */
    const takenOf = (unit, from, until) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => {
        const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${agent_world_js_1.NS}:query.${three_in_one_setup_js_1.TYPES.unit}_availability`);
        const scope = query.legalEntityScope;
        const { records } = await world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId: unit,
                [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? agent_world_js_1.COMPANY : [agent_world_js_1.COMPANY],
                availability: { from, until, taken: true },
            },
        });
        const answer = Object.values(records[0].values).find((value) => value && typeof value === 'object' && 'taken' in value);
        return booking_binding_schema_js_1.BookingFreeAnswer.parse(answer).taken[0].bookings;
    });
    const state = async (type, recordId) => String((await world.read(type, recordId)).values[(0, exports.STATE)(type)]).split(`state.${type}_`)[1];
    return {
        /** The manager asks for the move on the record as it is; a second person
         * approves it. */
        approved: async (type, recordId, action) => approve(world, (0, exports.op)(`${type}_action_${action}`), {
            recordId,
            revision: (await world.read(type, recordId)).revision,
        }),
        item,
        setting,
        move,
        review,
        confirm,
        state,
        relink,
        warnings,
        agreedRental,
        book,
        setDate,
        without,
        takenOf,
        TYPES: three_in_one_setup_js_1.TYPES,
    };
}
/** The record page's Tasks of one record, driven as a form post does; with
 * `line`, that row of the line table is the selected one. */
function pageOf(world, type, recordId, line) {
    const pageId = `${agent_world_js_1.NS}:surface.${type}_detail`;
    const scope = `${agent_world_js_1.NS}:parameter.${type}_get_legal_entity_scope`;
    const datasetOf = (view) => surfaceOf(view).composition.children.find((child) => child.query.targetId.endsWith(`:query.${line.type}_list`)).datasetId;
    const urlOf = (view) => `/?surface=${encodeURIComponent(pageId)}&record=${recordId}&${encodeURIComponent(scope)}=${agent_world_js_1.COMPANY}${line
        ? `&dataset=${encodeURIComponent(datasetOf(view))}&${encodeURIComponent(`select:${datasetOf(view)}`)}=${line.recordId}`
        : ''}`;
    const { queryGateway, operationGateway, operationMediation, chargesSoFar, documents, } = world.runtime;
    const gateways = {
        queryGateway,
        operationGateway,
        operationMediation,
        chargesSoFar,
        documents,
    };
    let token = '';
    const surfaceOf = (view) => (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((s) => s.surfaceId === pageId);
    return {
        /** The buttons and notices the page shows. */
        async actions() {
            return world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => (0, surface_composition_js_1.renderCompositionActions)(surfaceOf(view), await (0, surface_composition_js_1.loadSurfaceComposition)(view, surfaceOf(view), await world.read(type, recordId), urlOf(view), agent_world_js_1.COMPANY, gateways), view));
        },
        async post(action, submission = {}) {
            const response = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, surface_composition_js_1.submitCompositionAction)(view, surfaceOf(view), urlOf(view), {
                compositionAction: `${agent_world_js_1.NS}:action.${line?.type ?? type}_${action}`,
                ...(token ? { taskToken: token } : {}),
                ...submission,
            }, gateways, (html, _data, statusCode) => ({ html, statusCode })));
            token =
                /name="taskToken" value="([^"]+)"/u.exec(response.html)?.[1] ?? token;
            return response.html;
        },
    };
}
