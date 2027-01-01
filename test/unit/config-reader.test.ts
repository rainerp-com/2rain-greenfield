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
  MAX_WAYS_INSIDE,
  type Finding,
  type Said,
  type Stand,
  type Told,
} from '../../packages/canonical-model/src/config-check.js';
import { MAX_WALK_STATES } from '../../packages/canonical-model/src/config-walk.js';
import {
  conditionsCan,
  MAX_CONDITION_CASES,
  type ValueDomain,
} from '../../packages/canonical-model/src/config-condition.js';
import {
  dropConfigBlock,
  met,
  REASONS,
  registerConfigBlock,
  type Act,
  type Person,
  type Statement,
} from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { bookingDesign, clocksOn } from '../helpers/config-booking.js';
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
  madeUpDesign,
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
import { FAULTS } from '../helpers/config-faults.js';
import { PAIRS } from '../helpers/config-reader.js';
import {
  SECOND,
  visits,
  type Design,
  type Made,
} from '../helpers/config-reader-two.js';
import { WORKED } from '../helpers/config-worked.js';

const said = ({ answer, question, block }: Finding) =>
  `${answer} ${question} ${block}`;
/** No fault but a hint. SETUP-CHECK-3: in 08 the dig can be archived; in 30 the
 * shift that was called off, and the season ends: only that archive leads on. SETUP-CHECK-4, as ruled: in 26
 * the load can be archived; in 19 and 35 whoever is refused can fill the box in
 * there and then, and press again. */
const FREED: Readonly<Record<string, RegExp>> = {
  '08': /When Permit is Refused, .*only Archive is left/u,
  '19': /“Hours” may stay empty; whoever is refused can fill it in there/u,
  '26': /has to be the one that .*only Archive is left/u,
  '30': /When Shift is Called off, .*only Archive is left, of what it waits for/u,
  '35': /while “Tint” is empty\. Whoever is refused can fill it in there/u,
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
  '20': 'refused',
  '21': ['doesNotHold marked rule', 'quote_action_send'],
  '22': ['doesNotHold who record', 'visit_create'],
  '23': ['doesNotHold who stage', 'pass_action_give'],
  '24': 'refused',
  '25': ['doesNotHold what rule', 'claim_repair_generate'],
  // Pressed since: a yes opens no closed stage, so both of them are wrong.
  '27': ['doesNotHold what approval', 'drawing_update', 'drawing'],
  '28': ['doesNotHold who record', 'crate_lines_create'],
  '29': ['doesNotHold who stage', 'permit_action_use_up', 'permit'],
  // Both of the reader's own: 5 to 9 fails as well as under 5.
  '31': ['doesNotHold when rule', 'trial_action_file', 'trial'],
  // Pressed by the reader: it is gone on without the program.
  '32': 'refused',
  '33': ['doesNotHold when condition linkedHereIn', 'job_action_finish'],
  // The right one is too large to follow, and says so.
  '34': ['doesNotHold what rule', 'barrel_action_send', 'barrel'],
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
          freed.source.includes('only Archive'),
        );
        assert.ok(hints.some(({ story }) => freed.test(story)));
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

/** Second reader (W, S) and the twelve of SETUP-CHECK-3 (X): what is told of the
 * wrong one at which act, or that it is not known, and what hangs on; `right`
 * is what stands against its twin, where that is not plainly fine. The company
 * has a calendar. */
const OPEN = 'notKnown open';
const worked = (value: string) =>
  new RegExp(`“${value}” is (?:worked out|counted|added up)`, 'u');
const NEXT: Readonly<
  Record<
    string,
    {
      readonly wrong?: readonly [told: string, act: string, story?: RegExp];
      /** The program refuses nothing: the reader was wrong, and said so. */
      readonly works?: true;
      readonly right?: readonly [told: string, story: RegExp];
      readonly hint?: RegExp;
    }
  >
