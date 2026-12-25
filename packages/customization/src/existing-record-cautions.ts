/**
 * BUILDER-EXISTING-1 (review round 1): what billing or costing a record type
 * already in use means, in the words the author reads on the form and the
 * approver reads in the text their approval is bound to. Read from the
 * definition only, so both say the same. Nothing here refuses: a second way to
 * bill can be meant, and people decide.
 */
type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const targetOf = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const labelOf = (source: unknown, key: string, id: string, value: unknown) =>
  String(rows(source, key).find((row) => row[id] === value)?.label ?? value);

/** For the approver: the type's older lines become billable too. */
export function olderRecordsBillingSentence(
  definition: unknown,
  entityId: string,
  button: string,
  taken = false,
): string {
  return `Lines on records of “${labelOf(definition, 'entities', 'entityId', entityId)}” that exist already can be billed with this too, ${taken ? 'for what confirmed slips took' : 'at their full amount'}. The system does not know what was billed another way before: check an older record before pressing “${button}”.`;
}

/**
 * What a bill button without a state of its own does not wait for, and what
 * else set up on this type may charge for the same work.
 */
export function billingCautions(
  definition: unknown,
  entityId: string,
): string[] {
  const entity = (id: unknown) =>
    labelOf(definition, 'entities', 'entityId', id);
  const type = entity(entityId);
  const moves = rows(definition, 'stateMachines')
    .filter((m) => targetOf(m.entity) === entityId)
    .flatMap((m) => rows(m, 'transitions'));
  const queries = new Set(
    rows(definition, 'queries')
      .filter((q) => targetOf(q.sourceEntity) === entityId)
      .map((q) => q.queryId),
  );
  return [
    ...moves
      .filter((move) => move.approval)
      .map(
        (move) =>
          `“${String(move.label)}” on ${type} needs an approval. The approval does not hold back billing: lines can be billed before it is given.`,
      ),
    ...rows(definition, 'postingRules')
      .filter((rule) => rule.sourceTypeId === entityId && !rule.retired)
      .map((rule) => {
        const step = moves.find((m) => m.transitionId === rule.postStepId);
        return `${type} already posts to the books by its own rule at “${String(step?.label ?? rule.postStepId)}”. Check that this rule and the invoice do not record the same revenue twice.`;
      }),
    ...rows(definition, 'billingPlans')
      .filter((plan) =>
        queries.has((plan.bindings as Row | undefined)?.evidenceQueryId),
      )
      .map(
        (plan) =>
          `Rate plan “${String(plan.id)}” already bills ${type}. Check that it and the invoice do not charge for the same work.`,
      ),
    ...rows(definition, 'documentGenerations').flatMap((button) => {
      const target = button.target as Row;
      return target.kind === 'create' && button.sourceEntityId === entityId
        ? [
            `“${String(button.label)}” makes “${entity(target.entityId)}” records from ${type}. If those are billed too, the same work is billed twice.`,
          ]
        : [];
    }),
  ];
}

/**
 * STOCK-BOOKS-CARRY-2: an enabled stock action stays enabled when a design
 * goes live, unless the design changes how that action works. Recording the
 * cost of taken stock on the record does change the take, and with it the put
 * back; no other box here does. The approver reads the same from
 * `stockActionStopSentences`. Said only when a costed take exists.
 */
export function stockAccountsCaution(definition: unknown): string | undefined {
  return rows(definition, 'operations').some(
    (operation) =>
      operation.lifecycle !== 'retired' &&
      (operation.documentPosting as Row | undefined)?.costing ===
        'movingAverage',
  )
    ? 'With stock accounting on, the take of these lines and its put back are refused after this goes live until the owner confirms the stock accounts again for each of them (Companies, Set up stock accounting).'
    : undefined;
}

/** RETURN-PART-2: letting part of a slip come back changes the put back only. */
export const PUT_BACK_ACCOUNTS_CAUTION =
  'With stock accounting on, putting these lines back is refused after this goes live until the owner confirms the stock accounts again for it (Companies, Set up stock accounting).';
