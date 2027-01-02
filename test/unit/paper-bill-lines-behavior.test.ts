/**
 * PICK-2: billing the lines of a record, as choices, without a database: what the
 * check finds in the contract, that each button is read as the way it was made
 * for, what is open of a button, the exact sums of a line, of its shares and of
 * what was taken from stock, and which line stands, goes, is written anew, or
 * waits. The rows themselves are held in `paper-bill-lines-equals.test.ts`,
 * `paper-bill-lines-cases.test.ts` and `paper-bill-taken-equals.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BehaviorRefusal,
  checkAct,
  heldBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import {
  billLinesOf,
  billNotDescribed,
  lineBillingOf,
  PAPER_BILL_LINES,
  type HeldPart,
  type LinesBilled,
  type ReadForBilling,
  type TakenPart,
} from '../../packages/canonical-model/src/paper-bill-lines-behavior.js';
import type { FoundRecord } from '../../packages/canonical-model/src/paper-gather-behavior.js';
import {
  CustomizationPatchSchema,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  id,
  relation,
} from '../helpers/config-made-up.js';
import {
  billLinesDesign,
  billOf,
  buttonFor,
  LINE,
  loomOf,
  WAYS,
} from '../helpers/paper-bill-lines-world.js';
import {
  billTakenDesign,
  spoolBillOf,
  spoolOf,
  TAKEN_WAYS,
} from '../helpers/paper-bill-taken-world.js';
import type { Values } from '../helpers/paper-pages-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const COMPANY = 'here';
const wayAt = (says: Readonly<Record<string, string>>) =>
  WAYS.findIndex((way) =>
    Object.entries(says).every(([asked, answer]) => way[asked] === answer),
  ) + 1;
/** Two whose lines are billed whole, by the account that each chooses and on a day
 * of its own, and one in shares with a deposit. */
const WHOLE = wayAt({ billed: 'whole', account: 'chosen' });
const DATED = wayAt({ billed: 'whole', earned: 'ofTheLine' });
const SHARES = wayAt({
  ...{ billed: 'shares', deposit: 'inStep', stages: 'allButOff' },
  ...{ money: 'own' },
});
const design = billLinesDesign([WHOLE, DATED, SHARES]);
const goods = billTakenDesign();
const spoolButton = (n: number): Row =>
  (goods.documentGenerations as Row[]).find(
    ({ sourceEntityId }) => sourceEntityId === entity(spoolOf(n)),
  )!;
const billing = (n: number) => lineBillingOf(design, buttonFor(design, n));

// ------------------------------------------------------- what a person reads

const LINKS = new Set(['buyer', 'yarn', 'ware']);
const found = (
  local: string,
  recordId: string,
  values: Values,
  more: Partial<FoundRecord> = {},
): FoundRecord => ({
  ...{ recordId, company: COMPANY, revision: '1', archived: false },
  values: Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      (LINKS.has(key) ? relation : field)(`${local}_${key}`),
      key === 'kind' && value
        ? id(`option.custom_${local}_kind_${value}`)
        : (value ?? null),
    ]),
  ),
  ...more,
});
const loom = (n: number, values: Values = {}, stage = 'ready'): FoundRecord => {
  const local = loomOf(n);
  const made = found(local, 'the loom', {
    ...{ buyer: 'mine', currency: 'CAD', ticket: 'T-1' },
    ...{ ready_on: '2026-03-09', ...values },
  });
  return {
    ...made,
    values: {
      ...made.values,
      [id(`derived_state_field.machine.custom_${local}`)]: id(
        `state.custom_${local}_${stage}`,
      ),
    },
  };
};
const line = (
  n: number,
  recordId: string,
  values: Values = {},
  more?: Partial<FoundRecord>,
) => found(`${loomOf(n)}_lines`, recordId, { ...LINE, ...values }, more);
const plan = (
  n: number,
  lines: readonly FoundRecord[],
  more: Partial<ReadForBilling> = {},
): Promise<LinesBilled> =>
  billLinesOf(billing(n), {
    ...{ record: loom(n), lines, held: [] },
    taken: () => Promise.reject(new Error('nothing was taken')),
    linked: () => Promise.resolve(found('loom_yarn', 'wool', { name: 'Wool' })),
    customerName: () => Promise.resolve('A  buyer'),
    today: () => Promise.resolve('2026-06-20'),
    ...more,
  });
