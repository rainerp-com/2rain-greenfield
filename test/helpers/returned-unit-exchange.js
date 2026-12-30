"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.linkOf = exports.LABELS = exports.CHECKS = void 0;
exports.withChecks = withChecks;
exports.checksAbout = checksAbout;
/**
 * GREEN-TAG-1 with UNIT-EXCHANGE-1: the hires and loans of the exchange tests,
 * whose owner lets a check be opened by an exchange and by "End"
 * (`returned-unit-exchange*.test.ts`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const booking_edges_hires_js_1 = require("./booking-edges-hires.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const entity = (type) => `${agent_world_js_1.NS}:entity.${type}`;
exports.CHECKS = {
    custom_hires: 'custom_hire_checks',
    custom_loans: 'custom_loan_checks',
};
exports.LABELS = {
    custom_hires: 'Hire checks',
    custom_loans: 'Loan checks',
};
/** The hires of the exchange tests, whose owner lets a check be opened. */
function withChecks() {
    const { base, changes: own } = (0, three_in_one_setup_js_1.composeThreeInOne)();
    const more = (0, booking_edges_hires_js_1.changes)();
    const now = () => {
        const applied = (0, index_js_1.applyCustomizationPatches)(base, [
            ...own.map((change) => change.patch),
            ...more,
        ]);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const add = (...patches) => more.push(...patches);
    // The stages in which a loader cannot be booked; the hire passes it on.
    const offers = (0, booking_rules_js_1.bookingRuleTargets)(now());
    const block = offers.blocks.find((one) => one.resourceEntity === entity(three_in_one_setup_js_1.TYPES.unit));
    const stops = {
        fieldId: block.current.predicate.fieldId,
        values: ['in_repair', ...booking_edges_hires_js_1.STOPPED].map((stage) => `${agent_world_js_1.NS}:state.${three_in_one_setup_js_1.TYPES.unit}_${stage}`),
    };
    add({
        kind: 'changeSet',
        patches: (0, booking_rules_js_1.draftResourceStatusChange)(offers, entity(three_in_one_setup_js_1.TYPES.unit), stops, (0, booking_rules_js_1.askedByBlock)(block, stops).map(({ entity: of, action, link }) => ({
            entity: of,
            action,
            link,
            keeps: false,
        }))),
    });
    for (const type of booking_edges_hires_js_1.HIRES) {
        const check = exports.CHECKS[type];
        const link = (label, target) => ({
            kind: 'addLink',
            entity: entity(check),
            label,
            target: entity(target),
            required: false,
        });
        add({
            kind: 'addRecordType',
            label: exports.LABELS[type],
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        }, link('Hire', type), link('Loader', booking_edges_hires_js_1.BOOKS[type]), {
            kind: 'declareLifecycle',
            entity: entity(check),
            initial: 'New',
            states: ['New', 'Checking', 'Done', 'Written off'].map((label) => ({
                label,
                role: 'inProgress',
            })),
            transitions: [
                { label: 'Begin check', from: 'New', to: 'Checking' },
                { label: 'Pass', from: 'Checking', to: 'Done' },
                { label: 'Write off', from: 'New', to: 'Written off' },
            ],
        }, ...[
            // From one stage that stops bookings into another: it keeps it.
            ['Begin check', 'take_to_check', true],
            ['Pass', 'checked', undefined],
        ].map(([action, move, keeps]) => ({
            kind: 'addLinkedStep',
            entity: entity(check),
            action,
            link: `${agent_world_js_1.NS}:relation.${check}_loader`,
            operation: (0, booking_edges_world_js_1.op)(`${booking_edges_hires_js_1.BOOKS[type]}_action_${move}`),
            ...(keeps && { keeps }),
        })));
        for (const step of [
            (0, returned_unit_setup_js_1.opening)({
                from: type,
                action: /^Exchange/u,
                opens: check,
                copies: { Name: 'Name' },
                moves: ['Begin check'],
            }),
            (0, returned_unit_setup_js_1.opening)({
                from: type,
                action: 'End',
                opens: check,
                copies: { Name: 'Name', Loader: 'Loader' },
            }),
        ])
            add(step.draft(now()));
    }
    return more;
}
/** The record a link of this one names, as its page reads it. */
const linkOf = (w, type, recordId, link) => w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => {
    const relationId = `${agent_world_js_1.NS}:relation.${type}_${link}`;
    const { records } = await w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${agent_world_js_1.NS}:query.${type}_get`,
        arguments: {
            recordId,
            [`${agent_world_js_1.NS}:parameter.${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            relationTargets: [relationId],
        },
    });
    return records[0]?.relationLabels?.[relationId]?.recordId ?? null;
});
exports.linkOf = linkOf;
/** Every check about this unit, from the database's own log of what was made:
 * a second one counts although no page shows it. */
async function checksAbout(w, type, unit) {
    const admin = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
    await admin.connect();
    try {
        const { rows } = await admin.query(`SELECT DISTINCT record_id::text AS id FROM platform.record_creation_occurrences
        WHERE kind='created' AND record_type=$1`, [entity(type)]);
        const about = [];
        for (const { id } of rows)
            if ((await (0, exports.linkOf)(w, type, id, 'loader')) === unit)
                about.push(id);
        return about.sort();
    }
    finally {
        await admin.end();
    }
}
