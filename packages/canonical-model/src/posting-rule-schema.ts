import { z } from 'zod';

/**
 * POSTING-RULES-1 declarations (ADR-0093 §2, the `addPostingRule` member; see
 * posting-rule.ts). One optional v6 key, a list, emitted only when declared.
 *
 * A rule says: while a document of `sourceTypeId` is in one of `postedStates`
 * (the states its named step reaches), the books hold these legs. Every leg
 * names an ACCOUNT ROLE, never an account: the company's account map resolves
 * the role when the entry is planned, and a role the company has not mapped
 * refuses the posting (no default). Amounts come only from values stored on
 * the document or its own lines: a header field, the sum of one line field, a
 * line field per line, or `balance` (at most one leg: what the other legs
 * leave). Leaving the posted states posts the exact mirror of what is held.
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
  /**
   * The leg names the document's party (`partyRelationId`) so the role's
   * subledger owner records an open item. Required on, and only on, a role
   * with a customer or supplier subledger.
   */
  readonly openItem?: true | undefined;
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
  /** States of the type's lifecycle that hold the legs (its step reaches them). */
  readonly postedStates: readonly string[];
  /** The accounting date (a calendar date field of the document). */
  readonly dateFieldId: string;
  /** The ISO 4217 currency code (a 3-character text field of the document). */
  readonly currencyFieldId: string;
  /** The document's party: a stored to-one link (needed by open-item legs). */
  readonly partyRelationId?: string | undefined;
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
    openItem: z.literal(true).optional(),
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
    postedStates: z.array(canonicalId).min(1).max(16),
    dateFieldId: canonicalId,
    currencyFieldId: canonicalId,
    partyRelationId: canonicalId.optional(),
    legs: z.array(leg).min(2).max(32),
  });
  return {
    postingRules: z.array(declaration).min(1).max(64).optional(),
  };
}
