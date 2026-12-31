/**
 * READ-SETUP-CHECK-2: designs of the second reader, written down and pushed
 * BEFORE the check was run on them. W: a wrong one beside its right twin, which
 * differs in one thing. S: ordinary ones in which a linked record ends badly and
 * people do have a way out. Made-up types; no name means anything.
 * `node --import tsx docs/design-notes/behave/read-setup-check-2.run.ts [key]`
 */
import type { CheckInput } from '../../../packages/canonical-model/src/config-check.js';
import type { Person } from '../../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../../../test/helpers/company-rule-fixture.js';
import {
  button,
  check,
  compare,
  designOf,
  entity,
  field,
  fixed,
  id,
  lines,
  link,
  operation,
  own,
  relation,
  role,
  stages,
  type,
  V,
  waits,
  whole,
} from '../../../test/helpers/config-made-up.js';

export type Made = readonly [Row, CheckInput?];
export interface Design {
  readonly key: string;
  readonly meets: string;
  readonly types: readonly string[];
  readonly wrong?: () => Made;
  readonly right: () => Made;
}
const f = (kind: string, label: string, required = false, more: Row = {}) => ({
  label,
  type: kind,
  required,
  ...more,
});
const size = (label: string, required = false) =>
  f('exactDecimal', label, required, { precision: 18, scale: 2 });
const choice = (label: string, options: string[], required = false) =>
  f('choice', label, required, { options });
const option = (of: string, one: string) => id(`option.custom_${of}_${one}`);
const text = (value: string) => fixed({ kind: 'text', value });
const given = (local: string) => ({
  ...V,
  kind: 'required',
  operand: own(local),
});
const all = (...terms: unknown[]) => ({ ...V, kind: 'all', terms });
const any = (...terms: unknown[]) => ({ ...V, kind: 'any', terms });
const not = (term: unknown) => ({ ...V, kind: 'not', term });
const over = (link: string, of: string) => ({
  ...V,
  kind: 'path',
  relationIds: [relation(link)],
  fieldId: field(of),
});
const step = (owner: string, action: string, does: string, more: Row = {}) => ({
  kind: 'addLinkedStep',
  entity: entity(owner),
  action,
  operation: operation(does),
  ...more,
});
/** A check about a choice or a linked record, as Customize writes one. */
const asked = (rule: ReturnType<typeof check>) => ({ ...rule, whenThen: true });
const value = (owner: string, more: Row) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(owner),
  value: more,
});
const cell = (local: string) => ({ kind: 'field', fieldId: field(local) });
const formula = (local: string, expression: unknown) => ({
  kind: 'derived',
  fieldId: field(local),
  expression,
});
const rights = (...locals: string[]) =>
  locals.flatMap((t) => [`${t}_create`, `${t}_read`, `${t}_update`]);
const who = (name: string, roleKey: string): Person => ({
  name,
  roles: [{ roleKey, companies: 'all' }],
});
const linkLater = (local: string, ...links: string[]) => ({
  kind: 'declareLinkLater',
  entity: entity(local),
  links: links.map((one) => relation(`${local}_${one}`)),
  change: 'yes',
});

/** W01: a step writes today, and the other record's check then wants a name. */
const ladder = (checked: boolean) =>
  designOf([
    type('Ladder', [f('date', 'Looked at on'), f('text', 'Looked at by')]),
    ...(checked
      ? [
          asked(
            check(
              'ladder',
              'by',
              any(
                not(given('ladder_looked_at_on')),
                given('ladder_looked_at_by'),
              ),
            ),
          ),
        ]
      : []),
    type('Round'),
    link('round', 'Ladder', 'ladder', true),
    stages('round', ['Planned', 'Walked', 'Walk']),
    step('round', 'Walk', 'ladder_update', {
      link: relation('round_ladder'),
      setField: {
        fieldId: field('ladder_looked_at_on'),
        value: { kind: 'today' },
      },
    }),
  ]);
/** W02: an action makes a record and copies a day that may have stayed empty,
 * at a stage where nobody can fill it in any more. */
