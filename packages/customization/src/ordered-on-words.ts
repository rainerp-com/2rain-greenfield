type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`;

/**
 * PART-FOR-JOB-1: what ordering for a record's lines means, the same text for
 * the author and the approver. Every clause is what the runtime does.
 */
export function orderedOnSentence(
  source: unknown,
  recordType: string,
  order: string,
  derived: {
    readonly arrivalStates: readonly string[];
    readonly releaseMoves: readonly string[];
  },
): string {
  const label = (id: string) =>
    String(
      rows(source, 'entities').find((e) => e.entityId === id)?.label ?? id,
    );
  const states = rows(source, 'stateMachines').flatMap((m) =>
    rows(m, 'states'),
  );
  const at = listed(
    derived.arrivalStates.map((id) =>
      String(states.find((st) => st.stateId === id)?.label ?? id),
    ),
  );
  const moves = listed(
    derived.releaseMoves.map((id) =>
      String(
        rows(source, 'operations').find((o) => o.operationId === id)?.label ??
          id,
      ),
    ),
  );
  const [record, orders] = [label(recordType), label(order)];
  return `What a line of ${record} is short of can be ordered for it on ${orders}. The form opens filled with what is still to take and is neither free on the shelf, held nor ordered yet, and each line of ${orders} names the line it is for; a person checks it, chooses the rest and saves. While the ${record} record is ${at}, what a confirmed receipt brings in for such a line, at the place the line is taken from, is held for it, up to what it still needs, and nobody else can take it. ${moves ? `${moves} lets it go` : 'Only changing the line lets it go'}, and so does lowering or removing the line; what was ordered stays ordered and is then free stock. An item followed by lot or serial number is not held. Nothing is ordered, received or billed by itself, and nobody gets a new right.`;
}
