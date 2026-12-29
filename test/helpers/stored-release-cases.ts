/**
 * The tests of `stored-release-reads` (the frozen design) and
 * `stored-release-reads-shipped` (the application as it ships), by name. Each
 * of the two files calls `test()` for them itself: a test counts for the file
 * that calls it, and a helper is no test file. The stored answers of each
 * design are its own.
 *
 * READ-RIGHT-1, review round 1: a live application keeps opening. A release is
 * compared with what this code would compile each time it is loaded, so the
 * query an engine asks to read a record must stay the one that was stored,
 * also where the record type has a second single-record query.
 *
 * `test/fixtures/stored-reads/designs.json` holds what the compiler BEFORE
 * READ-RIGHT-1 stored on the frozen design, and `shipped-designs.json` what the
 * compiler of BUILT-IN-OUT-1 stored on the shipped one: the reads of
 * every engine, which hold for ever, and the whole release's root, which holds while the shipped application it rests on
 * is the same one. When a change of the compiler, or of the shipped
 * application, moves a root on purpose, run both files with
 * UPDATE_STORED_READS=1 on the NEW commit, in that same change, and accept
 * only `shipped`, `releaseRoot` and `chain` lines. A line of `reads` that
 * moves means that a live release would refuse to open: it may move only
 * behind a reader rung.
 *
 * `recorded-approver.json` and `shipped-recorded-approver.json` hold, the same
 * way, seven recorded changes that every save, review, approval and platform upgrade compiles again.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { TestContext } from 'node:test';

import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  approversWithoutRead,
  newNamedApproverProblem,
} from '../../packages/compiler/src/move-approvals.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { base } from './combined-business.js';
import { approveLineChanges } from './read-right-fixture.js';
import {
  approverRole,
  recordedApprover,
  recordedApproverChanges,
  replayed,
} from './recorded-approver-chain.js';
import {
  BOOKED_VISITS,
  compiledChain,
  COMPOSED_CHAINS,
  openRelease,
  refusedAtLoad,
  shippedDigest,
  shippedReleases,
  settled,
  storedReads,
  withStoredReads,
  type StoredReads,
} from './stored-read-designs.js';
import { withCatalogs } from './stored-release-opens.js';

const onFrozen = (globalThis as unknown as Record<symbol, true | undefined>)[
  Symbol.for('north-star.test.orders-design')
];
const own = (name: string) =>
  `test/fixtures/stored-reads/${onFrozen ? '' : 'shipped-'}${name}.json`;
const PATH = own('designs');
const APPROVER_PATH = own('recorded-approver');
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
  const recorded = recordedApproverChanges(settled);
  const compiled = replayed(recorded);
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  writeFileSync(
    APPROVER_PATH,
    JSON.stringify({
      shipped: shippedDigest(),
      changes: recorded.map((change, index) => ({
        change,
        releaseRoot: compiled.steps[index]!.release.releaseRoot,
      })),
    }),
  );
}

const stored = JSON.parse(readFileSync(PATH, 'utf8')) as Stored;
type Run = (t: TestContext) => void | Promise<void>;
/** Every case: its name, and what it proves. */
export const STORED_RELEASE_CASES: (readonly [name: string, run: Run])[] = [];
const proves = (name: string, run: Run) => {
  STORED_RELEASE_CASES.push([name, run]);
};
const ENGINES = [
  'ledgerCostObjects',
  'ledgerDimensions',
  'lineFills',
  'rules',
  'stock',
] as const;

const names = Object.keys(stored.designs);
proves(
  'the stored designs ask every engine for the read of a type that has two',
  () => {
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
  },
);

