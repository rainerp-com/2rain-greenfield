/**
 * JOB-RIGHT-1: Jobs made of Sections with lines, and the Kinds of work a line
 * names. Test words only: no runtime code knows them.
 */
const N = 'northstar.app:';
const entity = (local: string) => `${N}entity.${local}`;
const relation = (local: string) => `${N}relation.${local}`;
const state = (local: string) => `${N}state.${local}`;

export const JOBS = 'custom_jobs';
export const SECTIONS = 'custom_sections';
export const KINDS = 'custom_kinds_of_work';

const type = (label: string, extra: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...extra],
});
/** The three types, their stages, lines and links. */
export const keptPatches = (): unknown[] => [
  type('Jobs'),
  {
    kind: 'declareLifecycle',
    entity: entity(JOBS),
    initial: 'Quote',
    states: [
      { label: 'Quote' },
      { label: 'Agreed', role: 'inProgress' },
      { label: 'Closed', role: 'success' },
    ],
    transitions: [
      { label: 'Agree', from: 'Quote', to: 'Agreed' },
      { label: 'Back to quote', from: 'Agreed', to: 'Quote' },
      { label: 'Close', from: 'Agreed', to: 'Closed' },
    ],
  },
  type('Kinds of work'),
  type('Sections', [
    { label: 'Amount', type: 'decimal', scale: 2, required: true },
  ]),
  {
    kind: 'addLink',
    entity: entity(SECTIONS),
    target: entity(JOBS),
    label: 'Job',
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: entity(SECTIONS),
    initial: 'New',
    states: [{ label: 'New' }, { label: 'Included', role: 'success' }],
    transitions: [
      { label: 'Include', from: 'New', to: 'Included' },
      { label: 'Leave out', from: 'Included', to: 'New' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: entity(SECTIONS),
    label: 'Tasks',
    fields: [{ label: 'Task', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: entity(`${SECTIONS}_lines`),
    target: entity(KINDS),
    label: 'Kind',
    required: false,
  },
];
export const KEPT = {
  while: {
    kind: 'declareKeptWhile',
    entity: entity(SECTIONS),
    link: relation(`${SECTIONS}_job`),
    linkedStates: [state(`${JOBS}_agreed`), state(`${JOBS}_closed`)],
    states: [state(`${SECTIONS}_included`)],
    actions: [] as readonly string[],
  },
  links: {
    kind: 'declareKeptLinks',
    entity: entity(KINDS),
    links: [relation(`${SECTIONS}_lines_kind`)],
  },
} as const;

/** The same as steps an owner takes one after the other. */
export const KEPT_SETUP = [
  {
    name: 'Jobs, their sections and the kinds of work',
    draft: () => ({ kind: 'changeSet', patches: keptPatches() }),
  },
  {
    // So that the owner's rule alone answers an edit of an agreed section.
    name: 'A section can be edited after it is included',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(SECTIONS),
      states: [],
      transitions: [],
      editableIn: ['Included'],
    }),
  },
  {
    name: 'What a job comes to',
    draft: () => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(JOBS),
      value: {
        kind: 'total',
        label: 'Price',
        relationId: relation(`${SECTIONS}_job`),
        operator: 'sum',
        aggregandFieldId: `${N}field.${SECTIONS}_amount`,
        stages: ['Included'],
      },
    }),
  },
] as const;
export const KEPT_RULES = [
  { name: 'What was agreed stays', draft: () => KEPT.while },
  { name: 'A kind of work can end', draft: () => KEPT.links },
] as const;
