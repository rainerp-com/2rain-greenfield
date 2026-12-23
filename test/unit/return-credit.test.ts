/**
 * RETURN-CREDIT-1: billed goods that came back offer a filled-in credit draft.
 * The arithmetic is checked against figures worked out here by hand; the
 * setting is one more box of "Add to <record type>", there only where part of
 * a slip can come back and a credit note takes back lines of the same invoice.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { decimalUnits } from '../../packages/canonical-model/src/line-stock.js';
import { DOCGEN_CREDIT_SURFACE_READER } from '../../packages/canonical-model/src/document-generation.js';
import {
  loweredCredits,
  returnedCredits,
  type BilledLine,
} from '../../packages/canonical-model/src/return-credit.js';
import { amountCreditSentence } from '../../packages/canonical-model/src/taken-billing-words.js';
import {
  compileInSandbox,
  draftLinkedDocument,
  draftRecordAdditions,
  draftSettlement,
  preparePatchForRecording,
  recordAdditionOffers,
  renderReleaseDiff,
  draftButtonWords,
  wordedButtons,
  RETURN_CREDIT_SENTENCE,
  savedRecordAdditions,
} from '../../packages/customization/src/index.js';
import {
  acknowledgement,
  applyChain,
  base,
  parse,
  serializeRelease,
  tip,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const ns = 'northstar.app:';
const ORDER = `${ns}entity.custom_orders`;
const u = decimalUnits;
const ONE = u('1');

/** One billed line and what credits took of it, in words a person writes. */
const billed = (
  quantity: string,
  cents: number,
  ...credits: readonly (readonly [string | null, number])[]
): BilledLine => ({
  lineId: `line-${quantity}-${String(cents)}`,
  invoiceId: `invoice-${quantity}-${String(cents)}`,
  quantity: u(quantity),
  cents: BigInt(cents),
  credits: credits.map(([q, c]) => ({
    quantity: q === null ? null : u(q),
    cents: BigInt(c),
  })),
});
const worked = (returned: string, lines: readonly BilledLine[], out = '0') => {
  const plan = returnedCredits({ returned: u(returned), out: u(out) }, lines);
  assert.equal(plan.status, 'known');
  return plan as Extract<typeof plan, { status: 'known' }>;
};
const due = (...args: Parameters<typeof worked>) =>
  worked(...args).due.map((d) => [d.quantity / (ONE / 1000n), Number(d.cents)]);

test('the cents of each part, worked out by hand', () => {
  // 7 at 40.00 less 10%: 36.00 each, 252.00 for the line.
  // back | credited before                  | to credit
  //    2 | nothing                          | 2 for  72.00
  //    2 | 36.00 by hand, no quantity       | 2 for  36.00
  //    3 | that, and 2 for 36.00            | 1 for  36.00
  //    3 | 2 for 72.00, 1 for 36.00         | nothing
  //    7 | 3 for 108.00                     | 4 for 144.00
  assert.deepEqual(
    due('3', [billed('7', 25200, ['2', 7200], ['1', 3600])]),
    [],
    'goods credited before were credited a second time',
  );
  assert.deepEqual(due('2', [billed('7', 25200)]), [[2000n, 7200]]);
  assert.deepEqual(due('2', [billed('7', 25200, [null, 3600])]), [
    [2000n, 3600],
  ]);
  assert.deepEqual(due('3', [billed('7', 25200, [null, 3600], ['2', 3600])]), [
    [1000n, 3600],
  ]);
  assert.deepEqual(due('7', [billed('7', 25200, ['3', 10800])]), [
    [4000n, 14400],
  ]);
});

test('three for ten cents: every order of parts adds up to what was billed', () => {
  // 0.10 / 3: the first is 0.03, two are 0.07, all are 0.10.
  assert.deepEqual(due('1', [billed('3', 10)]), [[1000n, 3]]);
  assert.deepEqual(due('2', [billed('3', 10, ['1', 3])]), [[1000n, 4]]);
  assert.deepEqual(due('3', [billed('3', 10, ['1', 3], ['1', 4])]), [
    [1000n, 3],
  ]);
  assert.deepEqual(due('3', [billed('3', 10, ['1', 3])]), [[2000n, 7]]);
});

