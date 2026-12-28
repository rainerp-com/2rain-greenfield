/**
 * HIRE-CORRECT-1: `addBookingSlotTasks` with `dates` lets the dates of a live
 * booking be changed from the record that carries it. The form, the assistant
 * and the approver's text share one catalog and one sentence.
 */
import assert from 'node:assert/strict';
import { readyFormMember } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { test } from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { BOOKING_CHANGES_SURFACE_READER } from '../../packages/canonical-model/src/booking-binding-schema.js';
import { SURFACE_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { changeMemberTitle } from '../../packages/customization/src/change-member.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  draftSlotDates,
  parseCustomizationPatch,
  slotDatesTargets,
  slotDatesTaskId,
  slotDatesWords,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  bookedRecordSentences,
  draftBookedRecord,
  matchesBookedRecord,
} from '../../packages/customization/src/booked-record-draft.js';
import { preparePatchForRecording } from '../../packages/customization/src/patch.js';
import {
  staffDesignChoice,
  staffDesignControls,
} from '../../apps/web/src/staff-design-screen.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import type { Authored } from '../helpers/open-item-fixture.js';
import { composeThreeInOne, TYPES } from '../helpers/three-in-one-setup.js';

const NS = 'northstar.app';
const company = composeThreeInOne();
const plain = company.authored as unknown as Authored;
const SLOT = `${NS}:slot.${TYPES.rental}_unit`;
const [STARTS, ENDS] = ['starts_at', 'ends_at'].map(
  (name) => `${NS}:field.${TYPES.rental}_${name}`,
) as [string, string];
const allow = (follow = true) =>
  draftSlotDates(slotDatesTargets(plain), {
    action: 'allowDates',
    slotId: SLOT,
    ...(follow && { start: STARTS, end: ENDS }),
  }) as CustomizationPatch;
const attempt = (...more: readonly CustomizationPatch[]) =>
  applyCustomizationPatches(
    company.base as never,
    [...company.changes.map((change) => change.patch), ...more] as never,
    undefined,
    true,
  );
const apply = (...more: readonly CustomizationPatch[]): Authored => {
  const result = attempt(...more);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 500));
  return (result as { authored: Authored }).authored;
};
const pageActions = (app: Authored): Authored[] =>
  (app.surfaces as Authored[]).find(
    (s) => s.surfaceId === `${NS}:surface.${TYPES.rental}_detail`,
  )!.composition.actions;
const same = (a: Authored, b: Authored, but: readonly string[] = []) => {
  for (const key of Object.keys(b))
    if (!but.includes(key)) assert.deepEqual(a[key], b[key], key);
};
const minimum = (app: Authored) => {
  // The button that corrects the hours asks for a reader of its own; what is
  // asked here is the one of the Task beside it.
  const surfaces = (app.surfaces as Record<string, unknown>[]).map(
    ({ popupActions, ...rest }) => {
      void popupActions;
      return rest;
    },
  );
  const authored = { ...app, surfaces, package: company.base.package };
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored as never,
    customPermissionBindings(authored as never),
  );
  return [...JSON.stringify(release).matchAll(/"minimumVersion":(\d+)/gu)].map(
    (m) => Number(m[1]),
  );
};

test('one button, and nothing else of the design changes; taken off, the design is byte for byte the one before', () => {
  const before = apply();
  const on = apply(allow());
  const added = pageActions(on).filter(
    (a) => !pageActions(before).some((b) => b.actionId === a.actionId),
  );
  assert.deepEqual(
    added.map((a) => a.actionId),
    [slotDatesTaskId(SLOT)],
  );
  assert.deepEqual(added[0]!.inputs[0].periodOf, {
    slotId: SLOT,
    record: { start: STARTS, end: ENDS },
  });
  // No operation and no right is made: Change hours has been there all along.
  same(on, before, ['surfaces']);
  const stop = draftSlotDates(slotDatesTargets(on), {
    action: 'stopDates',
    slotId: SLOT,
  }) as CustomizationPatch;
  assert.equal(
    JSON.stringify(apply(allow(), stop)),
    JSON.stringify(before),
    'taking it off leaves something behind',
  );
});

test('a program that would move the booking and leave the record may not read it; a design without the button asks for no newer one', () => {
  assert.ok(BOOKING_CHANGES_SURFACE_READER <= SURFACE_READER_MAXIMUM);
  const [without, withIt] = [minimum(apply()), minimum(apply(allow()))];
  assert.ok(withIt.includes(BOOKING_CHANGES_SURFACE_READER));
  assert.ok(!without.includes(BOOKING_CHANGES_SURFACE_READER));
});

test('only two different dates of the record can follow, and what cannot be is refused in words', () => {
  const targets = slotDatesTargets(plain);
  assert.deepEqual(targets[0]!.suggested, { start: STARTS, end: ENDS });
  for (const wrong of [
    { start: STARTS },
    { start: STARTS, end: STARTS },
    { start: STARTS, end: `${NS}:field.item_sku` },
  ])
    assert.throws(
      () =>
        draftSlotDates(targets, {
          action: 'allowDates',
          slotId: SLOT,
          ...wrong,
        }),
      /Choose two different date-and-time fields of Rental orders, or neither: Starts at, Ends at\./u,
    );
  assert.throws(
    () => draftSlotDates(targets, { action: 'stopDates', slotId: SLOT }),
    /cannot be changed today/u,
  );
  // The member itself is refused twice too, for any door.
  const twice = attempt(allow(), allow());
  assert.notEqual(twice.status, 'applied');
  assert.match(
    (twice as { message: string }).message,
    /can already be changed/u,
  );
});