const upTo = (...all: readonly (readonly [string, string])[]) => ({
  typed: new Map(all),
});
const amountOf = ({ lines }: LinesBilled) =>
  lines.map(
    ({ values }) =>
      Object.entries(values).find(([key]) => key.endsWith('_lines_amount'))![1],
  );
const refusedFor = async (made: Promise<unknown>) => {
  const error = await made.then(
    () => assert.fail('nothing was refused'),
    (one: unknown) => one,
  );
  assert.ok(error instanceof BehaviorRefusal, String(error));
  assert.equal(error.code, SAID);
  return error.value;
};
/** The line as it stands on a draft, just as the plan wrote it. */
const heldAs = (
  { lines }: LinesBilled,
  more: Partial<HeldPart> = {},
  at = 0,
): HeldPart => {
  const { recordId, mark } = lines[at]!;
  const { share, claim, sources } = mark;
  return {
    ...{ lineId: `bill of ${recordId}`, paperId: 'the draft', recordId },
    ...{ company: COMPANY, revision: sources[0]!.revision, issued: false },
    ...{ digest: mark.digest, onDraft: true, there: true, asWritten: true },
    ...{ customer: mark.customer, money: mark.money, kept: mark.kept },
    ...(share && {
      share: {
        share_percent: share.sharePercent!,
        share_agreed_minor: share.shareAgreedMinor!,
        share_minor: share.shareMinor!,
        share_deposit_agreed_minor: share.shareDepositAgreedMinor ?? null,
        share_deposit_minor: share.shareDepositMinor ?? null,
      },
    }),
    ...(claim && {
      taken: {
        recordId: sources[1]!.recordId,
        revision: sources[1]!.revision,
        quantity: claim.quantity!,
      },
    }),
    ...more,
  };
};

// ----------------------------------------------------------------- the tests

test('the check finds the one must that no box marks, and every answer stands in a way', () => {
  // A press with nothing to bill is refused, and no page says so beforehand.
  const { faults } = checkAct(PAPER_BILL_LINES);
  assert.deepEqual(
    faults.map(({ fault, value, smallest }) => [fault, value, smallest]),
    ['whole', 'shares', 'taken'].map((billed) => [
      ...['unmarked must', 'line'],
      { billed, 'the value gone': 'empty' },
    ]),
  );
  const ways = [...WAYS, ...TAKEN_WAYS.map(({ chosen }) => chosen)];
  for (const { id: asked, answers } of PAPER_BILL_LINES.choices)
    for (const answer of answers)
      assert.ok(
        ways.some((way) => way[asked] === answer.id),
        `${asked}: ${answer.id}`,
      );
});

test('each button is read as the way it was made for, and refuses by one code', () => {
  for (const [of, button, chosen] of [
    [design, buttonFor(design, WHOLE), WAYS[WHOLE - 1]!],
    [design, buttonFor(design, DATED), WAYS[DATED - 1]!],
    [design, buttonFor(design, SHARES), WAYS[SHARES - 1]!],
    ...TAKEN_WAYS.map(
      (way, k) => [goods, spoolButton(k + 1), way.chosen] as const,
    ),
  ] as const) {
    assert.equal(billNotDescribed(of, button), null);
    const made = lineBillingOf(of, button);
    assert.deepEqual(made.chosen, chosen);
    for (const { contract } of [made.record, made.line]) {
      const { needs } = heldBehaviors(contract, {});
      assert.ok(needs.every(({ said }) => said.refusal === SAID));
      // What no box marks is a must all the same: no page of a button says so.
      for (const { fault, value } of checkAct(contract).faults) {
        assert.ok(['unmarked must', 'hidden must'].includes(fault), fault);
        assert.ok(needs.some((need) => need.value === value));
      }
    }
  }
});

