/**
 * HOLD-EDIT-1: the catalog the Customize form "How <record> holds stock"
 * and the AI drafter share for changing an existing "Lines take stock"
 * setting. One target per lines table that takes stock: each move of the
 * record with what it does to held stock today (holds, releases or leaves
 * it), the steps where Take works, and the names allowed before an
 * approval. The change is an ordinary `extendLifecycle` member with `stock`
 * (no new change kind), which the AI drafter proposes with the same labels.
 */
import {
  lineStockApprovalGate,
  lineStockCancellingMoves,
  lineStockEndingMoves,
} from '../../canonical-model/src/line-stock.js';
import { HOLD_EDIT_SENTENCES } from './apply/line-stock-edit.js';
import { isTenantId } from './apply/shared.js';
import type { LineStockMoveRole } from './patch.js';

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Row).targetId as string | undefined)
    : undefined;
const isObject = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export interface LineStockEditTarget {
  readonly recordType: string;
  readonly label: string;
  /** The lines table's parent relation (`stock.lines`). */
  readonly lines: string;
  readonly linesLabel: string;
  readonly moves: readonly {
    readonly label: string;
    readonly from: string;
    readonly to: string;
    /** What the move does to held stock today. */
    readonly does: LineStockMoveRole;
    /** MOVE-KIND-1: it cancels the record, so it always releases. */
    readonly cancels: boolean;
    /** It ends the record (no move leaves its step): it must release. */
    readonly ends: boolean;
    /** It goes back to the start: it cannot hold. */
    readonly toStart: boolean;
    /** It runs only after the approval. */
    readonly approved: boolean;
  }[];
  readonly states: readonly {
    readonly label: string;
    /** Take works at this step today. */
    readonly take: boolean;
    /** Every way into it crosses the approval. */
    readonly approved: boolean;
  }[];
  readonly approval: boolean;
  /** The names allowed before the approval today, by label. */
  readonly beforeApproval: {
    readonly take: readonly string[];
    readonly hold: readonly string[];
  };
}

/** The words for what a move does to held stock. */
export const LINE_STOCK_ROLE_WORDS: Readonly<
  Record<LineStockMoveRole, string>
> = Object.freeze({
  holds: 'holds stock',
  releases: 'releases held stock',
  leaves: 'leaves held stock as it is',
});

