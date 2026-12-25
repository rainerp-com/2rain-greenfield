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
    readonly keptReleases?: readonly string[];
  },
  /** A move of the record holds stock too: it has a move that lets go. */
  holds: boolean,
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
  const named = (ids: readonly string[]) =>
    listed(
      ids.map((id) =>
        String(
          rows(source, 'operations').find((o) => o.operationId === id)?.label ??
            id,
        ),
      ),
    );
  const moves = named(derived.releaseMoves);
  const back = named(derived.keptReleases ?? []);
  const [record, orders] = [label(recordType), label(order)];
  return [
    `What a line of ${record} is short of can be ordered for it on ${orders}. The form opens filled with what is still to take and is neither free on the shelf, held nor ordered yet, and each line of ${orders} names the line it is for; a person checks it, chooses the rest and saves. A line that orders more than is still needed, because something covers it already, is saved only after a yes.`,
    `While the ${record} record is ${at}, what a confirmed receipt brings in for such a line, at the place the line is taken from, is held for it, up to what it still needs, and nobody else can take it.`,
    `Goods that name no line, or more than a line needs, are held the same way when they come in, are put back or are let go: for the line that has waited longest and has nothing on order, then the next. This happens by itself; nobody is asked.`,
    `${moves ? `${moves} lets it go, and so does lowering or removing the line` : 'Lowering or removing the line lets it go'}${holds ? '' : ', or “Let go” on the record’s page by a person who may release a reservation'}; what was ordered stays ordered and is then free stock.`,
    ...(back
      ? [
          `A record can come back after ${back}; ${back} still lets it go, and nothing is held again until more arrives${holds ? ' or a move holds it' : ''}.`,
        ]
      : []),
    'An item followed by lot or serial number is not held. While something is held, this cannot be undone. Nothing is ordered, received or billed by itself, and nobody gets a new right.',
  ].join(' ');
}