test('what is open of a button is named, and not described', () => {
  const button = buttonFor(design, WHOLE) as unknown as Row;
  const goal = button.target as Row;
  const beside = (more: Row, of: Row = {}) => ({
    ...button,
    target: { ...goal, ...of, lines: { ...(goal.lines as Row), ...more } },
  });
  const without = (section: string, more: Row) => ({
    ...design,
    [section]: [...((design[section] as Row[] | undefined) ?? []), more],
  });
  const bill = entity(billOf(WHOLE));
  const cases: readonly (readonly [Row, Row, string])[] = [
    [design, beside({ kind: 'time' }), 'clocked time'],
    [design, { ...button, rules: {} }, 'rules of the button'],
    [design, beside({ eachCustomer: true }), 'a customer of each line'],
    [design, beside({ taxCode: { code: 'GST' } }), 'the tax of a line'],
    [
      without('documentTaxes', { openItemEntityId: bill }),
      button,
      'the tax of a line',
    ],
    [
      without('derivedDecimals', {
        fieldId: field(`${billOf(WHOLE)}_lines_amount`),
      }),
      button,
      'a line that works out its own amount',
    ],
    [
      without('documentGenerations', { ...button, operationId: 'another' }),
      button,
      'two buttons that bill one record',
    ],
    [
      design,
      beside({}, { documentEntityId: entity(loomOf(WHOLE)) }),
      'a paper that is no bill',
    ],
    [
      design,
      beside({}, { holdStateIds: [id(`state.custom_${loomOf(WHOLE)}_off`)] }),
      'lines that stay when the work is called off',
    ],
    [design, { ...button, target: { kind: 'create' } }, 'create'],
  ];
  for (const [is, of, says] of cases) {
    assert.equal(billNotDescribed(is, of), says);
    assert.throws(
      () => lineBillingOf(is, of),
      new RegExp(`is not described: ${says}`, 'u'),
    );
  }
});

test('a quantity credit is an open gap for its own taken bill, not another bill', () => {
  // The third taken way bills to the simple-account paper, the first to another.
  // Build both credit designs through the same changes a company saves.
  const invoice = spoolBillOf(3);
  const creditDesign = (quantity: boolean) =>
    designOf(
      openDocument(
        entity('spool_credit'),
        'Spool credit',
        entity('spool_buyer'),
        'SC',
        'credit',
        'receivable',
        'northstar.ledger:role.revenue',
        false,
        {
          invoice: entity(invoice),
          lines: entity(`${invoice}_lines`),
          from: entity('spool_credit_lines'),
          quantity,
          eachAccount: false,
        },
      ).map((patch) =>
        preparePatchForRecording(CustomizationPatchSchema.parse(patch)),
      ),
      goods,
    );
  const withQuantity = creditDesign(true);
  const credit = (withQuantity.openItems as Row[]).find(
    ({ entityId }) => entityId === entity('spool_credit'),
  )!;
  assert.equal(typeof (credit.credits as Row).quantityFieldId, 'string');
  const its = spoolButton(3);
  assert.equal(billNotDescribed(withQuantity, its), 'goods that were credited');
  assert.throws(
    () => lineBillingOf(withQuantity, its),
    /is not described: goods that were credited/u,
  );
  assert.equal(billNotDescribed(withQuantity, spoolButton(1)), null);
  assert.equal(billNotDescribed(creditDesign(false), its), null);
});

