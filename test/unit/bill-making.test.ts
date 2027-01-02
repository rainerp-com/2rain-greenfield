/**
 * PICK-1: billing a record, as choices. What the buttons do today stands as
 * answers that fit together; the one new answer, a bill that has the day on
 * which it is made, is chosen, changed and taken off on a button that is there,
 * and its company, its approver and the assistant read the same words.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PoolClient } from 'pg';

import { checkAct } from '../../packages/canonical-model/src/act-behavior.js';
import {
  chosenBilling,
  datedAtPress,
  MAKE_BILL,
} from '../../packages/canonical-model/src/bill-making.js';
import { documentGenerationsOf } from '../../packages/canonical-model/src/document-generation.js';
import type { DocumentGenerationBillTarget } from '../../packages/canonical-model/src/document-generation-schema.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import {
  DocumentGenerationDrafterInput,
  draftDocumentGenerationFromInput,
} from '../../packages/customization/src/document-generation-draft.js';
import {
  billDayButtons,
  billDaySentence,
  draftBillDay,
} from '../../packages/customization/src/bill-day.js';
import { billPressClock } from '../../packages/postgres-provider/src/bill-day-at-press.js';
import {
  holdsClosedPart,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { entity } from '../helpers/proof-names.js';
import { ORDER, SECTION, TRADES } from '../helpers/ready-lines-fixture.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const every = MAKE_BILL.choices.reduce<Record<string, string>[]>(
  (all, { id, answers }) =>
    all.flatMap((one) => answers.map((a) => ({ ...one, [id]: a.id }))),
  [{}],
);

test('no combination wants what nobody gives, or asks for nothing', () => {
  const { faults, combinations } = checkAct(MAKE_BILL);
  assert.deepEqual(faults, []);
  assert.equal(combinations, every.length);
  // Without its fill the day is a must that nobody is asked for.
  const broken = structuredClone(MAKE_BILL);
  const press = broken.choices
    .find(({ id }) => id === 'day')!
    .answers.find(({ id }) => id === 'press')!;
  delete (press as { fills?: unknown }).fills;
  assert.deepEqual(
    checkAct(broken).faults.map(({ fault, value }) => [fault, value]),
    [['hidden must', 'day']],
  );
});

const made = composeSteps(TRADES);
const patches = made.changes.map(({ patch }) => patch);
const normal = (authored: unknown) =>
  normalizeApplicationPackage(authored) as never;
/** One more change after those, and the one after it. */
const after = (...changes: readonly unknown[]) => {
  const more = changes.map((change) => {
    const parsed = parseCustomizationPatch(change);
    assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return (parsed as unknown as { patch: never }).patch;
  });
  return applyCustomizationPatches(
    made.base,
    [...patches, ...more],
    undefined,
    true,
  );
};
const applied = (...changes: readonly unknown[]) => {
  const done = after(...changes);
  assert.equal(done.status, 'applied', JSON.stringify(done).slice(0, 600));
  return (done as { authored: Record<string, unknown> }).authored;
};
const billOf = (authored: unknown, type: string) =>
  documentGenerationsOf(normal(authored)).find(
    ({ sourceEntityId }) => sourceEntityId === entity(type),
  )!.target as DocumentGenerationBillTarget;
const buttonOf = (authored: unknown, type: string) =>
  billDayButtons(authored).find(({ source }) => source === entity(type))!;
const reads = (from: unknown, to: unknown) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normal(from),
    to: normal(to),
    storage: [],
  }).text;

test('what the buttons say of themselves are answers that go together', () => {
  const impossible = (at: Readonly<Record<string, string>>) =>
    (MAKE_BILL.impossible ?? []).some(({ when }) =>
      Object.entries(when).every(([id, answers]) =>
        (answers as readonly string[]).includes(at[id]!),
      ),
    );
  for (const [type, part] of [
    [ORDER, 'all'],
    [SECTION, 'share'],
  ] as const) {
    const at = chosenBilling(billOf(made.authored, type));
    assert.deepEqual(
      Object.keys(at),
      MAKE_BILL.choices.map(({ id }) => id),
    );
    for (const { id, answers } of MAKE_BILL.choices)
      assert.ok(
        answers.some((one) => one.id === at[id]),
        `${id} ${String(at[id])}`,
      );
    assert.equal(impossible(at as never), false);
    assert.equal(at.part, part);
    assert.equal(at.day, 'asked');
  }
});