for (const [name, { releaseRoot, reads, chain }] of Object.entries(
  stored.designs,
))
  proves(
    `a live release still opens, and compiles to the same bytes: ${name}`,
    async (t) => {
      const file = chain
        ? compiledChain(chain)
        : BOOKED_VISITS[name as keyof typeof BOOKED_VISITS]();
      const release = openRelease(file);
      assert.equal(
        await refusedAtLoad(file, reads),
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
    },
  );

proves(
  `every release ${onFrozen ? 'of the frozen design' : 'the shipped application was published as'} still opens`,
  async () => {
    const releases = shippedReleases();
    assert.ok(releases.length > 0);
    for (const release of releases)
      assert.equal(await refusedAtLoad(release), null, release.releaseRoot);
  },
);

proves(
  'the loader itself is asked: a release with another read in a catalog is refused',
  async () => {
    const file = BOOKED_VISITS['booked visit, a cost object']();
    const { reads } = stored.designs['booked visit, a cost object']!;
    const { operations, queries, rules } = withStoredReads(
      openRelease(file),
      reads,
    );
    const catalogs = {
      'operation-catalog': operations,
      'query-catalog': queries,
      'formula-rule': rules,
    };
    assert.equal(
      withCatalogs(file, catalogs).releaseRoot,
      file.releaseRoot,
      'the release was not put together as it was',
    );
    const other = JSON.parse(
      JSON.stringify(reads).replaceAll(
        'custom_visit_booking_detail',
        'custom_visit_get',
      ),
    ) as StoredReads;
    for (const engine of ['ledgerCostObjects', 'lineFills', 'rules'] as const)
      assert.notEqual(
        await refusedAtLoad(file, { ...reads, [engine]: other[engine] }),
        null,
        `${engine}: another stored read was not refused`,
      );
  },
);

const recorded = recordedApprover(APPROVER_PATH);
const recordedChanges = recorded.changes.map(({ change }) => change);

proves(
  'a company that once named an approver who may not read: every recorded change is made again',
  (t) => {
    const answer = replayed(recordedChanges);
    assert.ok(
      answer.status === 'compiled',
      'the company can never save a change again: ' + JSON.stringify(answer),
    );
    if (recorded.shipped === shippedDigest())
      assert.deepEqual(
        answer.steps.map(({ release }) => release.releaseRoot),
        recorded.changes.map(({ releaseRoot }) => releaseRoot),
        'a recorded change compiles to other bytes than before',
      );
    else t.diagnostic('the shipped application changed: roots not compared');
  },
);

proves(
  'on that live design a change is held to what it brings in itself',
  () => {
    const at = (changes: readonly CustomizationPatch[]) =>
      normalizeApplicationPackage(
        (
          applyCustomizationPatches(base, changes) as unknown as {
            authored: Parameters<typeof normalizeApplicationPackage>[0];
          }
        ).authored,
      ) as VersionedNormalizedApplicationPackage;
    const [four, five] = [4, 5].map((n) => recordedChanges.slice(0, n));
    const live = at(five!);
    const saving = (...more: CustomizationPatch[]) =>
      newNamedApproverProblem(live, at([...five!, ...more]))?.rule ?? null;
    // The naming itself, the first time.
    assert.match(
      newNamedApproverProblem(at(four!), live)?.rule ?? '',
      /“Dispatcher” is named as the approver of “Visit” but may not “[^”]+” \(northstar\.app:permission\.custom_visit_read\), so nobody could approve/u,
    );
    // The read for that role, and anything else.
    assert.equal(saving(recordedChanges[5]!), null);
    assert.equal(saving(recordedChanges[6]!), null);
    // Another role that may not read, and the read taken away again.
    assert.match(
      saving(approverRole('porter', 'Porter'), approveLineChanges('porter')) ??
        '',
      /“Porter” is named as the approver of “Visit”/u,
    );
    const able = at([...five!, recordedChanges[5]!]);
    assert.notEqual(
      newNamedApproverProblem(
        able,
        at([...five!, recordedChanges[5]!, recordedChanges[3]!]),
      ),
      null,
    );
    // It is still said on the form while it is live.
    assert.equal(approversWithoutRead(live).length, 1);
    assert.deepEqual(approversWithoutRead(able), []);
  },
);
