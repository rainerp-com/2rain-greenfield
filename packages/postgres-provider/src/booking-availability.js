import { BOOKING_AVAILABILITY_BINDING, BOOKING_AVAILABILITY_MAX_AMONG, BOOKING_AVAILABILITY_QUERY_READER, } from '@north-star/canonical-model';
import { z } from 'zod';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { registeredQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestRead } from './request-context.js';
import { bookingsOfRecord } from './move-conditions.js';
const quantity = z
    .string()
    .regex(/^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,18})?$/u)
    .refine((value) => /[1-9]/u.test(value));
export const BookingAvailabilityArguments = z.strictObject({
    from: z.iso.datetime({ offset: true }),
    until: z.iso.datetime({ offset: true }),
    quantity: quantity.optional(),
    work: z
        .strictObject({
        operationId: z.string().min(1).max(180),
        recordId: z.uuid(),
        companyId: z.uuid().optional(),
    })
        .optional(),
    among: z.array(z.uuid()).max(BOOKING_AVAILABILITY_MAX_AMONG).optional(),
    /** BOOKING-EDGES-1 (N7): also what takes each resource in the window: the
     * bookings that overlap it, the record that booked it named only where the
     * caller may read that record. */
    taken: z.literal(true).optional(),
    /** RESOURCE-ALLOCATION-1 (ruling 4): find first available. The earliest
     * start in [from, until) at which each offered named resource takes an
     * allocation this long (platform.booking_first_available, migration 0197). */
    first: z
        .strictObject({
        seconds: z
            .int()
            .min(60)
            .max(31 * 86400),
    })
        .optional(),
});
/**
 * `booking.availability/v1` (BOOKING-2). The gateway has already read the
 * anchor resource under the caller's grants and company scope. Every other
 * candidate is read through the declared Q0 resource get with the same scope
 * arguments; one the caller cannot see is dropped and only counted. The
 * routine then re-checks every candidate's company and both reads in
 * PostgreSQL and returns remaining quantities only.
 */
export function bookingAvailabilityReadModel(pool) {
    return async ({ view, definition, result, arguments: args, gateway }) => {
        if (result.outcome !== 'exact')
            return result;
        const row = result.records[0];
        const binding = definition.readModel;
        const resourceQuery = binding?.queries.resource?.targetId;
        if (!row ||
            result.records.length !== 1 ||
            binding?.binding !== BOOKING_AVAILABILITY_BINDING ||
            !binding.resultFields.availability ||
            !resourceQuery ||
            definition.queryType !== 'get' ||
            (view.projections.query.requiredRuntimeCapability?.minimumVersion ?? 0) <
                BOOKING_AVAILABILITY_QUERY_READER ||
            !args ||
            Array.isArray(args) ||
            typeof args !== 'object' ||
            !('availability' in args))
            throw new Error('booking.invalidAvailabilityBinding');
        const ask = BookingAvailabilityArguments.parse(args.availability);
        // The same company-scope arguments, without this read's own window.
        const scope = Object.fromEntries(Object.entries(args).filter(([key]) => key !== 'availability' && key !== 'recordId'));
        if (ask.work) {
            const { operationId, recordId, companyId } = ask.work;
            const hold = parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => op.operationId === operationId);
            const owner = hold && registeredQueryFromPinnedView(view, hold.readBackQueryId);
            if (!owner ||
                hold?.lifecycle !== 'active' ||
                !('booking' in hold) ||
                hold.booking?.bindingVersion !== 'booking.commitment/v1' ||
                hold.booking.operation !== 'hold' ||
                hold.booking.resourceEntity !== row.entityId)
                throw new Error('booking.eligibilityWorkRequired');
            const requestedScope = definition.legalEntityScope &&
                scope[definition.legalEntityScope.operand.parameterId];
            if (companyId &&
                requestedScope &&
                !(Array.isArray(requestedScope)
                    ? requestedScope.includes(companyId)
                    : companyId === requestedScope))
                throw new Error('booking.eligibilityWorkRequired');
            const company = companyId ?? requestedScope;
            const ownerScope = owner.legalEntityScope;
            const seen = await gateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: owner.queryId,
                arguments: {
                    recordId,
                    ...(ownerScope && company
                        ? {
                            [ownerScope.operand.parameterId]: ownerScope.cardinality === 'exactlyOne' &&
                                Array.isArray(company) &&
                                company.length === 1
                                ? company[0]
                                : ownerScope.cardinality !== 'exactlyOne' &&
                                    typeof company === 'string'
                                    ? [company]
                                    : company,
                        }
                        : {}),
                },
            });
            if (seen.outcome !== 'exact' ||
                seen.records.length !== 1 ||
                seen.records[0]?.recordId.toLowerCase() !== recordId.toLowerCase() ||
                seen.records[0].archived)
                throw new Error('booking.eligibilityWorkRequired');
        }
        const anchor = row.recordId.toLowerCase();
        const requested = [
            ...new Set((ask.among ?? []).map((id) => id.toLowerCase())),
        ].filter((id) => id !== anchor);
        const visible = [anchor];
        // N7: the value that blocks a resource, as this caller reads the record.
        const blockField = parsePinnedOperationCatalog(view.projections.operation.payload).flatMap((op) => {
            const b = op.booking;
            return op.lifecycle === 'active' && b?.resourceEntity === row.entityId
                ? (b.resourceBlocks?.fieldId ?? [])
                : [];
        })[0];
        const states = new Map();
        const stateOf = (record) => {
            const value = blockField ? record.values[blockField] : null;
            return typeof value === 'string' ? value : null;
        };
        states.set(anchor, stateOf(row));
        for (const id of requested) {
            const seen = await gateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: resourceQuery,
                arguments: { ...scope, recordId: id },
            });
            const record = seen.records[0];
            if (seen.kind === 'semanticQueryResult' &&
                seen.outcome === 'exact' &&
                seen.records.length === 1 &&
                record?.recordId.toLowerCase() === id &&
                record.entityId === row.entityId &&
                !record.archived) {
                visible.push(id);
                states.set(id, stateOf(record));
            }
        }
        const answer = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
            const { rows } = await client.query('SELECT platform.booking_availability($1,$2,$3,$4::uuid[],$5,$6,$7,$8,$9) AS answer', [
                view.release.releaseId,
                view.pointer.fence,
                definition.queryId,
                visible,
                ask.from,
                ask.until,
                ask.quantity ?? null,
                ask.work?.operationId ?? null,
                ask.work?.recordId ?? null,
            ]);
            if (!ask.first)
                return rows[0].answer;
            const first = await client.query('SELECT platform.booking_first_available($1,$2,$3,$4::uuid[],$5,$6,$7,$8,$9) AS answer', [
                view.release.releaseId,
                view.pointer.fence,
                definition.queryId,
                visible,
                ask.from,
                ask.until,
                ask.first.seconds,
                ask.work?.operationId ?? null,
                ask.work?.recordId ?? null,
            ]);
            const answer = rows[0].answer;
            return answer && typeof answer === 'object' && !Array.isArray(answer)
                ? { ...answer, firstAvailable: first.rows[0].answer }
                : answer;
        });
        if (!answer || typeof answer !== 'object' || Array.isArray(answer))
            throw new Error('booking.invalidAvailabilityAnswer');
        const taken = ask.taken
            ? await takenBy(pool, view, row.entityId, visible, states, ask, scope, gateway)
            : undefined;
        return {
            ...result,
            records: [
                {
                    ...row,
                    values: {
                        ...row.values,
                        [binding.resultFields.availability]: {
                            ...answer,
                            ...(taken ? { taken } : {}),
                            omitted: requested.length + 1 - visible.length,
                        },
                    },
                },
            ],
        };
    };
}
/** The bookings that overlap the window, by resource. The caller already read
 * every resource; each booking's own record is read again under their grants,
 * and one they may not read is a booking of nobody they can see. */
