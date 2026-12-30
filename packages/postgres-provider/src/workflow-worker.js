import pg from 'pg';
import { superviseWorkerPolls, } from './worker-scheduler.js';
import { PostgresWorkflowConsumer, WorkflowDateRowsDeferred, } from './workflow-consumer.js';
import { PostgresWorkflowExecution, } from './workflow-execution.js';
import { PostgresWorkflowGateway } from './workflow-gateway.js';
/** One scheduler pass. Separate pools keep enumeration off the request role. */
export class PostgresWorkflowWorker {
    workerPool;
    #consumer;
    #execution;
    #gateway;
    constructor(workerPool, runtimePool, writeInvariants, businessClock, companyCodeHere = false) {
        this.workerPool = workerPool;
        this.#consumer = new PostgresWorkflowConsumer(workerPool);
        this.#gateway = new PostgresWorkflowGateway(runtimePool, writeInvariants, undefined, companyCodeHere);
        this.#execution = new PostgresWorkflowExecution(workerPool, runtimePool, this.#gateway, undefined, businessClock);
    }
    async poll() {
        const failures = [];
        for (const scope of await this.#consumer.scopes()) {
            try {
                await this.#consumer.claim(scope);
            }
            catch (error) {
                failures.push(error);
                // X4-check 5: the claim committed and only some date rows were
                // deferred (surfaced above); running runs still advance.
                if (!(error instanceof WorkflowDateRowsDeferred))
                    continue;
            }
            try {
                await this.#execution.tick(scope);
            }
            catch (error) {
                failures.push(error);
            }
        }
        if (failures.length)
            throw new AggregateError(failures, 'Workflow scheduler pass failed');
    }
}
export function workflowSchedulerConfig(env) {
    const enabled = env.NORTH_STAR_WORKFLOW_SCHEDULER;
    if (enabled === undefined || enabled === 'off')
        return undefined;
    if (enabled !== 'on')
        throw new Error('NORTH_STAR_WORKFLOW_SCHEDULER must be on or off');
    const workerDatabaseUrl = env.NORTH_STAR_WORKFLOW_WORKER_DATABASE_URL;
    const runtimeDatabaseUrl = env.NORTH_STAR_WORKFLOW_RUNTIME_DATABASE_URL;
    validateRoleUrl(workerDatabaseUrl, 'north_star_workflow_worker');
    validateRoleUrl(runtimeDatabaseUrl, 'north_star_runtime');
    return { workerDatabaseUrl, runtimeDatabaseUrl };
}
function validateRoleUrl(url, role) {
    if (!url)
        throw new Error(`Workflow scheduler requires a database URL for ${role}`);
    let parsed;
    try {
        parsed = new URL(url);
    }
    catch {
        throw new Error(`Invalid workflow scheduler database URL for ${role}`);
    }
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol) ||
        parsed.username !== role)
        throw new Error(`Workflow scheduler requires a database URL for ${role}`);
}
export function startWorkflowScheduler(config, reportFailure, registrations, writeInvariants) {
    validateRoleUrl(config.workerDatabaseUrl, 'north_star_workflow_worker');
    validateRoleUrl(config.runtimeDatabaseUrl, 'north_star_runtime');
    const workerPool = new pg.Pool({
        connectionString: config.workerDatabaseUrl,
        connectionTimeoutMillis: 5_000,
        max: 2,
    });
    const runtimePool = new pg.Pool({
        connectionString: config.runtimeDatabaseUrl,
        connectionTimeoutMillis: 5_000,
        max: 4,
    });
    workerPool.on('error', reportFailure);
    runtimePool.on('error', reportFailure);
    const worker = new PostgresWorkflowWorker(workerPool, runtimePool, writeInvariants, config.businessClock, config.companyCodeHere);
    const stop = superviseWorkerPolls([...registrations.map((register) => register(workerPool)), worker], reportFailure);
    return {
        worker,
        async close() {
            await stop();
            await Promise.all([workerPool.end(), runtimePool.end()]);
        },
    };
}
export function superviseWorkflowPolls(worker, reportFailure, interval) {
    return superviseWorkerPolls([worker], reportFailure, interval);
}
