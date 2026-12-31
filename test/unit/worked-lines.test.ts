/**
 * TIME-PRICE-1, a line of a bill that is worked out from its others: the
 * figures against a slow plain count, what credits give back, and what
 * Customize refuses and says. No database.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { allSettableFields } from '../../packages/canonical-model/src/linked-step.js';
import { billRulesSubmission } from '../../apps/web/src/customize-screen.js';
import {
  workedCents,
  workedCreditDue,
  workedText,
  type WorkedLine,
  type WorkedMade,
} from '../../packages/canonical-model/src/worked-line.js';
import { documentGenerationsOf } from '../../packages/canonical-model/src/document-generation.js';
import {
  billRuleButtons,
  billRulesSentences,
  draftBillRules,
} from '../../packages/customization/src/bill-rules-draft.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { JOB } from '../helpers/proof-jobs.js';
import { field } from '../helpers/proof-names.js';
import { COST } from '../helpers/proof2-repair-stock-steps.js';
import { SHOP, SHOP_RULES } from '../helpers/stage-bills-steps.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import {
  COST_LINES,
  materials,
  van,
  WORKED_SHOP,
} from '../helpers/time-price-line-steps.js';

const HOUR = 3_600_000_000n;
const line = (cents: bigint, micros: bigint | null = null) => ({
  cents,
  micros,
});
/** The same numbers on every run. */
const random = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

test('6 % of 500.00 is 30.00, and 2.50 for each of 8 hours is 20.00', () => {
  const work = [line(30_000n), line(20_000n)];
  const clocked = [line(0n, 5n * HOUR), line(0n, 3n * HOUR)];
  assert.equal(workedCents('percent', '6', work), 3000n);
  assert.equal(workedCents('perHour', '2.5', clocked), 2000n);
  const says = (kind: 'percent' | 'perHour', of: typeof work, value: string) =>
    workedText(
      {
        name: 'Small materials',
        amount: { kind, value: { number: value } },
      } as WorkedLine,
      value,
      of as never,
      80,
    );
  assert.equal(says('percent', work, '6.00'), 'Small materials, 6 % of 500.00');
  assert.equal(
    says('perHour', clocked as never, '2.5'),
    'Small materials, 8 h at 2.50 an hour',
  );
  // Half a cent goes to the even one, once, not for each line.
  assert.equal(workedCents('percent', '5', [line(10n), line(20n)]), 2n);
  assert.equal(workedCents('percent', '5', [line(10n)]), 0n);
  assert.equal(workedCents('percent', '5', [line(-10n)]), 0n);
  assert.equal(workedCents('percent', 'six', [line(10n)]), null);
});

test('against a slow plain count, to the cent', () => {
  const next = random(7);
  const upTo = (n: number) => Math.floor(next() * n);
  for (let k = 0; k < 20_000; k++) {
    const kind = next() < 0.5 ? 'percent' : 'perHour';
    const tenThousandths = 1 + upTo(kind === 'percent' ? 1_000_000 : 3_000_000);
    const value = (tenThousandths / 10_000).toFixed(4);
    const of = Array.from({ length: 1 + upTo(5) }, () =>
      kind === 'percent'
        ? line(BigInt(upTo(900_000) - 60_000))
        : // Whole seconds, as a clock and a line of 0.25 h both give them.
          line(0n, BigInt(upTo(200_000)) * 1_000_000n),
    );
    // In parts of a cent so small that nothing is cut off.
    const parts = kind === 'percent' ? 1_000_000n : 360_000n;
    let sum = 0n;
    for (const one of of)
      sum +=
        (kind === 'percent' ? one.cents : one.micros! / 1_000_000n) *
        BigInt(tenThousandths);
    // The nearest whole cent; of two as near, the even one.
    let cents = 0n;
    if (sum > 0n) {
      const near = sum / parts;
      const away = (c: bigint) =>
        c * parts > sum ? c * parts - sum : sum - c * parts;
      cents = [near, near + 1n].reduce((best, c) =>
        away(c) < away(best) || (away(c) === away(best) && c % 2n === 0n)
          ? c
          : best,
      );
    }
    assert.equal(
      workedCents(kind, value, of),
      cents,
      `${kind} ${value} of ${of.map((o) => `${String(o.cents)}/${String(o.micros)}`).join()}`,
    );
  }
});

test('credited with what it came from: in any order, all parts give back all of it', () => {
  const next = random(11);
  const upTo = (n: number) => Math.floor(next() * n);
  for (let k = 0; k < 4000; k++) {
    const kind = next() < 0.5 ? 'percent' : 'perHour';
    const value = (upTo(900) / 100 + 0.01).toFixed(2);
    const billed = Array.from({ length: 1 + upTo(4) }, (_, n) => ({
      id: String(n),
      cents: BigInt(1 + upTo(50_000)),
      micros: BigInt(1 + upTo(40)) * 900_000_000n,
    }));
    const made: WorkedMade = {
      id: 'm',
      name: 'M',
      kind,
      value,
      of: Object.fromEntries(
        billed.map((b) => [
          b.id,
          String(kind === 'percent' ? b.cents : b.micros),
        ]),
      ),
      cents: String(workedCents(kind, value, billed)),
    };
    const credited = new Map(billed.map((b) => [b.id, 0n]));
    let given = 0n;
    const due = () =>
      workedCreditDue(
        made,
        new Map(
          billed.map((b) => [
            b.id,
            { billed: b.cents, credited: credited.get(b.id)! },
          ]),
        ),
      );
    assert.equal(due(), 0n, 'nothing credited, nothing due');
    const left = () => billed.filter((b) => credited.get(b.id)! < b.cents);
    while (left().length) {
      const one = left()[upTo(left().length)]!;
      const rest = one.cents - credited.get(one.id)!;
      const part = next() < 0.4 ? rest : BigInt(1 + upTo(Number(rest)));
      credited.set(one.id, credited.get(one.id)! + part);
      const now = due();
      assert.ok(now >= given, 'a credit more never makes less of it due');
      given = now;
    }
    assert.equal(given, BigInt(made.cents), 'all credited, all given back');
  }
});

