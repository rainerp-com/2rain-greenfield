/**
 * CANCEL-EFFECTS-1, effect 1 (bookings) without PostgreSQL: the compiled
 * fact (`cancels: true` on a marked move only), the runtime's admission of
 * it, the reader rung, the single state writer's refusal (one read, only for
 * a marked move on a record type with booking roles), the Customize states a
 * role may be booked in, and the owner's sentence, which says what a
 * cancelling move does not do yet.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CANCEL_EFFECT_SENTENCES,
  CANCELLING_MOVE_OPERATION_READER,
  MOVE_CANCEL_BOOKINGS_OPEN,
  declaresCancellingMoves,
} from '../../packages/canonical-model/src/cancel-effects.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  bookingStatesSentence,
  bookingStatesTargets,
  draftBookingStates,
} from '../../packages/customization/src/index.js';
import { MOVE_KIND_SENTENCES } from '../../packages/customization/src/apply/move-meaning.js';
import { assertRecordStateMove } from '../../packages/postgres-provider/src/record-state-move.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  CANCEL_STATE,
  cancellingAuthored,
  cancellingBookingRelease,
} from '../helpers/cancel-effects-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const VISIT = `${NS}:entity.custom_visit`;
const STATE_FIELD = `${NS}:derived_state_field.machine.custom_visit`;
const SLOT = `${NS}:slot.custom_visit_equipment`;

/** The released operation catalog payload of the fixture. */
function catalogPayload(): Row {
  const app = (
    cancellingBookingRelease() as unknown as {
      applications: { artifacts: { canonicalBytesBase64: string }[] }[];
    }
  ).applications.at(-1)!;
  for (const artifact of app.artifacts) {
    const text = Buffer.from(artifact.canonicalBytesBase64, 'base64').toString(
      'utf8',
    );
    if (text.startsWith('{"kind":"operationCatalogPayload'))
      return JSON.parse(text) as Row;
  }
  throw new Error('no operation catalog');
}
const payload = catalogPayload();
const operations = () => structuredClone(payload.operations as Row[]);
const opOf = (
  catalog: readonly RegisteredOperationDefinition[],
  verb: string,
) =>
  catalog.find(
    (o) => o.operationId === `${NS}:operation.custom_visit_action_${verb}`,
  )!;

test('the compiled move carries cancels only when the owner marked it', () => {
  const catalog = parsePinnedOperationCatalog(payload);
  const drop = opOf(catalog, 'drop');
  const reopen = opOf(catalog, 'reopen');
  assert.equal(drop.effect.kind, 'transitionStateEffect');
  assert.equal((drop.effect as { cancels?: true }).cancels, true);
  // Absent stays absent: an unmarked move keeps its bytes.
  assert.equal(Object.hasOwn(reopen.effect, 'cancels'), false);
});

test('the runtime admits cancels only as the literal true', () => {
  for (const value of [false, 'true', 1]) {
    const ops = operations();
    const drop = ops.find((o) =>
      String(o.operationId).endsWith('custom_visit_action_drop'),
    )!;
    (drop.effect as Row).cancels = value;
    assert.throws(
      () => parsePinnedOperationCatalog({ ...payload, operations: ops }),
      /a cancelling move is malformed/u,
    );
  }
});

test('a release with a cancelling move declares the reader rung; one without does not', () => {
  const marked = cancellingAuthored();
  assert.equal(declaresCancellingMoves(marked), true);
  assert.ok(
    postingOperationReaderFloors(marked).includes(
      CANCELLING_MOVE_OPERATION_READER,
    ),
  );
  const unmarked = structuredClone(marked);
  for (const m of unmarked.stateMachines as Row[])
    for (const t of m.transitions as Row[]) delete t.meaning;
  assert.equal(declaresCancellingMoves(unmarked), false);
  assert.equal(
    postingOperationReaderFloors(unmarked).includes(
      CANCELLING_MOVE_OPERATION_READER,
    ),
    false,
  );
});

