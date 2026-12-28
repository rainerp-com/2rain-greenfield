/**
 * Which presses draft the charges of a rate plan, read from the design alone.
 * It imports nothing: the catalogues of steps and of sources both ask it.
 */
interface Ref {
  readonly targetId: string;
}
interface PlanDrafts {
  readonly bindings?: {
    readonly drafts?: {
      readonly prepared?: unknown;
      readonly generateOperationId?: string;
    };
  };
}

/** LOST-UNIT-1B: of each bound rate plan: what drafts its charges, of which
 * record type, onto which type of invoice. */
export function ratePlansOf(revision: unknown): readonly {
  readonly generateOperationId: string;
  /** Whose Generate drafts it: the billed record, or the one a billed line
   * belongs to (SEVERAL-UNITS-1). */
  readonly billedEntityId: string;
  readonly documentEntityId: string;
}[] {
  const source = revision as {
    readonly billingPlans?: readonly {
      readonly bindings?: {
        readonly evidenceQueryId?: string;
        readonly drafts?: {
          readonly generateOperationId?: string;
          readonly documentEntityId?: string;
          readonly within?: { readonly relationId?: string };
        };
      };
    }[];
    readonly relations?: readonly {
      readonly relationId: string;
      readonly targetEntity: Ref;
    }[];
    readonly queries?: readonly {
      readonly queryId: string;
      readonly sourceEntity?: Ref;
      readonly sourceEntityId?: string;
    }[];
  } | null;
  return (source?.billingPlans ?? []).flatMap(({ bindings }) => {
    const query = source?.queries?.find(
      ({ queryId }) => queryId === bindings?.evidenceQueryId,
    );
    const { generateOperationId, documentEntityId, within } =
      bindings?.drafts ?? {};
    const billedEntityId = within
      ? source?.relations?.find(
          ({ relationId }) => relationId === within.relationId,
        )?.targetEntity.targetId
      : (query?.sourceEntity?.targetId ?? query?.sourceEntityId);
    return generateOperationId && documentEntityId && billedEntityId
      ? [{ generateOperationId, billedEntityId, documentEntityId }]
      : [];
  });
}

/** One press that drafts charges, and the invoice type its drafts are of. */
export interface PreparedPress {
  readonly generateOperationId: string;
  readonly billedEntityId: string;
  readonly documentEntityId: string;
}
/** Every press whose drafts are prepared, once. */
export function preparedPresses(def: unknown): readonly PreparedPress[] {
  // As `preparedGenerates` of `billing.ts` says it: one rule that says so is
  // enough, because one press drafts them all.
  const plans = (def as { readonly billingPlans?: unknown } | null)
    ?.billingPlans;
  const prepared = new Set(
    (Array.isArray(plans) ? (plans as readonly PlanDrafts[]) : []).flatMap(
      ({ bindings }) =>
        bindings?.drafts?.prepared === undefined
          ? []
          : [bindings.drafts.generateOperationId],
    ),
  );
  const found = new Map<string, PreparedPress>();
  for (const one of prepared.size ? ratePlansOf(def) : [])
    if (
      prepared.has(one.generateOperationId) &&
      !found.has(one.generateOperationId)
    )
      found.set(one.generateOperationId, one);
  return [...found.values()];
}
