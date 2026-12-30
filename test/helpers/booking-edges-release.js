"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.edgesRelease = edgesRelease;
/** BOOKING-EDGES-1: the release of the three-in-one company, without a database. */
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const NS = 'northstar.app';
const COMPANY = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
const op = (local) => `${NS}:operation.${local}`;
const unitState = (local) => `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_${local}`;
/** The configured company as the next release of the demo deployment; `more`
 * are changes made through Customize after the company's own. */
function edgesRelease(more = [], 
/** Another stage list for the units that cannot be booked. */
blocked, 
/** What no Customize change makes yet, written into the design by hand. */
revise, company = (0, three_in_one_setup_js_1.composeThreeInOne)()) {
    const { base, authored: own, changes } = company;
    // BOOKING-EDGES-1 (round 6): the steps first, the list last, as this company
    // is set up: the steps say nothing, and the list carries the owner's answers.
    const said = new Set(more.flatMap((change) => change.kind === 'addLinkedStep' && change.keeps
        ? [`${change.entity} ${change.action}`]
        : []));
    const steps = blocked
        ? more.map((change) => {
            if (change.kind !== 'addLinkedStep')
                return change;
            const silent = { ...change };
            delete silent.keeps;
            return silent;
        })
        : more;
    const make = (...last) => {
        const applied = (0, apply_js_1.applyCustomizationPatches)(base, [...changes.map((change) => change.patch), ...steps, ...last], undefined, last.length > 0);
        if (applied.status !== 'applied')
            throw new Error(JSON.stringify(applied));
        return applied.authored;
    };
    const list = (of) => {
        const offers = (0, booking_rules_js_1.bookingRuleTargets)(of);
        const unit = `${NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`;
        const block = offers.blocks.find((b) => b.resourceEntity === unit);
        const predicate = {
            fieldId: block.current.predicate.fieldId,
            values: blocked.map(unitState),
        };
        return {
            kind: 'changeSet',
            patches: (0, booking_rules_js_1.draftResourceStatusChange)(offers, unit, predicate, (0, booking_rules_js_1.askedByBlock)(block, predicate).map(({ entity, action, link }) => ({
                entity,
                action,
                link,
                keeps: said.has(`${entity} ${action}`),
            }))),
        };
    };
    const made = more.length || blocked ? make() : own;
    const authored = structuredClone(blocked ? make(list(made)) : made);
    // Installed as the application's own release, as the company itself is.
    authored.package = base.package;
    // The demo deployment has no staff roles, so any holder of the right to
    // approve decides here; the journeys keep the named role.
    // The unit's page also offers its repair as a Task, as a page with a popup
    // or its own buttons does: a second route to the same move.
    const unitPage = authored.surfaces.find((s) => s.surfaceId === `${NS}:surface.${three_in_one_setup_js_1.TYPES.unit}_detail`);
    unitPage.composition.actions.push({
        actionId: `${NS}:action.${three_in_one_setup_js_1.TYPES.unit}_repair_task`,
        label: 'Repair task',
        description: 'Send this unit to repair.',
        conditions: [],
        inputs: [],
        orderKey: 90,
        steps: [
            {
                stepId: `${NS}:step.${three_in_one_setup_js_1.TYPES.unit}_repair_task`,
                operation: {
                    kind: 'operationReference',
                    schemaVersion: 'v6',
                    targetId: op(`${three_in_one_setup_js_1.TYPES.unit}_action_send_to_repair`),
                },
                bindings: [
                    {
                        path: ['recordId'],
                        value: { source: 'record', field: 'recordId' },
                    },
                    {
                        path: ['expectedRevision'],
                        value: { source: 'record', field: 'revision' },
                    },
                ],
            },
        ],
    });
    // And a Task that makes a unit like this one and moves it: the record its
    // second step names does not exist while the Task is reviewed.
    const move = (local) => ({
        kind: 'operationReference',
        schemaVersion: 'v6',
        targetId: op(`${three_in_one_setup_js_1.TYPES.unit}_${local}`),
    });
    const spare = `${NS}:step.${three_in_one_setup_js_1.TYPES.unit}_spare_create`;
    unitPage.composition.actions.push({
        actionId: `${NS}:action.${three_in_one_setup_js_1.TYPES.unit}_spare_task`,
        label: 'Spare task',
        description: 'Add a unit like this one and send it to repair.',
        conditions: [],
        inputs: [],
        orderKey: 91,
        steps: [
            {
                stepId: spare,
                operation: move('create'),
                bindings: [
                    {
                        path: ['recordId'],
                        value: { source: 'generated', value: 'uuid' },
                    },
                    {
                        path: ['legalEntityId'],
                        value: { source: 'generated', value: 'scope' },
                    },
                    {
                        path: ['values', `${NS}:field.${three_in_one_setup_js_1.TYPES.unit}_name`],
                        value: { source: 'literal', value: 'Spare' },
                    },
                    ...['stock_item', 'kept_at', 'out_at'].map((name) => ({
                        path: ['relations', `${NS}:relation.${three_in_one_setup_js_1.TYPES.unit}_${name}`],
                        // Only its review is asked for, so no unit is ever made from it.
                        value: { source: 'literal', value: COMPANY },
                    })),
                ],
            },
            {
                stepId: `${NS}:step.${three_in_one_setup_js_1.TYPES.unit}_spare_repair`,
                operation: move('action_send_to_repair'),
                bindings: [
                    {
                        path: ['recordId'],
                        value: { source: 'step', stepId: spare, field: 'recordId' },
                    },
                    {
                        path: ['expectedRevision'],
                        value: { source: 'step', stepId: spare, field: 'revision' },
                    },
                ],
            },
        ],
    });
    for (const machine of authored.stateMachines)
        for (const move of machine.transitions)
            delete move.approval?.approver;
    revise?.(authored);
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
