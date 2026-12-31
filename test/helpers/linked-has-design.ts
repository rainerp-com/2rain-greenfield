/**
 * OUTSIDE-1-A3: a company of its own making; no code names any of it. A Quimby
 * names a Vendle, which every company shares, and a Member. A Permit names a
 * Vendle or a Quimby, has stages and a day until which it is good. A Lesson is
 * no paper at all: a course a Member followed, and until when it holds.
 */
export const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.custom_${local}`;
export const field = (local: string) => `${NS}:field.custom_${local}`;
export const relation = (local: string) => `${NS}:relation.custom_${local}`;
export const state = (local: string) => `${NS}:state.custom_${local}`;
export const VENDLE = entity('vendle');
export const MEMBER = entity('member');
export const PERMIT = entity('permit');
export const LESSON = entity('lesson');
export const QUIMBY = entity('quimby');
const v6 = { schemaVersion: 'v6' } as const;
const type = (
  label: string,
  fields: readonly object[] = [],
  companyOwnership = 'entityOwned',
) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text' }, ...fields],
});
const link = (from: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: from,
  label,
  target,
});
const day = (label: string) => ({ label, type: 'date' });

export const LINKED_HAS_DESIGN = [
  type('Vendle', [], 'tenantShared'),
  type('Member'),
  type('Quimby', [
    day('Ends on'),
    { label: 'Note', type: 'text' },
    { label: 'Reason', type: 'text' },
  ]),
  {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: QUIMBY },
    fieldId: field('quimby_back_at'),
    label: 'Back at',
    required: false,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
  },
  link(QUIMBY, 'Vendle', VENDLE),
  link(QUIMBY, 'Member', MEMBER),
  type('Permit', [day('Good until')]),
  link(PERMIT, 'Vendle', VENDLE),
  link(PERMIT, 'Quimby', QUIMBY),
  {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: PERMIT },
    fieldId: field('permit_good_till'),
    label: 'Good till',
    required: false,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
  },
  type('Lesson', [day('Holds until')]),
  link(LESSON, 'Member', MEMBER),
  {
    kind: 'declareLifecycle',
    entity: PERMIT,
    initial: 'Waiting',
    states: ['Waiting', 'Accepted', 'Withdrawn'].map((label) => ({ label })),
    transitions: [
      { label: 'Accept', from: 'Waiting', to: 'Accepted' },
      { label: 'Withdraw', from: 'Accepted', to: 'Withdrawn' },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: LESSON,
    initial: 'Planned',
    states: ['Planned', 'Followed'].map((label) => ({ label })),
    transitions: [{ label: 'Follow', from: 'Planned', to: 'Followed' }],
  },
  {
    kind: 'declareLifecycle',
    entity: QUIMBY,
    initial: 'Draft',
    states: [
      'Draft',
      'Open',
      'Ready',
      'Sent',
      'Noted',
      'Told',
      'Tried',
      'Next',
      'Fetched',
      'Timed',
      'Left',
    ].map((label) => ({ label })),
    transitions: [
      ['Open it', 'Open'],
      ['Get ready', 'Ready'],
      ['Send out', 'Sent'],
      ['Note it', 'Noted'],
      ['Tell it', 'Told'],
      ['Try it', 'Tried'],
      ['Follow on', 'Next'],
      ['Fetch it', 'Fetched'],
      ['Time it', 'Timed'],
      // Nothing is asked of this one.
      ['Leave it', 'Left'],
    ].map(([label, to]) => ({ label, from: 'Draft', to })),
  },
] as const;

/** An accepted Permit of the Vendle, good until the Quimby ends. */
export const OF_VENDLE = {
  kind: 'linkedHas',
  link: relation('quimby_vendle'),
  named: relation('permit_vendle'),
  states: ['Accepted'],
  until: { theirs: field('permit_good_until'), own: field('quimby_ends_on') },
} as const;
/** An accepted Permit that names the Quimby itself. */
export const OF_ITSELF = {
  kind: 'linkedHas',
  named: relation('permit_quimby'),
  states: ['Accepted'],
} as const;
/** The Member followed the Lesson, and it still holds when the Quimby ends. */
export const FOLLOWED = {
  kind: 'linkedHas',
  link: relation('quimby_member'),
  named: relation('lesson_member'),
  states: ['Followed'],
  until: { theirs: field('lesson_holds_until'), own: field('quimby_ends_on') },
} as const;
/** The first question as a condition of "asked only when". */
export const HAS_PERMIT = {
  kind: 'linkedHas',
  ...v6,
  throughRelationId: relation('quimby_vendle'),
  relationId: relation('permit_vendle'),
  stateIds: [state('permit_accepted')],
  until: OF_VENDLE.until,
} as const;
export const not = (term: object) => ({ kind: 'not', ...v6, term });
export const needs = (
  action: string,
  requires: object,
  over: Readonly<Record<string, unknown>> = {},
) => ({ kind: 'guardMove', entity: QUIMBY, action, requires, ...over });
export const text = (local: string) => ({
  kind: 'textGiven',
  field: field(`quimby_${local}`),
});

export const LINKED_HAS_RULES = [
  needs('Open it', OF_VENDLE),
  needs('Get ready', OF_ITSELF),
  needs('Send out', FOLLOWED),
  // A note only when the Vendle has no valid Permit; a reason only when it has.
  needs('Note it', text('note'), { askedWhen: not(HAS_PERMIT) }),
  needs('Tell it', text('reason'), { askedWhen: HAS_PERMIT }),
  needs('Try it', OF_VENDLE, { otherwise: 'warn' }),
  // A moment stands for the day it falls on for the company.
  needs('Fetch it', {
    ...OF_VENDLE,
    until: { ...OF_VENDLE.until, own: field('quimby_back_at') },
  }),
  // Two moments are compared as moments.
  needs('Time it', {
    ...OF_VENDLE,
    until: {
      theirs: field('permit_good_till'),
      own: field('quimby_back_at'),
    },
  }),
  // Another Quimby of the same Vendle, never this one itself.
  needs('Follow on', {
    kind: 'linkedHas',
    link: relation('quimby_vendle'),
    named: relation('quimby_vendle'),
    states: ['Open', 'Next'],
  }),
];
