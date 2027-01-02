/**
 * PICK-2: gathering what can be billed onto a draft, as choices, without a
 * database: what the check finds in the contract, that each button is read as the
 * way it was made for, that the contract and the statement of the same button ask
 * for the same, the exact sums held against fractions, what fits in a table, and
 * which line stands, goes, or is given back. The rows themselves are held in
 * `paper-gather-equals.test.ts` and `paper-gather-cases.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BehaviorRefusal,
  checkAct,
  heldBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import { together } from '../../packages/canonical-model/src/config-check.js';
import { DOCGEN_COLLECT_CAP } from '../../packages/canonical-model/src/document-generation.js';
import {
  gatheringOf,
  gatherOnto,
  notDescribed,
  PAPER_GATHER,
  type FoundRecord,
  type Gathered,
  type Held,
} from '../../packages/canonical-model/src/paper-gather-behavior.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { entity, field, id, relation } from '../helpers/config-made-up.js';
import {
  billOf,
  DAYS,
  FULL,
  gatherDesign,
  kiteOf,
  WAYS,
} from '../helpers/paper-gather-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** The first two bills: one whose lines say an account, and one whose lines
 * have to say what they are. */
const design = gatherDesign([1, 2]);
const buttonFor = (n: number): Row =>
  (design.documentGenerations as Row[]).find(
    ({ sourceEntityId }) => sourceEntityId === entity(billOf(n)),
  )!;
const wayAt = (...says: readonly (readonly [string, string])[]) =>
  WAYS.findIndex(
    (way, k) =>
      billOf(k + 1) !== billOf(3) &&
      says.every(([asked, answer]) => way[asked] === answer),
  ) + 1;

test('the check finds the one must that no box marks, and nothing else', () => {
  const { faults, combinations } = checkAct(PAPER_GATHER);
  assert.deepEqual(
    faults.map(({ fault, value, smallest }) => [fault, value, smallest]),
    [['unmarked must', 'record', { 'the value line': 'empty' }]],
  );
  assert.equal(combinations, 3 * 3 * 4 * 3 * 2 * 2 * 4 * 2 * 2);
  // Three ways to count, and eight to come to a price.
  assert.equal(WAYS.length, 24);
  for (const { id: asked, answers } of PAPER_GATHER.choices)
    for (const answer of answers)
      assert.ok(
        WAYS.some((way) => way[asked] === answer.id),
        `${asked}: ${answer.id}`,
      );
});

test('each button is read as the way it was made for, and its pieces have no other fault', () => {
  for (const paper of [1, 2]) {
    const { kinds, paper: bill, line } = gatheringOf(design, buttonFor(paper));
    assert.equal(kinds.length, 8);
    assert.equal(line.entityId, entity(`${billOf(paper)}_lines`));
    assert.equal(line.accountId === undefined, paper === 2);
    assert.deepEqual(
      heldBehaviors(bill.contract, {}).needs.map(({ value }) => value),
      [
        'draft',
        relation(`${billOf(paper)}_customer`),
        ...['currency', 'from', 'until'].map((one) =>
          field(`${billOf(paper)}_${one}`),
        ),
        'days',
      ],
    );
    for (const { chosen, source, contract } of kinds) {
      const n = Number(source.entityId.split('_').at(-1));
      assert.deepEqual(chosen, WAYS[n - 1]);
      const { needs } = heldBehaviors(contract, {});
      for (const { fault, value } of checkAct(contract).faults) {
        assert.ok(['unmarked must', 'hidden must'].includes(fault), fault);
        assert.ok(
          needs.some((need) => need.value === value),
          String(value),
        );
      }
      assert.ok(needs.every(({ said }) => said.refusal === SAID));
    }
  }
});

