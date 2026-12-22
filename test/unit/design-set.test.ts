/**
 * STAFF-PUBLISH-SET-1: a set of saved designs is a list of designs, each
 * rebuilt from its own choices on what the ones before it leave.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCustomizationPatches,
  authoredAfter,
  composeDesignSet,
  CustomizationPatchSchema,
  designParts,
  designSetProblem,
  designSetReads,
  draftLinkedDocument,
  matchesStaffDesign,
  MAX_DESIGNS_PER_SET,
  parseCustomizationPatch,
  preparePatchForRecording,
  sameDesigns,
  staffLineReferenceTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  canonicalAuthoredProjection,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import { customizeChangeTitle } from '../../packages/postgres-provider/src/change-title.js';
import { designSetForm } from '../../apps/web/src/staff-design-set-screen.js';
import { tip } from '../helpers/combined-business.js';

const ns = 'northstar.app:';
const LIVE = canonicalAuthoredProjection(
  parseNormalizedApplicationPackageJson(tip.normalizedDefinitionBytes),
) as unknown as Record<string, unknown>;
const ids = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000003',
];

/** A record with lines, as the Builder saves it on `authored`. */
function record(authored: unknown, label: string, header: string) {
  const parsed = parseCustomizationPatch(
    draftLinkedDocument(
      authored,
      ns + 'entity.location',
      label,
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        headerReference: { target: header, label: 'Source' },
      },
    ),
  );
  assert.ok(parsed.status === 'parsed', label + ': ' + JSON.stringify(parsed));
  return preparePatchForRecording(parsed.patch);
}
const field = (label: string, more: object = {}): CustomizationPatch =>
  CustomizationPatchSchema.parse({
    kind: 'addField',
    entity: ns + 'entity.location',
    field: { type: 'text', label, ...more },
    screens: 'record',
  });

const first = record(LIVE, 'Requests', ns + 'entity.party');
const second = record(
  authoredAfter(LIVE, first),
  'Deliveries',
  ns + 'entity.custom_requests',
);

test('a design built on another is admitted after it, never without or before it', () => {
  const set = composeDesignSet([{ patchId: ids[0]!, change: first }], second);
  assert.ok(set);
  assert.deepEqual(
    set.designs.map(({ saved, changes }) => [saved, changes]),
    [
      [ids[0], first.kind === 'changeSet' ? first.patches.length : 0],
      [undefined, second.kind === 'changeSet' ? second.patches.length : 0],
    ],
  );
  const parts = designParts(set)!;
  assert.deepEqual(
    parts.map((part) => part.change),
    [first, second],
  );
  assert.equal(designSetProblem(LIVE, parts), null);
  assert.equal(designSetProblem(LIVE, [parts[1]!]), 0, 'without the first');
  assert.equal(
    designSetProblem(LIVE, [parts[1]!, parts[0]!]),
    0,
    'before the first',
  );
  assert.equal(
    applyCustomizationPatches(LIVE, [set], undefined, true).status,
    'applied',
  );
});

test('a design that may not be sent alone is named, whatever is around it', () => {
  const loose = CustomizationPatchSchema.parse({
    kind: 'changeSet',
    patches: [field('One'), field('Two')],
  });
  assert.equal(matchesStaffDesign(LIVE, field('One')), true);
  assert.equal(matchesStaffDesign(LIVE, loose), false, 'two loose fields');
  assert.equal(
    matchesStaffDesign(LIVE, field('One', { required: true })),
    false,
    'a field the Builder does not offer',
  );
  const role = CustomizationPatchSchema.parse({
    kind: 'saveStaffRole',
    role: {
      roleKey: 'clerk',
      label: 'Clerk',
      applicationPermissions: [ns + 'permission.party_read'],
    },
  });
  assert.equal(matchesStaffDesign(LIVE, role), false, 'a staff role');
  assert.equal(
    designSetProblem(LIVE, [{ change: first }, { change: loose }]),
    1,
    'a design that may not be sent alone travels in a set',
  );
  const altered = structuredClone(first) as Extract<
    CustomizationPatch,
    { kind: 'changeSet' }
  >;
  altered.patches.push(field('Smuggled') as never);
  assert.equal(
    designSetProblem(LIVE, [{ change: altered }]),
    0,
    'a member beside the choices',
  );
});

test('the list of designs covers the members exactly, and only the last may be new', () => {
  const set = composeDesignSet([
    { patchId: ids[0]!, change: first },
    { patchId: ids[1]!, change: field('Gate code') },
  ])!;
  assert.equal(parseCustomizationPatch(set).status, 'parsed');
  const listed = (designs: unknown) =>
    designParts({ ...set, designs } as CustomizationPatch);
  const [a, b] = set.designs;
  assert.equal(listed([a, { ...b, changes: 2 }]), null, 'more than it holds');
  assert.equal(listed([{ ...a, changes: 1 }, b]), null, 'fewer than it holds');
  assert.equal(listed([{ changes: a!.changes }, b]), null, 'a new one first');
  assert.equal(
    composeDesignSet([{ patchId: ids[0]!, change: first }]),
    null,
    'one design is no set',
  );
  assert.equal(
    parseCustomizationPatch({
      ...set,
      designs: Array.from({ length: MAX_DESIGNS_PER_SET + 1 }, () => ({
        changes: 1,
      })),
    }).status,
    'invalid',
  );
});

test('a design two chosen ones share is taken once, and the set is named by its designs', () => {
  const built = composeDesignSet(
    [{ patchId: ids[0]!, change: first }],
    second,
  )!;
  const again = composeDesignSet([
    { patchId: ids[0]!, change: first },
    { patchId: ids[1]!, change: built },
  ])!;
  assert.equal(sameDesigns(again, built), true);
  const three = composeDesignSet([
    { patchId: ids[1]!, change: built },
    { patchId: ids[2]!, change: field('Gate code') },
  ])!;
  assert.deepEqual(
    three.designs.map(({ saved }) => saved),
    ids,
  );
  assert.equal(designSetProblem(LIVE, designParts(three)!), null);
  assert.equal(
    customizeChangeTitle(three),
    'Requests, Deliveries, New field Gate code: 3 designs in one review',
  );
});

test('every live record type a design links to is asked of its author', () => {
  const party = staffLineReferenceTargets(LIVE).find(
    ({ target }) => target === ns + 'entity.party',
  );
  assert.ok(party?.queries.length);
  const reads = new Set(designSetReads(LIVE, [{ change: first }]));
  for (const id of party.queries) assert.ok(reads.has(id), id);
});

test('the posted form holds saved designs, a way back on this site, and nothing else', () => {
  const form = {
    ['design.' + ids[0]!]: 'yes',
    designSetBack: '/?surface=a&record=b',
  };
  assert.deepEqual(designSetForm(form), {
    designs: [ids[0]],
    back: '/?surface=a&record=b',
  });
  for (const bad of [
    { ...form, designSetBack: 'https://elsewhere.example/?a' },
    { ...form, designSetBack: '//elsewhere.example/?a' },
    { ...form, other: 'x' },
    { ...form, 'design.x': 'yes' },
    { ...form, designSetToken: 'x' },
  ])
    assert.equal(designSetForm(bad), null, JSON.stringify(bad));
});