> = {
  W01: { wrong: ['doesNotHold marked rule', 'round_action_walk'] },
  W02: {
    wrong: ['doesNotHold marked step over a link', 'casting_action_prove'],
  },
  W03: { works: true },
  W04: {
    wrong: [`${OPEN} condition linesIn`, 'batch_action_release'],
    right: [OPEN, worked('Verdict')],
  },
  W05: {
    wrong: [`${OPEN} rule`, 'fair_action_end'],
    right: [OPEN, worked('Tents down')],
  },
  W06: {
    wrong: ['doesNotHold when condition linesIn', 'tray_action_send'],
    right: ['doesNotHold marked', /“State”.* may stay empty/u],
  },
  W07: { wrong: ['doesNotHold who approval', 'order_action_send'] },
  W08: { works: true },
  W09: { wrong: ['doesNotHold what rule', 'hoist_action_lift'] },
  W10: {
    wrong: ['doesNotHold marked condition textGiven', 'bell_action_hang'],
    hint: /“Tone” may stay empty; whoever is refused can fill it in there/u,
  },
  // W11, W17 and X11 work on one way, which was pressed: the wheel is taken off,
  // or the berth set free, by hand before that.
  W11: { works: true },
  W12: {
    wrong: [`${OPEN} button`, 'flag_label_generate'],
    right: [OPEN, worked('Code')],
  },
  W13: { wrong: ['doesNotHold order rule', 'task_action_finish'] },
  W14: {
    wrong: [`${OPEN} rule`, 'load_action_ship'],
    right: [OPEN, worked('Sacks in')],
  },
  W15: { wrong: ['doesNotHold what rule', 'swarm_box_generate'] },
  W16: { wrong: ['doesNotHold when condition linesIn', 'tray_action_send'] },
  W17: { works: true },
  W18: {
    wrong: [`${OPEN} rule`, 'load_action_close'],
    right: [OPEN, worked('Sacks in')],
    hint: /“New Sacks”: “Sacks in” takes at most [23] of them on one Load/u,
  },
  W19: { wrong: ['doesNotHold where filler', 'visit_create'] },
  S1: {},
  S2: {},
  S3: { hint: /“Permit” is empty.* can fill it in there/u },
  S4: { hint: /When Permit is Refused, .*only Archive is left/u },
  S5: { hint: /When Shift is Called off, .*only Archive is left/u },
  S6: {},
  X01: {
    wrong: [`${OPEN} condition textGiven`, 'rake_action_take'],
    right: [OPEN, worked('Reach')],
  },
  X02: {
    wrong: [`${OPEN} rule`, 'heap_action_cart'],
    right: [OPEN, worked('Kilos in')],
  },
  X03: {
    wrong: [`${OPEN} rule`, 'pan_action_drain'],
    right: [OPEN, worked('Cracks seen')],
  },
  X04: {
    wrong: [`${OPEN} button`, 'sieve_tag_generate'],
    right: [OPEN, worked('Mark')],
  },
  X05: {
    wrong: [`${OPEN} rule`, 'tour_action_go_round'],
    right: [OPEN, /“Greased on” becomes the day it is/u],
  },
  X06: { wrong: ['doesNotHold what rule', 'boiling_action_cool'] },
  X07: {
    wrong: [`${OPEN} rule`, 'sack_action_sell'],
    right: [OPEN, /“Number” is put in by the system/u],
  },
  X08: { wrong: ['doesNotHold when condition linesIn', 'wagon_action_load'] },
  X09: {
    wrong: [`${OPEN} condition textGiven`, 'barge_action_cast_off'],
    right: [OPEN, worked('Seal')],
  },
  X10: {
    wrong: [`${OPEN} rule`, 'market_action_shut_it'],
    right: [OPEN, worked('Tents up')],
  },
  X11: { works: true },
  X12: {
    wrong: [`${OPEN} condition linesIn`, 'basket_action_sell'],
    right: [OPEN, worked('Verdict')],
  },
};
const CALENDAR = {
  companies: [{ name: 'north', setUp: ['businessCalendar'] }],
};
test('the second reader’s designs and twelve new ones: no wrong one reads “nothing found”, and each is told by its name', async (t) => {
  const all: readonly Design[] = [
    ...SECOND,
    ...WORKED.map(({ wrong, right, ...more }) => ({
      ...{ ...more, meets: '' },
      wrong: () => [wrong()] as const,
      right: () => [right()] as const,
    })),
  ];
  const nameOf = ({ key }: { key: string }) => key.split(' ')[0]!;
  assert.deepEqual(all.map(nameOf).sort(), Object.keys(NEXT).sort());
  for (const design of all)
    await t.test(design.key, () => {
      const expect = NEXT[nameOf(design)]!;
      const ask = ([made, input]: Made) => {
        const report = checkConfig(made, { ...CALENDAR, ...input });
        const verdicts = design.types.map((one) =>
          report.types.get(entity(one)),
        );
        return { ...report, holds: verdicts.every((one) => one === 'holds') };
      };
      if (design.wrong) {
        const report = ask(design.wrong());
        assert.equal(report.holds, expect.works === true);
        if (expect.wrong) {
          const [told, act, story = /./u] = expect.wrong;
          assert.ok(
            report.findings.some(
              (one) =>
                said(one) === told &&
                one.subject === operation(act) &&
                story.test(one.story),
            ),
            JSON.stringify(
              report.findings
                .filter((one) => one.subject.includes('custom_'))
                .map((one) => [said(one), one.subject, one.story]),
            ),
          );
        } else assert.ok(expect.works);
      }
      const twin = ask(design.right());
      assert.equal(twin.holds, expect.right === undefined);
      // Nothing else stands against it than what is named.
      for (const one of twin.findings.filter((one) =>
        design.types.some((type) => one.entityId === entity(type)),
      )) {
        assert.ok(expect.right, one.story);
        assert.ok(said(one).startsWith(expect.right[0]), said(one));
        assert.match(one.story, expect.right[1]);
      }
      if (expect.hint)
        assert.ok(twin.hints.some(({ story }) => expect.hint!.test(story)));
    });
});

