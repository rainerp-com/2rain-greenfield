/**
 * UNIT-STOCK-2: "Stock moved by <role>" in Customize. The form, the assistant's
 * drafter and the compiler agree on what a role may move; every refusal is a
 * sentence; removing the setting and making it again leaves the same release.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  customizationTargets,
  customPermissionBindings,
  draftBookableResource,
  draftBookingSlot,
  draftPatchFromRequest,
  draftSlotStock,
  draftStockedBooking,
  matchesLinkedDocument,
  parseCustomizationPatch,
  preparePatchForRecording,
  renderReleaseDiff,
  SLOT_STOCK_SENTENCES,
  slotStockRevision,
  slotStockSentence,
  slotStockTargets,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { SET_STOCK_PLACE_OPERATION_READER } from '../../packages/canonical-model/src/link-set.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { pinnedCatalog } from '../../packages/operations-agent/src/catalog.js';
import { applySlotStock } from '../../packages/customization/src/booking-slot-stock.js';
import { holdsClosedPart } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { changeMemberKindEffects } from '../../packages/customization/src/change-member.js';
import { describeDrafterKind } from '../../packages/customization/src/ai-draft-kinds.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { personFacingRefusal } from '../../packages/runtime/src/refusal-sentences.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import type { Authored } from '../helpers/open-item-fixture.js';

const ns = 'northstar.app:';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Authored;
const [unit, visit, errand] = ['tool', 'visit', 'errand'].map(
  (local) => `${ns}entity.custom_${local}`,
) as [string, string, string];
const at = (name: string) => `${ns}relation.custom_tool_${name}`;
const [item, home, away] = [at('stock_item'), at('kept_at'), at('out_at')];
/** LOT-SERIAL-2: its own number is its name, unless another field is chosen. */
const NAME = `${ns}field.custom_tool_name`;
const SLOT = `${ns}slot.custom_visit_tool`;
const MOVE = `${ns}operation.custom_visit_tool_move_stock`;

const record = (label: string, company = true) => ({
  kind: 'addRecordType',
  label,
  ...(company ? { companyOwnership: 'entityOwned' } : {}),
  fields: [{ label: 'Name', type: 'text' }],
});
const links = (required = true) =>
  [
    ['Stock item', 'item'],
    ['Kept at', 'location'],
    ['Out at', 'location'],
  ].map(([label, target]) => ({
    kind: 'addLink',
    entity: unit,
    label,
    target: `${ns}entity.${target}`,
    required,
  }));
const apply = (chain: readonly unknown[]) => {
  const result = applyCustomizationPatches(
    base,
    chain as CustomizationPatch[],
    undefined,
    true,
  );
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 700));
  return (result as { authored: Authored }).authored;
};
const refusal = (chain: readonly unknown[]) => {
  const result = applyCustomizationPatches(
    base,
    chain as CustomizationPatch[],
    undefined,
    true,
  );
  assert.notEqual(result.status, 'applied', 'the change was accepted');
  return (result as { message: string }).message;
};
/** The chain with one more role of `owner` booking the tool. */
const role = (
  chain: readonly unknown[],
  owner: string,
  name: string,
  fulfilment: 'tracked' | 'scheduled' = 'tracked',
) => {
  const app = apply(chain) as never;
  const resources = bookableResourceTargets(app);
  const declared = resources.find((r) => r.entityId === unit)?.declared
    ? []
    : [
        draftBookableResource(resources, {
          kind: 'declareBookableResource',
          bookableResource: { action: 'declare', entityId: unit },
        }),
      ];
  return [
    ...chain,
    ...declared,
    draftBookingSlot(
      resources,
      bookingOwnerTargets(app),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: owner,
          resourceEntityId: unit,
          role: name.toLowerCase().replaceAll(' ', '_'),
          roleLabel: name,
          fulfilment,
        },
      },
      declared,
    ),
  ];
};
const types = [record('Tool'), ...links(), record('Visit'), record('Errand')];
const chain = role(types, visit, 'Tool');
const LINK = {
  action: 'linkStock',
  slotId: SLOT,
  item,
  location: home,
  outLocation: away,
} as const;
const linked = [
  ...chain,
  ...draftSlotStock(slotStockTargets(apply(chain)), LINK),
];
const release = (
  app: Authored,
  previous = readCompiledRelease('apps/web/release/app.compiled'),
) => {
  const authored = { ...app, package: base.package };
  return nextPlatformRelease(
    previous,
    authored,
    customPermissionBindings(authored),
  );
};
const op = (app: Authored, id: string): Authored =>
  (app.operations as Authored[]).find((o) => o.operationId === id)!;
