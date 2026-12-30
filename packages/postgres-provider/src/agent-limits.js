import { CONFIRMATION_CLASSES, } from '../../operations-agent/src/risk.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { withWorkflowTransaction, } from './workflow-consumer.js';
async function limitsOf(client, companyId) {
    const { rows } = await client.query('SELECT platform.agent_limits_of($1) AS limits', [companyId]);
    return rows[0].limits.map((row) => ({
        limitId: row.limitId,
        kinds: row.kinds ?? 'all',
        recordTypeIds: row.recordTypeIds ?? 'all',
        how: row.how === 'ask' ? 'ask' : 'never',
        when: row.onlyAlone ? 'nobodyThere' : 'always',
        above: row.currency === null || row.amount === null
            ? null
            : { currency: row.currency, amount: BigInt(row.amount) },
    }));
}
/** What holds now, for the worker, whoever the run belongs to. */
export const agentLimitsForWorker = (pool, scope, companyId) => withWorkflowTransaction(pool, scope, (client) => limitsOf(client, companyId));
/** For a signed-in person in one company. The database asks who it is. */
export class AgentLimitsOfPerson {
    pool;
    person;
    companyId;
    constructor(pool, person, companyId) {
        this.pool = pool;
        this.person = person;
        this.companyId = companyId;
    }
    list() {
        return withTrustedRequestTransaction(this.pool, this.person, (client) => limitsOf(client, this.companyId));
    }
    /** Whether they may add and lift: only then a page offers it. */
    mayChange() {
        return withTrustedRequestTransaction(this.pool, this.person, async (client) => {
            const { rows } = await client.query('SELECT platform.agent_limits_mine($1) AS mine', [this.companyId]);
            return rows[0].mine;
        });
    }
    /** `limitId` is the key of the form: the same form twice adds one. */
    add({ limitId, kinds, recordTypeIds, how, when, above, }) {
        // A kind that does not exist would be a limit that never holds.
        if (kinds !== 'all' &&
            !kinds.every((kind) => CONFIRMATION_CLASSES.includes(kind)))
            throw new Error('a limit needs a kind of deed that there is');
        return withTrustedRequestTransaction(this.pool, this.person, async (client) => {
            const { rows } = await client.query('SELECT platform.agent_limit_add($1,$2,$3,$4,$5,$6,$7,$8) AS id', [
                this.companyId,
                limitId,
                kinds === 'all' ? null : kinds,
                recordTypeIds === 'all' ? null : recordTypeIds,
                how,
                when === 'nobodyThere',
                above?.currency ?? null,
                above?.amount.toString() ?? null,
            ]);
            return rows[0].id;
        });
    }
    /** False when it is not there, or was lifted before. */
    lift(limitId) {
        return withTrustedRequestTransaction(this.pool, this.person, async (client) => {
            const { rows } = await client.query('SELECT platform.agent_limit_lift($1,$2) AS lifted', [this.companyId, limitId]);
            return rows[0].lifted;
        });
    }
}
/**
 * The receipt of one operation under one key, in whatever release it was done;
 * `null`: it did not happen. Never narrowed by release or person: a deed that
 * another release did is done all the same.
 */
export function deedReceipt(pool, person, operationId, key) {
    return withTrustedRequestTransaction(pool, person, async (client) => {
        const { rows } = await client.query(`SELECT principal_id,
              coalesce(mutation_result->>'recordId',mutation_result#>>'{readBack,recordId}') AS record_id,
              coalesce(mutation_result->>'revision',mutation_result#>>'{readBack,revision}') AS revision
         FROM platform.semantic_operation_receipts
        WHERE (tenant_id,environment_id,action_id,idempotency_key)=($1,$2,$3,$4)`, [person.tenantId, person.environmentId, operationId, key]);
        const row = rows[0];
        return row
            ? {
                principalId: row.principal_id,
                recordId: row.record_id,
                revision: row.revision === null ? null : Number(row.revision),
            }
            : null;
    });
}