const copiedDay = (required: boolean) =>
  designOf([
    type('Casting', [f('date', 'Poured on', required)]),
    lines('casting', 'Marks', [f('text', 'Mark', true)]),
    stages(
      'casting',
      ['Open', 'Closed', 'Close'],
      ['Closed', 'Proven', 'Prove'],
    ),
    type('Proof', [f('date', 'Valid from')]),
    link('proof', 'Casting', 'casting'),
    button('casting', 'Write a proof', 'proof', 'casting', [['name', 'name']]),
    step('casting', 'Prove', 'casting_proof_generate'),
    step('casting', 'Prove', 'proof_update', {
      madeBy: operation('casting_proof_generate'),
      setField: {
        fieldId: field('proof_valid_from'),
        value: { kind: 'field', fieldId: field('casting_poured_on') },
      },
    }),
  ]);
/** W03: a must that is worked out from a box that may stay empty. */
const workedMust = (required: boolean) =>
  designOf([
    type('Sail', [
      size('Height', true),
      size('Width', required),
      size('Cloth', true),
    ]),
    value(
      'sail',
      formula('sail_cloth', {
        kind: 'arithmetic',
        operator: 'multiply',
        left: cell('sail_height'),
        right: cell('sail_width'),
      }),
    ),
  ]);
/** W04: every line has to be Approved, and the formula never says that. */
const neverSaid = (answer: string) =>
  designOf([
    type('Batch'),
    lines('batch', 'Jars', [
      f('text', 'Jar', true),
      size('Measured', true),
      choice('Verdict', ['Good', 'Bad', 'Approved']),
    ]),
    value(
      'batch_lines',
      // =IF([Measured] > 5, "Good", "Bad")
      formula('batch_lines_verdict', {
        kind: 'conditional',
        when: {
          kind: 'compare',
          operator: 'greaterThan',
          left: cell('batch_lines_measured'),
          right: { kind: 'decimalLiteral', value: '5' },
        },
        then: {
          kind: 'textLiteral',
          value: option('batch_lines_verdict', 'good'),
        },
        else: {
          kind: 'textLiteral',
          value: option('batch_lines_verdict', 'bad'),
        },
      }),
    ),
    stages('batch', ['Filled', 'Released', 'Release']),
    waits('batch', 'Release', {
      kind: 'linesIn',
      lines: relation('batch_lines_parent'),
      field: field('batch_lines_verdict'),
      answers: [answer],
    }),
  ]);
/** W05: the fair counts tents that are Down, a tent goes down after the fair. */
const countedRound = (stage: string) =>
  designOf([
    type('Fair'),
    stages('fair', ['Running', 'Over', 'End']),
    type('Tent'),
    link('tent', 'Fair', 'fair', true),
    stages('tent', ['Up', 'Down', 'Take down']),
    value('fair', {
      kind: 'total',
      label: 'Tents down',
      relationId: relation('tent_fair'),
      operator: 'count',
      stages: ['Down'],
    }),
    check(
      'fair',
      'down',
      compare(own('fair_tents_down'), 'greaterThan', whole(0)),
      ['action_end'],
    ),
    waits('tent', 'Take down', {
      kind: 'linkedIn',
      link: relation('tent_fair'),
      states: [stage],
    }),
  ]);