const targetsOf = (app: Authored) =>
  customizationTargets(normalizeApplicationPackage(app) as never);

test('a linked role declares its own stock operation and permission, and compiles', () => {
  const app = apply(linked);
  const start = `${ns}operation.custom_visit_tool_start`;
  const back = `${ns}operation.custom_visit_tool_return`;
  assert.deepEqual(op(app, MOVE).documentPosting, {
    bindingVersion: 'documentStock/v6',
    engine: 'northstar.inventory:capability.posting',
    effect: 'transfer',
    costing: 'quantityOnly',
    header: { entity: unit },
    roles: { item, location: home, outLocation: away, trackingNumber: NAME },
    options: {},
    custody: { slotId: SLOT, out: start, back },
  });
  for (const id of [start, back])
    assert.deepEqual(op(app, id).booking.stock, { operationId: MOVE });
  // Its own permission, on the booked record: handing over never means it.
  assert.notEqual(
    op(app, MOVE).permission.targetId,
    op(app, start).permission.targetId,
  );
  assert.ok(release(app));
});

test('changing the links, removing them and making them again', () => {
  const targets = slotStockTargets(apply(linked));
  assert.deepEqual(targets[0]!.linked, {
    item,
    location: home,
    outLocation: away,
    trackingNumber: NAME,
  });
  const swapped = [
    ...linked,
    ...draftSlotStock(targets, { ...LINK, location: away, outLocation: home }),
  ];
  assert.deepEqual(op(apply(swapped), MOVE).documentPosting.roles, {
    item,
    location: away,
    outLocation: home,
    trackingNumber: NAME,
  });
  assert.match(
    refusal([...linked, ...draftSlotStock(targets, LINK)]),
    /already moves this stock between these places/u,
  );
  const removed = [
    ...linked,
    ...draftSlotStock(targets, { action: 'unlinkStock', slotId: SLOT }),
  ];
  const app = apply(removed);
  assert.equal(op(app, MOVE).lifecycle, 'retired');
  assert.equal(
    op(app, `${ns}operation.custom_visit_tool_start`).booking.stock,
    undefined,
  );
  // Over the live release that had it: no stored field may have to shrink,
  // even when no other action of the app moves stock.
  const live = release(apply(linked));
  assert.ok(release(app, live as never));
  const again = apply([
    ...removed,
    ...draftSlotStock(slotStockTargets(app), LINK),
  ]);
  assert.deepEqual(op(again, MOVE), op(apply(linked), MOVE));
  assert.throws(
    () =>
      draftSlotStock(slotStockTargets(app), {
        action: 'unlinkStock',
        slotId: SLOT,
      }),
    /moves no stock, so there is nothing to remove/u,
  );
});

test('every role that hands the same record over is linked with it; one left out is refused by the compiler', () => {
  const two = role(chain, errand, 'Loan');
  const targets = slotStockTargets(apply(two));
  const t = targets.find((x) => x.slotId === SLOT)!;
  assert.deepEqual(
    t.together.map((r) => r.role),
    ['Loan'],
  );
  const members = draftSlotStock(targets, LINK);
  assert.equal(members.length, 2);
  assert.ok(release(apply([...two, ...members])));
  assert.throws(
    () => release(apply([...two, members[0]!])),
    /Every role that hands this unit over moves its stock/u,
  );
});

