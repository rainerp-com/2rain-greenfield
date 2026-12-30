/**
 * AI-EMPLOYEE-S1 (docs/design-notes/AI-EMPLOYEE.md §2, §5, §14 S1): the AI
 * employee as a principal of its own, and the owner's decisions about it.
 *
 * Every call here runs as the signed-in person in their trusted request
 * context; SQL (0156) decides who may do what. Only a person who is an owner
 * (staff owner, or the manage permission tenant-wide) may create an AI
 * employee, assign or revoke its role, stop or resume it, or change its
 * settings; an AI employee is refused all of them, whatever role it holds.
 *
 * `open` issues the AI employee for the asking person in one company and
 * returns an entry adapter whose views act AS the AI employee: its live role
 * intersected with the person's live grants and bound to that company
 * (current-policy), attributed AGENT with the person as initiating human and
 * delegator (serving-gateways), refused in SQL once stopped (0156).
 */
import { AuthenticatedRequestEntryAdapter, } from '@north-star/runtime';
import { AuthenticatedRequestRuntimeEntryAdapter, } from '@north-star/runtime/request-runtime-view';
import { withTrustedRequestTransaction } from './request-context.js';
import { PostgresRequestRuntimeViewService } from './request-runtime-view-service.js';
/** The confirmation classes of the settings (§5.1), riskiest last. */
export const AI_CONFIRMATION_CLASSES = Object.freeze([
    'read',
    'reversibleEdit',
    'createUpdate',
    'bulk',
    'deleteRetire',
    'customize',
    'permissions',
    'signForBusiness',
    'outwardSend',
    'moneyMoving',
]);
/**
 * The host argument the operations session sets on the request that carries
 * out a plan the person said yes to; the AI entry then records the person as
 * approving human. Never read from a browser body.
 */
export const AI_APPROVED_BY_PERSON_ARGUMENT = 'aiApprovedByPerson';
export class AiEmployeeRefusedError extends Error {
    code;
    name = 'AiEmployeeRefusedError';
    constructor(code) {
        super(`AI employee request refused: ${code}`);
        this.code = code;
    }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function createAiEmployeeDirectory(pool, authenticate, policy) {
    const people = new AuthenticatedRequestEntryAdapter(async (request) => {
        const identity = await authenticate(request);
        // A person acts here as themself, never through an AI delegation.
        return identity && !identity.agent ? identity : null;
    });
    const asPerson = async (request, work) => {
        const context = await people.enter(request);
        try {
            return await withTrustedRequestTransaction(pool, context, (client) => work(async (sql, values) => (await client.query(sql, values)).rows, context));
        }
        catch (error) {
            const code = refusalCode(error);
            if (code)
                throw new AiEmployeeRefusedError(code);
            throw error;
        }
    };
    const readSettings = async (query, principalId) => {
        const [row] = await query('SELECT settings, version, scope FROM platform.ai_settings_effective($1)', [principalId]);
        if (!row)
            throw new AiEmployeeRefusedError('ai_employee.settingsMissing');
        return Object.freeze({
            settings: row.settings,
            version: Number(row.version),
            scope: row.scope,
        });
    };
    const directory = {
        list: (request) => asPerson(request, async (query) => (await query('SELECT principal_id, display_name, status, stopped FROM platform.ai_employees()', [])).map((row) => Object.freeze({
            principalId: row.principal_id,
            displayName: row.display_name,
            status: row.status,
            stopped: row.stopped,
        }))),
        create: (request, displayName) => asPerson(request, async (query) => {
            const [row] = await query('SELECT platform.ai_employee_create($1) AS id', [displayName]);
            return row.id;
        }),
        assignRole: (request, principalId, roleKey, companyId) => asPerson(request, async (query) => {
            const [row] = await query('SELECT platform.ai_employee_assign_role($1, $2, $3) AS id', [principalId, roleKey, companyId]);
            return row.id;
        }),
        revokeRole: (request, principalId, roleKey, companyId) => asPerson(request, async (query) => {
            const [row] = await query('SELECT platform.ai_employee_revoke_role($1, $2, $3) AS revoked', [principalId, roleKey, companyId]);
            return row.revoked;
        }),
        setState: (request, principalId, state) => asPerson(request, async (query) => {
            await query('SELECT platform.ai_employee_set_state($1, $2)', [
                principalId,
                state,
            ]);
        }),
        setSettings: (request, principalId, settings) => asPerson(request, async (query) => {
            const [row] = await query(settings === 'recommended'
                ? 'SELECT platform.ai_settings_set($1, platform.ai_settings_recommended()) AS version'
                : settings === 'default'
                    ? 'SELECT platform.ai_settings_set($1, platform.ai_settings_seeded_default()) AS version'
                    : 'SELECT platform.ai_settings_set($1, $2::jsonb) AS version', typeof settings === 'string'
                ? [principalId]
                : [principalId, JSON.stringify(settings)]);
            return Number(row.version);
        }),
        settings: (request, principalId) => asPerson(request, (query) => readSettings(query, principalId)),
        async open(request, principalId, companyId) {
            if (!uuid.test(principalId) || !uuid.test(companyId))
                throw new AiEmployeeRefusedError('ai_employee.unknown');
            const { issuanceId, person } = await asPerson(request, async (query, context) => {
                const [row] = await query('SELECT platform.ai_employee_issue($1, $2) AS id', [principalId, companyId]);
                return {
                    issuanceId: row.id,
                    person: context,
                };
            });
            const humanId = person.principalId;
            const entry = new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(async (asked) => {
                // The same person, signed in now, asks through this issuance.
                const identity = await authenticate(asked);
                if (!identity ||
                    identity.agent ||
                    identity.principalId !== humanId ||
                    identity.tenantId !== person.tenantId ||
                    identity.environmentId !== person.environmentId)
                    return null;
                return {
                    tenantId: person.tenantId,
                    environmentId: person.environmentId,
                    principalId,
                    agent: {
                        issuanceId,
                        humanId,
                        companyId,
                        approvingHumanId: asked.arguments?.[AI_APPROVED_BY_PERSON_ARGUMENT] === true
                            ? humanId
                            : null,
                    },
                };
            }), new PostgresRequestRuntimeViewService(pool), policy);
            return Object.freeze({
                principalId,
                issuanceId,
                humanId,
                companyId,
                entry,
                settings: () => asPerson(request, (query) => readSettings(query, principalId)),
                end: () => asPerson(request, async (query) => {
                    await query('SELECT platform.ai_employee_end_issuance($1)', [
                        issuanceId,
                    ]);
                }),
            });
        },
    };
    return Object.freeze(directory);
}
function refusalCode(error) {
    const message = error instanceof Error ? error.message : '';
    const match = /\bai_employee\.[A-Za-z]+\b/u.exec(message);
    return match ? match[0] : null;
}
