/**
 * CANCEL-EFFECTS-1, effect 1 (bookings) without PostgreSQL: the compiled
 * fact (`cancels: true` on a marked move only), the runtime's admission of
 * it, the reader rung, the single state writer's refusal (one read, only for
 * a marked move on a record type with booking roles), the Customize states a
 * role may be booked in, and the owner's sentence, which says what a
 * cancelling move does not do yet.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  BOOKING_OWNER_CANCELLED,
  CANCEL_EFFECT_SENTENCES,
  CANCELLING_MOVE_OPERATION_READER,
  customerDecisionBookingRefusal,
  MOVE_BOOKINGS_OPEN,
  bookingSeePermissions,
  cancelledOnlyStates,
  compiledStateField,
  declaresCancellingMoves,
} from '../../packages/canonical-model/src/cancel-effects.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { compileDocuments } from '../../packages/compiler/src/documents.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  bookingStatesSentence,
  bookingStatesTargets,
  draftBookingStates,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftMoveKinds,
  moveKindTargets,
} from '../../packages/customization/src/move-kind.js';
import { bookingRefusal } from '../../packages/runtime/src/refusal-sentences.js';
import { bookingRuleChain } from '../helpers/booking-rule-fixture.js';
import { parse } from '../helpers/line-stock-fixture.js';
import { applied } from '../helpers/booking-states-fixture.js';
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
  cancellingLifecycle,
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

/** A writer client that answers the one blocking read with `open`. */
function client(open: readonly Row[], named = true) {
  const queries: string[] = [];
  const params: unknown[][] = [];
  /** HAS-NOW-1: the finishing record's own question, counted apart. */
  const finishing: unknown[][] = [];
  return {
    queries,
    params,
    finishing,
    client: {
      async query(sql: string, values: unknown[] = []) {
        if (sql.includes('current_user')) return { rows: [{ role: 'login' }] };
        if (sql.includes('record_holds_of')) {
          finishing.push(values);
          return {
            rows: [{ now: { who: [], has: [], waiting: 0, zone: null } }],
          };
        }
        queries.push(sql);
        params.push(values);
        if (sql.includes('booking_move_open'))
          return { rows: [{ blocked: { open, named } }] };
        throw new Error(`unexpected query ${sql}`);
      },
    } as never,
  };
}
const PRINCIPAL = '00000000-0000-4000-8000-0000000000aa';
const view = {
  release: { releaseId: '00000000-0000-4000-8000-0000000000bb' },
  principalId: PRINCIPAL,
  projections: {
    operation: { payload },
    query: { payload: { queries: [] } },
    surface: { payload: {} },
  },
} as unknown as RequestRuntimeView;
const edge = (from: string, to: string) => ({
  entityId: VISIT,
  stateFieldId: STATE_FIELD,
  fromStateId: CANCEL_STATE(from as 'contract'),
  toStateId: CANCEL_STATE(to as 'dropped'),
  recordId: '00000000-0000-4000-8000-000000000001',
  legalEntityId: null,
});

test('the writer refuses a cancelling move while a booking is open, by role and state, to a person who may see bookings', async () => {
  const catalog = parsePinnedOperationCatalog(payload);
  const c = client([
    { slotId: SLOT, entityId: VISIT, state: 'hold' },
    { slotId: SLOT, entityId: VISIT, state: 'inUse' },
  ]);
  await assert.rejects(
    assertRecordStateMove(
      c.client,
      view,
      opOf(catalog, 'drop'),
      edge('contract', 'dropped'),
    ),
    (error: {
      code?: string;
      message?: string;
      details?: Record<string, string>;
    }) => {
      assert.equal(error.code, MOVE_BOOKINGS_OPEN);
      assert.equal(
        error.message,
        'Drop cannot go ahead while this record has open bookings: Equipment (held), Equipment (in use). Cancel or return the bookings first (a booking in use is returned, not cancelled), then Drop again. Nothing was changed.',
      );
      // RESOURCE-ALLOCATION-1's details are kept: one rule, one refusal.
      assert.deepEqual(
        { ...error.details },
        { reason: 'bookingReleaseRequired', slotId: SLOT, slotIds: SLOT },
      );
      return true;
    },
  );
  assert.equal(c.queries.length, 1);
  // One read: the record, the move, the cancelling trigger, the person.
  assert.deepEqual(c.params[0]!.slice(1, 8), [
    VISIT,
    edge('contract', 'dropped').recordId,
    STATE_FIELD,
    CANCEL_STATE('dropped'),
    true,
    PRINCIPAL,
    null,
  ]);
});

