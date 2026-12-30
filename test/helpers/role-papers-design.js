"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TECHNICIAN = exports.paperOf = exports.SHEET = exports.QUOTE = exports.PAPER_TYPES = exports.JOB = exports.HIRE = exports.PIXEL = exports.relation = exports.field = exports.entity = exports.NS = void 0;
/**
 * ROLE-PDF-1: the design its tests share, apart from the world they run in, so
 * a unit test that reads it starts no database. The names are test data only.
 */
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
exports.NS = 'northstar.app:';
const entity = (local) => `${exports.NS}entity.custom_${local}`;
exports.entity = entity;
const field = (local) => `${exports.NS}field.custom_${local}`;
exports.field = field;
const relation = (local) => `${exports.NS}relation.custom_${local}`;
exports.relation = relation;
const text = (label, required = false) => ({
    label,
    type: 'text',
    required,
});
const number = (label) => ({
    label,
    type: 'decimal',
    scale: 2,
    required: false,
});
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields,
});
const link = (from, label, target) => ({
    kind: 'addLink',
    entity: (0, exports.entity)(from),
    label,
    target,
    required: false,
});
exports.PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
exports.HIRE = ['custom_hire', 'custom_hire_lines', 'custom_client'];
exports.JOB = ['custom_job', 'custom_job_lines'];
exports.PAPER_TYPES = [
    type('Client', [text('Name', true), text('Address')]),
    type('Hire', [text('Name', true), number('Price'), text('Note')]),
    link('hire', 'Client', (0, exports.entity)('client')),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)('hire'),
        label: 'Lines',
        fields: [text('What', true), number('Rate')],
    },
    type('Job', [text('Name', true), text('Finding')]),
    link('job', 'Technician', `${exports.NS}entity.party`),
    link('job', 'Hire', (0, exports.entity)('hire')),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)('job'),
        label: 'Lines',
        fields: [text('Done', true)],
    },
];
exports.QUOTE = {
    label: 'Quote',
    documentKind: 'quote',
    identityField: (0, exports.field)('hire_name'),
    fields: [
        (0, exports.field)('hire_name'),
        (0, exports.field)('hire_price'),
        `${(0, exports.relation)('hire_client')}>${(0, exports.field)('client_name')}`,
    ],
    table: {
        relation: (0, exports.relation)('hire_lines_parent'),
        label: 'What you hire',
        columns: [(0, exports.field)('hire_lines_what'), (0, exports.field)('hire_lines_rate')],
    },
    format: { currency: 'CAD' },
};
exports.SHEET = {
    label: 'Job sheet',
    documentKind: 'workOrder',
    identityField: (0, exports.field)('job_name'),
    fields: [(0, exports.field)('job_name'), (0, exports.field)('job_finding')],
    table: {
        relation: (0, exports.relation)('job_lines_parent'),
        label: 'Work',
        columns: [(0, exports.field)('job_lines_done')],
    },
    format: { currency: 'CAD' },
};
/** One paper of `of`, drafted over what the design offers. */
const paperOf = (targets, of, templateEdit, template) => (0, document_template_draft_js_1.draftDocumentTemplate)(targets, {
    kind: 'addDocumentTemplateRevision',
    entity: (0, exports.entity)(of),
    templateEdit: { ...templateEdit, ...(template && { template }) },
});
exports.paperOf = paperOf;
/** A role that sees its own jobs only, as a company writes it. */
exports.TECHNICIAN = [
    {
        kind: 'saveStaffRole',
        role: {
            roleKey: 'technician',
            label: 'Technician',
            applicationPermissions: exports.JOB.map((one) => `${exports.NS}permission.${one}_read`),
            choices: ['makePapers'],
        },
    },
    {
        kind: 'declareRoleReads',
        roleKey: 'technician',
        entity: (0, exports.entity)('job'),
        hiddenFields: [],
        ownBy: (0, exports.relation)('job_technician'),
    },
];
