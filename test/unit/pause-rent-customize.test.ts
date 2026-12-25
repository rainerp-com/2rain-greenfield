/**
 * PAUSE-RENT-1: `addBookingSlotTasks` with `downTime` lets a person record that
 * the booked record of a tracked role did not work. The form, the drafter and
 * the approver's text share one catalog and one sentence; it makes no right.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { pausesUnseenBy } from '../../packages/canonical-model/src/billing-pauses.js';
import { BOOKING_PAUSE_OPERATION_READER } from '../../packages/canonical-model/src/booking.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { draftBookedRecord } from '../../packages/customization/src/booked-record-draft.js';
import { changeMemberTitle } from '../../packages/customization/src/change-member.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  draftPriceRule,
  draftSlotPause,
  parseCustomizationPatch,
  slotPauseIds,
  slotPauseSentence,
  slotPauseTargets,
  draftSlotStop,
  slotStopIds,
  slotStopSentence,
  slotStopTargets,
  type CustomizationPatch,
  type DraftingModel,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import type { Authored } from '../helpers/open-item-fixture.js';

const ns = 'northstar.app:';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Authored;
const SLOT = `${ns}slot.custom_visit_tool`;
const IDS = slotPauseIds(SLOT);
const TASKS = Object.values(IDS).map((id) =>
  id.replace(':operation.', ':action.'),
);

const attempt = (chain: readonly unknown[]) =>
  applyCustomizationPatches(
    base,
    chain as CustomizationPatch[],
    undefined,
    true,
  );
const apply = (chain: readonly unknown[]): Authored => {
  const result = attempt(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 700));
  return (result as { authored: Authored }).authored;
};
const members = (change: CustomizationPatch) =>
  change.kind === 'changeSet' ? change.patches : [change];
const visits = (stock = false) =>
  members(
    draftBookedRecord(base, {
      label: 'Visit',
      customer: { target: `${ns}entity.party`, label: 'Customer' },
      booked: { newLabel: 'Tool' },
      ...(stock && {
        stock: {
          itemLink: 'Stock item',
          homeLink: 'Kept at',
          outLink: 'Out at',
        },
      }),
    }),
  );
const tracked = visits();
const choose = (
  chain: readonly unknown[],
  action: 'recordDownTime' | 'stopDownTime' = 'recordDownTime',
) => [
  ...chain,
  draftSlotPause(slotPauseTargets(apply(chain)), { action, slotId: SLOT }),
];
const STOP = slotStopIds(SLOT);
const allowStop = (
  chain: readonly unknown[],
  action: 'allowChargeStop' | 'removeChargeStop' = 'allowChargeStop',
) => [
  ...chain,
  draftSlotStop(slotStopTargets(apply(chain)), { action, slotId: SLOT }),
];
const rule = (chain: readonly unknown[], by: 'use' | 'dates' | 'agreedEnd') => [
  ...chain,
  ...members(
    draftPriceRule(
      apply(chain) as never,
      {
        record: `${ns}entity.custom_visit`,
        name: 'Daily',
        unit: 'day',
        schedule: 'end',
        currency: 'CAD',
        customer: `${ns}relation.custom_visit_customer`,
        currencyField: `${ns}field.custom_visit_currency`,
        start: `${ns}field.custom_visit_starts_at`,
        end: `${ns}field.custom_visit_ends_at`,
        zone: 'America/Edmonton',
        ...(by !== 'dates' && {
          slot: SLOT,
          early: by === 'use' ? 'actualEnd' : 'agreedEnd',
        }),
        invoice: { newLabel: 'Visit invoice', prefix: 'VI' },
      } as PriceRuleChoice,
    ),
  ),
];
const op = (app: Authored, id: string): Authored =>
  (app.operations as Authored[]).find((o) => o.operationId === id)!;
const page = (app: Authored): Authored[] =>
  (app.surfaces as Authored[]).find(
    (s) => s.surfaceId === `${ns}surface.custom_visit_detail`,
  )!.composition.actions;
const release = (app: Authored) => {
  const authored = { ...app, package: base.package };
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
};

test('it adds three Tasks under rights that exist, and compiles', () => {
  const [before, app] = [apply(tracked), apply(choose(tracked))];
  const start = op(app, `${ns}operation.custom_visit_tool_start`);
  assert.deepEqual(app.permissions, before.permissions, 'a right was made');
  const booking = (id: string) => op(app, id).booking;
  const records = { records: 'pauses' };
  assert.deepEqual(booking(IDS.pauseOperationId), {
    ...start.booking,
    operation: 'pause',
    ...records,
  });
  assert.deepEqual(booking(IDS.resumeOperationId), {
    ...start.booking,
    operation: 'resume',
    ...records,
  });
  assert.deepEqual(booking(IDS.undoOperationId), {
    ...start.booking,
    operation: 'correctActuals',
    ...records,
  });
  for (const id of [IDS.pauseOperationId, IDS.resumeOperationId])
    assert.deepEqual(op(app, id).permission, start.permission);
  assert.equal(
    op(app, IDS.undoOperationId).permission.targetId,
    start.booking.stewardPermission,
  );
  for (const id of Object.values(IDS))
    assert.equal(op(app, id).confirmation, 'humanRequired');
  assert.deepEqual(
    page(app)
      .slice(-3)
      .map((a) => a.label),
    ['Tool is down', 'Tool works again', 'Take off down time of Tool'],
  );
  // An older runtime would refuse the new key unnamed.
  assert.ok(
    JSON.stringify(release(app)).includes(
      `"minimumVersion":${String(BOOKING_PAUSE_OPERATION_READER)}`,
    ),
  );
  assert.ok(BOOKING_PAUSE_OPERATION_READER <= OPERATION_READER_MAXIMUM);
});

test('nothing else of the design changes', () => {
  const [before, after] = [apply(tracked), apply(choose(tracked))];
  const mine = Object.values(IDS) as string[];
  assert.deepEqual(
    (after.operations as Authored[]).filter(
      (o) => !mine.includes(o.operationId),
    ),
    before.operations,
  );
  assert.deepEqual(page(after).slice(0, -3), page(before));
  for (const key of ['entities', 'queries', 'fields', 'relations'])
    assert.deepEqual(after[key], before[key], key);
});

test('a role whose units are stock can record it, and its stock stays with the hand-over', () => {
  const app = apply(choose(visits(true)));
  assert.ok(op(app, `${ns}operation.custom_visit_tool_start`).booking.stock);
  for (const id of Object.values(IDS))
    assert.equal(op(app, id).booking.stock, undefined);
  assert.ok(release(app));
});

test('taken off, the Tasks go; chosen again, the same IDs come back', () => {
  const off = apply(choose(choose(tracked), 'stopDownTime'));
  for (const id of Object.values(IDS))
    assert.equal(op(off, id).lifecycle, 'retired');
  assert.ok(!page(off).some((a) => TASKS.includes(a.actionId)));
  assert.ok(release(off));
  const again = apply(choose(choose(choose(tracked), 'stopDownTime')));
  assert.deepEqual(
    (again.operations as Authored[]).filter((o) =>
      (Object.values(IDS) as string[]).includes(o.operationId),
    ),
    (apply(choose(tracked)).operations as Authored[]).filter((o) =>
      (Object.values(IDS) as string[]).includes(o.operationId),
    ),
  );
  assert.ok(release(again));
});

test('beside a rule that charges the time out it goes live, whichever came first', () => {
  for (const chain of [
    choose(rule(tracked, 'use')),
    rule(choose(tracked), 'use'),
  ])
    assert.ok(release(apply(chain)));
});

test('a rule that charges the agreed dates and down time are refused together, whichever came first', () => {
  const dated = rule(tracked, 'dates');
  const [target] = slotPauseTargets(apply(dated));
  assert.match(
    target!.problem ?? '',
    /“Daily” charges a Visit by its agreed dates or in advance/u,
  );
  assert.throws(() => choose(dated), /would still be charged/u);
  // The member itself, for any door.
  const member = choose(tracked).at(-1);
  const first = attempt([...dated, member]);
  assert.notEqual(first.status, 'applied');
  assert.match(
    (first as { message: string }).message,
    /would still be charged/u,
  );
  const bound = rule(tracked, 'dates').slice(tracked.length);
  const second = attempt([...tracked, member, ...bound]);
  assert.notEqual(second.status, 'applied');
  assert.match(
    (second as { message: string }).message,
    /records when its booked record did not work/u,
  );
  // And the compiler, for a definition no door made.
  const forged = apply(dated);
  const plain = apply(choose(tracked));
  for (const id of Object.values(IDS))
    (forged.operations as Authored[]).push(op(plain, id));
  assert.throws(() => release(forged), /billed by the time it was out/u);
});

test('time billed in advance never sees a pause either: refused by the same check', () => {
  const app = apply(rule(tracked, 'use'));
  assert.deepEqual(pausesUnseenBy(app, `${ns}entity.custom_visit`), []);
  const plan = (app.billingPlans as Authored[]).find((p) => p.id === 'Daily')!;
  for (const c of plan.components as Authored[])
    if (c.kind === 'time') c.timing = { when: 'advance' };
  assert.deepEqual(pausesUnseenBy(app, `${ns}entity.custom_visit`), ['Daily']);
});

test('what cannot be recorded is refused in words', () => {
  assert.throws(
    () => draftSlotPause([], { action: 'recordDownTime', slotId: SLOT }),
    /No booking role tracks hand-over and return yet/u,
  );
  const on = slotPauseTargets(apply(choose(tracked)));
  assert.throws(
    () => draftSlotPause(on, { action: 'recordDownTime', slotId: SLOT }),
    /already recorded/u,
  );
  assert.throws(() => choose(tracked, 'stopDownTime'), /nothing to remove/u);
  const twice = attempt([...choose(tracked), choose(tracked).at(-1)]);
  assert.notEqual(twice.status, 'applied');
  assert.match((twice as { message: string }).message, /already recorded/u);
});

test('the sentence says what is charged, how late, and whose right it is', () => {
  const [target] = slotPauseTargets(apply(tracked));
  const words = slotPauseSentence(target!);
  assert.match(
    words,
    /That time is not charged by the price rules that charge/u,
  );
  assert.match(words, /up to 2 days late by whoever may hand over/u);
  assert.match(
    words,
    /up to 31 days late by whoever also has “Correct Visit hand-overs and returns”/u,
  );
  assert.match(words, /An invoice that is issued already does not change/u);
  assert.match(
    words,
    /Both rights exist already, and nobody gets a new one\./u,
  );
  assert.equal(
    changeMemberTitle(choose(tracked).at(-1) as never),
    'Records when a booked record did not work, and does not charge it',
  );
});

const targetsOf = (app: Authored) =>
  customizationTargets(normalizeApplicationPackage(app) as never);

test('the form and the assistant draft the same change', async () => {
  const app = apply(tracked);
  const drafted: unknown[] = [];
  const service = {
    history: () => Promise.resolve([]),
    list: () => Promise.resolve([]),
    release: () => Promise.resolve(app),
    targets: () => Promise.resolve(targetsOf(app)),
    draft: (patch: unknown) => {
      drafted.push(patch);
      return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
    },
  } as unknown as CustomizeScreenService;
  await renderCustomizeScreen(service, 'http://local/?customize', {
    action: 'draft',
    kind: 'addBookingSlotTasks',
    slotId: SLOT,
    downTimeAction: 'recordDownTime',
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
        bookingSlotTasks: { action: 'recordDownTime', slotId: SLOT },
      },
    },
  ];
  const model: DraftingModel = {
    modelId: 'pause-rent-scripted',
    next: () =>
      Promise.resolve({
        text: '',
        toolCalls: [{ id: 'call', ...answers.shift()! }],
      }),
  };
  const ai = await draftPatchFromRequest(
    model,
    'Do not charge the time a tool did not work',
    targetsOf(app),
  );
  assert.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
  const parsed = parseCustomizationPatch(drafted[0]);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  assert.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
  assert.deepEqual(parsed.patch, choose(tracked).at(-1));
});

test('the approver reads the same sentence the form shows, and what stops', () => {
  const said = (from: Authored, to: Authored) =>
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: normalizeApplicationPackage(from),
        to: normalizeApplicationPackage(to),
      } as never),
    );
  const [plain, on] = [apply(tracked), apply(choose(tracked))];
  const [target] = slotPauseTargets(plain);
  const sentence = JSON.stringify(slotPauseSentence(target!)).slice(1, -1);
  assert.ok(said(plain, on).includes(sentence), said(plain, on));
  assert.match(said(on, plain), /Nobody can record any more/u);
  assert.ok(!said(plain, plain).includes('did not work'));
});

test('the charge can stop before the return: two Tasks, no right, the same bytes elsewhere, and off again', () => {
  const [before, app] = [apply(tracked), apply(allowStop(tracked))];
  const start = op(app, `${ns}operation.custom_visit_tool_start`);
  assert.deepEqual(app.permissions, before.permissions, 'a right was made');
  for (const [id, operation] of [
    [STOP.stopOperationId, 'pause'],
    [STOP.goOnOperationId, 'resume'],
  ] as const) {
    assert.deepEqual(op(app, id).booking, {
      ...start.booking,
      operation,
      records: 'chargeStops',
    });
    assert.deepEqual(op(app, id).permission, start.permission);
  }
  const mine = Object.values(STOP) as string[];
  assert.deepEqual(
    (app.operations as Authored[]).filter((o) => !mine.includes(o.operationId)),
    before.operations,
  );
  assert.deepEqual(page(app).slice(0, -2), page(before));
  assert.ok(release(app));
  assert.ok(release(apply(allowStop(choose(visits(true))))));
  const off = apply(allowStop(allowStop(tracked), 'removeChargeStop'));
  assert.deepEqual(page(off), page(before));
  assert.ok(release(off));
  assert.ok(
    release(
      apply(allowStop(allowStop(allowStop(tracked), 'removeChargeStop'))),
    ),
  );
});

test('a stop beside a rule that charges to the agreed end is refused, whichever came first; down time beside it is not', () => {
  const agreed = rule(tracked, 'agreedEnd');
  assert.ok(release(apply(choose(agreed))));
  assert.throws(() => allowStop(agreed), /charges a Visit to the agreed end/u);
  const member = allowStop(tracked).at(-1);
  const first = attempt([...agreed, member]);
  assert.match((first as { message: string }).message, /to the agreed end/u);
  const second = attempt([...tracked, member, ...agreed.slice(tracked.length)]);
  assert.match(
    (second as { message: string }).message,
    /can stop before the return\. This rule charges to the agreed end/u,
  );
  const forged = apply(agreed);
  const plain = apply(allowStop(tracked));
  for (const id of Object.values(STOP))
    (forged.operations as Authored[]).push(op(plain, id));
  assert.throws(() => release(forged), /is not charged for time after it/u);
  assert.ok(release(apply(allowStop(rule(tracked, 'use')))));
});

test('the form, the assistant and the approver share the stop', async () => {
  const app = apply(tracked);
  const drafted: unknown[] = [];
  const service = {
    history: () => Promise.resolve([]),
    list: () => Promise.resolve([]),
    release: () => Promise.resolve(app),
    targets: () => Promise.resolve(targetsOf(app)),
    draft: (patch: unknown) => {
      drafted.push(patch);
      return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
    },
  } as unknown as CustomizeScreenService;
  await renderCustomizeScreen(service, 'http://local/?customize', {
    action: 'draft',
    kind: 'addBookingSlotTasks',
    slotId: SLOT,
    chargeStopAction: 'allowChargeStop',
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
        bookingSlotTasks: { action: 'allowChargeStop', slotId: SLOT },
      },
    },
  ];
  const ai = await draftPatchFromRequest(
    {
      modelId: 'charge-stop-scripted',
      next: () =>
        Promise.resolve({
          text: '',
          toolCalls: [{ id: 'call', ...answers.shift()! }],
        }),
    },
    'Stop charging when the customer is done, before we fetch the tool',
    targetsOf(app),
  );
  assert.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
  const parsed = parseCustomizationPatch(drafted[0]);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  assert.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
  assert.deepEqual(parsed.patch, allowStop(tracked).at(-1));
  const [target] = slotStopTargets(app);
  const text = JSON.stringify(
    renderReleaseDiff({
      diff: { changes: [] },
      storage: [],
      from: normalizeApplicationPackage(app),
      to: normalizeApplicationPackage(apply(allowStop(tracked))),
    } as never),
  );
  assert.ok(
    text.includes(JSON.stringify(slotStopSentence(target!)).slice(1, -1)),
    text,
  );
});
