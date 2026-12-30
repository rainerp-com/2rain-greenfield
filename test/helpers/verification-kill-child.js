"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.measuredApplication = measuredApplication;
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
 *
 * Exit code 0 means the run finished without being killed.
 */
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const verification_cleanup_order_js_1 = require("../../packages/postgres-provider/src/verification-cleanup-order.js");
const combined_business_js_1 = require("./combined-business.js");
const combined_business_world_js_1 = require("./combined-business-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const measured_entry_fixture_js_1 = require("./measured-entry-fixture.js");
/** The two-release measured (quantity-entry) application: fixture clears. */
function measuredApplication() {
    const fixture = (0, measured_entry_fixture_js_1.measuredFixture)();
    const baseOnly = (0, measured_entry_fixture_js_1.measuredFixture)(true);
    const ancestor = (0, line_totals_fixture_js_1.rentalApplication)(baseOnly.authored, baseOnly.bindings);
    const head = (0, line_totals_fixture_js_1.rentalApplication)(fixture.authored, fixture.bindings, (0, composed_application_runtime_js_1.parseCompiledApplication)(ancestor).application.compiled);
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v2',
        bootstrap: ancestor.bootstrap,
        applications: [ancestor.application, head.application],
    };
}
function die() {
    process.kill(process.pid, 'SIGKILL');
    throw new Error('unreachable');
}
async function main() {
    const input = JSON.parse(process.argv[2]);
    if (input.killAt === 'scenarios') {
        // Watch from a connection of its own; kill once the verification has
        // written 200 change documents (well inside its scenarios).
        const watcher = new pg_1.default.Pool({
            connectionString: input.databaseUrl,
            max: 1,
        });
        const { rows } = await watcher.query('SELECT clock_timestamp()::text AS at');
        const since = rows[0].at;
        const poll = setInterval(() => {
            void watcher
                .query(`SELECT count(*)::int AS n FROM platform.trust_business_change_documents
            WHERE recorded_at > $1::timestamptz`, [since])
                .then((result) => {
                if (result.rows[0].n >= 200)
                    die();
            });
        }, 50);
        poll.unref();
    }
    const fault = input.killAt === 'beforeCleanup'
        ? (archived) => {
            if (archived === 0)
                die();
        }
        : input.killAt === 'cleanup'
            ? (archived) => {
                if (archived === 5)
                    die();
            }
            : input.killAt === 'recovery'
                ? (archived) => {
                    if (archived === 7)
                        die();
                }
                : () => undefined;
    if (input.run === 'approve') {
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: input.databaseUrl,
            tenantSlug: input.slug,
            ...(input.combined === undefined
                ? {}
                : {
                    compiledApplication: (0, combined_business_js_1.installableRelease)((0, combined_business_world_js_1.combinedBatches)().slice(0, input.combined)),
                }),
        });
        try {
            const approve = () => verification_cleanup_order_js_1.verificationCleanupFault.run(fault, () => opened.service.approve(input.patchId));
            const outcome = input.killAt === 'recovery'
                ? await verification_cleanup_order_js_1.serialVerificationCleanup.run(true, approve)
                : await approve();
            process.stdout.write(`OUTCOME ${JSON.stringify(outcome)}\n`);
        }
        finally {
            await opened.close();
        }
    }
    else {
        const reports = [];
        const runtime = await verification_cleanup_order_js_1.cleanupReports.run(reports, () => verification_cleanup_order_js_1.verificationCleanupFault.run(fault, () => (0, customization_fixture_js_1.startRuntime)(input.databaseUrl, input.slug, {
            compiledApplication: measuredApplication(),
        })));
        // How many verifications this process ran (one cleanup report each).
        process.stdout.write(`STARTED verified ${String(reports.length)}\n`);
        await runtime.close();
    }
    process.exit(0);
}
if (require.main === module) {
    main().catch((error) => {
        process.stdout.write(`FAILED ${String(error?.message ?? error)}\n`);
        process.exit(3);
    });
}