/** A writer client that answers the open-bookings read with `open`. */
function client(open: readonly Row[]) {
  const queries: string[] = [];
  return {
    queries,
    client: {
      async query(sql: string) {
        queries.push(sql);
        if (sql.includes('booking_owner_open')) return { rows: [{ open }] };
        throw new Error(`unexpected query ${sql}`);
      },
    } as never,
  };
}
const view = {
  projections: { operation: { payload } },
} as unknown as RequestRuntimeView;
const edge = (from: string, to: string) => ({
  entityId: VISIT,
  stateFieldId: STATE_FIELD,
  fromStateId: CANCEL_STATE(from as 'contract'),
  toStateId: CANCEL_STATE(to as 'dropped'),
  recordId: '00000000-0000-4000-8000-000000000001',
  legalEntityId: null,
});

test('the writer refuses a cancelling move while a booking is open, by role and state', async () => {
  const catalog = parsePinnedOperationCatalog(payload);
  const c = client([
    { slotId: SLOT, state: 'hold' },
    { slotId: SLOT, state: 'inUse' },
  ]);
  await assert.rejects(
    assertRecordStateMove(
      c.client,
      view,
      opOf(catalog, 'drop'),
      edge('contract', 'dropped'),
    ),
    (error: { code?: string; message?: string }) => {
      assert.equal(error.code, MOVE_CANCEL_BOOKINGS_OPEN);
      assert.equal(
        error.message,
        'Drop cancels this record, but it still has open bookings: Equipment (held), Equipment (in use). Cancel each booking on the record first (a booking in use is returned, not cancelled), then Drop again. Nothing was changed.',
      );
      return true;
    },
  );
  assert.equal(c.queries.length, 1);
});

test('the writer lets a cancelling move with no open booking through', async () => {
  const catalog = parsePinnedOperationCatalog(payload);
  const c = client([]);
  await assertRecordStateMove(
    c.client,
    view,
    opOf(catalog, 'drop'),
    edge('contract', 'dropped'),
  );
  assert.equal(c.queries.length, 1);
});

test('an unmarked move is never checked, whatever the record has booked', async () => {
  const catalog = parsePinnedOperationCatalog(payload);
  const c = client([{ slotId: SLOT, state: 'confirmed' }]);
  await assertRecordStateMove(
    c.client,
    view,
    opOf(catalog, 'reopen'),
    edge('contract', 'quote'),
  );
  assert.deepEqual(c.queries, []);
});

test('a state reached only by cancelling is not offered to book in, and is refused by name', () => {
  const authored = cancellingAuthored();
  const target = bookingStatesTargets(authored).find((t) => t.slotId === SLOT)!;
  assert.deepEqual(
    target.states.map((s) => s.label),
    ['Quote', 'Order', 'Contract'],
  );
  assert.deepEqual(target.cancelledOnly, ['Dropped']);
  assert.equal(
    bookingStatesSentence(target),
    'Equipment can be booked in every state of a Visit, even Dropped, which only a cancelling move reaches. Choose the states in which it may be held, confirmed and moved; Cancel is always allowed.',
  );
  assert.throws(
    () =>
      draftBookingStates(bookingStatesTargets(authored), {
        kind: 'limitBookingStates',
        bookingStates: {
          action: 'limit',
          slotId: SLOT,
          states: ['Contract', 'Dropped'],
        },
      }),
    {
      message:
        'Dropped is reached only by a move that cancels the Visit, so Equipment cannot be booked there. Choose from: Quote, Order, Contract.',
    },
  );
});

test('the owner sentence says what a cancelling move does to bookings and what it does not do yet', () => {
  assert.ok(
    MOVE_KIND_SENTENCES.cancels.includes(CANCEL_EFFECT_SENTENCES.bookings),
  );
  assert.ok(
    MOVE_KIND_SENTENCES.cancels.includes(CANCEL_EFFECT_SENTENCES.notYet),
  );
  for (const word of [
    'billing cycles',
    'draft invoices',
    'linked move',
    'wait',
    'Reopening',
  ])
    assert.ok(CANCEL_EFFECT_SENTENCES.notYet.includes(word), word);
});
