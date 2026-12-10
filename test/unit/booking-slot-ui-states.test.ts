/**
 * BOOKING-SLOT-UI slice 3 (docs/design-notes/BOOKING-SLOT-UI.md §3.6, §3.7, §4):
 * `limitBookingStates`, the business's rule for when a booking role may be
 * booked. Unit: the member's apply (C1, C2, C6), the compiler's admission (C3,
 * a limit on Cancel), the reader floor, the screen form and the AI drafter
 * drafting the same member, the preview sentences, the refusal sentence and
 * T5 over the shipped release (C4). The writer's enforcement is in
 * test/postgres/booking-slot-ui-states.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  BOOKING_STATE_LIMIT_OPERATION_READER,
  bookingDeclarationProblem,
  bookingStateLimit,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  applyCustomizationPatches,
  bookingStatesChangeSentences,
  bookingStatesTargets,
  compileInSandbox,
  customizationTargets,
  draftPatchFromRequest,
  serializeRelease,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { DRAFT_CUSTOMIZATION_TOOL } from '../../packages/customization/src/ai-draft.js';
import { bookingRefusal } from '../../packages/runtime/src/refusal-sentences.js';
import { evaluateRegisteredOperationPrecondition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import { holdId } from '../helpers/booking-rule-fixture.js';
import {
  SLOT,
  STATE,
  applied,
  limitTo,
  openAgain,
  statesFixture,
} from '../helpers/booking-states-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const compiled = JSON.parse(
  readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
) as unknown;
const tip = parseCompiledApplication(compiled).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
const f = statesFixture(base);
const limited = applied(base, [...f.chain, f.limit]);
const op = (d: Row, verb: string) =>
  (d.operations as Row[]).find(
    (o) =>
      (o.booking as Row | undefined)?.slotId === SLOT &&
      (o.booking as Row).operation === verb,
  )!;
/** An authored booking operation carries no precondition until a limit is set. */
const limitOf = (precondition: unknown) =>
  precondition === undefined ? null : bookingStateLimit(precondition);
const normalized = (d: Row) =>
  normalizeApplicationPackage(d) as VersionedNormalizedApplicationPackage;

test('limitBookingStates writes the limit on Hold, Confirm and Change hours, never on Cancel', () => {
  for (const verb of ['hold', 'confirm', 'changeInterval'])
    assert.deepEqual(bookingStateLimit(op(limited, verb).precondition), {
      fieldId: `${NS}:derived_state_field.machine.custom_visit`,
      states: [STATE('contract')],
    });
  // C1: Cancel is never limited.
  assert.equal(limitOf(op(limited, 'cancel').precondition), null);
  // The role's own revision never carries the rule (§3.6).
  assert.equal(
    (op(limited, 'hold').booking as Row).slotRevision,
    (op(f.typed, 'hold').booking as Row).slotRevision,
  );
  // Nothing changes until the owner sets a limit: no member, no precondition.
  assert.equal(limitOf(op(f.typed, 'hold').precondition), null);
});

test('after the limit is opened every booking command is open again', () => {
  const [open] = openAgain(limited);
  const reopened = applied(base, [...f.chain, f.limit, open!]);
  for (const verb of ['hold', 'confirm', 'changeInterval', 'cancel'])
    assert.equal(limitOf(op(reopened, verb).precondition), null, verb);
  // Normalized bytes of the reopened release equal those before any limit.
  assert.deepEqual(
    normalized(reopened).operations,
    normalized(f.typed).operations,
  );
});

test('a second limit needs the first opened in the same change; the drafter drafts both', () => {
  const twice = applyCustomizationPatches(base, [
    ...f.chain,
    f.limit,
    limitTo(f.typed, ['Order', 'Contract'])[0]!,
  ]);
  assert.equal(twice.status, 'refused');
  assert.equal(
    (twice as { code: string }).code,
    'CUSTOMIZE_BOOKING_STATES_CONFLICT',
  );
  assert.match(
    (twice as { message: string }).message,
    /already has a booking rule/u,
  );
  const both = limitTo(limited, ['Order', 'Contract']);
  assert.deepEqual(
    both.map((p) => p.choices?.states ?? null),
    [null, [STATE('order'), STATE('contract')]],
  );
  const changed = applied(base, [
    ...f.chain,
    f.limit,
    { kind: 'changeSet', patches: both } as unknown as CustomizationPatch,
  ]);
  assert.deepEqual(
    bookingStateLimit(op(changed, 'hold').precondition)?.states,
    [STATE('order'), STATE('contract')],
  );
});