test('what cannot be linked says why, in the form and again when applied', () => {
  const sent = (on: readonly unknown[], stock: Record<string, string>) => {
    const choices = {
      stock: {
        operationId: MOVE,
        permissionId: MOVE.replace(':operation.', ':permission.'),
        item,
        location: home,
        outLocation: away,
        ...stock,
      },
    };
    return refusal([
      ...on,
      {
        kind: 'addBookingSlotTasks',
        slotId: SLOT,
        revision: slotStockRevision(SLOT, choices),
        choices,
      },
    ]);
  };
  const cases: [readonly unknown[], string][] = [
    [
      role(
        [record('Tool'), ...links().slice(1), record('Visit')],
        visit,
        'Tool',
      ),
      SLOT_STOCK_SENTENCES.item('Tool'),
    ],
    [
      role(
        [record('Tool'), ...links().slice(0, 2), record('Visit')],
        visit,
        'Tool',
      ),
      SLOT_STOCK_SENTENCES.places('Tool'),
    ],
    [
      role([record('Tool', false), ...links(), record('Visit')], visit, 'Tool'),
      SLOT_STOCK_SENTENCES.company('Tool'),
    ],
  ];
  for (const [on, sentence] of cases) {
    const targets = slotStockTargets(apply(on));
    assert.equal(targets[0]!.problem, sentence);
    assert.throws(() => draftSlotStock(targets, LINK), { message: sentence });
    assert.ok(sent(on, {}).startsWith(sentence), sent(on, {}));
  }
  const scheduled = role(types, visit, 'Tool', 'scheduled');
  assert.deepEqual(slotStockTargets(apply(scheduled)), []);
  assert.match(sent(scheduled, {}), /records neither/u);
  const targets = slotStockTargets(apply(chain));
  for (const [choice, words] of [
    [{ outLocation: home }, /Choose two different links/u],
    [{ item: home }, /says which item it is: Stock item/u],
    [{ location: item }, /links of Tool to Locations: Kept at, Out at/u],
  ] as const) {
    assert.throws(() => draftSlotStock(targets, { ...LINK, ...choice }), words);
    assert.match(sent(chain, choice), words);
  }
});

test('MOVE-IN-BOOKS-1: the place may be changed on a saved record, only where the owner says so', () => {
  const PLACE = `${ns}operation.custom_tool_kept_at_change_place`;
  const targets = slotStockTargets(apply(linked));
  // Without the choice nothing is made: the same members, the same bytes.
  assert.equal(op(apply(linked), PLACE), undefined);
  const chosen = [
    ...linked,
    ...draftSlotStock(targets, { ...LINK, placeChanges: true }),
  ];
  const app = apply(chosen);
  const made = op(app, PLACE);
  assert.equal(made.effect.relationId, home);
  assert.equal(made.confirmation, 'humanRequired');
  // No right of its own: whoever may edit the record.
  assert.equal(
    made.permission.targetId,
    op(app, `${ns}operation.custom_tool_update`).permission.targetId,
  );
  assert.equal(slotStockTargets(app)[0]!.linked!.placeChanges, true);
  // A required link that is this place compiles, for a program that asks.
  const rung = (of: Authored) =>
    parseCompiledApplication(
      release(of),
    ).application.compiled.bundle.releaseManifest.projections.find(
      (projection) =>
        projection.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.ok(
    rung(app) >= SET_STOCK_PLACE_OPERATION_READER,
    'an older program would change the place and not ask about the stock',
  );
  assert.ok(rung(apply(linked)) < SET_STOCK_PLACE_OPERATION_READER);
  const said = (from: Authored, to: Authored) =>
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: normalizeApplicationPackage(from),
        to: normalizeApplicationPackage(to),
      } as never),
    );
  assert.match(
    said(apply(linked), app),
    /Whoever may edit a Tool may change its “Kept at” after it was saved/u,
  );
  // Taken back, and taken off with the stock itself.
  const fixed = apply([
    ...chosen,
    ...draftSlotStock(slotStockTargets(app), LINK),
  ]);
  assert.equal(op(fixed, PLACE).lifecycle, 'retired');
  assert.match(said(app, fixed), /can no longer be changed/u);
  const unlinked = apply([
    ...chosen,
    ...draftSlotStock(slotStockTargets(app), {
      action: 'unlinkStock',
      slotId: SLOT,
    }),
  ]);
  assert.equal(op(unlinked, PLACE).lifecycle, 'retired');
  assert.ok(release(unlinked, release(app) as never));
  // Another link as the place: the first one is fixed again.
  const swapped = apply([
    ...chosen,
    ...draftSlotStock(slotStockTargets(app), {
      ...LINK,
      location: away,
      outLocation: home,
      placeChanges: true,
    }),
  ]);
  assert.equal(op(swapped, PLACE).lifecycle, 'retired');
  assert.ok(op(swapped, `${ns}operation.custom_tool_out_at_change_place`));
});

