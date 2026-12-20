/**
 * RESOURCE-ALLOCATION-1: `limitBookingStates` widened with `release`. The
 * member writes `releaseOutsideStates` on the role's Hold only and takes it
 * off when the limit is opened; a release-less limit keeps its bytes; the
 * compiler admits the rule only on a limited unit or pool Hold; a release
 * declaring it asks for the release reader; the screen form and the drafter
 * draft the same member. The move refusal is in
 * test/postgres/resource-allocation-part-*.test.ts.
 */
import assert from 'node:assert/strict';
import { escapeHtml } from '../../apps/web/src/html.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  BOOKING_PLAN_OPERATION_READER,
  BOOKING_RELEASE_OPERATION_READER,
  BOOKING_STATE_LIMIT_OPERATION_READER,
  bookingDeclarationProblem,
  bookingReleaseGuards,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  bookingStatesChangeSentences,
  bookingStatesRevision,
  bookingStatesSentence,
  bookingStatesTargets,
  compileInSandbox,
  customizationTargets,
  draftBookingStates,
  draftResourceBlock,
  draftingSystemPrompt,
  type CustomizationPatch,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  RESOURCE_PLAN_FORM_NOTES,
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { draftResourcePlanChange } from '../../packages/customization/src/booking-rules.js';
import {
  resourcePlanChangeSentences,
  type DiffDefinition,
} from '../../packages/customization/src/render.js';
import { bookingRefusal } from '../../packages/runtime/src/refusal-sentences.js';
import { statusId, statusValue } from '../helpers/booking-rule-fixture.js';
import {
  SLOT,
  STATE,
  applied,
  openAgain,
  statesFixture,
} from '../helpers/booking-states-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const f = statesFixture(base);
const STATE_FIELD = `${NS}:derived_state_field.machine.custom_visit`;
const releasing = (authored: Row) =>
  draftBookingStates(bookingStatesTargets(authored), {
    kind: 'limitBookingStates',
    bookingStates: {
      action: 'limit',
      slotId: SLOT,
      states: ['Contract'],
      release: true,
    },
  });
const [releaseLimit] = releasing(f.typed);
const released = applied(base, [...f.chain, releaseLimit!]);
const limited = applied(base, [...f.chain, f.limit]);
const op = (d: Row, verb: string) =>
  (d.operations as Row[]).find(
    (o) =>
      (o.booking as Row | undefined)?.slotId === SLOT &&
      (o.booking as Row).operation === verb,
  )!;
const normalized = (d: Row) =>
  normalizeApplicationPackage(d) as VersionedNormalizedApplicationPackage;

test('release writes releaseOutsideStates on the Hold only; a limit without it keeps its bytes', () => {
  assert.deepEqual(releaseLimit!.choices, {
    stateField: STATE_FIELD,
    states: [STATE('contract')],
    release: true,
  });
  assert.equal(
    (op(released, 'hold').booking as Row).releaseOutsideStates,
    true,
  );
  for (const verb of ['confirm', 'cancel', 'changeInterval'])
    assert.equal(
      (op(released, verb).booking as Row).releaseOutsideStates,
      undefined,
      verb,
    );
  // The existing limit's revision is the digest of the same two fields.
  assert.equal(
    f.limit.revision,
    bookingStatesRevision(SLOT, {
      stateField: STATE_FIELD,
      states: [STATE('contract')],
    }),
  );
  assert.notEqual(releaseLimit!.revision, f.limit.revision);
  assert.equal(
    (op(limited, 'hold').booking as Row).releaseOutsideStates,
    undefined,
  );
});

test('opening a releasing limit takes the rule off; the bytes equal those before any limit', () => {
  const [open] = openAgain(released);
  assert.equal(open!.revision, releaseLimit!.revision);
  const reopened = applied(base, [...f.chain, releaseLimit!, open!]);
  assert.equal(
    (op(reopened, 'hold').booking as Row).releaseOutsideStates,
    undefined,
  );
  assert.deepEqual(
    normalized(reopened).operations,
    normalized(f.typed).operations,
  );
});