test('ruling 7: someone who may not see bookings learns only that an open booking blocks the move', async () => {
  const catalog = parsePinnedOperationCatalog(payload);
  const c = client(
    [{ slotId: SLOT, entityId: VISIT, state: 'confirmed' }],
    false,
  );
  await assert.rejects(
    assertRecordStateMove(
      c.client,
      view,
      opOf(catalog, 'drop'),
      edge('contract', 'dropped'),
    ),
    (error: { code?: string; message?: string }) => {
      assert.equal(error.code, MOVE_BOOKINGS_OPEN);
      assert.equal(
        error.message,
        "Drop cannot go ahead while this record has an open booking. Cancel or return the booking first, or ask someone who can see the record's bookings to do it, then Drop again. Nothing was changed.",
      );
      assert.ok(!error.message!.includes('Equipment'));
      return true;
    },
  );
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
  // And it is asked once what the record still has, about this very record.
  assert.deepEqual(
    c.finishing.map((values) => values.slice(1)),
    [[VISIT, edge('contract', 'dropped').recordId]],
  );
});

test('an unmarked move is never checked, whatever the record has booked', async () => {
  const catalog = parsePinnedOperationCatalog(payload);
  const c = client([{ slotId: SLOT, entityId: VISIT, state: 'confirmed' }]);
  await assertRecordStateMove(
    c.client,
    view,
    opOf(catalog, 'reopen'),
    edge('contract', 'quote'),
  );
  assert.deepEqual(c.queries, []);
});

test('ruling 3: a released role and a cancelling move share the one read and the one refusal', async () => {
  const catalog = structuredClone(payload);
  // The Equipment role limited to Quote/Order/Contract with release.
  for (const op of catalog.operations as Row[]) {
    const b = op.booking as Row | undefined;
    if (b?.slotId !== SLOT || b.operation !== 'hold') continue;
    b.releaseOutsideStates = true;
    op.precondition = {
      kind: 'anyPredicate',
      schemaVersion: 'v6',
      terms: ['quote', 'order', 'contract'].map((s) => ({
        kind: 'fieldComparisonPredicate',
        schemaVersion: 'v6',
        field: {
          kind: 'fieldReference',
          schemaVersion: 'v6',
          targetId: STATE_FIELD,
        },
        operator: 'equals',
        value: {
          kind: 'textValue',
          schemaVersion: 'v6',
          value: CANCEL_STATE(s as 'quote'),
        },
      })),
    };
  }
  const released = {
    ...view,
    projections: { ...view.projections, operation: { payload: catalog } },
  } as unknown as RequestRuntimeView;
  const ops = parsePinnedOperationCatalog(catalog);
  // An unmarked move out of the released states asks the same read, with
  // the cancelling trigger off, and refuses with the same code.
  const c = client([{ slotId: SLOT, entityId: VISIT, state: 'confirmed' }]);
  const unmarked = { ...opOf(ops, 'drop') };
  (unmarked as { effect: Row }).effect = {
    ...(unmarked.effect as unknown as Row),
  };
  delete (unmarked.effect as unknown as Row).cancels;
  await assert.rejects(
    assertRecordStateMove(
      c.client,
      released,
      unmarked,
      edge('contract', 'dropped'),
    ),
    { code: MOVE_BOOKINGS_OPEN },
  );
  assert.equal(c.params[0]![5], false);
  // A move back into the released states is not asked at all.
  const back = client([{ slotId: SLOT, entityId: VISIT, state: 'confirmed' }]);
  await assertRecordStateMove(
    back.client,
    released,
    opOf(ops, 'reopen'),
    edge('contract', 'quote'),
  );
  assert.deepEqual(back.queries, []);
});

