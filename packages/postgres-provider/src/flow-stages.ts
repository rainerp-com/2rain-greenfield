import { hasStageMeaning } from '../../canonical-model/src/bill-stages.js';
import type { ItemFlowRead } from '../../canonical-model/src/item-flow.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

type Row = Record<string, unknown>;

export interface FlowStages {
  /** On the way to on order: from the first stage, not past it. */
  readonly before: ReadonlySet<string>;
  readonly open: ReadonlySet<string>;
  /** Was on order, and nobody took it back: its price was agreed. */
  readonly placed: ReadonlySet<string>;
}

/** The stages of a record whose lines count in a flow: those that count, those
 * on the way there, and those after which it was really placed. */
export function stagesOf(
  view: Pick<RequestRuntimeView, 'projections'>,
  flow: Pick<ItemFlowRead, 'stateFieldId' | 'states'>,
): FlowStages {
  const { operations } = view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: readonly Row[];
  };
  const moves = (operations ?? []).flatMap((o) => {
    const e = o.effect as Row | undefined;
    return o.lifecycle !== 'retired' &&
      e?.kind === 'transitionStateEffect' &&
      e.stateFieldId === flow.stateFieldId
      ? [
          {
            from: String(e.fromStateId),
            to: String(e.toStateId),
            // Marked as cancelling, or the Cancel its form was made with.
            cancels:
              e.cancels === true ||
              (String(o.operationId).endsWith('_action_cancel') &&
                hasStageMeaning(surfaces, String(e.toStateId), 'blocked')),
          },
        ]
      : [];
  });
  const open = new Set(flow.states);
  // A stage before on order is one from which it is reached and that no order
  // enters after it was on order, unless it is taken back to be changed.
  const reach = (from: Iterable<string>, step: 'from' | 'to') => {
    const other = step === 'from' ? 'to' : 'from';
    const found = new Set(from);
    for (let grew = true; grew;) {
      grew = false;
      for (const move of moves)
        if (
          found.has(move[step]) &&
          !found.has(move[other]) &&
          !open.has(move[other])
        ) {
          found.add(move[other]);
          grew = true;
        }
    }
    return found;
  };
  const entered = new Set(moves.map((m) => m.to));
  const first = [...new Set(moves.map((m) => m.from))].filter(
    (state) => !open.has(state) && !entered.has(state),
  );
  // The stages its form edits, the one a new order starts in before the others:
  // it is a first one also where a move leads back to it.
  const edited = (surfaces ?? []).flatMap((surface) => {
    const editor = surface.documentEditor as Row | undefined;
    return editor?.stateFieldId === flow.stateFieldId
      ? [(editor.editableStateIds as string[] | undefined) ?? []]
      : [];
  });
  const starts = [...first, ...edited.flat()].filter(
    (state) => !open.has(state),
  );
  const towards = reach(open, 'to');
  // A stage a cancelling move enters has ended, as `ordered-for-facts.ts` has
  // it, also when an order can be taken up again from there. Only where a new
  // order starts is a draft whatever leads back to it.
  const starting = new Set([...first, ...edited.flatMap(([state]) => state!)]);
  const cancelled = new Set(moves.filter((m) => m.cancels).map((m) => m.to));
  const unplaced = reach(starts, 'from');
  const before = [...unplaced].filter(
    (state) =>
      !open.has(state) &&
      towards.has(state) &&
      (!cancelled.has(state) || starting.has(state)),
  );
  return {
    open,
    before: new Set(before),
    placed: new Set(
      [...reach(open, 'from')].filter(
        (state) =>
          open.has(state) || (!unplaced.has(state) && !cancelled.has(state)),
      ),
    ),
  };
}
