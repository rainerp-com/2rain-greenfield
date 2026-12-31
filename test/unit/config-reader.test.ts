/**
 * SETUP-CHECK-2: the designs of the independent reader as ordinary tests, each
 * wrong one beside its right twin; the way out that makes a wait no fault; every
 * limit of the check, reached; and the ordinary set-ups that are no fault. Every
 * type is made up; no code names one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  MAX_ANSWER_SETS,
  MAX_MUST_CASES,
  MAX_STUCK_SETS,
  MAX_WAYS_INSIDE,
  type Finding,
} from '../../packages/canonical-model/src/config-check.js';
import {
  conditionsCan,
  MAX_CONDITION_CASES,
} from '../../packages/canonical-model/src/config-condition.js';
import {
  dropConfigBlock,
  met,
  registerConfigBlock,
  type Act,
  type Person,
} from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  button,
  check,
  code,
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
} from '../helpers/config-made-up.js';
import { PAIRS } from '../helpers/config-reader.js';

const said = ({ answer, question, block }: Finding) =>
  `${answer} ${question} ${block}`;
/** No fault any more (SETUP-CHECK-3): in 08 the dig can be archived, which is
 * said as a hint; in 30 the shift that was called off, and the season ends. */
const FREED: Readonly<Record<string, RegExp | null>> = {
  '08': /When Permit is Refused, .*only Archive is left/u,
  '30': null,
};
/** What is told of the wrong one, at which act; the right one holds, but for
 * what the reader found right to tell there too. `refused`: Customize or the
 * compiler takes the wrong one from nobody, so nothing is asked of it. */
const TOLD: Readonly<
  Record<
    string,
    readonly [told: string, act: string, right?: string] | 'refused'
  >
> = {
  '01': ['doesNotHold who approval', 'order_action_send'],
  '02': ['doesNotHold who approval', 'order_action_send'],
  '03': ['doesNotHold who approval', 'order_action_send'],
  '04': ['doesNotHold marked condition linkedActive', 'order_action_send'],
  '05': ['doesNotHold marked rule', 'lift_action_lift'],
  '06': 'refused',
  '07': ['doesNotHold when condition linesIn', 'crate_action_ship'],
  '09': ['doesNotHold when rule', 'trial_action_file'],
  '10': ['doesNotHold when stage', 'firing_action_fire'],
  '11': ['doesNotHold marked rule', 'firing_action_fire'],
  // Told where nobody may do it; Leave waits for that, and is not good either.
  '12': ['doesNotHold who stage', 'boat_action_cast_off'],
  '13': ['doesNotHold marked button', 'sketch_plan_generate'],
  '14': ['doesNotHold marked button', 'site_task_generate'],
  '15': ['doesNotHold what rule', 'survey_offer_generate'],
  '16': 'refused',
  '17': 'refused',
  '18': ['doesNotHold marked step over a link', 'batch_action_begin'],
  '19': ['doesNotHold marked own code', 'batch_action_begin'],
  '20': 'refused',
  '21': ['doesNotHold marked rule', 'quote_action_send'],
  '22': ['doesNotHold who record', 'visit_create'],
  '23': ['doesNotHold who stage', 'pass_action_give'],
  '24': 'refused',
  '25': ['doesNotHold what rule', 'claim_repair_generate'],
  '26': ['doesNotHold when condition linksAgree', 'load_action_send'],
  '27': ['doesNotHold who approval', 'drawing_update'],
  '28': ['doesNotHold who record', 'crate_lines_create'],
  '29': ['doesNotHold who stage', 'permit_action_use_up', 'permit'],
  // Both of the reader's own: 5 to 9 fails as well as under 5.
  '31': ['doesNotHold when rule', 'trial_action_file', 'trial'],
  // Pressed by the reader: it is gone on without the program.
  '32': 'refused',
  '33': ['doesNotHold when condition linkedHereIn', 'job_action_finish'],
  // The right one is too large to follow, and says so.
  '34': ['doesNotHold what rule', 'barrel_action_send', 'barrel'],
  // Both wrong: the same rule is told whatever its message is.
  '35': ['doesNotHold marked rule', 'label_update', 'label'],
};
test('the designs of the reader: each wrong one is told by its right name, and its right twin holds', async (t) => {
  assert.deepEqual(
    PAIRS.map(({ key }) => key.slice(0, 2)).sort(),
    [...Object.keys(TOLD), ...Object.keys(FREED)].sort(),
  );
  for (const { key, types, wrong, right } of PAIRS)
    await t.test(key, () => {
      const freed = FREED[key.slice(0, 2)];
      if (freed !== undefined) {
        const { hints, types: said } = checkConfig(...wrong());
        for (const one of types) assert.equal(said.get(entity(one)), 'holds');
        assert.equal(
          hints.some(({ story }) => story.includes('only Archive is left')),
          freed !== null,
        );
        if (freed) assert.ok(hints.some(({ story }) => freed.test(story)));
        return;
      }
      const told = TOLD[key.slice(0, 2)]!;
      if (told !== 'refused') {
        const { findings } = checkConfig(...wrong());
        assert.ok(
          findings.some(
            (one) =>
              said(one) === told[0] && one.subject.includes(operation(told[1])),
          ),
          JSON.stringify(
            findings
              .filter((one) => JSON.stringify(one).includes('custom_'))
              .map((one) => [said(one), one.subject]),
          ),
        );
      }
      const twin = checkConfig(...right());
      for (const one of types)
        if (told === 'refused' || told[2] !== one)
          assert.equal(twin.types.get(entity(one)), 'holds', one);
    });
});