test('the runtime reads cancelled-only states and the see-bookings permissions from the pinned catalogs', () => {
  assert.equal(compiledStateField(payload, VISIT), STATE_FIELD);
  assert.deepEqual(
    [...cancelledOnlyStates(payload, VISIT, STATE_FIELD)],
    [CANCEL_STATE('dropped')],
  );
  assert.deepEqual(
    bookingSeePermissions({
      queries: [
        {
          queryId: 'q1',
          lifecycle: 'active',
          sourceEntity: { targetId: VISIT },
          permission: { targetId: 'see.visit' },
          readModel: { binding: 'northstar.booking:protocol.owner_usage_v1' },
        },
        {
          queryId: 'q2',
          lifecycle: 'retired',
          sourceEntity: { targetId: VISIT },
          permission: { targetId: 'old' },
          readModel: { binding: 'northstar.booking:protocol.owner_usage_v1' },
        },
        {
          queryId: 'q3',
          sourceEntity: { targetId: VISIT },
          permission: { targetId: 'read' },
        },
      ],
    }),
    { [VISIT]: ['see.visit'] },
  );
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

test('review M2: an existing limit naming a now cancelled-only state is listed to be taken out, and draft refuses keeping it as apply does', () => {
  const authored = cancellingAuthored();
  const target = bookingStatesTargets(authored).find((t) => t.slotId === SLOT)!;
  // An older limit (written before Drop was marked) that names Dropped.
  const limited = {
    ...target,
    current: [CANCEL_STATE('contract'), CANCEL_STATE('dropped')],
    states: [
      ...target.states,
      { stateId: CANCEL_STATE('dropped'), label: 'Dropped' },
    ],
  };
  assert.throws(
    () =>
      draftBookingStates([limited], {
        kind: 'limitBookingStates',
        bookingStates: {
          action: 'limit',
          slotId: SLOT,
          states: ['Contract', 'Dropped'],
        },
      }),
    {
      message:
        'Dropped is reached only by a move that cancels the Visit, so Equipment cannot be booked there. Untick Dropped and keep the others: Quote, Order, Contract.',
    },
  );
  // Unticked, the draft opens the old limit and sets the new one.
  assert.deepEqual(
    draftBookingStates([limited], {
      kind: 'limitBookingStates',
      bookingStates: { action: 'limit', slotId: SLOT, states: ['Contract'] },
    }).map((p) => p.choices?.states ?? null),
    [null, [CANCEL_STATE('contract')]],
  );
});

test('the owner sentence says what a cancelling move does to bookings and what it does not do yet', () => {
  assert.ok(
    MOVE_KIND_SENTENCES.cancels.includes(CANCEL_EFFECT_SENTENCES.bookings),
  );
  assert.ok(
    MOVE_KIND_SENTENCES.cancels.includes(CANCEL_EFFECT_SENTENCES.notYet),
  );
  // CANCELLED-CHARGES-1: it stops the charges now, and says so.
  assert.ok(
    MOVE_KIND_SENTENCES.cancels.includes(CANCEL_EFFECT_SENTENCES.charges),
  );
  assert.match(CANCEL_EFFECT_SENTENCES.charges, /stop at that moment/u);
  for (const word of [
    'draft invoices',
    'linked move',
    'wait',
    'Reopening',
  ])
    assert.ok(CANCEL_EFFECT_SENTENCES.notYet.includes(word), word);
});

// ---- Review B1 / ruling 4: a customer's decision on a link ----

const PARTY = `${NS}:entity.party`;
const decideBase = (cancels: boolean) => {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  return applied(base, [
    ...bookingRuleChain(base),
    {
      kind: 'addLink',
      entity: VISIT,
      target: PARTY,
      recipientScope: 'tenantShared',
      label: 'Customer',
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: VISIT,
      initial: 'Draft',
      states: ['Draft', 'Awaiting', 'Accepted', 'Declined'].map((label) => ({
        label,
      })),
      transitions: [
        { label: 'Send', from: 'Draft', to: 'Awaiting' },
        { label: 'Accept', from: 'Awaiting', to: 'Accepted' },
        {
          label: 'Decline',
          from: 'Awaiting',
          to: 'Declined',
          ...(cancels ? { cancels: true } : {}),
        },
      ],
    },
    {
      kind: 'addDocumentTemplateRevision',
      schemaVersion: 'northstar.document-template-revision/v1',
      templateId: `${NS}:template.custom_visit`,
      revisionId: `${NS}:revision.custom_visit_1`,
      previousRevisionId: null,
      entityId: VISIT,
      label: 'Visit for decision',
      documentKind: 'workOrder',
      headerQueryId: `${NS}:query.custom_visit_get`,
      identityFieldId: `${NS}:field.custom_visit_name`,
      currencyFieldId: null,
      format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
      },
      layout: [
        { kind: 'heading', text: 'Visit' },
        {
          kind: 'field',
          label: 'Reference',
          fieldId: `${NS}:field.custom_visit_name`,
        },
      ],
      pageNumbers: true,
    },
  ] as unknown as CustomizationPatch[]);
};
/** The decide link as the Customize form drafts it (Accept / Decline). */
const draftDecideLink = (authored: Row) => {
  const offers = customizationTargets(
    normalizeApplicationPackage(authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  );
  const target = offers.customerLinkTargets?.find(
    (t) => t.revisionId === `${NS}:revision.custom_visit_1`,
  );
  assert.ok(target?.moves, 'the visit offers its moves');
  const op = (label: string) =>
    target.moves!.find((m) => m.label === label)!.operationId;
  return draftCustomerLink(offers.customerLinkTargets ?? [], {
    kind: 'declareCustomerLink',
    label: 'Visit decision',
    revisionId: `${NS}:revision.custom_visit_1`,
    contactRelationId: `${NS}:relation.custom_visit_customer`,
    maximumLifetimeHours: 8,
    approveOperationId: op('Accept'),
    declineOperationId: op('Decline'),
  });
};
const decideLink = draftDecideLink(decideBase(false));
const decidePair = (() => {
  const purpose = decideLink.purpose as {
    approveOperationId: string;
    declineOperationId: string;
  };
  return [purpose.approveOperationId, purpose.declineOperationId];
})();
const applyOne = (authored: Row, patch: unknown) =>
  applyCustomizationPatches(authored, [patch as CustomizationPatch]);
const CUSTOMER_CANCELS =
  'A customer decision cannot use Decline: it cancels the record, and this record type has booking roles a customer cannot cancel. Leave Decline unmarked, or let staff make it.';

test('ruling 4: a decide link on a cancelling move is refused in Customize, and compile refuses it on its own clause', () => {
  // Apply: the link names Decline, which cancels; Visit has the Equipment role.
  const marked = applyCustomizationPatches(decideBase(true), [decideLink]);
  assert.equal(marked.status, 'refused');
  assert.ok(JSON.stringify(marked).includes(CUSTOMER_CANCELS));
  // Unmarked, the same link is admitted and compiles.
  const unmarked = applyOne(decideBase(false), decideLink);
  assert.equal(unmarked.status, 'applied', JSON.stringify(unmarked));
  const authored = (unmarked as { authored: Row }).authored;
  const released = compileDocuments(normalizeApplicationPackage(authored));
  assert.ok(released && 'payload' in released, JSON.stringify(released));
  // Compile: the move marked afterwards (any route) is refused by name.
  const v6 = structuredClone(
    normalizeApplicationPackage(authored),
  ) as unknown as Row;
  for (const m of v6.stateMachines as Row[])
    for (const t of m.transitions as Row[])
      if (t.label === 'Decline') t.meaning = 'cancels';
  const refused = compileDocuments(v6 as never);
  assert.deepEqual(refused, {
    subjectId: decideLink.definitionId,
    message: CUSTOMER_CANCELS,
  });
  // The pure rule names the same sentence; no booking role, no refusal.
  assert.equal(
    customerDecisionBookingRefusal(v6, VISIT, decidePair),
    CUSTOMER_CANCELS,
  );
  const unbooked = structuredClone(v6);
  unbooked.operations = (unbooked.operations as Row[]).filter(
    (o) => !o.booking,
  );
  assert.equal(
    customerDecisionBookingRefusal(unbooked, VISIT, decidePair),
    null,
  );
});

test('ruling 4: marking a move a decide link names is refused in the form draft and in apply', () => {
  const linked = (applyOne(decideBase(false), decideLink) as { authored: Row })
    .authored;
  const target = moveKindTargets(linked).find((t) => t.entity === VISIT)!;
  assert.equal(
    target.moves.find((m) => m.label === 'Decline')!.blocked,
    CUSTOMER_CANCELS,
  );
  assert.equal(
    target.moves.find((m) => m.label === 'Send')!.blocked,
    undefined,
  );
  assert.throws(() => draftMoveKinds([target], VISIT, ['Decline']), {
    message: CUSTOMER_CANCELS,
  });
  const result = applyOne(linked, {
    kind: 'extendLifecycle',
    entity: VISIT,
    states: [],
    transitions: [],
    meanings: [{ action: 'Decline', cancels: true }],
  });
  assert.equal(result.status, 'refused');
  assert.ok(JSON.stringify(result).includes(CUSTOMER_CANCELS));
});

test("ruling 4: a decide link out of a released role's states is refused at apply (the limit) and at compile", () => {
  const linked = (applyOne(decideBase(false), decideLink) as { authored: Row })
    .authored;
  const targets = bookingStatesTargets(linked);
  const drafted = draftBookingStates(targets, {
    kind: 'limitBookingStates',
    bookingStates: {
      action: 'limit',
      slotId: SLOT,
      states: ['Draft', 'Awaiting'],
      release: true,
    },
  });
  const result = applyCustomizationPatches(linked, drafted);
  assert.equal(result.status, 'refused');
  const sentence =
    'A customer decision cannot use Accept: it takes the record out of the states Equipment must be given back before leaving, and a customer cannot cancel or return that booking. Let staff make Accept.';
  assert.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result));
  // Compile, the same release written any other way.
  const v6 = structuredClone(
    normalizeApplicationPackage(linked),
  ) as unknown as Row;
  const state = (label: string) =>
    String(
      (
        (v6.stateMachines as Row[]).find(
          (m) => (m.entity as Row).targetId === VISIT,
        )!.states as Row[]
      ).find((s) => s.label === label)!.stateId,
    );
  for (const op of v6.operations as Row[]) {
    const b = op.booking as Row | undefined;
    if (b?.operation !== 'hold' || b.slotId !== SLOT) continue;
    b.releaseOutsideStates = true;
    op.precondition = {
      kind: 'anyPredicate',
      schemaVersion: 'v6',
      terms: ['Draft', 'Awaiting'].map((label) => ({
        kind: 'fieldComparisonPredicate',
        schemaVersion: 'v6',
        field: {
          kind: 'fieldReference',
          schemaVersion: 'v6',
          targetId: STATE_FIELD,
        },
        operator: 'equals',
        value: { kind: 'textValue', schemaVersion: 'v6', value: state(label) },
      })),
    };
  }
  assert.deepEqual(compileDocuments(v6 as never), {
    subjectId: decideLink.definitionId,
    message: sentence,
  });
});

