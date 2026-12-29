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
  lineStockSetsProblem,
  soldAmounts,
  lineStockWaits,
  returnsByLine,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import { HOLD_EDIT_SENTENCES } from './apply/line-stock-edit.js';
import { isTenantId } from './apply/shared.js';
import type { LineStockMoveRole } from './patch.js';
import { relationLabels } from './relation-labels.js';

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

/** LINES-FOLLOW-1: the three answers of a line that changes. */
export interface LinesFollowChoice {
  readonly held: boolean;
  readonly putBack: boolean;
  readonly help: boolean;
}
const FOLLOW = ['held', 'putBack', 'help'] as const;
const followOf = (host: Row): LinesFollowChoice => {
  const said = isObject(host.linesFollow) ? host.linesFollow : {};
  return {
    held: said.held === true,
    putBack: said.putBack === true,
    help: said.help === true,
  };
};
const sameFollow = (a: LinesFollowChoice, b: LinesFollowChoice) =>
  FOLLOW.every((key) => a[key] === b[key]);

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
  /** WAITING-STOCK-1: the steps its lines can wait for stock from, and the one
   * chosen; absent where its lines cannot be ordered for. */
  readonly waits?: {
    readonly steps: readonly string[];
    readonly from: string | null;
  };
  /** LINES-FOLLOW-1: what is chosen now, and what can be chosen. */
  readonly follow: LinesFollowChoice;
  readonly mayFollow: LinesFollowChoice;
  /** LINES-FOLLOW-1: a line may stand without its item: the field its words
   * are in, once chosen; null while every line names one. */
  readonly itemLater: string | null;
  /** SETS-1: the links of its other lines that can stand for parts, each with
   * its number, and the one chosen (`thing quantity`). */
  readonly sets: {
    readonly ways: readonly {
      readonly value: string;
      readonly label: string;
    }[];
    readonly chosen: string | null;
  };
  /** The names allowed before the approval today, by label. */
  readonly beforeApproval: {
    readonly take: readonly string[];
    readonly hold: readonly string[];
  };
}

/** SETS-1: one way as the form sends it. */
const setsWay = ({ thing, quantity, amount }: Row): string =>
  [thing, quantity, amount].filter((one) => one !== undefined).join(' ');

/** SETS-1: every link of another lines table of the record, with a number of
 * the same lines, that could stand for the parts these lines take. */
