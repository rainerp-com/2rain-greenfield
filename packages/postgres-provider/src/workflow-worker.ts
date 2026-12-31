import pg, { type Pool } from 'pg';
import {
  superviseWorkerPolls,
  type ScheduledWorker,
} from './worker-scheduler.js';

import {
  PostgresWorkflowConsumer,
  withWorkflowTransaction,
  WorkflowDateRowsDeferred,
} from './workflow-consumer.js';
import {
  PostgresWorkflowExecution,
  type WorkflowBusinessClock,
} from './workflow-execution.js';
import { CLOCK_LANES, registerWorkflowClocks } from './workflow-clock.js';
import { PostgresWorkflowGateway } from './workflow-gateway.js';
import { startByFile, startByMail } from './workflow-mail.js';
import { WorkflowPapers, type PaperReaderServices } from './workflow-papers.js';
import { readProgramsHere } from './programs-here.js';
import type { ModuleWriteInvariantProvider } from './module-write-invariants.js';

/** One scheduler pass. Separate pools keep enumeration off the request role. */
export class PostgresWorkflowWorker {
  readonly #consumer: PostgresWorkflowConsumer;
  readonly #execution: PostgresWorkflowExecution;
  readonly #gateway: PostgresWorkflowGateway;
  readonly #clocks: ScheduledWorker;
  readonly #papers: WorkflowPapers | undefined;

  constructor(
    private readonly workerPool: Pool,
    runtimePool: Pool,
    writeInvariants: readonly ModuleWriteInvariantProvider[],
    businessClock?: WorkflowBusinessClock,
    companyCodeHere = false,
    narrowsNoQuery = false,
    /** BILL-IN-1: the reader of papers; without it none is read. */
    reader?: PaperReaderServices,
  ) {
    this.#papers = reader && new WorkflowPapers(runtimePool, reader);
    this.#consumer = new PostgresWorkflowConsumer(workerPool);
    this.#gateway = new PostgresWorkflowGateway(
      runtimePool,
      writeInvariants,
      narrowsNoQuery ? null : undefined,
      companyCodeHere,
      this.#papers,
    );
    this.#clocks = registerWorkflowClocks((run, each, start) =>
      this.#gateway.found(run, each, start),
    )(workerPool);
    this.#execution = new PostgresWorkflowExecution(
      workerPool,
      runtimePool,
      this.#gateway,
      undefined,
      businessClock,
    );
  }

  /** What is read beside the passes has ended: its answers are kept. */
  async settled(): Promise<void> {
    await this.#papers?.settled();
  }

  async poll(): Promise<void> {
    // PROGRAMS-SIGNED-1: asked at each pass, so that the word stops what runs.
    // The database refuses a start and a write by itself where it is shut.
    if (!(await readProgramsHere(this.workerPool)).open) return;
    const failures: unknown[] = [];
    const scopes = await this.#consumer.scopes();
    // START-1: what a clock starts, goes on in the same pass; what takes long
    // goes on beside it. Where no company has a live version there is no clock.
    if (scopes.length)
      try {
        await this.#clocks.poll();
      } catch (error) {
        failures.push(error);
      }
    for (const scope of scopes) {
      try {
        await this.#consumer.claim(scope);
      } catch (error) {
        failures.push(error);
        // X4-check 5: the claim committed and only some date rows were
        // deferred (surfaced above); running runs still advance.
        if (!(error instanceof WorkflowDateRowsDeferred)) continue;
      }
      // BILL-IN-1, MAIL-2: what a handed-in file or an email starts, goes on in
      // the same pass. Files first: a flood of mail keeps nobody's photo waiting.
      for (const start of [startByFile, startByMail])
        try {
          await start(this.workerPool, scope);
        } catch (error) {
          failures.push(error);
        }
      // BILL-IN-1: the words of a paper that was read go after a year.
      try {
        await withWorkflowTransaction(this.workerPool, scope, (client) =>
          client.query('SELECT platform.file_readings_blank()'),
        );
      } catch (error) {
        failures.push(error);
      }
      try {
        await this.#execution.tick(scope);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length)
      throw new AggregateError(failures, 'Workflow scheduler pass failed');
  }
}

export interface WorkflowSchedulerConfig {
  readonly businessClock?: WorkflowBusinessClock;
  readonly workerDatabaseUrl: string;
  readonly runtimeDatabaseUrl: string;
  /** The composition's word that a company's own programs may run beside it. */
  readonly companyCodeHere?: boolean;
  /** Its word that no query is narrowed beside it, so that a rule may read a
   * total (G13 B3). Left out, such a rule fails closed. */
  readonly narrowsNoQuery?: boolean;
  /** BILL-IN-1: named by no deployment yet; a paper is read only with it. */
  readonly papers?: PaperReaderServices;
}

export function workflowSchedulerConfig(
  env: NodeJS.ProcessEnv,
): WorkflowSchedulerConfig | undefined {
  const enabled = env.NORTH_STAR_WORKFLOW_SCHEDULER;
  if (enabled === undefined || enabled === 'off') return undefined;
  if (enabled !== 'on')
    throw new Error('NORTH_STAR_WORKFLOW_SCHEDULER must be on or off');
  const workerDatabaseUrl = env.NORTH_STAR_WORKFLOW_WORKER_DATABASE_URL;
  const runtimeDatabaseUrl = env.NORTH_STAR_WORKFLOW_RUNTIME_DATABASE_URL;
  validateRoleUrl(workerDatabaseUrl, 'north_star_workflow_worker');
  validateRoleUrl(runtimeDatabaseUrl, 'north_star_runtime');
  return { workerDatabaseUrl, runtimeDatabaseUrl };
}

function validateRoleUrl(
  url: string | undefined,
  role: string,
): asserts url is string {
  if (!url)
    throw new Error(`Workflow scheduler requires a database URL for ${role}`);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid workflow scheduler database URL for ${role}`);
  }
  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    parsed.username !== role
  )
    throw new Error(`Workflow scheduler requires a database URL for ${role}`);
}

export function startWorkflowScheduler(
  config: WorkflowSchedulerConfig,
  reportFailure: () => void,
  registrations: readonly ((pool: Pool) => ScheduledWorker)[],
  writeInvariants: readonly ModuleWriteInvariantProvider[],
) {
  validateRoleUrl(config.workerDatabaseUrl, 'north_star_workflow_worker');
  validateRoleUrl(config.runtimeDatabaseUrl, 'north_star_runtime');
  const workerPool = new pg.Pool({
    connectionString: config.workerDatabaseUrl,
    connectionTimeoutMillis: 5_000,
    max: 2 + CLOCK_LANES,
  });
  const runtimePool = new pg.Pool({
    connectionString: config.runtimeDatabaseUrl,
    connectionTimeoutMillis: 5_000,
    max: 4 + CLOCK_LANES,
  });
  workerPool.on('error', reportFailure);
  runtimePool.on('error', reportFailure);
  const worker = new PostgresWorkflowWorker(
    workerPool,
    runtimePool,
    writeInvariants,
    config.businessClock,
    config.companyCodeHere,
    config.narrowsNoQuery,
    config.papers,
  );
  const stop = superviseWorkerPolls(
    [...registrations.map((register) => register(workerPool)), worker],
    reportFailure,
  );
  return {
    worker,
    async close() {
      await stop();
      await worker.settled();
      await Promise.all([workerPool.end(), runtimePool.end()]);
    },
  };
}

export function superviseWorkflowPolls(
  worker: ScheduledWorker,
  reportFailure: () => void,
  interval?: number,
) {
  return superviseWorkerPolls([worker], reportFailure, interval);
}
