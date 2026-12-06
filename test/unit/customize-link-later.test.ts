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
  REQUIRED_LINK_LATER_CAPABILITY,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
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
  const applied = applyCustomizationPatches(base, [site, later()], {}, true);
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

test('a link added later replays to the identical package', () => {
  const chain = [site, later(), later({ label: 'Owner', target: SITE })];
  const first = applyCustomizationPatches(base, chain, {}, true);
  const second = applyCustomizationPatches(base, chain, {}, false);
  assert.equal(first.status, 'applied');
  assert.equal(second.status, 'applied');
  assert.deepEqual(
    (first as { authored: Json }).authored,
    (second as { authored: Json }).authored,
  );
  assert.equal(relationsOf((first as { authored: Json }).authored).length, 2);
});

test('a required link on a published type is refused with the declared rule', () => {
  const refused = applyCustomizationPatches(
    base,
    [site, later({ required: true })],
    {},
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
    {},
    true,
  );
  assert.equal(together.status, 'applied');
});

test('first-party types and line tables stay refused', () => {
  const link = (entity: string) =>
    parse({ kind: 'addLink', entity, label: 'Contact', target: PARTY });
  const applied = applyCustomizationPatches(base, [site], {}, false);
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
  const withSite = applyCustomizationPatches(base, [site], {}, false);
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
