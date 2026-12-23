type Json = Record<string, unknown>;
interface Definition {
  readonly entities: readonly Json[];
  readonly operations?: readonly Json[] | undefined;
}

const billsOf = (definition: Definition) =>
  (definition.operations ?? []).flatMap((op) => {
    const binding = op.stockCost as Json | undefined;
    return op.lifecycle !== 'retired' && binding?.act === 'add'
      ? [String(binding.entityId)]
      : [];
  });

/** What the approver reads when bills may add their costs to stock (FREIGHT-COST-1). */
export function stockCostChangeSentences(from: Definition, to: Definition) {
  const before = new Set(billsOf(from));
  return billsOf(to)
    .filter((entity) => !before.has(entity))
    .map((entity) => {
      const bill = String(
        to.entities.find((one) => one.entityId === entity)?.label ?? entity,
      );
      return `A person with the right “Add ${bill} costs to stock” can move an amount an issued ${bill} charged to an expense account into the cost of received goods. What is still in stock goes up in value; the part of goods already gone goes to cost of sales. It is dated in the period of the ${bill}, or of the goods if they came later, and never in a closed month. Nothing is added by itself, and it can be undone until stock that took a part of the cost leaves.`;
    });
}
