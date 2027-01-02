/**
 * CHECK-JOIN-1: a record that has stages of its own and lends something out has
 * two rows of stages, and both are walked. Pressed in `config-rows.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  type ConfigReport,
} from '../../packages/canonical-model/src/config-check.js';
import {
  dropConfigBlock,
  registerConfigBlock,
  type Act,
} from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { bookingDesign, fullWatch } from '../helpers/config-booking.js';
import {
  entity,
  field,
  id,
  operation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import {
  ALL_SET_UP,
  benchJob,
  errand,
  lends,
  outing,
  roleOf,
  rowsDesign,
  windowRound,
} from '../helpers/config-rows.js';

const OUTING = entity('outing');
const SLED = roleOf('outing', 'sled');
const does = (name: string) => operation(`outing_sled_${name}`);
const lent = outing();
const wrong = ({ findings }: ConfigReport) =>
  findings
    .filter(({ answer }) => answer === 'doesNotHold')
    .map(({ question, subject, story }) => [question, subject, story] as const);
const wayOf = (report: ConfigReport, act: string) =>
  report.ways
    .get(OUTING)!
    .find((way) => way.some((one) => one.act.actId === act))!
    .map((one) => one.act.label);

test('while one act of a role is stated by nobody its row is “not known”, and so is a button that looks there', () => {
  const design = structuredClone(lent);
  const start = (design.operations as Row[]).find(
    ({ operationId }) => operationId === does('start'),
  )!;
  (start.booking as Row).operation = 'noShow';
  const { types, findings } = checkConfig(design, ALL_SET_UP);
  assert.equal(types.get(OUTING), 'notKnown');
  assert.ok(
    findings.some(
      ({ subject, answer, story }) =>
        subject === does('hold') &&
        answer === 'notKnown' &&
        /beside the stages/u.test(story),
    ),
  );
});

test('two rows, walked together: nothing is found, and the ways go through both', () => {
  const report = checkConfig(lent, ALL_SET_UP);
  assert.equal(report.types.get(OUTING), 'holds');
  assert.deepEqual(wayOf(report, does('return')), [
    ...['New Outing', 'Agree', 'Hold Sled', 'Confirm Sled'],
    ...['Hand over Sled', 'Return Sled'],
  ]);
  // Lent already while it is planned: then it is agreed later, or never.
  const early = checkConfig(outing(['Planned', 'Agreed']), ALL_SET_UP);
  assert.equal(early.types.get(OUTING), 'holds');
  assert.ok(!wayOf(early, does('return')).includes('Agree'));
});

/** The same design, and one more statement about its acts. */
const beside = (
  change: (act: Act) => Partial<Act> | null,
  design: Row = lent,
): ConfigReport => {
  // Whatever is stated last of an act counts.
  registerConfigBlock({
    block: 'changed',
    reads: { entities: 'entityId' },
    states: () => ({
      acts: known.flatMap((act) => {
        const more = change(act);
        return more ? [{ ...act, ...more }] : [];
      }),
    }),
  });
  try {
    return checkConfig(design, ALL_SET_UP);
  } finally {
    dropConfigBlock('changed');
  }
};
let known: readonly Act[] = [];
const withActs = (work: () => void) => {
  known = checkConfig(lent, ALL_SET_UP).can.map(({ act }) => ({
    ...act,
    needs: [],
  }));
  work();
};

test('red: what is lent can come back only in a stage that is gone by then; it is told with the way', () =>
  withActs(() => {
    // Handed over while it is planned, taken back only then too, and agreed
    // whatever is lent.
    const report = beside(({ actId, beside: rows }) =>
      [does('hold'), does('confirm'), does('start'), does('return')].includes(
        actId,
      )
        ? { from: [id('state.custom_outing_planned')], beside: rows! }
        : null,
    );
    assert.equal(report.types.get(OUTING), 'doesNotHold');
    const [question, subject, story] = wrong(report)[0]!;
    assert.deepEqual([question, subject], ['when', does('return')]);
    assert.match(
      story,
      /There the Sled is handed over\. “Return Sled” is there only while it is “?Planned”?, and it never gets there any more: the Sled is handed over for ever\./u,
    );
  }));

test('red: a stage of the second row that nothing leads to, and one with no way on', () =>
  withActs(() => {
    const gone = beside(({ actId, beside: rows }) =>
      actId === does('start')
        ? { beside: [{ row: SLED, from: rows![0]!.from! }] }
        : null,
    );
    assert.deepEqual(
      wrong(gone).filter(([question]) => question === 'whole')[0]?.[2],
      'Nothing ever brings the Sled of Outing to “handed over”.',
    );
    const stays = beside(({ actId }) =>
      actId === does('return')
        ? { beside: [{ row: SLED, from: [`${SLED} back`] }] }
        : null,
    );
    assert.ok(
      wrong(stays).some(
        ([question, , story]) =>
          question === 'whole' &&
          /Once the Sled of Outing is “handed over”, no action leads on/u.test(
            story,
          ),
      ),
    );
  }));