async function takenBy(pool, view, entityId, resources, states, window, scope, gateway) {
    const company = Object.values(scope)
        .flat()
        .find((value) => z.uuid().safeParse(value).success);
    const found = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
        const rows = [];
        for (const recordId of resources)
            rows.push({
                recordId,
                bookings: (await bookingsOfRecord(client, view.release.releaseId, entityId, recordId, view.principalId, company ?? null, true)).filter((b) => Date.parse(b.from) < Date.parse(window.until) &&
                    // A resource still out past its hours is out until it returns.
                    (b.state === 'inUse' ||
                        Date.parse(b.until) > Date.parse(window.from))),
            });
        return rows;
    });
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const readable = async (owner, recordId) => {
        const operation = catalog.find((op) => op.lifecycle === 'active' &&
            'booking' in op &&
            op.booking?.ownerEntity === owner);
        const get = operation &&
            registeredQueryFromPinnedView(view, operation.readBackQueryId);
        if (!get)
            return false;
        try {
            const seen = await gateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: get.queryId,
                arguments: {
                    recordId,
                    ...(get.legalEntityScope && company
                        ? {
                            [get.legalEntityScope.operand.parameterId]: get.legalEntityScope.cardinality === 'exactlyOne'
                                ? company
                                : [company],
                        }
                        : {}),
                },
            });
            return seen.outcome === 'exact' && seen.records[0]?.recordId === recordId;
        }
        catch (error) {
            if (error instanceof SemanticQueryPolicyDeniedError)
                return false;
            throw error;
        }
    };
    const answer = [];
    for (const { recordId, bookings } of found) {
        const shown = [];
        for (const b of bookings)
            shown.push({
                by: (await readable(b.entityId, b.recordId))
                    ? { entityId: b.entityId, recordId: b.recordId }
                    : null,
                state: b.state,
                start: b.start,
                end: b.end,
            });
        answer.push({
            recordId,
            state: states.get(recordId) ?? null,
            bookings: shown,
        });
    }
    return answer;
}