test('the day of the press: chosen, and taken off, for one button', () => {
  const order = buttonOf(made.authored, ORDER);
  assert.equal(order.now, 'asked');
  const press = draftBillDay(billDayButtons(made.authored), {
    button: order.button,
    day: 'press',
  });
  const chosen = applied(press);
  assert.equal(datedAtPress(billOf(made.authored, ORDER)), false);
  assert.equal(datedAtPress(billOf(chosen, ORDER)), true);
  assert.equal(datedAtPress(billOf(chosen, SECTION)), false);
  // Nothing else of the button is another one.
  const { dated, ...rest } = billOf(chosen, ORDER);
  assert.equal(dated, 'pressDay');
  assert.deepEqual(rest, billOf(made.authored, ORDER));
  assert.equal(buttonOf(chosen, ORDER).now, 'press');
  assert.throws(
    () =>
      draftBillDay(billDayButtons(chosen), {
        button: order.button,
        day: 'press',
      }),
    /already does that/u,
  );
  assert.throws(
    () =>
      draftBillDay(billDayButtons(chosen), { button: 'none', day: 'press' }),
    /Choose a listed button/u,
  );
  assert.match(JSON.stringify(after(press, press)), /already does that/u);
  const off = draftBillDay(billDayButtons(chosen), {
    button: order.button,
    day: null,
  });
  // Taken off, the company has the design that it had.
  assert.deepEqual(
    applied(press, off).documentGenerations,
    applied().documentGenerations,
  );
});

test('the approver, the assistant and the real sign-in', () => {
  const buttons = billDayButtons(made.authored);
  const { button, label } = buttonOf(made.authored, ORDER);
  const press = draftBillDay(buttons, { button, day: 'press' });
  const chosen = applied(press);
  assert.ok(
    reads(made.authored, chosen).includes(billDaySentence(label, true)),
  );
  assert.ok(
    reads(chosen, made.authored).includes(billDaySentence(label, false)),
  );
  assert.doesNotMatch(reads(chosen, chosen), /the day on which it is made/u);
  // The assistant chooses from what is listed, and drafts what the form does.
  const drafted = (input: unknown) =>
    draftDocumentGenerationFromInput(
      { billDays: buttons } as never,
      input as never,
    );
  const asked = {
    kind: 'declareDocumentGeneration',
    label,
    billDay: { button, day: 'press' },
  };
  // It can only say what its own form has a place for.
  assert.deepEqual(DocumentGenerationDrafterInput.parse(asked), asked);
  assert.deepEqual(drafted(asked), press);
  for (const wrong of [
    { ...asked, billDay: { button, day: '2031-03-04' } },
    { ...asked, billDay: { button: 'none', day: 'press' } },
    { ...asked, billMapping: 'x' },
  ])
    assert.throws(() => drafted(wrong), /only kind, label|listed button/u);
  // It waits for a review of its own, alone and inside a set.
  for (const day of ['press', null]) {
    const one = { ...press, target: { kind: 'dated', button, day } };
    assert.equal(holdsClosedPart(one as never), true);
    assert.equal(
      partWaits({ kind: 'changeSet', patches: [one] }, new Set() as never),
      true,
    );
  }
});

test('the chosen bill clock samples once and asks one company calendar only when needed', async () => {
  const bill = billOf(made.authored, ORDER);
  const calls: unknown[][] = [];
  const client = {
    query: async (_sql: string, values: unknown[]) => {
      calls.push(values);
      return { rows: [{ day: '2026-03-03' }] };
    },
  } as unknown as PoolClient;
  const company = '74000000-0000-4000-8000-000000000001';
  const before = '2026-03-04T03:59:59.999Z';
  const after = '2026-03-04T04:00:00.001Z';
  let samples = 0;
  const now = () => [before, after][Math.min(samples++, 1)]!;
  const asked = billPressClock(client, bill, company, now);
  assert.equal(samples, 0);
  assert.equal(await asked.day(), undefined);
  assert.equal(samples, 1);
  assert.deepEqual(calls, []);
  assert.equal(asked.now(), after);

  samples = 0;
  const chosen = billPressClock(
    client,
    { ...bill, dated: 'pressDay' },
    company,
    now,
  );
  assert.equal(samples, 1);
  assert.deepEqual(
    calls,
    [],
    'an existing draft with a stated earning day need not ask the calendar',
  );
  assert.equal(chosen.now(), before);
  assert.equal(await chosen.day(), '2026-03-03');
  assert.equal(await chosen.day(), '2026-03-03');
  assert.equal(chosen.now(), before);
  assert.equal(samples, 1);
  assert.deepEqual(calls, [[company, before]]);
});
