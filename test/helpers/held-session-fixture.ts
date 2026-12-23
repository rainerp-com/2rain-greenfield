/**
 * HELD-SESSION-2: one application whose writes ask a question while they hold
 * the signed-in person's session row, and a real staff session over it. Demo
 * identities have no session row, so they can never show the wait.
 *
 * Every block is general: a line table filled from a template with a rule that
 * reads the header, a rule that reads a total, and a measured entry.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import pg from 'pg';

import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  trustedContextForRequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { type AgentWorld, worldOver } from '../agent/agent-world.js';
import {
  aggregatePatches,
  basePatches,
  hoursRule,
} from './filtered-aggregates-fixture.js';
import { field, fill, fillFixture, id } from './line-fill-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { measuredFixture } from './measured-entry-fixture.js';

const node = { schemaVersion: 'v6' } as const;
/** A line may not pass its header's number, read through the parent link. */
const lineWithinHeader = {
  ...node,
  kind: 'validationRule',
  ruleId: id('rule', 'sheet_lines_within_header'),
  targetId: id('entity', 'sheet_lines'),
  boundOperationIds: ['create', 'update'].map((verb) =>
    id('operation', 'sheet_lines_' + verb),
  ),
  trigger: { ...node, kind: 'afterDefaultsOrChangedFields' },
  absence: { ...node, kind: 'validationThreeValued' },
  effect: 'refuse',
  existingRecords: 'grandfather',
  message: 'The line is over its header.',
  fieldAnchors: [field('sheet_lines_amount')],
  predicate: {
    ...node,
    kind: 'comparison',
    operator: 'lessThanOrEqual',
    left: {
      ...node,
      kind: 'field',
      fieldId: field('sheet_lines_amount'),
      select: 'value',
    },
    right: {
      ...node,
      kind: 'path',
      relationIds: [fill.targetLines],
      fieldId: field('sheet_ordered'),
    },
  },
};

export function heldSessionApplication() {
  // The work order's hour limit covers a total of its visits (G13's rule).
  const lines = fillFixture(false, {}, [...basePatches, aggregatePatches[1]]);
  const { authored, bindings } = measuredFixture(false, lines.authored);
  authored.formulaRules = [
    ...((authored.formulaRules as unknown[] | undefined) ?? []),
    lineWithinHeader,
    structuredClone(hoursRule),
  ];
  return rentalApplication(authored, bindings);
}

export interface StaffWorld {
  readonly world: AgentWorld;
  readonly digest: Buffer;
  /**
   * The answer, or a failure naming the wait: a request that waits for a row
   * its own open transaction holds never ends by itself.
   */
  settled<T>(what: string, work: Promise<T>, limitMs?: number): Promise<T>;
  close(): Promise<void>;
}

/** The demo manager, signed in: same grants, and a live staff session. */
export async function signedIn(
  admin: pg.Pool,
  runtime: AgentWorld['runtime'],
  databaseUrl: string,
  databaseName: string,
): Promise<StaffWorld> {
  const { tenantId, environmentId, principalId } = await runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    trustedContextForRequestRuntimeView,
  );
  const digest = randomBytes(32);
  await admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Signed in','attended','active')
     ON CONFLICT DO NOTHING`,
    [tenantId, environmentId, principalId, randomBytes(32)],
  );
  await admin.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,$4,'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$5,$6,now(),$7)`,
    [
      tenantId,
      environmentId,
      principalId,
      randomUUID(),
      randomBytes(32),
      digest,
      randomBytes(32),
    ],
  );
  const url = new URL(databaseUrl);
  url.username = 'north_star_runtime';
  const pool = new pg.Pool({ connectionString: url.href, max: 3 });
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    staffRequestEntry(pool, () => ({
      tenantId,
      environmentId,
      digest,
      foreground: false,
    })),
    new PostgresRequestRuntimeViewService(pool),
    new PostgresCurrentPolicyGateway(pool, []),
  );
  return {
    world: worldOver({ ...runtime, entry }, databaseName),
    digest,
    settled: async (what, work, limitMs = 20_000) => {
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<'late'>((resolve) => {
        timer = setTimeout(() => resolve('late'), limitMs);
      });
      const first = await Promise.race([work, late]);
      clearTimeout(timer);
      if (first !== 'late') return first;
      // Name what waits and on whom, then free it so the test can end.
      const waits = await admin.query<{ query: string; holder: string }>(
        `SELECT left(w.query, 160) AS query, h.state AS holder
           FROM pg_stat_activity w
           JOIN pg_stat_activity h ON h.pid = ANY(pg_blocking_pids(w.pid))
          WHERE w.datname = current_database() AND w.wait_event_type = 'Lock'`,
      );
      await admin.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
          WHERE datname = current_database() AND usename = 'north_star_runtime'
            AND (wait_event_type = 'Lock' OR state = 'idle in transaction')`,
      );
      await work.catch(() => undefined);
      assert.fail(
        `${what} never ended: it waits for itself ${JSON.stringify(waits.rows)}`,
      );
    },
    close: () => pool.end(),
  };
}