/** What is told of the acts of these types. */
const about = (design: Row, who: string | readonly Person[], type = '') =>
  checkConfig(
    design,
    typeof who === 'string' ? {} : { people: who },
  ).findings.filter(
    ({ entityId }) => entityId === entity(typeof who === 'string' ? who : type),
  );
const words = (label: string, required = false) => ({
  ...{ label, type: 'text', required },
});
const number = (label: string, required = false) => ({
  ...{ label, type: 'number', required },
});

const digs = (
  more: readonly (readonly [string, string, string])[] = [],
  held: readonly unknown[] = [],
) =>
  designOf([
    type('Permit'),
    stages(
      'permit',
      ['Asked', 'Given', 'Give'],
      ['Asked', 'Refused', 'Refuse'],
    ),
    type('Dig'),
    link('dig', 'Permit', 'permit', true),
    stages('dig', ['Planned', 'Begun', 'Begin'], ...more),
    waits('dig', 'Begin', {
      ...{ kind: 'linkedIn', link: relation('dig_permit') },
      states: ['Given'],
    }),
    ...held,
  ]);
test('stuck because of another record: a way to call it off cures it, a way that leads round to it again does not', () => {
  // Where nobody may archive it, nothing is left at all.
  const does = ['create', 'read', 'update'];
  const [found] = about(
    digs(
      [],
      [
        role('digger', 'Digger', [
          ...['permit', 'dig'].flatMap((of) =>
            does.map((one) => `${of}_${one}`),
          ),
          ...['permit_action_give', 'permit_action_refuse', 'dig_action_begin'],
        ]),
      ],
    ),
    [{ name: 'Lou', roles: [{ roleKey: 'digger', companies: 'all' }] }],
    'dig',
  );
  assert.equal(said(found!), 'doesNotHold when rule');
  assert.match(found!.story, /When Permit is Refused, .*stuck for ever/u);
  // Both ways out are named.
  assert.match(
    found!.cure,
    /changed while it is “Planned”, or add a way to call/u,
  );
  /** The hint that Archive alone is left, beside no fault. */
  const archived = (design: Row) => {
    assert.deepEqual(about(design, 'dig'), []);
    return checkConfig(design).hints.filter(({ story }) =>
      story.includes('only Archive is left'),
    ).length;
  };
  assert.equal(archived(digs()), 1);
  assert.equal(archived(digs([['Planned', 'Off', 'Call off']])), 0);
  // Only round to where it was: that is none.
  assert.equal(
    archived(
      digs([
        ['Planned', 'Waiting', 'Put aside'],
        ['Waiting', 'Planned', 'Take up'],
      ]),
    ),
    1,
  );
});

test('stuck because of another record: an action that only takes it back is none, and a stage nobody can pair is none', () => {
  // By the time a voyage is under way its permit was given, and stays so.
  const voyage = (...more: (readonly [string, string, string])[]) =>
    designOf([
      type('Permit'),
      stages(
        'permit',
        ['Asked', 'Given', 'Give'],
        ['Asked', 'Refused', 'Refuse'],
      ),
      type('Voyage'),
      link('voyage', 'Permit', 'permit', true),
      stages(
        'voyage',
        ['Planned', 'Off', 'Call off'],
        ['Planned', 'Under way', 'Sail'],
        ['Under way', 'Home', 'Come home'],
        ...more,
      ),
      ...['Sail', 'Come home'].map((action) =>
        waits('voyage', action, {
          ...{ kind: 'linkedIn', link: relation('voyage_permit') },
          states: ['Given'],
        }),
      ),
    ]);
  assert.deepEqual(about(voyage(), 'voyage'), []);
});

