/**
 * HIRE-CORRECT-1: `addBookingSlotTasks` with `corrections` lets what was
 * recorded of a hand-over or a return be put right on the page of the record
 * that books. The form, the assistant and the approver's text share one catalog
 * and one sentence, and no right is made.
 */
import assert from 'node:assert/strict';
import { readyFormMember } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { test } from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { BOOKING_CORRECTION_OPERATION_READER } from '../../packages/canonical-model/src/booking.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { changeMemberTitle } from '../../packages/customization/src/change-member.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  draftSlotCorrections,
  parseCustomizationPatch,
  slotCorrectionsIds,
  slotCorrectionsSentence,
  slotCorrectionsTargets,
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
const IDS = slotCorrectionsIds(SLOT);
const allow = () =>
  draftSlotCorrections(slotCorrectionsTargets(plain), {
    action: 'allowCorrections',
    slotId: SLOT,
  }) as CustomizationPatch;
const stop = (app: Authored) =>
  draftSlotCorrections(slotCorrectionsTargets(app), {
    action: 'stopCorrections',
    slotId: SLOT,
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
interface CompiledManifest {
  readonly projections: readonly {
    readonly familyId: string;
    readonly requiredRuntimeCapability: { readonly minimumVersion: number };
  }[];
}
/** What the operations' own part of the release asks of a program; the page's
 * part asks for its own and is not read here. */
const minimum = (app: Authored) => {
  const authored = { ...app, package: company.base.package };
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored as never,
    customPermissionBindings(authored as never),
  );
  return release.applications.flatMap((application) =>
    (application.releaseManifest as CompiledManifest).projections
      .filter((p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog)
      .map((p) => p.requiredRuntimeCapability.minimumVersion),
  );
};

const bookingOf = (app: Authored, operationId: string) =>
  (app.operations as Authored[]).find((op) => op.operationId === operationId);

test('three buttons and one operation under the right that exists already; the role that moves stock corrects it too', () => {
  const [before, on] = [apply(), apply(allow())];
  const added = pageActions(on).filter(
    (a) => !pageActions(before).some((b) => b.actionId === a.actionId),
  );
  assert.deepEqual(
    added.map((a) => a.actionId),
    Object.values(IDS.taskIds),
  );
  const start = bookingOf(on, `${NS}:operation.${TYPES.rental}_unit_start`)!;
  const correct = bookingOf(on, IDS.operationId)!;
  assert.equal(correct.booking.operation, 'correctActuals');
  assert.equal(correct.permission.targetId, start.booking.stewardPermission);
  assert.deepEqual(correct.booking.stock, start.booking.stock);
  assert.ok(start.booking.stock);
  // No right is made, and nothing else of the design changes.
  same(on, before, ['operations', 'surfaces', 'package']);
  assert.deepEqual(
    (on.operations as Authored[]).filter((op) => op !== correct),
    before.operations,
  );
});

test('taken off, the page is the one before and the operation is retired without its stock; put back, it is the same', () => {
  const on = apply(allow());
  const off = apply(allow(), stop(on));
  assert.deepEqual(pageActions(off), pageActions(apply()));
  const retired = bookingOf(off, IDS.operationId)!;
  assert.deepEqual(
    [retired.lifecycle, retired.booking.stock],
    ['retired', undefined],
  );
  assert.deepEqual(
    pageActions(apply(allow(), stop(on), allow())),
    pageActions(on),
  );
  const twice = attempt(allow(), allow());
  assert.notEqual(twice.status, 'applied');
  assert.match(
    (twice as { message: string }).message,
    /can already be corrected/u,
  );
});

test('a program that would correct the booking alone may not run it; a design without the choice asks for no newer one', () => {
  assert.ok(BOOKING_CORRECTION_OPERATION_READER <= OPERATION_READER_MAXIMUM);
  const [without, withIt] = [minimum(apply()), minimum(apply(allow()))];
  assert.ok(withIt.includes(BOOKING_CORRECTION_OPERATION_READER));
  assert.ok(!without.includes(BOOKING_CORRECTION_OPERATION_READER));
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
  assert.match(
    shown,
    /Correct hand-overs and returns of Fleet unit on a Rental orders/u,
  );
  await screen({
    action: 'draft',
    kind: 'addBookingSlotTasks',
    slotId: SLOT,
    correctionsAction: 'allowCorrections',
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
          action: 'allowCorrections',
          slotId: SLOT,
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
    'A hand-over pressed by mistake must be undone',
    targetsOf(plain),
  );
  assert.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
  const parsed = parseCustomizationPatch(drafted[0]);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  assert.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
  assert.equal(JSON.stringify(parsed.patch), JSON.stringify(allow()));
  assert.equal(
    changeMemberTitle(allow()),
    'Lets a recorded hand-over or return be corrected',
  );
});

test('the approver reads the form’s sentence with the name of the right and that it now moves stock and rent', () => {
  const said = (from: Authored, to: Authored) =>
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: normalizeApplicationPackage(from),
        to: normalizeApplicationPackage(to),
      } as never),
    );
  const [before, on] = [apply(), apply(allow())];
  const [target] = slotCorrectionsTargets(before);
  const words = JSON.stringify(slotCorrectionsSentence(target!)).slice(1, -1);
  assert.ok(said(before, on).includes(words));
  assert.match(
    words,
    /It uses the right “Correct Rental orders hand-overs and returns”, which exists already and now moves stock and changes what is billed; no new right is made\./u,
  );
  assert.match(words, /up to 31 days after what is corrected/u);
  assert.match(said(on, before), /can no longer be put right on its page/u);
  assert.ok(!said(before, before).includes('put right'));
});

test('a design with the choice is read back only as drafted, and the signed-in Builder does not offer it', () => {
  const choice = {
    label: 'Visit',
    customer: { target: `${NS}:entity.party`, label: 'Customer' },
    booked: { newLabel: 'Tool' },
    stages: true as const,
    corrections: true as const,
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
  const [target] = slotCorrectionsTargets(made.authored);
  assert.equal(target!.allowed, true);
  assert.ok(
    bookedRecordSentences(company.base, choice).includes(
      slotCorrectionsSentence(target!),
    ),
    'the form says something else than the approver reads',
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
  assert.equal(Object.hasOwn(form, 'designCorrections'), false);
  assert.equal(staffDesignChoice({ ...form, designCorrections: '1' }), null);
  assert.deepEqual(
    change.patches.filter((member) => !readyFormMember(member)).length,
    1,
    'the worker takes a part the database refuses',
  );
  assert.equal(staffDesignChoice(form)?.kind, 'bookedRecord');
});
