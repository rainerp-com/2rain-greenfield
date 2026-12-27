type Json = Record<string, unknown>;
interface Definition {
  readonly entities: readonly Json[];
  readonly operations?: readonly Json[] | undefined;
}

const pricedOf = (definition: Definition) =>
  (definition.operations ?? []).flatMap((op) => {
    const binding = op.stockCost as Json | undefined;
    return op.lifecycle !== 'retired' && binding?.billPrice !== undefined
      ? [String(binding.entityId)]
      : [];
  });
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
  const priced = new Set(pricedOf(from));
  const nameOf = (entity: string) =>
    String(to.entities.find((one) => one.entityId === entity)?.label ?? entity);
  const added = billsOf(to)
    .filter((entity) => !before.has(entity))
    .map((entity) => {
      const bill = nameOf(entity);
      return `A person with the right “Add ${bill} costs to stock” can move an amount an issued ${bill} charged to an expense account into the cost of received goods. What is still in stock goes up in value; the part of goods already gone goes to cost of sales. It is dated in the period of the ${bill}, or of the goods if they came later, and never in a closed month. Nothing is added by itself, and it can be undone until stock that took a part of the cost leaves.`;
    });
  // BILL-PRICE-1: said of itself, also when the bill could add costs before.
  return [
    ...added,
    ...pricedOf(to)
      .filter((entity) => !priced.has(entity))
      .map((entity) => {
        const bill = nameOf(entity);
        return `A ${bill} may say another price than its goods came in at, and may bill a part of an arrival. Issuing it changes what the goods cost, in the same entry: what is still in stock goes up or down in value, and the part of goods already gone goes to cost of sales, on the record they were taken for. The supplier is owed what the ${bill} says. Only a person who holds the right “Add ${bill} costs to stock” and may read what items cost can issue one; for anybody else it stays refused. The review names each price and where the difference goes. Voiding the ${bill} takes all of it back, until goods that took a part leave.`;
      }),
  ];
}
