/**
 * PUBLISH-SET-1: one reviewed set holds up to 100 members (one shared cap);
 * a refusal names the member; the preview lists every member's permission,
 * posting, stock and stage effects first and shows one section per member;
 * the combined business publishes in three sets with the same final
 * application as the fifteen-step chain.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DRAFTER_KINDS,
  applyCustomizationPatches,
  changeMemberTitle,
  compileCustomizationCandidate,
  createChainApplier,
  CustomizationPatchSchema,
  describeScenarioFailure,
  drafterToolSchema,
  MAX_CUSTOMIZATION_CHANGE_PATCHES,
  membersTouchingEntity,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  acknowledgement,
  base,
  composeBusinesses,
  publishBatches,
  publishSets,
  tip,
} from '../helpers/combined-business.js';

const SANDBOX = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 2 * 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 120_000,
} as const;

// Composed once, on first use, so a focused test that needs no business
// (the refusal tests) does not compose one.
let memo: ReturnType<typeof composeBusinesses> | undefined;
const composedBusiness = () =>
  (memo ??= composeBusinesses(createChainApplier()));
const membersOf = () =>
  composedBusiness().chain.flatMap((change) =>
    change.kind === 'changeSet' ? [...change.patches] : [change],
  );
const set = (patches: readonly unknown[]) =>
  CustomizationPatchSchema.parse({ kind: 'changeSet', patches });
const field = (label: string, entity = 'northstar.app:entity.party') => ({
  kind: 'addField',
  entity,
  field: { label, type: 'text' },
});

test('one shared cap of 100 members: the schema, the parser and the AI drafter read it', () => {
  assert.equal(MAX_CUSTOMIZATION_CHANGE_PATCHES, 100);
  const hundred = Array.from({ length: 100 }, (_, i) =>
    field(`Field ${String(i)}`),
  );
  assert.equal(
    parseCustomizationPatch({ kind: 'changeSet', patches: hundred }).status,
    'parsed',
  );
  const over = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [...hundred, field('One too many')],
  });
  assert.equal(over.status, 'invalid');
  assert.match(
    (over as { issues: readonly string[] }).issues.join(' '),
    /100/u,
  );
  const tool = drafterToolSchema(['changeSet', 'addField']) as {
    properties: { patches: { maxItems: number } };
  };
  assert.equal(tool.properties.patches.maxItems, 100);
  const drafter = DRAFTER_KINDS.changeSet.input.safeParse({
    kind: 'changeSet',
    patches: [...hundred, field('x')].map((m) => ({ kind: m.kind })),
  });
  assert.equal(drafter.success, false, 'the drafter refuses 101 members');
});

test('a refused member refuses the whole set and is named by index and title', () => {
  const patches = [
    field('Good one'),
    field('Good two'),
    field('Nowhere', 'northstar.app:entity.custom_nowhere'),
    field('After'),
  ];
  const applied = applyCustomizationPatches(base, [
    set(patches) as CustomizationPatch,
  ]);
  assert.equal(
    applied.status,
    'refused',
    'a set with a refused member applies',
  );
  const refused = applied as { memberIndex?: number; memberTitle?: string };
  assert.equal(refused.memberIndex, 2, 'the refusal names the wrong member');
  assert.equal(
    refused.memberTitle,
    'Adds the field “Nowhere”',
    'the refusal names the wrong member',
  );
  // The compile path refuses too: no candidate, so nothing can be published.
  const compiled = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [set(patches)],
    parent: tip,
    sandbox: SANDBOX,
    changeSetPreview: true,
  });
  assert.equal(compiled.status, 'refused');
  assert.equal(
    (compiled as { memberIndex?: number }).memberIndex,
    2,
    'the refusal names the wrong member',
  );
});

test('members a set cannot hold, and malformed members, are named', () => {
  const unsupported = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [field('A'), { kind: 'guardMove' }, field('B')],
  });
  assert.equal(unsupported.status, 'unsupported');
  assert.equal((unsupported as { memberIndex?: number }).memberIndex, 1);
  const invalid = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [
      field('A'),
      field('B'),
      field('C'),
      { ...field('D'), field: { label: 'D', type: 7 } },
    ],
  });
  assert.equal(invalid.status, 'invalid');
  assert.equal((invalid as { memberIndex?: number }).memberIndex, 3);
  assert.equal(
    (invalid as { memberTitle?: string }).memberTitle,
    'Adds the field “D”',
  );
});

const PREFIX = 40; // the first 40 members hold record types, stages, approval, open items and a ledger posting
let previewMemo: ReturnType<typeof compileCustomizationCandidate> | undefined;
const previewed = () =>
  (previewMemo ??= compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [set(membersOf().slice(0, PREFIX))],
    parent: tip,
    sandbox: SANDBOX,
    changeSetPreview: true,
  }));

test('the preview: one section per member in order, never cut, and the release is unchanged', () => {
  const members = membersOf();
  const withPreview = previewed();
  assert.equal(withPreview.status, 'compiled');
  const candidate = withPreview as Extract<
    typeof withPreview,
    { status: 'compiled' }
  >;
  const preview = candidate.changeSet!;
  assert.equal(preview.memberCount, PREFIX);
  assert.deepEqual(
    preview.members.map((m) => m.memberIndex),
    Array.from({ length: PREFIX }, (_, i) => i),
  );
  for (const section of preview.members) {
    assert.ok(
      section.lines.length > 0,
      `change ${String(section.memberIndex)} has no lines`,
    );
    assert.equal(
      section.title,
      changeMemberTitle(members[section.memberIndex]!),
    );
    assert.ok(
      preview.text.includes(
        `Change ${String(section.memberIndex + 1)} of ${String(PREFIX)}: ${section.title}`,
      ),
    );
    for (const line of section.lines) assert.ok(preview.text.includes(line));
  }
  const plain = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [set(members.slice(0, PREFIX))],
    parent: tip,
    sandbox: SANDBOX,
  });
  assert.equal(plain.status, 'compiled');
  assert.equal(
    (plain as typeof candidate).compiled.releaseRoot,
    candidate.compiled.releaseRoot,
    'building the preview changed the release',
  );
  assert.equal(
    (plain as typeof candidate).rendered.text,
    candidate.rendered.text,
  );
});

test('every permission and posting effect of every member is listed first', () => {
  const members = membersOf();
  const withPreview = previewed();
  const preview = (
    withPreview as unknown as {
      changeSet: NonNullable<
        Extract<typeof withPreview, { status: 'compiled' }>['changeSet']
      >;
    }
  ).changeSet;
  const listed = (memberIndex: number, effect: string) =>
    preview.effects.some(
      (line) => line.memberIndex === memberIndex && line.effect === effect,
    );
  const recordTypes = members
    .slice(0, PREFIX)
    .flatMap((m, i) => (m.kind === 'addRecordType' ? [i] : []));
  assert.ok(recordTypes.length >= 5);
  for (const index of recordTypes)
    assert.ok(
      listed(index, 'permission'),
      `permission effect missing for change ${String(index + 1)}`,
    );
  const postings = members.slice(0, PREFIX).flatMap((m, i) =>
    // Review: the expectation is a literal list, not the kind table.
    [
      'declareOpenItem',
      'declareOpenItemPosting',
      'declareOpenItemApplication',
      'declareOpenItemCarryIn',
      'declareJournalCostObject',
      'declareDocumentTax',
      'declareDocumentMatch',
    ].includes(m.kind)
      ? [i]
      : [],
  );
  assert.ok(
    postings.some((i) => members[i]!.kind === 'declareOpenItemPosting'),
  );
  for (const index of postings)
    assert.ok(
      listed(index, 'posting'),
      `posting effect missing for change ${String(index + 1)}`,
    );
  // Listed before any member section.
  const effects = preview.text.indexOf('Effects to check first:');
  const first = preview.text.indexOf(`Change 1 of ${String(PREFIX)}:`);
  assert.ok(effects >= 0 && effects < first);
  for (const line of preview.effects)
    assert.ok(
      preview.text
        .slice(effects, first)
        .includes(`Change ${String(line.memberIndex + 1)} (`),
    );
});

test('a failing scenario names its entity, its operation and the members that touch it', () => {
  const members = membersOf();
  const withPreview = previewed();
  const preview = (
    withPreview as unknown as {
      changeSet: {
        members: Parameters<typeof membersTouchingEntity>[0]['members'];
      };
    }
  ).changeSet;
  const site = 'northstar.app:entity.custom_site';
  const touching = membersTouchingEntity(preview, site);
  const siteType = members.findIndex(
    (m) => m.kind === 'addRecordType' && m.label === 'Site',
  );
  assert.ok(touching.some((m) => m.memberIndex === siteType));
  assert.ok(
    touching.some((m) => members[m.memberIndex]!.kind === 'addLink'),
    'a link added to Site touches Site',
  );
  const sentence = describeScenarioFailure(preview, {
    scenarioId: 'scenario.x',
    entityId: site,
    operationId: 'northstar.app:operation.custom_site_create',
    message: 'the positive probe failed',
  });
  assert.match(
    sentence,
    /custom_site, operation northstar\.app:operation\.custom_site_create/u,
  );
  assert.match(
    sentence,
    new RegExp(
      `${String(siteType + 1)} \\(Adds the record type “Site”\\)`,
      'u',
    ),
  );
});

test('editing one member and drafting again keeps the others', () => {
  const members = membersOf();
  const withPreview = previewed();
  const edited = members
    .slice(0, PREFIX)
    .map((m, i) =>
      i === 1 && m.kind === 'addAddressField'
        ? { ...m, label: 'Invoice address' }
        : m,
    );
  const again = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [set(edited)],
    parent: tip,
    sandbox: SANDBOX,
    changeSetPreview: true,
  });
  assert.equal(again.status, 'compiled');
  const before = (
    withPreview as unknown as {
      changeSet: { members: { title: string; lines: readonly string[] }[] };
    }
  ).changeSet.members;
  const after = (
    again as unknown as {
      changeSet: { members: { title: string; lines: readonly string[] }[] };
    }
  ).changeSet.members;
  assert.equal(after.length, before.length);
  assert.match(after[1]!.title, /Invoice address/u);
  assert.deepEqual(after[0], before[0]);
  for (let i = 2; i < after.length; i++)
    assert.equal(after[i]!.title, before[i]!.title);
});

test('the combined business: three sets, the same application as the fifteen-step chain', () => {
  const composed = composedBusiness();
  const members = membersOf();
  const fifteen = publishBatches(composed.chain);
  const sets = publishSets(composed.chain);
  assert.equal(fifteen.length, 15);
  // 205 members; a change's own members stay in one set: 100 + 100 + 5.
  assert.equal(members.length, 205);
  assert.deepEqual(
    sets.map((c) => (c.kind === 'changeSet' ? c.patches.length : 1)),
    [100, 100, 5],
  );
  const walk = (changes: readonly CustomizationPatch[]) => {
    let parent = tip as Parameters<
      typeof compileCustomizationCandidate
    >[0]['parent'];
    const applier = createChainApplier();
    for (let i = 0; i < changes.length; i++) {
      const result = compileCustomizationCandidate({
        acknowledgement,
        base,
        chain: changes.slice(0, i + 1),
        parent,
        sandbox: SANDBOX,
        applier,
      });
      assert.equal(
        result.status,
        'compiled',
        JSON.stringify(result).slice(0, 400),
      );
      parent = result as typeof parent;
    }
    return (
      parent as {
        compiled: {
          releaseRoot: string;
          bundle: {
            releaseManifest: {
              normalizedDefinitionDigest: string;
              projections: { familyId: string; instanceId: string }[];
            };
          };
        };
      }
    ).compiled;
  };
  const a = walk(fifteen);
  const b = walk(sets);
  assert.equal(
    b.bundle.releaseManifest.normalizedDefinitionDigest,
    a.bundle.releaseManifest.normalizedDefinitionDigest,
    'the sets build a different application',
  );
  // The release roots differ in exactly one place: the storage transition
  // projection, which is planned from the parent release (change 14 of the
  // chain, set 2 of the sets). Every other projection is byte-identical.
  const transition = 'northstar.compiler:projection-family.storage-transition';
  const others = (m: typeof a) =>
    JSON.stringify(
      m.bundle.releaseManifest.projections.filter(
        (p) => p.familyId !== transition,
      ),
    );
  assert.equal(others(b), others(a));
  const transitions = (m: typeof a) =>
    m.bundle.releaseManifest.projections.filter(
      (p) => p.familyId === transition,
    );
  assert.equal(transitions(a).length, 1);
  assert.equal(transitions(b).length, 1);
  assert.notEqual(b.releaseRoot, a.releaseRoot);
});
