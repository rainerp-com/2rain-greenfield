/**
 * NEW-BESIDE-1: which record types can be added from the forms that link to
 * them, as Customize, the compiler and the drafter see it. Without the part a
 * design is what it was. Glazes are a type made up for the test: the block
 * knows no type by name.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  besideAt,
  besideLinks,
  NEW_BESIDE_SURFACE_READER,
} from '../../packages/canonical-model/src/new-beside.js';
import {
  newBesideKind,
  newBesideSentences,
  type NewBesideOffer,
} from '../../packages/customization/src/change-kinds/declare-new-beside.js';
import * as customization from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_REVIEWABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  BATCHES,
  beside,
  DRYINGS,
  entity,
  GLAZES,
  N,
  newBesideDesign,
  SLIPS,
} from '../helpers/new-beside-design.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const pottery = newBesideDesign([]);
const link = (local: string) => `${N}relation.${local}_glaze`;
const COLOUR = `${N}field.${GLAZES}_colour`;
const KEPT = `${N}field.${GLAZES}_kept_where`;
const applied = (...more: object[]) =>
  customization.applyCustomizationPatches(base, [
    ...pottery,
    ...more.map((one) => customization.CustomizationPatchSchema.parse(one)),
  ]);
const authored = (...more: object[]): Json => {
  const result = applied(...more);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 300));
  return (result as unknown as { authored: Json }).authored;
};
const refused = (...more: object[]) => {
  const result = applied(...more);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 200));
  return result as { code: string; message: string };
};

test('a type can be added from other forms, in one way or the other, and none again without a trace', () => {
  const before = authored();
  const on = authored(beside());
  assert.deepEqual(on.newBeside, [
    { entityId: entity(GLAZES), asks: [COLOUR] },
  ]);
  const rest = { ...on };
  delete rest.newBeside;
  assert.deepEqual(rest, before, 'no permission, action or field is written');
  assert.deepEqual(
    authored(
      beside(),
      beside({ where: 'chosen', asks: [KEPT, COLOUR], at: [link(DRYINGS)] }),
    ).newBeside,
    [{ entityId: entity(GLAZES), asks: [COLOUR, KEPT], at: [link(DRYINGS)] }],
  );
  assert.deepEqual(authored(beside(), beside({ where: 'nowhere' })), before);
});

test('every link that leads to a type counts, on a line too', () => {
  assert.deepEqual(
    besideLinks(authored(), entity(GLAZES))
      .map(({ id }) => id)
      .sort(),
    [link(BATCHES), link(DRYINGS), link(`${SLIPS}_lines`)].sort(),
  );
  // A field that keeps the ID of a record is a link as well.
  assert.ok(
    besideLinks(authored(), entity('location')).some(({ id }) =>
      id.endsWith('item_preferred_location_id'),
    ),
  );
  const [some] = authored(beside({ where: 'chosen', at: [link(DRYINGS)] }))
    .newBeside as [Parameters<typeof besideAt>[0]];
  assert.equal(besideAt(some, link(DRYINGS)), true);
  assert.equal(besideAt(some, link(BATCHES)), false);
  assert.equal(besideAt(some, null), false);
});

test('what cannot be, or would change nothing, is refused in words', () => {
  for (const [more, words] of [
    [[beside(), beside()], /in this way already/u],
    [
      [beside({ where: 'nowhere' })],
      /cannot be added from other forms already/u,
    ],
    [[beside({ where: 'chosen' })], /Tick at least one link/u],
    [
      [beside({ where: 'chosen', at: [`${N}relation.${SLIPS}_lines_parent`] })],
      /does not lead to “Glazes”/u,
    ],
    [
      [beside({ asks: [`${N}field.${BATCHES}_remark`] })],
      /does not ask for this field/u,
    ],
    [[beside({ entity: entity(BATCHES), asks: [] })], /No form links to/u],
    [
      [beside({ entity: entity(`${SLIPS}_lines`), asks: [] })],
      /not add one on a form of its own/u,
    ],
  ] as const) {
    const { code, message } = refused(...more);
    assert.equal(code, 'CUSTOMIZE_NEW_BESIDE_INVALID');
    assert.match(message, words);
  }
});

test('the approver reads what people can do, and that nobody gets a right', () => {
  const [before, on] = [authored(), authored(beside())];
  const [said, ...more] = newBesideSentences(before, on);
  assert.deepEqual(more, []);
  assert.match(said!, /“Glazes”.*at every link/u);
  assert.match(said!, /asks for “Name”, “Colour”/u);
  assert.match(said!, /Nobody gets a right by this/u);
  assert.match(
    newBesideSentences(
      on,
      authored(beside({ where: 'chosen', at: [link(DRYINGS)] })),
    )[0]!,
    /at “Dryings: Glaze”/u,
  );
  assert.match(
    newBesideSentences(on, before)[0]!,
    /can no longer be added from other forms/u,
  );
  assert.deepEqual(newBesideSentences(on, on), []);
});

test('only a runtime that knows the part serves it, and the sign-in keeps it closed', () => {
  const manifest = (more: readonly object[]) =>
    parseCompiledApplication(
      installableRelease(newBesideDesign(more)),
    ).application.compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) =>
        familyId === 'northstar.compiler:projection-family.surface-manifest',
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(manifest([beside()]), NEW_BESIDE_SURFACE_READER);
  assert.ok(manifest([]) < NEW_BESIDE_SURFACE_READER);
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareNewBeside'));
  for (const open of Object.values(STAFF_REVIEWABLE))
    assert.ok(!open.includes('declareNewBeside'));
});

test('the form and the drafter give the same change', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(authored()) as never) as never,
  );
  const offer = customization
    .changeKindOffers(newBesideKind, targets)
    .find((one) => (one as NewBesideOffer).entityId === entity(GLAZES));
  assert.ok(offer);
  assert.deepEqual((offer as NewBesideOffer).required, ['Name']);
  const change = beside({ where: 'chosen', at: [link(BATCHES)] });
  const input = customization.changeKindFormInput(newBesideKind, offer, {
    where: 'chosen',
    [`asks:${COLOUR}`]: 'yes',
    [`at:${link(BATCHES)}`]: 'yes',
  });
  assert.deepEqual(input, change);
  const [built] = customization.changeKindMembers(
    newBesideKind,
    input,
    targets,
  );
  let asked = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareNewBeside'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-new-beside',
      next() {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Let people add a glaze while they write down a batch.',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