const shop = composeSteps(SHOP).authored as Record<string, unknown>;
const live = composeSteps(WORKED_SHOP).authored as Record<string, unknown>;
const offered = (authored: unknown, label: string) => {
  const buttons = billRuleButtons(authored);
  return { buttons, button: buttons.find((one) => one.label === label)! };
};
const said = (
  label: string,
  lines: readonly WorkedLine[],
  more: object = {},
) => {
  const { buttons, button } = offered(shop, label);
  const parsed = parseCustomizationPatch(
    draftBillRules(buttons, {
      button: button.button,
      rules: { ...more, workedOut: lines },
    }),
  );
  assert.ok(parsed.status === 'parsed');
  const applied = applyCustomizationPatches(
    shop,
    [parsed.patch],
    undefined,
    true,
  );
  return applied.status === 'applied' ? 'applied' : JSON.stringify(applied);
};

test('what a button offers: billed lists, clocked time, numbers and texts', () => {
  const { button } = offered(shop, 'Bill costs');
  const { worked } = button;
  assert.ok(worked);
  assert.equal(worked.time, true);
  assert.ok(worked.lists.some(({ id }) => id === COST_LINES));
  assert.ok(worked.texts.length > 0);
  // The button of clocked time offers this alone.
  const time = offered(shop, 'Bill time').button;
  assert.ok(time.worked);
  assert.deepEqual([time.choices, time.stages, time.costs], [[], [], []]);
});

test('what cannot be worked out is refused in words', () => {
  const { button } = offered(shop, 'Bill costs');
  const text = button.worked!.texts[0]!.id;
  const good = materials(text);
  assert.equal(said('Bill costs', [good], SHOP_RULES), 'applied');
  assert.equal(said('Bill time', [van(text)]), 'applied');
  const costs = good.of[0]! as Extract<
    WorkedLine['of'][number],
    { kind: 'lines' }
  >;
  for (const [lines, words] of [
    [
      [{ ...good, amount: { kind: 'percent', value: { number: '101' } } }],
      /above 0 and up to 100/u,
    ],
    [
      [{ ...good, amount: { kind: 'percent', value: { number: '0' } } }],
      /above 0 and up to 100/u,
    ],
    [
      [{ ...good, amount: { kind: 'perHour', value: { number: '2.5' } } }],
      /which number of .* is its hours/u,
    ],
    [
      [
        {
          ...good,
          of: [{ ...costs, hoursFieldId: field(`${COST}_line_number`) }],
        },
      ],
      /counts no hours/u,
    ],
    [
      [{ ...good, of: [costs, { kind: 'lines', relationId: COST_LINES }] }],
      /Name .* once/u,
    ],
    [[{ ...good, of: [{ kind: 'lines', relationId: good.id }] }], /./u],
    [[good, { ...van(text), name: good.name }], /a name of its own/u],
    [[good, { ...van(text), id: good.id }], /a name of its own/u],
    [[{ ...good, taxCode: { code: 'GST' } }], /is not taxed/u],
    [
      [{ ...good, role: { roleId: 'northstar.ledger:role.revenue' } }],
      /one account for every line/u,
    ],
    [
      [
        {
          ...good,
          amount: { kind: 'percent', value: { fieldId: field(`${JOB}_name`) } },
        },
      ],
      /plain number/u,
    ],
  ] as const) {
    let answer: string;
    try {
      answer = said('Bill costs', lines as never, SHOP_RULES);
    } catch (error) {
      answer = String((error as Error).message);
    }
    assert.notEqual(answer, 'applied', JSON.stringify(lines).slice(0, 200));
    assert.match(answer, words);
  }
  // A button of clocked time marks no lines.
  assert.notEqual(
    said('Bill time', [van(text)], { marks: SHOP_RULES.marks }),
    'applied',
  );
});

test('the approver reads what is counted, and the form for marks keeps it', () => {
  const button = documentGenerationsOf(live as never).find(
    ({ label }) => label === 'Bill costs',
  )!;
  const words = billRulesSentences(live, button).join(' ');
  assert.match(
    words,
    /gets a line “Small materials” that is worked out from its other lines: 6 % of the lines of “[^”]+” whose “Kind” is “Ordinary”/u,
  );
  assert.match(words, /There is none where the Jobs? has a line of/u);
  assert.match(words, /never counted itself/u);
  const buttons = billRuleButtons(live);
  const now = buttons.find((one) => one.label === 'Bill costs')!;
  const kept = billRulesSubmission(buttons, { billRules: now.button });
  assert.deepEqual(kept.rules, { workedOut: now.now!.workedOut });
});

test('no step writes the text that a worked-out line takes its tax code from', () => {
  const text = (fieldId: string) => ({
    fieldId,
    entity: { targetId: 'kiln' },
    fieldType: { kind: 'textFieldType', maximumLength: 40 },
  });
  const settable = (taxCode?: object) =>
    allSettableFields({
      fields: [text('code'), text('note')],
      documentGenerations: [{ rules: { workedOut: [{ taxCode }] } }],
    }).map(({ field }) => field.fieldId);
  assert.deepEqual(settable({ fieldId: 'code' }), ['note']);
  assert.deepEqual(settable(), ['code', 'note']);
});
