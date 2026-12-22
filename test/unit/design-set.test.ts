/**
 * STAFF-PUBLISH-SET-1: a set of saved designs is a list of designs, each
 * rebuilt from its own choices on what the ones before it leave.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
  canonicalize,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import { customizeChangeTitle } from '../../packages/postgres-provider/src/change-title.js';
import {
  designSetReadable,
  designSetRefusal,
} from '../../packages/postgres-provider/src/staff-design-set.js';
import { decisionDesigns } from '../../apps/api/src/staff-identity.js';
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
  const applied = applyCustomizationPatches(LIVE, [set], undefined, true);
  assert.ok(applied.status === 'applied');
  const types = new Set(
    (applied.authored as { entities: { entityId: string }[] }).entities.map(
      ({ entityId }) => entityId,
    ),
  );
  assert.deepEqual(
    ['custom_requests', 'custom_deliveries'].map((type) =>
      types.has(ns + 'entity.' + type),
    ),
    [true, true],
    'only part of the set is in the release it makes',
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

const me = '00000000-0000-4000-8000-0000000000aa';
const parent = '00000000-0000-4000-8000-0000000000bb';
type Row = {
  id: string;
  change: CustomizationPatch;
  author?: string;
  channel?: string;
  parent?: string;
};
/** The saved changes as the database returns them, oldest first. */
const refusal = (set: CustomizationPatch, rows: readonly Row[], own?: string) =>
  designSetRefusal(
    {
      query: async () => ({
        rows: rows.map((row) => {
          const payload = Buffer.from(canonicalize(row.change));
          return {
            patch_id: row.id,
            payload,
            payload_digest: createHash('sha256').update(payload).digest('hex'),
            channel: row.channel ?? 'visualBuilder',
            authored_by: row.author ?? me,
            parent_revision_id: row.parent ?? parent,
          };
        }),
      }),
    } as never,
    { tenantId: me, environmentId: me, principalId: me } as never,
    { revisionId: parent, authored: LIVE },
    set as never,
    own,
  ).then((found) => found && found.kind + ': ' + found.message);

test('a set holds only its author’s own, unchanged, newest designs on the live application', async () => {
  const note = field('Gate code');
  const set = composeDesignSet([
    { patchId: ids[0]!, change: first },
    { patchId: ids[1]!, change: note },
  ])!;
  const saved: Row[] = [
    { id: ids[0]!, change: first },
    { id: ids[1]!, change: note },
  ];
  const [requests, gate] = saved as [Row, Row];
  assert.equal(await refusal(set, saved), null);
  assert.match(
    (await refusal(set, [{ ...requests, author: ids[2]! }, gate])) ??
      'a set took somebody else’s saved design',
    /^stale: .*is not one of your own saved designs/u,
  );
  assert.match(
    (await refusal(set, [gate])) ?? 'admitted',
    /^stale: .*is not one of your own saved designs/u,
  );
  assert.match(
    (await refusal(set, [{ ...requests, change: second }, gate])) ?? 'admitted',
    /^stale: .*is not the design you saved/u,
  );
  assert.match(
    (await refusal(set, [{ ...requests, parent: ids[2]! }, gate])) ??
      'admitted',
    /^stale: The application changed after you saved/u,
  );
  assert.match(
    (await refusal(set, [
      { ...requests, channel: 'conversationalAi' },
      gate,
    ])) ?? 'admitted',
    /^notAdmitted: .*was drafted by the assistant/u,
  );
  const changed = record(LIVE, 'Requests', ns + 'entity.item');
  assert.match(
    (await refusal(set, [...saved, { id: ids[2]!, change: changed }])) ??
      'an earlier version of a design travels in a set',
    /^stale: You saved .* again after this/u,
  );
  // Saved again unchanged, or put in another set, it is still the same one.
  assert.equal(
    await refusal(set, [...saved, { id: ids[2]!, change: set }]),
    null,
  );
});

test('an author who may no longer read what a design links to cannot send it', async () => {
  const asked: string[] = [];
  const readable = (verdict: (id: string) => string) =>
    designSetReadable(
      {
        previewEligibility: async (_view: unknown, id: string) => {
          asked.push(id);
          return verdict(id);
        },
      } as never,
      {} as never,
      LIVE as never,
      [{ change: first }, { change: second }],
    );
  assert.equal(await readable(() => 'eligible'), true);
  assert.ok(asked.length > 0);
  assert.ok(
    asked.every((id) => !id.includes('custom_requests')),
    'a design’s own new record type was asked of the live application',
  );
  const lost = asked[0]!;
  assert.equal(
    await readable((id) => (id === lost ? 'ineligible' : 'eligible')),
    false,
    'a design was sent by an author who cannot read what it links to',
  );
});

test('Decisions lists the designs of a set from the terms the reviewer signs', () => {
  const set = composeDesignSet([{ patchId: ids[0]!, change: first }], second)!;
  assert.deepEqual(
    decisionDesigns({
      targets: [
        { patches: [{ change: set }] },
        { patches: [{ change: first }] },
      ],
    }),
    [[customizeChangeTitle(first), customizeChangeTitle(second)], null],
  );
});