test('a whole line is billed at its amount, on its account, with what it is marked with', async () => {
  const made = await plan(WHOLE, [
    line(WHOLE, 'one'),
    line(WHOLE, 'two', { charge: '0.5', kind: 'cloth' }),
    line(WHOLE, 'none', { charge: '0.00', kind: undefined }),
    line(WHOLE, 'empty', { charge: undefined }),
  ]);
  assert.deepEqual(amountOf(made), ['100.01', '0.50']);
  const { accountId } = billing(WHOLE).paper;
  assert.deepEqual(
    made.lines.map(({ values }) => values[accountId!]),
    ['other_income', 'revenue'].map((one) => `northstar.ledger:role.${one}`),
  );
  assert.deepEqual(made.notBilled, [
    { recordId: 'none', why: 'comesToNothing' },
    { recordId: 'empty', why: 'comesToNothing' },
  ]);
  const { mark } = made.lines[0]!;
  const loomy = loomOf(WHOLE);
  assert.deepEqual(
    { ...mark, digest: mark.digest.length, kept: mark.kept.length > 2 },
    {
      supplyKey: JSON.stringify([
        ...[entity(loomy), relation(`${loomy}_lines_parent`)],
        ...[entity(billOf(WHOLE)), 'the loom', 'one'],
      ]),
      ...{ company: COMPANY, customer: 'mine', money: 'CAD' },
      sources: [
        {
          entityId: entity(`${loomy}_lines`),
          ...{ recordId: 'one', revision: '1' },
        },
      ],
      ...{ earned: '2026-06-20', once: true, digest: 64, kept: true },
      ...(mark.holds ? { holds: mark.holds } : {}),
    },
  );
  // What has more places than a cent, or is less than nothing, is no amount.
  for (const charge of ['1.005', '-0.01', 'some'])
    assert.equal(
      await refusedFor(plan(WHOLE, [line(WHOLE, 'one', { charge })])),
      'amount',
      charge,
    );
  assert.equal(
    await refusedFor(plan(WHOLE, [line(WHOLE, 'one', { kind: undefined })])),
    'account',
  );
  // The day is that of the line, and nothing is billed without it.
  const [dated] = (await plan(DATED, [line(DATED, 'one')])).lines;
  assert.equal(dated!.mark.earned, '2026-03-11');
  assert.equal(
    await refusedFor(plan(DATED, [line(DATED, 'one', { made_on: undefined })])),
    field(`${loomOf(DATED)}_lines_made_on`),
  );
  for (const key of ['buyer', 'currency'] as const)
    assert.equal(
      await refusedFor(
        plan(WHOLE, [line(WHOLE, 'one')], {
          record: loom(WHOLE, { [key]: undefined }),
        }),
      ),
      (key === 'buyer' ? relation : field)(`${loomy}_${key}`),
    );
  // One that cannot be billed holds up all of them.
  assert.equal(
    await refusedFor(
      plan(WHOLE, [
        line(WHOLE, 'one'),
        line(WHOLE, 'two', { kind: undefined }),
      ]),
    ),
    'account',
  );
});

test('a line is on one bill: what stands, what is written anew, what goes, and what waits', async () => {
  const one = line(WHOLE, 'one');
  const two = line(WHOLE, 'two');
  const fresh = await plan(WHOLE, [one]);
  const mine = (more: Partial<HeldPart> = {}) => heldAs(fresh, more);
  const gone = ['bill of one'];
  const cases: readonly (readonly [
    string,
    Partial<HeldPart>,
    readonly string[],
    readonly string[],
  ])[] = [
    ['as it was written', {}, ['two'], []],
    ['another revision', { revision: '0' }, ['one', 'two'], gone],
    ['another button since', { digest: 'x' }, ['one', 'two'], gone],
    ['typed over', { asWritten: false }, ['one', 'two'], gone],
    ['taken off', { there: false }, ['one', 'two'], gone],
    ['on a draft that was put away', { onDraft: false }, ['one', 'two'], gone],
    ['issued', { issued: true, onDraft: false }, ['two'], []],
  ];
  for (const [what, more, lines, takenOff] of cases) {
    const made = await plan(WHOLE, [one, two], { held: [mine(more)] });
    assert.deepEqual(
      made.lines.map(({ recordId }) => recordId),
      lines,
      what,
    );
    assert.deepEqual(made.takenOff, takenOff, what);
  }
  assert.equal(
    await refusedFor(plan(WHOLE, [one], { held: [mine()] })),
    'line',
  );
  const issued = await plan(WHOLE, [one, two], {
    held: [mine({ issued: true, onDraft: false })],
  });
  assert.deepEqual(issued.notBilled, [{ recordId: 'one', why: 'billed' }]);
  // Onto the draft that is there, if it is for the same and in the same money.
  const joins = await plan(WHOLE, [one, two], { held: [mine()] });
  assert.deepEqual(joins.paper, { recordId: 'the draft' });
  for (const other of [{ customer: 'theirs' }, { money: 'USD' }]) {
    const made = await plan(WHOLE, [one, two], { held: [mine(other)] });
    assert.ok('values' in made.paper!, JSON.stringify(other));
  }
  // What went away takes its line along.
  const away = await plan(WHOLE, [two], { held: [mine()] });
  assert.deepEqual(away.takenOff, gone);
  // While one line is refused nothing is written: what is out of date waits on
  // its draft, and what is gone goes.
  const bad = line(WHOLE, 'bad', { kind: undefined });
  const held = [
    mine({ revision: '0' }),
    mine({ lineId: 'of one that is gone', recordId: 'gone' }),
  ];
  const waits = await plan(WHOLE, [one, bad], { held });
  assert.deepEqual(
    [waits.lines, waits.takenOff, waits.waits, waits.refused],
    [
      [],
      ['of one that is gone'],
      gone,
      [{ recordId: 'bad', value: 'account' }],
    ],
  );
  assert.equal(
    await refusedFor(
      plan(WHOLE, [one, bad], { held: [mine({ revision: '0' })] }),
    ),
    'account',
  );
  // Called off: its lines go, and no more is billed.
  const off = await plan(WHOLE, [one], {
    ...{ record: loom(WHOLE, {}, 'off'), held: [mine()] },
  });
  assert.deepEqual([off.lines, off.takenOff], [[], gone]);
});

