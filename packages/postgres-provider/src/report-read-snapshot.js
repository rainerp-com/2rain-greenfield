import { withReadSnapshot, withTrustedRequestRead, } from './request-context.js';
export function withReportReadSnapshot(pool, context, run) {
    return withReportSnapshot(pool, context, (read) => read(run));
}
/** The same for a report of several reads: all of them, and every read made
 * between them, see the one snapshot. */
export function withReportSnapshot(pool, context, work) {
    return withReadSnapshot(pool, () => work((run) => withTrustedRequestRead(pool, context, async (client, held) => {
        if (!held)
            throw new Error('Report snapshot unavailable');
        return run(client, held);
    })), { retry: false });
}
