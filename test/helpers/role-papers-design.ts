/**
 * ROLE-PDF-1: the design its tests share, apart from the world they run in, so
 * a unit test that reads it starts no database. The names are test data only.
 */
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';

export const NS = 'northstar.app:';
export const entity = (local: string) => `${NS}entity.custom_${local}`;
export const field = (local: string) => `${NS}field.custom_${local}`;
export const relation = (local: string) => `${NS}relation.custom_${local}`;
const text = (label: string, required = false) => ({
  label,
  type: 'text',
  required,
});
const number = (label: string) => ({
  label,
  type: 'decimal',
  scale: 2,
  required: false,
});
const type = (label: string, fields: readonly object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const link = (from: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target,
  required: false,
});
export const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
export const HIRE = ['custom_hire', 'custom_hire_lines', 'custom_client'];
export const JOB = ['custom_job', 'custom_job_lines'];

export const PAPER_TYPES = [
  type('Client', [text('Name', true), text('Address')]),
  type('Hire', [text('Name', true), number('Price'), text('Note')]),
  link('hire', 'Client', entity('client')),
  {
    kind: 'addLineTable',
    entity: entity('hire'),
    label: 'Lines',
    fields: [text('What', true), number('Rate')],
  },
  type('Job', [text('Name', true), text('Finding')]),
  link('job', 'Technician', `${NS}entity.party`),
  link('job', 'Hire', entity('hire')),
  {
    kind: 'addLineTable',
    entity: entity('job'),
    label: 'Lines',
    fields: [text('Done', true)],
  },
];

export const QUOTE = {
  label: 'Quote',
  documentKind: 'quote',
  identityField: field('hire_name'),
  fields: [
    field('hire_name'),
    field('hire_price'),
    `${relation('hire_client')}>${field('client_name')}`,
  ],
  table: {
    relation: relation('hire_lines_parent'),
    label: 'What you hire',
    columns: [field('hire_lines_what'), field('hire_lines_rate')],
  },
  format: { currency: 'CAD' },
};

export const SHEET = {
  label: 'Job sheet',
  documentKind: 'workOrder',
  identityField: field('job_name'),
  fields: [field('job_name'), field('job_finding')],
  table: {
    relation: relation('job_lines_parent'),
    label: 'Work',
    columns: [field('job_lines_done')],
  },
  format: { currency: 'CAD' },
};
/** One paper of `of`, drafted over what the design offers. */
export const paperOf = (
  targets: Parameters<typeof draftDocumentTemplate>[0],
  of: string,
  templateEdit: object,
  template?: string,
) =>
  draftDocumentTemplate(targets, {
    kind: 'addDocumentTemplateRevision',
    entity: entity(of),
    templateEdit: { ...templateEdit, ...(template && { template }) },
  } as never) as unknown as { templateId: string };

/** A role that sees its own jobs only, as a company writes it. */
export const TECHNICIAN = [
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'technician',
      label: 'Technician',
      applicationPermissions: JOB.map((one) => `${NS}permission.${one}_read`),
      choices: ['makePapers'],
    },
  },
  {
    kind: 'declareRoleReads',
    roleKey: 'technician',
    entity: entity('job'),
    hiddenFields: [],
    ownBy: relation('job_technician'),
  },
];