test('shares of a line come to exactly the whole of it, and of its deposit', async () => {
  const one = line(SHARES, 'one');
  const shares: HeldPart[] = [];
  const amounts: string[] = [];
  const deposits: string[] = [];
  for (const [k, part] of ['33.3333', '66.6667', '100'].entries()) {
    const made = await plan(SHARES, [one], {
      ...upTo(['one', part]),
      held: shares,
    });
    amounts.push(...amountOf(made));
    deposits.push(made.lines[0]!.mark.share!.shareDepositMinor!);
    assert.match(made.lines[0]!.mark.supplyKey, /share:\{line\}/u);
    shares.push(
      heldAs(made, {
        ...{ lineId: `part ${String(k)}`, paperId: `bill ${String(k)}` },
        ...{ issued: true, onDraft: false },
      }),
    );
  }
  assert.deepEqual(amounts, ['33.34', '33.33', '33.34']);
  assert.equal(
    deposits.reduce((sum, cents) => sum + Number(cents), 0),
    1_005,
  );
  const [first] = shares;
  const next = (typed: string, more: Partial<ReadForBilling> = {}) =>
    plan(SHARES, [one], { ...upTo(['one', typed]), held: [first!], ...more });
  assert.equal(await refusedFor(next('33.3332')), 'upTo');
  assert.equal(await refusedFor(next('100.0001')), 'upTo');
  assert.equal(await refusedFor(next('0')), 'upTo');
  assert.equal(await refusedFor(next('33.3333')), 'line');
  // The rest goes to whom, and in the money, that it was billed in.
  const local = loomOf(SHARES);
  assert.equal(
    await refusedFor(next('50', { record: loom(SHARES, { buyer: 'x' }) })),
    relation(`${local}_buyer`),
  );
  assert.equal(
    await refusedFor(next('50', { record: loom(SHARES, { currency: 'USD' }) })),
    field(`${local}_currency`),
  );
  const at = (values: Values) =>
    plan(SHARES, [line(SHARES, 'one', values)], {
      ...{ ...upTo(['one', '50']), held: [first!] },
    });
  assert.equal(
    await refusedFor(at({ charge: '20' })),
    field(`${local}_lines_charge`),
  );
  for (const ahead of ['200', '1', '-1'])
    assert.equal(
      await refusedFor(at({ ahead })),
      field(`${local}_lines_ahead`),
      ahead,
    );
  // Nothing typed: a share that is on a draft is billed as it was.
  const half = await plan(SHARES, [one], upTo(['one', '50']));
  const again = await plan(SHARES, [one, line(SHARES, 'two')], {
    held: [heldAs(half, { digest: 'x' })],
  });
  assert.deepEqual(
    [amountOf(again), again.takenOff],
    [['50.01'], ['bill of one']],
  );
  assert.deepEqual(again.notBilled, [{ recordId: 'two', why: 'noShareTyped' }]);
});

// ------------------------------------------------------ what was taken of stock

const spool = (values: Values = {}, more?: Partial<FoundRecord>) =>
  found(
    'spool_1_lines',
    'one',
    {
      ...{ asked: '6', price: '1.23', total: '7.38', kind: 'work' },
      ...{ shade: 'Red', unit: 'ea', ware: 'reel', ...values },
    },
    more,
  );