test("ruling 6: marking a move is refused in the form draft and in apply while a role's limit names a state only cancelling would reach", () => {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const unmarked = structuredClone(cancellingLifecycle) as unknown as Row;
  for (const t of unmarked.transitions as Row[]) delete t.cancels;
  let authored = applied(base, [
    ...bookingRuleChain(base),
    unmarked as unknown as CustomizationPatch,
  ]);
  // Equipment may be booked in Contract and Dropped (Drop not yet marked).
  authored = (
    applyCustomizationPatches(
      authored,
      draftBookingStates(bookingStatesTargets(authored), {
        kind: 'limitBookingStates',
        bookingStates: {
          action: 'limit',
          slotId: SLOT,
          states: ['Contract', 'Dropped'],
        },
      }),
    ) as { authored: Row }
  ).authored;
  const sentence =
    "Equipment may be booked while a Visit is Dropped, which only a move that cancels the Visit would then reach. Take Dropped out of Equipment's booking states first, then mark the move.";
  const target = moveKindTargets(authored).find((t) => t.entity === VISIT)!;
  assert.equal(target.moves.find((m) => m.label === 'Drop')!.blocked, sentence);
  assert.throws(() => draftMoveKinds([target], VISIT, ['Drop']), {
    message: sentence,
  });
  const result = applyOne(authored, {
    kind: 'extendLifecycle',
    entity: VISIT,
    states: [],
    transitions: [],
    meanings: [{ action: 'Drop', cancels: true }],
  });
  assert.equal(result.status, 'refused');
  assert.ok(JSON.stringify(result).includes(sentence));
});