test('nobody can say “yes” without a reason: the compiler refuses it', () => {
  // `test-types` checks this file: a line that would compile is an error.
  const refused: readonly unknown[] = [
    // @ts-expect-error a yes without a reason
    { can: 'yes' } satisfies Said,
    // @ts-expect-error a reason that stands in no list
    { can: 'yes', because: 'it looks fine' } satisfies Said,
    // @ts-expect-error a plain yes
    true satisfies Said,
    // @ts-expect-error nothing found wrong
    null satisfies Said | Told<string> | Stand,
    // @ts-expect-error an empty list of faults
    { can: 'no', told: [] } satisfies Told<string>,
    // @ts-expect-error an empty list of what stops it
    { can: 'no', stops: [] } satisfies Stand,
    // @ts-expect-error a value that is given, and nobody says why
    { empty: false, filled: true } satisfies ValueDomain,
    // @ts-expect-error a filler that does not say what it gives
    { value: 'a' } satisfies NonNullable<Statement['keeps']>[number],
  ];
  assert.equal(refused.length, 8);
});

test('why something counts as met is counted, out of the closed list', () => {
  const { because } = checkConfig(madeUpDesign());
  for (const [reason, many] of because) {
    assert.ok(reason in REASONS, reason);
    assert.ok(many > 0);
  }
  for (const one of ['box', 'must', 'act', 'yes', 'values', 'wayOut'] as const)
    assert.ok(because.has(one), one);
});

test('the calendar of the company: filled in, not filled in, and nobody has said', () => {
  const visit = (setUp: string[] | undefined, required?: boolean) => {
    const { types, findings } = checkConfig(...visits(setUp, required));
    const [story] = findings
      .filter(({ entityId }) => entityId === entity('visit'))
      .map((one) => `${one.story} ${one.cure}`);
    // No page sets it today, so none is named.
    if (story) assert.doesNotMatch(story, / page /u);
    return types.get(entity('visit'));
  };
  assert.deepEqual(
    [['businessCalendar'], [], undefined].map((one) => visit(one)),
    ['holds', 'doesNotHold', 'notKnown'],
  );
  // The box may stay empty, and whoever fills it in is refused all the same.
  assert.deepEqual(
    [['businessCalendar'], [], undefined].map((one) => visit(one, false)),
    ['holds', 'doesNotHold', 'notKnown'],
  );
});

test('a role sends papers only by a tick of its own', () => {
  const paper = FAULTS.find(({ name }) => name.startsWith('a paper is sent'))!;
  const who = (...choices: string[]) => {
    const design = paper.design();
    const keeper = (design.staffRoles as Row[]).find(
      ({ roleKey }) => roleKey === 'keeper',
    )!;
    Object.assign(keeper, {
      choices,
      // A tick brings its marks for what the role itself reads, by name.
      applicationPermissions: (design.permissions as Row[]).map(
        ({ permissionId }) => permissionId,
      ),
    });
    const { can } = checkConfig(design);
    return can
      .find(({ act }) => act.block === 'sent paper')!
      .by.some((one) => one.includes('Keeper'));
  };
  assert.deepEqual([who(), who('sendPapers')], [false, true]);
});

test('a button that can be pressed once says so', () => {
  const [design] = SECOND.find(({ key }) => key.startsWith('W15'))!.right();
  const once = checkConfig(design).hints.some(({ story }) =>
    /“Box it” can be pressed once on one Swarm/u.test(story),
  );
  assert.ok(once);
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
test('limit: more states of one small world than are followed', () => {
  // Each size is under or over when it is closed, and all of them together.
  assert.ok(2 ** 11 > MAX_WALK_STATES && 2 ** 6 < MAX_WALK_STATES);
  const { findings, types } = checkConfig(locked(11));
  assert.equal(types.get(entity('barrel')), 'notKnown');
  assert.ok(findings.some(({ story }) => /more ways than are/u.test(story)));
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
  };
  (design as Row).logicBlocks = ((design as Row).logicBlocks as Row[]).map(
    (block) => ({
      ...block,
      ring: {
        ...{ reads: [field('cask_litres')], needs: [field('cask_litres')] },
        ...{ refuses: [], asksYes: false },
        answers: Object.fromEntries(
          ports.map((port) => [port, { kind: 'oneOf', values: answers }]),
        ),
      },
    }),
  );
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
    checkConfig(
      designOf([type('Label', [number('Width'), number('Tint')]), ...checks]),
    )
      .hints.filter(({ story }) => /can fill it in there/u.test(story))
      .map(({ subject }) => subject);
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
    ({ entityId, block }) =>
      entityId === entity('drawing') && block === 'approval',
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
  // How several clocks of one person meet is stated for “refuse” alone.
  const design = structuredClone(
    bookingDesign([type('Boat'), type('Buoy'), clocksOn('boat')]),
  );
  const about = (overlap: string) => {
    Object.assign(design.timeClockRules as Row, { overlap });
    return checkConfig(design).findings.filter(({ subject }) =>
      subject.startsWith('timeClockRules'),
    );
  };
  assert.deepEqual(about('refuse'), []);
  assert.deepEqual(
    about('switch').map(({ answer, entityIds }) => [answer, entityIds]),
    [['notKnown', [entity('boat')]]],
  );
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