test('MOVE-IN-BOOKS-1: the assistant does not offer the change, which its card cannot explain', () => {
  const [choice] = draftSlotStock(slotStockTargets(apply(linked)), {
    ...LINK,
    placeChanges: true,
  });
  const { compiled } = parseCompiledApplication(
    release(apply([...linked, choice])),
  ).application;
  const payloads = compiled.bundle.artifacts.flatMap((artifact) =>
    artifact.artifactKind === 'projectionChunk'
      ? [
          JSON.parse(
            new TextDecoder().decode(artifact.canonicalBytes),
          ) as Authored,
        ]
      : [],
  );
  const payload = (kind: string) => ({
    payload: payloads.find((one) => one.kind === kind)!,
  });
  const offered = pinnedCatalog({
    projections: {
      agent: payload('agentDiscoveryPayload'),
      operation: payload('operationCatalogPayload'),
      query: payload('queryCatalogPayload'),
      surface: payload('surfaceManifestPayload'),
    },
  } as never);
  const ids = offered.operations.map((o) => o.operationId);
  assert.ok(ids.includes(`${ns}operation.custom_tool_update`));
  assert.ok(!ids.includes(`${ns}operation.custom_tool_kept_at_change_place`));
});

test('MOVE-IN-BOOKS-1: one choice for a record that two roles hand over, and no other required link', () => {
  const two = role(chain, errand, 'Loan');
  const both = [...two, ...draftSlotStock(slotStockTargets(apply(two)), LINK)];
  const one = draftSlotStock(slotStockTargets(apply(both)), {
    ...LINK,
    placeChanges: true,
  });
  assert.equal(one.length, 1);
  assert.ok(release(apply([...both, ...one])));
  // The writer asks the stock for this link only, so no other one may move.
  const app = apply([...both, ...one]);
  const wrong = structuredClone(app);
  op(
    wrong,
    `${ns}operation.custom_tool_kept_at_change_place`,
  ).effect.relationId = item;
  assert.throws(() => release(wrong), /COMPILER_SET_RELATION_UNSUPPORTED/u);
});

test('MOVE-IN-BOOKS-1: a place that a booking rule chooses by gets no such operation', () => {
  const ruled = apply(linked);
  op(
    ruled,
    `${ns}operation.custom_visit_tool_start`,
  ).booking.resourceEligibility = { relationId: home };
  const [choice] = draftSlotStock(slotStockTargets(apply(linked)), {
    ...LINK,
    placeChanges: true,
  });
  const refused = applySlotStock(ruled, SLOT, choice!.choices as never, 'Tool');
  assert.match(
    String(refused?.sentence),
    /because a booking rule chooses by it/u,
  );
});

test('MOVE-IN-BOOKS-1: the choice stays closed for a signed-in owner, alone and in a set', () => {
  const [choice] = draftSlotStock(slotStockTargets(apply(linked)), {
    ...LINK,
    placeChanges: true,
  });
  assert.equal(holdsClosedPart(choice as never), true);
  const [plain] = draftSlotStock(slotStockTargets(apply(chain)), LINK);
  assert.equal(holdsClosedPart(plain as never), false);
});

test('UNIT-LINK-LATER-1: a type already in use, whose links may be empty, is linked and says what an empty one means', async () => {
  // The links are added after the type and its booking exist, so the change
  // that makes them cannot require them.
  const existing = [
    ...role([record('Tool'), record('Visit')], visit, 'Tool'),
    ...links(false),
  ];
  const app = apply(existing);
  const targets = slotStockTargets(app);
  assert.equal(targets[0]!.problem, undefined);
  assert.deepEqual(
    [...targets[0]!.items, ...targets[0]!.locations].map((l) => [
      l.label,
      l.mayBeEmpty,
    ]),
    [
      ['Stock item', true],
      ['Kept at', true],
      ['Out at', true],
    ],
  );
  const { drafted, page } = screen(app);
  const words =
    /A Tool with an empty “Stock item” or “Kept at” or “Out at” cannot be handed over until it is filled in\./u;
  assert.match(slotStockSentence(targets[0]!), words);
  await page({
    action: 'draft',
    kind: 'addBookingSlotTasks',
    slotId: SLOT,
    stockAction: 'linkStock',
    stockItem: item,
    stockLocation: home,
    stockOutLocation: away,
  });
  const members = draftSlotStock(targets, LINK);
  assert.deepEqual(drafted, members);
  const on = apply([...existing, ...members]);
  assert.ok(release(on));
  // Not a storage change: the links stay optional.
  for (const id of [item, home, away])
    assert.equal(
      (on.relations as Authored[]).find((r) => r.relationId === id)!.required,
      false,
    );
  const said = (from: Authored, to: Authored) =>
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: normalizeApplicationPackage(from),
        to: normalizeApplicationPackage(to),
      } as never),
    );
  assert.match(said(app, on), words);
  assert.match(
    said(app, on),
    /A Tool already handed over when this goes live is not moved/u,
  );
  // BATCH-253: the approver learns what it means for the units there are.
  const already =
    /Records of Tool that exist already and have one empty cannot be handed over at all for now: no page can fill it in on them yet\./u;
  assert.match(slotStockSentence(targets[0]!), already);
  assert.match(said(app, on), already);
  // Links that are never empty need no such warning.
  assert.doesNotMatch(said(apply(chain), apply(linked)), /with an empty/u);
});