test('a state the owner does not have, and a role without a lifecycle, are refused in plain words', () => {
  const unknown = {
    ...f.limit,
    choices: { ...f.limit.choices!, states: [`${NS}:state.custom_visit_lost`] },
  };
  unknown.revision = limitTo(f.typed, ['Contract'])[0]!.revision; // a stale revision is refused first
  const stale = applyCustomizationPatches(base, [...f.chain, unknown]);
  assert.equal(stale.status, 'refused');
  assert.throws(
    () => limitTo(f.typed, ['Lost']),
    /Lost is not a state of Visit\. Choose from: Quote, Order, Contract\./u,
  );
  // No lifecycle on the owner: the role is not offered.
  const noLifecycle = applied(base, f.chain.slice(0, -1));
  assert.deepEqual(bookingStatesTargets(noLifecycle), []);
});

test('rule listing a retired state is refused, naming the rule', () => {
  // C3: no member retires a state; a release edited by hand is refused by the
  // compiler's admission, and Customize refuses a state the machine lacks.
  const pkg = normalized(limited);
  assert.equal(bookingDeclarationProblem(pkg), undefined);
  const edited = structuredClone(limited);
  const machine = (edited.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === `${NS}:entity.custom_visit`,
  )!;
  const contract = (machine.states as Row[]).find(
    (s) => s.stateId === STATE('contract'),
  )!;
  contract.stateId = `${NS}:state.custom_visit_signed`;
  for (const t of machine.transitions as Row[])
    for (const key of ['fromState', 'toState'])
      if ((t[key] as Row).targetId === STATE('contract'))
        (t[key] as Row).targetId = contract.stateId;
  // The model refuses a state comparison naming a state the machine lacks
  // before the compiler is reached: the refusal announces itself.
  assert.throws(() => normalized(edited), /CANON_PREDICATE_VALUE_INVALID/u);
  // The admission refuses it too, should a package reach it unnormalized.
  const pkg2 = structuredClone(pkg) as unknown as Row;
  const m2 = (pkg2.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === `${NS}:entity.custom_visit`,
  )!;
  m2.states = (m2.states as Row[]).filter(
    (x) => x.stateId !== STATE('contract'),
  );
  assert.ok(
    ['hold', 'confirm', 'changeInterval'].some(
      (verb) =>
        bookingDeclarationProblem(pkg2 as never) ===
        String(op(limited, verb).operationId),
    ),
  );
});

test('the compiler admits a limit on Hold, Confirm and Change hours only', () => {
  const onCancel = structuredClone(limited);
  op(onCancel, 'cancel').precondition = op(limited, 'hold').precondition;
  assert.equal(
    bookingDeclarationProblem(normalized(onCancel)),
    String(op(limited, 'cancel').operationId),
  );
  const otherField = structuredClone(limited);
  const pre = op(otherField, 'hold').precondition as Row;
  ((pre.terms as Row[])[0]!.field as Row).targetId =
    `${NS}:field.custom_visit_zone`;
  assert.equal(
    bookingDeclarationProblem(normalized(otherField)),
    String(op(limited, 'hold').operationId),
  );
});

test('a limited release needs the booking-precondition reader (floor 3) and compiles', async () => {
  assert.deepEqual(postingOperationReaderFloors(normalized(f.typed)), []);
  assert.deepEqual(postingOperationReaderFloors(normalized(limited)), [
    BOOKING_STATE_LIMIT_OPERATION_READER,
  ]);
  const result = await compileInSandbox({
    acknowledgement,
    base,
    chain: [...f.chain, f.limit],
    tip: serializeRelease(tip),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result).slice(0, 1500),
  );
  const last = (
    result as unknown as { steps: { rendered: { text: string } }[] }
  ).steps.at(-1)!;
  assert.match(
    last.rendered.text,
    /Equipment can be held, confirmed and moved only while a Visit is Contract\. Cancel is always allowed\./u,
  );
  assert.match(last.rendered.text, /Equipment already booked stays booked/u);
});

