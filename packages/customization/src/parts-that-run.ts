/**
 * UPGRADE-REPAIR-1: what of a design can be under way, by the act that ends it,
 * and what people call it there: the record type a clock is on, the role or the
 * set of a booking, the action that asks for a yes. `release_ends` (0447) reads
 * the same off a release. It names no kind of change.
 */
type Row = Readonly<Record<string, unknown>>;
export type CountedSort = 'clock' | 'out' | 'held' | 'approval';
export interface PartThatRuns {
  readonly sort: CountedSort;
  /** The block, the role or set of a booking, the action. */
  readonly id: string;
  readonly label: string;
  /** Of a clock: somebody may put its time right, by name. */
  readonly corrected?: true;
}

const list = (rows: unknown) => (Array.isArray(rows) ? rows : []) as Row[];
const target = (reference: unknown) =>
  String((reference as Row | undefined)?.targetId);
/** “Cancel Delivery crew” ends a booking of “Delivery crew”. */
const ofAct = (label: unknown) =>
  String(label).replace(/^(?:Cancel|Return) (?=\S)/u, '');

/** With the act that ends it, or what asks for a yes, to be held against that of
 * another design. */
export function actsThatEnd(
  design: object,
): (PartThatRuns & { readonly act: string })[] {
  const { operations, entities, stateMachines } = design as Row;
  const asks = new Map(
    list(stateMachines).flatMap(({ transitions }) =>
      list(transitions).flatMap(({ approval, transitionId }) =>
        approval ? [[String(transitionId), approval] as const] : [],
      ),
    ),
  );
  const active = list(operations).filter(
    ({ lifecycle }) => lifecycle !== 'retired',
  );
  const corrected = new Set(
    active.flatMap(({ timeClock }) =>
      (timeClock as Row | undefined)?.operation === 'correct'
        ? [String((timeClock as Row).blockId)]
        : [],
    ),
  );
  const found = active.flatMap((act) => {
    const clock = act.timeClock as Row | undefined;
    const booking = act.booking as Row | undefined;
    const effect = act.effect as Row | undefined;
    const parts: (PartThatRuns & { act: string })[] = [];
    const whole = JSON.stringify(act);
    if (clock?.operation === 'clockOut') {
      const id = String(clock.blockId);
      const type = list(entities).find(
        ({ entityId }) => entityId === clock.entityId,
      );
      parts.push({
        sort: 'clock',
        id,
        act: whole,
        label: String(type?.label ?? act.label),
        ...(corrected.has(id) && { corrected: true as const }),
      });
    }
    if (booking?.operation === 'return' || booking?.operation === 'cancel')
      parts.push({
        sort: booking.operation === 'return' ? 'out' : 'held',
        id:
          booking.bindingVersion === 'booking.exactSet/v1'
            ? String(booking.setId)
            : booking.bindingVersion === 'booking.kit/v1'
              ? 'kit'
              : String(booking.slotId),
        act: whole,
        label: ofAct(act.label),
      });
    const approval =
      act.changeApproval ??
      effect?.approval ??
      (effect?.kind === 'transitionStateEffect'
        ? asks.get(target(effect.transition))
        : undefined);
    if (approval)
      parts.push({
        sort: 'approval',
        id: String(act.operationId),
        act: JSON.stringify(approval),
        label: String(act.label),
      });
    return parts;
  });
  return [
    ...new Map(
      found.map((part) => [`${part.sort} ${part.id}`, part] as const),
    ).values(),
  ];
}

export const partsThatRun = (design: object): PartThatRuns[] =>
  actsThatEnd(design).map(({ act: _act, ...part }) => {
    void _act;
    return part;
  });
