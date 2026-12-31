/**
 * LINK-SET-LATER S2 (A2): the dependents registry is closed. Every key the
 * language declares whose name says it holds a relation must be a segment of
 * a registered path, or be acknowledged here as deliberately unclassified
 * (a link it names then has no set operation). Adding a relation-bearing key
 * to the language therefore forces a decision in
 * `packages/canonical-model/src/link-set-dependents.ts`. Keys whose name does
 * not say "relation" (`field`, `path`, `sourceLink`) are caught at run time by
 * the structural collector instead: unclassified means not emitted.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { LINK_DEPENDENT_REGISTRY } from '../../packages/canonical-model/src/link-set-dependents.js';

const SOURCE = 'packages/canonical-model/src';

/** Container or helper keys that never hold a relation id themselves. */
const ACKNOWLEDGED: Readonly<Record<string, string>> = {
  // `relations` is the declaration list and the create-step container.
  relations: 'the relation declarations themselves, and nested step lists',
  lineRelations:
    'container of line links; each is registered by its own fieldId path',
  // OUTSIDE-1-A1: the shapes of what an action looks at stand in a file this
  // test reads now. As before, a link that two links agree over is not set later.
  theirRelationId: 'the linked record’s own link, where two links must agree',
  // OUTSIDE-1-A7: only in a release, worked out from the design each time; the
  // customer is read from the record at every press, so one set later counts.
  customerRelationIds: 'the links of a record that name its customer, compiled',
};

test('every relation-bearing key of the language is registered or acknowledged (A2)', () => {
  const files = readdirSync(SOURCE).filter(
    (file) => file === 'schemas.ts' || file.endsWith('-schema.ts'),
  );
  assert.ok(files.length > 5, 'the schema sources were found');
  const keys = new Set<string>();
  for (const file of files)
    for (const match of readFileSync(join(SOURCE, file), 'utf8').matchAll(
      /\b([a-zA-Z]*[rR]elation[a-zA-Z]*)\s*:\s*(?:z\b|canonicalId|CanonicalIdSchema|id\b|\w+Schema|\w+\.)/gu,
    ))
      keys.add(match[1]!);
  const segments = new Set(
    Object.keys(LINK_DEPENDENT_REGISTRY).flatMap((path) =>
      path.split('.').map((segment) => segment.replace(/\[\]/gu, '')),
    ),
  );
  const missing = [...keys]
    .filter((key) => !segments.has(key) && !Object.hasOwn(ACKNOWLEDGED, key))
    .sort();
  assert.deepEqual(
    missing,
    [],
    'a relation-bearing key is neither classified in LINK_DEPENDENT_REGISTRY nor acknowledged',
  );
  for (const [path, rule] of Object.entries(LINK_DEPENDENT_REGISTRY)) {
    assert.match(path, /^[a-zA-Z]+(?:\[\])?(?:\.[a-zA-Z]+(?:\[\])?)+$/u, path);
    assert.ok(rule.reason.length > 10, `${path} carries a reason`);
  }
});

/**
 * S2 review G1 (N2): the set's target-read decision has no catch-all. A policy
 * store fault there cannot be injected from a test world without failing the
 * operation's own authorization first, so the guard is on the method itself:
 * any try/catch in it would turn a fault into "that record isn't available".
 */
test('the link target read check swallows no fault (N2)', () => {
  const source = readFileSync(
    'packages/postgres-provider/src/module-runtime-interpreter.ts',
    'utf8',
  );
  const start = source.indexOf('  async #authorizeLinkTargetRead(');
  assert.ok(start > 0, 'the target read check was found');
  const end = source.indexOf('\n  async #', start + 1);
  const body = source.slice(start, end > start ? end : undefined);
  assert.ok(body.includes('authorizeCurrentPolicy'), 'the body was cut right');
  assert.doesNotMatch(
    body,
    /\bcatch\s*[({]|\.catch\(/u,
    'N2: the link target read check catches a fault and reports it as a decision',
  );
});