test('limitBookingStates with a placed Hold popup is refused naming the button', () => {
  const options =
    customizationTargets(normalized(f.typed) as never).popupActions ?? [];
  const option = options.find(
    (o) =>
      o.target.kind === 'operation' &&
      o.target.operationId === holdId &&
      o.label === 'Hold Equipment',
  )!;
  assert.ok(option);
  const button = popupCommand([option], {
    option: popupOptionId(option),
    label: 'Reserve excavator',
    inputs: ['hold_when', 'hold_resource'].map((input) => ({
      binding: `${NS}:input.custom_visit_equipment_${input}`,
      source: 'entry' as const,
    })),
  }) as unknown as CustomizationPatch;
  const refused = applyCustomizationPatches(base, [
    ...f.chain,
    button,
    f.limit,
  ]);
  assert.equal(refused.status, 'refused');
  assert.match(
    (refused as { message: string }).message,
    /The “Reserve excavator” button uses Hold Equipment\. Remove or re-place it after this change\./u,
  );
});

test('the preview says when it can be booked, that Cancel always can, and that a booking made earlier stays', () => {
  assert.deepEqual(bookingStatesChangeSentences(f.typed, limited), [
    'Equipment can be held, confirmed and moved only while a Visit is Contract. Cancel is always allowed.',
    'Equipment already booked stays booked if the Visit moves to another state: it can still be cancelled, and it can be confirmed or moved only while the Visit is Contract.',
  ]);
  const [open] = openAgain(limited);
  assert.deepEqual(
    bookingStatesChangeSentences(
      limited,
      applied(base, [...f.chain, f.limit, open!]),
    ),
    [
      'Equipment can be held, confirmed and moved in every state of a Visit again.',
    ],
  );
});

test('the refused hold names the states in which it may be booked', () => {
  const words = {
    unit: 'U-7',
    owner: 'Visit',
    role: 'Equipment',
    zone: null,
    pinnedDeadline: null,
    verb: 'hold',
  };
  assert.deepEqual(
    bookingRefusal(
      'booking.ownerStateNotAllowed',
      'hold',
      { ...words, states: 'Order or Contract' },
      0,
    ),
    {
      sentence:
        'Equipment can be booked only while this Visit is Order or Contract.',
      returnsToEntry: false,
    },
  );
});

// ---- the screen form and the AI drafter draft the same member ----

function scripted(inputs: readonly unknown[]): DraftingModel {
  let index = 0;
  return {
    modelId: 'scripted',
    next(request) {
      if (choosesKinds(request))
        return Promise.resolve(kindChoice(inputs.slice(index)));
      const input = inputs[index++];
      return Promise.resolve({
        text: '',
        toolCalls: [{ id: 'call-1', input, name: DRAFT_CUSTOMIZATION_TOOL }],
      });
    },
  };
}

test('the screen form and the AI drafter draft the same limitBookingStates member (BS06)', async () => {
  const targets = customizationTargets(normalized(f.typed) as never);
  assert.deepEqual(
    targets.bookingStates?.map((t) => [
      t.slotId,
      t.states.map((s) => s.label),
      t.current,
    ]),
    [[SLOT, ['Quote', 'Order', 'Contract'], null]],
  );
  // "Equipment is booked only once the visit is under contract."
  const fromModel = await draftPatchFromRequest(
    scripted([
      {
        kind: 'limitBookingStates',
        bookingStates: { action: 'limit', slotId: SLOT, states: ['Contract'] },
      },
    ]),
    'Equipment is booked only once the visit is under contract.',
    targets,
  );
  assert.equal(
    fromModel.status,
    'parsed',
    JSON.stringify(fromModel).slice(0, 800),
  );
  const drafted: unknown[] = [];
  const service = {
    draft(patch: unknown) {
      drafted.push(patch);
      return Promise.reject(new Error('stop after the draft'));
    },
    targets: () => Promise.resolve(targets),
  };
  // The form, as rendered on the overview, with Contract ticked.
  const overview = await renderCustomizeScreen(
    {
      ...service,
      status: () => Promise.reject(new Error('no status')),
    } as never,
    'http://local/?customize',
    null,
  ).catch((error: unknown) => ({ html: String(error) }));
  void overview;
  await renderCustomizeScreen(service as never, 'http://local/?customize', {
    action: 'draft',
    kind: 'limitBookingStates',
    slotId: SLOT,
    bookingAction: 'limit',
    [`state:${STATE('contract')}`]: 'on',
  }).catch(() => undefined);
  assert.deepEqual(drafted, [f.limit]);
  assert.deepEqual((fromModel as { patch: unknown }).patch, f.limit);
});