export function lineStockEditTargets(source: unknown): LineStockEditTarget[] {
  const entities = new Map(
    rows(source, 'entities').map((e) => [String(e.entityId), e]),
  );
  const operations = rows(source, 'operations');
  const targets: LineStockEditTarget[] = [];
  for (const operation of operations) {
    const binding = operation.lineStock;
    if (
      operation.lifecycle === 'retired' ||
      !isObject(binding) ||
      !isObject(binding.host)
    )
      continue;
    const host = binding.host;
    const recordType = String(host.entity);
    const record = entities.get(recordType);
    const machine = rows(source, 'stateMachines').find(
      (m) => targetOf(m.entity) === recordType && m.lifecycle !== 'retired',
    );
    if (!record || record.lifecycle === 'retired' || !isTenantId(recordType))
      continue;
    if (!machine) continue;
    const hold = isObject(host.hold) ? host.hold : {};
    const place = (hold.placeMoves as string[] | undefined) ?? [];
    const release = (hold.releaseMoves as string[] | undefined) ?? [];
    const take = isObject(host.takeIn)
      ? ((host.takeIn.states as string[] | undefined) ?? [])
      : [];
    const stateLabel = (stateId: string | undefined) =>
      String(
        rows(machine, 'states').find((st) => st.stateId === stateId)?.label ??
          stateId,
      );
    const ending = lineStockEndingMoves(machine, operations);
    const cancelling = lineStockCancellingMoves(machine, operations);
    const gate = lineStockApprovalGate(
      operations,
      machine,
      undefined,
      operations.map((o) => String(o.operationId)),
    );
    const moveLabel = new Map<string, string>();
    const moves = operations.flatMap((o) => {
      const effect = isObject(o.effect) ? o.effect : {};
      if (o.lifecycle === 'retired' || effect.kind !== 'transitionStateEffect')
        return [];
      const t = rows(machine, 'transitions').find(
        (x) => x.transitionId === targetOf(effect.transition),
      );
      if (!t) return [];
      const m = String(o.operationId);
      moveLabel.set(m, String(t.label));
      return [
        {
          label: String(t.label),
          from: stateLabel(targetOf(t.fromState)),
          to: stateLabel(targetOf(t.toState)),
          does: (place.includes(m)
            ? 'holds'
            : release.includes(m)
              ? 'releases'
              : 'leaves') as LineStockMoveRole,
          cancels: cancelling.includes(m),
          ends: ending.includes(m),
          toStart: targetOf(t.toState) === targetOf(machine.initialState),
          approved: gate.approval && !gate.holdMoves.includes(m),
        },
      ];
    });
    const stored = isObject(host.beforeApproval) ? host.beforeApproval : {};
    targets.push({
      recordType,
      label: String(record.label ?? recordType),
      lines: String(host.lines),
      linesLabel: String(
        entities.get(String(host.lineEntity))?.label ?? host.lineEntity,
      ),
      moves,
      states: rows(machine, 'states').map((st) => ({
        label: String(st.label),
        take: take.includes(String(st.stateId)),
        approved: gate.after.includes(String(st.stateId)),
      })),
      approval: gate.approval,
      beforeApproval: {
        take: ((stored.takeStates as string[] | undefined) ?? []).map((s) =>
          stateLabel(s),
        ),
        hold: ((stored.holdMoves as string[] | undefined) ?? []).map(
          (m) => moveLabel.get(m) ?? m,
        ),
      },
    });
  }
  return targets.sort((a, b) =>
    `${a.label} ${a.linesLabel}`.localeCompare(`${b.label} ${b.linesLabel}`),
  );
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** What the owner submitted on the form (or the drafter chose), by label. */
export interface LineStockEditChoice {
  readonly lines: string;
  /** Every move's answer as submitted. */
  readonly moves: Readonly<Record<string, LineStockMoveRole>>;
  /** The steps where Take works, as submitted. */
  readonly takeIn?: readonly string[];
  readonly beforeApproval?: {
    readonly take: readonly string[];
    readonly hold: readonly string[];
  };
  /**
   * The answers shown when the form was opened: a move the owner did not
   * change is left alone, even if another change has changed it since.
   */
  readonly shown?: Readonly<Record<string, LineStockMoveRole>>;
}

/**
 * The `extendLifecycle` member for a submitted form: `stock` with each move
 * whose answer changed, and the take steps and approval names when they
 * changed. Throws the sentence the form shows when nothing changed or a
 * name is not listed.
 */
export function draftLineStockEdit(
  targets: readonly LineStockEditTarget[],
  choice: LineStockEditChoice,
) {
  const target = targets.find((t) => t.lines === choice.lines);
  if (!target) throw new Error('Choose lines that take stock.');
  const unknown = Object.keys(choice.moves).find(
    (label) => !target.moves.some((m) => m.label === label),
  );
  if (unknown !== undefined)
    throw new Error(HOLD_EDIT_SENTENCES.noAction(unknown));
  const badStep = [
    ...(choice.takeIn ?? []),
    ...(choice.beforeApproval?.take ?? []),
  ].find((st) => !target.states.some((s) => s.label === st));
  if (badStep !== undefined)
    throw new Error(HOLD_EDIT_SENTENCES.noState(badStep));
  const moves = target.moves
    .filter((m) => {
      const now = choice.moves[m.label];
      return (
        now !== undefined &&
        now !== m.does &&
        // A cancelling move always releases; its answer is fixed.
        !m.cancels &&
        (choice.shown === undefined || choice.shown[m.label] !== now)
      );
    })
    .map((m) => ({ action: m.label, does: choice.moves[m.label]! }));
  const takeNow = target.states.filter((s) => s.take).map((s) => s.label);
  const takeIn =
    choice.takeIn !== undefined &&
    choice.takeIn.length > 0 &&
    !sameSet(choice.takeIn, takeNow)
      ? [...choice.takeIn]
      : undefined;
  const before =
    choice.beforeApproval !== undefined &&
    !(
      sameSet(choice.beforeApproval.take, target.beforeApproval.take) &&
      sameSet(choice.beforeApproval.hold, target.beforeApproval.hold)
    )
      ? {
          take: [...choice.beforeApproval.take],
          hold: [...choice.beforeApproval.hold],
        }
      : undefined;
  if (!moves.length && !takeIn && !before)
    throw new Error(
      'Change what a move does to held stock, or the steps where Take works.',
    );
  return {
    kind: 'extendLifecycle' as const,
    entity: target.recordType,
    states: [],
    transitions: [],
    stock: {
      lines: target.lines,
      ...(moves.length && { moves }),
      ...(takeIn && { takeIn }),
      ...(before && { beforeApproval: before }),
    },
  };
}

/**
 * The sentence for one move whose answer changes (`before` undefined for a
 * move the change adds).
 */
export function lineStockMoveSentence(
  move: string,
  before: LineStockMoveRole | undefined,
  after: LineStockMoveRole,
): string {
  return before === undefined
    ? `${move} (new): ${LINE_STOCK_ROLE_WORDS[after]}.`
    : `${move}: ${LINE_STOCK_ROLE_WORDS[before]} → ${LINE_STOCK_ROLE_WORDS[after]}.`;
}

/** The plain sentences for a drafted stock change, before and after. */
export function lineStockEditSentences(
  target: LineStockEditTarget,
  stock: ReturnType<typeof draftLineStockEdit>['stock'],
): string[] {
  const lines = [
    `How the ${target.label} holds stock for its ${target.linesLabel}, move by move:`,
    ...(stock.moves ?? []).map((m) =>
      lineStockMoveSentence(
        m.action,
        target.moves.find((x) => x.label === m.action)?.does,
        m.does,
      ),
    ),
  ];
  if (stock.takeIn)
    lines.push(
      `Take works at: ${target.states
        .filter((s) => s.take)
        .map((s) => s.label)
        .join(', ')} → ${stock.takeIn.join(', ')}.`,
    );
  if (stock.beforeApproval)
    lines.push(
      `Allowed before the approval: ${[...target.beforeApproval.take, ...target.beforeApproval.hold].join(', ') || 'nothing'} → ${[...stock.beforeApproval.take, ...stock.beforeApproval.hold].join(', ') || 'nothing'}.`,
    );
  lines.push(HOLD_EDIT_SENTENCES.inFlightCard);
  return lines;
}

/**
 * The review card: for every "Lines take stock" setting a change alters,
 * what each move does to held stock before and after (one sentence per
 * move whose answer changes, a move the change adds included), the take
 * steps and the approval names when they change, the default a new move
 * that nobody answered for takes, and what publishing does to records in
 * flight.
 */
export function lineStockChangeSentences(from: unknown, to: unknown): string[] {
  const before = new Map(
    lineStockEditTargets(from).map((t) => [`${t.recordType} ${t.lines}`, t]),
  );
  const out: string[] = [];
  for (const target of lineStockEditTargets(to)) {
    const was = before.get(`${target.recordType} ${target.lines}`);
    if (!was) continue;
    const changed = target.moves.flatMap((m) => {
      const prior = was.moves.find((x) => x.label === m.label);
      return prior?.does === m.does ? [] : [{ m, prior: prior?.does }];
    });
    const takeWas = was.states.filter((s) => s.take).map((s) => s.label);
    const takeNow = target.states.filter((s) => s.take).map((s) => s.label);
    const namesWas = [...was.beforeApproval.take, ...was.beforeApproval.hold];
    const namesNow = [
      ...target.beforeApproval.take,
      ...target.beforeApproval.hold,
    ];
    const takeChanged = !sameSet(takeWas, takeNow);
    const namesChanged = !sameSet(namesWas, namesNow);
    if (!changed.length && !takeChanged && !namesChanged) continue;
    out.push(
      `How the ${target.label} holds stock for its ${target.linesLabel}, move by move:`,
      ...changed.map(({ m, prior }) =>
        lineStockMoveSentence(m.label, prior, m.does),
      ),
    );
    if (takeChanged)
      out.push(`Take works at: ${takeWas.join(', ')} → ${takeNow.join(', ')}.`);
    if (namesChanged)
      out.push(
        `Allowed before the approval: ${namesWas.join(', ') || 'nothing'} → ${namesNow.join(', ') || 'nothing'}.`,
      );
    const leaving = changed
      .filter(({ m, prior }) => prior === undefined && m.does === 'leaves')
      .map(({ m }) => m.label);
    if (leaving.length) out.push(HOLD_EDIT_SENTENCES.leavesByDefault(leaving));
    out.push(HOLD_EDIT_SENTENCES.inFlightCard);
  }
  return out;
}
