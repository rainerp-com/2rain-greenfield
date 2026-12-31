/**
 * LINK-SET-LATER S2 (docs/design-notes/LINK-SET-LATER.md §4, A2, W5): the
 * structural collector and the closed dependents registry. A reference under a
 * key the registry does not name means no set operation (C9, C10, C20); a link
 * custody or a conversion names is never offered (C23); a link on a type with
 * a customer link is confirmed with the open-link count (A1b).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  classifyLinkDependents,
  collectLinkReferencePaths,
  LINK_DEPENDENT_REGISTRY,
  linkReferencePaths,
  linkSetMayBeEmitted,
  linkSetOpenLinksSentence,
} from '../../packages/canonical-model/src/link-set-dependents.js';
import { custodyFixture } from '../helpers/custody-fixture.js';
import {
  billingLink,
  linkSetAuthored,
  ownerLink,
  parentLink,
  siteId,
} from '../helpers/link-set-fixture.js';
import { fillFixture } from '../helpers/line-fill-fixture.js';
import { measuredFixture } from '../helpers/measured-entry-fixture.js';

type Json = Record<string, unknown>;
const normalized = (authored: unknown) =>
  JSON.parse(
    JSON.stringify(normalizeApplicationPackage(authored as never)),
  ) as Json;
const authoredOf = (value: unknown): unknown =>
  (value as { authored?: unknown }).authored ?? value;

const fixtures: Readonly<Record<string, () => Json>> = {
  app: () =>
    normalized(
      JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    ),
  linkSet: () => normalized(linkSetAuthored()),
  custody: () => normalized(custodyFixture().authored),
  measured: () => normalized(authoredOf(measuredFixture())),
  lineFill: () => normalized(authoredOf(fillFixture())),
  // FACTS-OF-DATES-1: every rule inside `all`, `any` and `not`.
  nested: () => nestedRules(normalized(linkSetAuthored())),
};
const nestedRules = (definition: Json): Json => ({
  ...definition,
  formulaRules: (definition.formulaRules as readonly Json[]).map((rule) => ({
    ...rule,
    predicate: {
      kind: 'allPredicate',
      terms: [
        { kind: 'notPredicate', term: rule.predicate },
        { kind: 'anyPredicate', terms: [rule.predicate] },
      ],
    },
  })),
});
const relationsOf = (definition: Json) =>
  (definition.relations as { relationId: string }[]).map(
    (relation) => relation.relationId,
  );

test('BATCH-278: one walk finds for every link what a walk of its own finds', () => {
  for (const [name, fixture] of Object.entries(fixtures)) {
    const definition = fixture();
    const pathsOf = linkReferencePaths(definition);
    const links = relationsOf(definition);
    assert.ok(links.length > 0, name);
    for (const id of [...links, 'north-star:relation.nobody'])
      assert.deepEqual(
        pathsOf(id),
        collectLinkReferencePaths(definition, id),
        `${name}: ${id}`,
      );
  }
});

test('a rule inside all, any and not leaves a link as free to change, asked either way', () => {
  const plain = fixtures.linkSet!();
  const nested = fixtures.nested!();
  assert.notDeepEqual(nested, plain);
  const pathsOf = linkReferencePaths(nested);
  for (const id of relationsOf(plain))
    assert.deepEqual(
      classifyLinkDependents(nested, id, undefined, pathsOf),
      classifyLinkDependents(plain, id),
      id,
    );
});

test('the Site links are found by value and every reference is classified', () => {
  const definition = fixtures.linkSet!();
  const billing = classifyLinkDependents(definition, billingLink);
  assert.equal(billing.decision, 'emit', JSON.stringify(billing));
  assert.ok(
    billing.references.some(
      (reference) =>
        reference.path === 'formulaRules[].predicate.right.relationIds[]',
    ),
    'the validation rule over the billing link is found',
  );
  assert.ok(
    billing.references.some(
      (reference) => reference.path === 'operations[].effect.relationId',
    ),
    'the set operation itself is found',
  );
  for (const relationId of [parentLink, ownerLink])
    assert.ok(
      linkSetMayBeEmitted(classifyLinkDependents(definition, relationId)),
    );
});

test('a declaration naming the link under a new key blocks emission (C9, C20)', () => {
  const definition = fixtures.linkSet!();
  // A future declaration kind the registry has never seen, under a key no
  // list names: the collector finds it by its value alone.
  definition.reminderSchedules = [
    { schemaVersion: 'v6', anchor: { watchedLink: billingLink } },
  ];
  const classification = classifyLinkDependents(definition, billingLink);
  assert.ok(
    classification.references.some(
      (reference) =>
        reference.path === 'reminderSchedules[].anchor.watchedLink' &&
        reference.class === 'unclassified',
    ),
    'C9: the reference under a new key was not found or was classified',
  );
  assert.equal(
    classification.decision,
    'unclassified',
    'C9 unlisted dependent: a reference under a new key was classified',
  );
  assert.equal(
    linkSetMayBeEmitted(classification),
    false,
    'C20 unlisted dependent: a set operation may be emitted over an unclassified reference',
  );
});

test('an unclassified reference never emits, and never outranks never (C10)', () => {
  const base = {
    relationId: billingLink,
    references: [],
  } as const;
  assert.equal(
    linkSetMayBeEmitted({ ...base, decision: 'unclassified' }),
    false,
    'C10 unlisted dependent: an unclassified link may be emitted',
  );
  assert.equal(linkSetMayBeEmitted({ ...base, decision: 'never' }), false);
  assert.equal(linkSetMayBeEmitted({ ...base, decision: 'confirm' }), true);
  const definition = fixtures.linkSet!();
  definition.quantityEntries = [{ owner: { relationId: billingLink } }];
  definition.reminderSchedules = [{ watchedLink: billingLink }];
  assert.equal(
    classifyLinkDependents(definition, billingLink).decision,
    'never',
  );
});

test('custody and conversion links are never offered (C23, R3)', () => {
  const custody = fixtures.custody!();
  const custodyPaths = new Set(
    Object.entries(LINK_DEPENDENT_REGISTRY)
      .filter(([path]) => path.startsWith('operations[].custody.'))
      .map(([path]) => path),
  );
  let held = 0;
  for (const relationId of relationsOf(custody)) {
    const classification = classifyLinkDependents(custody, relationId);
    if (classification.references.some((r) => custodyPaths.has(r.path))) {
      held += 1;
      assert.equal(
        classification.decision,
        'never',
        `C23 posted value rewritten: ${relationId} named by custody may be set`,
      );
    }
  }
  assert.ok(held >= 2, 'the custody fixture names its holder and kind links');
  const measured = fixtures.measured!();
  let converted = 0;
  for (const relationId of relationsOf(measured)) {
    const classification = classifyLinkDependents(measured, relationId);
    if (
      classification.references.some((r) =>
        r.path.startsWith('quantityEntries[].'),
      )
    ) {
      converted += 1;
      assert.equal(
        classification.decision,
        'never',
        `C23 posted value rewritten: ${relationId} named by a conversion may be set`,
      );
    }
  }
  assert.ok(converted >= 1, 'the measured fixture names a conversion link');
});

test('a generated record keeps its back link system-written; gathering stays unclassified (W5)', () => {
  const definition = fixtures.linkSet!();
  definition.documentGenerations = [
    {
      target: {
        kind: 'create',
        entityId: siteId,
        backLinkRelationId: parentLink,
        header: [{ from: ownerLink, to: billingLink }],
      },
    },
  ];
  assert.equal(
    classifyLinkDependents(definition, parentLink).decision,
    'never',
    'W5: a back link the system writes may be set',
  );
  assert.equal(classifyLinkDependents(definition, ownerLink).decision, 'emit');
  // The gathering target (`bill`, X5) is not in the language yet; whatever key
  // it lands under is unclassified until its lander registers it.
  definition.documentGenerations = [
    { target: { kind: 'bill', gatherFrom: billingLink } },
  ];
  assert.equal(
    classifyLinkDependents(definition, billingLink).decision,
    'unclassified',
  );
});

test('every link on a type with a customer link is confirmed, not only the contact (A1b)', () => {
  const definition = fixtures.linkSet!();
  definition.customerLinks = [
    { entityId: siteId, contactRelationId: ownerLink },
  ];
  assert.equal(
    classifyLinkDependents(definition, ownerLink).decision,
    'confirm',
  );
  assert.equal(
    classifyLinkDependents(definition, parentLink).decision,
    'confirm',
    'A1b: an unrelated link on a type with a customer link is not confirmed',
  );
  assert.equal(linkSetOpenLinksSentence(0), null);
  assert.equal(
    linkSetOpenLinksSentence(1),
    '1 open customer link for this record stops working if you change this. Continue?',
  );
  assert.match(linkSetOpenLinksSentence(3) ?? '', /^3 open customer links /u);
});

test('every reference in the repository fixtures is classified (A2)', () => {
  const unclassified: string[] = [];
  for (const [name, load] of Object.entries(fixtures)) {
    const definition = load();
    for (const relationId of relationsOf(definition))
      for (const reference of classifyLinkDependents(definition, relationId)
        .references)
        if (reference.class === 'unclassified')
          unclassified.push(`${name}: ${reference.path}`);
  }
  assert.deepEqual([...new Set(unclassified)].sort(), []);
  // The walk is deterministic and ignores the declaration itself.
  const definition = fixtures.linkSet!();
  assert.deepEqual(
    collectLinkReferencePaths(definition, billingLink),
    collectLinkReferencePaths(
      JSON.parse(JSON.stringify(definition)) as Json,
      billingLink,
    ),
  );
  assert.ok(
    !collectLinkReferencePaths(definition, billingLink).includes(
      'relations[].relationId',
    ),
  );
});

/** A definition whose only reference to `relationId` sits at `path`. */
function referencedOnlyAt(path: string, relationId: string): Json {
  const build = (segments: readonly string[]): unknown => {
    if (!segments.length) return relationId;
    const [head, ...rest] = segments;
    const array = head!.endsWith('[]');
    const key = array ? head!.slice(0, -2) : head!;
    if (!key) return [build(rest)];
    const value = build(rest);
    return { [key]: array ? [value] : value };
  };
  const root = build(
    path
      .replace(/\[\]/gu, '[].')
      .split('.')
      .filter(Boolean)
      .reduce<string[]>((parts, part) => {
        if (part === '[]') parts[parts.length - 1] += '[]';
        else parts.push(part);
        return parts;
      }, []),
  ) as Json;
  return {
    ...root,
    relations: [
      ...(((root.relations as unknown[]) ?? []) as unknown[]),
      { relationId, sourceEntity: { targetId: siteId } },
    ],
  };
}