test('money without a quantity is taken off once and settles no goods', () => {
  // 10.00 given back by hand: 3 back are 108.00 less 10.00.
  assert.deepEqual(
    due('3', [billed('7', 25200, [null, 1000])]),
    [[3000n, 9800]],
    'money credited before was given again',
  );
  // It was taken off then; the next one is credited whole.
  assert.deepEqual(due('4', [billed('7', 25200, [null, 1000], ['3', 9800])]), [
    [1000n, 3600],
  ]);
  // A person lowered 108.00 to 90.00 (a fee kept back): it stays kept back.
  assert.deepEqual(due('3', [billed('7', 25200, ['3', 9000])]), []);
  assert.deepEqual(due('4', [billed('7', 25200, ['3', 9000])]), [
    [1000n, 3600],
  ]);
  // More was given than the goods were worth: never more than is left.
  assert.deepEqual(due('2', [billed('7', 25200, ['1', 5000])]), [
    [1000n, 2200],
  ]);
});

test('several invoices: the newest first, each up to what it billed', () => {
  const newest = billed('2', 5000);
  const older = billed('5', 10000);
  const plan = worked('3', [newest, older]);
  assert.deepEqual(
    plan.due.map((d) => [d.invoiceId, d.quantity / ONE, Number(d.cents)]),
    [
      [newest.invoiceId, 2n, 5000],
      [older.invoiceId, 1n, 2000],
    ],
  );
  assert.equal(plan.unbilled, 0n);
  // 8 back and 7 billed: one was never billed.
  assert.equal(worked('8', [newest, older]).unbilled, ONE);
  assert.deepEqual(worked('1', []), {
    status: 'known',
    due: [],
    credited: 0n,
    unbilled: ONE,
    outAgain: 0n,
    worth: 0n,
    taken: 0n,
    open: 0n,
  });
});

test('goods that were sent again are on the bill they were on', () => {
  // 7 billed. 1 came back and 1 went out again: the customer has all 7.
  const resent = worked('1', [billed('7', 25200)], '7');
  assert.deepEqual(
    [resent.due, resent.outAgain],
    [[], ONE],
    'goods the customer has were credited',
  );
  // Before it goes out again it is credited.
  assert.deepEqual(due('1', [billed('7', 25200)], '6'), [[1000n, 3600]]);
  // 5 billed, 5 back, 5 sent again, 2 of those back: 3 stay with the customer.
  const twice = worked('7', [billed('5', 10000)], '3');
  assert.deepEqual(
    twice.due.map((d) => [d.quantity / ONE, Number(d.cents)]),
    [[2n, 4000]],
  );
  assert.deepEqual([twice.unbilled, twice.outAgain], [2n * ONE, 3n * ONE]);
  // 10 billed whole, 7 shipped, 2 back: the 3 never shipped are no return.
  assert.deepEqual(due('2', [billed('10', 10000)], '5'), [[2000n, 2000]]);
});

test('a line billed by its slip is credited for what came back of that slip', () => {
  const slip = (line: BilledLine, out: string) => ({ ...line, out: u(out) });
  // 3 of slip 2 are the newest bill, all out; 5 of the 7 of slip 1 are out.
  const [newest, first] = [billed('3', 1500), billed('7', 3500)];
  const two = worked('2', [slip(newest, '3'), slip(first, '5')], '8');
  assert.deepEqual(
    two.due.map((d) => [d.invoiceId, d.quantity / ONE, Number(d.cents)]),
    [[first.invoiceId, 2n, 1000]],
    'the bill of another slip was credited',
  );
  // The 2 left again on a slip that is not billed yet: 7 out, 7 billed.
  assert.deepEqual(due('2', [slip(first, '5')], '7'), [[2000n, 1000]]);
  assert.equal(worked('2', [slip(first, '5')], '7').outAgain, 0n);
  // Credited before, also while they were still out: nothing more.
  assert.deepEqual(
    due('2', [slip(billed('7', 3500, ['2', 1000]), '5')], '5'),
    [],
  );
  assert.deepEqual(
    due('0', [slip(billed('7', 3500, ['2', 1000]), '7')], '7'),
    [],
  );
});

