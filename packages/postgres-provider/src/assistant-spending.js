import { SYSTEM_EXECUTION_PRINCIPAL } from '../../platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../runtime/src/request-context.js';
import { staffAssistantReservation, staffChatStanding, withTrustedRequestTransaction, } from './request-context.js';
/** Thrown in place of a call the company's limit does not allow. */
export class AssistantSpendingStop extends Error {
    reason;
    name = 'AssistantSpendingStop';
    constructor(reason, limitMicros = 0) {
        super(reason === 'chatClosed'
            ? 'The chat is not open for this company, or not for you: the company has to agree in writing first. Nothing was sent.'
            : reason === 'noLimit'
                ? 'The assistant is not open for this company: no monthly spending limit is set, so nothing was sent.'
                : `This company's monthly spending limit for the assistant (USD ${(limitMicros / 1_000_000).toFixed(2)}) is reached, or what is left is too little for this request. Nothing more was sent. It opens again next month, or when the limit is raised.`);
        this.reason = reason;
    }
}
export function assistantSpending(pool) {
    return {
        async reserve(actor, call) {
            const row = await withTrustedRequestTransaction(pool, actor, (client) => staffAssistantReservation(client, actor, call), 
            // Two callers at once: the second must see the first one's row.
            'read committed');
            if (row?.outcome === 'limitReached')
                return {
                    outcome: 'limitReached',
                    limitMicros: Number(row.limit_micros),
                };
            if (row?.outcome === 'chatClosed')
                return { outcome: 'chatClosed' };
            // No row: a context issued outside staff sign-in, which has no limit.
            if (row?.outcome !== 'reserved' || !row.call_id)
                return { outcome: 'noLimit' };
            const callId = row.call_id;
            return {
                outcome: 'reserved',
                async settle(costMicros) {
                    // The person may be signed out by now; the bill is still the
                    // company's, so it is settled in the company's scope.
                    const scope = await new AuthenticatedRequestEntryAdapter(async () => ({
                        tenantId: actor.tenantId,
                        environmentId: actor.environmentId,
                        principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
                    })).enter({});
                    await withTrustedRequestTransaction(pool, scope, (client) => client.query('SELECT platform.assistant_spending_settle($1,$2,$3,$4)', [
                        scope.tenantId,
                        scope.environmentId,
                        callId,
                        Math.ceil(costMicros),
                    ]));
                },
            };
        },
    };
}
export async function assistantChatStanding(pool, actor) {
    return withTrustedRequestTransaction(pool, actor, (client) => staffChatStanding(client, actor));
}
/** The installer's one door to the chat (`staff assistant-chat`). */
export async function setAssistantChatOpening(installer, scope, opening) {
    const { rows } = await installer.query(`INSERT INTO platform.assistant_chat_openings
       (tenant_id, environment_id, revision, opened, ruling, agreed_on, agreed_by_role)
     SELECT $1, $2, coalesce(max(revision), 0) + 1, $3, $4, $5::date, $6
       FROM platform.assistant_chat_openings
      WHERE (tenant_id, environment_id) = ($1, $2)
     RETURNING revision`, [
        scope.tenantId,
        scope.environmentId,
        opening.agreed !== undefined,
        opening.ruling,
        opening.agreed?.on ?? null,
        opening.agreed?.byRole ?? null,
    ]);
    return rows[0].revision;
}
/** The installer's one door to the limit (`staff assistant-limit`). */
export async function setAssistantSpendingLimit(installer, scope, limit) {
    const { rows } = await installer.query(`INSERT INTO platform.assistant_spending_limits
       (tenant_id, environment_id, revision, monthly_limit_micros, ruling)
     SELECT $1, $2, coalesce(max(revision), 0) + 1, $3, $4
       FROM platform.assistant_spending_limits
      WHERE (tenant_id, environment_id) = ($1, $2)
     RETURNING revision`, [scope.tenantId, scope.environmentId, limit.monthlyMicros, limit.ruling]);
    return rows[0].revision;
}