test('the compiler admits the rule only on a limited Hold', () => {
  assert.equal(bookingDeclarationProblem(normalized(released)), undefined);
  // On Confirm: refused by name.
  const onConfirm = structuredClone(released);
  (op(onConfirm, 'confirm').booking as Row).releaseOutsideStates = true;
  assert.equal(
    bookingDeclarationProblem(normalized(onConfirm)),
    String(op(released, 'confirm').operationId),
  );
  // Without a state limit it names no states to leave: refused.
  const unlimited = structuredClone(f.typed);
  (op(unlimited, 'hold').booking as Row).releaseOutsideStates = true;
  assert.equal(
    bookingDeclarationProblem(normalized(unlimited)),
    String(op(f.typed, 'hold').operationId),
  );
});

test('the guard is read from the catalog; the release asks for the release reader', () => {
  assert.deepEqual(
    bookingReleaseGuards(normalized(released), `${NS}:entity.custom_visit`),
    [
      {
        slotId: SLOT,
        holdOperationId: String(op(released, 'hold').operationId),
        stateFieldId: STATE_FIELD,
        states: [STATE('contract')],
      },
    ],
  );
  assert.deepEqual(
    bookingReleaseGuards(normalized(limited), `${NS}:entity.custom_visit`),
    [],
  );
  assert.deepEqual(
    bookingReleaseGuards(normalized(released), `${NS}:entity.custom_other`),
    [],
  );
  assert.deepEqual(postingOperationReaderFloors(normalized(limited)), [
    BOOKING_STATE_LIMIT_OPERATION_READER,
  ]);
  // The floor is the highest rung declared: the release reader.
  assert.deepEqual(postingOperationReaderFloors(normalized(released)), [
    BOOKING_RELEASE_OPERATION_READER,
  ]);
});

test('the sentences say the record cannot leave while the booking is live', () => {
  const t = bookingStatesTargets(released).find((x) => x.slotId === SLOT)!;
  assert.equal(t.releases, true);
  assert.equal(t.canRelease, true);
  assert.match(
    bookingStatesSentence(t),
    /The Visit cannot leave Contract while the booking is held, confirmed or in use\./u,
  );
  const lines = bookingStatesChangeSentences(f.typed, released);
  assert.ok(
    lines.some((l) =>
      /cannot move to another state while its Equipment booking/u.test(l),
    ),
    lines.join('\n'),
  );
  // Adding release to an existing limit is a change the preview names.
  assert.ok(bookingStatesChangeSentences(limited, released).length > 0);
});

test('a releasing limit compiles through the sandbox', async () => {
  const compiled = readCompiledRelease(
    resolve('apps/web/release/app.compiled'),
  ) as unknown;
  const result = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [...f.chain, releaseLimit!],
    tip: serializeRelease(parseCompiledApplication(compiled).application),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result).slice(0, 1500),
  );
});

test('the form and the drafter change only the release box on an existing limit (open and limit in one change)', () => {
  // The screen form passes no history; the opening is drafted from the
  // current limit's choices, so ticking or clearing the box alone applies.
  for (const [from, chain, release] of [
    [limited, [...f.chain, f.limit], true],
    [released, [...f.chain, releaseLimit!], false],
  ] as const) {
    const members = draftBookingStates(bookingStatesTargets(from), {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: SLOT,
        states: ['Contract'],
        release,
      },
    });
    assert.equal(members.length, 2);
    assert.equal(members[0]!.choices, null);
    const after = applied(base, [...chain, ...members]);
    assert.equal(
      (op(after, 'hold').booking as Row).releaseOutsideStates,
      release ? true : undefined,
    );
    const t = bookingStatesTargets(after).find((x) => x.slotId === SLOT)!;
    assert.equal(t.releases, release);
    assert.deepEqual(t.current, [STATE('contract')]);
  }
});