test('what is open of a button is named, and not described', () => {
  const button = buttonFor(1);
  assert.equal(notDescribed(design, button), null);
  const without = (section: string, more: Row[]) => ({
    ...design,
    [section]: [...((design[section] as Row[] | undefined) ?? []), ...more],
  });
  const goal = button.target as Row;
  const first = (goal.sources as Row[])[0]!;
  const beside = (more: Row) => ({
    ...button,
    target: { ...goal, sources: [{ ...first, ...more }] },
  });
  for (const [is, of, says] of [
    [
      without('documentTaxes', [{ openItemEntityId: entity(billOf(1)) }]),
      button,
      'the tax of a line',
    ],
    [design, beside({ taxCode: { code: 'GST' } }), 'the tax of a line'],
    [
      {
        ...design,
        openItems: (design.openItems as Row[]).map((one) => ({
          ...one,
          dueTerms: {},
        })),
      },
      button,
      'days to pay that differ',
    ],
    [
      design,
      beside({
        copy: [
          {
            from: field(`${kiteOf(1)}_note`),
            to: field(`${billOf(2)}_lines_item`),
          },
        ],
      }),
      'an empty copy that a line cannot do without',
    ],
    [
      design,
      { ...button, sourceEntityId: entity(kiteOf(1)) },
      'a paper that is no bill',
    ],
    [design, { ...button, target: { kind: 'bill' } }, 'bill'],
  ] as const) {
    assert.equal(notDescribed(is, of), says);
    assert.throws(
      () => gatheringOf(is, of),
      new RegExp(`is not described: ${says}`, 'u'),
    );
  }
});

test('the contract asks of the bill what is stated of its button, and the other way round', () => {
  for (const n of [1, 2]) {
    const button = buttonFor(n);
    const { paper } = gatheringOf(design, button);
    const { needs } = together(design).acts.get(String(button.operationId))!;
    const held = heldBehaviors(paper.contract, {}).needs.map(
      ({ value }) => value,
    );
    const stated = needs.flatMap(({ want }): string[] =>
      want.kind === 'stage'
        ? want.stateIds.map((one) => (one === paper.draft ? 'draft' : one))
        : want.kind === 'filled'
          ? [want.value]
          : want.kind === 'met'
            ? []
            : want.kind === 'limit' && want.values.length === 2
              ? ['days']
              : [],
    );
    // A box that a bill cannot be saved without is stated as given.
    assert.deepEqual(
      [...new Set(stated)].sort(),
      held.filter((value) => stated.includes(value)).sort(),
    );
    assert.ok(
      ['draft', paper.first, paper.last, 'days'].every((one) =>
        stated.includes(one),
      ),
      JSON.stringify(stated),
    );
    // And what a record is found by, which it says it does not follow.
    for (const { source } of gatheringOf(design, button).kinds)
      assert.ok(
        needs.some(
          ({ want, says }) =>
            want.kind === 'open' &&
            says.includes(`a Kite ${source.entityId.split('_').at(-1)!} of`),
        ),
      );
  }
});

// ------------------------------------------------------------ what is planned

type Values = Readonly<Record<string, string | undefined>>;
const COMPANY = 'here';
const LINK = new Set(['flier', 'tariff']);
const found = (
  local: string,
  recordId: string,
  values: Values,
  more: Partial<FoundRecord> = {},
): FoundRecord => ({
  ...{ recordId, company: COMPANY, revision: '1', archived: false },
  values: Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key.includes(':')
        ? key
        : LINK.has(key) || key === 'customer'
          ? relation(`${local}_${key}`)
          : field(`${local}_${key}`),
      value ?? null,
    ]),
  ),
  ...more,
});
const stageOf = (local: string, stage: string): Values => ({
  [id(`derived_state_field.machine.custom_${local}`)]: id(
    `state.custom_${local}_${stage}`,
  ),
});
const TABLES: Readonly<Record<string, readonly FoundRecord[]>> = {
  kite_fee: [
    ['A', '0', '1.25'],
    ['A', '2.5', '1.1'],
    ['A', '10', '0.3333'],
    ['1', '0', '5'],
  ].map(([zone, begins, per], k) =>
    found('kite_fee', `fee ${String(k)}`, { zone, begins, per }),
  ),
  kite_levy: [
    ['1', '1.5'],
    ['2', '0.3333'],
  ].map(([grade, factor], k) =>
    found('kite_levy', `levy ${String(k)}`, { grade, factor }),
  ),
};
const LINKED: Readonly<Record<string, FoundRecord>> = {
  mine: found('kite_flier', 'mine', { name: 'A flier', off: '10' }),
  dear: found('kite_tariff', 'dear', {
    ...{ name: 'Dear', code: 'D-1', price: '7.1249' },
  }),
};
const kite = (
  n: number,
  recordId: string,
  values: Values = {},
  more: Partial<FoundRecord> & { stage?: string } = {},
) =>
  found(
    kiteOf(n),
    recordId,
    {
      ...FULL,
      flier: 'mine',
      ...values,
      ...stageOf(kiteOf(n), more.stage ?? 'flown'),
    },
    more,
  );