/** Visit with Drop unmarked and Equipment limited to Contract and `extra`. */
function limitedVisit(extra: string, voided = false): Row {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const unmarked = structuredClone(cancellingLifecycle) as unknown as Row;
  for (const t of unmarked.transitions as Row[]) delete t.cancels;
  let authored = applied(base, [
    ...bookingRuleChain(base),
    unmarked as unknown as CustomizationPatch,
  ]);
  if (voided)
    authored = (
      applyOne(authored, {
        kind: 'extendLifecycle',
        entity: VISIT,
        states: [{ label: 'Voided' }],
        transitions: [],
      }) as { authored: Row }
    ).authored;
  return (
    applyCustomizationPatches(
      authored,
      draftBookingStates(bookingStatesTargets(authored), {
        kind: 'limitBookingStates',
        bookingStates: {
          action: 'limit',
          slotId: SLOT,
          states: ['Contract', extra],
        },
      }),
    ) as { authored: Row }
  ).authored;
}

test('BATCH-249A I3: marking a move as cancelling with a stock answer in the same change still meets the booking limit', () => {
  const authored = limitedVisit('Dropped');
  const sentence = MOVE_KIND_SENTENCES.limitNamesCancelled(
    'Equipment',
    'Visit',
    'Dropped',
  );
  const result = applyOne(authored, {
    kind: 'extendLifecycle',
    entity: VISIT,
    states: [],
    transitions: [],
    meanings: [{ action: 'Drop', cancels: true }],
    stock: {
      lines: `${NS}:relation.custom_visit_lines`,
      moves: [{ action: 'Drop', does: 'releases' }],
    },
  });
  assert.equal(result.status, 'refused');
  assert.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result));
});

