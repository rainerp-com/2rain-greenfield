/**
 * EVERY-LINKED-1: a job with tasks that link to it and checks as its lines,
 * and the rules that it closes only when all of them are done and stays so (a
 * test case only, rule 17).
 */
export const NS = 'northstar.app';
export const entity = (local: string) => `${NS}:entity.${local}`;
export const relation = (local: string) => `${NS}:relation.${local}`;
export const field = (local: string) => `${NS}:field.${local}`;
export const JOB = 'custom_job';
export const TASK = 'custom_task';
export const CHECK = `${JOB}_lines`;
export const states = (...labels: string[]) =>
  labels.map((label) => ({ label }));

export const types = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Job',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Notes', type: 'text' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity(JOB),
      initial: 'Open',
      states: states('Open', 'Closed', 'Invoiced', 'Dropped'),
      transitions: [
        { label: 'Close', from: 'Open', to: 'Closed' },
        { label: 'Invoice', from: 'Closed', to: 'Invoiced' },
        { label: 'Take back', from: 'Closed', to: 'Open' },
        { label: 'Drop', from: 'Open', to: 'Dropped' },
      ],
    },
    {
      kind: 'addLineTable',
      entity: entity(JOB),
      label: 'Checks',
      fields: [
        { label: 'Check', type: 'text' },
        { label: 'Minutes', type: 'decimal', scale: 0, required: true },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity(CHECK),
      initial: 'To do',
      states: states('To do', 'Passed'),
      transitions: [
        { label: 'Pass', from: 'To do', to: 'Passed' },
        { label: 'Fail', from: 'Passed', to: 'To do' },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Task',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Notes', type: 'text' },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(TASK),
      label: 'Job',
      target: entity(JOB),
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: entity(TASK),
      initial: 'Planned',
      states: states('Planned', 'Doing', 'Done'),
      transitions: [
        { label: 'Start', from: 'Planned', to: 'Doing' },
        { label: 'Finish', from: 'Doing', to: 'Done' },
        { label: 'Redo', from: 'Done', to: 'Planned' },
        { label: 'Reopen both', from: 'Done', to: 'Doing' },
      ],
    },
  ],
};
/** A total on the job, so saving a check also writes the job. */
export const total = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(JOB),
  value: {
    kind: 'total',
    label: 'Minutes in all',
    relationId: relation(`${CHECK}_parent`),
    operator: 'sum',
    aggregandFieldId: field(`${CHECK}_minutes`),
  },
};
/** "Reopen both" also takes the job back; the rule comes after it. */
export const step = {
  kind: 'addLinkedStep',
  entity: entity(TASK),
  action: 'Reopen both',
  link: relation(`${TASK}_job`),
  operation: `${NS}:operation.${JOB}_action_take_back`,
};
export const rule = {
  kind: 'guardMove',
  entity: entity(JOB),
  action: 'Close',
  requires: {
    kind: 'linkedHereIn',
    link: relation(`${TASK}_job`),
    states: ['Done'],
    whenNone: 'allow',
    stays: true,
  },
};
export const lineRule = {
  kind: 'guardMove',
  entity: entity(JOB),
  action: 'Close',
  requires: {
    kind: 'linesIn',
    lines: relation(`${CHECK}_parent`),
    field: `${NS}:derived_state_field.machine.${CHECK}`,
    answers: ['Passed'],
    whenNone: 'allow',
    stays: true,
  },
};