test('red: a button that is there only where its act cannot begin', () => {
  const design = structuredClone(lent);
  for (const { composition } of design.surfaces as Row[])
    for (const button of ((composition as Row | undefined)?.actions ??
      []) as Row[])
      if (button.label === 'Return Sled')
        (button.conditions as Row[])[0]!.compare = 'hold';
  const report = checkConfig(design, ALL_SET_UP);
  assert.equal(report.types.get(OUTING), 'doesNotHold');
  assert.ok(wrong(report).some(([, subject]) => subject === does('return')));
});

test('a row that an act names and nobody states is “not known”', () =>
  withActs(() => {
    const report = beside(({ actId }) =>
      actId === does('hold')
        ? { beside: [{ row: 'moon', from: ['full'], to: 'new' }] }
        : null,
    );
    assert.notEqual(report.types.get(OUTING), 'holds');
    assert.ok(
      report.findings.some(({ story }) => /stated by nobody/u.test(story)),
    );
  }));

test('the button of a clock looks at “my” clock: a row too, on the record and on its lines', () => {
  const report = checkConfig(errand(), ALL_SET_UP);
  for (const one of ['errand', 'errand_lines'].map((name) => entity(name))) {
    assert.equal(report.types.get(one), 'holds');
    assert.ok(
      report.ways
        .get(one)!
        .some((way) => way.at(-1)!.act.label === 'Clock out'),
    );
  }
});

test('a box on the lines that a check of every save keeps filled is no fault; without the check it is one', () => {
  const HAND_OUT = operation('round_task_generate');
  const right = checkConfig(windowRound());
  assert.deepEqual(wrong(right), []);
  assert.equal(right.types.get(entity('round')), 'holds');
  const [only, ...more] = wrong(checkConfig(windowRound(false)));
  assert.deepEqual(
    [only?.[0], only?.[1], more.length],
    ['marked', HAND_OUT, 0],
  );
});

test('a button that is there only while a box is filled in asks nobody for it', () => {
  const WRITE = operation('bench_slip_generate');
  const told = (design: Row) => {
    // What a later kind of button needs of the record, as it would state it.
    registerConfigBlock({
      block: 'changed',
      reads: { entities: 'entityId' },
      states: () => ({
        needs: [
          {
            actId: WRITE,
            need: {
              ...{ block: 'changed', where: { at: 'own' } },
              says: '“Wood” has to be filled in, because a line is made of it',
              want: { kind: 'filled', value: field('bench_wood') },
              otherwise: 'refuse',
              cure: 'Make “Wood” a must.',
            },
          },
        ],
      }),
    });
    try {
      const { findings, hints } = checkConfig(design, ALL_SET_UP);
      return [...findings, ...hints].filter(
        (one) => one.subject === WRITE && /may stay empty/u.test(one.story),
      ).length;
    } finally {
      dropConfigBlock('changed');
    }
  };
  assert.equal(told(benchJob(false)), 1);
  assert.equal(told(benchJob()), 0);
});

test('the bound: three things lent at once beside the stages are followed, a fourth is “not known” by the check', () => {
  const lending = (...things: readonly string[]) =>
    checkConfig(
      rowsDesign([
        ...things.map((one) => type(one)),
        type('Outing'),
        stages(
          'outing',
          ['Planned', 'Agreed', 'Agree'],
          ['Agreed', 'Over', 'End'],
        ),
        ...things.map((one) => lends('outing', one.toLowerCase())),
      ]),
      ALL_SET_UP,
    );
  assert.equal(lending('Sled', 'Tent', 'Boat').types.get(OUTING), 'holds');
  const four = lending('Sled', 'Tent', 'Boat', 'Lamp');
  assert.equal(four.types.get(OUTING), 'notKnown');
  assert.ok(
    four.findings.some(({ story }) =>
      /more ways than are followed/u.test(story),
    ),
  );
});

test('a button that asks for a stop that is only planned is “not known”, and never told as gone', () => {
  const design = structuredClone(bookingDesign(fullWatch())) as Row;
  const button = (design.surfaces as Row[])
    .flatMap(
      ({ composition }) =>
        ((composition as Row | undefined)?.actions ?? []) as Row[],
    )
    .find(({ conditions }) => JSON.stringify(conditions).includes('stopState'));
  assert.ok(button, 'no button asks for a stop');
  const [step] = button.steps as Row[];
  const actId = String((step!.operation as Row).targetId);
  for (const one of button.conditions as Row[])
    if ((one.value as Row).field === 'stopState')
      Object.assign(one, { operator: 'equals', compare: 'planned' });
  const told = checkConfig(design, ALL_SET_UP).findings.filter(
    ({ subject }) => subject === actId,
  );
  assert.ok(told.some(({ story }) => /only planned/u.test(story)));
  assert.ok(told.every(({ answer }) => answer === 'notKnown'));
});