function waysToStand(source: unknown, host: Row): LineStockEditTarget['sets'] {
  const relations = rows(source, 'relations').filter(
    (r) => r.lifecycle !== 'retired',
  );
  const words = relationLabels(source);
  const label = (entityId: string | undefined) =>
    String(
      rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
        entityId,
    );
  const now = isObject(host.sets) ? host.sets : undefined;
  const ways = relations
    .filter(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === host.entity &&
        r.relationId !== host.lines,
    )
    .flatMap((parent) => {
      const from = targetOf(parent.sourceEntity);
      return relations
        .filter((r) => targetOf(r.sourceEntity) === from)
        .flatMap((link) =>
          rows(source, 'fields')
            .filter(
              (f) =>
                f.lifecycle !== 'retired' &&
                targetOf(f.entity) === from &&
                !String(f.fieldId).endsWith('_line_number') &&
                lineStockSetsProblem(
                  source,
                  {
                    ...(host as unknown as LineStockBinding['host']),
                    sets: {
                      lines: String(parent.relationId),
                      thing: String(link.relationId),
                      quantity: String(f.fieldId),
                      of: String(link.relationId),
                      each: String(f.fieldId),
                    },
                  },
                  true,
                ) === null,
            )
            .flatMap((f) => {
              const value = `${String(link.relationId)} ${String(f.fieldId)}`;
              const says = `${label(from)}: what “${words(String(link.relationId))}” names, as many as “${String(f.label)}” says`;
              return [
                { value, label: says },
                ...soldAmounts(source, from!, String(parent.relationId)).map(
                  ({ amount }) => ({
                    value: `${value} ${amount}`,
                    label: `${says}, sold for “${String(rows(source, 'fields').find(({ fieldId }) => fieldId === amount)?.label ?? amount)}”`,
                  }),
                ),
              ];
            }),
        );
    });
  return {
    ways,
    chosen: now ? setsWay(now) : null,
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
      ...(isObject(host.orderedOn) && {
        waits: {
          steps: rows(machine, 'states')
            .map((st) => String(st.stateId))
            .filter((id) =>
              lineStockWaits(machine, operations, id, {
                arrivalStates: (host.orderedOn as Row)
                  .arrivalStates as string[],
                releaseMoves: (host.orderedOn as Row).releaseMoves as string[],
              }).includes(id),
            )
            .map(stateLabel),
          from: isObject(host.orderedOn.waits)
            ? stateLabel(String(host.orderedOn.waits.from))
            : null,
        },
      }),
      follow: followOf(host),
      mayFollow: {
        held: place.length > 0,
        putBack: returnsByLine(
          source,
          String(
            isObject(binding.return) ? binding.return.returnOperation : '',
          ),
        ),
        help: place.length > 0,
      },
      itemLater: isObject(host.itemLater)
        ? String(
            rows(source, 'fields').find(
              (f) => f.fieldId === (host.itemLater as Row).words,
            )?.label,
          )
        : null,
      sets: waysToStand(source, host),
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
  /**
   * Review M1 (owner ruling 5): the take steps and the approval names shown
   * when the form was opened. An answer the owner did not change is not
   * sent; one the owner changed while someone else changed it too is
   * refused.
   */
  readonly shownTakeIn?: readonly string[];
  /** WAITING-STOCK-1: the step lines wait from, null for none; and as shown. */
  readonly waitsFrom?: string | null;
  readonly shownWaitsFrom?: string | null;
  /** LINES-FOLLOW-1: the three ticks, and as shown. */
  readonly linesFollow?: LinesFollowChoice;
  readonly shownLinesFollow?: LinesFollowChoice;
  /** LINES-FOLLOW-1: ticked now; said once and not taken back. */
  readonly itemLater?: boolean;
  /** SETS-1: `thing quantity`, null for none; and as shown. */
  readonly sets?: string | null;
  readonly shownSets?: string | null;
  readonly shownBeforeApproval?: {
    readonly take: readonly string[];
    readonly hold: readonly string[];
  };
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
  const stale = (what: string) => new Error(HOLD_EDIT_SENTENCES.stale(what));
  const moves: { action: string; does: LineStockMoveRole }[] = [];
  for (const m of target.moves) {
    const now = choice.moves[m.label];
    const shown = choice.shown?.[m.label];
    // A cancelling move always releases; its answer is fixed. A move the
    // owner did not change is left alone.
    if (now === undefined || now === m.does || m.cancels) continue;
    if (choice.shown !== undefined && shown === now) continue;
    if (shown !== undefined && shown !== m.does)
      throw stale(`what ${m.label} does to held stock`);
    moves.push({ action: m.label, does: now });
  }
  // Review H1 (owner ruling 2): the hold stays while records may hold.
  const holdsNow = target.moves.some((m) => m.does === 'holds');
  const holdsAfter = target.moves.some(
    (m) =>
      (moves.find((x) => x.action === m.label)?.does ?? m.does) === 'holds',
  );
  if (holdsNow && !holdsAfter)
    throw new Error(HOLD_EDIT_SENTENCES.holdRemoved(target.label));
  const takeNow = target.states.filter((s) => s.take).map((s) => s.label);
  let takeIn: string[] | undefined;
  if (choice.takeIn !== undefined || choice.shownTakeIn !== undefined) {
    const submitted = choice.takeIn ?? [];
    const changed =
      choice.shownTakeIn === undefined
        ? !sameSet(submitted, takeNow)
        : !sameSet(submitted, choice.shownTakeIn);
    if (changed) {
      if (
        choice.shownTakeIn !== undefined &&
        !sameSet(choice.shownTakeIn, takeNow)
      )
        throw stale('the steps where Take works');
      // Review L7: unticking every step is not dropped without a word.
      if (!submitted.length)
        throw new Error(HOLD_EDIT_SENTENCES.takeEverywhere);
      if (!sameSet(submitted, takeNow)) takeIn = [...submitted];
    }
  }
  let before: { take: string[]; hold: string[] } | undefined;
  if (choice.beforeApproval !== undefined) {
    const same = (
      a: { readonly take: readonly string[]; readonly hold: readonly string[] },
      b: { readonly take: readonly string[]; readonly hold: readonly string[] },
    ) => sameSet(a.take, b.take) && sameSet(a.hold, b.hold);
    const changed = !same(
      choice.beforeApproval,
      choice.shownBeforeApproval ?? target.beforeApproval,
    );
    if (changed) {
      if (
        choice.shownBeforeApproval !== undefined &&
        !same(choice.shownBeforeApproval, target.beforeApproval)
      )
        throw stale('what is allowed before the approval');
      if (!same(choice.beforeApproval, target.beforeApproval))
        before = {
          take: [...choice.beforeApproval.take],
          hold: [...choice.beforeApproval.hold],
        };
    }
  }
  let waitsFrom: string | null | undefined;
  if (
    choice.waitsFrom !== undefined &&
    choice.waitsFrom !==
      (choice.shownWaitsFrom === undefined
        ? (target.waits?.from ?? null)
        : choice.shownWaitsFrom)
  ) {
    const now = target.waits?.from ?? null;
    if (choice.shownWaitsFrom !== undefined && choice.shownWaitsFrom !== now)
      throw stale('the step lines wait for stock from');
    if (
      choice.waitsFrom !== null &&
      !target.waits?.steps.includes(choice.waitsFrom)
    )
      throw new Error(HOLD_EDIT_SENTENCES.noState(choice.waitsFrom));
    waitsFrom = choice.waitsFrom;
  }
  let linesFollow: LinesFollowChoice | undefined;
  if (
    choice.linesFollow !== undefined &&
    !sameFollow(choice.linesFollow, choice.shownLinesFollow ?? target.follow)
  ) {
    if (
      choice.shownLinesFollow !== undefined &&
      !sameFollow(choice.shownLinesFollow, target.follow)
    )
      throw stale('what happens when a line is changed');
    linesFollow = choice.linesFollow;
  }
  const itemLater = choice.itemLater === true && target.itemLater === null;
  let sets:
    { thing: string; quantity: string; amount?: string } | null | undefined;
  if (
    choice.sets !== undefined &&
    choice.sets !==
      (choice.shownSets === undefined ? target.sets.chosen : choice.shownSets)
  ) {
    if (
      choice.shownSets !== undefined &&
      choice.shownSets !== target.sets.chosen
    )
      throw stale('which lines stand for their parts');
    if (
      choice.sets !== null &&
      !target.sets.ways.some(({ value }) => value === choice.sets)
    )
      throw new Error(HOLD_EDIT_SENTENCES.sets.lines(target.label));
    const [thing = '', quantity = '', amount] = choice.sets?.split(' ') ?? [];
    sets =
      choice.sets === null
        ? null
        : { thing, quantity, ...(amount && { amount }) };
  }
  if (
    !moves.length &&
    !takeIn &&
    !before &&
    waitsFrom === undefined &&
    !linesFollow &&
    !itemLater &&
    sets === undefined
  )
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
      ...(waitsFrom !== undefined && { waitsFrom }),
      ...(linesFollow && { linesFollow }),
      ...(itemLater && { itemLater: true as const }),
      ...(sets !== undefined && { sets }),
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

/** WAITING-STOCK-1: from which step the lines wait, before and after. */
export function waitsSentence(
  label: string,
  was: string | null,
  now: string | null,
): string {
  return now === null
    ? `Lines of ${label} no longer wait for stock from ${was ?? 'a step'} on, only where a move holds stock. What is held for them now stays held.`
    : `Lines of ${label} wait for stock from ${now} on${was === null ? '' : ` (until now from ${was} on)`}. Goods that name no line, or more than a line needs, are held for them by themselves when they come in, are put back or are let go: for the line that was made first and still needs them and has none on order, then the next. At ${now} already nobody else can take them. A person can let them go. Nothing else is held, taken or ordered by this, and what is in stock now stays free.`;
}

/** LINES-FOLLOW-1: what a changed line does to its stock, for the approver. */
export function linesFollowSentences(
  label: string,
  was: LinesFollowChoice,
  now: LinesFollowChoice,
): string[] {
  const words: Readonly<
    Record<keyof LinesFollowChoice, readonly [on: string, off: string]>
  > = {
    held: [
      `A line of ${label} can be changed while stock is held for it, in every stage in which its lines can be edited. The hold follows in the same save: lowered, the rest is free for others; raised, more is held as far as it is free; removed, all of it is free.`,
      `A line of ${label} is no longer changed while a move holds stock for it. The hold is released first.`,
    ],
    putBack: [
      `When a line of ${label} is lowered below what was taken for it, or removed, the page asks which of it goes back and where. One yes puts it back in stock at the cost it left at and changes the line, or does neither. It asks for the rights to put back that are there today.`,
      `A line of ${label} is no longer lowered below what was taken for it. The parts are put back from their slip first.`,
    ],
    help: [
      `The lines of one ${label} help each other: what one line gives up is held for its other lines first, and taking for a line may use what another line of the same record holds beyond its own need. The review names that line. Never the stock of another record.`,
      `The lines of one ${label} no longer use each other’s held stock.`,
    ],
  };
  return FOLLOW.flatMap((key) =>
    was[key] === now[key] ? [] : [words[key][now[key] ? 0 : 1]],
  );
}

/** LINES-FOLLOW-1: a line without its item, for the approver. */
export const itemLaterSentence = (label: string, words?: string): string =>
  `A line of ${label} may be written in words alone${words ? ` (“${words}”)` : ''}, and its item chosen later on the same line. Until then nothing is held or taken for it, it has no cost, and no bill takes it: the page and the bill button name it. Whoever may edit the line chooses the item on its page, under the same refusals as any edit of it; the assistant, links and automatic steps cannot. This is not taken back, and no permission is added.`;

/** SETS-1: what a line that stands for a set does, for the approver. */
export function setsSentences(
  label: string,
  linesLabel: string,
  { ways, chosen }: LineStockEditTarget['sets'],
): string[] {
  if (chosen === null)
    return [
      `No line of ${label} stands for its parts any more. The parts already written stay on ${linesLabel} as plain lines, and what was taken stays taken.`,
    ];
  const way = ways.find(({ value }) => value === chosen)?.label ?? chosen;
  return [
    `A line of ${label} can stand for a set. ${way}. When such a line is saved, its parts are written on ${linesLabel} in the same save, each as many as the set needs times that number. Goods kept in stock are their own only part, or leave from their own line where those lines take stock; what nothing makes has none. Holding, taking, delivering and putting back then work on the parts. The line keeps its one price and its one row.`,
    `The parts stay as the list said when the line was added: a later version of the list changes no saved line; remove the line and add it again for that. They follow the number on their line, and go and come back with it. A person may take another number of one part, take it off or add one, and that stays so. A line and its parts do not move to another record.`,
    `${linesLabel} gets a link “Part of” and a number “For one” for it. Whoever saves such a line needs the right to do the same on ${linesLabel}, and whoever reads ${linesLabel} reads what is in a set; no permission is added. A line saved before this gets its parts when its number changes or it is saved again as it is, but not where ${linesLabel} names goods by hand already: those are taken as they are. Holding stock and Take name each line that has no parts.`,
  ];
}

/** Review L3: the take steps, before and after; none means every step. */
function takeSentence(was: readonly string[], now: readonly string[]): string {
  const words = (l: readonly string[]) => l.join(', ') || 'every step';
  return `Take works at: ${words(was)} → ${words(now)}.`;
}

/**
 * Review L6: the steps and the hold moves allowed before the approval are
 * compared and said apart, so a step and a move with one label never hide
 * a change.
 */
function beforeApprovalSentences(
  was: { readonly take: readonly string[]; readonly hold: readonly string[] },
  now: { readonly take: readonly string[]; readonly hold: readonly string[] },
): string[] {
  const out: string[] = [];
  if (!sameSet(was.take, now.take))
    out.push(
      `Take before the approval at: ${was.take.join(', ') || 'no step'} → ${now.take.join(', ') || 'no step'}.`,
    );
  if (!sameSet(was.hold, now.hold))
    out.push(
      `Holds before the approval on: ${was.hold.join(', ') || 'no move'} → ${now.hold.join(', ') || 'no move'}.`,
    );
  return out;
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
      takeSentence(
        target.states.filter((s) => s.take).map((s) => s.label),
        stock.takeIn,
      ),
    );
  if (stock.beforeApproval)
    lines.push(
      ...beforeApprovalSentences(target.beforeApproval, stock.beforeApproval),
    );
  if (stock.waitsFrom !== undefined)
    lines.push(
      waitsSentence(target.label, target.waits?.from ?? null, stock.waitsFrom),
    );
  if (stock.linesFollow)
    lines.push(
      ...linesFollowSentences(target.label, target.follow, stock.linesFollow),
    );
  if (stock.itemLater) lines.push(itemLaterSentence(target.label));
  if (stock.sets !== undefined)
    lines.push(
      ...setsSentences(target.label, target.linesLabel, {
        ...target.sets,
        chosen: stock.sets && setsWay(stock.sets),
      }),
    );
  const holdsNow = target.moves.filter((m) => m.does === 'holds');
  const holding = (stock.moves ?? [])
    .filter((m) => m.does === 'holds')
    .map((m) => m.action);
  if (!holdsNow.length && holding.length)
    lines.push(HOLD_EDIT_SENTENCES.firstHold(target.label, holding));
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
    const takeChanged = !sameSet(takeWas, takeNow);
    const names = beforeApprovalSentences(
      was.beforeApproval,
      target.beforeApproval,
    );
    // Review L2: what moves do to held stock is said only when a hold is
    // there before or after.
    const heldWas = was.moves.filter((m) => m.does === 'holds');
    const heldNow = target.moves.filter((m) => m.does === 'holds');
    const moves = heldWas.length || heldNow.length ? changed : [];
    const waitWas = was.waits?.from ?? null;
    const waitNow = target.waits?.from ?? null;
    const follows = linesFollowSentences(
      target.label,
      was.follow,
      target.follow,
    );
    if (target.itemLater !== null && was.itemLater === null)
      follows.push(itemLaterSentence(target.label, target.itemLater));
    if (target.sets.chosen !== was.sets.chosen)
      follows.push(
        ...setsSentences(target.label, target.linesLabel, target.sets),
      );
    if (
      !moves.length &&
      !takeChanged &&
      !names.length &&
      !follows.length &&
      waitWas === waitNow
    )
      continue;
    out.push(
      `How the ${target.label} holds stock for its ${target.linesLabel}, move by move:`,
      ...moves.map(({ m, prior }) =>
        lineStockMoveSentence(m.label, prior, m.does),
      ),
    );
    if (takeChanged) out.push(takeSentence(takeWas, takeNow));
    if (waitWas !== waitNow)
      out.push(waitsSentence(target.label, waitWas, waitNow));
    out.push(...follows, ...names);
    const leaving = moves
      .filter(({ m, prior }) => prior === undefined && m.does === 'leaves')
      .map(({ m }) => m.label);
    if (leaving.length) out.push(HOLD_EDIT_SENTENCES.leavesByDefault(leaving));
    // Review M2 (owner ruling 4): the first hold on a live record type.
    if (!heldWas.length && heldNow.length)
      out.push(
        HOLD_EDIT_SENTENCES.firstHold(
          target.label,
          heldNow.map((m) => m.label),
        ),
      );
    out.push(HOLD_EDIT_SENTENCES.inFlightCard);
  }
  return out;
}
