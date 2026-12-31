/** READ-SAY-FLOW: four designs of small businesses, invented; no code names them. */
import { copied, makes, state } from '../test/helpers/config-flow.js';
import {
  check, compare, entity, field, lines, link, operation, own, relation, role, stages, type, V,
} from '../test/helpers/config-made-up.js';

const dec = (label: string, required = false) => ({
  ...{ label, type: 'exactDecimal', required, precision: 20, scale: 2 },
});
const text = (label: string, required = false) => ({ label, type: 'text', required });

/** R1, a choir: an event that is set gets a programme and a poster for each hall. */
export const R1: readonly unknown[] = [
  type('Choir event', [{ label: 'Held on', type: 'date', required: true }, text('Guest')]),
  stages('choir_event', ['Planned', 'Set', 'Set it'], ['Set', 'Over', 'Close'], ['Set', 'Planned', 'Think again']),
  lines('choir_event', 'Halls', [text('Hall', true)]),
  type('Programme', [{ label: 'Held on', type: 'date', required: true }, text('Guest')]),
  link('programme', 'Event', 'choir_event'),
  makes('choir_event', 'Print programme', 'programme', 'event',
    copied('choir_event', 'programme', [['name', 'name'], ['held_on', 'held_on'], ['guest', 'guest']]),
    { repeat: 'once' }, ['set']),
  type('Poster', [text('Hall', true)]),
  link('poster', 'Event', 'choir_event'),
  makes('choir_event', 'Hang posters', 'poster', 'event',
    [...copied('choir_event', 'poster', [['name', 'name']]), ...copied('choir_event_lines', 'poster', [['hall', 'hall']])],
    { repeat: 'once', perLine: { relation: relation('choir_event_lines_parent') } }, ['set']),
];

/** R2, a bakery: a cake order may be half filled in; “Bake it” is only there once
 * its weight and its words are, and makes a job with one line from them. */
export const R2 = (condition = true): readonly unknown[] => [
  type('Cake order', [dec('Weight'), text('Words')]),
  type('Cake job'),
  link('cake_job', 'Order', 'cake_order'),
  lines('cake_job', 'Cakes', [dec('Weight', true), text('Words')]),
  makes('cake_order', 'Bake it', 'cake_job', 'order',
    copied('cake_order', 'cake_job', [['name', 'name']]),
    { repeat: 'once', ownLine: { to: relation('cake_job_lines_parent'),
        map: copied('cake_order', 'cake_job_lines', [['weight', 'weight'], ['words', 'words']]) } }),
  ...(condition
    ? [{
        kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Bake it', source: entity('cake_order'),
        target: { kind: 'condition', button: operation('cake_order_cake_job_generate'),
          facts: ['weight', 'words'].map((one) => ({ kind: 'field', field: field(`cake_order_${one}`), is: 'filled' })) },
      }]
    : []),
];

/** W1, a book room: books go from one crate to another or into a new one; every
 * crate has to say its shelf, and “Move books” does not take that over. */
export const W1 = (shelf = true, copyIt = false): readonly unknown[] => [
  type('Crate', [text('Shelf', shelf)]),
  stages('crate', ['Open', 'Shut', 'Shut it']),
  lines('crate', 'Books', [text('Title', true)]),
  {
    kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Move books', source: entity('crate'),
    gate: { states: [state('crate_open')] },
    target: { kind: 'moveLines', lines: relation('crate_lines_parent'), ...(copyIt ? { copy: [field('crate_shelf')] } : {}) },
  },
  // May move books and may not make a crate.
  role('helper', 'Helper', ['crate_read', 'crate_update', 'crate_lines_read', 'crate_lines_update']),
];

const over = (rel: string, local: string) => ({
  ...V, kind: 'path', relationIds: [relation(rel)], fieldId: field(local),
});
/** W2, a tool shed: a request becomes a loan, and a loan may not last longer than
 * its tool allows, which the desk may not look up. A shopping list asks for what is
 * short, and a check of the shed says that nobody needs more than there is. */