/** W06: a role may correct only lines it wrote itself, and it writes none. */
const ownLinesOnly = (narrowed: boolean, must = false): Made => [
  designOf([
    type('Tray'),
    lines('tray', 'Cups', [
      f('text', 'Cup', true),
      choice('State', ['Whole', 'Chipped'], must),
    ]),
    stages('tray', ['Open', 'Gone', 'Send']),
    waits('tray', 'Send', {
      kind: 'linesIn',
      lines: relation('tray_lines_parent'),
      field: field('tray_lines_state'),
      answers: ['Whole'],
    }),
    // The clerk counts the cups; the form of the lines leaves State empty.
    role('clerk', 'Clerk', [
      ...rights('tray'),
      'tray_action_send',
      'tray_lines_create',
      'tray_lines_read',
    ]),
    role('looker', 'Looker', [
      'tray_read',
      'tray_lines_read',
      'tray_lines_update',
    ]),
    ...(narrowed
      ? [
          {
            kind: 'narrowPermission',
            target: { kind: 'operation', id: operation('tray_lines_update') },
            roleKey: 'looker',
            own: true,
          },
        ]
      : []),
  ]),
  { people: [who('Lou', 'clerk'), who('Kim', 'looker')] },
];
/** W07: the one who says yes may not open what they say yes to. */
const blindYes = (reads: boolean): Made => {
  const keeper = (...more: string[]) =>
    role('keeper', 'Keeper', [...(reads ? ['order_read'] : []), ...more]);
  return [
    designOf([
      type('Hive'),
      type('Order', [f('number', 'Frames', true)]),
      stages('order', ['Written', 'Sent', 'Send']),
      role('clerk', 'Clerk', [...rights('order'), 'order_action_send']),
      keeper('hive_read'),
      { kind: 'requireApproval', entity: entity('order'), action: 'Send' },
      keeper('hive_read', 'order_approve_send'),
    ]),
    { people: [who('Lou', 'clerk'), who('Kim', 'keeper')] },
  ];
};
/** W08: who writes the lines may not open the record they stand on. */
const blindLines = (reads: boolean): Made => [
  designOf([
    type('Crate'),
    lines('crate', 'Combs', [f('text', 'Comb', true)]),
    stages('crate', ['Open', 'Gone', 'Ship']),
    waits('crate', 'Ship', {
      kind: 'hasLine',
      lines: relation('crate_lines_parent'),
    }),
    role('clerk', 'Clerk', [
      ...rights('crate'),
      'crate_action_ship',
      'crate_lines_read',
    ]),
    role('packer', 'Packer', [
      ...rights('crate_lines'),
      ...(reads ? ['crate_read'] : []),
    ]),
  ]),
  { people: [who('Lou', 'clerk'), who('Kim', 'packer')] },
];
/** W09: what the linked record may never have at its own save. */
const acrossTwo = (least: number) =>
  designOf([
    type('Stone', [f('number', 'Weight', true)]),
    check(
      'stone',
      'light',
      compare(own('stone_weight'), 'lessThan', whole(30)),
    ),
    type('Hoist', [f('number', 'Ropes', true)]),
    link('hoist', 'Stone', 'stone', true),
    stages('hoist', ['Planned', 'Done', 'Lift']),
    asked(
      check(
        'hoist',
        'heavy',
        all(
          compare(own('hoist_ropes'), 'greaterThan', whole(0)),
          compare(
            over('hoist_stone', 'stone_weight'),
            'greaterThan',
            whole(least),
          ),
        ),
        ['action_lift'],
      ),
    ),
  ]);
/** W10: fixed when the record is made, may stay empty, and asked for later. */
const fixedEmpty = (fixedOnce: boolean) =>
  designOf([
    type('Bell', [f('text', 'Tone')]),
    ...(fixedOnce
      ? [value('bell', { kind: 'createOnly', fieldId: field('bell_tone') })]
      : []),
    stages('bell', ['Cast', 'Hung', 'Hang']),
    waits('bell', 'Hang', { kind: 'textGiven', field: field('bell_tone') }),
  ]);
