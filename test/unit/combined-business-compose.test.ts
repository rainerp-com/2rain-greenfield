/**
 * COMBINED-BUSINESS-1: the rental, repair and distribution discovery
 * configurations composed into ONE application (test/helpers/combined-business.ts),
 * compiled incrementally, one publishable change at a time, by the real
 * compiler in process. The PostgreSQL shards publish and operate it
 * (test/postgres/combined-business-*.test.ts). This file also freezes the gap
 * list (test/helpers/combined-business-gaps.ts) and observes the gaps that
 * show at composition.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import {
  applyCustomizationPatches,
  createChainApplier,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMBINED_BUSINESS_GAPS } from '../helpers/combined-business-gaps.js';
import {
  ADAPTED,
  base,
  BUSINESSES,
  compileChain,
  composeBusinesses,
  keptAlone,
  publishBatches,
  type Authored,
} from '../helpers/combined-business.js';

const count = (a: Authored, key: string) => (a[key] as unknown[]).length;
const composed = composeBusinesses();
const batches = publishBatches(composed.chain);

test('the three configurations compose into one application, with nothing refused', () => {
  assert.deepEqual(composed.refused, {});
  const kept = (business: string) =>
    composed.kept.filter((k) => k.startsWith(`${business}:`)).length;
  assert.deepEqual(
    [kept('rental'), kept('repair'), kept('distribution')],
    [37, 27, 24],
  );
  // Every step its own discovery test keeps is here, or adapted (ADAPTED).
  for (const [business, steps] of BUSINESSES)
    for (const step of steps.filter(keptAlone)) {
      const key = `${business}:${step.id.split(' ')[0]!}`;
      assert.ok(
        composed.kept.includes(key) || ADAPTED[key] === null,
        `${key} is missing from the combined application`,
      );
    }
  assert.deepEqual(Object.keys(ADAPTED), ['repair:H35', 'repair:H36']);
  assert.deepEqual(
    ['entities', 'surfaces', 'operations'].map((k) => [
      count(base, k),
      count(composed.authored, k),
    ]),
    [
      [40, 86],
      [123, 265],
      // SUPPLIER-RETURN-1 ships one more, Return to supplier (194, 481 before).
      // FIXED-ASSETS-WIRING-1 ships four fixed-asset Tasks in the base (190, 477 before).
      [195, 482],
    ],
  );
});

test("G01 closed: the repair business's own Invoice uses the rental business's Invoice through the reuse block", () => {
  // Alone, the repair business's Invoice is still refused as a duplicate.
  const [, repair] = BUSINESSES[1]!;
  const h35 = repair.find((s) => s.id.startsWith('H35 '))!;
  const parsed = parseCustomizationPatch(h35.build!(composed.authored, []));
  assert.equal(parsed.status, 'parsed');
  const applied = applyCustomizationPatches(
    base,
    [...composed.chain, (parsed as { patch: CustomizationPatch }).patch],
    undefined,
    true,
  );
  assert.equal(applied.status, 'refused');
  assert.equal(
    (applied as { code: string }).code,
    'CUSTOMIZE_RECORD_TYPE_EXISTS',
  );
  // With the owner's choice, every same part maps and only the Job link is
  // added; every incoming part (the receivable rules too) is listed.
  const [report, ...more] = composed.reused['repair:H35']!;
  assert.equal(more.length, 0);
  assert.equal(report!.entity, 'northstar.app:entity.custom_invoice');
  assert.deepEqual(
    report!.parts.filter((p) => p.outcome !== 'same').map((p) => p.name),
    ['Job'],
  );
  assert.deepEqual(
    report!.parts.filter((p) => p.part === 'rule').map((p) => p.name),
    ['declareLifecycle', 'declareOpenItem', 'declareOpenItemPosting'],
  );
  // The recorded change is the one added member plus its stored report
  // (owner ruling 3); the members the shards publish are unchanged.
  const index = composed.kept.indexOf('repair:H35');
  assert.deepEqual(composed.chain[index], {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addLink',
        entity: 'northstar.app:entity.custom_invoice',
        label: 'Job',
        target: 'northstar.app:entity.custom_job',
        required: false,
      },
    ],
    reuseReport: composed.reused['repair:H35'],
  });
});

test('G02: the combined business publishes as fifteen reviewed changes of at most sixteen members', () => {
  const sizes = batches.map((b) =>
    b.kind === 'changeSet' ? b.patches.length : 1,
  );
  assert.equal(batches.length, 15);
  assert.ok(sizes.every((n) => n <= 16));
  assert.equal(
    sizes.reduce((a, b) => a + b, 0),
    composed.chain.reduce(
      (a, c) => a + (c.kind === 'changeSet' ? c.patches.length : 1),
      0,
    ),
  );
});

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu;
/** JSON with each distinct UUID numbered by its first appearance. */
function numberedUuids(value: unknown): string {
  const seen = new Map<string, number>();
  return JSON.stringify(value).replaceAll(UUID, (id) => {
    if (!seen.has(id)) seen.set(id, seen.size);
    return `uuid#${String(seen.get(id))}`;
  });
}

test('the PostgreSQL shards compose the same changes through the chain applier', () => {
  // fix-245: the shards (combinedBatches) continue each step's check from
  // the previous one; this file replays every step from the base. The
  // drafters mint random identifiers, so UUIDs are numbered before comparing.
  const applier = createChainApplier();
  const continued = composeBusinesses(applier);
  assert.ok(applier.work.fullReplays < continued.kept.length);
  assert.deepEqual(continued.kept, composed.kept);
  assert.deepEqual(continued.refused, composed.refused);
  assert.equal(
    numberedUuids(publishBatches(continued.chain)),
    numberedUuids(batches),
  );
});

test('the combined application compiles after every publishable change (in process)', () => {
  for (let n = 1; n <= batches.length; n++) {
    const result = compileChain(batches.slice(0, n));
    assert.equal(
      result.status,
      'compiled',
      `after change ${String(n)}: ${JSON.stringify(result).slice(0, 600)}`,
    );
  }
});

test('the gap list is frozen: one plain line each, observed by a named test', () => {
  assert.deepEqual(
    COMBINED_BUSINESS_GAPS.map((g) => g.id),
    [
      'G02-publish-time',
      'G03-employee-role',
      'G04-stock-books',
      'G05-sale-invoice-books',
      'G06-books-setup',
      'G07-part-cost',
      'G08-labour-rate',
      'G09-job-stock',
      'G10-rental-charges',
      'G11-rental-approval',
      'G12-rental-not-stock',
    ],
  );
  for (const gap of COMBINED_BUSINESS_GAPS) {
    assert.ok(gap.line.length > 40 && !gap.line.includes('\n'), gap.id);
    assert.match(
      gap.seenIn,
      /^(unit|postgres)\/combined-business-[a-z]+(-[a-z]+)*\.test\.ts$/u,
    );
    assert.ok(existsSync(`test/${gap.seenIn}`), `${gap.id}: ${gap.seenIn}`);
  }
});
