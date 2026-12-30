"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HIRE = exports.JOB = exports.paperTargets = exports.paperOffers = exports.stageField = void 0;
exports.linkedPaperDesign = linkedPaperDesign;
/**
 * PAPERS-LINKED-1: a record with records that link to it, lines under those,
 * two figures worked out from them and a paper that prints all of it. The
 * same design is a job with its sections and their parts, or a hire order with
 * its deliveries and what each one carried; the names are test data only.
 */
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const id = (suffix) => 'northstar.app:' + suffix;
/** The stage of a record, which the platform keeps itself. */
const stageField = (type) => `northstar.app:derived_state_field.machine.${type}`;
exports.stageField = stageField;
/** What the form and the drafter are offered over a design. */
const paperOffers = (authored) => (0, targets_js_1.documentOffers)((0, catalog_definition_js_1.catalogDefinition)(authored));
exports.paperOffers = paperOffers;
const paperTargets = (authored) => (0, exports.paperOffers)(authored).documentTemplateTargets ?? [];
exports.paperTargets = paperTargets;
function linkedPaperDesign({ local, label, part, partLabel, line, money, staged, }) {
    const field = (one) => id(`field.${local}_${one}`);
    const partField = (one) => id(`field.${part}_${one}`);
    const lineField = (one) => id(`field.${part}_lines_${one}`);
    const entity = id(`entity.${local}`);
    const partEntity = id(`entity.${part}`);
    const link = id(`relation.${part}_${local.replace('custom_', '')}`);
    const names = {
        entity,
        partEntity,
        link,
        lines: id(`relation.${part}_lines_parent`),
        partList: id(`query.${part}_list`),
        lineList: id(`query.${part}_lines_list`),
        total: field('sum_of_parts'),
        agreed: field('agreed_total'),
        slot: field('customer_signature'),
        customer: id(`relation.${local}_customer`),
        field,
        partField,
        lineField,
    };
    /** Stages of the parts; the owner may mark an action as one that cancels. */
    const stages = (marked) => ({
        kind: 'declareLifecycle',
        entity: partEntity,
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Loaded' }, { label: 'Cancelled' }],
        transitions: [
            { label: 'Load', from: 'Planned', to: 'Loaded' },
            {
                label: 'Cancel',
                from: 'Planned',
                to: 'Cancelled',
                ...(marked && { cancels: true }),
            },
            // A shortcut and a way back: no stage is the first or the last by shape.
            { label: 'Drop', from: 'Loaded', to: 'Cancelled' },
            { label: 'Plan again', from: 'Cancelled', to: 'Planned' },
        ],
    });
    const type = [
        {
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                money
                    ? {
                        label: 'Discount',
                        type: 'money',
                        currency: { kind: 'fixed', code: money },
                        required: true,
                    }
                    : { label: 'Discount', type: 'decimal', scale: 2, required: true },
            ],
        },
        {
            kind: 'addLink',
            entity,
            target: id('entity.party'),
            label: 'Customer',
            recipientScope: 'tenantShared',
            required: false,
        },
        {
            kind: 'declareLifecycle',
            entity,
            initial: 'Quote',
            states: [{ label: 'Quote' }, { label: 'Agreed' }, { label: 'Declined' }],
            transitions: [
                { label: 'Agree', from: 'Quote', to: 'Agreed' },
                { label: 'Decline', from: 'Quote', to: 'Declined' },
            ],
        },
        {
            kind: 'addRecordType',
            label: partLabel,
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Position', type: 'number', required: true },
                money
                    ? {
                        label: 'Price',
                        type: 'money',
                        currency: { kind: 'fixed', code: money },
                        required: true,
                    }
                    : { label: 'Price', type: 'decimal', scale: 2, required: true },
                { label: 'Note', type: 'text', required: false },
                // On no paper and in no total.
                { label: 'Remark', type: 'text', required: false },
            ],
        },
        {
            kind: 'addLink',
            entity: partEntity,
            target: entity,
            label,
            required: false,
        },
        {
            kind: 'addLineTable',
            entity: partEntity,
            label: line,
            fields: [
                { label: 'What', type: 'text', required: true },
                { label: 'Quantity', type: 'decimal', scale: 2, required: true },
            ],
        },
        ...(staged ? [stages(staged.marked)] : []),
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity,
            value: {
                kind: 'total',
                label: 'Sum of parts',
                ...(staged?.counted && { stages: staged.counted }),
                relationId: link,
                aggregandFieldId: partField('price'),
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity,
            value: {
                kind: 'derivedTotal',
                label: 'Agreed total',
                scale: 2,
                showOn: ['page'],
                expression: {
                    kind: 'arithmetic',
                    operator: 'add',
                    left: { kind: 'value', label: 'Sum of parts' },
                    right: { kind: 'field', fieldId: field('discount') },
                },
            },
        },
    ];
    /** The drafter's words for the paper; the form writes the same change. */
    const edit = {
        label: `${label} paper`,
        documentKind: 'quote',
        identityField: field('name'),
        fields: [field('name')],
        linked: {
            relation: link,
            label: partLabel,
            columns: [partField('name'), partField('note'), partField('price')],
            order: { field: partField('position'), direction: 'ascending' },
            sum: partField('price'),
            ...(staged?.leaveOut && { leaveOutStages: staged.leaveOut }),
            lines: {
                relation: names.lines,
                columns: [lineField('what'), lineField('quantity')],
            },
        },
        under: [field('discount'), names.agreed],
        format: { currency: 'CAD' },
    };
    return {
        ...names,
        stages,
        label,
        edit,
        type,
        /** The paper over a design that already has the type. */
        paper: (authored, change = edit) => (0, document_template_draft_js_1.draftDocumentTemplate)((0, exports.paperTargets)(authored), {
            kind: 'addDocumentTemplateRevision',
            entity,
            templateEdit: change,
        }),
    };
}
exports.JOB = linkedPaperDesign({
    local: 'custom_job',
    label: 'Job',
    part: 'custom_section',
    partLabel: 'Section',
    line: 'Parts',
});
exports.HIRE = linkedPaperDesign({
    local: 'custom_hire',
    label: 'Hire',
    part: 'custom_delivery',
    partLabel: 'Delivery',
    line: 'Carried',
    staged: {
        marked: true,
        counted: ['Planned', 'Loaded'],
        leaveOut: ['Cancelled'],
    },
});