test('each never entry alone keeps its link from being offered (S2 review G5, R3, W5)', () => {
  // Pinned here, not read from the registry: a `never` flipped there must
  // still be checked (S2 review G5).
  const nevers = [
    'operations[].custody.event.positionRelationId',
    'operations[].custody.holder.relationId',
    'operations[].custody.kind.relationId',
    'operations[].custody.lot.relationId',
    'operations[].custody.obligor.relationId',
    'operations[].custody.parent.relationId',
    'operations[].custody.position.holderRelationId',
    'operations[].custody.position.kindRelationId',
    'quantityEntries[].conversion.fromRelationId',
    'quantityEntries[].conversion.toRelationId',
    'quantityEntries[].conversion.ownerRelationId',
    'quantityEntries[].owner.relationId',
    'operations[].booking.resourceEligibility.relationId',
    'openItems[].counterpartyRelationId',
    'openItemPostings[].receiptComparison.orderAccountRelationId',
    // BILL-FIRST-1: whom an arrival without an order came from.
    'openItemPostings[].receiptComparison.arrivalAccountRelationId',
    'openItemPostings[].counterRole.recognition.creditsRelationId',
    // SHOP-RESULT-1A: what an issued line or paper is booked for.
    'openItemPostings[].counterRole.dimensionLinks[].lineRelationId',
    'openItemPostings[].counterRole.dimensionLinks[].headerRelationId',
    'openItems[].lines.relationId',
    'openItems[].credits.invoiceRelationId',
    'openItems[].credits.lineRelationId',
    'openItemApplications[].sourceRelationId',
    'openItemApplications[].targetRelationId',
    'operations[].documentPosting.lines.relation',
    'postingRules[].lineRelationId',
    'postingRules[].legs[].dimensionRelationId',
    'documentGenerations[].target.backLinkRelationId',
    'documentGenerations[].target.lines.fromRelationId',
    'documentGenerations[].target.lines.toRelationId',
    // SUPPLIER-CREDIT-1: the line a made line is of, and the goods a credit is for.
    'documentGenerations[].target.lines.backLinkRelationId',
    // OUTSIDE-1-A5: and the same of every further list.
    'documentGenerations[].target.moreLines[].backLinkRelationId',
    'documentGenerations[].target.moreLines[].fromRelationId',
    'documentGenerations[].target.moreLines[].toRelationId',
    'openItems[].returned.lineRelationId',
    'openItems[].returned.returnRelationId',
    // MAKE-STOCK-1: the lines the one own line is made on.
    'documentGenerations[].target.ownLine.toRelationId',
    'documentGenerations[].target.perLine.relationId',
    // LINES-MOVE-1: the line tables a move takes from and gives to.
    'documentGenerations[].target.linesRelationId',
    'documentGenerations[].target.along[].relationId',
    'operations[].generationTarget.lines.relation',
    'operations[].opens.links[].relationId',
    'operations[].opens.lines.fromRelationId',
    'operations[].opens.lines.toRelationId',
    'queries[].generationSource.lines.relation',
    'progressLinks[].referenceMatch.headerRelation',
    'progressLinks[].referenceMatch.sourceReference',
    'progressLinks[].referenceMatch.targetReference',
  ].map((path) => [path] as const);
  assert.deepEqual(
    Object.entries(LINK_DEPENDENT_REGISTRY)
      .filter(([, rule]) => rule.class === 'never')
      .map(([path]) => path)
      .sort(),
    nevers
      .map(([path]) => path)
      .filter((path) => LINK_DEPENDENT_REGISTRY[path]?.class === 'never')
      .sort(),
    'a never entry was added: pin it here',
  );
  for (const [path] of nevers) {
    const classification = classifyLinkDependents(
      referencedOnlyAt(path, billingLink),
      billingLink,
    );
    assert.deepEqual(
      classification.references.map((reference) => reference.path),
      [path],
      `the synthetic definition names the link only at ${path}`,
    );
    assert.equal(
      classification.decision,
      'never',
      `G5 posted value rewritten: a link named only at ${path} may be set`,
    );
  }
});
