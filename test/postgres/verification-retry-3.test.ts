// postgres-suite: postgres-50 (estimate 669 s)
/**
 * PUBLISH-RETRY-1 review round (H1, H2, M1), in the Customize service a
 * person uses, on the distributor business: a recovery of another draft's
 * leftovers that is itself killed is approved on the next try; an abandoned
 * draft's leftover that cannot be archived is logged by name and refuses
 * nothing; a leftover of this release that someone else edits after its
 * proof (a change document and a revision) is refused as touched.
 *
 * PUBLISH-RETRY-1, item 6: verification writes no first change document the
 * cleanup never archives, on the combined rental, repair and distribution
 * business's definition (all changes but the last verified at start-up, the last
 * verified by approval through Customize).
 *
 * Verification reaches the database only through the operation gateway
 * (every write leaves a change document); registered capability effects
 * (postings, receipts) are refused inside verification by contract
 * (`declaredCapabilityVerificationRefusals`); a transition writes a change
 * document on the record it moves, which verification created. A side effect
 * that created a record of its own (a generated document, a booking, a stock
 * hold) would show here: a record first written under a verified release
 * before its evidence whose last change document is not its archive.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  cleanupReports,
  serialVerificationCleanup,
  verificationCleanupFault,
  type CleanupReport,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { leftoverCandidateReleases } from '../../packages/postgres-provider/src/verification-leftovers.js';
import {
  combinedBatches,
  withCombinedBusiness,
} from '../helpers/combined-business-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  archivedOlder,
  editAsSomeoneElse,
  killChild,
  liveSince,
  now,
  probeCompanyBetween,
  touchAsSomeoneElse,
  unarchivedVerificationWrites,
} from '../helpers/verification-retry.js';

async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await run());
  } catch (error) {
    return `threw: ${String((error as Error)?.message ?? error)}`;
  }
}

/** Runs `run`, returning its outcome and every `console.warn` line it wrote. */
async function warned(
  run: () => Promise<unknown>,
): Promise<{ result: string; warnings: string[] }> {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(' '));
    original(...args);
  };
  try {
    return { result: await outcome(run), warnings };
  } finally {
    console.warn = original;
  }
}

test(
  'verification of the combined business leaves no record it first wrote unarchived',
  { timeout: 900_000 },
  async () => {
    await withCombinedBusiness(
      'retry-combined',
      { from: combinedBatches().length - 1, to: combinedBatches().length },
      async (w) => {
        const { verified, unarchived } = await unarchivedVerificationWrites(
          w.database.pool,
        );
        console.log(
          `retry-combined ${JSON.stringify({ verified, unarchived: unarchived.slice(0, 40) })}`,
        );
        assert.ok(
          verified.length >= 2,
          `expected the start-up and the approval verifications: ${JSON.stringify(verified)}`,
        );
        assert.ok(verified.every((release) => release.firstWrites > 100));
        assert.deepEqual(
          unarchived,
          [],
          'verification wrote a first change document the cleanup never archived',
        );
        // Review M2: a fresh install's intermediate releases (admitted in their
        // own table only, each the live pointer in turn) are never leftover
        // candidates, though they have neither a tenant admission nor
        // evidence of their own.
        const intermediates = await w.database.pool.query<{
          tenant_id: string;
          environment_id: string;
          release_id: string;
        }>(
          `SELECT tenant_id::text, environment_id::text, release_id::text
             FROM platform.fresh_tenant_intermediate_release_admissions`,
        );
        assert.ok(
          intermediates.rows.length > 0,
          'the combined business was installed with no intermediate release',
        );
        const client = await w.database.pool.connect();
        try {
          for (const row of intermediates.rows) {
            const candidates = await leftoverCandidateReleases(
              client,
              { tenantId: row.tenant_id, environmentId: row.environment_id },
              row.release_id,
              true,
            );
            assert.ok(
              !candidates.includes(row.release_id),
              `a fresh install's intermediate release ${row.release_id} is a leftover candidate`,
            );
          }
        } finally {
          client.release();
        }
      },
    );
  },
);