// ------------------------------------------------------------------ limits
const names = [...'abcdefghijkl'];
const sizes = (many: number) =>
  names.slice(0, many).map((one) => number(`Size ${one}`, true));
const above = (f: string, than = 0) =>
  compare(own(f), 'greaterThan', whole(than));
const all = (terms: unknown[], kind = 'all') => ({ ...V, kind, terms });
const unknown = (design: Row, local: string, act: string) => {
  const { findings, types } = checkConfig(design);
  assert.notEqual(types.get(entity(local)), 'holds');
  return findings.some(
    ({ answer, subject }) =>
      answer === 'notKnown' && subject === operation(act),
  );
};

test('limit: conditions with more cases together than are walked', () => {
  const [right] = PAIRS.find(({ key }) => key.startsWith('34'))!.right();
  assert.ok(3 ** 13 > MAX_CONDITION_CASES);
  assert.ok(unknown(right, 'barrel', 'barrel_action_send'));
});

test('limit: one check with more cases than its musts are looked for in', () => {
  // 3 ** 6 cases, for 6 values each: over the one limit, and under the other.
  assert.ok(3 ** 6 * 6 > MAX_MUST_CASES && 3 ** 6 < MAX_CONDITION_CASES);
  const design = designOf([
    type('Barrel', sizes(6)),
    check(
      'barrel',
      'one_of',
      all(
        names.slice(0, 6).map((one) => above(`barrel_size_${one}`)),
        'any',
      ),
    ),
  ]);
  assert.ok(unknown(design, 'barrel', 'barrel_create'));
});

/** Values that nobody can change where the action asks for them. */
const locked = (many: number) =>
  designOf([
    type('Barrel', sizes(many)),
    lines('barrel', 'Notes', [words('Note', true)]),
    stages('barrel', ['Here', 'Read', 'Read it'], ['Read', 'Sent', 'Send']),
    ...names
      .slice(0, many)
      .map((one) =>
        check('barrel', `size_${one}`, above(`barrel_size_${one}`), [
          'action_send',
        ]),
      ),
  ]);
test('limit: more sets of values that stick than are followed', () => {
  assert.ok(3 ** 7 > MAX_STUCK_SETS && 3 ** 6 < MAX_STUCK_SETS);
  assert.ok(unknown(locked(7), 'barrel', 'barrel_action_send'));
  assert.deepEqual(about(locked(6), 'barrel').map(said), [
    'doesNotHold when rule',
  ]);
});

test('limit: more answers of programs together than are followed', () => {
  const answers = Array.from({ length: 20 }, (_, at) => `a${String(at)}`);
  const ports = ['one', 'two', 'three'];
  assert.ok(20 ** 3 > MAX_ANSWER_SETS && 21 ** 3 < MAX_CONDITION_CASES);
  const design = {
    ...designOf([
      type('Cask', [number('Litres', true), ...ports.map((one) => words(one))]),
      code({
        ...{ logicBlockId: 'grades', label: 'Grades' },
        description: 'Three grades.',
        inputs: [{ key: 'litres', label: 'Litres', type: 'integer' }],
        outputs: ports.map((key) => ({ key, label: key, type: 'text' })),
        body: "return { one: 'a1', two: 'a1', three: 'a1' };",
        examples: [
          {
            label: 'ten',
            input: { litres: 10 },
            output: { one: 'a1', two: 'a1', three: 'a1' },
          },
        ],
        uses: [
          {
            entityId: entity('cask'),
            inputs: [{ port: 'litres', fieldId: field('cask_litres') }],
            sets: ports.map((port) => ({
              ...{ port, fieldId: field(`cask_${port}`), when: 'always' },
            })),
            guards: [],
          },
        ],
      }),
      check(
        'cask',
        'one_is_right',
        all(
          ports
            .flatMap((port) =>
              answers.map((value) =>
                compare(
                  own(`cask_${port}`),
                  'equal',
                  fixed({ kind: 'text', value }),
                ),
              ),
            )
            .slice(0, 24),
          'any',
        ),
      ),
      check(
        'cask',
        'the_others',
        all(
          answers
            .slice(4)
            .map((value) =>
              compare(
                own('cask_two'),
                'notEqual',
                fixed({ kind: 'text', value }),
              ),
            )
            .slice(0, 12),
          'any',
        ),
      ),
      check(
        'cask',
        'and_these',
        all(
          answers
            .slice(4)
            .map((value) =>
              compare(
                own('cask_three'),
                'notEqual',
                fixed({ kind: 'text', value }),
              ),
            )
            .slice(0, 12),
          'any',
        ),
      ),
    ]),
    codeRings: [
      {
        ...{ logicBlockId: 'grades', refuses: [] },
        answers: Object.fromEntries(
          ports.map((port) => [port, { kind: 'oneOf', values: answers }]),
        ),
      },
    ],
  };
  assert.ok(unknown(design, 'cask', 'cask_create'));
});