const targetsOf = (app: Authored) =>
  customizationTargets(normalizeApplicationPackage(app) as never);

test('the form and the assistant draft the same change', async () => {
  const drafted: unknown[] = [];
  const service = {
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
    history: () => Promise.resolve([]),
    list: () => Promise.resolve([]),
    release: () => Promise.resolve(plain),
    targets: () => Promise.resolve(targetsOf(plain)),
    draft: (patch: unknown) => {
      drafted.push(patch);
      return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
    },
  } as unknown as CustomizeScreenService;
  const screen = (form: Record<string, string> | null) =>
    renderCustomizeScreen(service, 'http://local/?customize', form);
  const shown = JSON.stringify(await screen(null));
  assert.match(shown, /Change the dates of Fleet unit on a Rental orders/u);
  await screen({
    action: 'draft',
    kind: 'addBookingSlotTasks',
    slotId: SLOT,
    datesAction: 'allowDates',
    datesStart: STARTS,
    datesEnd: ENDS,
  });
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addBookingSlotTasks'] },
    },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'addBookingSlotTasks',
        bookingSlotTasks: {
          action: 'allowDates',
          slotId: SLOT,
          start: STARTS,
          end: ENDS,
        },
      },
    },
  ];
  const model: DraftingModel = {
    modelId: 'hire-correct-scripted',
    next: () =>
      Promise.resolve({
        text: '',
        toolCalls: [{ id: 'call', ...answers.shift()! }],
      }),
  };
  const ai = await draftPatchFromRequest(
    model,
    'Let a rental be made longer or shorter',
    targetsOf(plain),
  );
  assert.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
  const parsed = parseCustomizationPatch(drafted[0]);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  assert.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
  assert.equal(JSON.stringify(parsed.patch), JSON.stringify(allow()));
  assert.equal(
    changeMemberTitle(allow()),
    'Lets the dates of a booking be changed on its page',
  );
});

test('the approver reads the sentence of the form, which dates follow, and what stops', () => {
  const said = (from: Authored, to: Authored) =>
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: normalizeApplicationPackage(from),
        to: normalizeApplicationPackage(to),
      } as never),
    );
  const [before, on, alone] = [apply(), apply(allow()), apply(allow(false))];
  const [target] = slotDatesTargets(before);
  const words = JSON.stringify(
    slotDatesWords(target!, target!.suggested),
  ).slice(1, -1);
  assert.ok(said(before, on).includes(words));
  assert.match(words, /“Starts at” and “Ends at” of the Rental orders change/u);
  assert.match(
    said(before, alone),
    /The Rental orders's own dates do not change with it/u,
  );
  assert.match(said(on, before), /can no longer be changed on its page/u);
  assert.ok(!said(before, before).includes('change the dates'));
});

test('a design with the choice is read back only as drafted, and the signed-in Builder does not offer it', () => {
  const choice = {
    label: 'Visit',
    customer: { target: `${NS}:entity.party`, label: 'Customer' },
    booked: { newLabel: 'Tool' },
    stages: true as const,
    dates: true as const,
  };
  const change = preparePatchForRecording(
    draftBookedRecord(company.base, choice),
  );
  assert.ok(matchesBookedRecord(company.base, change));
  assert.ok(change.kind === 'changeSet');
  const made = applyCustomizationPatches(
    company.base as never,
    change.patches as never,
    undefined,
    true,
  );
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 500));
  const [target] = slotDatesTargets(made.authored);
  assert.deepEqual(target!.allowed!.record, {
    start: `${NS}:field.custom_visit_starts_at`,
    end: `${NS}:field.custom_visit_ends_at`,
  });
  assert.match(
    bookedRecordSentences(company.base, choice).join('\n'),
    /“Starts at” and “Ends at” of the Visit change with it/u,
  );
  // BATCH-268: closed for a signed-in owner until a review of its own. The form
  // does not ask for it, a page that posts it is refused, and the worker takes
  // no such part from a ready form, as the database does not.
  const form = {
    previewBase: 'a'.repeat(64),
    ...Object.fromEntries(
      staffDesignControls({ kind: 'bookedRecord', ...choice }),
    ),
  };
  assert.equal(Object.hasOwn(form, 'designDates'), false);
  assert.equal(staffDesignChoice({ ...form, designDates: '1' }), null);
  assert.deepEqual(
    change.patches.filter((member) => !readyFormMember(member)).length,
    1,
    'the worker takes a part the database refuses',
  );
  assert.equal(staffDesignChoice(form)?.kind, 'bookedRecord');
  const without = { ...choice };
  delete (without as { dates?: unknown }).dates;
  const plainChange = preparePatchForRecording(
    draftBookedRecord(company.base, without),
  );
  assert.ok(plainChange.kind === 'changeSet');
  assert.deepEqual(
    change.patches.filter(
      (p) => !(p.kind === 'addBookingSlotTasks' && 'dates' in p.choices),
    ),
    plainChange.patches,
  );
});