test('BATCH-249A I4: a new cancelling action into a state a booking limit names is refused at apply', () => {
  const authored = limitedVisit('Voided', true);
  const sentence = MOVE_KIND_SENTENCES.limitNamesCancelled(
    'Equipment',
    'Visit',
    'Voided',
  );
  const result = applyOne(authored, {
    kind: 'extendLifecycle',
    entity: VISIT,
    states: [],
    transitions: [
      { label: 'Void', from: 'Contract', to: 'Voided', cancels: true },
    ],
  });
  assert.equal(result.status, 'refused');
  assert.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result));
  // The same action unmarked is applied: the refusal is the booking check.
  const plain = applyOne(authored, {
    kind: 'extendLifecycle',
    entity: VISIT,
    states: [],
    transitions: [{ label: 'Void', from: 'Contract', to: 'Voided' }],
  });
  assert.notEqual(plain.status, 'refused', JSON.stringify(plain));
});

// ---- Review B2 / ruling 5: the sentence reaches the page ----

test('review B2: the page shows the open-booking sentence, escaped, with the code as reference', async () => {
  const { moveRefusalOf } =
    await import('../../apps/web/src/validation-refusal.js');
  const { moveRefusalHtml } =
    await import('../../apps/web/src/component-registry.js');
  const { ModuleRuntimeInterpreterError } =
    await import('../../packages/postgres-provider/src/module-runtime-interpreter.js');
  const sentence =
    'Drop cannot go ahead while this record has an open booking: Equipment (held). Cancel or return the booking first, then Drop again. Nothing was changed.';
  const refusal = moveRefusalOf(
    new ModuleRuntimeInterpreterError(MOVE_BOOKINGS_OPEN, sentence),
  );
  assert.deepEqual(refusal, { code: MOVE_BOOKINGS_OPEN, message: sentence });
  const html = moveRefusalHtml({ refusal: refusal! });
  assert.ok(html.includes(`<p data-move-refusal-sentence>${sentence}</p>`));
  assert.ok(html.includes(`Reference: <code>${MOVE_BOOKINGS_OPEN}</code>`));
});

