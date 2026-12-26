/**
 * EXCHANGE-ASKS-1 without a database: what the form lists, what is stored, the
 * words the owner and the approver read, and what is refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  declaresExchangeAsks,
  EXCHANGE_ASKS_OPERATION_READER,
  exchangeAsksOf,
  exchangesAskProblem,
} from '../../packages/canonical-model/src/exchange-asks.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  draftSlotExchange,
  slotExchangeIds,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  ASKS,
  exchangeStep,
  HIRE,
  PLAIN_STEPS,
  PUMP,
  SLOT,
  SWAP,
  targetsOf,
  TRIP,
  writeDown,
} from '../helpers/exchange-asks-steps.js';
import { entity, field, relation, type Json } from '../helpers/proof-names.js';
import { composeSteps, normalized } from '../helpers/three-in-one-setup.js';

const base = composeSteps(PLAIN_STEPS).authored as Json;
const over = (...more: Parameters<typeof composeSteps>[0]) =>
  composeSteps([...PLAIN_STEPS, ...more]).authored as Json;
const swapOf = (authored: Json) =>
  (authored.operations as Json[]).find(
    (op) => op.operationId === slotExchangeIds(SLOT).operationId,
  )!;
const choose = (asks: Partial<typeof ASKS> | Json, authored = base) =>
  draftSlotExchange(targetsOf(authored), {
    action: 'allowExchange',
    slotId: SLOT,
    ...asks,
  } as Parameters<typeof draftSlotExchange>[1]);

test('off until chosen: an exchange that asks nothing keeps its bytes', () => {
  const plain = over(exchangeStep());
  assert.equal(exchangeAsksOf(swapOf(plain)), null);
  assert.ok(!declaresExchangeAsks(plain));
  assert.ok(!JSON.stringify(choose({})).includes('"asks"'));
  const inputs = JSON.stringify(plain.surfaces);
  assert.match(inputs, /"label":"Note"/u);
});

test('the form lists the links that tell a kind, and the types that link to both', () => {
  const [target] = targetsOf(base);
  assert.ok(target!.sameLinks!.some(({ label }) => label === 'Size'));
  const swap = target!.records!.find(({ id }) => id === entity(SWAP))!;
  assert.deepEqual(swap.bookedLinks.map(({ label }) => label).sort(), [
    'Brought',
    'Fetched',
  ]);
  assert.deepEqual(
    swap.days.map(({ label }) => label),
    ['Day'],
  );
  assert.ok(swap.texts.some(({ label }) => label === 'Why'));
  assert.deepEqual(
    swap.undos.map(({ label }) => label),
    ['Take back'],
  );
  // A trip links to no pump, so no exchange is written down as one.
  assert.ok(!target!.records!.some(({ id }) => id === entity(TRIP)));
});

test('chosen, it is stored on the step, said in words, and an older runtime refuses it', () => {
  const asked = over(exchangeStep(ASKS));
  assert.deepEqual(exchangeAsksOf(swapOf(asked)), {
    sameRelationId: relation(`${PUMP}_size`),
    reason: true,
    record: {
      entityId: entity(SWAP),
      ownerRelationId: writeDown.link,
      backRelationId: writeDown.cameBack,
      outRelationId: writeDown.wentOut,
      header: writeDown.copies,
      dayFieldId: writeDown.day,
      reasonFieldId: writeDown.reason,
      undoOperationId: writeDown.undo,
    },
  });
  const [target] = targetsOf(asked);
  const words = target!.asked!.join(' ');
  assert.match(words, /Only one with the same Size can take its place/u);
  assert.match(words, /A reason must be typed/u);
  assert.match(words, /written down as one Swap record/u);
  assert.match(words, /“Take back” can be pressed, it is pressed/u);
  assert.doesNotMatch(words, /relation\.|custom_/u);
  assert.ok(
    postingOperationReaderFloors(normalized(asked) as never).includes(
      EXCHANGE_ASKS_OPERATION_READER,
    ),
  );
  // The reason is a required input of the button.
  assert.match(
    JSON.stringify(asked.surfaces),
    /"label":"Reason","orderKey":2,"type":"text"[^}]*"required":true|"label":"Reason","required":true/u,
  );
});

test('allowed already: other choices replace the ones before, the same are refused, none takes them off', () => {
  const asked = over(exchangeStep(ASKS));
  assert.throws(() => choose(ASKS, asked), /asks exactly this/u);
  const less = over(exchangeStep(ASKS), exchangeStep({ askReason: true }));
  assert.deepEqual(exchangeAsksOf(swapOf(less)), { reason: true });
  const none = over(exchangeStep(ASKS), exchangeStep());
  assert.equal(exchangeAsksOf(swapOf(none)), null);
  assert.equal(
    JSON.stringify(none.permissions),
    JSON.stringify(over(exchangeStep()).permissions),
    'the right stays the same',
  );
});

test('refused in words: not listed, nothing to fill what is required, two values', () => {
  const down = (change: Json) => () =>
    choose({ writeDown: { ...writeDown, ...change } });
  assert.throws(
    () => choose({ sameLink: relation(`${HIRE}_customer`) }),
    /Choose a listed link/u,
  );
  assert.throws(down({ record: entity(TRIP) }), /listed record type/u);
  assert.throws(down({ copies: [] }), /Choose what is copied into Name/u);
  assert.throws(down({ undo: `${SWAP}` }), /calls the Swap off/u);
  assert.throws(down({ day: field(`${SWAP}_why`) }), /listed date/u);
  const twice = over(
    exchangeStep({
      writeDown: { ...writeDown, wentOut: writeDown.cameBack },
    }),
  );
  assert.match(
    exchangesAskProblem(normalized(twice) as never)!.rule,
    /two values for one field/u,
  );
});

test('the compiler holds the same rule against a design nobody drafted', () => {
  const asked = over(exchangeStep(ASKS));
  const forged = structuredClone(asked);
  const start = (forged.operations as Json[]).find((op) =>
    String(op.operationId).endsWith('_pump_start'),
  )!;
  (start.booking as Json).asks = { reason: true };
  assert.equal(exchangesAskProblem(normalized(asked) as never), null);
  assert.match(
    exchangesAskProblem(normalized(forged) as never)!.rule,
    /^Only the exchange of a booked record/u,
  );
});
