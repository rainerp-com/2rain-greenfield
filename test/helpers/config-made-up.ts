/**
 * SETUP-CHECK-1: small designs of a trade nobody has (lantern keepers), each about
 * one or two kinds of block, all through the changes an owner sends. No code
 * names their types. `MADE_UP` hold; `FAULTS` are copies with one thing wrong.
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { hireBase, type Row } from './company-rule-fixture.js';

export const id = (local: string) => `northstar.app:${local}`;
export const entity = (type: string) => id(`entity.custom_${type}`);
export const operation = (local: string) => id(`operation.custom_${local}`);
export const field = (local: string) => id(`field.custom_${local}`);
export const relation = (local: string) => id(`relation.custom_${local}`);
export const permission = (local: string) => id(`permission.custom_${local}`);

export const type = (label: string, fields: readonly Row[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
export const link = (
  owner: string,
  label: string,
  target: string,
  required = false,
) => ({
  kind: 'addLink',
  entity: entity(owner),
  label,
  target: entity(target),
  ...(required ? { required: true } : {}),
});
export const stages = (
  owner: string,
  ...moves: (readonly [from: string, to: string, label: string])[]
) => ({
  kind: 'declareLifecycle',
  entity: entity(owner),
  initial: moves[0]![0],
  states: [...new Set(moves.flatMap(([from, to]) => [from, to]))].map(
    (label) => ({ label }),
  ),
  transitions: moves.map(([from, to, label]) => ({ from, to, label })),
});
export const lines = (
  owner: string,
  label: string,
  fields: readonly Row[],
) => ({
  kind: 'addLineTable',
  entity: entity(owner),
  label,
  fields,
});
export const waits = (
  owner: string,
  action: string,
  requires: Row,
  more: Row = {},
) => ({
  kind: 'guardMove',
  entity: entity(owner),
  action,
  requires,
  ...more,
});
export const V = { schemaVersion: 'v6' } as const;
export const own = (local: string) => ({
  ...V,
  kind: 'field',
  fieldId: field(local),
  select: 'value',
});
export const compare = (left: unknown, operator: string, right: unknown) => ({
  ...V,
  kind: 'comparison',
  operator,
  left,
  right,
});
export const fixed = (scalar: Row) => ({ ...V, kind: 'literal', scalar });
export const whole = (value: number) =>
  fixed({ kind: 'integer', value: String(value) });
export const check = (
  owner: string,
  name: string,
  predicate: unknown,
  on: readonly string[] = ['create', 'update'],
) => ({
  kind: 'addValidation',
  rule: {
    ...V,
    kind: 'validationRule',
    ruleId: id(`rule.custom_${owner}_${name}`),
    targetId: entity(owner),
    boundOperationIds: on.map((does) => operation(`${owner}_${does}`)),
    trigger: { ...V, kind: 'afterDefaultsOrChangedFields' },
    absence: { ...V, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: `The check ${name} does not pass.`,
    // The message stands at a field the check reads.
    fieldAnchors: [
      /field\.custom_[a-z_]+/u
        .exec(JSON.stringify(predicate))![0]
        .replace(/^/u, 'northstar.app:'),
    ],
    predicate,
  },
});
export const button = (
  source: string,
  label: string,
  target: string,
  back: string,
  copies: readonly (readonly [from: string, to: string])[],
) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: entity(source),
  target: {
    kind: 'create',
    entity: entity(target),
    backLink: relation(`${target}_${back}`),
    header: copies.map(([from, to]) => ({
      from: field(`${source}_${from}`),
      to: field(`${target}_${to}`),
    })),
    repeat: 'once',
  },
});
export const role = (
  roleKey: string,
  label: string,
  permissions: readonly string[],
) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: [
      id('permission.legal_entity_read'),
      ...permissions.map(permission),
    ],
  },
});
/** A program of a company, compiled as drafting compiles it. */
export function code(block: Row) {
  return {
    kind: 'saveLogicBlock',
    block: {
      ...block,
      compiled: { executable: compileLogicBlock(block as never).executable },
    },
  };
}