test('a line whose billed quantity is not known is left alone', () => {
  assert.deepEqual(
    returnedCredits({ returned: u('1'), out: 0n }, [
      { ...billed('7', 25200), quantity: null },
    ]),
    { status: 'unknown' },
  );
});

test('the way out of a credit without a quantity is one sentence', () => {
  assert.equal(
    amountCreditSentence([{ number: 'CN-1', cents: 1000n }], '2'),
    'CN-1 took back 10.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity.',
  );
  // The whole line given back as money: no credit is proposed any more, and
  // the goods still count as unstated.
  const whole = worked('2', [billed('7', 25200, [null, 25200])]);
  assert.deepEqual(
    whole.due.map((d) => [d.quantity / ONE, Number(d.cents)]),
    [[2n, 0]],
  );
});

/** A line's credits with when they were issued, as the pages read them. */
const dated = (
  line: BilledLine,
  ...credits: readonly (readonly [number, string | null, number])[]
): BilledLine => ({
  ...line,
  credits: credits.map(([at, q, c]) => ({
    quantity: q === null ? null : u(q),
    cents: BigInt(c),
    issued: at === 0 ? '' : String(at).padStart(4, '0'),
  })),
});
const lowered = (...lines: readonly BilledLine[]) =>
  loweredCredits(lines).map((pair) => [
    Number(pair.by.cents),
    pair.lowered.quantity! / ONE,
    Number(pair.cents),
  ]);

test('an amount counts for the line, on whichever invoice it stands', () => {
  const [newest, older] = [billed('5', 10000), billed('5', 10000)];
  const cents = (back: string, ...lines: readonly BilledLine[]) =>
    due(back, lines).map(([, c]) => c);
  // 2 back are 40.00 on the newest; 40.00 was given on the older one.
  assert.deepEqual(
    cents('2', newest, dated(older, [1, null, 4000])),
    [0],
    'an amount on another invoice of the line was given again',
  );
  // 7 back: 100.00 and 40.00. 60.00 on the older: 40.00 there, 20.00 here.
  assert.deepEqual(
    cents('7', newest, dated(older, [1, null, 6000])),
    [8000, 0],
  );
  assert.deepEqual(
    cents('7', dated(newest, [1, null, 6000]), older),
    [4000, 4000],
  );
  // It was taken off on the newest already: the older one gives the rest it
  // has, and the newest makes up for what the older one cannot give.
  // 10 back are 200.00: 40.00 and 20.00 were given, 60.00 and 80.00 are left.
  assert.deepEqual(
    cents('10', dated(newest, [2, '3', 2000]), dated(older, [1, null, 4000])),
    [8000, 6000],
  );
});

test('a credit was lowered only by an amount given before it, and once', () => {
  const line = billed('7', 25200);
  // 36.00 given, then 2 for 36.00: lowered by it. The next one is whole.
  assert.deepEqual(
    lowered(dated(line, [1, null, 3600], [2, '2', 3600], [3, '1', 3600])),
    [[3600, 2n, 3600]],
  );
  // An open draft counts, after everything issued.
  assert.deepEqual(lowered(dated(line, [0, '2', 6200], [1, null, 1000])), [
    [1000, 2n, 1000],
  ]);
  // Given afterwards it lowered nothing: a person kept 36.00 back.
  assert.deepEqual(lowered(dated(line, [1, '2', 3600], [2, null, 3600])), []);
  // Two amounts, the oldest first, each up to what it gave.
  assert.deepEqual(
    lowered(dated(line, [1, null, 1000], [2, null, 5000], [3, '2', 4200])),
    [
      [1000, 2n, 1000],
      [5000, 2n, 2000],
    ],
  );
  // On another invoice of the line as well. A cent of rounding is no credit.
  assert.deepEqual(
    lowered(
      dated(billed('5', 10000), [2, '2', 1000]),
      dated(billed('5', 10000), [1, null, 3000]),
    ),
    [[3000, 2n, 3000]],
  );
  assert.deepEqual(
    lowered(dated(billed('3', 10), [1, null, 1], [2, '1', 2])),
    [],
  );
});

