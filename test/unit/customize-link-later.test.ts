/**
 * CUSTOMIZE-LINK-LATER: Customize `addLink` on an already-published record
 * type. A later link is optional (existing records keep it empty), replays
 * deterministically, compiles with an additive storage transition, and is
 * drafted by the AI drafter through the same registry entry.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  applyCustomizationPatches,
  checkCreateTimeLinks,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  linkableLaterTypes,
  parseCustomizationPatch,
  renderReleaseDiff,
  REQUIRED_LINK_LATER_CAPABILITY,
  requiredLinkLaterRefusal,
  type CustomizationPatch,
  type DiffDefinition,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  normalizeApplicationPackage,
  type LayoutDefinition,
  type SurfaceLayout,
} from '../../packages/canonical-model/src/index.js';
import {
  currentLayout,
  draftLayoutRevision,
} from '../../packages/customization/src/layout-revision.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const PARTY = `${NS}:entity.party`;
const SITE = `${NS}:entity.custom_site`;
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;

const parse = (input: unknown): CustomizationPatch => {
  const parsed = parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: CustomizationPatch }).patch;
};
const site = parse({
  kind: 'addRecordType',
  label: 'Site',
  companyOwnership: 'tenantShared',
  fields: [{ label: 'Name', type: 'text' }],
});
const later = (extra: Json = {}) =>
  parse({
    kind: 'addLink',
    entity: SITE,
    label: 'Billing contact',
    target: PARTY,
    ...extra,
  });

const relationsOf = (authored: Json) =>
  (authored.relations as Json[]).filter(
    (relation) =>
      (relation.sourceEntity as Json).targetId === SITE &&
      relation.ownership === 'reference',
  );

test('an optional link added to a published type is accepted and nullable', () => {
  const applied = applyCustomizationPatches(base, [site, later()], [], true);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  if (applied.status !== 'applied') return;
  const [relation] = relationsOf(applied.authored as Json);
  assert.equal(relation?.required, false);
  assert.equal(
    relation?.relationId,
    `${NS}:relation.custom_site_billing_contact`,
  );
  // The package stays valid and carries the link on the list and form.
  normalizeApplicationPackage(applied.authored);
  const list = (applied.authored.surfaces as Json[]).find(
    (surface) => surface.surfaceId === `${NS}:surface.custom_site_list`,
  )!;
  assert.ok(
    ((list.list as Json).columns as Json[]).some(
      (column) => column.field === relation?.relationId,
    ),
  );
});

test('a link added later replays through the upgrade replay to the same package', () => {
  const chain = [site, later(), later({ label: 'Owner', target: SITE })];
  const direct = applyCustomizationPatches(base, chain, [], true);
  assert.equal(direct.status, 'applied', JSON.stringify(direct));
  const replayed = replayCustomizationPatches(structuredClone(base), chain);
  assert.equal(replayed.status, 'applied', JSON.stringify(replayed));
  assert.deepEqual(
    (replayed as { authored: Json }).authored,
    (direct as { authored: Json }).authored,
  );
  assert.equal(
    relationsOf((replayed as { authored: Json }).authored).length,
    2,
  );
});

const placements = (authored: Json, role: string, mode: string) => {
  const surface = (authored.surfaces as Json[]).find(
    (candidate) => candidate.surfaceId === `${NS}:surface.custom_site_${role}`,
  )!;
  const layout = (surface.layouts as SurfaceLayout[]).find(
    (candidate) => candidate.body.mode === mode,
  )!;
  return layout.body.sections.flatMap((section) =>
    section.fields.map((field) => [field.id, field.tier] as const),
  );
};

test('a later link extends an arranged create form and record page', () => {
  // Ten fields: the record page has more than eight members, the tier where
  // the up-front/More split applies (layout.ts).
  const wide = parse({
    kind: 'addRecordType',
    label: 'Site',
    companyOwnership: 'tenantShared',
    fields: Array.from({ length: 10 }, (_, index) => ({
      label: `Field ${String(index + 1)}`,
      type: 'text',
    })),
  });
  const built = applyCustomizationPatches(base, [wide], [], true);
  assert.equal(built.status, 'applied', JSON.stringify(built));
  const authored = (built as { authored: Json }).authored;
  const revisions = (['form', 'detail'] as const).map((role) => {
    const surface = (authored.surfaces as Json[]).find(
      (candidate) =>
        candidate.surfaceId === `${NS}:surface.custom_site_${role}`,
    )!;
    const mode = role === 'form' ? 'create' : 'detail';
    const target = currentLayout(
      authored as unknown as LayoutDefinition,
      surface,
      mode,
    )!;
    return draftLayoutRevision(target, [
      {
        kind: 'createSection',
        schemaVersion: 'v6',
        id: 'tenant-section/00000000-0000-4000-8000-00000000000' + role.length,
        parent: target.body.slotId,
        position: { edge: 'last' },
        label: { schemaVersion: 'v6', text: 'Extras' },
      },
    ]);
  });
  const chain = [wide, ...revisions, later()];
  const applied = applyCustomizationPatches(base, chain, [], true);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const result = (applied as { authored: Json }).authored;
  normalizeApplicationPackage(result);
  const link = `${NS}:relation.custom_site_billing_contact`;
  for (const [role, mode] of [
    ['form', 'create'],
    ['detail', 'detail'],
  ] as const) {
    const placed = placements(result, role, mode);
    assert.equal(placed.filter(([id]) => id === link).length, 1, role);
    // The link lands directly after the last member the base put before it,
    // inside the owner's own section arrangement.
    const index = placed.findIndex(([id]) => id === link);
    assert.ok(index > 0, role);
    if (role === 'detail') {
      const [, tier] = placed[index]!;
      // Ten fields on a page with a header: the ninth and later members sit
      // in the More tier, so the link lands in More, right after field 10.
      assert.equal(placed[index - 1]![0], `${NS}:field.custom_site_field_10`);
      assert.equal(tier, 'progressive');
    }
  }
  // Replay lands the same layouts.
  const replayed = replayCustomizationPatches(structuredClone(base), chain);
  assert.equal(replayed.status, 'applied', JSON.stringify(replayed));
  assert.deepEqual((replayed as { authored: Json }).authored, result);
});

test('a later link normalizes on a type with a saved list view and a lifecycle', () => {
  const surface = `${NS}:surface.custom_site_list`;
  const built = applyCustomizationPatches(base, [site], [], true);
  assert.equal(built.status, 'applied', JSON.stringify(built));
  const listing = (
    ((built as { authored: Json }).authored.surfaces as Json[]).find(
      (candidate) => candidate.surfaceId === surface,
    )!.list as Json
  ).columns as Json[];
  const chain = [
    site,
    parse({
      kind: 'declareLifecycle',
      entity: SITE,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Live' }],
      transitions: [{ label: 'Go live', from: 'Planned', to: 'Live' }],
    }),
    parse({
      kind: 'saveListView',
      surface,
      label: 'Named sites',
      columns: [String(listing[0]!.columnId)],
      sort: [],
      filters: [],
    }),
    later(),
  ];
  const applied = applyCustomizationPatches(base, chain, [], true);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  normalizeApplicationPackage((applied as { authored: Json }).authored);
});

test('a required link on a published type is refused with the declared rule', () => {
  const refused = applyCustomizationPatches(
    base,
    [site, later({ required: true })],
    [],
    true,
  );
  assert.equal(refused.status, 'unsupported');
  assert.equal(
    (refused as { missingCapability?: string }).missingCapability,
    REQUIRED_LINK_LATER_CAPABILITY,
  );
  // The same link is accepted when the type is created with it.
  const together = applyCustomizationPatches(
    base,
    [
      parse({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Site',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text' }],
          },
          {
            kind: 'addLink',
            entity: SITE,
            label: 'Customer',
            target: PARTY,
            required: true,
          },
        ],
      }),
    ],
    [],
    true,
  );
  assert.equal(together.status, 'applied');
});

test('first-party record types stay refused and a tenant type is linkable', () => {
  const link = (entity: string) =>
    parse({ kind: 'addLink', entity, label: 'Contact', target: PARTY });
  const applied = applyCustomizationPatches(base, [site], [], false);
  assert.equal(applied.status, 'applied');
  const types = linkableLaterTypes((applied as { authored: Json }).authored);
  assert.ok(types.has(SITE));
  assert.ok(!types.has(PARTY));
  assert.equal(
    checkCreateTimeLinks(link(PARTY), [], types)?.missingCapability,
    'links on a published record type',
  );
  assert.equal(checkCreateTimeLinks(link(SITE), [], types), null);
});

test('the AI drafter drafts an optional later link and refuses a required one', async () => {
  const withSite = applyCustomizationPatches(base, [site], [], false);
  assert.equal(withSite.status, 'applied');
  const targets = customizationTargets(
    normalizeApplicationPackage(
      (withSite as { authored: Json }).authored,
    ) as unknown as Parameters<typeof customizationTargets>[0],
  );
  assert.ok(targets.recordTypes.some((type) => type.entityId === SITE));
  const model = (toolInput: unknown): DraftingModel => ({
    modelId: 'scripted',
    next(request) {
      if (choosesKinds(request))
        return Promise.resolve(kindChoice([toolInput]));
      return Promise.resolve({
        text: '',
        toolCalls: [
          { id: 'call-1', input: toolInput, name: DRAFT_CUSTOMIZATION_TOOL },
        ],
      });
    },
  });
  const link = {
    kind: 'addLink',
    entity: SITE,
    label: 'Billing contact',
    target: PARTY,
  };
  const ok = await draftPatchFromRequest(
    model(link),
    'Add a billing contact to Sites',
    targets,
  );
  assert.equal(ok.status, 'parsed', JSON.stringify(ok));
  const refused = await draftPatchFromRequest(
    model({ ...link, required: true }),
    'Every Site needs a billing contact',
    targets,
  );
  assert.equal(
    (refused as { missingCapability?: string }).missingCapability,
    REQUIRED_LINK_LATER_CAPABILITY,
  );
});

test('a model that reports the required-link capability gets the add-it-without-required sentence', async () => {
  const withSite = applyCustomizationPatches(base, [site], [], false);
  assert.equal(withSite.status, 'applied');
  const targets = customizationTargets(
    normalizeApplicationPackage(
      (withSite as { authored: Json }).authored,
    ) as unknown as Parameters<typeof customizationTargets>[0],
  );
  const report = {
    kind: 'unsupported',
    missingCapability: REQUIRED_LINK_LATER_CAPABILITY,
  };
  const model: DraftingModel = {
    modelId: 'scripted',
    next(request) {
      if (choosesKinds(request)) return Promise.resolve(kindChoice([report]));
      return Promise.resolve({
        text: '',
        toolCalls: [
          { id: 'call-1', input: report, name: DRAFT_CUSTOMIZATION_TOOL },
        ],
      });
    },
  };
  const refused = await draftPatchFromRequest(
    model,
    'Every Site needs a billing contact',
    targets,
  );
  assert.equal(refused.status, 'unsupported');
  assert.equal(
    (refused as { message?: string }).message,
    requiredLinkLaterRefusal().message,
  );
  assert.match(
    (refused as { message?: string }).message ?? '',
    /Add it without "required"/u,
  );
  assert.match(
    (refused as { message?: string }).message ?? '',
    /cannot be given it yet/u,
  );
});

test('the approval preview says earlier records cannot be given a later link', () => {
  const authored = (chain: CustomizationPatch[]) => {
    const applied = applyCustomizationPatches(base, chain, [], true);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    return normalizeApplicationPackage(
      (applied as { authored: Json }).authored,
    ) as unknown as DiffDefinition;
  };
  const preview = (from: DiffDefinition, to: DiffDefinition) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from,
      to,
      storage: [],
    }).text;
  const sentence =
    'Site records created before this change keep it empty and cannot be given it yet.';
  // Added to a Site type that already existed: the owner is told.
  assert.ok(
    preview(authored([site]), authored([site, later()])).includes(sentence),
  );
  // Created together with its type: there are no earlier Sites to mention.
  assert.ok(
    !preview(
      normalizeApplicationPackage(base) as unknown as DiffDefinition,
      authored([site, later()]),
    ).includes(sentence),
  );
});
