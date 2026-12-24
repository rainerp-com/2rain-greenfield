import {
  canonicalize,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import { lineStockApprovalProblem } from '../../canonical-model/src/line-stock.js';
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
    };
  }[];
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
            },
          }),
        }));
      return moves.length
        ? [{ entity, label: type.label, queryId: read.queryId, moves }]
        : [];
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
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

/**
 * Build the change and check it as a publication would: the engine's own
 * application and the compiler's own approval rule, in their own words. The
 * full compile still runs when the draft is saved.
 */
export function composeMoveApproval(
  definition: VersionedNormalizedApplicationPackage,
  authored: Readonly<Json>,
  choice: MoveApprovalChoice,
  /** READ-RIGHT-1: false for a change that is already recorded. */
  saving = true,
): MoveApprovalOutcome {
  const refused = (
    field: 'move' | 'approver',
    message: string,
  ): MoveApprovalOutcome => ({ status: 'refused', field, message });
  let draft = draftMoveApproval(choice);
  if (choice.stock) {
    // The review of both together reads no named role (0272): one step more.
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
    let approver = false;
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
