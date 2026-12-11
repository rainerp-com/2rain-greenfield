/**
 * X5-DOCGEN slice 1 test fixture: an inspection with findings raises a repair
 * order with lines (rule 17: a test case only, no business word in code). The
 * repair order's line Amount is a calculated value (Hours x Rate), and the
 * repair order has NO record template binding (N1: lines run through the
 * shared line-insert function, not templateLines).
 */
const NS = 'northstar.app:';
export const DOCGEN = {
  inspection: `${NS}entity.custom_inspection`,
  findings: `${NS}entity.custom_inspection_lines`,
  findingsParent: `${NS}relation.custom_inspection_lines_parent`,
  repair: `${NS}entity.custom_repair_order`,
  repairLines: `${NS}entity.custom_repair_order_lines`,
  repairLinesParent: `${NS}relation.custom_repair_order_lines_parent`,
  backLink: `${NS}relation.custom_repair_order_inspection`,
  field: (local: string) => `${NS}field.custom_${local}`,
  operation: `${NS}operation.custom_inspection_repair_order_generate`,
  permission: `${NS}permission.custom_inspection_repair_order_generate`,
  action: `${NS}action.custom_inspection_repair_order_generate`,
} as const;

/** The two record types, their line tables, the back link and Amount. */
export function docgenTypes() {
  const f = DOCGEN.field;
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Inspection',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Notes', type: 'text' },
        ],
      },
      {
        kind: 'addLineTable',
        entity: DOCGEN.inspection,
        label: 'Findings',
        fields: [
          { label: 'Part', type: 'text' },
          { label: 'Hours', type: 'decimal', scale: 2 },
          { label: 'Rate', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Repair order',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Notes', type: 'text' },
        ],
      },
      {
        kind: 'addLink',
        entity: DOCGEN.repair,
        label: 'Inspection',
        target: DOCGEN.inspection,
        required: false,
      },
      {
        kind: 'addLineTable',
        entity: DOCGEN.repair,
        label: 'Lines',
        fields: [
          { label: 'Part', type: 'text' },
          { label: 'Hours', type: 'decimal', scale: 2 },
          { label: 'Rate', type: 'decimal', scale: 2 },
          { label: 'Amount', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: DOCGEN.repairLines,
        value: {
          kind: 'derived',
          fieldId: f('repair_order_lines_amount'),
          expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: f('repair_order_lines_hours') },
            right: { kind: 'field', fieldId: f('repair_order_lines_rate') },
          },
        },
      },
    ],
  };
}

/** "Raise repair order" on an inspection, copying its name and findings. */
export function raiseRepairOrder(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const f = DOCGEN.field;
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Raise repair order',
    source: DOCGEN.inspection,
    target: {
      kind: 'create',
      entity: DOCGEN.repair,
      backLink: DOCGEN.backLink,
      header: [{ from: f('inspection_name'), to: f('repair_order_name') }],
      lines: {
        from: DOCGEN.findingsParent,
        to: DOCGEN.repairLinesParent,
        map: [
          {
            from: f('inspection_lines_part'),
            to: f('repair_order_lines_part'),
          },
          {
            from: f('inspection_lines_hours'),
            to: f('repair_order_lines_hours'),
          },
          {
            from: f('inspection_lines_rate'),
            to: f('repair_order_lines_rate'),
          },
        ],
      },
      repeat: 'once',
    },
    ...overrides,
  };
}

/**
 * X5-DOCGEN-1 fix round 1: a second pair that copies links (header and line),
 * a quantity and a stored-currency amount, raised on every press (rule 17: a
 * test case only). Survey and Job each have a "Machine" link to Equipment;
 * their Items lines each have an "Equipment" link and a Qty in h. The Job
 * Items also hold Minutes (min), a plain Hours decimal and two fixed-currency
 * fees, so the binder's unit and currency refusals can be named.
 */
