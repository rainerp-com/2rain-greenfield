/**
 * TIME-CLOCK slice 1: the provider half of `time.entry/v1`.
 *
 * - The record-page Task path: a registered capability executor behind the
 *   operation gateway (the gateway checks the operation, read-back and company
 *   permissions first; `platform.time_apply` checks clock in's again in SQL).
 * - The Time list: a read model over `platform.time_entries_for_record`.
 * - The person's own clock (A1): `myOpenEntries` and `ownClockOut`, a platform
 *   call that takes the person from the trusted request context. It never goes
 *   through the record type's operation permission and adds no general skip of
 *   the gateway's authorization: it is its own entry point, with the release,
 *   the fence, a catalogued operation (the clock-out of the entry's own block,
 *   chosen in SQL from the pinned catalog), the actor envelope and the four
 *   trust rows. Its reply carries nothing read from a record the person may no
 *   longer see.
 */
import { randomUUID } from 'node:crypto';
import { TIME_CAPABILITY, TIME_ENTRIES_READ_BINDING, } from '@north-star/canonical-model';
import { endedAs, RUNNING_CLOCK_MARKS, } from '../../canonical-model/src/record-fact.js';
import { authorizeCurrentPolicy, trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { OPERATION_BOUNDARY_PERMISSION_ID, parsePinnedOperationCatalog, SEMANTIC_OPERATION_RESULT_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { PROJECTION_FAMILY_IDS } from '@north-star/compiler';
import { overStagesOf } from '../../canonical-model/src/clock-stages.js';
import { firstStageOf } from './first-stage.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withIdempotentRecordWrite, withRecordWrite, } from './record-writer-transaction.js';
import { withIdempotentTransaction, withTrustedRequestRead, } from './request-context.js';
const object = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
function refused(reason = 'timeClock.endpointUnavailable', 
/** TIME-RULES-1: who approved the hours, and when; what is not answered. */
{ said, missing } = {}) {
    throw Object.assign(new Error(reason), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        ...(said !== undefined && { said }),
        ...(missing !== undefined && { missing }),
    });
}
export function timeClockDecision(result) {
    return {
        entryId: result.entryId,
        revision: result.revision,
        state: result.state,
        startedAt: result.startedAt,
        endedAt: result.endedAt,
        seconds: result.seconds,
        workDay: result.workDay,
        personName: result.personName,
        ...(result.act && { act: result.act }),
        ...(result.at && { at: result.at }),
    };
}
/**
 * The writer's input: the record and the command's arguments, passed through
 * unfiltered. The closed key list per command is the writer's (C1): SQL is the
 * one authority that refuses a client-supplied instant.
 */
export function timeClockCommand(input) {
    if (!object(input) || typeof input.recordId !== 'string')
        return null;
    if (Object.keys(input).some((k) => k !== 'recordId' && k !== 'arguments'))
        return null;
    const args = input.arguments ?? {};
    if (!object(args))
        return null;
    return {
        ...args,
        recordId: input.recordId,
    };
}
/** The added line's ID and date only: the rate is never echoed back. */
function labourRateDecision(result) {
    return { lineId: result.lineId, effectiveFrom: result.effectiveFrom };
}
/** The pressing person's own open entry on this record and block, if any. */
export async function openEntryHere(client, releaseId, blockId, recordId) {
    const mine = await client.query('SELECT platform.time_my_open_entries($1) AS mine', [releaseId]);
    return (mine.rows[0]?.mine?.entries.find((entry) => entry.recordId === recordId && entry.blockId === blockId) ?? null);
}
class TimeCapabilityExecutor {
    service;
    capabilityId = TIME_CAPABILITY;
    prepared = new WeakMap();
    constructor(service) {
        this.service = service;
    }
    async prepareAuthorization(request) {
        const binding = request.definition.timeClock;
        const input = request.input;
        if (!binding ||
            binding.bindingVersion !== 'time.entry/v1' ||
            !object(input) ||
            // No record revision: clocking changes no record field.
            Object.hasOwn(input, 'expectedRevision') ||
            !timeClockCommand(input) ||
            request.readBackDefinition.sourceEntityId !== binding.entityId ||
            request.readBackDefinition.queryType !== 'get')
            return refused('timeClock.inputRefused');
        const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
            .payload;
        const entity = storage.entities.find((entry) => entry.entityId === binding.entityId && entry.lifecycle === 'active');
        if (!entity || !/^[a-z_][a-z0-9_]{0,62}$/u.test(entity.physicalTableName))
            return refused();
        // Discovery of the record's company for the gateway's company checks;
        // the writer reads it again under lock. Archived records are found: clock
        // out still works on them, and clock in refuses them in SQL (C13).
        const scope = await withRecordWrite(this.service.pool, request.context, (client) => withModuleRuntimeRole(client, async () => {
            const owner = await client.query(`SELECT ${entity.legalEntity ? 'legal_entity_id' : 'NULL::uuid'} AS company
           FROM north_star_module."${entity.physicalTableName}" WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [
                request.context.tenantId,
                request.context.environmentId,
                input.recordId,
            ]);
            return owner.rows[0] ?? refused();
        }));
        const queryScope = request.readBackDefinition.legalEntityScope;
        if (Boolean(scope.company) !== Boolean(queryScope))
            return refused();
        const authorization = Object.freeze({
            decisionInput: scope.company
                ? { legalEntityId: scope.company }
                : Object.freeze({}),
            legalEntityReadScopeIds: scope.company ? [scope.company] : [],
            readBackArguments: {
                recordId: input.recordId,
                ...(queryScope && scope.company
                    ? {
                        [queryScope.operand.parameterId]: queryScope.cardinality === 'exactlyOne'
                            ? scope.company
                            : [scope.company],
                    }
                    : {}),
            },
        });
        this.prepared.set(authorization, request);
        return authorization;
    }
    /** LOOSE-ENDS-271: the stages of the record, and of the one it is a line of,
     * at which the work is over; the writer asks them under its locks. */
    #over(view, entityId) {
        const { entities, relations } = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget).payload;
        const parent = relations.find((link) => link.sourceEntityId === entityId &&
            link.ownership === 'parentScopedChild')?.targetEntityId;
        const operations = parsePinnedOperationCatalog(view.projections.operation.payload);
        const { surfaces } = view.projections.surface.payload;
        return [entityId, ...(parent ? [parent] : [])].flatMap((type) => overStagesOf(operations, surfaces, type, (stateFieldId) => firstStageOf(entities.find(({ entityId: id }) => id === type), stateFieldId)) ?? []);
    }
    /**
     * OPENED-FILLS-1: whether work that belongs to the record is open, where the
     * owner says that time then goes on it. Read in the clock's own transaction;
     * one opened in that same moment is not waited for.
     */
    async #workOpen(client, rule, recordId) {
        const { entities, relations } = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget).payload;
        const line = entities.find((one) => one.entityId === rule.entityId);
        const link = relations.find((one) => one.sourceEntityId === rule.entityId &&
            one.relationId === rule.relationId);
        const stage = line?.columns.find((one) => one.canonicalFieldId === rule.stateFieldId)
            ?.physicalName ??
            line?.derivedStateFields.find((one) => one.fieldId === rule.stateFieldId)
                ?.physicalName;
        const names = [
            line?.physicalTableName,
            link?.relationColumn.physicalName,
            stage,
        ].map((name) => name !== undefined && /^[a-z_][a-z0-9_]{0,62}$/u.test(name)
            ? `"${name}"`
            : refused());
        const [table, parent, state] = names;
        const { rowCount } = await withModuleRuntimeRole(client, () => client.query(`SELECT 1 FROM north_star_module.${table}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${parent} = $1::uuid AND archived_at IS NULL
            AND ${state}::text = ANY($2::text[]) LIMIT 1`, [recordId, rule.stateIds]));
        return rowCount === 1;
    }
    async execute(request) {
        const prepared = this.prepared.get(request.authorization);
        this.prepared.delete(request.authorization);
        const binding = request.definition.timeClock;
        const command = timeClockCommand(request.input);
        if (!prepared ||
            !binding ||
            !command ||
            prepared.context !== request.context ||
            prepared.view !== request.view ||
            prepared.definition !== request.definition ||
            prepared.input !== request.input ||
            prepared.inputDigest !== request.inputDigest ||
            prepared.readBackDefinition !== request.readBackDefinition)
            return refused();
        const actor = await this.service.actorIssuer.issue(request.context);
        const over = binding.operation === 'clockIn'
            ? JSON.stringify(this.#over(request.view, binding.entityId))
            : null;
        const result = await withIdempotentRecordWrite(this.service.pool, request.context, async (client) => {
            if (binding.operation === 'clockIn' &&
                binding.openWork &&
                (await this.#workOpen(client, binding.openWork, command.recordId)) &&
                // Their clock runs here already: the writer answers, and a press
                // sent twice gets its first answer.
                !(await openEntryHere(client, request.view.release.releaseId, binding.blockId, command.recordId)))
                return refused('timeClock.workOpen');
            if (over !== null)
                await client.query("SELECT set_config('north_star.clock_over',$1,true)", [over]);
            return (await client.query(
            // LABOUR-COST-2: Add a pay rate appends a rate line; the rate
            // writer checks the add permission and the rate read in SQL.
            binding.operation === 'setRate'
                ? 'SELECT platform.labour_rate_apply($1,$2,$3,$4,$5,$6) AS result'
                : 'SELECT platform.time_apply($1,$2,$3,$4,$5,$6) AS result', [
                request.view.release.releaseId,
                request.view.pointer.fence,
                request.definition.operationId,
                request.idempotencyKey,
                command,
                {
                    ...actor.actor,
                    requestId: actor.requestId,
                    channel: request.channel,
                    policyVersion: request.policyVersion,
                },
            ])).rows[0].result;
        });
        if (result.refused)
            return refused(result.refused, result);
        let record = null;
        try {
            const read = await this.service.queryGateway.invoke(request.view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: request.readBackDefinition.queryId,
                arguments: request.authorization.readBackArguments,
            });
            if (read.outcome === 'exact' &&
                read.records[0]?.recordId === command.recordId)
                record = read.records[0];
        }
        catch (error) {
            if (!(error instanceof SemanticQueryPolicyDeniedError))
                throw error;
        }
        return {
            kind: 'semanticOperationResult',
            schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
            operationId: request.definition.operationId,
            outcome: 'succeeded',
            readBack: record,
            capabilityResult: binding.operation === 'setRate'
                ? labourRateDecision(result)
                : timeClockDecision(result),
            trust: {
                changeDocumentId: result.changeDocumentId,
                domainEventId: result.domainEventId,
                invocationId: result.invocationId,
                outboxId: result.outboxId,
            },
            unsupportedReason: null,
        };
    }
}
export const TIME_CAPABILITY_EXECUTOR_FACTORY = {
    capabilityId: TIME_CAPABILITY,
    verificationRefusal: {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        reason: 'timeClock.inputRefused',
    },
    create: (service) => new TimeCapabilityExecutor(service),
};
/**
 * The Time list read: the base get answers the record under the viewer's
 * company scope; the entries are added as one metric value. The company is the
 * scope the gateway already admitted, and SQL filters on it again (C4).
 */
export function timeEntriesReadModel(pool) {
    return async ({ view, definition, result, arguments: args }) => {
        if (result.outcome !== 'exact')
            return result;
        const row = result.records[0];
        const binding = definition.readModel;
        const scope = definition.legalEntityScope;
        const company = scope && object(args) ? args[scope.operand.parameterId] : null;
        const companyId = Array.isArray(company) ? company[0] : company;
        if (!row ||
            result.records.length !== 1 ||
            binding?.binding !== TIME_ENTRIES_READ_BINDING ||
            !binding.resultFields.entries ||
            definition.queryType !== 'get' ||
            (scope && typeof companyId !== 'string'))
            throw new Error('timeClock.invalidEntriesBinding');
        const entries = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.time_entries_for_record($1,$2,$3,$4,$5) AS entries', [
            view.release.releaseId,
            definition.permissionId,
            definition.sourceEntityId,
            row.recordId,
            typeof companyId === 'string' ? companyId : null,
        ])).rows[0].entries);
        // FACTS-1: a clock left running on a record that is over is said here, so
        // the record's Time list and the person's own list both show it.
        const ended = endedAs(parsePinnedOperationCatalog(view.projections.operation.payload), definition.sourceEntityId, row.values);
        const said = ended && Array.isArray(entries)
            ? entries.map((entry) => entry.state === 'open'
                ? {
                    ...entry,
                    marks: [...entry.marks, RUNNING_CLOCK_MARKS[ended]],
                }
                : entry)
            : entries;
        return {
            ...result,
            records: [
                {
                    ...row,
                    values: {
                        ...row.values,
                        [binding.resultFields.entries]: said,
                    },
                },
            ],
        };
    };
}
/**
 * The record's own words: a display value, else its first plain text value
 * (never an identifier such as a choice option).
 */
function recordWords(record, 
/** The type's own name field: a line is not called by its number. */
nameField) {
    const words = (value) => typeof value === 'string' &&
        value.trim().length > 0 &&
        !/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:/u.test(value) &&
        !UUID.test(value);
    const named = nameField
        ? (record.displayValues?.[nameField] ?? record.values[nameField])
        : null;
    if (words(named))
        return named;
    return (Object.values(record.displayValues ?? {}).find(words) ??
        Object.values(record.values).find(words) ??
        null);
}
/**
 * LINE-HOST-1: the field a type's records are found and called by, as its one
 * active lookup declares it (the record page reads the same).
 */
export function nameFieldOf(view, entityId) {
    const lookups = (view.projections.query.payload
        .queries ?? []).filter((query) => query.lifecycle === 'active' &&
        query.queryType === 'resolve' &&
        query.tier === 'q0' &&
        query.sourceEntityId === entityId);
    const keys = lookups.length === 1 ? lookups[0].resolveMatchKeys : undefined;
    return ([...(keys ?? [])].sort((left, right) => Number(right.authority === 'advisory') -
        Number(left.authority === 'advisory') ||
        left.orderKey - right.orderKey)[0]?.fieldId ?? null);
}
export function createTimeClockGateway(options) {
    const { pool, actorIssuer, policy, queryGateway } = options;
    /** A title only through the ordinary read, so a lost grant shows none. */
    const titleOf = async (view, entry) => {
        const operation = parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.lifecycle === 'active' &&
            'timeClock' in op &&
            op.timeClock?.blockId === entry.blockId &&
            op.timeClock.operation === 'clockOut');
        if (!operation)
            return null;
        const queries = view.projections.query.payload.queries;
        const query = queries?.find((q) => q.queryId === operation.readBackQueryId);
        if (!query)
            return null;
        const scope = query.legalEntityScope;
        if (scope && !entry.companyId)
            return null;
        try {
            const read = await queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: query.queryId,
                arguments: {
                    recordId: entry.recordId,
                    ...(scope && entry.companyId
                        ? {
                            [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                                ? entry.companyId
                                : [entry.companyId],
                        }
                        : {}),
                },
            });
            const record = read.records[0];
            if (read.outcome !== 'exact' || record?.recordId !== entry.recordId)
                return null;
            return recordWords(record, nameFieldOf(view, entry.entityId));
        }
        catch {
            return null;
        }
    };
    return {
        async corrections(view, input) {
            const permissionId = view.projections.query.payload.queries?.find((query) => query.lifecycle !== 'retired' &&
                query.sourceEntityId === input.entityId &&
                query.readModel?.binding === TIME_ENTRIES_READ_BINDING)?.permissionId;
            if (!permissionId)
                return null;
            return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.time_corrections_for_record($1,$2,$3,$4,$5) AS answer', [
                view.release.releaseId,
                permissionId,
                input.entityId,
                input.recordId,
                input.companyId,
            ])).rows[0].answer).catch((error) => {
                if (error instanceof Error && error.message === 'timeClock.readRefused')
                    return null;
                throw error;
            });
        },
        async payRates(view, input) {
            return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.labour_rates_for_record($1,$2,$3) AS rates', [view.release.releaseId, input.entityId, input.recordId])).rows[0].rates);
        },
        async myOpenEntries(view) {
            const answer = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.time_my_open_entries($1) AS mine', [
                view.release.releaseId,
            ])).rows[0].mine);
            const entries = answer?.entries ?? [];
            return {
                name: answer?.name ?? null,
                flagOpenAfterHours: answer?.flagOpenAfterHours ?? null,
                entries: await Promise.all(entries.map(async (entry) => ({
                    ...entry,
                    title: await titleOf(view, entry),
                }))),
            };
        },
        async ownClockOut(view, input) {
            if (typeof input.entryId !== 'string' ||
                !UUID.test(input.entryId) ||
                !Number.isSafeInteger(input.entryRevision) ||
                input.entryRevision < 1)
                return { refused: 'timeClock.inputRefused' };
            const command = {
                entryId: input.entryId,
                entryRevision: input.entryRevision,
                ...(typeof input.note === 'string' && input.note.length > 0
                    ? { note: input.note }
                    : {}),
                ...(input.jobToo && { jobToo: true }),
                ...(input.breakOnly && { act: 'breakEnd' }),
            };
            // The platform boundary every operation passes; NOT the record type's
            // operation permission, and NOT the record's read permission (§6.4).
            const decision = await authorizeCurrentPolicy(await policy(view), view, OPERATION_BOUNDARY_PERMISSION_ID, Object.freeze({
                input: command,
                kind: 'semanticOperationPolicyInput',
                operationId: 'northstar.time:operation.own_clock_out',
                requestId: view.requestId,
                schemaVersion: 'northstar.semantic-operation-policy-input/v1',
            }));
            if (decision.decision !== 'ALLOW')
                return { refused: 'timeClock.endpointUnavailable' };
            const context = trustedContextForRequestRuntimeView(view);
            const actor = await actorIssuer.issue(context);
            const result = await withIdempotentTransaction(pool, context, async (client) => (await client.query('SELECT platform.time_own_clock_out($1,$2,$3,$4,$5) AS result', [
                view.release.releaseId,
                view.pointer.fence,
                input.idempotencyKey ?? randomUUID(),
                command,
                {
                    ...actor.actor,
                    requestId: actor.requestId,
                    channel: 'UI',
                    policyVersion: decision.policyVersion,
                },
            ])).rows[0].result);
            if (result.refused)
                return { refused: result.refused };
            return {
                ...timeClockDecision(result),
                invocationId: result.invocationId,
            };
        },
    };
}
