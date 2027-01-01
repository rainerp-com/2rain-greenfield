/**
 * KIND-1: what the ordinary blocks say they need. Every type is made up; each
 * need stands beside a design where it is met and one where it is left out, and
 * `config-ordinary.proof.ts` presses both.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  configChange,
} from '../../packages/canonical-model/src/config-check.js';
import {
  designOf,
  entity,
  id,
  link,
  operation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import {
  ALONE,
  everyStart,
  filled,
  jobOfEachOil,
  priced,
} from '../helpers/config-alone.js';
import { placeButtons } from '../helpers/as-saved.js';
import { ORDINARY } from '../helpers/config-ordinary.js';
import { marked } from '../helpers/config-marks.js';
import { REST } from '../helpers/config-rest.js';
import type { Row } from '../helpers/company-rule-fixture.js';

test('a type that is “not known” for another one alone says so, and why', () => {
  const design = designOf([
    type('Lamp room'),
    type('Lamp'),
    stages('lamp', ['Dark', 'Lit', 'Light']),
    link('lamp', 'Room', 'lamp_room', true),
  ]) as Record<string, unknown>;
  const report = () => checkConfig(design);
  assert.equal(report().types.get(entity('lamp')), 'holds');
  // Something nobody has stated names the room, and nothing else.
  design.moonPhases = [{ entityId: entity('lamp_room') }];
  const { findings, types } = report();
  assert.equal(types.get(entity('lamp')), 'notKnown');
  const told = findings.filter(({ entityId }) => entityId === entity('lamp'));
  assert.deepEqual(
    told.map(({ answer, of }) => [answer, of]),
    [['notKnown', entity('lamp_room')]],
  );
  assert.match(told[0]!.story, /Lamp looks at Lamp room.*“moonPhases”/u);
  // Every type that is not known has a finding of its own, whichever it is.
  for (const [id, said] of types)
    if (said === 'notKnown')
      assert.ok(
        findings.some(
          ({ entityId, entityIds }) =>
            entityId === id || entityIds?.includes(id),
        ),
        id,
      );
});

test('a type that stays “not known” for another cause than before is not told as something new', () => {
  const lit = (unknown: string) => {
    const design = designOf([
      ...[type('Lamp room'), type('Lamp'), type('Wick')],
      stages('lamp', ['Dark', 'Lit', 'Light']),
      link('lamp', 'Room', 'lamp_room', true),
      link('lamp', 'Wick', 'wick', true),
    ]);
    design.moonPhases = [{ entityId: entity(unknown) }];
    return checkConfig(design);
  };
  const [room, wick] = [lit('lamp_room'), lit('wick')];
  for (const { types } of [room, wick])
    assert.equal(types.get(entity('lamp')), 'notKnown');
  assert.deepEqual(
    configChange(room, wick).brings.filter(
      ({ entityId }) => entityId === entity('lamp'),
    ),
    [],
  );
});

test('each ordinary block: a design where all is there holds, and what is left out is told by its name', async (t) => {
  for (const { key, types, right, open, wrong, told } of [...ORDINARY, ...REST])
    await t.test(key, () => {
      const good = checkConfig(...right());
      for (const one of types) {
        const known = !open?.[0].includes(one);
        assert.equal(
          good.types.get(entity(one)),
          known ? 'holds' : 'notKnown',
          one,
        );
        for (const { story } of good.findings.filter(
          ({ entityId }) => entityId === entity(one),
        ))
          assert.match(story, open![1]);
      }
      assert.equal(wrong === undefined, told === undefined);
      if (!wrong || !told) return;
      const [question, block, at, story] = told;
      const { findings, types: said } = checkConfig(...wrong());
      assert.ok(
        findings.some(
          (one) =>
            one.question === question &&
            one.block === block &&
            [
              operation(at),
              entity(at),
              id(`copy.custom_${at}`),
              `copy ${id(`copy.custom_${at}`)}`,
            ].some((of) => one.subject.startsWith(of)) &&
            story.test(one.story),
        ),
        JSON.stringify(
          findings.filter(({ subject }) => subject.includes('custom_')),
        ),
      );
      assert.ok(types.some((one) => said.get(entity(one)) !== 'holds'));
    });
});

/** The answer for a type, and what is told of it. */
const of = (design: Row, name: string) => {
  const { types, findings } = checkConfig(design);
  return {
    is: types.get(entity(name)),
    told: findings
      .filter(
        ({ entityId, entityIds }) =>
          entityId === entity(name) || entityIds?.includes(entity(name)),
      )
      .map(({ block, story }) => `${block}: ${story}`)
      .join('\n'),
  };
};

