/**
 * SAY-LEDGER: what the engines of the books state, in the check: a rule that has
 * everything, and one planted fault for each kind, told by its right name. The
 * records are made up; no code names one. They are pressed in
 * `config-ledger.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import {
  BOOKS_START,
  namedAccount,
} from '../../packages/canonical-model/src/config-blocks-ledger.js';
import {
  CALENDAR,
  type Company,
} from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { entity, field, operation } from '../helpers/config-made-up.js';
import {
  costs,
  guarded,
  ledgerDesign,
  pledges,
  splits,
} from '../helpers/config-ledger.js';
import { bookkeeping } from '../helpers/config-ledger-world.js';
import { kindOfAccount } from '../helpers/config-papers.js';

const plain = ledgerDesign(pledges(), costs(), splits());
const KINDS = [
  ...['other_current_liability', 'other_income', 'expense'],
  ...['prepaid_expense', 'revenue'],
];
const FULL = bookkeeping(KINDS);
const at = (company: Company): CheckInput => ({ companies: [company] });
const KEEP = operation('lamp_pledge_action_keep_it');
/** What is told of an act that is no “nothing found”. */
const told = (design: Row, input: CheckInput, subject = KEEP) =>
  checkConfig(design, input).findings.filter((one) => one.subject === subject);
const changed = (work: (design: Row) => void, from = plain): Row => {
  const design = structuredClone(from);
  work(design);
  return design;
};
const lacks = (value: string): Company => ({
  ...FULL,
  setUp: FULL.setUp!.filter((one) => one !== value),
});

test('A rule that books: with all there nothing is found of any of these types', () => {
  const { types, ways } = checkConfig(plain, at(FULL));
  for (const one of [
    ...['lamp_pledge', 'lamp_costs', 'lamp_costs_lines', 'lamp_split'],
  ]) {
    assert.equal(types.get(entity(one)), 'holds', one);
    assert.ok(ways.get(entity(one))!.length > 0, one);
  }
});

test('A rule on money, on things that are kept and on costs to come holds too', () => {
  const kinds = ['cash', 'undeposited_funds', 'fixed_asset', 'revenue'];
  const { types } = checkConfig(
    ledgerDesign(guarded()),
    at(bookkeeping([...kinds, 'expense', 'accrued_liability'])),
  );
  for (const one of ['lamp_till', 'lamp_card', 'lamp_press', 'lamp_owed'])
    assert.equal(types.get(entity(one)), 'holds', one);
});

test('What nobody said of the company is “not known”, and no page is named for the account map', () => {
  const findings = told(plain, {});
  assert.ok(findings.length > 0);
  assert.ok(findings.every(({ answer }) => answer === 'notKnown'));
  const words = findings.map(({ story }) => story).join('\n');
  assert.match(words, /Set the first day of the books/u);
  assert.match(words, /business calendar/u);
  assert.match(words, /no page of this application names one/u);
});

test('Planted faults of the company, each by its right name', () => {
  for (const [company, of] of [
    [lacks(CALENDAR.id), CALENDAR.id],
    [
      lacks(namedAccount(kindOfAccount('other_income'))),
      namedAccount(kindOfAccount('other_income')),
    ],
    [{ ...FULL, settings: { books: 'notBegun' } }, BOOKS_START],
  ] as const) {
    const [only, ...more] = told(plain, at(company));
    assert.deepEqual(
      [only?.answer, only?.question, only?.of, more.length],
      ['doesNotHold', 'where', of, 0],
    );
  }
});

test('A planted fault: no form shows the amount that is booked', () => {
  const kept = field('lamp_pledge_kept');
  const design = changed((one) => {
    const query = (one.queries as Row[]).find(
      ({ sourceEntity, queryType }) =>
        (sourceEntity as Row).targetId === entity('lamp_pledge') &&
        queryType === 'get',
    )!;
    for (const surface of one.surfaces as Row[])
      if ((surface.dataSource as Row | undefined)?.targetId === query.queryId)
        surface.form = { ...(surface.form as Row), omit: [kept] };
  });
  const [only] = told(design, at(FULL));
  assert.deepEqual(
    [only?.answer, only?.question, only?.of],
    ['doesNotHold', 'where', kept],
  );
});

test('A planted fault: nobody holds the right to the action that books', () => {
  const [only] = told(plain, {
    ...at(FULL),
    people: [{ name: 'A clerk', roles: [] }],
  });
  assert.deepEqual([only?.answer, only?.question], ['doesNotHold', 'who']);
});

test('A planted fault: another action leads out of the stage where it is booked', () => {
  const design = ledgerDesign(pledges([['Kept', 'Lost', 'Write it off']]));
  const [only] = told(
    design,
    at(FULL),
    operation('lamp_pledge_action_write_it_off'),
  );
  assert.equal(only?.answer, 'doesNotHold');
  assert.match(only!.story, /only “Give it back” leads on from there/u);
});

test('What was never pressed stays “not known”, by its own name', () => {
  const rule = (one: Row) => (one.postingRules as Row[])[0]!;
  for (const [work, subject] of [
    [(one: Row) => (rule(one).retired = true), 'postingRules.retired'],
    [
      (one: Row) => ((rule(one).legs as Row[])[1]!.dimensionRelationId = 'any'),
      'postingRules.legs.dimensionRelationId',
    ],
    [
      (one: Row) => {
        one.derivedDecimals = [
          { lifecycle: 'active', fieldId: field('lamp_pledge_kept') },
        ];
      },
      `rule ${entity('lamp_pledge')}`,
    ],
  ] as const) {
    const { types, findings } = checkConfig(
      changed((one) => void work(one)),
      at(FULL),
    );
    assert.equal(types.get(entity('lamp_pledge')), 'notKnown', subject);
    assert.ok(
      findings.some(
        (one) => one.answer === 'notKnown' && one.subject === subject,
      ),
      subject,
    );
  }
});
