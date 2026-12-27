/**
 * PAPER-NAMES-1: two trades over one part. A slip that goes with goods out of
 * an order, whose lines hold a quantity and links only, and a job done on a
 * machine that stands at a site. The names are test data only.
 */
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { documentOffers } from '../../packages/customization/src/targets.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
export const entity = (local: string) =>
  id(
    local.startsWith('=')
      ? `entity.${local.slice(1)}`
      : `entity.custom_${local}`,
  );
export const field = (local: string) => id(`field.custom_${local}`);
export const relation = (local: string) => id(`relation.custom_${local}`);
export const query = (local: string) => id(`query.custom_${local}`);
export const via = (...parts: readonly string[]) => parts.join('>');

const text = (label: string, required = false) => ({
  label,
  type: 'text',
  required,
});
const type = (
  label: string,
  fields: readonly object[],
  companyOwnership = 'entityOwned',
) => ({ kind: 'addRecordType', label, companyOwnership, fields });
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
const quantity = { label: 'Quantity', type: 'number', required: true };

export const SLIP_TYPES = [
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
    entity: entity('request'),
    label: 'Lines',
    fields: [quantity, text('Note')],
  },
  link('request_lines', 'Part', '=item'),
  type('Slip', [text('Name', true)]),
  link('slip', 'Request', 'request'),
  link('slip', 'Client', 'client'),
  {
    kind: 'addLineTable',
    entity: entity('slip'),
    label: 'Lines',
    fields: [quantity, text('Note')],
  },
  link('slip_lines', 'Part', '=item'),
  link('slip_lines', 'Asked line', 'request_lines'),
];
export const JOB_TYPES = [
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
    entity: entity('use'),
    label: 'Pieces',
    fields: [quantity, text('Note')],
  },
  link('use_lines', 'Part', '=item'),
];

export const paperTargets = (authored: unknown) =>
  documentOffers(catalogDefinition(authored as never) as never)
    .documentTemplateTargets ?? [];

const PART_NAME = id('field.item_name');
export const PART_NUMBER = id('field.item_sku');
/** The packing slip: whose, where to, and what is in the box. */
export const SLIP_EDIT = {
  label: 'Packing slip',
  documentKind: 'workOrder',
  identityField: field('slip_name'),
  fields: [
    field('slip_name'),
    via(relation('slip_client'), field('client_name')),
    via(relation('slip_client'), field('client_address')),
    via(relation('slip_request'), field('request_name')),
    via(
      relation('slip_request'),
      relation('request_client'),
      field('client_name'),
    ),
  ],
  table: {
    relation: relation('slip_lines_parent'),
    label: 'In the box',
    columns: [
      field('slip_lines_quantity'),
      via(relation('slip_lines_part'), PART_NAME),
      via(relation('slip_lines_part'), PART_NUMBER),
      via(
        relation('slip_lines_asked_line'),
        relation('request_lines_part'),
        PART_NUMBER,
      ),
    ],
  },
  format: { currency: 'CAD' },
};
/** The work order: which machine, and where it stands. */
export const JOB_EDIT = {
  label: 'Work order',
  documentKind: 'workOrder',
  identityField: field('job_name'),
  fields: [
    field('job_name'),
    via(relation('job_machine'), field('machine_name')),
    via(relation('job_machine'), field('machine_serial_number')),
    via(relation('job_machine'), relation('machine_site'), field('site_name')),
    via(
      relation('job_machine'),
      relation('machine_site'),
      field('site_address'),
    ),
  ],
  linked: {
    relation: relation('use_job'),
    label: 'Parts used',
    columns: [field('use_quantity'), via(relation('use_part'), PART_NAME)],
    lines: {
      relation: relation('use_lines_parent'),
      columns: [
        field('use_lines_quantity'),
        via(relation('use_lines_part'), PART_NUMBER),
      ],
    },
  },
  format: { currency: 'CAD' },
};

export const paper = (
  authored: unknown,
  local: 'slip' | 'job',
  edit: object = local === 'slip' ? SLIP_EDIT : JOB_EDIT,
) =>
  draftDocumentTemplate(paperTargets(authored), {
    kind: 'addDocumentTemplateRevision',
    entity: entity(local),
    templateEdit: edit,
  });