test('random histories: never more than the goods were billed at', () => {
  // A plain model beside it: what the goods that are credited were billed at,
  // counted line by line, and what every credit gave. Seeded, so a red run is
  // the same run again.
  let seed = 254;
  const roll = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const worth = (cents: number, whole: number, part: number) =>
    Math.floor((2 * cents * part + whole) / (2 * whole));
  let [exact, onTwo] = [0, 0];
  for (let round = 0; round < 20000; round += 1) {
    const lines = Array.from({ length: 1 + roll(3) }, () => ({
      whole: 1 + roll(6),
      cents: 1 + roll(9999),
      credits: [] as [number, string | null, number][],
    }));
    const total = lines.reduce((sum, l) => sum + l.whole, 0);
    let back = 0;
    for (let at = 1; at < 12; at += 1) {
      const gave = (l: (typeof lines)[number]) =>
        l.credits.reduce((sum, [, , c]) => sum + c, 0);
      if (roll(4) === 0) {
        const l = lines[roll(lines.length)]!;
        const room = l.cents - gave(l);
        if (room > 0) l.credits.push([at, null, 1 + roll(room)]);
        continue;
      }
      back = Math.min(total, back + 1 + roll(3));
      const read = lines.map((l, i) => ({
        ...dated(billed(String(l.whole), l.cents), ...l.credits),
        lineId: String(i),
      }));
      const plan = worked(String(back), read, String(total - back));
      for (const one of plan.due) {
        const l = lines[Number(one.lineId)]!;
        assert.ok(
          Number(one.cents) <= l.cents - gave(l),
          `round ${String(round)}: an invoice line gave more than it billed`,
        );
        if (one.cents > 0n)
          l.credits.push([at, String(one.quantity / ONE), Number(one.cents)]);
      }
      if (plan.due.length > 1) onTwo += 1;
      // Goods an amount covers whole are on no draft: they count all the same.
      const covered = plan.due.filter((one) => one.cents === 0n);
      const credited = lines.map(
        (l, i) =>
          l.credits.reduce((sum, [, q]) => sum + Number(q ?? 0), 0) +
          covered
            .filter((one) => one.lineId === String(i))
            .reduce((sum, one) => sum + Number(one.quantity / ONE), 0),
      );
      const goods = lines.reduce(
        (sum, l, i) => sum + worth(l.cents, l.whole, credited[i]!),
        0,
      );
      const given = lines.reduce((sum, l) => sum + gave(l), 0);
      // A person may have given more without saying for what; what is
      // proposed never does.
      if (plan.due.some((one) => one.cents > 0n))
        assert.ok(
          given <= goods,
          `round ${String(round)}: ${String(given)} given for goods of ${String(goods)}`,
        );
      if (given === goods) exact += 1;
    }
  }
  assert.ok(exact > 20000 && onTwo > 5000, 'the walk met too few cases');
});

const order = (over: Row = {}) =>
  draftLinkedDocument(
    base(),
    `${ns}entity.location`,
    'Orders',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      stock: 'demandAndTakeWithCost',
      reference: { label: 'Product', target: `${ns}entity.item` },
      headerReference: { label: 'Customer', target: `${ns}entity.party` },
      columns: [{ label: 'Charge', format: 'money' }],
      invoice: { label: 'Bill', prefix: 'CB', amountLabel: 'Charge' },
      partReturns: true,
      ...over,
    },
  );
const authored = (chain: readonly unknown[]): Authored => {
  const result = applyChain(chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? '' : result),
  );
  return (result as { authored: Authored }).authored;
};
const credit = (
  on: Authored,
  role = 'northstar.openitem:credit.invoice_lines',
) =>
  draftSettlement(on, 'Bill credit', {
    target: `${ns}entity.custom_bill`,
    applicationLabel: 'Use bill credit',
    prefix: 'CN',
    creditRole: role as never,
  });

