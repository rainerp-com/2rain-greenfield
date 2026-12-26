/**
 * KIND-COUNT-1: what the setting writes, what the compiler refuses, and that a
 * design without it stays as it was. The first case was red before the packet,
 * in the words of the refusal ("also reserved by quantity through a group").
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { BOOKING_KIND_OPERATION_READER } from '../../packages/canonical-model/src/booking.js';
import { bookingDeclarationProblem } from '../../packages/canonical-model/src/booking.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  draftSlotKind,
  slotKindSentence,
  slotKindTargets,
} from '../../packages/customization/src/index.js';
import { slotKindChangeSentences } from '../../packages/customization/src/booking-slot-kind.js';
import {
  BEFORE_KINDS,
  EXPECTED,
  JIG_SLOT,
  JIG_STEPS,
  KIND_STEPS,
  askByKind,
} from '../helpers/kind-count-steps.js';
import { entity, type Json } from '../helpers/proof-names.js';
import {
  KIND,
  NO_STOCK_STEPS,
  SLOT,
  UNIT,
  kinds,
} from '../helpers/several-units-steps.js';
import {
  normalized,
  threeInOneInitial,
  tryStepsOn,
  type Step,
} from '../helpers/three-in-one-setup.js';

const compose = (steps: readonly Step[]) =>
  tryStepsOn(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json,
    steps,
  );
const accepted = (steps: readonly Step[]) => {
  const made = compose(steps);
  assert.deepEqual(made.failed, []);
  return made.authored;
};
const bookings = (authored: Json, slot: string) =>
  (authored.operations as Json[]).flatMap((o) => {
    const b = o.booking as Json | undefined;
    return o.lifecycle !== 'retired' && b?.slotId === slot
      ? [String(b.operation)]
      : [];
  });

test('a line asks for stock by kind and books it by name', () => {
  const authored = accepted(KIND_STEPS('stop'));
  assert.deepEqual(bookings(authored, `${SLOT}_kind`).sort(), [
    'cancel',
    'changeCount',
    'changeInterval',
    'chooseUnit',
    'confirm',
    'hold',
  ]);
  const start = (authored.operations as Json[]).find(
    (o) =>
      (o.booking as Json | undefined)?.slotId === SLOT &&
      (o.booking as Json).operation === 'start',
  )!;
  assert.ok((start.booking as Json).stock, 'the hand-over still moves stock');
});

test('the same for things that are no stock, in another trade', () => {
  const authored = accepted(JIG_STEPS);
  assert.ok(bookings(authored, `${JIG_SLOT}_kind`).includes('chooseUnit'));
});

test('a design that does not ask by kind keeps its bytes and its reader', () => {
  const needs = (steps: readonly Step[]) =>
    JSON.stringify(threeInOneInitial(steps).compiled).includes(
      `"minimumVersion":${String(BOOKING_KIND_OPERATION_READER)}`,
    );
  assert.ok(!JSON.stringify(accepted(BEFORE_KINDS)).includes('chooseUnit'));
  assert.equal(needs(BEFORE_KINDS), false);
  assert.equal(needs(KIND_STEPS('warn')), true);
  assert.ok(BOOKING_KIND_OPERATION_READER <= OPERATION_READER_MAXIMUM);
});

test('stop or warn is asked, never chosen for the company', () => {
  const [target] = slotKindTargets(accepted(BEFORE_KINDS));
  assert.throws(
    () =>
      draftSlotKind([target!], {
        action: 'askByKind',
        slotId: SLOT,
        kind: entity(KIND),
      } as never),
    // The form's schema and the draft both refuse a choice that is missing.
  );
  const stop = accepted(KIND_STEPS('stop'));
  const [now] = slotKindTargets(stop);
  assert.deepEqual(now!.byKind, {
    kind: entity(KIND),
    kindLabel: 'Kinds',
    short: 'stop',
    countsFrom: EXPECTED,
  });
  assert.match(slotKindSentence(now!), /no longer fits is refused/u);
  const warn = accepted([...KIND_STEPS('stop'), askByKind('warn')]);
  assert.match(
    slotKindChangeSentences(stop, warn).join(' '),
    /made all the same: the page says before the yes how many are free/u,
  );
  assert.deepEqual(slotKindChangeSentences(warn, warn), []);
});

test('taken off again, nothing new is asked for and what was asked is still served', () => {
  const steps = KIND_STEPS('stop');
  const off: Step = {
    name: 'No more by kind',
    draft: (authored) =>
      draftSlotKind(slotKindTargets(authored), {
        action: 'stopByKind',
        slotId: SLOT,
      }),
  };
  const authored = accepted([...steps, off]);
  assert.deepEqual(bookings(authored, `${SLOT}_kind`).sort(), [
    'cancel',
    'changeCount',
    'changeInterval',
    'chooseUnit',
    'confirm',
  ]);
  assert.equal(slotKindTargets(authored)[0]!.byKind, undefined);
  accepted([...steps, off, askByKind('warn')]);
});

test('a kind that keeps its own picks still has no stock', () => {
  const stock = KIND_STEPS('stop').find((s) => !NO_STOCK_STEPS.includes(s))!;
  const { failed } = compose([...NO_STOCK_STEPS, ...kinds, stock]);
  assert.deepEqual(
    failed.map(({ name }) => name),
    [stock.name],
  );
});

test('the compiler refuses a pick that names another role or another day', () => {
  const authored = accepted(KIND_STEPS('stop'));
  const choose = (change: (booking: Json) => void) => {
    const copy = structuredClone(authored);
    const op = (copy.operations as Json[]).find(
      (o) => (o.booking as Json | undefined)?.operation === 'chooseUnit',
    )!;
    change(op.booking as Json);
    return bookingDeclarationProblem(normalized(copy) as never);
  };
  assert.equal(
    choose(() => undefined),
    undefined,
  );
  for (const wrong of [
    (b: Json) => {
      b.names = { ...(b.names as Json), slotId: `${SLOT}_other` };
    },
    (b: Json) => {
      b.memberEntity = entity(UNIT);
    },
    (b: Json) => {
      b.countsFrom = `${SLOT}`;
    },
  ])
    assert.match(String(choose(wrong)), /_kind_choose$/u);
  assert.throws(() =>
    choose((b) => {
      delete b.names;
    }),
  );
});