test('a looked-up must on a record that is made with no form open is never left out in silence', async (t) => {
  // By the way: whose act it is, and what is said where it may find nothing.
  const says = {
    fillNumber: [
      'lamp',
      /each new Parts needs “Price”. “Price” starts from “drip b oil”, which may leave it empty, and nobody can type it here/u,
    ],
    fillLink: [
      'visit',
      /each new Stops needs “bell b ringer”.*starts from “bell b tower”, which may leave it empty/u,
    ],
    fillTable: ['lamp', /“Price” is looked up, and where two answers are/u],
    buttonTable: ['wish', /“Price” is looked up, and where two answers are/u],
    code: [
      'wish',
      /“Plan it”, which a program of the company may press then, needs “Price”/u,
    ],
    buttonLinked: [
      'fair',
      /“Price” has to be filled in, because the new newt/u,
    ],
    buttonEachLine: [
      'fair',
      /“Price” has to be filled in, because the new crow/u,
    ],
    buttonLines: ['fair', /“Price” has to be filled in on every line/u],
  } as const;
  for (const [key, [name, story]] of Object.entries(says))
    await t.test(ALONE[key as keyof typeof says].way, () => {
      const { right, wrong } = ALONE[key as keyof typeof says];
      const at = (one: typeof right) =>
        of(
          designOf(one.patches()),
          one.types.find((type) => type.endsWith(`_${name}`))!,
        );
      assert.deepEqual(at(right), { is: 'holds', told: '' });
      const { is, told } = at(wrong);
      assert.notEqual(is, 'holds');
      assert.match(told, story);
    });
  // The button and the step ask the wish itself, where somebody can type it.
  for (const key of ['button', 'step'] as const)
    await t.test(ALONE[key].way, () => {
      const { wrong } = ALONE[key];
      const design = designOf(wrong.patches());
      assert.equal(of(design, wrong.types.at(-1)!).is, 'holds');
      const way = checkConfig(design)
        .ways.get(entity(wrong.types.at(-1)!))!
        .flat()
        .find(({ act }) => act.block !== 'record')!;
      assert.ok(way);
    });
  // What belongs to somebody else is “not known”, by its name.
  for (const [key, place] of [
    ['opens', 'operations.opens'],
    ['file', 'fileImports'],
  ] as const)
    await t.test(ALONE[key].way, () => {
      for (const one of [ALONE[key].right, ALONE[key].wrong]) {
        const { is, told } = of(designOf(one.patches()), one.types[1]!);
        assert.equal(is, 'notKnown');
        assert.ok(told.includes(place), told);
      }
    });
  await t.test(ALONE.copy.way, () => {
    const { right, wrong } = ALONE.copy;
    const said = ({ patches, types }: typeof right, button = true) => {
      const design = designOf(patches());
      if (button) placeButtons([`custom_${types[1]!}`, 'copyRecord'])(design);
      return of(design, types[1]!);
    };
    assert.equal(said(right).is, 'holds');
    // Nobody can press what has no button.
    assert.equal(said(wrong, false).is, 'holds');
    const { is, told } = said(wrong);
    assert.equal(is, 'notKnown');
    assert.match(told, /each new .* needs “Price”.*may leave it empty/u);
  });
  await t.test(ALONE.workflow.way, () => {
    for (const { types, patches } of Object.values(ALONE.workflow).filter(
      (one) => typeof one !== 'string',
    )) {
      const design = designOf(patches());
      assert.equal(of(design, types[1]!).is, 'holds');
      design.workflows = [jobOfEachOil(types[0]!.replace(/_oil$/u, ''))];
      const { is, told } = of(design, types[1]!);
      assert.equal(is, 'notKnown');
      assert.match(told, /no form open: .*“Price” is looked up there/u);
    }
  });
});

test('what a looked-up value finds is certain, may be missing, or never comes', () => {
  const lamp = (
    n: string,
    more: Row,
    change: (design: Row) => void = () => {},
  ) => {
    const { wrong } = filled(n, 'one', (name) => [
      priced(name, 'lamp_lines', more),
    ]);
    const design = designOf(wrong.patches());
    change(design);
    return of(design, `${n}_b_lamp`);
  };
  const rule = (design: Row) => (design.resolvedValues as Row[]).at(-1)!;
  // A set amount is always there, and so is one plus so many percent of it.
  assert.equal(lamp('ab', { otherwiseAmount: '5.00' }).is, 'holds');
  assert.equal(
    lamp('ac', { otherwiseAmount: '5.00', percent: '10' }).is,
    'holds',
  );
  assert.equal(lamp('ad', { percent: '10' }).is, 'notKnown');
  // What a form only proposes is filled in by nobody here.
  const proposed = lamp('ae', { otherwiseAmount: '5.00' }, (design) => {
    rule(design).suggest = true;
  });
  assert.equal(proposed.is, 'doesNotHold');
  assert.match(proposed.told, /only proposed on a form/u);
  // Where a gap in a table leaves it empty, a set amount does not fill it.
  assert.equal(
    lamp('af', { otherwiseAmount: '5.00' }, (design) => {
      rule(design).bands = { entityId: entity('af_b_oil') };
    }).is,
    'notKnown',
  );
  // What was chosen before may be nothing; two that wait for each other are.
  assert.equal(
    lamp('ag', {}, (design) => {
      rule(design).remembers = { same: [] };
    }).is,
    'notKnown',
  );
  const round = lamp('ah', {}, (design) => {
    delete rule(design).relationId;
    rule(design).sourceFieldId = rule(design).fieldId;
  });
  assert.equal(round.is, 'doesNotHold');
  assert.match(round.told, /never there here/u);
});

test('a price that is asked for again with another link says that two may be equally close', () => {
  const design = everyStart();
  const { told } = of(design, 'bell_b_visit_lines');
  assert.match(told, /no form open: .*is looked up again with another/u);
  assert.match(
    of(design, 'bell_b_visit').told,
    /“Ring”: “Note” is looked up again with another “How many”/u,
  );
});

test('what a line of a bill is booked for: a record, and a name of the company', () => {
  const ISSUE = operation('oil_bills_action_issue');
  const sure = (design: Row) =>
    checkConfig(design).findings.filter(
      ({ subject, answer }) => subject === ISSUE && answer === 'doesNotHold',
    );
  assert.deepEqual(sure(marked()), []);
  assert.deepEqual(sure(marked({ kinds: ['expense', 'fixed_asset'] })), []);
  const [only, ...more] = sure(
    marked({ sure: true, kinds: ['fixed_asset', 'prepaid_expense'] }),
  );
  assert.deepEqual([only?.block, more.length], ['named on a line', 0]);
  assert.match(only!.story, /this paper books no income and no cost/u);
  // A line may say a cost there, or name none.
  assert.deepEqual(
    sure(marked({ sure: true, kinds: ['expense', 'fixed_asset'] })),
    [],
  );
});
