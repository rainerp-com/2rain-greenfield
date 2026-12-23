/**
 * READ-RIGHT-1, review round 1: a live application keeps opening. A release is
 * compared with what this code would compile each time it is loaded, so the
 * query an engine asks to read a record must stay the one that was stored,
 * also where the record type has a second single-record query.
 *
 * `test/fixtures/stored-reads/designs.json` holds what the compiler BEFORE
 * READ-RIGHT-1 stored: the reads of every engine, which hold for ever, and the
 * whole release's root, which holds while the shipped application it rests on
 * is the same one. When another change of the compiler moves a root on
 * purpose, run this file with UPDATE_STORED_READS=1 on the commit BEFORE that
 * change, and look at every line of `reads` that differs: a live release has
 * the old one, and would refuse to open.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import test from 'node:test';

import {
  BOOKED_VISITS,
  compiledChain,
  COMPOSED_CHAINS,
  openRelease,
  refusedAtLoad,
  shippedDigest,
  shippedReleases,
  storedReads,
  withStoredReads,
  type StoredReads,
} from '../helpers/stored-read-designs.js';

const PATH = 'test/fixtures/stored-reads/designs.json';
interface Stored {
  readonly shipped: string;
  readonly designs: Record<
    string,
    {
      readonly releaseRoot: string;
      readonly reads: StoredReads;
      /** The recorded changes; absent where the design is built anew. */
      readonly chain?: readonly unknown[];
    }
  >;
}

if (process.env.UPDATE_STORED_READS === '1') {
  const designs: Stored['designs'] = {};
  const store = (
    name: string,
    file: Parameters<typeof openRelease>[0],
    chain?: readonly unknown[],
  ) => {
    const release = openRelease(file);
    designs[name] = {
      releaseRoot: release.releaseRoot,
      reads: storedReads(release),
      ...(chain && { chain }),
    };
  };
  for (const [name, build] of Object.entries(BOOKED_VISITS))
    store(name, build());
  for (const [name, compose] of Object.entries(COMPOSED_CHAINS)) {
    const chain = compose();
    store(name, compiledChain(chain), chain);
  }
  mkdirSync(dirname(PATH), { recursive: true });
  writeFileSync(PATH, JSON.stringify({ shipped: shippedDigest(), designs }));
}

const stored = JSON.parse(readFileSync(PATH, 'utf8')) as Stored;
const ENGINES = [
  'ledgerCostObjects',
  'ledgerDimensions',
  'lineFills',
  'rules',
  'stock',
] as const;

const names = Object.keys(stored.designs);
test('the stored designs ask every engine for the read of a type that has two', () => {
  assert.deepEqual(names, [
    ...Object.keys(BOOKED_VISITS),
    ...Object.keys(COMPOSED_CHAINS),
  ]);
  const visits = names
    .slice(0, 2)
    .map((name) => JSON.stringify(stored.designs[name]!.reads));
  for (const [index, engines] of [
    ['ledgerCostObjects', 'lineFills', 'rules'],
    ['ledgerDimensions', 'lineFills', 'rules'],
  ].entries())
    for (const engine of engines)
      assert.match(
        JSON.stringify(
          stored.designs[names[index]!]!.reads[engine as keyof StoredReads],
        ),
        /custom_visit_booking_detail/u,
        `${engine} does not meet the second query, so this proves nothing`,
      );
  assert.ok(visits.every((reads) => reads.includes('party_credit_get')));
  for (const name of names.slice(2))
    assert.ok((stored.designs[name]!.reads.stock as unknown[]).length > 0);
});

for (const [name, { releaseRoot, reads, chain }] of Object.entries(
  stored.designs,
))
  test(`a live release still opens, and compiles to the same bytes: ${name}`, (t) => {
    const release = openRelease(
      chain
        ? compiledChain(chain)
        : BOOKED_VISITS[name as keyof typeof BOOKED_VISITS](),
    );
    assert.equal(
      refusedAtLoad(withStoredReads(release, reads)),
      null,
      'an application that is live would refuse to open',
    );
    const now = storedReads(release);
    for (const engine of ENGINES)
      assert.deepEqual(
        now[engine],
        reads[engine],
        `${engine}: another query is asked than the one that is stored`,
      );
    if (stored.shipped === shippedDigest())
      assert.equal(
        release.releaseRoot,
        releaseRoot,
        'the same design compiles to other bytes than before',
      );
    else
      t.diagnostic(
        'the shipped application changed: the whole root is not compared, the engine reads are',
      );
  });

test('every release the shipped application was published as still opens', () => {
  const releases = shippedReleases().map(openRelease);
  assert.ok(releases.length > 1);
  assert.deepEqual(
    releases.map(refusedAtLoad),
    releases.map(() => null),
  );
});
