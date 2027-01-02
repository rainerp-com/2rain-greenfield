import { z } from 'zod';

/**
 * POSTING-RULES-1 declarations (ADR-0093 §2, the `addPostingRule` member; see
 * posting-rule.ts). One optional v6 key, a list, emitted only when declared.
 *
 * A rule says: when a document of `sourceTypeId` takes its named step
 * `postStepId` (a transition of its lifecycle), the posting kernel writes
 * these legs as one balanced entry in the step's transaction; when it takes
 * `reverseStepId`, the kernel writes the exact mirror of what that rule holds
 * for it (owner ruling 4: posting is per named step, never state-held). Every
 * leg names an ACCOUNT ROLE, never an account: the company's account map
 * resolves the role when the entry is planned, and a role the company has not
 * mapped refuses the posting (no default). Amounts come only from values
 * stored on the document or its own lines: a header field, the sum of one line
 * field, a line field per line, or `balance` (at most one leg: what the other
 * legs leave). A negative amount refuses (owner ruling 3). No leg names a
 * party: customer and supplier subledger roles are system-controlled (owner
 * ruling 1), so receivables and payables stay with open-item posting.
 */
export type PostingRuleAmount =
  | { readonly kind: 'field'; readonly fieldId: string }
  | { readonly kind: 'lineSum'; readonly fieldId: string }
  | { readonly kind: 'balance' };

export interface PostingRuleLeg {
  /** Stable key of the leg within its rule (journal preview line order). */
  readonly legId: string;
  readonly side: 'debit' | 'credit';
  /** A core ledger role, `northstar.ledger:role.<name>`. */
  readonly roleId: string;
  /** `line`: one journal line per document line, from that line's field. */
  readonly scope: 'header' | 'line';
  readonly amount: PostingRuleAmount;
  /** A stored to-one link of the leg's record: the line's dimension member. */
  readonly dimensionRelationId?: string | undefined;
}

export interface PostingRuleDeclaration {
  readonly schemaVersion: 'v6';
  readonly ruleId: string;
  readonly version: number;
  /** The owner-built document type the rule posts. */
  readonly sourceTypeId: string;
  /** Its line table: a required parent-scoped child relation of the type. */
  readonly lineRelationId?: string | undefined;
  /** The named step (a transition of the type's lifecycle) that posts. */
  readonly postStepId: string;
  /** The named step that posts the exact mirror of what the rule holds. */
  readonly reverseStepId?: string | undefined;
  /**
   * Ended through `endPostingRule`: its post step no longer posts, its
   * reverse step still mirrors what it posted before.
   */
  readonly retired?: true | undefined;
  /**
   * RULE-ACCOUNT-1: whether the rule books, and from when. `made`: from the
   * release that made it. `later`: over a rule of before, from the day the
   * release that says so went live, and nothing dated earlier. Left out: a rule
   * of before RULE-ACCOUNT-1, which could never book; it stays still until
   * somebody who may change it says yes. Stored rules keep their bytes, so a
   * copy, an upgrade or an older release never switches one on.
   */
  readonly switchedOn?: 'made' | 'later' | undefined;
  /** The accounting date (a calendar date field of the document). */
  readonly dateFieldId: string;
  /** The ISO 4217 currency code (a 3-character text field of the document). */
  readonly currencyFieldId: string;
  readonly legs: readonly PostingRuleLeg[];
}

export const POSTING_RULE_ROLE_PATTERN =
  /^northstar\.ledger:role\.[a-z][a-z_]*$/u;

/** One leg, as the rule and the Customize member state it. */
export function postingRuleLegSchema(
  canonicalId: z.ZodType<string>,
): z.ZodType<PostingRuleLeg> {
  const amount: z.ZodType<PostingRuleAmount> = z.discriminatedUnion('kind', [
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
      .describe(
        'An account role (northstar.ledger:role.<name>), never an account: the company account map resolves it.',
      ),
    scope: z.enum(['header', 'line']),
    amount,
    dimensionRelationId: canonicalId.optional(),
  });
}

export function postingRuleSchemas(canonicalId: z.ZodType<string>) {
  const leg = postingRuleLegSchema(canonicalId);
  const declaration: z.ZodType<PostingRuleDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    ruleId: canonicalId,
    version: z.number().int().min(1).max(1_000_000),
    sourceTypeId: canonicalId,
    lineRelationId: canonicalId.optional(),
    postStepId: canonicalId,
    reverseStepId: canonicalId.optional(),
    retired: z.literal(true).optional(),
    switchedOn: z.enum(['made', 'later']).optional(),
    dateFieldId: canonicalId,
    currencyFieldId: canonicalId,
    legs: z.array(leg).min(2).max(32),
  });
  return {
    postingRules: z.array(declaration).min(1).max(64).optional(),
  };
}