/** What is planned for a bill of this company, from these records and lines. */
const plan = (
  n: number,
  records: readonly FoundRecord[],
  held: readonly Held[] = [],
  bill: Values = {},
): Promise<Gathered> =>
  gatherOnto(gatheringOf(design, buttonFor(n)), {
    paper: found(billOf(n), 'the bill', {
      ...{ customer: 'mine', currency: 'CAD', ...DAYS },
      ...stageOf(billOf(n), 'draft'),
      ...bill,
    }),
    recordsOf: async (entityId) =>
      TABLES[entityId.split('custom_')[1]!] ??
      records.filter(({ values }) =>
        Object.keys(values).some((key) =>
          key.includes(`${entityId.split(':entity.')[1]!}_`),
        ),
      ),
    heldOf: async (entityId) => (entityId === entity(kiteOf(n)) ? held : []),
    linked: async (_relationId, recordId) => LINKED[recordId]!,
  });
const amountOf = ({ lines }: Gathered, n: number) =>
  lines.map(({ values }) => values[field(`${billOf(n)}_lines_amount`)]);
const refusedFor = async (made: Promise<unknown>) => {
  const error = await made.then(
    () => assert.fail('nothing was refused'),
    (one: unknown) => one,
  );
  assert.ok(error instanceof BehaviorRefusal, String(error));
  assert.equal(error.code, SAID);
  return error.value;
};

/** An exact fraction, and its cent: half goes to the even one. */
type Exact = readonly [bigint, bigint];
const exact = (text: string): Exact => {
  const [front, back = ''] = text.split('.');
  return [BigInt(front! + back), 10n ** BigInt(back.length)];
};
const product = (...all: readonly Exact[]): Exact =>
  all.reduce(([a, b], [c, d]) => [a * c, b * d], [1n, 1n]);
const centsOf = ([above, below]: Exact) => {
  const [whole, rest] = [(above * 100n) / below, (above * 100n) % below];
  const up =
    rest * 2n > below || (rest * 2n === below && whole % 2n === 1n) ? 1n : 0n;
  const cents = String(whole + up).padStart(3, '0');
  return `${cents.slice(0, -2)}.${cents.slice(-2)}`;
};

test('an amount is exact to the cent, and half of one goes to the even cent', async () => {
  const typed = wayAt(['counted', 'typed'], ['priced', 'own']);
  for (const [count, price, comes] of [
    ['1', '0.015', '0.02'],
    ['1', '0.025', '0.02'],
    ['1', '0.0251', '0.03'],
    ['3', '0.005', '0.02'],
    ['99999999.9999', '0.0001', '10000.00'],
    ['9999999999999.9949', '1', '9999999999999.99'],
  ] as const)
    assert.deepEqual(
      amountOf(
        await plan(typed, [kite(typed, 'one', { count, price })]),
        typed,
      ),
      [comes],
    );
  let seed = 5;
  const dice = (below: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return Math.floor((seed / 2 ** 32) * below);
  };
  const hours = wayAt(
    ['counted', 'hours'],
    ['rates', 'both'],
    ['bandBy', 'counted'],
  );
  const begun = Date.UTC(2026, 2, 7, 20);
  let sums = 0;
  for (let k = 0; k < 300; k++) {
    const [count, price] = [dice(10_000_000), dice(1_000_000)].map(
      (one) =>
        `${String(Math.floor(one / 10_000))}.${String(one % 10_000).padStart(4, '0')}`,
    ) as [string, string];
    const comes = centsOf(product(exact(count), exact(price)));
    if (comes !== '0.00') {
      assert.deepEqual(
        amountOf(
          await plan(typed, [kite(typed, 'one', { count, price })]),
          typed,
        ),
        [comes],
        `${count} times ${price}`,
      );
      sums++;
    }
    // Of hours the table says where a row begins, and its edge is exact.
    const ms =
      [9_000_000, 36_000_000, dice(90_000_000) + 60_000][k % 3]! - (k % 2);
    const per = ms < 9_000_000 ? '1.875' : ms < 36_000_000 ? '1.65' : '0.5';
    const made = await plan(hours, [
      kite(hours, 'one', {
        begun_at: new Date(begun).toISOString(),
        ended_at: new Date(begun + ms).toISOString(),
      }),
    ]);
    assert.deepEqual(
      amountOf(made, hours),
      [centsOf(product([BigInt(ms), 3_600_000n], exact(per)))],
      String(ms),
    );
  }
  assert.ok(sums > 280, String(sums));
});

