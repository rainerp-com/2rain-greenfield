"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paper = exports.JOB_EDIT = exports.SLIP_EDIT = exports.PART_NUMBER = exports.paperTargets = exports.JOB_TYPES = exports.SLIP_TYPES = exports.via = exports.query = exports.relation = exports.field = exports.entity = void 0;
/**
 * PAPER-NAMES-1: two trades over one part. A slip that goes with goods out of
 * an order, whose lines hold a quantity and links only, and a job done on a
 * machine that stands at a site. The names are test data only.
 */
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const id = (suffix) => 'northstar.app:' + suffix;
const entity = (local) => id(local.startsWith('=')
    ? `entity.${local.slice(1)}`
    : `entity.custom_${local}`);
exports.entity = entity;
const field = (local) => id(`field.custom_${local}`);
exports.field = field;
const relation = (local) => id(`relation.custom_${local}`);
exports.relation = relation;
const query = (local) => id(`query.custom_${local}`);
exports.query = query;
const via = (...parts) => parts.join('>');
exports.via = via;
const text = (label, required = false) => ({
    label,
    type: 'text',
    required,
});
const type = (label, fields, companyOwnership = 'entityOwned') => ({ kind: 'addRecordType', label, companyOwnership, fields });
const link = (from, label, to) => ({
    kind: 'addLink',
    entity: (0, exports.entity)(from),
    label,
    target: (0, exports.entity)(to),
    required: false,
});
const quantity = { label: 'Quantity', type: 'number', required: true };
exports.SLIP_TYPES = [
    type('Client', [
        text('Name', true),
        text('Address'),
        { label: 'Hourly pay', type: 'decimal', scale: 2, required: false },
        {
            label: 'Credit',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
            required: false,
        },
    ]),
    link('client', 'Rep', '=party'),
    type('Request', [text('Name', true)]),
    link('request', 'Client', 'client'),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)('request'),
        label: 'Lines',
        fields: [quantity, text('Note')],
    },
    link('request_lines', 'Part', '=item'),
    type('Slip', [text('Name', true)]),
    link('slip', 'Request', 'request'),
    link('slip', 'Client', 'client'),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)('slip'),
        label: 'Lines',
        fields: [quantity, text('Note')],
    },
    link('slip_lines', 'Part', '=item'),
    link('slip_lines', 'Asked line', 'request_lines'),
];
exports.JOB_TYPES = [
    type('Site', [text('Name', true), text('Address')]),
    type('Machine', [text('Name', true), text('Serial number')]),
    link('machine', 'Site', 'site'),
    type('Job', [text('Name', true)]),
    link('job', 'Machine', 'machine'),
    // Many small records of a job, each about a part.
    type('Use', [text('Name', true), quantity]),
    link('use', 'Job', 'job'),
    link('use', 'Part', '=item'),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)('use'),
        label: 'Pieces',
        fields: [quantity, text('Note')],
    },
    link('use_lines', 'Part', '=item'),
];
const paperTargets = (authored) => (0, targets_js_1.documentOffers)((0, catalog_definition_js_1.catalogDefinition)(authored))
    .documentTemplateTargets ?? [];
exports.paperTargets = paperTargets;
const PART_NAME = id('field.item_name');
exports.PART_NUMBER = id('field.item_sku');
/** The packing slip: whose, where to, and what is in the box. */
exports.SLIP_EDIT = {
    label: 'Packing slip',
    documentKind: 'workOrder',
    identityField: (0, exports.field)('slip_name'),
    fields: [
        (0, exports.field)('slip_name'),
        (0, exports.via)((0, exports.relation)('slip_client'), (0, exports.field)('client_name')),
        (0, exports.via)((0, exports.relation)('slip_client'), (0, exports.field)('client_address')),
        (0, exports.via)((0, exports.relation)('slip_request'), (0, exports.field)('request_name')),
        (0, exports.via)((0, exports.relation)('slip_request'), (0, exports.relation)('request_client'), (0, exports.field)('client_name')),
    ],
    table: {
        relation: (0, exports.relation)('slip_lines_parent'),
        label: 'In the box',
        columns: [
            (0, exports.field)('slip_lines_quantity'),
            (0, exports.via)((0, exports.relation)('slip_lines_part'), PART_NAME),
            (0, exports.via)((0, exports.relation)('slip_lines_part'), exports.PART_NUMBER),
            (0, exports.via)((0, exports.relation)('slip_lines_asked_line'), (0, exports.relation)('request_lines_part'), exports.PART_NUMBER),
        ],
    },
    format: { currency: 'CAD' },
};
/** The work order: which machine, and where it stands. */
exports.JOB_EDIT = {
    label: 'Work order',
    documentKind: 'workOrder',
    identityField: (0, exports.field)('job_name'),
    fields: [
        (0, exports.field)('job_name'),
        (0, exports.via)((0, exports.relation)('job_machine'), (0, exports.field)('machine_name')),
        (0, exports.via)((0, exports.relation)('job_machine'), (0, exports.field)('machine_serial_number')),
        (0, exports.via)((0, exports.relation)('job_machine'), (0, exports.relation)('machine_site'), (0, exports.field)('site_name')),
        (0, exports.via)((0, exports.relation)('job_machine'), (0, exports.relation)('machine_site'), (0, exports.field)('site_address')),
    ],
    linked: {
        relation: (0, exports.relation)('use_job'),
        label: 'Parts used',
        columns: [(0, exports.field)('use_quantity'), (0, exports.via)((0, exports.relation)('use_part'), PART_NAME)],
        lines: {
            relation: (0, exports.relation)('use_lines_parent'),
            columns: [
                (0, exports.field)('use_lines_quantity'),
                (0, exports.via)((0, exports.relation)('use_lines_part'), exports.PART_NUMBER),
            ],
        },
    },
    format: { currency: 'CAD' },
};
const paper = (authored, local, edit = local === 'slip' ? exports.SLIP_EDIT : exports.JOB_EDIT) => (0, document_template_draft_js_1.draftDocumentTemplate)((0, exports.paperTargets)(authored), {
    kind: 'addDocumentTemplateRevision',
    entity: (0, exports.entity)(local),
    templateEdit: edit,
});
exports.paper = paper;