test(
  "a recovery killed while clearing another draft's leftovers is approved on the next try; another draft's leftover that cannot be archived refuses nothing; a leftover changed after its proof is refused as touched",
  { timeout: 1_200_000 },
  async () => {
    const label = 'retry-recovery';
    const change = (text: string) =>
      ({
        kind: 'arrangeLayout',
        surface: 'northstar.app:surface.item_list',
        relabel: [{ field: 'northstar.app:field.item_name', label: text }],
      }) as const;
    await withEphemeralPostgres(
      label,
      async (database) => {
        const { connection, pool } = database;
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await startComposedApplication({
          databaseUrl,
          tenantSlug: label,
          port: 0,
          seedProfile: 'distributor',
        });
        const opened = await openCustomizeService({
          databaseUrl,
          tenantSlug: label,
        });
        const draft = async (text: string) => {
          const drafted = await opened.service.draft(
            change(text),
            'declarativeEditor',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          return (drafted as { patchId: string }).patchId;
        };
        const kill = async (
          patchId: string,
          killAt: 'beforeCleanup' | 'recovery' | 'scenarios',
        ) => {
          const killed = await killChild({
            run: 'approve',
            databaseUrl,
            slug: label,
            patchId,
            killAt,
          });
          assert.equal(
            killed.signal,
            'SIGKILL',
            `the child was not killed: ${killed.output.slice(-800)}`,
          );
        };
        try {
          // H1: draft D is killed and leaves its probe records; the approval
          // of another change R is killed while it clears D's leftovers (R
          // has created nothing of its own yet). R is approved on the next
          // try, and nothing is left live.
          const abandoned = await draft('Name abandoned');
          const from = await now(pool);
          await kill(abandoned, 'beforeCleanup');
          const leftovers = await liveSince(pool, from);
          assert.ok(leftovers.length > 5, 'the kill left too little live');
          const next = await draft('Name next');
          const recoveryAt = await now(pool);
          await kill(next, 'recovery');
          // Nothing that existed before the abandoned attempt (the seeded
          // business, written as the same local person the check runs as,
          // under the live release) is taken for a leftover.
          assert.deepEqual(
            await archivedOlder(pool, recoveryAt, from),
            [],
            'the recovery archived a record that existed before the abandoned attempt',
          );
          const cut = await liveSince(pool, from);
          const archivedByRecovery = leftovers.length - cut.length;
          assert.ok(
            archivedByRecovery > 0 && cut.length > 0,
            `the recovery was not cut part way: ${JSON.stringify({ leftovers: leftovers.length, live: cut.length })}`,
          );
          const ownBeforeRetry = await liveSince(pool, recoveryAt);
          assert.deepEqual(
            ownBeforeRetry,
            [],
            'the killed approval created records of its own before its recovery finished',
          );
          const retryAt = await now(pool);
          const reports: CleanupReport[] = [];
          const retried = await outcome(() =>
            cleanupReports.run(reports, () =>
              serialVerificationCleanup.run(true, () =>
                opened.service.approve(next),
              ),
            ),
          );
          console.log(
            `${label} H1 ${JSON.stringify({ leftovers: leftovers.length, archivedByRecovery, retried: retried.slice(0, 600), tail: retried.slice(-400) })}`,
          );
          assert.match(
            retried,
            /"status":"approved"/u,
            `a change whose recovery of another draft's leftovers was killed is not approved on the next try: ${retried.slice(0, 600)}`,
          );
          assert.deepEqual(
            await liveSince(pool, from),
            [],
            'probe records were left live after the retry',
          );
          assert.deepEqual(
            await archivedOlder(pool, recoveryAt, from),
            [],
            'the recovery archived a record that existed before the abandoned attempt',
          );
          // The retry's first archive is of the same record type as the
          // killed recovery's first (serial, newest first, 7 archived): an
          // unsalted retry replays that idempotency key with another record.
          const firstArchive = async (since: string, before: string) =>
            (
              await pool.query<{ record_type: string }>(
                `SELECT record_type FROM platform.trust_business_change_documents
                  WHERE recorded_at >= $1::timestamptz AND recorded_at < $2::timestamptz
                    AND changes @> '[{"fieldId": "archiveStatus"}]'::jsonb
                  ORDER BY recorded_at LIMIT 1`,
                [since, before],
              )
            ).rows[0]?.record_type;
          assert.equal(
            await firstArchive(retryAt, await now(pool)),
            await firstArchive(recoveryAt, retryAt),
            'precondition: the retry does not start on the record type the killed recovery started on',
          );

          // H2: draft D2 is killed; its probe company is then changed by
          // someone else, so D2's records in that company cannot be archived
          // (their company is not one a verification proved it created).
          // The next change is approved anyway, and the records left are
          // logged by name.
          const stuck = await draft('Name stuck');
          const stuckFrom = await now(pool);
          await kill(stuck, 'beforeCleanup');
          const stuckTo = await now(pool);
          const company = await probeCompanyBetween(pool, stuckFrom, stuckTo);
          await touchAsSomeoneElse(pool, company.recordType, company.recordId);
          const third = await draft('Name third');
          const thirdAt = await now(pool);
          const h2 = await warned(() => opened.service.approve(third));
          const log = h2.warnings.find((line) =>
            line.startsWith('VERIFICATION_LEFTOVERS_ARCHIVED'),
          );
          console.log(
            `${label} H2 ${JSON.stringify({ result: h2.result.slice(0, 600), log: log?.slice(0, 600) })}`,
          );
          assert.match(
            h2.result,
            /"status":"approved"/u,
            `another draft's leftover that cannot be archived refused this change: ${h2.result.slice(0, 600)}`,
          );
          assert.match(
            log ?? '',
            /could not be cleared/u,
            `the leftovers that could not be cleared are not logged: ${log ?? '(no log line)'}`,
          );
          const stillLive = await liveSince(pool, stuckFrom);
          assert.ok(stillLive.length > 0, 'nothing of D2 was left to log');
          assert.ok(
            stillLive.some((key) => log?.includes(key)),
            `the log does not name a record left live: ${log ?? ''}`,
          );
          assert.deepEqual(
            await liveSince(pool, thirdAt),
            [],
            "this change's own probe records were left live",
          );

          // M1, re-pointed in review round 2 (H3): draft M is killed during
          // its scenarios (its recovery runs first and archives, so a kill at
          // the first archive would stop it before any scenario). The next
          // approval of M proves its leftovers; then, before its first
          // archive, someone else edits one of them (a change document by
          // another principal and the row revision one higher). That
          // approval refuses it as touched, by name, and does not archive it.
          const moved = await draft('Name moved');
          const movedFrom = await now(pool);
          await kill(moved, 'scenarios');
          const mine = await liveSince(pool, movedFrom);
          assert.ok(mine.length > 1);
          const victim = mine[mine.length - 1]!;
          const [victimId, victimType] = victim.split(' of ') as [
            string,
            string,
          ];
          let edited = false;
          const m1 = await outcome(() =>
            verificationCleanupFault.run(
              async () => {
                if (edited) return;
                edited = true;
                await editAsSomeoneElse(pool, victimType, victimId);
              },
              () =>
                serialVerificationCleanup.run(true, () =>
                  opened.service.approve(moved),
                ),
            ),
          );
          assert.ok(edited, 'the edit after the proof was never made');
          console.log(`${label} M1 ${m1.slice(0, 600)}`);
          assert.doesNotMatch(
            m1,
            /"status":"approved"/u,
            'a leftover changed after its proof was archived over and the change approved',
          );
          assert.match(
            m1,
            /VERIFICATION_PROBE_RECORDS_TOUCHED|someone has changed them/u,
            `a leftover changed after its proof is not refused as touched: ${m1.slice(0, 600)}`,
          );
          assert.ok(
            m1.includes(victim),
            `the refusal does not name the changed record: ${m1.slice(0, 600)}`,
          );
          assert.ok(
            (await liveSince(pool, movedFrom)).includes(victim),
            'a leftover a person changed after its proof was archived',
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