// ---- T5 over the shipped release (C4) ----

test('every Task offered on the shipped release’s record pages before T5 is offered after', () => {
  // T5 evaluates only step 1, only when it runs on the page's own record and
  // reads back the page's type. Over the shipped release every such guard is
  // one the bare command already carried, and evaluates on a record image
  // (never "unsupported", which would withhold the Task); later steps, such as
  // a counter sale's reserve and ship, are never evaluated.
  const app = (
    compiled as { applications: { normalizedDefinitionBytesBase64: string }[] }
  ).applications[0]!;
  const d = JSON.parse(
    Buffer.from(app.normalizedDefinitionBytesBase64, 'base64').toString(),
  ) as Row;
  const queries = new Map(
    (d.queries as Row[]).map((q) => [
      q.queryId,
      String((q.sourceEntity as Row).targetId),
    ]),
  );
  const ops = new Map((d.operations as Row[]).map((o) => [o.operationId, o]));
  const guarded: string[] = [];
  const laterGuarded: string[] = [];
  for (const surface of d.surfaces as Row[]) {
    const composition = surface.composition as Row | undefined;
    if (surface.surfaceRole !== 'record' || !composition) continue;
    const entity = queries.get((surface.dataSource as Row).targetId);
    for (const action of composition.actions as Row[]) {
      const steps = action.steps as Row[];
      const [first, ...rest] = steps;
      if (!first) continue;
      const onRecord = (first.bindings as Row[]).some(
        (b) =>
          (b.path as string[]).join() === 'recordId' &&
          (b.value as Row).source === 'record' &&
          (b.value as Row).field === 'recordId',
      );
      const operation = ops.get((first.operation as Row).targetId)!;
      const pre = operation.precondition as Row;
      if (
        rest.some(
          (s) =>
            (ops.get((s.operation as Row).targetId)!.precondition as Row)
              .kind !== 'booleanPredicate',
        )
      )
        laterGuarded.push(String(action.label));
      if (
        !onRecord ||
        queries.get((operation.readBack as Row).targetId) !== entity ||
        (pre.kind === 'booleanPredicate' && pre.value === true)
      )
        continue;
      guarded.push(String(action.label));
      const comparisons: Row[] = [];
      const walk = (p: Row) => {
        if (p.kind === 'fieldComparisonPredicate') comparisons.push(p);
        for (const t of (p.terms as Row[] | undefined) ?? []) walk(t);
        if (p.term) walk(p.term as Row);
      };
      walk(pre);
      const image = Object.fromEntries(
        comparisons.map((c) => [
          String((c.field as Row).targetId),
          ((c.value as Row).value ?? null) as never,
        ]),
      );
      assert.notEqual(
        evaluateRegisteredOperationPrecondition(pre as never, image).outcome,
        'unsupported',
        String(action.label),
      );
    }
  }
  // A Task whose later steps are guarded but whose first step is not (Ship,
  // Invoice, Bill, Record payment) is never withheld by T5.
  for (const label of ['Ship', 'Invoice', 'Bill', 'Record payment']) {
    assert.ok(laterGuarded.includes(label), label);
    assert.ok(!guarded.includes(label), label);
  }
  // Those T5 does evaluate are guarded by their first step's own record state,
  // as the bare command was (Place order, Post, Void, the counter sale's confirm).
  assert.ok(guarded.includes('Place order'));
});
