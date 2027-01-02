/**
 * PUBLISH-RETRY-1: a process that starts a release verification and is killed
 * outright (SIGKILL: no `finally`, no cleanup, its connections dropped) at a
 * chosen point, the way a deploy, a restart or a power cut ends one.
 *
 *   node --import tsx test/helpers/verification-kill-child.ts '<json>'
 *
 * `json`: `{ "run": "approve", "databaseUrl", "slug", "patchId", "killAt" }`
 * approves a drafted change through the Customize service a person uses;
 * `{ "run": "start", "databaseUrl", "slug", "killAt" }` starts the measured
 * application's runtime (`measuredApplication`), which verifies its
 * first-party releases. `killAt` is `scenarios` (once the verification has
 * written 200 change documents), `beforeCleanup` (the scenarios returned, no
 * record archived yet), `cleanup` (after 5 archives) or `recovery` (after the
 * first 7 archives of a serial cleanup, whose order a later run repeats exactly), or
 * `none`. `combined` (approve only): the Customize service runs the combined
 * business installed with that many of its changes (`installableRelease`).
 * `beforeTrialPlaces`: the check runs in the company's own environment, as a
 * program from before PUBLISH-CLEAN-1 slice 2 ran it (approve only).
 *
 * Exit code 0 means the run finished without being killed.
 */
import pg from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  cleanupReports,
  serialVerificationCleanup,
  verificationCleanupFault,
  type CleanupReport,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { beforeTrialPlaces } from './before-trial-places.js';
import { installableRelease } from './combined-business.js';
import { combinedBatches } from './combined-business-world.js';
import { startRuntime } from './customization-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { measuredFixture } from './measured-entry-fixture.js';

export type KillAt =
  'scenarios' | 'beforeCleanup' | 'cleanup' | 'recovery' | 'none';

/** The two-release measured (quantity-entry) application: fixture clears. */
export function measuredApplication() {
  const fixture = measuredFixture();
  const baseOnly = measuredFixture(true);
  const ancestor = rentalApplication(baseOnly.authored, baseOnly.bindings);
  const head = rentalApplication(
    fixture.authored,
    fixture.bindings,
    parseCompiledApplication(ancestor).application.compiled,
  );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v2',
    bootstrap: ancestor.bootstrap,
    applications: [ancestor.application, head.application],
  };
}

function die(): never {
  process.kill(process.pid, 'SIGKILL');
  throw new Error('unreachable');
}

async function main(): Promise<void> {
  const input = JSON.parse(process.argv[2]!) as {
    readonly run: 'approve' | 'start';
    readonly databaseUrl: string;
    readonly slug: string;
    readonly patchId?: string;
    readonly killAt: KillAt;
    readonly combined?: number;
    readonly beforeTrialPlaces?: boolean;
  };
  if (input.killAt === 'scenarios') {
    // Watch from a connection of its own; kill once the verification has
    // written 200 change documents (well inside its scenarios).
    const watcher = new pg.Pool({
      connectionString: input.databaseUrl,
      max: 1,
    });
    const { rows } = await watcher.query<{ at: string }>(
      'SELECT clock_timestamp()::text AS at',
    );
    const since = rows[0]!.at;
    const poll = setInterval(() => {
      void watcher
        .query<{ n: number }>(
          `SELECT count(*)::int AS n FROM platform.trust_business_change_documents
            WHERE recorded_at > $1::timestamptz`,
          [since],
        )
        .then((result) => {
          if (result.rows[0]!.n >= 200) die();
        });
    }, 50);
    poll.unref();
  }
  const fault =
    input.killAt === 'beforeCleanup'
      ? (archived: number) => {
          if (archived === 0) die();
        }
      : input.killAt === 'cleanup'
        ? (archived: number) => {
            if (archived === 5) die();
          }
        : input.killAt === 'recovery'
          ? (archived: number) => {
              if (archived === 7) die();
            }
          : () => undefined;
  if (input.run === 'approve') {
    const opened = await openCustomizeService({
      databaseUrl: input.databaseUrl,
      tenantSlug: input.slug,
      ...(input.combined === undefined
        ? {}
        : {
            compiledApplication: installableRelease(
              combinedBatches().slice(0, input.combined),
            ),
          }),
    });
    try {
      const approve = () =>
        verificationCleanupFault.run(fault, () =>
          input.beforeTrialPlaces
            ? beforeTrialPlaces(() => opened.service.approve(input.patchId!))
            : opened.service.approve(input.patchId!),
        );
      const outcome =
        input.killAt === 'recovery'
          ? await serialVerificationCleanup.run(true, approve)
          : await approve();
      process.stdout.write(`OUTCOME ${JSON.stringify(outcome)}\n`);
    } finally {
      await opened.close();
    }
  } else {
    const reports: CleanupReport[] = [];
    const runtime = await cleanupReports.run(reports, () =>
      verificationCleanupFault.run(fault, () =>
        startRuntime(input.databaseUrl, input.slug, {
          compiledApplication: measuredApplication(),
        }),
      ),
    );
    // How many verifications this process ran (one cleanup report each).
    process.stdout.write(`STARTED verified ${String(reports.length)}\n`);
    await runtime.close();
  }
  process.exit(0);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    process.stdout.write(
      `FAILED ${String((error as Error)?.message ?? error)}\n`,
    );
    process.exit(3);
  });
}