test('the approver is told every writer is covered, archive is refused, and rows already outside keep their booking', () => {
  const lines = bookingStatesChangeSentences(f.typed, released).join('\n');
  assert.match(
    lines,
    /whatever moves it \(a person, stock, posting, settlement or delivery\), and cannot be archived then/u,
  );
  assert.match(
    lines,
    /A Visit already outside Contract with such a booking keeps it until it is cancelled or returned, and until then can move only back into Contract\./u,
  );
  const t = bookingStatesTargets(released).find((x) => x.slotId === SLOT)!;
  assert.match(
    bookingStatesSentence(t),
    /It cannot be archived then either; one already outside them keeps its booking until it is cancelled or returned\./u,
  );
});

// RESOURCE-ALLOCATION-1 (review fix): a named resource's plan through
// declareResourceBlock (widened): working calendar, days off, capacity and
// overbooking. The booking writer's enforcement is in
// test/postgres/resource-allocation-part-*.test.ts.
const EQUIPMENT = `${NS}:entity.custom_equipment`;
const planChain: CustomizationPatch[] = [
  ...f.chain,
  {
    kind: 'addField',
    entity: EQUIPMENT,
    field: { label: 'Units', type: 'number' },
  } as unknown as CustomizationPatch,
  {
    kind: 'addRecordType',
    label: 'Equipment leave',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'From', type: 'date' },
      { label: 'To', type: 'date' },
    ],
  } as unknown as CustomizationPatch,
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_equipment_leave`,
    label: 'Equipment',
    target: EQUIPMENT,
  } as unknown as CustomizationPatch,
];
const planBase = applied(base, planChain);
const planOffers = customizationTargets(planBase as never).bookingRules!;
const equipmentOffer = planOffers.blocks.find(
  (b) => b.resourceEntity === EQUIPMENT,
)!;
const source = equipmentOffer.timeOffSources[0]!;
const fullPlan = {
  calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00' },
  timeOff: {
    entityId: source.entityId,
    relationId: source.relationId,
    fromFieldId: source.dates.find((d) => d.label === 'From')!.fieldId,
    toFieldId: source.dates.find((d) => d.label === 'To')!.fieldId,
  },
  capacityFieldId: equipmentOffer.capacityFields[0]!.fieldId,
  overbook: true as const,
};
const planMember = draftResourceBlock(planOffers, {
  kind: 'declareResourceBlock',
  resourceBlock: {
    action: 'declare',
    resourceEntity: EQUIPMENT,
    plan: fullPlan,
  },
});
const planned = applied(base, [...planChain, planMember]);

test('the plan is offered for a named resource: a whole-number capacity field and a days-off record type with two dates', () => {
  assert.equal(equipmentOffer.canPlan, true);
  assert.deepEqual(
    equipmentOffer.capacityFields.map((x) => x.label),
    ['Units'],
  );
  assert.equal(source.label, 'Equipment leave');
  assert.deepEqual(
    source.dates.map((d) => d.label),
    ['From', 'To'],
  );
});

test('the plan rides every unit Hold of the resource; overbooking mints an Overbook action under its own permission that no role lists', () => {
  const hold = op(planned, 'hold');
  assert.deepEqual((hold.booking as Row).resourcePlan, fullPlan);
  for (const verb of ['confirm', 'cancel', 'changeInterval'])
    assert.equal((op(planned, verb).booking as Row).resourcePlan, undefined);
  const overbook = (planned.operations as Row[]).find(
    (o) => o.operationId === `${String(hold.operationId)}_overbook`,
  )!;
  assert.equal((overbook.booking as Row).overbook, true);
  assert.equal((overbook.booking as Row).operation, 'hold');
  assert.equal(overbook.confirmation, 'humanRequired');
  assert.equal(overbook.label, 'Overbook Equipment');
  const permissionId = (overbook.permission as Row).targetId as string;
  assert.notEqual(permissionId, (hold.permission as Row).targetId);
  assert.ok(
    (planned.permissions as Row[]).some((x) => x.permissionId === permissionId),
  );
  // Granted to no role: no listed staff role names it ("all" is the owner's
  // every-permission role by definition).
  for (const role of planned.staffRoles as Row[])
    if (Array.isArray(role.applicationPermissions))
      assert.ok(!role.applicationPermissions.includes(permissionId));
  assert.equal(bookingDeclarationProblem(normalized(planned)), undefined);
  assert.ok(
    postingOperationReaderFloors(normalized(planned)).includes(
      BOOKING_PLAN_OPERATION_READER,
    ),
  );
});

test('the compiler admits a plan only on a unit Hold, and an Overbook only with a capacity', () => {
  const onConfirm = structuredClone(planned);
  (op(onConfirm, 'confirm').booking as Row).resourcePlan = {
    capacityFieldId: fullPlan.capacityFieldId,
  };
  assert.equal(
    bookingDeclarationProblem(normalized(onConfirm)),
    String(op(planned, 'confirm').operationId),
  );
  const noCapacity = structuredClone(planned);
  const twin = (noCapacity.operations as Row[]).find(
    (o) => (o.booking as Row | undefined)?.overbook === true,
  )!;
  (twin.booking as Row).resourcePlan = { calendar: fullPlan.calendar };
  assert.equal(
    bookingDeclarationProblem(normalized(noCapacity)),
    String(twin.operationId),
  );
});

test('the drafter refuses a plan the resource cannot use, in plain words', () => {
  assert.throws(
    () =>
      draftResourceBlock(planOffers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
          action: 'declare',
          resourceEntity: EQUIPMENT,
          plan: { overbook: true, calendar: fullPlan.calendar },
        },
      }),
    /overbooking needs a capacity/u,
  );
  assert.throws(
    () =>
      draftResourceBlock(planOffers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
          action: 'declare',
          resourceEntity: EQUIPMENT,
          plan: { capacityFieldId: `${NS}:field.custom_equipment_name` },
        },
      }),
    /cannot use that plan/u,
  );
  assert.throws(
    () =>
      draftResourceBlock(planOffers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
          action: 'declare',
          resourceEntity: EQUIPMENT,
          plan: { calendar: { days: [5, 1], from: '08:00', to: '17:00' } },
        },
      }),
    /each working day once/u,
  );
  // Retire and declare again in one change: the plan can be changed.
  const retired = draftResourceBlock(
    customizationTargets(planned as never).bookingRules!,
    {
      kind: 'declareResourceBlock',
      resourceBlock: { action: 'retire', resourceEntity: EQUIPMENT },
    },
  );
  const again = applied(base, [...planChain, planMember, retired]);
  assert.equal((op(again, 'hold').booking as Row).resourcePlan, undefined);
});

test('the AI drafter is shown the same plan choices', () => {
  const prompt = draftingSystemPrompt(customizationTargets(planBase as never));
  assert.match(
    prompt,
    /"capacityFields":\[\{"fieldId":"[^"]+","label":"Units"\}\]/u,
  );
  assert.match(
    prompt,
    /"timeOffSources":\[\{"entityId":"[^"]+custom_equipment_leave"/u,
  );
});

test('a planned release compiles through the sandbox', async () => {
  const compiled = readCompiledRelease(
    resolve('apps/web/release/app.compiled'),
  ) as unknown;
  const result = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [...planChain, planMember],
    tip: serializeRelease(parseCompiledApplication(compiled).application),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result).slice(0, 1500),
  );
});

// RESOURCE-ALLOCATION-1 (review findings): the approver's sentences for a
// plan, its removal retiring the Overbook action, the form keeping a status
// block, and the refusal sentences of the plan's codes.
const sentences = (from: Row, to: Row) =>
  resourcePlanChangeSentences(
    from as unknown as DiffDefinition,
    to as unknown as DiffDefinition,
  );
const retirePlan = (from: Row) =>
  draftResourceBlock(customizationTargets(from as never).bookingRules!, {
    kind: 'declareResourceBlock',
    resourceBlock: { action: 'retire', resourceEntity: EQUIPMENT },
  });
const twinOf = (d: Row) =>
  (d.operations as Row[]).find(
    (o) => o.operationId === `${String(op(d, 'hold').operationId)}_overbook`,
  );

test('the approver reads each part of an added plan in plain words, with labels', () => {
  const lines = sentences(planBase, planned);
  assert.deepEqual(lines, [
    'Sets when Equipment is available:',
    'Equipment can be booked Monday to Friday, 08:00 to 17:00 (business time zone); a booking that crosses closing time is refused.',
    'Days off are kept in “Equipment leave”: from “From” to “To”, whole days; a booking on a day off is refused.',
    'Up to the number in “Units” at once (blank means one).',
    'Adds the action Overbook Equipment under its own permission, Overbook Equipment. No role holds it, not even roles with every permission, until it is granted by name.',
    'Bookings already made keep their times; a booking changed or confirmed later is checked against the new plan.',
  ]);
  assert.ok(lines.every((l) => !l.includes('northstar.')));
  // Each part alone.
  for (const [part, expected] of [
    [
      { calendar: { days: [6, 7], from: '10:00', to: '24:00' } },
      /^Equipment can be booked Saturday and Sunday, 10:00 to midnight \(business time zone\)/u,
    ],
    [
      { calendar: { days: [1, 3, 5], from: '08:00', to: '12:00' } },
      /^Equipment can be booked Monday, Wednesday and Friday, 08:00 to 12:00/u,
    ],
    [
      { timeOff: fullPlan.timeOff },
      /^Days off are kept in “Equipment leave”: from “From” to “To”, whole days; a booking on a day off is refused\.$/u,
    ],
    [
      { capacityFieldId: fullPlan.capacityFieldId },
      /^Up to the number in “Units” at once \(blank means one\)\.$/u,
    ],
  ] as const) {
    const member = draftResourceBlock(planOffers, {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: EQUIPMENT,
        plan: part,
      },
    });
    const said = sentences(planBase, applied(base, [...planChain, member]));
    assert.equal(said[0], 'Sets when Equipment is available:');
    assert.match(said[1]!, expected);
    assert.equal(said.length, 3, said.join('\n'));
    assert.ok(!said.some((l) => l.includes('Overbook')));
  }
});

test('a removed plan is said gone, its Overbook action retired (operation retired, never dropped)', () => {
  const again = applied(base, [...planChain, planMember, retirePlan(planned)]);
  assert.deepEqual(sentences(planned, again), [
    'The working hours, days off and capacity of Equipment no longer apply. Equipment takes one booking at a time again.',
    'Retires the action Overbook Equipment; its permission, Overbook Equipment, no longer allows anything.',
    'Bookings already made keep their times.',
  ]);
  for (const verb of ['hold', 'confirm'])
    assert.equal((op(again, verb).booking as Row).resourcePlan, undefined);
  const twin = twinOf(again)!;
  assert.equal(twin.lifecycle, 'retired');
  assert.equal((twin.booking as Row).overbook, true);
  // The permission stays (a retired booking operation names an active owner
  // edit permission), granted to no role.
  const permissionId = (twin.permission as Row).targetId as string;
  assert.ok(
    (again.permissions as Row[]).some((x) => x.permissionId === permissionId),
  );
  for (const role of again.staffRoles as Row[])
    if (Array.isArray(role.applicationPermissions))
      assert.ok(!role.applicationPermissions.includes(permissionId));
  assert.equal(bookingDeclarationProblem(normalized(again)), undefined);
  // Declared again with overbooking: the same action comes back active.
  const back = draftResourceBlock(
    customizationTargets(again as never).bookingRules!,
    {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: EQUIPMENT,
        plan: fullPlan,
      },
    },
  );
  const revived = applied(base, [
    ...planChain,
    planMember,
    retirePlan(planned),
    back,
  ]);
  assert.notEqual(twinOf(revived)!.lifecycle, 'retired');
  assert.deepEqual((op(revived, 'hold').booking as Row).resourcePlan, fullPlan);
  assert.equal(
    (revived.operations as Row[]).filter((o) =>
      String(o.operationId).endsWith('_overbook'),
    ).length,
    1,
  );
  assert.equal(bookingDeclarationProblem(normalized(revived)), undefined);
});

test('a changed plan says the new plan, what no longer applies, and the retired Overbook', () => {
  const next = {
    calendar: { days: [1, 2, 3, 4, 5, 6, 7], from: '06:00', to: '22:00' },
  };
  const members = draftResourcePlanChange(
    customizationTargets(planned as never).bookingRules!,
    EQUIPMENT,
    next,
  );
  assert.equal(members.length, 2);
  assert.equal(members[0]!.choices, null);
  const changed = applied(base, [...planChain, planMember, ...members]);
  assert.deepEqual((op(changed, 'hold').booking as Row).resourcePlan, next);
  assert.equal(twinOf(changed)!.lifecycle, 'retired');
  assert.deepEqual(sentences(planned, changed), [
    'Changes when Equipment is available:',
    'Equipment can be booked every day, 06:00 to 22:00 (business time zone); a booking that crosses closing time is refused.',
    'The days off of Equipment no longer apply.',
    'Equipment takes one booking at a time again.',
    'Retires the action Overbook Equipment; its permission, Overbook Equipment, no longer allows anything.',
    'Bookings already made keep their times; a booking changed or confirmed later is checked against the new plan.',
  ]);
});

// A status block on the resource (Status is Down) declared before the plan.
const statusBlock = draftResourceBlock(planOffers, {
  kind: 'declareResourceBlock',
  resourceBlock: {
    action: 'declare',
    resourceEntity: EQUIPMENT,
    fieldId: statusId,
    values: [statusValue('down')],
  },
});
const blocked = applied(base, [...planChain, statusBlock]);
const STATUS = { fieldId: statusId, values: [statusValue('down')] };
/** The resource's status block (on the operation anchoring it) and its plan. */
const blockedHold = (d: Row) => ({
  resourceBlocks: (d.operations as Row[])
    .map((o) => o.booking as Row | undefined)
    .find((b) => b?.resourceEntity === EQUIPMENT && b.resourceBlocks)
    ?.resourceBlocks,
  resourcePlan: (op(d, 'hold').booking as Row).resourcePlan,
});

test('the plan form keeps a status block: a plan is added beside it, and taking the plan off keeps it', () => {
  const add = draftResourcePlanChange(
    customizationTargets(blocked as never).bookingRules!,
    EQUIPMENT,
    fullPlan,
  );
  assert.equal(add.length, 2);
  const withPlan = applied(base, [...planChain, statusBlock, ...add]);
  assert.deepEqual(blockedHold(blocked).resourceBlocks, STATUS);
  assert.deepEqual(blockedHold(withPlan).resourceBlocks, STATUS);
  assert.deepEqual(blockedHold(withPlan).resourcePlan, fullPlan);
  assert.notEqual(twinOf(withPlan)!.lifecycle, 'retired');
  const current = customizationTargets(
    withPlan as never,
  ).bookingRules!.blocks.find((b) => b.resourceEntity === EQUIPMENT)!.current!;
  assert.deepEqual(current.predicate, STATUS);
  const off = draftResourcePlanChange(
    customizationTargets(withPlan as never).bookingRules!,
    EQUIPMENT,
    undefined,
  );
  assert.equal(off.length, 2);
  assert.equal(off[1]!.choices!.plan, undefined);
  const without = applied(base, [...planChain, statusBlock, ...add, ...off]);
  assert.deepEqual(blockedHold(without).resourceBlocks, STATUS);
  assert.equal(blockedHold(without).resourcePlan, undefined);
  assert.equal(twinOf(without)!.lifecycle, 'retired');
  assert.equal(bookingDeclarationProblem(normalized(without)), undefined);
  // The status block is unchanged, so the approver reads only the plan.
  const lines = resourcePlanChangeSentences(
    withPlan as unknown as DiffDefinition,
    without as unknown as DiffDefinition,
  );
  assert.match(
    lines[0]!,
    /^The working hours, days off and capacity of Equipment no longer apply\./u,
  );
  // A plan alone: taking it off retires the rule.
  const alone = draftResourcePlanChange(
    customizationTargets(planned as never).bookingRules!,
    EQUIPMENT,
    undefined,
  );
  assert.equal(alone.length, 1);
  assert.equal(alone[0]!.choices, null);
});

/** A screen service that records what the plan form drafts. */
function planScreen(authored: Row, drafted: unknown[]) {
  const service = {
    draft: (input: unknown) => {
      drafted.push(input);
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
        status: 'drafted',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
      }),
    targets: () => Promise.resolve(customizationTargets(authored as never)),
  } as unknown as CustomizeScreenService;
  return {
    overview: () =>
      renderCustomizeScreen(service, 'http://local/?customize', null),
    submit: (form: Record<string, string>) =>
      renderCustomizeScreen(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'declareResourceBlock',
        resourceEntity: EQUIPMENT,
        ...form,
      }),
  };
}
const formOf = (html: string) => {
  const start = html.indexOf(`data-resource-plan="${EQUIPMENT}"`);
  assert.ok(start > 0, 'the plan form is shown');
  return html.slice(start, html.indexOf('</form>', start));
};
const htmlOf = async (response: Promise<unknown>) => {
  const r = (await response) as { body?: string; html?: string };
  return String(r.body ?? r.html ?? JSON.stringify(r));
};

test('the form says the current plan in the same sentences, fills it in and states the one-day and hand-over limits', async () => {
  const empty = formOf(await htmlOf(planScreen(planBase, []).overview()));
  for (const note of RESOURCE_PLAN_FORM_NOTES)
    assert.ok(empty.includes(escapeHtml(note)), note);
  assert.match(
    empty,
    /not even roles with every permission, until you grant it by name/u,
  );
  const form = formOf(await htmlOf(planScreen(planned, []).overview()));
  assert.ok(
    form.includes(
      'Equipment can be booked Monday to Friday, 08:00 to 17:00 (business time zone); a booking that crosses closing time is refused.',
    ),
  );
  assert.ok(
    form.includes('Up to the number in “Units” at once (blank means one).'),
  );
  assert.match(form, /name="day:1" checked/u);
  assert.doesNotMatch(form, /name="day:6" checked/u);
  assert.match(form, /name="from" value="08:00"/u);
  assert.match(form, /name="overbook" checked/u);
});

test('the form drafts a plan beside a status block, and its take-off keeps the block', async () => {
  const drafted: unknown[] = [];
  const s = planScreen(blocked, drafted);
  await s.submit({
    planAction: 'declare',
    'day:1': 'on',
    from: '08:00',
    to: '17:00',
    capacityFieldId: fullPlan.capacityFieldId,
  });
  const change = drafted.pop() as { kind: string; patches: Row[] };
  assert.equal(change.kind, 'changeSet');
  assert.equal(change.patches[0]!.choices, null);
  const choices = change.patches[1]!.choices as Row;
  assert.deepEqual(choices.predicate, STATUS);
  assert.deepEqual(choices.plan, {
    calendar: { days: [1], from: '08:00', to: '17:00' },
    capacityFieldId: fullPlan.capacityFieldId,
  });
  const withPlan = applied(base, [
    ...planChain,
    statusBlock,
    ...(change.patches as unknown as CustomizationPatch[]),
  ]);
  const t = planScreen(withPlan, drafted);
  await t.submit({ planAction: 'retire' });
  const off = drafted.pop() as { kind: string; patches: Row[] };
  assert.equal(off.kind, 'changeSet');
  assert.deepEqual((off.patches[1]!.choices as Row).predicate, STATUS);
  assert.equal((off.patches[1]!.choices as Row).plan, undefined);
});

test('the plan refusals have plain sentences', () => {
  const words = {
    unit: 'U-7',
    owner: 'Rental order',
    role: 'Equipment',
    zone: 'Europe/Berlin',
    pinnedDeadline: null,
    verb: 'hold',
  };
  const said = (code: string) => bookingRefusal(code, 'hold', words, 0);
  assert.deepEqual(said('booking.invalidResourceTimeOff'), {
    sentence:
      'A day off of this resource ends before it starts; correct its dates.',
    returnsToEntry: false,
  });
  assert.match(
    said('booking.outsideWorkingCalendar')!.sentence,
    /^U-7 can be booked only inside its working hours, within one day/u,
  );
  assert.equal(said('booking.outsideWorkingCalendar')!.returnsToEntry, true);
  assert.match(
    said('booking.resourceTimeOff')!.sentence,
    /^U-7 has a day off during these hours\./u,
  );
  assert.equal(said('booking.resourceTimeOff')!.returnsToEntry, true);
  assert.match(
    said('booking.invalidResourcePlan')!.sentence,
    /working hours, days off or capacity set for U-7/u,
  );
});

test('a plan added then taken off compiles through the sandbox; the approver reads the sentences, never IDs', async () => {
  const compiled = readCompiledRelease(
    resolve('apps/web/release/app.compiled'),
  ) as unknown;
  const result = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [...planChain, planMember, retirePlan(planned)],
    tip: serializeRelease(parseCompiledApplication(compiled).application),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result).slice(0, 1500),
  );
  if (result.status !== 'compiled') return;
  const [added, removed] = result.steps.slice(-2).map((s) => s.rendered.lines);
  assert.ok(added!.includes('Sets when Equipment is available:'));
  assert.ok(
    added!.includes(
      'Adds the action Overbook Equipment under its own permission, Overbook Equipment. No role holds it, not even roles with every permission, until it is granted by name.',
    ),
  );
  assert.ok(
    removed!.includes(
      'Retires the action Overbook Equipment; its permission, Overbook Equipment, no longer allows anything.',
    ),
  );
  for (const line of [...added!, ...removed!])
    assert.doesNotMatch(line, /northstar\./u, line);
});

test('the role catalog mirror leaves an Overbook permission out of "all" and keeps it for a role that names it (ruling 3)', async () => {
  const { staffRoleGrants } =
    await import('../../packages/customization/src/learn-guide.js');
  const permission = (local: string) => ({
    kind: 'permissionDefinition',
    permissionId: `tenant.t1:permission.${local}`,
    resource: { targetId: 'tenant.t1:entity.vehicle' },
    lifecycle: 'active',
  });
  const definition = {
    permissions: [permission('hold'), permission('hold_overbook')],
    operations: [
      {
        operationId: 'tenant.t1:operation.hold',
        permission: { targetId: 'tenant.t1:permission.hold' },
        booking: { operation: 'hold' },
      },
      {
        operationId: 'tenant.t1:operation.hold_overbook',
        permission: { targetId: 'tenant.t1:permission.hold_overbook' },
        booking: { operation: 'hold', overbook: true },
      },
    ],
    staffRoles: [
      { roleKey: 'admin', label: 'Admin', applicationPermissions: 'all' },
      {
        roleKey: 'dispatch',
        label: 'Dispatch',
        applicationPermissions: ['tenant.t1:permission.hold_overbook'],
      },
    ],
  };
  const release = {
    normalizedDefinitionBytes: new TextEncoder().encode(
      JSON.stringify(definition),
    ),
  } as never;
  const held = (key: string) =>
    staffRoleGrants(release, key)!.grants.map(([p]) => p);
  assert.ok(held('admin').includes('tenant.t1:permission.hold'));
  assert.equal(
    held('admin').includes('tenant.t1:permission.hold_overbook'),
    false,
    'a role with every permission holds Overbook without being granted it by name',
  );
  assert.ok(held('dispatch').includes('tenant.t1:permission.hold_overbook'));
});