test('the box is there only where part returns and a credit by lines both are', () => {
  const offer = (chain: readonly unknown[]) =>
    recordAdditionOffers(authored(chain), ORDER)?.returnCredit;
  const orders = authored([order()]);
  assert.equal(offer([order()]), undefined, 'offered without a credit note');
  assert.equal(
    offer([order(), credit(orders, 'northstar.ledger:role.revenue')]),
    undefined,
    'offered for a credit that names no invoice line',
  );
  const whole = order({ partReturns: undefined });
  assert.equal(
    offer([whole, credit(authored([whole]))]),
    undefined,
    'offered where only whole slips come back',
  );
  assert.deepEqual(offer([order(), credit(orders)]), { state: 'offered' });
  // BILL-TAKEN-1: billed by what its slips took. The credit has a Quantity of
  // its own, so the box adds no second one.
  const taken = order({
    columns: [
      { label: 'Charge', format: 'money' },
      { label: 'Unit price', format: 'money' },
    ],
    invoice: {
      label: 'Bill',
      prefix: 'CB',
      amountLabel: 'Charge',
      priceLabel: 'Unit price',
    },
  });
  const bySlip = [taken, credit(authored([taken]))];
  assert.deepEqual(offer(bySlip), { state: 'offered' });
  const added = draftRecordAdditions(authored(bySlip), ORDER, {
    returnCredit: true,
  });
  assert.deepEqual(
    (added!.patches as Row[]).map((m) => (m.field as Row | undefined)?.label),
    ['What came back', undefined],
  );
});

test('the box adds a number and a button, is rebuilt whole and said in words', async () => {
  const chain = [order(), credit(authored([order()]))];
  const before = authored(chain);
  const change = draftRecordAdditions(before, ORDER, { returnCredit: true });
  assert.ok(change);
  assert.deepEqual(
    (change.patches as Row[]).map((m) => m.kind),
    ['addField', 'declareDocumentGeneration'],
  );
  const stored = preparePatchForRecording(parse(change));
  assert.deepEqual(savedRecordAdditions(before, stored), {
    target: ORDER,
    boxes: { returnCredit: true },
  });
  const after = authored([...chain, change]);
  assert.deepEqual(recordAdditionOffers(after, ORDER)?.returnCredit, {
    state: 'present',
  });
  assert.equal(
    draftRecordAdditions(after, ORDER, { returnCredit: true }),
    null,
    'the button was added twice',
  );
  const [button] = (after.documentGenerations as Row[]).filter(
    (g) => (g.target as Row).kind === 'credit',
  );
  assert.deepEqual(button?.target, {
    kind: 'credit',
    documentEntityId: `${ns}entity.custom_bill_credit`,
    takeOperationId: `${ns}operation.custom_orders_lines_stock_draft_take`,
    quantityFieldId: `${ns}field.custom_bill_credit_lines_quantity`,
    describeFieldId: `${ns}field.custom_bill_credit_lines_what_came_back`,
  });
  const said = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: before as never,
    to: after as never,
    storage: [],
  }).lines.join('\n');
  assert.ok(
    said.includes(RETURN_CREDIT_SENTENCE),
    'the approver does not read what the button does',
  );
  // INVOICE-WORDS-1: “Bill lines” says what each line is, which takes a later
  // reader of its own; without its words the credit button's reader is seen.
  const [worded] = wordedButtons(before);
  const silent = draftButtonWords([worded!], worded!, null).member;
  const compiled = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: [...chain, silent, change]
      .map(parse)
      .map((patch) => preparePatchForRecording(patch)),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? '' : compiled).slice(
      0,
      1500,
    ),
  );
  assert.match(
    JSON.stringify(compiled),
    new RegExp(
      `"?minimumVersion\\\\*"?:${String(DOCGEN_CREDIT_SURFACE_READER)}`,
      'u',
    ),
    'an older program would accept a release it cannot read',
  );
});