test('UNIT-LINK-LATER-1: the assistant reads that a listed link may be left empty', () => {
  const guidance = describeDrafterKind('addBookingSlotTasks');
  assert.doesNotMatch(guidance, /must be required|listed required link/u);
  assert.match(
    guidance,
    /may be one a record can leave empty; such a record cannot be handed over/u,
  );
  assert.match(guidance, /exists already a new link must be optional/u);
});

test('UNIT-LINK-LATER-1: each empty link has its own words for the person', () => {
  for (const [code, words] of [
    ['stockItemEmpty', /does not say which item it is in stock/u],
    ['stockLocationEmpty', /does not say where it sits when it is available/u],
    ['stockOutLocationEmpty', /does not say where it is when it is out/u],
  ] as const) {
    const said = personFacingRefusal(new Error(`booking.${code}`), {
      operation: 'start',
    });
    assert.match(String(said?.sentence), words);
    assert.match(String(said?.sentence), /Nothing was changed\./u);
  }
});

/** The screen over this application; `drafted` is what it sends on. */
function screen(app: Authored) {
  const drafted: unknown[] = [];
  const service = {
    status: () =>
      Promise.resolve({ activeReleaseId: null, patches: [], releases: [] }),
    targets: () => Promise.resolve(targetsOf(app)),
    draft: (patch: unknown) => {
      drafted.push(patch);
      return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
    },
  } as unknown as CustomizeScreenService;
  return {
    drafted,
    page: (form: Record<string, string> | null) =>
      renderCustomizeScreen(service, 'http://local/?customize', form),
  };
}

test('the form and the assistant draft the same change', async () => {
  const app = apply(chain);
  const { drafted, page } = screen(app);
  await page({
    action: 'draft',
    kind: 'addBookingSlotTasks',
    slotId: SLOT,
    stockAction: 'linkStock',
    stockItem: item,
    stockLocation: home,
    stockOutLocation: away,
  });
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addBookingSlotTasks'] },
    },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: { kind: 'addBookingSlotTasks', bookingSlotTasks: LINK },
    },
  ];
  const model: DraftingModel = {
    modelId: 'unit-stock-scripted',
    next: () =>
      Promise.resolve({
        text: '',
        toolCalls: [{ id: 'call', ...answers.shift()! }],
      }),
  };
  const ai = await draftPatchFromRequest(model, 'Move stock', targetsOf(app));
  assert.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
  const parsed = parseCustomizationPatch(drafted[0]);
  assert.ok(parsed.status === 'parsed');
  assert.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
  assert.deepEqual(changeMemberKindEffects(parsed.patch), [
    'permission',
    'stock',
  ]);
});

test('the form for a booking makes the record bookable and adds a tracked role', async () => {
  const { drafted, page } = screen(apply(types));
  await page({
    action: 'draft',
    kind: 'declareBookingSlot',
    bookOwner: visit,
    bookResource: unit,
    roleLabel: 'Tool',
    tracked: 'on',
    lateDays: '0',
  });
  assert.deepEqual(drafted[0], {
    kind: 'changeSet',
    patches: chain.slice(types.length),
  });
});

