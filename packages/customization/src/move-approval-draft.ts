import {
  canonicalize,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import { lineStockApprovalProblem } from '../../canonical-model/src/line-stock.js';
import {
  approvalAmountChoices,
  type ApprovalAmountChoice,
} from '../../canonical-model/src/approval-amount.js';
import { approvalStepValues } from '../../canonical-model/src/approval-steps.js';
import type { Condition } from '../../canonical-model/src/condition.js';
import { conditionOfRows, type ConditionRow } from './condition-draft.js';
import {
  LINE_LIMIT_AMOUNT,
  LINE_LIMIT_PERCENT,
  lineLimitOffers,
  unitsStand,
  type LineLimit,
  type LineLimitOffer,
} from '../../canonical-model/src/approval-lines.js';
import { issueOperations } from '../../canonical-model/src/move-approval.js';
import { APPROVAL_LIMIT } from '../../canonical-model/src/schemas.js';
import { slug } from '../../canonical-model/src/record-field.js';
import {
  moveApprovalProblem,
  newNamedApproverProblem,
} from '../../compiler/src/move-approvals.js';
import { applyCustomizationPatches } from './apply.js';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import { plainWords } from './refused-words.js';
import { approvalSentences, type DiffDefinition } from './render.js';
import {
  lineStockChangeSentences,
  lineStockEditTargets,
  type LineStockEditTarget,
} from './line-stock-edit-draft.js';

/**
 * APPROVAL-FORM-1: the approval of one move of a record type, as the person
 * sets it in Customize: needed or not, who approves (a staff role, or anyone
 * who holds the Approve permission) and whether the asker may decide. The
 * form and the AI drafter write the same `requireApproval` member. Nothing
 * here grants anything: a named role only narrows who may decide.
 */
export interface MoveApprovalChoice {
  readonly entity: string;
  /** The move, by the label a person reads on its button. */
  readonly action: string;
  readonly required: boolean;
  /** The staff role that approves; absent: anyone who may approve. */
  readonly roleKey?: string;
  readonly requesterMayDecide: boolean;
  /** APPROVE-BY-AMOUNT-1: who approves from which amount, in this order, in
   * place of one approver for every amount. */
  readonly byAmount?: MoveApprovalByAmount;
  /** BILL-CONTROL-1: how far its lines may be above what they are compared
   * with, and who lets one through that is further. */
  readonly byLines?: MoveApprovalByLines;
  /** APPROVAL-STEPS-1: steps by any condition, in place of all of these. */
  readonly inOrder?: MoveApprovalInOrder;
  /**
   * PAIRS-FIX-1: the stages in which Take works, by label, and those of them
   * a record reaches without the approval in which it may work all the same.
   * Asked only when the record takes stock and the approval does not fit the
   * answer it has now (`moveApprovalStockQuestion`).
   */
  readonly stock?: {
    readonly takeIn: readonly string[];
    readonly early: readonly string[];
  };
}

export interface MoveApprovalByAmount {
  /** The record type the amount was chosen for. */
  readonly of: string;
  /** Absent: the total its order page shows. */
  readonly fieldId?: string;
  /** The currency of the limits, where each record names its own. */
  readonly currencyCode?: string;
  readonly steps: readonly {
    readonly above: string;
    readonly approver:
      | { readonly kind: 'role'; readonly roleKey: string }
      | { readonly kind: 'owner' };
  }[];
}

export interface MoveApprovalInOrder {
  /** The record type the steps were drawn for. */
  readonly of: string;
  readonly steps: readonly {
    readonly approver: MoveApprovalByAmount['steps'][number]['approver'];
    readonly when?: Condition | undefined;
    /** The rows of the form, as they were typed; read here into `when`. */
    readonly said?:
      | {
          readonly match: 'all' | 'any';
          readonly rows: readonly ConditionRow[];
          readonly kept?: string;
        }
      | undefined;
    readonly onlyWhatItReads?: true | undefined;
    readonly withPrevious?: true | undefined;
  }[];
  readonly severalByOne?: true | undefined;
  /** How many steps were asked for, where they are not drawn yet. */
  readonly open?: number;
}

/** What was typed, as the conditions it says. */
export function answeredSteps(
  definition: unknown,
  choice: MoveApprovalChoice,
): MoveApprovalChoice {
  if (!choice.inOrder) return choice;
  const values = approvalStepValues(definition, choice.entity);
  const kept = (text: string | undefined): Condition | undefined => {
    try {
      return text === undefined ? undefined : (JSON.parse(text) as Condition);
    } catch {
      return undefined;
    }
  };
  return {
    ...choice,
    inOrder: {
      ...choice.inOrder,
      steps: choice.inOrder.steps.map(({ said, when, ...step }) => {
        const read = said
          ? (conditionOfRows(said.rows, said.match, values) ?? kept(said.kept))
          : when;
        return { ...step, ...(read && { when: read }) };
      }),
    },
  };
}

export interface MoveApprovalByLines {
  /** The record type the lines were chosen for. */
  readonly of: string;
  /** Its line table (the lines' link to the record). */
  readonly relationId: string;
  readonly checks: readonly LineLimit[];
  /** The checks (by their place) for which nobody said how lines are counted:
   * amounts one by one, quantities together. The stored change says it. */
  readonly asUsual?: readonly number[];
  readonly approver: MoveApprovalByAmount['steps'][number]['approver'];
}

/** The one question an approval on a record that takes stock leaves open. */
export interface MoveApprovalStockQuestion {
  readonly label: string;
  readonly stages: readonly {
    readonly label: string;
    /** Every way into it crosses the approval. */
    readonly approved: boolean;
  }[];
}

export interface MoveApprovalTarget {
  readonly entity: string;
  readonly label: string;
  /** The query that reads the record type: whoever may not read it is not offered it. */
  readonly queryId: string;
  readonly moves: readonly {
    readonly action: string;
    /** Present while the move needs an approval. */
    readonly approval?: {
      readonly roleKey?: string;
      readonly requesterMayDecide: boolean;
      /** Approved by amount: by whom is said in the change's sentences. */
      readonly byAmount?: true;
      readonly byLines?: true;
      readonly inOrder?: true;
    };
  }[];
  /** APPROVE-BY-AMOUNT-1: the amounts an approval of this type can go by. */
  readonly amounts?: readonly (ApprovalAmountChoice & {
    readonly label: string;
  })[];
  /** BILL-CONTROL-1: the lines and what they can be compared with. */
  readonly lines?: readonly LineLimitOffer[];
}

export type MoveApprovalOutcome =
  | {
      readonly status: 'proposed';
      readonly change: CustomizationPatch;
      /** The settings the change itself stores, never the ones asked for. */
      readonly stored: MoveApprovalChoice;
      /** What the design's reviewer reads about this change. */
      readonly sentences: readonly string[];
    }
  | {
      readonly status: 'refused';
      /** The field of the form the refusal is about. */
      readonly field: 'move' | 'approver';
      readonly message: string;
    };

type Json = Record<string, unknown>;
type Machine = {
  readonly lifecycle?: string;
  readonly entity: { readonly targetId: string };
  readonly transitions: readonly {
    readonly transitionId: string;
    readonly label: string;
    readonly approval?: {
      readonly argumentFields?: readonly unknown[];
      readonly approver?: { readonly roleKey: string };
      readonly steps?: readonly unknown[];
      readonly lines?: unknown;
      readonly inOrder?: unknown;
      readonly requesterMayDecide?: boolean;
    };
  }[];
};

/**
 * The record types with a lifecycle of their own and the moves a person
 * presses on them. A move whose label another move of the record shares is
 * left out: a change names a move by its label, so it could reach the other.
 */
export function moveApprovalTargets(
  definition: VersionedNormalizedApplicationPackage,
): readonly MoveApprovalTarget[] {
  const source = definition as unknown as {
    readonly entities: readonly {
      readonly entityId: string;
      readonly label: string;
      readonly lifecycle: string;
    }[];
    readonly stateMachines?: readonly Machine[];
    readonly relations: readonly {
      readonly lifecycle?: string;
      readonly ownership?: string;
      readonly sourceEntity: { readonly targetId: string };
    }[];
    readonly operations: readonly {
      readonly lifecycle?: string;
      readonly effect: {
        readonly kind: string;
        readonly transition?: { readonly targetId: string };
      };
    }[];
    readonly queries: readonly {
      readonly queryId: string;
      readonly queryType?: string;
      readonly lifecycle?: string;
      readonly sourceEntity: { readonly targetId: string };
    }[];
  };
  const lines = new Set(
    source.relations
      .filter(
        (relation) =>
          relation.lifecycle !== 'retired' &&
          relation.ownership === 'parentScopedChild',
      )
      .map((relation) => relation.sourceEntity.targetId),
  );
  const pressed = new Set(
    source.operations.flatMap(({ lifecycle, effect }) =>
      lifecycle !== 'retired' &&
      effect.kind === 'transitionStateEffect' &&
      effect.transition
        ? [effect.transition.targetId]
        : [],
    ),
  );
  // BILL-CONTROL-1: Issue of a document is pressed too; the books make it.
  for (const transitionId of issueOperations(definition as object).keys())
    pressed.add(transitionId);
  return (source.stateMachines ?? [])
    .flatMap((machine): MoveApprovalTarget[] => {
      const entity = machine.entity.targetId;
      const type = source.entities.find((one) => one.entityId === entity);
      const read = recordReadQuery(source, entity);
      if (
        machine.lifecycle === 'retired' ||
        !type ||
        type.lifecycle === 'retired' ||
        lines.has(entity) ||
        !read
      )
        return [];
      const uses = new Map<string, number>();
      for (const { label } of machine.transitions)
        uses.set(slug(label), (uses.get(slug(label)) ?? 0) + 1);
      const moves = machine.transitions
        .filter(
          ({ transitionId, label }) =>
            pressed.has(transitionId) && uses.get(slug(label)) === 1,
        )
        .map(({ label, approval }) => ({
          action: label,
          ...(approval && {
            approval: {
              ...(approval.approver && { roleKey: approval.approver.roleKey }),
              requesterMayDecide: approval.requesterMayDecide === true,
              ...(approval.steps && { byAmount: true as const }),
              ...(approval.lines !== undefined && { byLines: true as const }),
              ...(approval.inOrder !== undefined && { inOrder: true as const }),
            },
          }),
        }));
      const amounts = approvalAmountChoices(definition as never, entity).map(
        (choice) => ({
          ...choice,
          label:
            choice.fieldId === undefined
              ? ORDER_TOTAL_LABEL
              : amountLabel(definition, choice.fieldId),
        }),
      );
      const compared = lineLimitOffers(definition, entity);
      return moves.length
        ? [
            {
              entity,
              label: type.label,
              queryId: read.queryId,
              moves,
              ...(amounts.length && { amounts }),
              ...(compared.length && { lines: compared }),
            },
          ]
        : [];
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
}

/** The total an order page works out, which is no field of the design. */
export const ORDER_TOTAL_LABEL = 'Total with taxes and charges';

/** What the pages call an amount or a total of a record. */
export function amountLabel(definition: unknown, fieldId: string): string {
  const from = definition as Record<string, readonly Json[] | undefined>;
  const label = String(
    [from.fields, from.rollups, from.derivedTotals]
      .flatMap((all) => all ?? [])
      .find((one) => one.fieldId === fieldId)?.label ?? fieldId,
  );
  // The figure is written at Issue; before that it is what the lines add up to.
  return from.openItems?.some(
    (one) => one.subtotalFieldId === fieldId && one.lines,
  )
    ? `${label}, what its lines add up to before tax`
    : label;
}

/** The one change these settings are: the member the AI drafter also writes. */
export function draftMoveApproval(choice: MoveApprovalChoice): Json {
  return {
    kind: 'requireApproval',
    entity: choice.entity,
    action: choice.action,
    ...(choice.required
      ? {
          ...(choice.requesterMayDecide && { requesterMayDecide: true }),
          ...(choice.roleKey !== undefined && {
            approver: { kind: 'role', roleKey: choice.roleKey },
          }),
          ...(choice.byAmount && {
            amount: {
              ...(choice.byAmount.fieldId !== undefined && {
                fieldId: choice.byAmount.fieldId,
              }),
              ...(choice.byAmount.currencyCode !== undefined && {
                currencyCode: choice.byAmount.currencyCode,
              }),
            },
            steps: choice.byAmount.steps,
          }),
          ...(choice.byLines && {
            lines: {
              relationId: choice.byLines.relationId,
              checks: choice.byLines.checks,
              approver: choice.byLines.approver,
            },
          }),
          ...(choice.inOrder && {
            inOrder: {
              steps: choice.inOrder.steps.map(
                ({ approver, when, onlyWhatItReads, withPrevious }) => ({
                  approver,
                  ...(when && { when }),
                  ...(onlyWhatItReads && { onlyWhatItReads }),
                  ...(withPrevious && { withPrevious }),
                }),
              ),
              ...(choice.inOrder.severalByOne && { severalByOne: true }),
            },
          }),
        }
      : { required: false }),
  };
}

/**
 * APPROVAL-FORM-2 (review finding S2): one approval has one spelling. What a
 * setting means when it is left out is never recorded, whoever wrote the
 * draft: two spellings compile to one release, and a release two saved changes
 * name can be sent for review by neither.
 */
export function recordedApprovals(
  patch: CustomizationPatch,
): CustomizationPatch {
  const one = <T extends SingleCustomizationPatch>(member: T): T => {
    if (member.kind !== 'requireApproval') return member;
    const { required, requesterMayDecide, ...rest } = member;
    return {
      ...rest,
      ...(required === false && { required }),
      ...(requesterMayDecide === true && { requesterMayDecide }),
    } as T;
  };
  return patch.kind === 'changeSet'
    ? { ...patch, patches: patch.patches.map(one) }
    : one(patch);
}

/**
 * The same approval as drafts from before that rule stored it, with the
 * asker's default written out; undefined where there is no such spelling.
 */
export function olderApprovalSpelling(
  patch: CustomizationPatch,
): CustomizationPatch | undefined {
  return patch.kind === 'requireApproval' &&
    patch.requesterMayDecide === undefined
    ? { ...patch, requesterMayDecide: false }
    : undefined;
}

/** Whether a stored change is this one, in the older spelling too. */
export function storedAs(change: CustomizationPatch, stored: unknown): boolean {
  const bytes = canonicalize(stored as never);
  const older = olderApprovalSpelling(change);
  return (
    canonicalize(change) === bytes ||
    (older !== undefined && canonicalize(older) === bytes)
  );
}

/** The settings a saved change stores, or undefined when it is another change. */
export function savedMoveApproval(
  change: unknown,
): MoveApprovalChoice | undefined {
  const parsed = parseCustomizationPatch(change);
  if (parsed.status !== 'parsed') return undefined;
  const members =
    parsed.patch.kind === 'changeSet' ? parsed.patch.patches : [parsed.patch];
  const [patch, takes, ...more] = members;
  if (patch?.kind !== 'requireApproval' || more.length) return undefined;
  // Edits, and values the asker enters for review, are not on this form.
  if (patch.action === undefined || patch.argumentFields) return undefined;
  if (
    takes &&
    (takes.kind !== 'extendLifecycle' ||
      takes.entity !== patch.entity ||
      !takes.stock?.takeIn ||
      takes.stock.moves)
  )
    return undefined;
  return {
    entity: patch.entity,
    action: patch.action,
    required: patch.required !== false,
    ...(patch.approver && { roleKey: patch.approver.roleKey }),
    requesterMayDecide: patch.requesterMayDecide === true,
    ...(patch.steps && {
      byAmount: {
        of: patch.entity,
        ...(patch.amount?.fieldId && { fieldId: patch.amount.fieldId }),
        ...(patch.amount?.currencyCode && {
          currencyCode: patch.amount.currencyCode,
        }),
        steps: patch.steps,
      },
    }),
    ...(patch.lines && { byLines: { of: patch.entity, ...patch.lines } }),
    ...(patch.inOrder && { inOrder: { of: patch.entity, ...patch.inOrder } }),
    ...(takes?.kind === 'extendLifecycle' && {
      stock: {
        takeIn: takes.stock!.takeIn!,
        early: takes.stock!.beforeApproval?.take ?? [],
      },
    }),
  };
}

/** The one lines table of a record that takes stock, with this approval on. */
function stockUnder(
  authored: Readonly<Json>,
  choice: MoveApprovalChoice,
): { readonly takes: LineStockEditTarget; readonly open: boolean } | undefined {
  const { entity, action, required, requesterMayDecide } = choice;
  const parsed = parseCustomizationPatch(
    draftMoveApproval({ entity, action, required, requesterMayDecide }),
  );
  if (!required || parsed.status !== 'parsed') return undefined;
  const applied = applyCustomizationPatches(authored, [parsed.patch]);
  if (applied.status !== 'applied') return undefined;
  const takes = lineStockEditTargets(applied.authored).filter(
    (t) => t.recordType === entity,
  );
  return takes.length === 1
    ? {
        takes: takes[0]!,
        open: lineStockApprovalProblem(applied.authored, entity) !== undefined,
      }
    : undefined;
}

/**
 * PAIRS-FIX-1: in which stages Take works, asked where the approval is set.
 * Undefined when nothing is open: the record takes no stock, or its answer
 * already fits the approval.
 */
export function moveApprovalStockQuestion(
  authored: Readonly<Json>,
  choice: MoveApprovalChoice,
): MoveApprovalStockQuestion | undefined {
  const under = stockUnder(authored, choice);
  if (!under?.open) return undefined;
  const { label, states } = under.takes;
  return {
    label,
    stages: states.map((state) => ({
      label: state.label,
      approved: state.approved,
    })),
  };
}

/** Ten ordered, six and six billed is over by two: a quantity counts together
 * unless somebody says otherwise. Two prices are never added up. */
function countedAsUsual(
  definition: unknown,
  choice: MoveApprovalChoice,
): MoveApprovalChoice {
  if (!choice.byLines?.asUsual) return choice;
  const { asUsual, ...lines } = choice.byLines;
  const offer = lineLimitOffers(definition, choice.entity).find(
    ({ relationId }) => relationId === lines.relationId,
  );
  return {
    ...choice,
    byLines: {
      ...lines,
      checks: lines.checks.map((check, at) =>
        asUsual.includes(at) &&
        !offer?.figures.find(({ fieldId }) => fieldId === check.fieldId)?.money
          ? { ...check, together: true as const }
          : check,
      ),
    },
  };
}

/** What a person can put right in the limits of the lines. */
function byLinesProblem(
  definition: unknown,
  entity: string,
  { of, relationId, checks, approver }: MoveApprovalByLines,
): string | undefined {
  const offer =
    of === entity
      ? lineLimitOffers(definition, entity).find(
          (one) => one.relationId === relationId,
        )
      : undefined;
  if (!offer)
    return 'Choose a figure of the lines of the record this move belongs to.';
  if (!checks.length)
    return 'Say which figure of the lines is compared, and with what.';
  for (const check of checks) {
    if (
      !offer.figures.some(({ fieldId }) => fieldId === check.fieldId) ||
      !offer.against.some(
        (one) =>
          one.fieldId === check.againstFieldId &&
          one.through.join() === check.through.join(),
      )
    )
      return 'Compare each figure with a figure of a record that the same lines name.';
    if (!unitsStand(offer, check))
      return 'Choose a unit that stands on the same line, and one of the record the figure is compared with.';
    if (check.percent === undefined && check.amount === undefined)
      return 'Say how far above it a line may be: as a percentage, as an amount, or both. 0 lets nothing more through.';
    if (check.percent !== undefined && !LINE_LIMIT_PERCENT.test(check.percent))
      return 'Write how far above as a percentage from 0 to 999, such as 5 or 2.5.';
    if (check.amount !== undefined && !LINE_LIMIT_AMOUNT.test(check.amount))
      return 'Write how far above as a number, such as 0.50.';
  }
  if (approver.kind === 'role' && approver.roleKey === '')
    return 'Choose who may let a line through that is above its limit.';
  return undefined;
}

/** What a person can put right in the steps; the conditions are judged where
 * every condition is, when the change is made. */
function inOrderProblem({
  byAmount,
  byLines,
  entity,
  inOrder,
  requesterMayDecide,
  roleKey,
}: MoveApprovalChoice): string | undefined {
  if (!inOrder) return undefined;
  if (byAmount || byLines)
    return 'Say the amount or the limit of a line as a condition of a step, not beside the steps: leave “By amount” and “By its lines” empty.';
  if (roleKey !== undefined)
    return 'Say who approves in the steps only: leave “Who approves” on anyone.';
  if (requesterMayDecide)
    return 'In an approval in steps the person who asks does not decide. Untick that box.';
  if (inOrder.open || inOrder.of !== entity || !inOrder.steps.length)
    return 'Now say for each step who says yes, and when it is asked.';
  const missing = inOrder.steps.findIndex(
    ({ approver }) => approver.kind === 'role' && approver.roleKey === '',
  );
  return missing < 0
    ? undefined
    : `Choose who says yes in step ${String(missing + 1)}.`;
}

/** What a person can put right in the amounts, in words, before anything runs. */
function byAmountProblem(
  definition: VersionedNormalizedApplicationPackage,
  {
    byAmount,
    byLines,
    entity,
    requesterMayDecide,
    required,
    roleKey,
  }: MoveApprovalChoice,
): string | undefined {
  if ((!byAmount && !byLines) || !required) return undefined;
  if (roleKey !== undefined)
    return byAmount
      ? 'Say who approves in the steps by amount only: leave “Who approves” on anyone.'
      : 'Say who lets a line through beside the limit of the lines only: leave “Who approves” on anyone.';
  if (requesterMayDecide)
    return 'In an approval by amount or by its lines the person who asks does not decide. Untick that box.';
  if (byLines) {
    const wrong = byLinesProblem(definition, entity, byLines);
    if (wrong) return wrong;
  }
  if (!byAmount) return undefined;
  const amount =
    byAmount.of === entity
      ? approvalAmountChoices(definition as never, entity).find(
          ({ fieldId }) => fieldId === byAmount.fieldId,
        )
      : undefined;
  if (!amount) return 'Choose an amount of the record this move belongs to.';
  if (amount.asksCurrency && byAmount.currencyCode === undefined)
    return 'Records of this type name their own currency, so say which currency the limits are in.';
  if (!byAmount.steps.length)
    return 'Say from which amount somebody must approve, and who.';
  for (const { above, approver } of byAmount.steps) {
    if (!APPROVAL_LIMIT.test(above))
      return 'Write each limit as an amount with at most two decimals, such as 1,000.00.';
    if (approver.kind === 'role' && approver.roleKey === '')
      return 'Choose who approves above each limit.';
  }
  return undefined;
}

/**
 * Build the change and check it as a publication would: the engine's own
 * application and the compiler's own approval rule, in their own words. The
 * full compile still runs when the draft is saved.
 */
export function composeMoveApproval(
  definition: VersionedNormalizedApplicationPackage,
  authored: Readonly<Json>,
  asked: MoveApprovalChoice,
  /** READ-RIGHT-1: false for a change that is already recorded. */
  saving = true,
): MoveApprovalOutcome {
  const refused = (
    field: 'move' | 'approver',
    message: string,
  ): MoveApprovalOutcome => ({ status: 'refused', field, message });
  const problem =
    (asked.required ? inOrderProblem(asked) : undefined) ??
    byAmountProblem(definition, asked);
  if (problem) return refused('approver', problem);
  const choice = answeredSteps(definition, countedAsUsual(definition, asked));
  let draft = draftMoveApproval(choice);
  if (choice.stock) {
    // The review of both together reads no named role (0287): one step more.
    if (choice.byAmount || choice.byLines || choice.inOrder)
      return refused(
        'approver',
        'Put the approval on first, for anyone who may approve it, together with the stages where Take works. Set the amounts in the next change.',
      );
    if (choice.roleKey !== undefined)
      return refused(
        'approver',
        'Put the approval on first, for anyone who may approve it, together with the stages where Take works. Name the role in the next change.',
      );
    const under = stockUnder(authored, choice);
    if (under && !under.open)
      return refused(
        'move',
        `${under.takes.label} already says in which stages Take works, and that fits this approval. Leave those answers out; they are changed under “How ${under.takes.label} holds stock”.`,
      );
    const target = under?.takes;
    if (!target)
      return refused(
        'move',
        'Say in which stages Take works only for a record that takes stock.',
      );
    if (!choice.stock.takeIn.length)
      return refused(
        'move',
        `Choose at least one stage of ${target.label} in which Take works.`,
      );
    const { hold } = target.beforeApproval;
    // One change: both go live, or neither does.
    draft = {
      kind: 'changeSet',
      patches: [
        draft,
        {
          kind: 'extendLifecycle',
          entity: choice.entity,
          states: [],
          transitions: [],
          stock: {
            lines: target.lines,
            takeIn: choice.stock.takeIn,
            ...((choice.stock.early.length || hold.length) && {
              beforeApproval: { take: choice.stock.early, hold },
            }),
          },
        },
      ],
    };
  }
  const parsed = parseCustomizationPatch(draft);
  const stored =
    parsed.status === 'parsed' ? savedMoveApproval(parsed.patch) : undefined;
  if (parsed.status !== 'parsed' || !stored)
    return refused('move', 'Choose a move and what it needs.');
  // Off leaves the entered values on the move, which would then write them
  // with no approval (`apply/approval.ts`).
  if (
    !stored.required &&
    (
      definition as unknown as { stateMachines?: readonly Machine[] }
    ).stateMachines
      ?.filter(({ entity }) => entity.targetId === choice.entity)
      .some(({ transitions }) =>
        transitions.some(
          ({ label, approval }) =>
            slug(label) === slug(choice.action) &&
            approval?.argumentFields?.length,
        ),
      )
  )
    return refused(
      'move',
      'This approval also collects values, so it cannot be taken off here.',
    );
  const attempt = (
    patch: CustomizationPatch,
  ):
    | { readonly to: VersionedNormalizedApplicationPackage }
    | { readonly message: string } => {
    const applied = applyCustomizationPatches(authored, [patch]);
    if (applied.status !== 'applied')
      return { message: plainWords(applied.message, { definition }) };
    const to = normalizeApplicationPackage(
      applied.authored as Parameters<typeof normalizeApplicationPackage>[0],
    );
    const problem =
      moveApprovalProblem(to) ??
      (saving ? newNamedApproverProblem(definition, to) : null);
    if (problem)
      return {
        message: plainWords(problem.rule, {
          definition: to,
          subject: problem.subject,
        }),
      };
    // TOTALS-KEPT-1: said here in words, where compile answers with a code.
    const stock = lineStockApprovalProblem(to, choice.entity);
    return stock ? { message: stock } : { to };
  };
  const result = attempt(parsed.patch);
  if ('message' in result) {
    // About the approver when these settings stand without that name.
    const target = moveApprovalTargets(definition)
      .find(({ entity }) => entity === choice.entity)
      ?.moves.find(({ action }) => slug(action) === slug(choice.action));
    let approver =
      stored.byAmount !== undefined ||
      stored.byLines !== undefined ||
      stored.inOrder !== undefined;
    if (target && stored.roleKey !== undefined) {
      if (target.approval)
        approver =
          target.approval.requesterMayDecide === stored.requesterMayDecide;
      else {
        const { entity, action, required, requesterMayDecide } = stored;
        const without = parseCustomizationPatch(
          draftMoveApproval({ entity, action, required, requesterMayDecide }),
        );
        approver =
          without.status === 'parsed' && 'to' in attempt(without.patch);
      }
    }
    return refused(approver ? 'approver' : 'move', result.message);
  }
  return {
    status: 'proposed',
    change: parsed.patch,
    stored,
    sentences: [
      ...approvalSentences(
        definition as unknown as DiffDefinition,
        result.to as unknown as DiffDefinition,
      ),
      // PAIRS-FIX-1: what the approver reads about Take, in the same words.
      ...(choice.stock ? lineStockChangeSentences(definition, result.to) : []),
    ],
  };
}

/**
 * APPROVAL-FORM-2: whether a stored change is exactly the one this form would
 * build from the live design: a move the form offers, and the same bytes (or
 * those of the older spelling of the same settings).
 */
export function matchesMoveApproval(
  definition: VersionedNormalizedApplicationPackage,
  authored: Readonly<Json>,
  stored: unknown,
): boolean {
  const choice = savedMoveApproval(stored);
  if (
    !choice ||
    !moveApprovalTargets(definition).some(
      ({ entity, moves }) =>
        entity === choice.entity &&
        moves.some(({ action }) => action === choice.action),
    )
  )
    return false;
  const composed = composeMoveApproval(definition, authored, choice, false);
  return composed.status === 'proposed' && storedAs(composed.change, stored);
}