/** W11: a step takes off what an agreement holds. */
const heldPart = (stays: boolean, off = false) =>
  designOf([
    type('Mill'),
    stages('mill', ['Drawn', 'Agreed', 'Agree'], ['Agreed', 'Built', 'Build']),
    type('Wheel'),
    link('wheel', 'Mill', 'mill', true),
    stages('wheel', ['Loose', 'Fixed', 'Fix'], ['Fixed', 'Loose', 'Take off']),
    type('Repair'),
    link('repair', 'Wheel', 'wheel', true),
    link('repair', 'Mill', 'mill', true),
    stages(
      'repair',
      ['Planned', 'Done', 'Do'],
      ...(off ? [['Planned', 'Off', 'Call off'] as const] : []),
    ),
    waits('repair', 'Do', {
      kind: 'linkedIn',
      link: relation('repair_mill'),
      states: ['Agreed'],
    }),
    waits('repair', 'Do', {
      kind: 'linksAgree',
      link: relation('repair_wheel'),
      theirs: relation('wheel_mill'),
      own: relation('repair_mill'),
      saves: true,
    }),
    step('repair', 'Do', 'wheel_action_take_off', {
      link: relation('repair_wheel'),
    }),
    ...(stays
      ? [
          {
            kind: 'declareKeptWhile',
            entity: entity('wheel'),
            link: relation('wheel_mill'),
            linkedStates: [id('state.custom_mill_agreed')],
            states: [id('state.custom_wheel_fixed')],
            actions: [],
          },
        ]
      : []),
  ]);
/** W12: a button copies what is worked out from a box that may stay empty into
 * a must of the new record; the box is held by then. */
const emptyWorked = (required: boolean) =>
  designOf([
    type('Flag', [f('text', 'Colour', required), f('text', 'Code')]),
    lines('flag', 'Seams', [f('text', 'Seam', true)]),
    value(
      'flag',
      formula('flag_code', {
        kind: 'call',
        name: 'upper',
        args: [cell('flag_colour')],
      }),
    ),
    stages('flag', ['Open', 'Closed', 'Close']),
    type('Label', [f('text', 'Code', true)]),
    link('label', 'Flag', 'flag'),
    {
      ...button('flag', 'Print a label', 'label', 'flag', [
        ['name', 'name'],
        ['code', 'code'],
      ]),
      gate: { states: [id('state.custom_flag_closed')] },
    },
  ]);
/** W13: each task waits for the one before it, and the first has none. */
const chain = (allow: boolean) =>
  designOf([
    type('Task'),
    link('task', 'Before', 'task'),
    stages('task', ['Planned', 'Done', 'Finish']),
    waits('task', 'Finish', {
      kind: 'linkedIn',
      link: relation('task_before'),
      states: ['Done'],
      ...(allow ? { whenEmpty: 'allow' } : {}),
    }),
  ]);
/** W14: the total is asked for when its lines are held already. */
const lockedTotal = (at: string, most?: number) =>
  designOf([
    type('Load'),
    lines('load', 'Sacks', [
      f('text', 'What', true),
      f('number', 'Kilos', true),
    ]),
    value('load', {
      kind: 'total',
      label: 'Sacks in',
      relationId: relation('load_lines_parent'),
      operator: 'count',
      ...(most ? { maximumLines: most } : {}),
    }),
    stages('load', ['Open', 'Closed', 'Close'], ['Closed', 'Gone', 'Ship']),
    check('load', 'heavy', compare(own('load_sacks_in'), 'greaterThan', whole(2)), [
      `action_${at}`,
    ]),
  ]);
/** W15: the button is there for the answer that the new record refuses. */
const wrongAnswerCopied = (answer: string) =>
  designOf([
    type('Swarm', [f('number', 'Bees', true)]),
    type('Box', [f('number', 'Room', true)]),
    link('box', 'Swarm', 'swarm'),
    check('swarm', 'large', compare(own('swarm_bees'), 'greaterThan', whole(50))),
    check(
      'box',
      'small',
      compare(own('box_room'), answer, whole(40)),
    ),
    button('swarm', 'Box it', 'box', 'swarm', [
      ['name', 'name'],
      ['bees', 'room'],
    ]),
  ]);

const permit = (...more: unknown[]) => [
  type('Permit'),
  stages(
    'permit',
    ['Asked', 'Given', 'Give'],
    ['Asked', 'Refused', 'Refuse'],
    ...(more as [string, string, string][]),
  ),
];
const digWaits = (more: Row = {}) =>
  waits('dig', 'Begin', {
    kind: 'linkedIn',
    link: relation('dig_permit'),
    states: ['Given'],
    ...more,
  });