test('a price that never comes out even has twelve places before the one rounding', async () => {
  const n = wayAt(['priced', 'formula'], ['rates', 'none']);
  // Less a tenth, in parts of seven: 1285.714285714286, and no more.
  for (const [count, comes] of [
    ['7', '9000.00'],
    // So often that the last place, which is too much, comes to some cents.
    ['70000000000', '90000000000000.02'],
  ] as const)
    assert.deepEqual(
      amountOf(
        await plan(n, [kite(n, 'one', { price: '10000', parts: '7', count })]),
        n,
      ),
      [comes],
    );
});

test('a number fits by what it says, and a text as it is written', async () => {
  const both = wayAt(['counted', 'typed'], ['rates', 'both']);
  const made = (values: Values) => plan(both, [kite(both, 'one', values)]);
  assert.deepEqual(
    amountOf(await made({ count: '1', grade: '1.0', zone: '1' }), both),
    ['7.50'],
  );
  assert.equal(await refusedFor(made({ zone: '1.0' })), 'rate 2');
  assert.equal(await refusedFor(made({ grade: '3' })), 'rate 1');
});

const line = (more: Partial<Held> = {}): Held => ({
  ...{
    lineId: 'a line',
    paperId: 'the bill',
    company: COMPANY,
    recordId: 'one',
  },
  ...{ revision: '1', digest: '', issued: false },
  ...{ onDraft: true, there: true, asWritten: true, ...more },
});

test('a record is on one bill: what holds it, what gives it back, and what it is marked with', async () => {
  const n = wayAt(['counted', 'typed'], ['priced', 'own']);
  const one = kite(n, 'one');
  const fresh = await plan(n, [one]);
  const { mark } = fresh.lines[0]!;
  assert.deepEqual(
    { ...mark, digest: mark.digest.length },
    {
      supplyKey: JSON.stringify(['$billable', entity(kiteOf(n)), 'one']),
      ...{ company: COMPANY, customer: 'mine', money: 'CAD', revision: '1' },
      ...{ once: true, digest: 64, earned: FULL.flown_on },
      holds: {
        fieldId: id(`derived_state_field.machine.custom_${kiteOf(n)}`),
        states: ['flown', 'seen'].map((stage) =>
          id(`state.custom_${kiteOf(n)}_${stage}`),
        ),
      },
      kept: [
        { key: relation(`${kiteOf(n)}_flier`), value: 'mine' },
        { key: field(`${kiteOf(n)}_currency`), value: 'CAD' },
        { key: '$company', value: COMPANY },
        { key: field(`${kiteOf(n)}_flown_on`), value: FULL.flown_on },
      ],
    },
  );
  const mine = line({ digest: mark.digest });
  const two = kite(n, 'two');
  for (const [what, held, lines, takenOff] of [
    ['as it was written', mine, ['two'], []],
    [
      'another revision',
      { ...mine, revision: '0' },
      ['one', 'two'],
      ['a line'],
    ],
    ['another price since', line({ digest: 'x' }), ['one', 'two'], ['a line']],
    ['typed over', { ...mine, asWritten: false }, ['one', 'two'], ['a line']],
    ['taken off', { ...mine, there: false }, ['one', 'two'], ['a line']],
    ['on another draft', { ...mine, paperId: 'x' }, ['two'], []],
    [
      'issued',
      { ...mine, paperId: 'x', issued: true, onDraft: false },
      ['two'],
      [],
    ],
    [
      'on one that was put away',
      { ...mine, paperId: 'x', onDraft: false },
      ['one', 'two'],
      ['a line'],
    ],
    [
      'off another draft',
      { ...mine, paperId: 'x', there: false },
      ['one', 'two'],
      ['a line'],
    ],
    ['of another company', { ...mine, company: 'there' }, ['one', 'two'], []],
  ] as const) {
    const made = await plan(n, [one, two], [held]);
    assert.deepEqual(
      made.lines.map(({ recordId }) => recordId),
      lines,
      what,
    );
    assert.deepEqual(made.takenOff, takenOff, what);
  }
  assert.equal(await refusedFor(plan(n, [one], [mine])), 'record');
  // What went away takes its line along, and nothing else has to be there.
  const gone = await plan(
    n,
    [kite(n, 'one', { flown_on: '2026-04-01' })],
    [mine],
  );
  assert.deepEqual([gone.lines, gone.takenOff], [[], ['a line']]);
  // One without a price holds all of them up; its own line goes all the same.
  const less = await plan(
    n,
    [kite(n, 'one', { price: undefined }), two],
    [mine],
  );
  assert.deepEqual([less.lines, less.takenOff], [[], ['a line']]);
  assert.deepEqual(less.refused, [
    { recordId: 'one', value: field(`${kiteOf(n)}_price`) },
  ]);
});

