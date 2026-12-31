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
import { entity, id, operation } from '../helpers/config-made-up.js';
import { outing, roleOf, withRows } from '../helpers/config-rows.js';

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

test('while nobody states what is lent it is “not known”, and so is a button that looks there', () => {
  const { types, findings } = checkConfig(lent);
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

test('two rows, walked together: nothing is found, and the ways go through both', () =>
  withRows(() => {
    const report = checkConfig(lent);
    assert.equal(report.types.get(OUTING), 'holds');
    assert.deepEqual(wayOf(report, does('return')), [
      ...['New Outing', 'Agree', 'Hold Sled', 'Confirm Sled'],
      ...['Hand over Sled', 'Return Sled'],
    ]);
    // Lent already while it is planned: then it is agreed later, or never.
    const early = checkConfig(outing(['Planned', 'Agreed']));
    assert.equal(early.types.get(OUTING), 'holds');
    assert.ok(!wayOf(early, does('return')).includes('Agree'));
  }));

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
    return checkConfig(design);
  } finally {
    dropConfigBlock('changed');
  }
};
let known: readonly Act[] = [];
const withActs = (work: () => void) =>
  withRows(() => {
    known = checkConfig(lent).can.map(({ act }) => ({ ...act, needs: [] }));
    work();
  });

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
      /There the sled is handed over\. “Return Sled” is there only while it is “?Planned”?, and it never gets there any more: the sled is handed over for ever\./u,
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
      'Nothing ever brings the sled of Outing to “handed over”.',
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
          /Once the sled of Outing is “handed over”, no action leads on/u.test(
            story,
          ),
      ),
    );
  }));

test('red: a button that is there only where its act cannot begin', () =>
  withRows(() => {
    const design = structuredClone(lent);
    for (const { composition } of design.surfaces as Row[])
      for (const button of ((composition as Row | undefined)?.actions ??
        []) as Row[])
        if (button.label === 'Return Sled')
          (button.conditions as Row[])[0]!.compare = 'hold';
    const report = checkConfig(design);
    assert.equal(report.types.get(OUTING), 'doesNotHold');
    assert.ok(wrong(report).some(([, subject]) => subject === does('return')));
  }));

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