const part = (more: Partial<TakenPart> = {}): TakenPart => ({
  ...{ entityId: 'slips', recordId: 'slip 1', revision: '3', lineId: 'one' },
  ...{ slip: 'A spool/1', unit: 'ea', ware: 'reel', out: '2.5' },
  ...{ day: '2026-06-02', ...more },
});
const billed = (
  parts: readonly TakenPart[],
  held: readonly HeldPart[] = [],
  lines: readonly FoundRecord[] = [spool()],
  isStocked = true,
) => {
  const record = found('spool_1', 'the spool', {
    ...{ buyer: 'mine', currency: 'CAD', ticket: 'T-1' },
  });
  return billLinesOf(lineBillingOf(goods, spoolButton(1)), {
    record: {
      ...record,
      values: {
        ...record.values,
        [id('derived_state_field.machine.custom_spool_1')]: id(
          'state.custom_spool_1_open',
        ),
      },
    },
    ...{ lines, held, taken: () => Promise.resolve(parts) },
    stock: {
      ware: relation('spool_1_lines_ware'),
      quantity: field('spool_1_lines_asked'),
      unit: field('spool_1_lines_unit'),
      isStocked: () => Promise.resolve(isStocked),
    },
    linked: () => Promise.reject(new Error('it has no words of a link')),
    customerName: () => Promise.reject(new Error('it names no draft')),
    today: () => Promise.reject(new Error('it was taken on a day')),
  });
};
test('what was taken is billed at its price, each slip by itself, a half to the even cent', async () => {
  const made = await billed([
    part(),
    part({ recordId: 'slip 2', out: '3.5', day: '2026-06-03' }),
  ]);
  // 3.075 and 4.305.
  assert.deepEqual(amountOf(made), ['3.08', '4.30']);
  assert.deepEqual(
    made.lines.map(({ mark }) => mark.earned),
    ['2026-06-02', '2026-06-03'],
  );
  assert.deepEqual(made.lines[0]!.mark.claim, {
    ...{ quantityLineId: 'slip 1', originLineId: 'one' },
    ...{ quantity: '2.5', amountMinor: '308' },
  });
  assert.deepEqual(
    JSON.parse(made.lines[0]!.mark.supplyKey),
    [
      ...['$taken', entity('spool_1'), relation('spool_1_lines_parent')],
      ...['the spool', 'one', 'slip 1'],
    ],
    'it is billed once, whatever bill it is on',
  );
  assert.ok(
    Object.values(made.lines[0]!.values).includes('2.5 ea · A spool/1'),
  );
  assert.deepEqual(made.told, []);
  const other = await billed([part()], [], [spool({ total: '7.39' })]);
  assert.deepEqual(other.told, ['one']);
});

test('what came back is not billed, and holds up the rest of its line', async () => {
  const made = await billed([part()]);
  const held = heldAs(made);
  // Of a draft it is less, or goes.
  const some = await billed([part({ out: '1' })], [held]);
  assert.deepEqual(
    [amountOf(some), some.takenOff],
    [['1.23'], ['bill of one']],
  );
  const none = await billed([part({ out: '0' })], [held]);
  assert.deepEqual([none.lines, none.takenOff], [[], ['bill of one']]);
  // Of a bill that is issued nobody takes it off but its void.
  const issued = { ...held, issued: true, onDraft: false };
  const more = part({ recordId: 'slip 2', out: '1' });
  assert.equal(
    await refusedFor(billed([part({ out: '1' }), more], [issued])),
    'line',
  );
  const next = await billed([part(), more], [issued]);
  assert.deepEqual(amountOf(next), ['1.23']);
  assert.equal(await refusedFor(billed([part()], [issued])), 'line');
});

test('a price is that of the ware and the unit that were taken', async () => {
  const beside = spool({ ware: 'bolt' }, { recordId: 'two' });
  const moved = await billed(
    [part(), part({ recordId: 'slip 2', lineId: 'two' })],
    [],
    [spool(), beside],
  );
  assert.deepEqual(amountOf(moved), ['3.08']);
  assert.deepEqual(moved.notBilled, [
    { recordId: 'slip 2', why: 'anotherWare' },
  ]);
  const unit = field('spool_1_lines_unit');
  assert.equal(
    await refusedFor(billed([part()], [], [spool({ unit: 'box' })])),
    unit,
  );
  const unsaid = await billed([part()], [], [spool({ unit: undefined })]);
  assert.deepEqual(amountOf(unsaid), ['3.08']);
  assert.equal(
    await refusedFor(billed([part()], [], [spool({ price: undefined })])),
    field('spool_1_lines_price'),
  );
  const service = await billed(
    [part()],
    [],
    [spool(), spool({}, { recordId: 'two' })],
    false,
  );
  assert.deepEqual(service.notBilled, [
    { recordId: 'two', why: 'notFromStock' },
  ]);
});