export const W2 = (deskSees = false, limit = true): readonly unknown[] => [
  type('Tool', [{ label: 'Most days', type: 'number', required: true }]),
  type('Tool request', [{ label: 'Days', type: 'number', required: true }]),
  link('tool_request', 'Tool', 'tool', true),
  type('Tool loan', [{ label: 'Days', type: 'number', required: true }]),
  link('tool_loan', 'Tool', 'tool', true),
  link('tool_loan', 'Request', 'tool_request'),
  check('tool_loan', 'length', compare(own('tool_loan_days'), 'lessThanOrEqual', over('tool_loan_tool', 'tool_most_days'))),
  makes('tool_request', 'Lend it', 'tool_loan', 'request',
    [...copied('tool_request', 'tool_loan', [['name', 'name'], ['days', 'days']]),
      { from: relation('tool_request_tool'), to: relation('tool_loan_tool') }],
    { repeat: 'once' }),
  type('Shed list'),
  lines('shed_list', 'Things', [text('Thing', true), dec('Needed', true), dec('There', true)]),
  ...(limit ? [check('shed_list_lines', 'enough', compare(own('shed_list_lines_needed'), 'lessThanOrEqual', own('shed_list_lines_there')))] : []),
  type('Shed wish'),
  link('shed_wish', 'List', 'shed_list'),
  lines('shed_wish', 'Things', [text('Thing', true), dec('Wanted', true)]),
  makes('shed_list', 'Ask for it', 'shed_wish', 'list', copied('shed_list', 'shed_wish', [['name', 'name']]), {
    lines: {
      from: relation('shed_list_lines_parent'), to: relation('shed_wish_lines_parent'),
      map: copied('shed_list_lines', 'shed_wish_lines', [['thing', 'thing']]),
      short: { needed: field('shed_list_lines_needed'), have: field('shed_list_lines_there'), into: field('shed_wish_lines_wanted') },
    },
  }),
  role('desk', 'Desk', ['tool_request_read', 'tool_loan_read', 'tool_request_tool_loan_generate', ...(deskSees ? ['tool_read'] : [])]),
];

const kept = (kindOf: string, local: string) => ({
  ...V, kind: 'required', operand: own(`${kindOf}_${local}`),
});
/** W3, the book room again: a crate may be without a shelf by its form, a check of
 * the company asks for one, and “Move books” does not take it over. */
export const W3: readonly unknown[] = [
  ...W1(false).slice(0, -1),
  check('crate', 'shelf', kept('crate', 'shelf')),
];
/** W4, the same room: the edit of a book is taken from the helper, who may make
 * crates now. */
export const W4: readonly unknown[] = [
  ...W1(false).slice(0, -1),
  role('helper', 'Helper', ['crate_read', 'crate_create', 'crate_update', 'crate_lines_read', 'crate_lines_update']),
  { kind: 'narrowPermission', target: { kind: 'operation', id: operation('crate_lines_update') }, roleKey: 'helper' },
];
/** R3, a window cleaner: the street of a stop may be empty by its form, and a check
 * of the company asks for it, so it never is. */
export const R3: readonly unknown[] = [
  type('Glass round'),
  lines('glass_round', 'Stops', [text('Street')]),
  check('glass_round_lines', 'street', kept('glass_round_lines', 'street')),
  type('Glass task', [text('Street', true)]),
  link('glass_task', 'Round', 'glass_round'),
  makes('glass_round', 'Hand out', 'glass_task', 'round',
    [...copied('glass_round', 'glass_task', [['name', 'name']]), ...copied('glass_round_lines', 'glass_task', [['street', 'street']])],
    { repeat: 'once', perLine: { relation: relation('glass_round_lines_parent') } }),
];
/** W5, a pottery: a workflow asks whether a kiln is cooled. The stoker may cool
 * kilns by the ticks of the role, and this one action is taken from the role. */
export const COOL = operation('kiln_action_cool');
export const W5: readonly unknown[] = [
  type('Kiln', [text('Why')]),
  stages('kiln', ['Hot', 'Cold', 'Cool']),
  role('stoker', 'Stoker', ['kiln_read', 'kiln_create', 'kiln_action_cool']),
  role('potter', 'Potter', ['kiln_read', 'kiln_create', 'kiln_action_cool']),
  { kind: 'narrowPermission', target: { kind: 'operation', id: COOL }, roleKey: 'stoker' },
];
export const W5_FLOW = {
  schemaVersion: 'v6', workflowId: 'cool-the-kiln', bodyDigest: '0'.repeat(64),
  trigger: { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId: entity('kiln') },
  grants: { operations: [], queries: [], proposes: [COOL] },
};