const season = (...more: unknown[]) =>
  designOf([
    type('Season'),
    stages('season', ['Open', 'Over', 'End']),
    type('Shift'),
    link('shift', 'Season', 'season', true),
    stages(
      'shift',
      ['Standing', 'Stood', 'Stand down'],
      ['Standing', 'Called off', 'Call off'],
    ),
    ...more,
    waits('season', 'End', {
      kind: 'linkedHereIn',
      link: relation('shift_season'),
      states: ['Stood'],
      whenNone: 'allow',
    }),
  ]);

export const DESIGNS: readonly Design[] = [
  {
    key: 'W01 a step writes today into a check',
    meets: 'step that sets today + check at the other save',
    types: ['round', 'ladder'],
    wrong: () => [ladder(true)],
    right: () => [ladder(false)],
  },
  {
    key: 'W02 a day is copied that stayed empty',
    meets: 'step on a made record + a stage that locks',
    types: ['casting', 'proof'],
    wrong: () => [copiedDay(false)],
    right: () => [copiedDay(true)],
  },
  {
    key: 'W03 a must worked out from an optional box',
    meets: 'formula + must',
    types: ['sail'],
    wrong: () => [workedMust(false)],
    right: () => [workedMust(true)],
  },
  {
    key: 'W04 the formula never gives the asked answer',
    meets: 'formula on a line + linesIn',
    types: ['batch', 'batch_lines'],
    wrong: () => [neverSaid('Approved')],
    right: () => [neverSaid('Good')],
  },
  {
    key: 'W05 a count and a stage wait for each other',
    meets: 'total over linked records + linkedIn',
    types: ['fair', 'tent'],
    wrong: () => [countedRound('Over')],
    right: () => [countedRound('Running')],
  },
  {
    key: 'W06 only lines of its own, and it writes none',
    meets: 'own lines only + linesIn + rights',
    types: ['tray', 'tray_lines'],
    wrong: () => ownLinesOnly(true),
    right: () => ownLinesOnly(false),
  },
  {
    key: 'W07 a yes of somebody who cannot open it',
    meets: 'approval + right to read',
    types: ['order'],
    wrong: () => blindYes(false),
    right: () => blindYes(true),
  },
  {
    key: 'W08 lines by somebody who cannot open their record',
    meets: 'lines + right to read',
    types: ['crate', 'crate_lines'],
    wrong: () => blindLines(false),
    right: () => blindLines(true),
  },
  {
    key: 'W09 a check over a link against the check at the other save',
    meets: 'check over a link + check of the linked type',
    types: ['hoist', 'stone'],
    wrong: () => [acrossTwo(40)],
    right: () => [acrossTwo(20)],
  },
  {
    key: 'W10 fixed at the start, empty, and asked for later',
    meets: 'fixed once + textGiven',
    types: ['bell'],
    wrong: () => [fixedEmpty(true)],
    right: () => [fixedEmpty(false)],
  },
  {
    key: 'W11 a step takes off what is held',
    meets: 'linked step + kept while',
    types: ['repair', 'wheel', 'mill'],
    wrong: () => [heldPart(true)],
    right: () => [heldPart(false)],
  },
  {
    key: 'W12 a code worked out from an empty box',
    meets: 'formula + button into a must + a stage that locks',
    types: ['flag', 'label'],
    wrong: () => [emptyWorked(false)],
    right: () => [emptyWorked(true)],
  },
  {
    key: 'W13 the first of a chain',
    meets: 'link to its own type + linkedIn',
    types: ['task'],
    wrong: () => [chain(false)],
    right: () => [chain(true)],
  },
  {
    key: 'W14 a total asked for when the lines are held',
    meets: 'total of lines + a stage that locks',
    types: ['load', 'load_lines'],
    wrong: () => [lockedTotal('ship')],
    right: () => [lockedTotal('close')],
  },
  {
    key: 'W15 what is copied never fits the new record',
    meets: 'button + two checks at two saves',
    types: ['swarm', 'box'],
    wrong: () => [wrongAnswerCopied('lessThan')],
    right: () => [wrongAnswerCopied('greaterThan')],
  },
  // 16 to 19 came AFTER the first run: 06 and 11 were told for something else,
  // and 18 asks for one more quiet key.
  {
    key: 'W16 as 06, and the box is a must',
    meets: 'own lines only + linesIn + rights',
    types: ['tray', 'tray_lines'],
    wrong: () => ownLinesOnly(true, true),
    right: () => ownLinesOnly(false, true),
  },
  {
    key: 'W17 as 11, and the repair can be called off',
    meets: 'linked step + kept while',
    types: ['repair', 'wheel', 'mill'],
    wrong: () => [heldPart(true, true)],
    right: () => [heldPart(false, true)],
  },
  {
    key: 'W18 more lines are asked for than the total takes',
    meets: 'total with a most + check',
    types: ['load', 'load_lines'],
    wrong: () => [lockedTotal('close', 2)],
    right: () => [lockedTotal('close', 3)],
  },
  {
    key: 'W19 a moment in a company without a calendar',
    meets: 'date and time by the company calendar + what is set up',
    types: ['visit'],
    right: () => [
      designOf([
        type('Visit'),
        {
          kind: 'addDateTimeField',
          target: {
            kind: 'tenantRecordType',
            recordTypeId: entity('visit'),
          },
          fieldId: field('visit_begins'),
          label: 'Begins',
          required: true,
          zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        },
      ]),
      { companies: [{ name: 'north', setUp: [] }] },
    ],
  },
  {
    key: 'S1 another link: the shift goes to another season',
    meets: 'linkedHereIn + a link that may change later',
    types: ['season', 'shift'],
    right: () => [season(linkLater('shift', 'season'))],
  },
  {
    key: 'S2 a cancel by way of a pause',
    meets: 'linkedIn + two actions to an end',
    types: ['dig', 'permit'],
    right: () => [
      designOf([
        ...permit(),
        type('Dig'),
        link('dig', 'Permit', 'permit', true),
        stages(
          'dig',
          ['Planned', 'Begun', 'Begin'],
          ['Planned', 'Paused', 'Pause'],
          ['Paused', 'Planned', 'Go on'],
          ['Paused', 'Dropped', 'Drop'],
        ),
        digWaits(),
      ]),
    ],
  },
  {
    key: 'S3 a second record from a button, the first is archived',
    meets: 'linkedIn + a button that makes the next one',
    types: ['dig', 'permit'],
    right: () => [
      designOf([
        ...permit(),
        type('Dig'),
        link('dig', 'Permit', 'permit'),
        type('Plan'),
        link('dig', 'Plan', 'plan'),
        stages('dig', ['Planned', 'Begun', 'Begin']),
        button('plan', 'Plan a dig', 'dig', 'plan', [['name', 'name']]),
        digWaits(),
        linkLater('dig', 'permit'),
      ]),
    ],
  },
  {
    key: 'S4 the dig itself is archived',
    meets: 'linkedIn + archive',
    types: ['dig', 'permit'],
    right: () => [
      designOf([
        ...permit(),
        type('Dig'),
        link('dig', 'Permit', 'permit', true),
        stages('dig', ['Planned', 'Begun', 'Begin']),
        digWaits(),
      ]),
    ],
  },
  {
    key: 'S5 the shift that was called off is archived',
    meets: 'linkedHereIn + archive of the other record',
    types: ['season', 'shift'],
    right: () => [season()],
  },
  {
    key: 'S6 the refused permit is asked for again',
    meets: 'linkedIn + another action of the linked record',
    types: ['dig', 'permit'],
    right: () => [
      designOf([
        ...permit(['Refused', 'Asked', 'Ask again']),
        type('Dig'),
        link('dig', 'Permit', 'permit', true),
        stages('dig', ['Planned', 'Begun', 'Begin']),
        digWaits(),
      ]),
    ],
  },
];