test("ruling 6: the booking executor's refusal on a cancelled record reads as a sentence", () => {
  assert.equal(
    bookingRefusal(
      BOOKING_OWNER_CANCELLED,
      'hold',
      {
        unit: 'U-7',
        owner: 'Visit',
        role: 'Equipment',
        zone: null,
        pinnedDeadline: null,
        verb: 'Hold',
      },
      Date.now(),
    )?.sentence,
    'This Visit is in a state that only a move cancelling it reaches, so nothing can be held, confirmed or moved on it. Reopen it first; Cancel stays allowed.',
  );
});

/** limitedVisit('Dropped') whose lines take stock, held from Contract. */
function stockedLimitedVisit(): Row {
  const visitLines = `${NS}:entity.custom_visit_lines`;
  const chain = [
    {
      kind: 'addLink',
      entity: VISIT,
      label: 'Take from',
      target: `${NS}:entity.location`,
    },
    {
      kind: 'addLineTable',
      entity: VISIT,
      label: 'Lines',
      fields: [
        { label: 'Description', type: 'text' },
        { label: 'Qty', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: visitLines,
      label: 'Item',
      target: `${NS}:entity.item`,
    },
    {
      kind: 'declareLineStock',
      schemaVersion: 'v6',
      recordType: VISIT,
      lines: `${NS}:relation.custom_visit_lines_parent`,
      item: `${NS}:relation.custom_visit_lines_item`,
      quantity: `${NS}:field.custom_visit_lines_qty`,
      location: { on: 'header', link: `${NS}:relation.custom_visit_take_from` },
      take: { when: 'button', inStates: [`${NS}:state.custom_visit_contract`] },
      hold: {
        on: [`${NS}:operation.custom_visit_action_sign`],
        releaseOn: [
          `${NS}:operation.custom_visit_action_reopen`,
          `${NS}:operation.custom_visit_action_drop`,
        ],
      },
      costing: 'quantityOnly',
    },
  ];
  let authored = limitedVisit('Dropped');
  for (const patch of chain) {
    const result = applyOne(authored, parse(patch));
    assert.equal(result.status, 'applied', JSON.stringify(result));
    authored = (result as { authored: Row }).authored;
  }
  return authored;
}

test('BATCH-249 (249A review N2): on a type whose lines take stock, marking a move as cancelling with a stock answer is still refused by the booking limit', () => {
  const authored = stockedLimitedVisit();
  const sentence = MOVE_KIND_SENTENCES.limitNamesCancelled(
    'Equipment',
    'Visit',
    'Dropped',
  );
  const result = applyOne(
    authored,
    parse({
      kind: 'extendLifecycle',
      entity: VISIT,
      states: [],
      transitions: [],
      meanings: [{ action: 'Drop', cancels: true }],
      stock: {
        lines: `${NS}:relation.custom_visit_lines_parent`,
        moves: [{ action: 'Drop', does: 'releases' }],
      },
    }),
  );
  assert.equal(result.status, 'refused');
  assert.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result));
});