/** R4, a framer: as R3 for a line of its own and for a second list. What a job
 * makes and who does it may be empty by the form; a check asks for both. */
export const R4 = (sure = true): readonly unknown[] => [
  type('Frame job', [text('Picture')]),
  lines('frame_job', 'Hands', [text('Who')]),
  lines('frame_job', 'Woods', [text('Wood', true)]),
  stages('frame_job', ['Written', 'Begun', 'Begin']),
  ...(sure ? [check('frame_job', 'picture', kept('frame_job', 'picture')), check('frame_job_lines', 'who', kept('frame_job_lines', 'who'))] : []),
  type('Frame slip'),
  link('frame_slip', 'Job', 'frame_job'),
  lines('frame_slip', 'Made', [text('Picture', true)]),
  makes('frame_job', 'Finish it', 'frame_slip', 'job', copied('frame_job', 'frame_slip', [['name', 'name']]),
    { repeat: 'once', ownLine: { to: relation('frame_slip_lines_parent'), map: copied('frame_job', 'frame_slip_lines', [['picture', 'picture']]) } }, ['begun']),
  type('Frame plan'),
  link('frame_plan', 'Job', 'frame_job'),
  lines('frame_plan', 'Woods', [text('Wood', true)]),
  lines('frame_plan', 'Hands', [text('Who', true)]),
  makes('frame_job', 'Plan it', 'frame_plan', 'job', copied('frame_job', 'frame_plan', [['name', 'name']]), {
    lines: { from: relation('frame_job_woods_parent'), to: relation('frame_plan_lines_parent'), map: copied('frame_job_woods', 'frame_plan_lines', [['wood', 'wood']]) },
    moreLines: [{ from: relation('frame_job_lines_parent'), to: relation('frame_plan_hands_parent'), map: copied('frame_job_lines', 'frame_plan_hands', [['who', 'who']]) }],
  }),
];

/** R5, a joiner: a job may be made without saying what it makes, and says it on
 * its form alone, as our own “Finish”. “Finish it” is there only on one that does. */
export const R5 = (condition = true): readonly unknown[] => [
  type('Wood kind'),
  type('Bench job', [dec('Many')]),
  link('bench_job', 'Makes', 'wood_kind'),
  stages('bench_job', ['Written', 'Begun', 'Begin']),
  type('Bench slip'),
  link('bench_slip', 'Job', 'bench_job'),
  lines('bench_slip', 'Made', [dec('Many', true), text('Words')]),
  link('bench_slip_lines', 'Kind', 'wood_kind'),
  makes('bench_job', 'Finish it', 'bench_slip', 'job', copied('bench_job', 'bench_slip', [['name', 'name']]),
    { repeat: 'once', ownLine: { to: relation('bench_slip_lines_parent'),
        map: [...copied('bench_job', 'bench_slip_lines', [['many', 'many']]), { from: relation('bench_job_makes'), to: relation('bench_slip_lines_kind') }] } }, ['begun']),
  ...(condition
    ? [{
        kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Finish it', source: entity('bench_job'),
        target: { kind: 'condition', button: operation('bench_job_bench_slip_generate'),
          facts: [{ kind: 'field', field: field('bench_job_many'), is: 'filled' }, { kind: 'link', link: relation('bench_job_makes'), is: 'filled' }] },
      }]
    : []),
];

const five = { ...V, kind: 'literal', scalar: { kind: 'decimal', value: '5', precision: 20, scale: 2, currency: null, unit: null } };
/** W6, the tool shed: nobody needs more than five, and five are always there. So
 * nothing is ever short, and “Ask for it” is refused on every list. */
export const W6: readonly unknown[] = [
  ...W2(true, false),
  check('shed_list_lines', 'most', compare(own('shed_list_lines_needed'), 'lessThanOrEqual', five)),
  check('shed_list_lines', 'least', compare(own('shed_list_lines_there'), 'greaterThanOrEqual', five)),
];
