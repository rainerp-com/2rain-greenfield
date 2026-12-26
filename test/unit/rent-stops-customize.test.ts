/**
 * RENT-STOPS-1: `addBookingSlotTasks` with `moments` lets a person record that
 * what is booked was collected, and put a stop and a collection right. The form,
 * the drafter and the approver's text share one catalog and one sentence; it
 * makes no right. And a follow rule that goes by the stop of such a role.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  BOOKING_MOMENTS_OPERATION_READER,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { draftBookedRecord } from '../../packages/customization/src/booked-record-draft.js';
import {
  draftSlotMoments,
  slotMomentsIds,
  slotMomentsSentence,
  slotMomentsTargets,
} from '../../packages/customization/src/booking-slot-moments.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  draftPriceRule,
  draftSlotStop,
  parseCustomizationPatch,
  slotStopTargets,
  type CustomizationPatch,
  type DraftingModel,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { bookingPlaceNames } from '../../packages/canonical-model/src/booking-binding-schema.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import type { Authored } from '../helpers/open-item-fixture.js';
import { button, id } from '../helpers/record-follows-fixture.js';
import { parsed, stopJobs, stopRule } from '../helpers/stop-jobs.js';

const ns = 'northstar.app:';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Authored;
const SLOT = `${ns}slot.custom_visit_tool`;
const IDS = slotMomentsIds(SLOT);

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
const refusal = (chain: readonly unknown[]): string => {
  const result = attempt(chain);
  assert.notEqual(result.status, 'applied');
  return (result as { message: string }).message;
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
const allow = (
  chain: readonly unknown[],
  names: Record<string, string> = {},
) => [
  ...chain,
  draftSlotMoments(slotMomentsTargets(apply(chain)), {
    action: 'allowCollection',
    slotId: SLOT,
    ...names,
  }),
];
const remove = (chain: readonly unknown[]) => [
  ...chain,
  draftSlotMoments(slotMomentsTargets(apply(chain)), {
    action: 'removeCollection',
    slotId: SLOT,
  }),
];
const stoppable = (chain: readonly unknown[]) => [
  ...chain,
  draftSlotStop(slotStopTargets(apply(chain)), {
    action: 'allowChargeStop',
    slotId: SLOT,
  }),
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
const targetsOf = (app: Authored) =>
  customizationTargets(normalizeApplicationPackage(app) as never);

test('it adds two operations under rights that exist, and touches nothing else', () => {
  const [before, app] = [apply(tracked), apply(allow(tracked))];
  const at = (verb: string) =>
    op(app, `${ns}operation.custom_visit_tool_${verb}`);
  assert.deepEqual(app.permissions, before.permissions, 'a right was made');
  // Whoever may record the return says that it is on its way.
  assert.deepEqual(
    op(app, IDS.collectOperationId).permission,
    at('return').permission,
  );
  assert.equal(
    op(app, IDS.correctOperationId).permission.targetId,
    at('start').booking.stewardPermission,
  );
  const mine = Object.values(IDS) as string[];
  for (const id of mine) {
    assert.equal(op(app, id).confirmation, 'humanRequired');
    assert.equal(op(app, id).booking.records, 'moments');
  }
  assert.deepEqual(
    (app.operations as Authored[]).filter((o) => !mine.includes(o.operationId)),
    before.operations,
  );
  assert.deepEqual(
    page(app)
      .slice(0, page(before).length)
      .map((a) => a.actionId),
    page(before).map((a) => a.actionId),
  );
  for (const key of ['entities', 'queries', 'fields', 'relations'])
    assert.deepEqual(app[key], before[key], key);
  assert.ok(
    JSON.stringify(release(app)).includes(
      `"minimumVersion":${String(BOOKING_MOMENTS_OPERATION_READER)}`,
    ),
  );
  // Left alone, a design has the bytes it had, and an older reader reads it.
  assert.ok(!JSON.stringify(release(before)).includes('"records":"moments"'));
  assert.ok(
    !JSON.stringify(release(before)).includes(
      `"minimumVersion":${String(BOOKING_MOMENTS_OPERATION_READER)}`,
    ),
  );
});

test('units that are stock have it too; taken off and chosen again, the same comes back', () => {
  const stock = apply(allow(visits(true)));
  for (const id of Object.values(IDS))
    assert.equal(op(stock, id).booking.stock, undefined);
  assert.ok(release(stock));
  const off = apply(remove(allow(tracked)));
  assert.deepEqual(page(off), page(apply(tracked)));
  for (const id of Object.values(IDS))
    assert.equal(op(off, id).lifecycle, 'retired');
  assert.ok(release(off));
  const again = apply(allow(remove(allow(tracked))));
  assert.deepEqual(page(again), page(apply(allow(tracked))));
  assert.ok(release(again));
});

test('a rule that does not charge by the use is refused beside it, whichever came first', () => {
  for (const by of ['dates', 'agreedEnd'] as const) {
    const ruled = rule(tracked, by);
    assert.throws(() => allow(ruled), /“Daily”/u, by);
    const member = allow(tracked).at(-1);
    assert.match(refusal([...ruled, member]), /“Daily”/u, by);
    const bound = ruled.slice(tracked.length);
    assert.match(refusal([...tracked, member, ...bound]), /Visit/u, by);
    // The compiler, for a definition no door made.
    const forged = apply(ruled);
    for (const id of Object.values(IDS))
      (forged.operations as Authored[]).push(op(apply(allow(tracked)), id));
    assert.throws(() => release(forged));
  }
  for (const chain of [
    allow(rule(tracked, 'use')),
    rule(allow(tracked), 'use'),
  ])
    assert.ok(release(apply(chain)));
});

test('what cannot be chosen is refused in words', () => {
  assert.throws(
    () => draftSlotMoments([], { action: 'allowCollection', slotId: SLOT }),
    /No booking role tracks hand-over and return yet/u,
  );
  assert.throws(() => allow(allow(tracked)), /can already be collected/u);
  assert.throws(() => remove(tracked), /nothing to remove/u);
});

test('the sentence names the order, whose rights they are and the company’s own places', () => {
  const own = { placeOut: 'On site', placeHome: 'Workshop' };
  const app = apply(allow(tracked, own));
  const [target] = slotMomentsTargets(app);
  assert.deepEqual(
    target!.allowed,
    bookingPlaceNames({ places: { out: 'On site', home: 'Workshop' } }),
  );
  const words = slotMomentsSentence(target!, target!.allowed!);
  assert.match(words, /“On site”, “On its way back” or “Workshop”/u);
  assert.match(words, /The order is out, stopped, collected, back/u);
  assert.match(words, /Whoever may record its return may record it\./u);
  assert.match(words, /“Correct Visit hand-overs and returns”/u);
  assert.match(words, /Nobody gets a new right/u);
  const said = (from: Authored, to: Authored) =>
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: normalizeApplicationPackage(from),
        to: normalizeApplicationPackage(to),
      } as never),
    );
  const plain = apply(tracked);
  assert.ok(said(plain, app).includes(JSON.stringify(words).slice(1, -1)));
  assert.match(said(app, plain), /Nobody can record any more/u);
  assert.ok(!said(plain, plain).includes('on its way back'));
});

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
    momentsAction: 'allowCollection',
    placeOut: 'On site',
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
          action: 'allowCollection',
          slotId: SLOT,
          placeOut: 'On site',
        },
      },
    },
  ];
  const model: DraftingModel = {
    modelId: 'rent-stops-scripted',
    next: () =>
      Promise.resolve({
        text: '',
        toolCalls: [{ id: 'call', ...answers.shift()! }],
      }),
  };
  const ai = await draftPatchFromRequest(
    model,
    'A driver fetches the tool before it is back',
    targetsOf(app),
  );
  assert.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
  const read = parseCustomizationPatch(drafted[0]);
  assert.ok(read.status === 'parsed', JSON.stringify(read));
  assert.equal(JSON.stringify(ai.patch), JSON.stringify(read.patch));
  assert.deepEqual(read.patch, allow(tracked, { placeOut: 'On site' }).at(-1));
});

test('a rule goes by the stop only of what can be stopped, and one stop makes one job of a type', () => {
  const loans = members(
    draftBookedRecord(base, {
      label: 'Loan',
      customer: { target: `${ns}entity.party`, label: 'Customer' },
      booked: { newLabel: 'Machine' },
    }),
  );
  const slot = `${ns}slot.custom_loan_machine`;
  const jobs = stopJobs('loan', slot);
  const chain = [
    ...loans,
    draftSlotStop(slotStopTargets(apply(loans)), {
      action: 'allowChargeStop',
      slotId: slot,
    }),
    ...jobs,
  ];
  const app = apply(chain);
  assert.deepEqual(
    (app.recordFollowers as Authored[]).map((one) => one.date.stopOf),
    [slot, slot],
  );
  assert.ok(release(app));
  assert.match(
    refusal([...loans, ...jobs]),
    /whose charge can stop before its return\. Let it stop first\./u,
  );
  // A second button of the same type, told apart by a choice, by the same stop.
  const way = (option: string) => id('option', `fetch_way_${option}`);
  const twice = parsed([
    {
      kind: 'addField',
      entity: id('entity', 'fetch'),
      field: { label: 'Way', type: 'choice', options: ['Out', 'Back'] },
    },
    button(
      'Fetch once more',
      'loan',
      'fetch',
      undefined,
      {
        mark: {
          field: id('field', 'fetch_way'),
          option: way('back'),
          first: way('out'),
        },
      },
      'hire',
    ),
  ]);
  assert.ok(apply([...chain, ...twice]));
  const second = parsed([
    {
      ...stopRule('loan', 'fetch', { stopOf: slot }),
      madeBy: id('operation', 'loan_fetch_as_custom_fetch_way_back_generate'),
    },
  ]);
  assert.match(
    refusal([...chain, ...twice, ...second]),
    /^Each stop already has a Fetch \(Back\) of the same type\. Two would send somebody twice for one thing/u,
  );
});
