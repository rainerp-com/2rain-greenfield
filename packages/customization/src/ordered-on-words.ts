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
    /** WAITING-STOCK-1: lines wait from a step on. */
    readonly waits?: unknown;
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
  // Where a move holds, open lines take free goods though nothing is said.
  const given = derived.waits !== undefined || holds;
  return [
    `What a line of ${record} is short of can be ordered for it on ${orders}. The form opens filled with what is still to take and is neither free on the shelf, held nor ordered yet, and each line of ${orders} names the line it is for; a person checks it, chooses the rest and saves. A line that orders more than is still needed, because something covers it already, is saved only after a yes.`,
    `While the ${record} record is ${at}, what a confirmed receipt brings in for such a line, at the place the line is taken from, is held for it, up to what it still needs, and nobody else can take it.`,
    `${moves ? `${moves} lets it go, and so does lowering or removing the line` : 'Lowering or removing the line lets it go'}${holds ? '' : ', or “Let go” on the record’s page by a person who may release a reservation'}; what was ordered stays ordered and is then free stock${given ? ', or held for the next line that waits' : ''}.`,
    ...(holds && derived.waits === undefined
      ? [
          'While a move holds stock for it, goods that name no line are held for it too, the line that waits longest first.',
        ]
      : []),
    ...(back
      ? [
          `A record can come back after ${back}; ${back} still lets it go, and nothing is held again until more arrives${given ? ', another record lets it go' : ''}${holds ? ' or a move holds it' : ''}.`,
        ]
      : []),
    'An item followed by lot or serial number is not held. While something is held, this cannot be undone. Nothing is ordered, received or billed by itself, and nobody gets a new right.',
  ].join(' ');
}

/**
 * DROP-SHIP-1: what "the supplier delivers it to the customer" means, the same
 * text for the author and the approver. Every clause is what the runtime does.
 */
export function directSentence(names: {
  readonly record: string;
  readonly address: string;
  readonly order: string;
  readonly arrival: string;
}): string {
  const { record, address, order, arrival } = names;
  return [
    `A line of ${record} can say “Supplier delivers it”. Such a line is never held or taken from the shelf; what it needs is ordered for it on ${order}, whose new field “Deliver to” is filled from “${address}” of the ${record} record.`,
    `An order that delivers to the customer carries lines of one ${record} record only, and nothing for the shelf.`,
    `When a person confirms a ${arrival} record of such an order, one yes does both: the goods come in at the cost on that ${arrival} record and leave at the same cost for the ${record} line, so nothing is in stock before or after. The line then counts as taken and can be billed like any other; the supplier’s bill is entered as for received goods. The person needs the rights to receive and to take, as today.`,
    `Sending the goods of that ${arrival} record back to the supplier takes the whole delivery back, while neither side is billed. What a customer brings back is put back on your shelf at its cost.`,
    'An item followed by lot or serial number is not delivered this way yet. Nothing is ordered, received or billed by itself, and nobody gets a new right.',
  ].join(' ');
}