test('what stays off a bill, each for its reason; the first and the last day are of it', async () => {
  const n = wayAt(['counted', 'typed'], ['priced', 'own']);
  const all = [
    kite(n, 'archived', {}, { archived: true }),
    kite(n, 'anotherCompany', {}, { company: 'there' }),
    kite(n, 'anotherStage', {}, { stage: 'open' }),
    kite(n, 'noCustomer', { flier: undefined }),
    kite(n, 'anotherCustomer', { flier: 'somebody' }),
    kite(n, 'noDay', { flown_on: undefined }),
    kite(n, 'noMoney', { currency: undefined }),
    kite(n, 'anotherMoney', { currency: 'USD' }),
    kite(n, 'anotherDay', { flown_on: '2026-02-28' }),
    kite(n, 'anotherDay', { flown_on: '2026-04-01' }),
    kite(n, 'comesToNothing', { price: '0.0001', count: '0.1' }),
    kite(n, 'first', { flown_on: DAYS.from }),
    kite(n, 'last', { flown_on: DAYS.until }),
  ];
  const made = await plan(n, all);
  assert.deepEqual(
    made.lines.map(({ recordId }) => recordId),
    ['first', 'last'],
  );
  assert.equal(made.leftOut.length, 11);
  for (const { recordId, why } of made.leftOut) assert.equal(why, recordId);
});

test('so many at once and no more, and the bill is asked before its records', async () => {
  const n = wayAt(['counted', 'typed'], ['priced', 'own']);
  const many = Array.from({ length: DOCGEN_COLLECT_CAP + 1 }, (_, k) =>
    kite(n, `kite ${String(k)}`),
  );
  assert.equal(await refusedFor(plan(n, many)), 'record');
  assert.equal((await plan(n, many.slice(1))).lines.length, DOCGEN_COLLECT_CAP);
  const bill = billOf(n);
  for (const [says, value] of [
    [stageOf(bill, 'open'), 'draft'],
    [{ customer: undefined }, relation(`${bill}_customer`)],
    [{ currency: undefined }, field(`${bill}_currency`)],
    [{ from: undefined }, field(`${bill}_from`)],
    [{ until: undefined }, field(`${bill}_until`)],
    [{ from: '2026-04-01' }, 'days'],
  ] as const)
    assert.equal(await refusedFor(plan(n, many, [], says)), value);
  // One day alone is a day.
  const day = { from: FULL.flown_on, until: FULL.flown_on };
  assert.equal((await plan(n, [many[0]!], [], day)).lines.length, 1);
});

test('a line says what it is, and a line that has to is not written without', async () => {
  const said = async (n: number, values: Values) =>
    (await plan(n, [kite(n, 'one', values)])).lines[0]!.values[
      field(`${billOf(n)}_lines_item`)
    ];
  const either = wayAt(['words', 'ownElseLinked'], ['account', 'ofTheBill']);
  assert.equal(await said(either, { note: ' Two \n words ' }), 'Two words');
  assert.equal(await said(either, { note: undefined }), 'Dear (D-1)');
  const own = wayAt(['words', 'own'], ['account', 'ofTheBill']);
  assert.equal(
    await refusedFor(plan(own, [kite(own, 'one', { note: undefined })])),
    'words',
  );
  const may = wayAt(['words', 'own'], ['account', 'said']);
  assert.equal(await said(may, { note: undefined }), undefined);
});
