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
  canonicalize,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  applyCustomizationPatches,
  bookingStatesChangeSentences,
  bookingStatesPrecondition,
  bookingStatesRevision,
  bookingStatesSentence,
  bookingStatesTargets,
  draftBookingStates,
  compileInSandbox,
  customizationTargets,
  draftPatchFromRequest,
  draftResourceRowsRevision,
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
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  PROJECTION_FAMILY_IDS,
  type ProjectionFamilyId,
} from '../../packages/compiler/src/protocol.js';
import {
  compilerInput,
  mustCompile,
  projectionPayload,
} from '../compiler/helpers.js';
import { firstStepGuardHolds } from '../../apps/web/src/surface-composition.js';
import type { CompiledSurfaceDefinition } from '../../apps/web/src/surface-contract.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import { holdId, visitId } from '../helpers/booking-rule-fixture.js';
import {
  TECH_SLOT,
  TRUCK_SLOT,
  applied as applySet,
  declare,
  setFixture,
} from '../helpers/booking-set-fixture.js';
import { DELIVERY } from '../helpers/resource-rows-fixture.js';
import {
  SLOT,
  STATE,
  applied,
  classHold,
  classPoolLimited,
  classPoolTyped,
  lifecycle,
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

test('the drafter refuses a state the owner does not have; a role without a lifecycle is not offered', () => {
  assert.throws(
    () => limitTo(f.typed, ['Lost']),
    /Lost is not a state of Visit\. Choose from: Quote, Order, Contract\./u,
  );
  // No lifecycle on the owner: the role is not offered.
  const noLifecycle = applied(base, f.chain.slice(0, -1));
  assert.deepEqual(bookingStatesTargets(noLifecycle), []);
});

test('each refusal of the member is reached with a fresh revision and says its own reason', () => {
  // A member with the revision of its own choices, so the revision check
  // passes and each cause is the one refusing.
  const member = (
    states: readonly string[],
    stateField = f.limit.choices!.stateField,
  ) => {
    const choices = { stateField, states: [...states] };
    return {
      kind: 'limitBookingStates',
      slotId: SLOT,
      revision: bookingStatesRevision(SLOT, choices),
      choices,
    } as unknown as CustomizationPatch;
  };
  const refusedWith = (from: Row, chain: readonly CustomizationPatch[]) => {
    const result = applyCustomizationPatches(from, chain);
    assert.equal(
      result.status,
      'refused',
      JSON.stringify(result).slice(0, 300),
    );
    const { code, message } = result as { code: string; message: string };
    assert.equal(code, 'CUSTOMIZE_BOOKING_STATES_CONFLICT');
    return message;
  };
  // 1. The owner has no lifecycle.
  assert.equal(
    refusedWith(base, [...f.chain.slice(0, -1), member([STATE('contract')])]),
    `Visit needs one set of states before booking can be limited to some of them. (${NS}:entity.custom_visit)`,
  );
  // 2. Another field than the owner's state.
  assert.equal(
    refusedWith(base, [
      ...f.chain,
      member([STATE('contract')], `${NS}:field.custom_visit_zone`),
    ]),
    `The booking rule must use the states of Visit; draft it again. (${NS}:field.custom_visit_zone)`,
  );
  // 3. A state the lifecycle does not have: a plain sentence, no ID.
  assert.equal(
    refusedWith(base, [...f.chain, member([`${NS}:state.custom_visit_lost`])]),
    'The Equipment booking rule lists a state the Visit lifecycle does not have. Choose from its states.',
  );
  // 4. The commands already carry a condition no member wrote.
  const taken = structuredClone(f.typed);
  op(taken, 'hold').precondition = bookingStatesPrecondition({
    stateField: f.limit.choices!.stateField,
    states: [STATE('order')],
  });
  assert.equal(
    refusedWith(taken, [member([STATE('contract')])]),
    `Equipment's booking commands already carry a condition this change did not write. (${holdId})`,
  );
});

test('rule listing a retired state is refused, naming the rule', () => {
  // C3: no member retires a state; a release edited by hand is refused by
  // Customize in plain words (never CANON_PREDICATE_VALUE_INVALID and a bare
  // ID), and by the compiler's admission.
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
  const next = applyCustomizationPatches(edited, [
    {
      kind: 'addField',
      entity: visitId,
      field: { label: 'Notes', type: 'text' },
    } as unknown as CustomizationPatch,
  ]);
  assert.equal(next.status, 'refused');
  assert.equal(
    (next as { code: string }).code,
    'CUSTOMIZE_BOOKING_STATES_CONFLICT',
  );
  assert.equal(
    (next as { message: string }).message,
    'The Equipment booking rule lists a state the Visit lifecycle no longer has. Change the rule first.',
  );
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

test('class and pool roles are offered, limited and admitted like a unit role', () => {
  // Fix round 1: a class reservation or a pool Hold on a Quote order is a
  // booking at quote too; the writer refuses it (0138), so the compiler, the
  // form and the drafter offer the limit on every commitment role.
  const typed = classPoolTyped(base);
  const CLASS_SLOT = String((classHold(typed).booking as Row).slotId);
  const targets = bookingStatesTargets(typed);
  assert.deepEqual(
    targets.map((t) => [t.slotId, t.roleLabel, t.ownerLabel, t.moved]),
    [
      [SLOT, 'Equipment', 'Visit', true],
      [CLASS_SLOT, 'Equipment type', 'Visit', true],
    ].sort((a, b) => `Visit ${a[1]}`.localeCompare(`Visit ${b[1]}`)),
  );
  const { authored, limits } = classPoolLimited(typed);
  assert.equal(limits.length, 2);
  const limitedOps = (authored.operations as Row[]).filter((o) => {
    const b = o.booking as Row | undefined;
    return (
      b?.bindingVersion === 'booking.commitment/v1' &&
      ['hold', 'confirm', 'changeInterval'].includes(String(b.operation))
    );
  });
  // Unit, pool and class: every Hold, Confirm and Change hours carries the limit.
  assert.deepEqual(
    [...new Set(limitedOps.map((o) => (o.booking as Row).kind))].sort(),
    ['class', 'pool', 'unit'],
  );
  for (const o of limitedOps)
    assert.deepEqual(
      bookingStateLimit(o.precondition)?.states,
      [STATE('contract')],
      String(o.operationId),
    );
  assert.equal(bookingDeclarationProblem(normalized(authored)), undefined);
  // The drafter drafts the class limit through the same function as the form.
  const drafted = draftBookingStates(targets, {
    kind: 'limitBookingStates',
    bookingStates: {
      action: 'limit',
      slotId: CLASS_SLOT,
      states: ['Contract'],
    },
  });
  assert.deepEqual(drafted, [limits.find((l) => l.slotId === CLASS_SLOT)]);
  assert.match(
    bookingStatesChangeSentences(typed, authored).join(' '),
    /Equipment type can be held, confirmed and moved only while a Visit is Contract\./u,
  );
});

test('the form sentence says moved when the role has Change hours, as the preview does', () => {
  const [open] = bookingStatesTargets(f.typed);
  assert.equal(open!.moved, true);
  assert.equal(
    bookingStatesSentence(open!),
    'Equipment can be booked in every state of a Visit. Choose the states in which it may be held, confirmed and moved; Cancel is always allowed.',
  );
  const [now] = bookingStatesTargets(
    applied(base, [...f.chain, limitTo(f.typed, ['Order', 'Contract'])[0]!]),
  );
  assert.equal(
    bookingStatesSentence(now!),
    'Equipment can be held, confirmed and moved only while a Visit is Order or Contract. Cancel is always allowed.',
  );
  // A role without Change hours reads "held and confirmed".
  assert.equal(
    bookingStatesSentence({ ...now!, moved: false }),
    'Equipment can be held and confirmed only while a Visit is Order or Contract. Cancel is always allowed.',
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
      // T5 itself: on an image carrying the compared fields it answers as
      // the bare command's own guard does; on an image that does not carry
      // them (unevaluable) the Task stays offered (fail open).
      const compiledAction = shippedAction(
        String(surface.surfaceId),
        String(action.actionId),
      );
      const t5 = (values: Row) =>
        firstStepGuardHolds(
          shipped.view,
          compiledAction.surface,
          { recordId: 'r', values } as never,
          compiledAction.action,
          entity,
        );
      assert.equal(
        t5(image),
        evaluateRegisteredOperationPrecondition(pre as never, image).outcome !==
          'refused',
        String(action.label),
      );
      assert.equal(t5({}), true, `${String(action.label)} withheld unread`);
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

/** A compiled release's surfaces and the projections T5 reads. */
function pinned(definition: Row) {
  const compiled = mustCompile(
    compilerInput(
      new TextEncoder().encode(
        canonicalize(normalizeApplicationPackage(definition)),
      ),
    ),
  );
  const references = compiled.bundle.releaseManifest.projections;
  const projection = (familyId: ProjectionFamilyId) => ({
    ...references.find((reference) => reference.familyId === familyId),
    payload: projectionPayload(compiled, familyId),
  });
  return {
    view: {
      projections: {
        operation: projection(PROJECTION_FAMILY_IDS.operationCatalog),
        query: projection(PROJECTION_FAMILY_IDS.queryCatalog),
        surface: projection(PROJECTION_FAMILY_IDS.surfaceManifest),
      },
    } as unknown as RequestRuntimeView,
    surfaces: projectionPayload<{ surfaces: CompiledSurfaceDefinition[] }>(
      compiled,
      PROJECTION_FAMILY_IDS.surfaceManifest,
    ).surfaces,
  };
}
const shipped = pinned(base);
function shippedAction(surfaceId: string, actionId: string) {
  const surface = shipped.surfaces.find((x) => x.surfaceId === surfaceId)!;
  const action = surface.composition!.actions.find(
    (a) => a.actionId === actionId,
  )!;
  return { surface, action };
}

test('T5 withholds Hold only where step 1 provably fails on the page image (C4)', () => {
  const release = structuredClone(limited);
  release.package = base.package;
  const { view, surfaces } = pinned(release);
  const page = surfaces.find(
    (x) => x.surfaceId === `${NS}:surface.custom_visit_detail`,
  )!;
  const task = (operationId: string) =>
    page.composition!.actions.find(
      (a) => a.steps[0]?.operation.targetId === operationId,
    )!;
  const field = `${NS}:derived_state_field.machine.custom_visit`;
  const offered = (operationId: string, values: Row) =>
    firstStepGuardHolds(
      view,
      page,
      { recordId: 'r', values } as never,
      task(operationId),
      visitId,
    );
  // The precondition fails on the image: Hold is not offered at Quote.
  assert.equal(offered(holdId, { [field]: STATE('quote') }), false);
  assert.equal(offered(holdId, { [field]: STATE('contract') }), true);
  // Unevaluable on the image (the state is absent or empty): offered; the
  // writer decides (fail open).
  assert.equal(offered(holdId, {}), true);
  assert.equal(offered(holdId, { [field]: null }), true);
  // Cancel is never limited.
  assert.equal(
    offered(String(op(limited, 'cancel').operationId), {
      [field]: STATE('quote'),
    }),
    true,
  );
});

test('a set declared before the limit: the set root stays unlimited and its member carries the limit, as when declared after', () => {
  const s = setFixture();
  const roles = [
    ...s.chain,
    {
      ...(lifecycle as unknown as Row),
      entity: DELIVERY,
    } as unknown as CustomizationPatch,
  ];
  const limitTruck = (authored: Row) =>
    draftBookingStates(bookingStatesTargets(authored), {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: TRUCK_SLOT,
        states: ['Contract'],
      },
    })[0]!;
  const calendarOf = (authored: Row) =>
    draftResourceRowsRevision(authored, {
      kind: 'addCalendarResourceRowsRevision',
      label: 'Dispatch day',
      entity: DELIVERY,
    });
  const setOf = (prefix: readonly CustomizationPatch[]) => {
    const calendar = calendarOf(applySet(prefix));
    return [
      ...prefix,
      calendar,
      declare(applySet([...prefix, calendar]), [TRUCK_SLOT, TECH_SLOT]),
    ];
  };
  // Set first, then the limit.
  const setFirst = setOf(roles);
  const before = applySet([...setFirst, limitTruck(applySet(setFirst))]);
  // The limit first, then the set (the PostgreSQL journey's order).
  const limitFirst = [...roles, limitTruck(applySet(roles))];
  const after = applySet(setOf(limitFirst));
  for (const authored of [before, after]) {
    const ops = authored.operations as Row[];
    const root = ops.find(
      (o) =>
        (o.booking as Row | undefined)?.bindingVersion ===
          'booking.exactSet/v1' && (o.booking as Row).operation === 'hold',
    )!;
    assert.equal(limitOf(root.precondition), null, 'the set root is limited');
    const member = ops.find(
      (o) =>
        (o.booking as Row | undefined)?.slotId === TRUCK_SLOT &&
        (o.booking as Row).bindingVersion === 'booking.commitment/v1' &&
        (o.booking as Row).operation === 'hold',
    )!;
    assert.deepEqual(bookingStateLimit(member.precondition)?.states, [
      `${NS}:state.custom_delivery_work_order_contract`,
    ]);
    assert.equal(bookingDeclarationProblem(normalized(authored)), undefined);
  }
  // Either order releases the same booking operations.
  const byId = (d: Row) =>
    [...normalized(d).operations]
      .filter((o) => 'booking' in o && o.booking)
      .sort((a, b) => a.operationId.localeCompare(b.operationId));
  assert.deepEqual(byId(before), byId(after));
});