export interface MadeUp {
  readonly name: string;
  /** The kinds of block it is about. */
  readonly about: readonly string[];
  readonly types: readonly string[];
  readonly patches: () => readonly unknown[];
}
export const choice = (label: string, ...options: string[]) => ({
  label,
  type: 'choice',
  options,
});

export const wickPrice = (more: Row = {}, use: Row = {}): Row => ({
  logicBlockId: 'wick-length',
  label: 'Wick length',
  description: 'Two for each hour it burns.',
  inputs: [{ key: 'hours', label: 'Hours', type: 'integer' }],
  outputs: [{ key: 'length', label: 'Length', type: 'integer' }],
  body: 'return { length: input.hours * 2 };',
  examples: [
    { label: 'three hours', input: { hours: 3 }, output: { length: 6 } },
  ],
  uses: [
    {
      entityId: entity('wick'),
      inputs: [{ port: 'hours', fieldId: field('wick_hours') }],
      sets: [{ port: 'length', fieldId: field('wick_length'), when: 'always' }],
      guards: [],
      ...use,
    },
  ],
  ...more,
});

export const MADE_UP: readonly MadeUp[] = [
  {
    name: 'a must and a link that is a must',
    about: ['record', 'link'],
    types: ['harbour', 'lantern'],
    patches: () => [
      type('Harbour'),
      type('Lantern', [{ label: 'Height', type: 'number', required: true }]),
      link('lantern', 'Harbour', 'harbour', true),
    ],
  },
  {
    name: 'a move that waits for the linked record',
    about: ['condition linkedIn'],
    types: ['permit', 'voyage'],
    patches: () => [
      type('Permit'),
      stages('permit', ['Asked', 'Given', 'Give'], ['Given', 'Ended', 'End']),
      type('Voyage'),
      link('voyage', 'Permit', 'permit', true),
      stages(
        'voyage',
        ['Planned', 'Under way', 'Sail'],
        ['Under way', 'Home', 'Come home'],
        // Its permit may be over before it sails.
        ['Planned', 'Off', 'Call off'],
      ),
      waits('voyage', 'Sail', {
        kind: 'linkedIn',
        link: relation('voyage_permit'),
        states: ['Given'],
        whenEmpty: 'allow',
      }),
    ],
  },
  {
    name: 'lines, and an answer on each of them',
    about: ['condition hasLine', 'condition linesIn'],
    types: ['inspection', 'inspection_lines'],
    patches: () => [
      type('Inspection'),
      lines('inspection', 'Glasses', [
        { label: 'Glass', type: 'text', required: true },
        { ...choice('State', 'Clean', 'Broken'), required: true },
      ]),
      stages('inspection', ['Begun', 'Finished', 'Finish']),
      waits('inspection', 'Finish', {
        kind: 'linesIn',
        lines: relation('inspection_lines_parent'),
        field: field('inspection_lines_state'),
        answers: ['Clean'],
      }),
    ],
  },
  {
    name: 'a yes of somebody with a role of its own',
    about: ['approval', 'role'],
    types: ['oil_order'],
    patches: () => [
      type('Oil order', [{ label: 'Barrels', type: 'number' }]),
      stages(
        'oil_order',
        ['Written', 'Sent', 'Send'],
        ['Sent', 'Here', 'Arrive'],
      ),
      role('keeper', 'Keeper', ['oil_order_read']),
      {
        kind: 'requireApproval',
        entity: entity('oil_order'),
        action: 'Send',
      },
      role('keeper', 'Keeper', ['oil_order_read', 'oil_order_approve_send']),
    ],
  },
  {
    name: 'an action that moves another record too',
    about: ['linked step'],
    types: ['boat', 'trip'],
    patches: () => [
      type('Boat'),
      stages(
        'boat',
        ['Moored', 'At sea', 'Cast off'],
        ['At sea', 'Moored', 'Moor'],
      ),
      type('Trip'),
      link('trip', 'Boat', 'boat', true),
      stages('trip', ['Planned', 'Out', 'Leave'], ['Out', 'Done', 'Return']),
      {
        kind: 'addLinkedStep',
        entity: entity('trip'),
        action: 'Leave',
        link: relation('trip_boat'),
        operation: operation('boat_action_cast_off'),
      },
      {
        kind: 'addLinkedStep',
        entity: entity('trip'),
        action: 'Return',
        link: relation('trip_boat'),
        operation: operation('boat_action_moor'),
      },
    ],
  },
  {
    name: 'a button that makes a record',
    about: ['button'],
    types: ['sighting', 'report'],
    patches: () => [
      type('Sighting', [{ label: 'Seen on', type: 'date', required: true }]),
      type('Report', [{ label: 'About', type: 'date', required: true }]),
      link('report', 'Sighting', 'sighting'),
      button('sighting', 'Write a report', 'report', 'sighting', [
        ['name', 'name'],
        ['seen_on', 'about'],
      ]),
    ],
  },
  {
    name: 'an end that waits for every record that links here',
    about: ['condition linkedHereIn'],
    types: ['season', 'watch'],
    patches: () => [
      type('Season'),
      stages('season', ['Open', 'Over', 'Close']),
      type('Watch'),
      link('watch', 'Season', 'season'),
      stages('watch', ['Standing', 'Stood', 'Stand down']),
      waits('season', 'Close', {
        kind: 'linkedHereIn',
        link: relation('watch_season'),
        states: ['Stood'],
      }),
    ],
  },
  {
    name: 'two checks at every save',
    about: ['rule'],
    types: ['barrel'],
    patches: () => [
      type('Barrel', [
        { label: 'Litres', type: 'number', required: true },
        { label: 'Filled on', type: 'date' },
      ]),
      check(
        'barrel',
        'least',
        compare(own('barrel_litres'), 'greaterThan', whole(9)),
      ),
      check(
        'barrel',
        'most',
        compare(own('barrel_litres'), 'lessThan', whole(12)),
      ),
    ],
  },
  {
    name: 'a calculation of its own',
    about: ['own code'],
    types: ['wick'],
    patches: () => [
      type('Wick', [
        { label: 'Hours', type: 'number', required: true },
        { label: 'Length', type: 'number' },
      ]),
      code(wickPrice()),
    ],
  },
  {
    name: 'a stage that locks, and a way back',
    about: ['stage', 'record'],
    types: ['ledger_page', 'ledger_page_lines'],
    patches: () => [
      type('Ledger page'),
      lines('ledger_page', 'Notes', [
        { label: 'Note', type: 'text', required: true },
      ]),
      stages(
        'ledger_page',
        ['Open', 'Read', 'Hand in'],
        ['Read', 'Open', 'Give back'],
        ['Read', 'Kept', 'Keep'],
      ),
      waits('ledger_page', 'Hand in', {
        kind: 'hasLine',
        lines: relation('ledger_page_lines_parent'),
      }),
    ],
  },
];

/** A whole application with these changes, one after another. */
/** The changes behind the design that was made last, for who needs its history:
 * a copy with one thing wrong has none of its own (CURE-1). */
let last: { readonly base: Row; readonly patches: readonly unknown[] };
export function withHistory(make: () => Row) {
  const design = make();
  return { design, ...last };
}
export function designOf(patches: readonly unknown[], base = hireBase()): Row {
  last = { base, patches };
  let authored = base;
  for (const patch of patches) {
    const applied = applyCustomizationPatches(authored, [
      patch as CustomizationPatch,
    ]);
    assert.equal(
      applied.status,
      'applied',
      `${JSON.stringify(patch).slice(0, 300)}: ${JSON.stringify(applied).slice(0, 600)}`,
    );
    ({ authored } = applied as { authored: Row });
  }
  return authored;
}
export const madeUpDesign = () =>
  designOf(MADE_UP.flatMap(({ patches }) => patches()));