test('limit: more ways inside an act of an engine than are followed', () => {
  const answer = (at: number) => ({ id: `a${String(at)}`, label: 'one' });
  const design = designOf([
    type('Storm check'),
    stages('storm_check', ['Open', 'Right', 'Put right']),
  ]);
  registerConfigBlock({
    block: 'oil',
    reads: { oilActs: '' },
    states: () => ({
      acts: [
        {
          ...{ actId: 'oil', block: 'oil', label: 'Put it right' },
          entityId: entity('storm_check'),
          by: { kind: 'person', rights: [] },
          ...{ shows: [], fills: [], needs: [] },
          inside: {
            contract: {
              ...{ act: 'example.own:act.oil', label: 'Oil', values: {} },
              always: [],
              choices: [0, 1, 2, 3].map((at) => ({
                ...{ id: `c${String(at)}`, label: 'A choice', width: 'press' },
                answers: Array.from({ length: 6 }, (_, one) => answer(one)),
              })),
            },
            answers: [{ chosen: {} }],
          },
        } as unknown as Act,
      ],
    }),
  });
  try {
    assert.ok(6 ** 4 > MAX_WAYS_INSIDE);
    const { findings, types } = checkConfig(design);
    assert.equal(types.get(entity('storm_check')), 'notKnown');
    assert.ok(
      findings.some(({ story }) => /more ways inside than are/u.test(story)),
    );
  } finally {
    dropConfigBlock('oil');
  }
});

test('limit: a check that a button’s new record or a step meets, with too many cases', () => {
  const wide = (local: string) =>
    names
      .slice(0, 12)
      .map((one) => check(local, `size_${one}`, above(`${local}_size_${one}`)));
  const made = designOf([
    type('Sketch', sizes(12)),
    type('Barrel', sizes(12)),
    link('barrel', 'Sketch', 'sketch'),
    ...wide('barrel'),
    button('sketch', 'Make a barrel', 'barrel', 'sketch', [
      ['name', 'name'],
      ...names
        .slice(0, 12)
        .map((one) => [`size_${one}`, `size_${one}`] as const),
    ]),
  ]);
  assert.ok(unknown(made, 'sketch', 'sketch_barrel_generate'));
});

// ------------------------------------------------------- ordinary, and no fault
const crackedNeeds = () =>
  designOf([
    type('Kiln', [
      {
        ...{ label: 'State', type: 'choice', required: true },
        options: ['Good', 'Cracked'],
      },
      words('Reason'),
    ]),
    {
      whenThen: true,
      ...check(
        'kiln',
        'reason',
        all(
          [
            compare(
              own('kiln_state'),
              'equal',
              fixed({
                kind: 'text',
                value: id('option.custom_kiln_state_good'),
              }),
            ),
            { ...V, kind: 'required', operand: own('kiln_reason') },
          ],
          'any',
        ),
      ),
    },
  ]);
test('“when State is Cracked, Reason is filled in” is an ordinary rule: a hint, whose cure leaves the rule as it is', () => {
  const { findings, hints, types } = checkConfig(crackedNeeds());
  assert.equal(types.get(entity('kiln')), 'holds');
  assert.deepEqual(
    findings.filter((one) => JSON.stringify(one).includes('kiln')),
    [],
  );
  const hint = hints.find(({ story }) => /“Reason” is empty when/u.test(story));
  assert.match(hint!.story, /when “State” is Cracked/u);
  assert.match(hint!.cure!, /the check may stay as it is/u);
});

test('a company where nobody has a certain job: said once for the company, and nothing is taken from what works elsewhere', () => {
  const [design, input] = PAIRS.find(({ key }) =>
    key.startsWith('22'),
  )!.right();
  const { findings, hints, types } = checkConfig(design, input);
  assert.equal(types.get(entity('visit')), 'holds');
  assert.equal(types.get(entity('pass')), 'holds');
  assert.deepEqual(
    findings
      .filter(({ nobody }) => nobody)
      .filter(({ entityId }) => entityId?.includes('custom_')),
    [],
  );
  const south = hints.filter(({ subject }) => subject === 'south');
  assert.equal(south.length, 1);
  assert.match(south[0]!.story, /^In south nobody holds .*“New Visit”/u);
});