test('a reviewer reads what the change moves, and what it stops', () => {
  const said = (from: Authored, to: Authored) =>
    renderReleaseDiff({
      diff: { changes: [] },
      storage: [],
      from: normalizeApplicationPackage(from),
      to: normalizeApplicationPackage(to),
    } as never);
  const [plain, on] = [apply(chain), apply(linked)];
  const text = JSON.stringify(said(plain, on));
  assert.match(text, /“Hand over Tool” also moves one of the Tool's “/u);
  assert.match(text, /The value of stock does not change/u);
  // A first link waits for nothing, and says what happens to a unit already out.
  assert.doesNotMatch(text, /cannot go live|old setting/u);
  assert.match(
    text,
    /A Tool already handed over when this goes live is not moved: stock keeps counting it where it was, and its return moves no stock\./u,
  );
  const swapped = apply([
    ...linked,
    ...draftSlotStock(slotStockTargets(on), {
      ...LINK,
      location: away,
      outLocation: home,
    }),
  ]);
  const changed = JSON.stringify(said(on, swapped));
  assert.match(
    changed,
    /This cannot go live while such a Tool is handed over under the old setting\./u,
  );
  assert.doesNotMatch(changed, /already handed over when this goes live/u);
  assert.match(
    JSON.stringify(said(on, plain)),
    /no longer move stock\. This cannot go live while a Tool is handed over/u,
  );
});

test('the Builder design "Bookings that move stock" makes the whole booking, compiles, and is read back only as drafted', () => {
  const names = {
    record: 'Tool',
    itemLink: 'Stock item',
    homeLink: 'Kept at',
    outLink: 'Out at',
  };
  const design = draftStockedBooking(base, 'Visit', names);
  assert.ok(design?.kind === 'changeSet');
  assert.deepEqual(
    design.patches.map((p) => p.kind),
    [
      'addRecordType',
      'addLink',
      'addLink',
      'addLink',
      'addRecordType',
      'declareBookableResource',
      'declareBookingSlot',
      'addBookingSlotTasks',
    ],
  );
  const app = apply(design.patches);
  assert.ok(release(app));
  assert.deepEqual(op(app, MOVE).documentPosting.roles, {
    item,
    location: home,
    outLocation: away,
    trackingNumber: NAME,
  });
  // Signed as drafted, and nothing else: another place, a dropped stock
  // setting or an extra member is not this design.
  const saved = preparePatchForRecording(design);
  assert.ok(saved.kind === 'changeSet');
  assert.ok(matchesLinkedDocument(base, saved));
  const last = saved.patches.at(-1) as Authored;
  const swapped = structuredClone(last);
  [swapped.choices.stock.location, swapped.choices.stock.outLocation] = [
    away,
    home,
  ];
  for (const patches of [
    [...saved.patches.slice(0, -1), swapped],
    saved.patches.slice(0, -1),
    [...saved.patches, last],
  ])
    assert.equal(
      matchesLinkedDocument(base, { ...saved, patches } as never),
      false,
      'another change passed as the design',
    );
  // BOOKING-TIMES-1: the owner also says how late a move may be recorded. The
  // number is the role's own, is read back with the design, and leaves every
  // other byte as it was; none is the design as it was before.
  const late = draftStockedBooking(base, 'Visit', { ...names, lateDays: 3 });
  assert.ok(late?.kind === 'changeSet');
  const slotOf = (patches: readonly unknown[]) =>
    (patches[6] as { choices: { maxBackdateDays: number } }).choices;
  assert.equal(slotOf(late.patches).maxBackdateDays, 3);
  assert.equal(slotOf(design.patches).maxBackdateDays, 0);
  assert.ok(matchesLinkedDocument(base, preparePatchForRecording(late)));
  assert.deepEqual(
    draftStockedBooking(base, 'Visit', { ...names, lateDays: 0 }),
    design,
  );
  assert.equal(
    draftStockedBooking(base, 'Visit', { ...names, lateDays: 32 }),
    null,
  );
  // Names that are blank, too long, repeated or taken make no design.
  for (const [label, wrong] of [
    [' ', {}],
    ['x'.repeat(81), {}],
    ['Tool', {}],
    ['Visit', { homeLink: 'Out at' }],
    ['Visit', { itemLink: '' }],
  ] as const)
    assert.equal(
      draftStockedBooking(base, label, { ...names, ...wrong }),
      null,
    );
  assert.equal(draftStockedBooking(app, 'Errand', names), null);
});
