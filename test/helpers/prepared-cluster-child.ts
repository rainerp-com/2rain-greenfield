/**
 * CI-SPEED-5: one call in a process of its own, as each test file of a shard
 * is (`node --test` starts one per file). `write` leaves every trace, in the
 * cluster and in this Node process; `read` prints what it can see of them.
 * Both start on the backup another process made (PREPARED_CLUSTERS_DIR).
 */
import { LINEAGE_INSTALL_VOLUME } from './postgres.js';
import { withPreparedCluster } from './prepared-cluster.js';
import {
  contentsOf,
  leaveTraces,
  listening,
  TRACE_SETTINGS,
  tracesSeen,
} from './prepared-cluster-traces.js';

/** Module state: what a fixture module would remember between two calls. */
const remembered = globalThis as { leakProbeModuleState?: string };

const RealDate = Date;
const inProcess = () => [
  ...(process.env.LEAK_PROBE === undefined ? [] : ['environment']),
  ...(remembered.leakProbeModuleState === undefined ? [] : ['module state']),
  ...(new Date().getUTCFullYear() < 2020 ? ['clock'] : []),
  ...(process.getActiveResourcesInfo().includes('TCPServerWrap')
    ? ['listening port']
    : []),
];

async function main([mode, key]: string[]) {
  await withPreparedCluster(
    'leak-child',
    {
      key: key!,
      install: () => Promise.reject(new Error('the backup was not found')),
    },
    async (database, prepared) => {
      const before = await contentsOf(database);
      const ear = await listening(database);
      const traces = mode === 'write' ? await leaveTraces(database) : undefined;
      const { createServer } = await import('node:net');
      const server = createServer();
      if (mode === 'write') {
        process.env.LEAK_PROBE = 'left';
        remembered.leakProbeModuleState = 'left';
        await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
        globalThis.Date = class extends RealDate {
          constructor() {
            super(0);
          }
        } as DateConstructor;
      }
      const process_ = inProcess();
      globalThis.Date = RealDate;
      delete process.env.LEAK_PROBE;
      const seen = await tracesSeen(database, before, await ear.settled());
      console.log(
        JSON.stringify({
          prepared,
          seen,
          process: process_,
          rows: [...before.rows],
          sequences: before.sequences,
        }),
      );
      await traces?.close();
      await ear.close();
      if (server.listening)
        await new Promise((done) => server.close(() => done(undefined)));
    },
    { ...LINEAGE_INSTALL_VOLUME, settings: TRACE_SETTINGS },
  );
}
main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