test('two checks are the same by their rule, never by their words', () => {
  const needs = (name: string, on: string, value: string, message: string) => {
    const one = check(
      'label',
      name,
      { ...V, kind: 'required', operand: own(value) },
      [on],
    );
    return { ...one, rule: { ...one.rule, message } };
  };
  const told = (...checks: unknown[]) =>
    about(
      designOf([type('Label', [number('Width'), number('Tint')]), ...checks]),
      'label',
    ).map(({ subject }) => subject);
  const [make, edit] = [operation('label_create'), operation('label_update')];
  // The same rule in other words is told once, where the record is made.
  assert.deepEqual(
    told(
      needs('one', 'create', 'label_tint', 'Look again.'),
      needs('two', 'update', 'label_tint', 'Look once more.'),
    ),
    [make],
  );
  // Another rule in the same words is looked at.
  assert.deepEqual(
    told(
      needs('one', 'create', 'label_width', 'Look again.'),
      needs('two', 'update', 'label_tint', 'Look again.'),
    ),
    [make, edit],
  );
});

test('an approval of changes “while Agreed” is told of Agreed, and not of Draft', () => {
  const [design, input] = PAIRS.find(({ key }) =>
    key.startsWith('27'),
  )!.wrong();
  const { can, findings } = checkConfig(design, input);
  const told = findings.filter(
    ({ entityId }) => entityId === entity('drawing'),
  );
  assert.deepEqual(
    told.map(({ subject }) => subject),
    [`propose ${operation('drawing_update')}`],
  );
  assert.match(told[0]!.story, /It is Agreed now/u);
  assert.deepEqual(
    can.find(({ act }) => act.actId === operation('drawing_update'))?.stages,
    [id('state.custom_drawing_draft')],
  );
});

test('a rule of the clocks is not known for the types that have a clock, and for no other', () => {
  const design = {
    ...designOf([type('Boat'), type('Buoy')]),
    timeClockRules: [{ schemaVersion: 'v6', revision: 1, overlap: 'refuse' }],
  };
  const clocked = structuredClone(design) as Row;
  (clocked.operations as Row[]).find(
    ({ operationId }) => operationId === operation('boat_update'),
  )!.timeClock = { operation: 'clockIn', entityId: entity('boat') };
  const verdicts = (one: Row) =>
    ['boat', 'buoy'].map((local) => checkConfig(one).types.get(entity(local)));
  assert.deepEqual(verdicts(design), ['holds', 'holds']);
  assert.deepEqual(verdicts(clocked), ['notKnown', 'holds']);
});

test('a number that an action gives is not known only where something asks for it', () => {
  const late = /“Number” is empty until an action gives the number/u;
  const asked = (on: string) => {
    const design = structuredClone(
      designOf([
        type('Paper', [words('Number'), words('Other')]),
        stages('paper', ['Written', 'Sent', 'Send'], ['Sent', 'Filed', 'File']),
        waits('paper', 'File', { kind: 'textGiven', field: field(on) }),
      ]),
    );
    (design.fields as Row[]).find(
      ({ fieldId }) => fieldId === field('paper_number'),
    )!.numbering = {
      ...{ kind: 'documentSequence', sequenceId: 'papers', start: 1 },
      assignOn: { transitionId: id('transition.custom_paper_send') },
    };
    return about(design, 'paper').some(({ story }) => late.test(story));
  };
  assert.equal(asked('paper_number'), true);
  assert.equal(asked('paper_other'), false);
});

test('a stated answer with decimals beside a check on it is followed or not known, and never breaks the check', () => {
  const can = (predicate: unknown) =>
    conditionsCan([{ predicate, strict: true }], () => ({
      ...{ empty: false, filled: met('stated') },
      stated: { kind: 'between', least: 0, most: 250, places: 2 },
    })).can;
  // The first two broke: “2.50” was read as a whole number.
  assert.equal(
    can({ ...V, kind: 'required', operand: own('wick_length') }),
    'surely',
  );
  assert.equal(can(above('wick_length', 9)), 'maybe');
  const than = (value: string) =>
    fixed({
      ...{ kind: 'decimal', value, precision: 38, scale: 2 },
      ...{ currency: null, unit: null },
    });
  const over = (value: string) =>
    can(compare(own('wick_length'), 'greaterThan', than(value)));
  assert.deepEqual([over('2.49'), over('2.50')], ['surely', 'never']);
});
