/**
 * BATCH-296: what two pieces of this batch meet with for the first time. A list of
 * several companies together (TOGETHER-1) is asked in each company by itself; what the
 * assistant kept of an old answer (BOOKS-PROOF-1) and a report of two lists
 * (REPORT-TWO-1) ask in one. The sources are made up here.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  readSnapshotAcceptsReads,
  withManyReads,
  withoutPageSnapshot,
  withoutReadSnapshot,
  withReadSnapshot,
} from '../../packages/postgres-provider/src/request-context.js';
import {
  EngineSourceIndex,
  sourcesBeside,
  type ProvidedSource,
} from '../../packages/canonical-model/src/engine-sources.js';
import { TOGETHER_PROVIDER } from '../../packages/canonical-model/src/together-sources.js';
import { sourceReportMisfit } from '../../packages/canonical-model/src/source-report.js';
import { standardCostFieldIds } from '../../packages/canonical-model/src/item-costs.js';
import { fieldsWithheldFrom } from '../../packages/runtime/src/agreed-prices.js';
import { nothingSaysCosts } from '../../packages/runtime/src/item-costs.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  type CurrentPolicyGateway,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  lookedUp,
  seesWhole,
  workedOutFrom,
  type SourceAnswerHost,
} from '../../packages/runtime/src/sources-answer.js';
import {
  pinnedViewOf,
  readRightRelease,
} from '../helpers/read-right-fixture.js';

const column = (local: string) => `made.up:column.${local}`;
const tides = (
  local: string,
  companies: ProvidedSource['companies'],
): ProvidedSource => ({
  provider: 'made.up',
  sourceId: `made.up:source.${local}`,
  label: local,
  row: 'one tide',
  speaksOf: 'now',
  companies,
  columns: [
    { columnId: column('bay'), label: 'Bay', value: { kind: 'text' } },
    {
      columnId: column('worth'),
      label: 'Worth',
      adds: true,
      value: { kind: 'money', currency: 'CAD' },
    },
  ],
  parts: [
    {
      partId: 'made.up:part.all',
      label: 'All',
      rests: { queryIds: ['made.up:query.bays'], fieldIds: [] },
    },
  ],
  order: [{ columnId: column('bay'), direction: 'ascending' }],
  limits: { rows: 100 },
});
const ONE = tides('ours', 'one');
const OTHER = tides('theirs', 'one');
const SEVERAL = tides('several', 'several');
const ALL = [ONE, OTHER, SEVERAL];
const sources = new EngineSourceIndex(
  {},
  () => ({ sources: new Map(ALL.map((of) => [of.sourceId, of])) }) as never,
);
const host = {
  sources,
  view: {
    engines: { sources: ALL },
    projections: { query: { payload: {} }, surface: { payload: {} } },
  },
} as unknown as SourceAnswerHost;

test('an old figure of several companies is told to nobody but who asked', async () => {
  const all = { own: new Map(), hidden: new Set() };
  const whole = async ({ sourceId }: ProvidedSource) =>
    (await seesWhole(host, () => Promise.resolve(all as never), sourceId))
      .whole;
  assert.equal(await whole(ONE), true);
  assert.equal(
    await whole(SEVERAL),
    false,
    'the right in one company told of the others',
  );
  const from = (of: ProvidedSource) =>
    workedOutFrom(lookedUp(host, of.sourceId)!);
  assert.ok(from(SEVERAL).includes('for who asks alone'));
  assert.ok(!from(ONE).includes('for who asks alone'));
});

test('a list of several companies stands beside no other list', () => {
  const beside = (ours: ProvidedSource, theirs: ProvidedSource) =>
    sourceReportMisfit(
      {
        sourceId: ours.sourceId,
        rows: { kind: 'by', columns: [{ columnId: column('bay') }] },
        figures: [{ columnId: column('worth'), label: 'Here', show: 'net' }],
        beside: {
          sourceId: theirs.sourceId,
          ours: 'Here',
          theirs: 'There',
          on: [{ columnId: column('bay') }],
          pairs: [{ columnId: column('worth'), label: 'There' }],
        },
      } as never,
      (id) => sources.of(id),
    );
  assert.equal(beside(ONE, OTHER), null);
  for (const [ours, theirs] of [
    [ONE, SEVERAL],
    [SEVERAL, ONE],
  ] as const)
    assert.match(
      beside(ours, theirs) ?? 'it goes together',
      /“several” is of several companies together/u,
    );
});

test('an engine that adds up another list is given none of several companies', () => {
  assert.ok(
    sourcesBeside({}, 'made.up').every(
      ({ companies, provider }) =>
        companies !== 'several' && provider !== TOGETHER_PROVIDER,
    ),
  );
});

test('several lists with a cost ask once in a request whether a person reads everything, and again when a right is taken', async () => {
  // Nothing here brings goods in at a cost, so the cost is told to who reads all.
  const pinned = pinnedViewOf(readRightRelease()).projections;
  const digest = 'a'.repeat(64);
  const identity = {
    tenantId: randomUUID(),
    environmentId: randomUUID(),
    principalId: randomUUID(),
  };
  const now = { version: '1', taken: '', asked: 0, fails: 0 };
  const policy = {
    readCurrentVersion: async () => ({ policyVersion: now.version }),
    authorize: async ({ permissionId }: { permissionId: string }) => {
      now.asked += 1;
      if (now.fails > 0 && now.asked === now.fails) throw new Error('no time');
      return {
        decision: permissionId === now.taken ? 'DENY' : 'ALLOW',
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: now.version,
      };
    },
  } as unknown as CurrentPolicyGateway;
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => identity as never),
    {
      load: async () => ({
        ...identity,
        pointer: { fence: 1, pointerId: randomUUID() },
        release: { contentHash: digest, releaseId: randomUUID() },
        projections: Object.fromEntries(
          (['agent', 'catalog', 'operation', 'query', 'surface'] as const).map(
            (name) => [
              name,
              {
                artifactRoot: digest,
                familyId: REQUEST_RUNTIME_PROJECTION_FAMILIES[name],
                instanceId: 'one',
                payload:
                  name === 'agent' || name === 'catalog'
                    ? {}
                    : pinned[name].payload,
                payloadSchemaVersion:
                  name === 'query'
                    ? 'northstar.query-catalog-payload/v0-provisional'
                    : 'v1',
                semanticDigest: digest,
              },
            ],
          ),
        ) as never,
      }),
    },
    policy,
  );
  const costs = standardCostFieldIds('northstar.app:entity.item');
  await entry.run({} as never, async (view) => {
    assert.ok(nothingSaysCosts(view));
    const list = async () => {
      const before = now.asked;
      const hidden = await fieldsWithheldFrom(policy, view, costs);
      return { hidden: hidden.size, asked: now.asked - before };
    };
    const first = await list();
    assert.equal(first.hidden, 0);
    assert.ok(first.asked > 20, String(first.asked));
    const second = await list();
    assert.equal(second.hidden, 0);
    assert.ok(second.asked < 8, String(second.asked));
    // A right is taken from the person in the middle of the request.
    const { queries } = pinned.query.payload as {
      readonly queries: readonly { readonly permissionId: string }[];
    };
    now.taken = queries.at(-1)!.permissionId;
    now.version = '2';
    assert.equal((await list()).hidden, costs.length);
    // Who asked first ran out of time: the other list is not refused with it.
    now.taken = '';
    now.version = '3';
    now.fails = now.asked + 14;
    const both = await Promise.allSettled([list(), list()]);
    assert.deepEqual(both.map(({ status }) => status).sort(), [
      'fulfilled',
      'rejected',
    ]);
  });
});

test('work that left the snapshot of a page stays out of it, also after many reads of its own', async () => {
  const pool = {} as never;
  await withReadSnapshot(pool, async () => {
    assert.equal(readSnapshotAcceptsReads(pool), true);
    await withoutReadSnapshot(async () => {
      // Opened before the first wait: this is where it was given back.
      await withManyReads(pool, async () => {
        assert.equal(readSnapshotAcceptsReads(pool), true);
        // One question stays with the others, any other leaves them.
        await withoutPageSnapshot(async () => {
          assert.equal(readSnapshotAcceptsReads(pool), true);
        });
        await withoutReadSnapshot(async () => {
          assert.equal(readSnapshotAcceptsReads(pool), false);
        });
      });
      assert.equal(readSnapshotAcceptsReads(pool), false);
    });
    await withoutPageSnapshot(async () => {
      assert.equal(readSnapshotAcceptsReads(pool), false);
    });
    assert.equal(readSnapshotAcceptsReads(pool), true);
  });
});