export const DOCGEN_JOB = {
  equipment: `${NS}entity.custom_equipment`,
  survey: `${NS}entity.custom_survey`,
  surveyLines: `${NS}entity.custom_survey_lines`,
  surveyLinesParent: `${NS}relation.custom_survey_lines_parent`,
  surveyMachine: `${NS}relation.custom_survey_machine`,
  surveyLinesEquipment: `${NS}relation.custom_survey_lines_equipment`,
  job: `${NS}entity.custom_job`,
  jobLines: `${NS}entity.custom_job_lines`,
  jobLinesParent: `${NS}relation.custom_job_lines_parent`,
  jobBackLink: `${NS}relation.custom_job_survey`,
  jobMachine: `${NS}relation.custom_job_machine`,
  jobLinesEquipment: `${NS}relation.custom_job_lines_equipment`,
  operation: `${NS}operation.custom_survey_job_generate`,
  /** SDG-S13c: the optional link of a Job to the Job it returns to. */
  returnOf: `${NS}relation.custom_job_return_of`,
  returnOperation: `${NS}operation.custom_job_job_generate`,
  returnPermission: `${NS}permission.custom_job_job_generate`,
} as const;

export function docgenJobTypes() {
  const J = DOCGEN_JOB;
  const header = (label: string) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency' },
      {
        label: 'Budget',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  });
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Equipment',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      header('Survey'),
      {
        kind: 'addLink',
        entity: J.survey,
        label: 'Machine',
        target: J.equipment,
      },
      {
        kind: 'addLineTable',
        entity: J.survey,
        label: 'Items',
        fields: [
          { label: 'Note', type: 'text' },
          { label: 'Qty', type: 'quantity', scale: 2, unit: 'h' },
          {
            label: 'Fee',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
        ],
      },
      {
        kind: 'addLink',
        entity: J.surveyLines,
        label: 'Equipment',
        target: J.equipment,
      },
      header('Job'),
      { kind: 'addLink', entity: J.job, label: 'Survey', target: J.survey },
      { kind: 'addLink', entity: J.job, label: 'Machine', target: J.equipment },
      // SDG-S13c: a job's return visit links back to the job it returns to.
      { kind: 'addLink', entity: J.job, label: 'Return of', target: J.job },
      {
        kind: 'addLineTable',
        entity: J.job,
        label: 'Items',
        fields: [
          { label: 'Note', type: 'text' },
          { label: 'Qty', type: 'quantity', scale: 2, unit: 'h' },
          { label: 'Minutes', type: 'quantity', scale: 2, unit: 'min' },
          { label: 'Hours', type: 'decimal', scale: 2 },
          {
            label: 'Fee',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
          {
            label: 'Fee USD',
            type: 'money',
            currency: { kind: 'fixed', code: 'USD' },
          },
        ],
      },
      {
        kind: 'addLink',
        entity: J.jobLines,
        label: 'Equipment',
        target: J.equipment,
      },
    ],
  };
}

/** "Raise job" on a survey, every press: name, Machine, Budget with its Currency, and Items. */
export function raiseJob(
  target: Record<string, unknown> = {},
): Record<string, unknown> {
  const f = DOCGEN.field;
  const J = DOCGEN_JOB;
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Raise job',
    source: J.survey,
    target: {
      kind: 'create',
      entity: J.job,
      backLink: J.jobBackLink,
      header: [
        { from: f('survey_name'), to: f('job_name') },
        { from: J.surveyMachine, to: J.jobMachine },
        { from: f('survey_currency'), to: f('job_currency') },
        { from: f('survey_budget'), to: f('job_budget') },
      ],
      lines: {
        from: J.surveyLinesParent,
        to: J.jobLinesParent,
        map: [
          { from: f('survey_lines_note'), to: f('job_lines_note') },
          { from: f('survey_lines_qty'), to: f('job_lines_qty') },
          { from: f('survey_lines_fee'), to: f('job_lines_fee') },
          { from: J.surveyLinesEquipment, to: J.jobLinesEquipment },
        ],
      },
      repeat: 'eachPress',
      ...target,
    },
  };
}

/**
 * SDG-S13c: "Raise return visit" on a job raises one job of the same type,
 * linked back through Return of, copying its name and Machine (rule 17: a
 * test case only).
 */
export function raiseReturnVisit(
  target: Record<string, unknown> = {},
): Record<string, unknown> {
  const f = DOCGEN.field;
  const J = DOCGEN_JOB;
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Raise return visit',
    source: J.job,
    target: {
      kind: 'create',
      entity: J.job,
      backLink: J.returnOf,
      header: [
        { from: f('job_name'), to: f('job_name') },
        { from: J.jobMachine, to: J.jobMachine },
      ],
      repeat: 'once',
      ...target,
    },
  };
}
