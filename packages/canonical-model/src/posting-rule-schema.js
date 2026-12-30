import { z } from 'zod';
export const POSTING_RULE_ROLE_PATTERN = /^northstar\.ledger:role\.[a-z][a-z_]*$/u;
/** One leg, as the rule and the Customize member state it. */
export function postingRuleLegSchema(canonicalId) {
    const amount = z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
        z.strictObject({ kind: z.literal('lineSum'), fieldId: canonicalId }),
        z.strictObject({ kind: z.literal('balance') }),
    ]);
    return z.strictObject({
        legId: z
            .string()
            .regex(/^[a-z][a-z0-9_]{0,39}$/u)
            .describe('A short key for the leg, unique within the rule.'),
        side: z.enum(['debit', 'credit']),
        roleId: z
            .string()
            .regex(POSTING_RULE_ROLE_PATTERN)
            .describe('An account role (northstar.ledger:role.<name>), never an account: the company account map resolves it.'),
        scope: z.enum(['header', 'line']),
        amount,
        dimensionRelationId: canonicalId.optional(),
    });
}
export function postingRuleSchemas(canonicalId) {
    const leg = postingRuleLegSchema(canonicalId);
    const declaration = z.strictObject({
        schemaVersion: z.literal('v6'),
        ruleId: canonicalId,
        version: z.number().int().min(1).max(1_000_000),
        sourceTypeId: canonicalId,
        lineRelationId: canonicalId.optional(),
        postStepId: canonicalId,
        reverseStepId: canonicalId.optional(),
        retired: z.literal(true).optional(),
        dateFieldId: canonicalId,
        currencyFieldId: canonicalId,
        legs: z.array(leg).min(2).max(32),
    });
    return {
        postingRules: z.array(declaration).min(1).max(64).optional(),
    };
}
