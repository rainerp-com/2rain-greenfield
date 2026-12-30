"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.raceFirstAssignmentWithRetirement = raceFirstAssignmentWithRetirement;
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:timers/promises");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
async function raceFirstAssignmentWithRetirement(pool, databaseUrl, view, library, target, context, revision, first) {
    const runtime = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 1);
    const common = [
        target.company,
        view.release.releaseId,
        view.pointer.fence,
        target.form,
        context,
        0,
        revision.revisionId,
    ];
    const retire = [
        view.release.releaseId,
        view.pointer.fence,
        revision.templateId,
        1,
    ];
    let competing;
    try {
        await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (client) => {
            const { rows: [holder], } = await client.query('SELECT pg_backend_pid() AS pid');
            await client.query(first === 'assign'
                ? 'SELECT platform.assign_record_template($1,$2,$3,$4,$5,$6,$7)'
                : 'SELECT platform.retire_record_template($1,$2,$3,$4)', first === 'assign' ? common : retire);
            competing = Promise.allSettled([
                first === 'assign'
                    ? library.retire(view, revision.templateId, 1)
                    : library.assign(view, target, context, 0, revision.revisionId),
            ]);
            const deadline = performance.now() + 8000;
            do {
                const { rows: [s], } = await pool.query(`SELECT EXISTS(SELECT FROM pg_locks l
          WHERE locktype='advisory' AND NOT granted AND $1=ANY(pg_blocking_pids(l.pid))) AS blocked`, [holder.pid]);
                if (s.blocked)
                    return;
                await (0, promises_1.setTimeout)(15);
            } while (performance.now() < deadline);
            strict_1.default.fail('the competing writer did not wait for the same company library lock');
        });
        const [result] = await competing;
        strict_1.default.equal(result.status, first === 'assign' ? 'fulfilled' : 'rejected');
        strict_1.default.equal(await library.assignmentVersion(view, target, context), first === 'assign' ? 1 : 0);
        await strict_1.default.rejects(library.assign(view, target, context, first === 'assign' ? 1 : 0, revision.revisionId), /template.revisionUnavailable/u);
    }
    finally {
        await competing;
        await runtime.end();
    }
}
