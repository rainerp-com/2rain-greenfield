/**
 * CROSS-RECORD-RULES S1 (design note §2): `guardMove`, a move that waits for
 * a linked record. The member is a Customize block with no runtime concept of
 * its own: it compiles to ONE X3 `formulaRules` guard bound to every active
 * move into the action's target state (X3 A3), TRUE-only, whose predicate is
 * "the record this one links to through `link` is in one of `states`" (a
 * one-hop lifecycle-state path operand, X3 A8). Only `linkedIn` is in S1;
 * `everyIn`, `noneIn` and `ownIn` are S2. SIGNED-MOVE-1 adds `signed`: the
 * move waits until the record's own signature slot is signed on a document
 * printed from the record as it is now. The guard reads the signature; it
 * never moves a record.
 *
 * The rule ID is derived once from the authored state at apply
 * (`<ns>:rule.custom_guard_<type>_<action>_<n>`), so a replay of the same chain
 * derives the same ID; the runtime recognises a guard this member wrote by that
 * prefix and only then names the blocking record (note §2.5, A8).
 */
import { canonicalize } from '@north-star/canonical-model';

import {
  askedProblem,
  askedWhenValues,
  askedWhenWords,
  AskedWhenSchema,
  compiledAskedWhen,
} from '../../canonical-model/src/asked-when.js';
import type {
  Condition,
  ConditionValue,
} from '../../canonical-model/src/condition.js';
import {
  mergedSteps,
  stepsOfMove,
} from '../../canonical-model/src/merged-steps.js';
import {
  clockedLines,
  LINE_HOURS_SENTENCES,
  type LineHoursSource,
} from './line-hours.js';
import {
  asksField,
  doneByOwnStep,
  isBookedType,
  isClockedType,
  lineAnswersOf,
  linkedStatesOf,
  MAX_MOVE_CONDITIONS,
  ISSUE_ASKS_ALL,
  STANDS_ON_ISSUE,
  StockLeaves,
  takenBillingOf,
  takeOperationOf,
  type LineAnswers,
  type MoveConditionDefinition,
} from '../../canonical-model/src/move-condition.js';
import {
  blockedStatesOf,
  mutualWaitUnchecked,
  stepDoes,
} from '../../canonical-model/src/record-hold.js';
import {
  stateFieldIdOf,
  stockOfType,
  whatItAsks,
} from '../../canonical-model/src/record-fact.js';
import { z } from 'zod';

import { VALIDATION_NODE_VERSION } from '../../canonical-model/src/formula-validation.js';
import { requiredFieldOfRule } from '../../canonical-model/src/formula-validation-bindings.js';
import {
  keptByPeople,
  stagesBehind,
} from '../../canonical-model/src/record-stays.js';
import { orAsAnd } from '../../canonical-model/src/words-at-end.js';
import { directlyWrittenEntityIds } from '../../canonical-model/src/filtered-aggregates.js';
import { guardableMachineIds } from '../../compiler/src/workflows.js';
import {
  creditLimitOffer,
  type CreditLimitOffer,
} from '../../canonical-model/src/credit-limit.js';
import {
  applyCreditLimit,
  creditLimitSentence,
  CreditLimitRequirement,
} from './credit-limit-draft.js';
import {
  billsPaidOffer,
  type BillsPaidOffer,
} from '../../canonical-model/src/bills-paid.js';
import {
  applyBillsPaid,
  billsPaidSentence,
  BillsPaidRequirement,
} from './bills-paid-draft.js';
import type { LinkedHasSeen } from '../../canonical-model/src/linked-has.js';
import { LinkedHasRequirement } from './linked-has-draft.js';
import {
  applyWordsAgreed,
  wordsAgreedSentence,
  WordsAgreedRequirement,
  wordsApart,
  wordsByTitle,
  wordsChangedSentence,
} from './words-agreed-draft.js';
import { changeHistoriesOf } from '../../canonical-model/src/change-history.js';
import { settleEditLimits } from './apply/document.js';
import {
  issuesOf,
  issueWaitProblem,
} from '../../canonical-model/src/field-changed.js';
import {
  CountedRequirement,
  BankMatchedRequirement,
  HasLineRequirement,
  PlanHoldsRequirement,
  LinkedActiveRequirement,
  LinkedHereRequirement,
  LinksAgreeRequirement,
  NoOtherRequirement,
  UnchangedRequirement,
  NumberGivenRequirement,
  TextGivenRequirement,
  recordFactCondition,
  recordFactOffers,
  recordFactSentence,
  staysSentence,
  type RecordFactOffers,
} from './record-fact-draft.js';
import {
  asksMore,
  factAnchor,
  factOffers,
  linkedReader,
  WhenThen,
  whenThenPredicate,
  whenThenRefusal,
  whenThenSentence,
  whenThenWords,
  type FactOffers,
} from './when-then.js';
import { relationLabels } from './relation-labels.js';
import { noLongerWaitsWords, signedTermsWords } from './signed-terms.js';
import {
  type Json,
  type Outcome,
  localOf,
  namespaceOf,
  refusal,
  slug,
} from './apply/shared.js';

const canonicalId = z.string().min(1).max(180);
const label = z.string().trim().min(1).max(80);

export const GUARD_MOVE_REQUIREMENT_KINDS = ['linkedIn', 'signed'] as const;

const signedRequirement = z.strictObject({
  kind: z.literal('signed'),
  /** An active signature slot (field ID) of the type itself. */
  field: canonicalId,
});

/** JOB-GAPS-276: a files field of the record holds a file, such as a photo. */
const filesRequirement = z.strictObject({
  kind: z.literal('filesGiven'),
  /** An active files field (field ID) of the type itself. */
  field: canonicalId,
});

const guardMoveParts = {
  kind: z.literal('guardMove'),
  /** The record type whose move is guarded. */
  entity: canonicalId,
  /** A declared move label of the type; every move into its target state is
   * bound, except by `textGiven`, `numberGiven` and `wordsAgreed`, which this
   * one action asks for. */
  action: label,
  requires: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('linkedIn'),
      /** A link (relation ID) from the type to a record type with stages. */
      link: canonicalId,
      /** Stage labels of the linked record type. */
      states: z.array(label).min(1).max(12),
      /** BOOKING-EDGES-1: a record that links to none may still move. */
      whenEmpty: z.literal('allow').optional(),
    }),
    /** BOOKING-EDGES-1: no booking of the record is held, confirmed or out. */
    z.strictObject({
      kind: z.literal('notBooked'),
      /** SELL-HOME-1: nor has anything else it now. */
      nobodyHas: z.literal(true).optional(),
      /** How its stock leaves then; only for a type that is also stock. */
      stockLeaves: StockLeaves.optional(),
    }),
    /** GREEN-TAG-1: lines of the record have one of the named answers. */
    z.strictObject({
      kind: z.literal('linesIn'),
      /** A line table of the type (the line's link to the record). */
      lines: canonicalId,
      /** A yes/no field of the lines: only the lines where it is yes. */
      when: canonicalId.optional(),
      /** A choice field of the lines, and the labels of the good answers. */
      field: canonicalId,
      answers: z.array(label).min(1).max(12),
      /** A record without any line may still move. */
      whenNone: z.literal('allow').optional(),
      /** EVERY-LINKED-1: and it stays so while the record is finished. */
      stays: z.literal(true).optional(),
    }),
    /** GREEN-TAG-1: everything the lines ask for was taken from stock. */
    z.strictObject({ kind: z.literal('partsTaken') }),
    /** GREEN-TAG-1: nobody is clocked in on the record. */
    z.strictObject({ kind: z.literal('clocksStopped') }),
    /** JOB-RIGHT-1: nothing taken is still out, or on no issued invoice. */
    z.strictObject({ kind: z.literal('partsBack') }),
    z.strictObject({ kind: z.literal('partsBilled') }),
    /** FACTS-1: the records that link here, and a count of the lines. */
    LinkedHereRequirement,
    CountedRequirement,
    /** FORM-GAPS-1: a text this one action asks for, such as a reason. */
    TextGivenRequirement,
    /** OUTSIDE-1-A4: words a person agrees to at this one action. */
    WordsAgreedRequirement,
    /** SMALL-GAPS-275: the linked record is still there; two links agree. */
    LinkedActiveRequirement,
    LinksAgreeRequirement,
    /** JOB-GAPS-276: a number such as a price, a line in a named list. */
    NumberGivenRequirement,
    HasLineRequirement,
    BankMatchedRequirement,
    /** BILL-FIRST-1: no other record of the type says the same. */
    NoOtherRequirement,
    UnchangedRequirement,
    /** OUTSIDE-1-A3: at least one record of a type names it, in time. */
    LinkedHasRequirement,
    PlanHoldsRequirement,
    filesRequirement,
    /** FACTS-OF-DATES-1: "when “For” is “Customer”, “Customer” is filled in". */
    WhenThen.extend({ kind: z.literal('whenThen') }),
    /** CREDIT-LIMIT-2: the customer stays within the credit limit. */
    CreditLimitRequirement,
    /** GOING-OUT-1: what its bills owe is paid. */
    BillsPaidRequirement,
    signedRequirement,
  ]),
  /** BOOKING-EDGES-1: what happens otherwise; absent, the move is refused. */
  otherwise: z.enum(['refuse', 'warn']).optional(),
  /** The owner's own sentence; replaces the default (note §2.5). */
  message: z.string().trim().min(1).max(240).optional(),
};
export const GuardMovePatch = z.strictObject({
  ...guardMoveParts,
  /** OUTSIDE-1-A1: it is asked only while this holds, or cannot be told. Of a
   * thing the action asks already it says anew of which records; null: again
   * of every one. */
  askedWhen: AskedWhenSchema.nullable().optional(),
});
export type GuardMovePatch = z.infer<typeof GuardMovePatch>;

/**
 * SIGNED-MOVE-1: the guard a change set may hold, so a design never goes live
 * with its signature slot and without the rule that waits for it. A move that
 * waits for a linked record keeps its own draft. OUTSIDE-1-A1: and so does
 * one that is asked only of some records: a set of a ready form is admitted by
 * its kinds, and this waits for a review of its own.
 */
export const SignedMoveMember = z.strictObject({
  ...guardMoveParts,
  askedWhen: z.never().optional(),
  requires: signedRequirement,
});

/** The prefix of every rule ID this member derives (runtime marker). */
export const GUARD_MOVE_RULE_LOCAL_PREFIX = 'rule.custom_guard_';

type Row = Record<string, unknown>;
interface Source {
  readonly entities: readonly Row[];
  readonly operations?: readonly Row[] | undefined;
  readonly relations?: readonly Row[] | undefined;
  readonly queries?: readonly Row[] | undefined;
  readonly stateMachines?: readonly Row[] | undefined;
  readonly formulaRules?: readonly Row[] | undefined;
  readonly customerLinks?: readonly Row[] | undefined;
  readonly documentFields?: readonly Row[] | undefined;
  readonly package?: unknown;
}

const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

function entityLabel(source: Source, entityId: string): string {
  return String(
    source.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  );
}

function activeMachine(source: Source, entityId: string): Row | undefined {
  return (source.stateMachines ?? []).find(
    (m) => m.lifecycle !== 'retired' && ref(m.entity) === entityId,
  );
}

/** The derived state field of a machine (`lifecycle.ts`). */
export function stateFieldOf(machineId: string): string {
  const [namespace, local] = machineId.split(':');
  return `${String(namespace)}:derived_state_field.${String(local)}`;
}

/** "Done", "Done or Closed", "Open, Done or Closed". */
export function stagesInWords(labels: readonly string[]): string {
  return labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;
}

/** A move label as a verb phrase: "Start" -> "start". */
export function actionInWords(action: string): string {
  return action.trim().toLowerCase();
}

/** Note §2.5 / A9: the sentence that names no record (also the empty link). */
export function guardMoveDefaultMessage(
  typeLabel: string,
  action: string,
  targetLabel: string,
  stateLabels: readonly string[],
): string {
  return `${typeLabel} cannot ${actionInWords(action)} yet: it needs the linked ${targetLabel} to be ${stagesInWords(stateLabels)}.`;
}

/** Note §2.4: the preview sentence. */
export function guardMovePreview(
  typeLabel: string,
  actions: readonly string[],
  targetLabel: string,
  stateLabels: readonly string[],
): string {
  const named = [...new Set(actions)];
  const moves =
    named.length <= 1
      ? (named[0] ?? '')
      : `${named.slice(0, -1).join(', ')} and ${named.at(-1)!}`;
  return `${moves} on ${typeLabel} will be refused unless the linked ${targetLabel} is ${stagesInWords(stateLabels)}.`;
}

/** Note §2.4 / A9 / Q2: the empty cases in words, said on the form. */
export function guardMoveEmptyLinkSentence(
  action: string,
  targetLabel: string,
): string {
  return `If no ${targetLabel} is linked, ${actionInWords(action)} is refused.`;
}

/** SIGNED-MOVE-1: the way out when an earlier version was signed. */
export const SIGNED_MOVE_WAY_OUT =
  'If it was signed before the last change or move, void that signature, make a new PDF and ask again.';

/**
 * SIGNED-MOVE-1: the refusal, naming the action, who has to sign, and the way
 * out. Two very long names leave no room for the way out (240 characters).
 */
export function signedMoveDefaultMessage(
  action: string,
  signerLabel: string,
): string {
  const waits = `${action.trim()} waits for the ${signerLabel.trim().toLowerCase()}'s signature on this version.`;
  const whole = `${waits} ${SIGNED_MOVE_WAY_OUT}`;
  return whole.length > 240 ? waits : whole;
}

/** SIGNED-MOVE-1: the preview and the reviewer's sentence. */
export function signedMovePreview(
  typeLabel: string,
  actions: readonly string[],
  slotLabel: string,
  signerLabel: string,
): string {
  const named = [...new Set(actions)];
  const moves =
    named.length <= 1
      ? (named[0] ?? '')
      : `${named.slice(0, -1).join(', ')} and ${named.at(-1)!}`;
  return `${moves} on ${typeLabel} will be refused until “${slotLabel}” is signed by the ${signerLabel.trim().toLowerCase()} on a document made from the record as it is then. A voided signature does not count. After a change to the record itself or to lines the document prints, or after another action on it, it must be signed again.`;
}

export interface GuardMoveSignature {
  /** The signature slot's field ID. */
  readonly field: string;
  readonly label: string;
  readonly signerLabel: string;
}
export interface GuardMoveMove {
  readonly operationId: string;
  readonly label: string;
  readonly to: string;
  /** SIGNED-MOVE-1: what waiting for a signature here does to edits. */
  readonly signedTerms?: string;
}
export interface GuardMoveLink {
  readonly link: string;
  readonly label: string;
  readonly targetEntityId: string;
  readonly targetLabel: string;
  readonly states: readonly { stateId: string; label: string }[];
}
/** The drafter catalog (note §2.4): moves and linked lifecycles per type. */
export interface GuardMoveTarget extends RecordFactOffers {
  readonly entityId: string;
  readonly label: string;
  readonly moves: readonly GuardMoveMove[];
  /** BOOKING-EDGES-1: other records book this one, so a move can look at it. */
  readonly booked?: true;
  /** SELL-HOME-1: and it is stock, so a slip takes it out. */
  readonly stocked?: true;
  /** SELL-HOME-1: what counts as having it, beside a booking. */
  readonly holders?: string;
  /** GREEN-TAG-1: line tables whose lines carry an answer. */
  readonly lineAnswers?: readonly (LineAnswers & {
    /** EVERY-LINKED-1: they can be kept so on a finished record. */
    readonly stays?: true;
  })[];
  /** GREEN-TAG-1: its lines are taken from stock; people clock in on it. */
  readonly parts?: true;
  readonly clocks?: true;
  /** JOB-RIGHT-1: a button bills what was taken. */
  readonly partsBill?: true;
  /** CREDIT-LIMIT-2: its customer has a limit and it has an amount. */
  readonly creditLimit?: CreditLimitOffer & {
    readonly stages: readonly string[];
  };
  /** GOING-OUT-1: a button or a price rule bills a customer from it. */
  readonly billsPaid?: BillsPaidOffer;
  readonly linkedLifecycles: readonly GuardMoveLink[];
  /** OUTSIDE-1-A1: what "asked only when" can go by, and whether each record
   * has a company, whose day it then is. */
  readonly askedBy?: readonly ConditionValue[];
  readonly askedByDay?: true;
  /** FACTS-OF-DATES-1: what "When …, then …" can ask of the record. */
  readonly facts?: FactOffers;
  /** SIGNED-MOVE-1: the type's active signature slots; absent without one. */
  readonly signatures?: readonly GuardMoveSignature[];
  /** JOB-GAPS-276: its files fields, such as photos. */
  readonly files?: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
}

/** The files fields of a type that an action can need a file in. */
const filesOf = (source: Source, entityId: string) =>
  (source.documentFields ?? []).flatMap((field) =>
    field.type === 'files' &&
    field.lifecycle !== 'retired' &&
    field.entityId === entityId
      ? [{ fieldId: String(field.fieldId), label: String(field.label) }]
      : [],
  );

function guardable(source: Source): ReadonlySet<string> {
  return guardableMachineIds(
    source as unknown as Parameters<typeof guardableMachineIds>[0],
  );
}

/**
 * TOTALS-RULE-1: the actions of a type that a rule can stop, one entry for each
 * stage they lead to (X3 A3: a rule covers the stage, so every move into it).
 * None where the system moves the record, or a customer's answer does.
 */
export function ruledActions(
  definition: unknown,
  entityId: string,
): readonly {
  readonly label: string;
  readonly operationIds: readonly string[];
}[] {
  const source = definition as Source;
  const machine = activeMachine(source, entityId);
  if (!machine || !guardable(source).has(String(machine.machineId))) return [];
  const decided = new Set(
    (source.customerLinks ?? []).flatMap((link) => {
      const purpose = link.purpose as Row | undefined;
      return [purpose?.approveOperationId, purpose?.declineOperationId];
    }),
  );
  const into = new Map<string, { labels: string[]; operationIds: string[] }>();
  for (const move of (machine.transitions ?? []) as Row[]) {
    const stage = ref(move.toState);
    const one = into.get(stage) ?? { labels: [], operationIds: [] };
    into.set(stage, one);
    if (!one.labels.includes(String(move.label)))
      one.labels.push(String(move.label));
    for (const operation of source.operations ?? [])
      if (
        operation.lifecycle !== 'retired' &&
        (operation.effect as Row | undefined)?.kind ===
          'transitionStateEffect' &&
        ref((operation.effect as Row).transition) === String(move.transitionId)
      )
        one.operationIds.push(String(operation.operationId));
  }
  return [...into.values()]
    .filter(
      ({ operationIds }) =>
        operationIds.length > 0 &&
        operationIds.length <= 16 &&
        !operationIds.some((id) => decided.has(id)),
    )
    .map(({ labels, operationIds }) => ({
      label: stagesInWords(labels),
      operationIds: [...operationIds].sort(),
    }));
}

/** A link from `entityId` the guard can read: one hop, to a type with stages and a get. */
function linkedLifecycles(source: Source, entityId: string): GuardMoveLink[] {
  const companyOwned = (id: string) =>
    source.entities.find((e) => e.entityId === id)?.companyOwnership ===
    'entityOwned';
  return (source.relations ?? []).flatMap((relation) => {
    if (
      relation.lifecycle === 'retired' ||
      relation.cardinality !== 'manyToOne' ||
      ref(relation.sourceEntity) !== entityId
    )
      return [];
    const targetEntityId = ref(relation.targetEntity);
    const machine = activeMachine(source, targetEntityId);
    if (
      !machine ||
      !source.entities.some(
        (e) => e.entityId === targetEntityId && e.lifecycle !== 'retired',
      )
    )
      return [];
    if (
      (companyOwned(targetEntityId) && !companyOwned(entityId)) ||
      !linkedReader(source, relation)
    )
      return [];
    const relationId = String(relation.relationId);
    const targetLabel = entityLabel(source, targetEntityId);
    return [
      {
        link: relationId,
        label: `${targetLabel} (${(relationId.split(':relation.')[1] ?? relationId).replaceAll('_', ' ')})`,
        targetEntityId,
        targetLabel,
        states: (machine.states as Row[]).map((state) => ({
          stateId: String(state.stateId),
          label: String(state.label),
        })),
      },
    ];
  });
}

/** The active signature slots of a type, as a guard or a form names them. */
function signaturesOf(source: Source, entityId: string): GuardMoveSignature[] {
  return (source.documentFields ?? []).flatMap((field) =>
    field.type === 'signature' &&
    field.lifecycle !== 'retired' &&
    field.entityId === entityId
      ? [
          {
            field: String(field.fieldId),
            label: String(field.label),
            signerLabel: String(
              (field.signers as Row[] | undefined)?.[0]?.label ?? 'customer',
            ),
          },
        ]
      : [],
  );
}

function firstStateLabel(source: Source, entityId: string): string {
  const machine = activeMachine(source, entityId);
  return String(
    ((machine?.states ?? []) as Row[]).find(
      (state) => state.stateId === ref(machine?.initialState),
    )?.label ?? '',
  );
}

function movesOf(source: Source, entityId: string): GuardMoveMove[] {
  const machine = activeMachine(source, entityId);
  if (!machine || !guardable(source).has(String(machine.machineId))) return [];
  const states = machine.states as Row[];
  const stateLabel = (id: string) =>
    String(states.find((s) => s.stateId === id)?.label ?? id);
  return (source.operations ?? []).flatMap((operation) => {
    const effect = operation.effect as Row | undefined;
    if (
      operation.lifecycle === 'retired' ||
      effect?.kind !== 'transitionStateEffect'
    )
      return [];
    const transition = (machine.transitions as Row[]).find(
      (t) => t.transitionId === ref(effect.transition),
    );
    return transition
      ? [
          {
            operationId: String(operation.operationId),
            label: String(transition.label),
            to: stateLabel(ref(transition.toState)),
          },
        ]
      : [];
  });
}

/** PAY-FILE-1: a document only the books move: its Issue, and what may stand
 * there. */
function issueTarget(source: Source, entity: Row): GuardMoveTarget[] {
  const entityId = String(entity.entityId);
  const machine = activeMachine(source, entityId);
  const issues = issuesOf(source);
  const moves = ((machine?.transitions ?? []) as Row[]).flatMap((one) => {
    const operationId = issues.get(String(one.transitionId));
    const to = ((machine?.states ?? []) as Row[]).find(
      (state) => state.stateId === ref(one.toState),
    );
    return operationId
      ? [{ operationId, label: String(one.label), to: String(to?.label ?? '') }]
      : [];
  });
  const { changeable } = recordFactOffers(source, entityId);
  return moves.length && changeable && !issueWaitProblem(source, entityId)
    ? [
        {
          entityId,
          label: String(entity.label),
          moves,
          linkedLifecycles: [],
          changeable,
        },
      ]
    : [];
}

/** Note §2.4: the catalog the screen form and the drafter choose from. */
export function guardMoveTargets(source: Source): GuardMoveTarget[] {
  let label: ReturnType<typeof relationLabels> | undefined;
  const seen: LinkedHasSeen = new Map();
  return source.entities.flatMap((entity) => {
    if (entity.lifecycle === 'retired') return [];
    const entityId = String(entity.entityId);
    const moves = movesOf(source, entityId);
    if (!moves.length) return issueTarget(source, entity);
    const links = moves.length ? linkedLifecycles(source, entityId) : [];
    const booked = isBookedType(source, entityId);
    const lineAnswers = (
      moves.length ? lineAnswersOf(source, entityId) : []
    ).map((table) =>
      canStay(source, table.lineEntityId)
        ? { ...table, stays: true as const }
        : table,
    );
    const parts = takeOperationOf(source, entityId) !== null;
    const clocks = isClockedType(source, entityId);
    const partsBill = takenBillingOf(source, entityId).length > 0;
    const signatures = moves.length ? signaturesOf(source, entityId) : [];
    const files = moves.length ? filesOf(source, entityId) : [];
    const credit = moves.length ? creditLimitOffer(source, entityId) : null;
    const billsPaid = moves.length ? billsPaidOffer(source, entityId) : null;
    const facts = moves.length
      ? recordFactOffers(
          source,
          entityId,
          (type) => canStay(source, type),
          seen,
        )
      : {};
    const asked = moves.length
      ? factOffers(source, entityId, (label ??= relationLabels(source)))
      : null;
    // OUTSIDE-1-A4: every action can ask to agree to words.
    return moves.length
      ? [
          {
            entityId,
            label: String(entity.label),
            moves: signatures.length
              ? moves.map((move) => ({
                  ...move,
                  signedTerms: signedTermsWords(source, entityId, [
                    move.operationId,
                  ]),
                }))
              : moves,
            ...(booked
              ? {
                  booked: true as const,
                  holders: holdersSentence(source, entityId),
                }
              : {}),
            ...(booked && stockOfType(source.operations ?? [], entityId)
              ? { stocked: true as const }
              : {}),
            ...(lineAnswers.length ? { lineAnswers } : {}),
            ...(parts ? { parts: true as const } : {}),
            ...(clocks ? { clocks: true as const } : {}),
            ...(partsBill ? { partsBill: true as const } : {}),
            ...(credit
              ? {
                  creditLimit: {
                    ...credit,
                    stages: (
                      (activeMachine(source, entityId)?.states ?? []) as Row[]
                    ).map((state) => String(state.label)),
                  },
                }
              : {}),
            ...(billsPaid ? { billsPaid } : {}),
            linkedLifecycles: links,
            askedBy: askedWhenValues(source, entityId),
            ...(entity.companyOwnership === 'entityOwned'
              ? { askedByDay: true as const }
              : {}),
            ...facts,
            ...(asked && asksMore(asked) ? { facts: asked } : {}),
            ...(files.length ? { files } : {}),
            ...(signatures.length ? { signatures } : {}),
          },
        ]
      : [];
  });
}

const invalid = (message: string) =>
  refusal('CUSTOMIZE_GUARD_MOVE_INVALID', message);

type Requirement = Omit<GuardMovePatch, 'askedWhen'>;
/** Something an action asks: a condition on it, or a guard rule. */
type AskedThing = Row & { askedWhen?: Condition };
/** What stands on the actions of a type, each under what it is: of which
 * records it is asked is no part of that, nor are its name and its words. */
function askedThings(source: Source, entityId: string) {
  const found = new Map<string, AskedThing[]>();
  const add = (key: unknown, one: Row) => {
    // A live design has its parts in another order than one just written.
    const name = canonicalize(key);
    found.set(name, [...(found.get(name) ?? []), one]);
  };
  const machine = activeMachine(source, entityId);
  for (const move of (machine?.transitions ?? []) as Row[])
    for (const one of (move.conditions ?? []) as Row[]) {
      add([move.transitionId, whatItAsks(wordsApart(one))], one);
    }
  for (const rule of source.formulaRules ?? [])
    if (
      rule.targetId === entityId &&
      String(rule.ruleId).includes(`:${GUARD_MOVE_RULE_LOCAL_PREFIX}`)
    )
      add(
        [[...(rule.boundOperationIds as string[])].sort(), rule.predicate],
        rule,
      );
  return found;
}

/** Whether some of the actions of a rule ask it already and others do not:
 * `wanted` and `there` are names of `askedThings`. */
function askedByPart(
  wanted: readonly string[],
  there: readonly string[],
): boolean {
  const read = (key: string) => {
    const [on, what] = JSON.parse(key) as [string | string[], unknown];
    return { key, on, what: canonicalize([what]) };
  };
  const old = there.map(read);
  const all = wanted.map(read);
  return all.some(
    ({ key, on, what }) =>
      !there.includes(key) &&
      (typeof on === 'string'
        ? // A condition stands on each action by itself.
          all.some((one) => one.what === what && there.includes(one.key))
        : // A guard rule names all of its actions.
          old.some(
            (one) =>
              one.what === what &&
              typeof one.on !== 'string' &&
              one.on.some((id) => on.includes(id)),
          )),
  );
}

/** The same design with nothing asked on the actions of a type. */
function askingNothing(authored: Json, entityId: string): Json {
  const bare = structuredClone(authored);
  const source = bare as unknown as { formulaRules?: Row[] } & Source;
  for (const move of (activeMachine(source, entityId)?.transitions ??
    []) as Row[])
    delete move.conditions;
  source.formulaRules = (source.formulaRules ?? []).filter(
    (rule) =>
      rule.targetId !== entityId ||
      !String(rule.ruleId).includes(`:${GUARD_MOVE_RULE_LOCAL_PREFIX}`),
  );
  return bare;
}

/**
 * OUTSIDE-1-A1: the same requirement, asked only of some records. What it is
 * has one writer (`applyRequirement`): here it is written into a design that
 * asks nothing, which tells what it adds. Does all of that stand already, only
 * of which records is said anew.
 */
export function applyGuardMove(
  authored: Json,
  { askedWhen, ...patch }: GuardMovePatch,
): Outcome | null {
  if (askedWhen === undefined) return applyRequirement(authored, patch);
  const source = authored as unknown as Source;
  // The engine that issues a document asks what stands there of every one, also
  // where the rule is there already.
  const issues = issuesOf(source);
  if (
    askedWhen &&
    ((activeMachine(source, patch.entity)?.transitions ?? []) as Row[]).some(
      (move) =>
        same(String(move.label), patch.action) &&
        issues.has(String(move.transitionId)),
    )
  )
    return invalid(ISSUE_ASKS_ALL);
  const bare = askingNothing(authored, patch.entity);
  const refused = applyRequirement(bare, patch);
  if (refused) return refused;
  const whole = askedThings(bare as unknown as Source, patch.entity);
  const adds = [...whole].flatMap(([key, [one]]) =>
    // Who lets a record through does it with a reason, whatever the record is.
    (one!.kind === 'textGiven' &&
      patch.requires.kind !== 'textGiven' &&
      patch.requires.kind !== 'numberGiven') ||
    (one!.otherwise === 'warn' && patch.otherwise !== 'warn')
      ? []
      : [key],
  );
  const before = askedThings(source, patch.entity);
  const type = entityLabel(source, patch.entity);
  if (askedByPart([...whole.keys()], [...before.keys()]))
    return invalid(
      `The actions that lead ${type} to the same stage as “${patch.action}” do not all ask this: one was added or taken off since the rule was made. Of which records a thing is asked is said for all of them at once, so it cannot be said here.`,
    );
  if (![...whole.keys()].every((key) => before.has(key))) {
    if (askedWhen === null)
      return invalid(
        `“${patch.action}” on ${type} does not ask this, so there is nothing to ask of every record again.`,
      );
    const wrong = applyRequirement(authored, patch, true);
    if (wrong) return wrong;
  }
  const now = askedThings(source, patch.entity);
  let changed = false;
  for (const key of adds)
    for (const one of now.get(key) ?? []) {
      if (canonicalize([one.askedWhen ?? null]) === canonicalize([askedWhen]))
        continue;
      changed = true;
      if (askedWhen === null) {
        delete one.askedWhen;
        continue;
      }
      one.askedWhen = structuredClone(askedWhen);
      const loose =
        'ruleId' in one
          ? askedRefusal(source, patch.entity, askedWhen)
          : askedProblem(
              source,
              patch.entity,
              one as unknown as MoveConditionDefinition,
            );
      if (loose) return invalid(loose);
    }
  return changed
    ? null
    : invalid(
        askedWhen === null
          ? `“${patch.action}” on ${type} asks this of every record already.`
          : `“${patch.action}” on ${type} asks this of exactly these records already.`,
      );
}
const askedRefusal = (
  source: Source,
  entityId: string,
  when: Condition,
): string | null => {
  const made = compiledAskedWhen(source, entityId, when);
  return 'rule' in made ? made.rule : null;
};

/** What the approver reads of which records it is asked; nothing: of all. */
export const askedWords = (
  source: unknown,
  entityId: string,
  { askedWhen }: { readonly askedWhen?: Condition | undefined },
): string =>
  askedWhen
    ? ` It is asked only when ${askedWhenWords(source, entityId, askedWhen)}. Where that cannot be told, it is asked.`
    : '';

/**
 * Apply (note §2.2, §2.3): resolve the labels, refuse in one sentence, and add
 * the compiled guard. The X3 binder still admits or refuses it at compile.
 */
function applyRequirement(
  authored: Json,
  patch: Requirement,
  /** OUTSIDE-1-A1: it will be asked only of some records. */
  ofSome = false,
): Outcome | null {
  const source = authored as unknown as Source;
  const typeLabel = entityLabel(source, patch.entity);
  const entity = source.entities.find(
    (e) => e.entityId === patch.entity && e.lifecycle !== 'retired',
  );
  if (!entity)
    return invalid(
      `There is no record type "${patch.entity}" to put a rule on.`,
    );
  const machine = activeMachine(source, patch.entity);
  const transitions = (machine?.transitions ?? []) as Row[];
  const transition = transitions.find((t) =>
    same(String(t.label), patch.action),
  );
  if (!machine || !transition)
    return invalid(
      `"${typeLabel}" has no action "${patch.action}". Its actions are: ${transitions.map((t) => String(t.label)).join(', ') || 'none'}.`,
    );
  // PAY-FILE-1: the books issue this document themselves, and ask first what
  // says of itself that it may stand there.
  if (
    issuesOf(source).has(String(transition.transitionId)) &&
    STANDS_ON_ISSUE.has(patch.requires.kind)
  ) {
    const wrong = issueWaitProblem(source, patch.entity);
    if (wrong) return invalid(wrong);
    const condition = ownCondition(
      source,
      patch.entity,
      patch.requires as Parameters<typeof ownCondition>[2],
      patch.otherwise ?? 'refuse',
      {
        action: String(transition.label),
        from: ref(transition.fromState),
        stage: '',
      },
    );
    return typeof condition === 'string'
      ? invalid(condition)
      : addMoveCondition(source, machine, transition, condition, patch.message);
  }
  if (!guardable(source).has(String(machine.machineId)))
    return invalid(
      `"${String(transition.label)}" on ${typeLabel} is moved by the system, so it cannot wait for other records.`,
    );
  const target = ref(transition.toState);
  const entering = new Set(
    transitions
      .filter((t) => ref(t.toState) === target)
      .map((t) => String(t.transitionId)),
  );
  const bound = (source.operations ?? []).filter(
    (operation) =>
      operation.lifecycle !== 'retired' &&
      (operation.effect as Row | undefined)?.kind === 'transitionStateEffect' &&
      entering.has(ref((operation.effect as Row).transition)),
  );
  const boundIds = bound.map((operation) => String(operation.operationId));
  // A10: a customer decision moves the record in SQL and runs no guard
  // (0127); the compiler refuses a guard on it (documents.ts:305-317).
  const decided = (source.customerLinks ?? []).some((link) => {
    const purpose = link.purpose as Row | undefined;
    return (
      purpose?.kind === 'decide' &&
      [purpose.approveOperationId, purpose.declineOperationId].some((id) =>
        boundIds.includes(String(id)),
      )
    );
  });
  if (decided)
    return invalid(
      `"${String(transition.label)}" on ${typeLabel} is decided by the customer, so it cannot wait for other records. Remove the customer decision first.`,
    );
  if (!boundIds.length || boundIds.length > 16)
    return invalid(
      `"${String(transition.label)}" on ${typeLabel} is moved by the system, so it cannot wait for other records.`,
    );
  const requires = patch.requires;
  if (requires.kind === 'signed') {
    // A warning lets the move go ahead, so it could never wait.
    if (patch.otherwise === 'warn')
      return invalid(
        `A warning cannot wait for a signature. Let "${String(transition.label)}" on ${typeLabel} be refused until it is signed.`,
      );
    return applySignedMove(authored, patch, requires.field, {
      typeLabel,
      action: String(transition.label),
      target,
      boundIds,
    });
  }
  if (requires.kind === 'filesGiven') {
    const action = String(transition.label);
    const field = filesOf(source, patch.entity).find(
      (one) => one.fieldId === requires.field,
    );
    if (!field)
      return invalid(
        `${typeLabel} has no such place for files. Add a files field first.`,
      );
    if (patch.otherwise === 'warn')
      return invalid(
        `“${action}” on ${typeLabel} either needs “${field.label}” or it does not. A warning cannot ask for it.`,
      );
    if (
      (source.formulaRules ?? []).some(
        (rule) =>
          signedGuardField(rule as never) === field.fieldId &&
          (rule.boundOperationIds as string[]).some((id) =>
            boundIds.includes(id),
          ),
      )
    )
      return invalid(
        `“${action}” on ${typeLabel} already needs “${field.label}”.`,
      );
    addFieldGuard(
      authored,
      patch,
      action,
      boundIds,
      field.fieldId,
      patch.message ??
        `“${field.label}” is empty. Add a file there first, then press “${action}”.`,
    );
    return null;
  }
  if (requires.kind === 'whenThen') {
    const action = String(transition.label);
    if (patch.otherwise === 'warn')
      return invalid(
        `“${action}” on ${typeLabel} either waits for this or it does not. A warning cannot ask for it.`,
      );
    const rule: WhenThen = {
      ...(requires.when ? { when: requires.when } : {}),
      then: requires.then,
    };
    const offers = factOffers(source, patch.entity);
    const wrong = whenThenRefusal(offers, rule, 'action');
    if (wrong) return invalid(wrong);
    const words = whenThenWords(offers, rule);
    const message =
      patch.message ??
      `“${action}” waits: ${rule.when ? `${words[0]!.toLowerCase()}${words.slice(1)}` : words}`;
    if (message.length > 240)
      return invalid(
        'Write your own shorter sentence: the names are too long for this one.',
      );
    addGuardRule(authored, patch, action, {
      boundOperationIds: boundIds,
      message,
      fieldAnchors: [factAnchor(rule.then)],
      predicate: whenThenPredicate(offers, rule),
    });
    return null;
  }
  const otherwise = patch.otherwise ?? 'refuse';
  if (requires.kind === 'creditLimit') {
    if (otherwise === 'warn')
      return invalid(
        `The credit limit stops “${String(transition.label)}”. Name another action that lets a ${typeLabel} through instead of a warning everybody can pass.`,
      );
    if (patch.message !== undefined)
      return invalid(
        'This rule says what it found by itself; leave your own sentence empty.',
      );
    const wrong = applyCreditLimit(source, machine, transition, requires);
    return wrong ? invalid(wrong) : null;
  }
  if (requires.kind === 'billsPaid') {
    if (otherwise === 'warn')
      return invalid(
        `“${String(transition.label)}” waits until the bills are paid. Name another action that lets a ${typeLabel} go unpaid instead of a warning everybody can pass.`,
      );
    if (patch.message !== undefined)
      return invalid(
        'This rule says what it found by itself; leave your own sentence empty.',
      );
    const wrong = applyBillsPaid(source, machine, transition, requires);
    return wrong ? invalid(wrong) : null;
  }
  if (requires.kind === 'wordsAgreed') {
    if (otherwise === 'warn')
      return invalid(
        `“${String(transition.label)}” on ${typeLabel} either waits until somebody agreed or it does not. A warning cannot ask for it.`,
      );
    if (patch.message !== undefined)
      return invalid(
        'This rule says what it found by itself; leave your own sentence empty.',
      );
    const wrong = applyWordsAgreed(authored, transition, requires, {
      action: String(transition.label),
      type: typeLabel,
    });
    return wrong ? invalid(wrong) : null;
  }
  if (requires.kind !== 'linkedIn') {
    const condition = ownCondition(source, patch.entity, requires, otherwise, {
      action: String(transition.label),
      from: ref(transition.fromState),
      stage: String(
        ((machine.states ?? []) as Row[]).find(
          (state) => state.stateId === ref(transition.fromState),
        )?.label,
      ),
    });
    if (typeof condition === 'string') return invalid(condition);
    const loose = staysRefusal(
      source,
      typeLabel,
      machine,
      transition,
      condition,
    );
    return loose
      ? invalid(loose)
      : addMoveCondition(
          source,
          machine,
          transition,
          condition,
          patch.message,
          ofSome,
        );
  }
  const link = linkedLifecycles(source, patch.entity).find(
    (candidate) => candidate.link === requires.link,
  );
  if (!link) {
    const relation = (source.relations ?? []).find(
      (r) =>
        r.relationId === requires.link &&
        ref(r.sourceEntity) === patch.entity &&
        r.lifecycle !== 'retired',
    );
    const targetId = relation ? ref(relation.targetEntity) : null;
    return invalid(
      relation && targetId && activeMachine(source, targetId)
        ? `${entityLabel(source, targetId)} cannot be read here, so a move cannot wait for it.`
        : `${typeLabel} has no link "${requires.link}" to a record type with stages.`,
    );
  }
  const stateIds: string[] = [];
  const stateLabels: string[] = [];
  for (const wanted of requires.states) {
    const state = link.states.find((s) => same(s.label, wanted));
    if (!state)
      return invalid(
        `${link.targetLabel} has no stage "${wanted}". Its stages are: ${link.states.map((s) => s.label).join(', ')}.`,
      );
    if (stateIds.includes(state.stateId)) continue;
    stateIds.push(state.stateId);
    stateLabels.push(state.label);
  }
  // BOOKING-EDGES-1: a warning, or a rule an empty link passes, is a
  // condition of the move; the rule that always refuses stays an X3 guard.
  if (requires.whenEmpty || patch.otherwise === 'warn') {
    if (!requires.whenEmpty)
      return invalid(
        `A warning looks at the linked ${link.targetLabel} only where there is one. Allow ${actionInWords(String(transition.label))} when none is linked.`,
      );
    return addMoveCondition(
      source,
      machine,
      transition,
      {
        kind: 'linkedIn',
        relationId: link.link,
        stateIds,
        otherwise: patch.otherwise ?? 'refuse',
      },
      patch.message,
    );
  }
  const message =
    patch.message ??
    guardMoveDefaultMessage(
      typeLabel,
      String(transition.label),
      link.targetLabel,
      stateLabels,
    );
  if (message.length > 240)
    return invalid('Choose fewer stages: the sentence would be too long.');
  const operand = {
    schemaVersion: VALIDATION_NODE_VERSION,
    kind: 'path',
    relationIds: [link.link],
    fieldId: stateFieldOf(
      String(activeMachine(source, link.targetEntityId)!.machineId),
    ),
  };
  const comparisons = stateIds.map((stateId) => ({
    schemaVersion: VALIDATION_NODE_VERSION,
    kind: 'comparison',
    operator: 'equal',
    left: operand,
    right: {
      schemaVersion: VALIDATION_NODE_VERSION,
      kind: 'literal',
      scalar: { kind: 'text', value: stateId },
    },
  }));
  addGuardRule(authored, patch, String(transition.label), {
    boundOperationIds: boundIds,
    message,
    // X3 A8: a path-only guard anchors on the link it reads through.
    fieldAnchors: [link.link],
    predicate:
      comparisons.length === 1
        ? comparisons[0]
        : {
            schemaVersion: VALIDATION_NODE_VERSION,
            kind: 'any',
            terms: comparisons,
          },
  });
  return null;
}

/** A guard whose whole predicate is "this place of the record is filled". */
function addFieldGuard(
  authored: Json,
  patch: Requirement,
  action: string,
  boundOperationIds: readonly string[],
  field: string,
  message: string,
): void {
  addGuardRule(authored, patch, action, {
    boundOperationIds,
    message,
    fieldAnchors: [field],
    predicate: {
      schemaVersion: VALIDATION_NODE_VERSION,
      kind: 'required',
      operand: {
        schemaVersion: VALIDATION_NODE_VERSION,
        kind: 'field',
        fieldId: field,
        select: 'value',
      },
    },
  });
}

/** Adds one TRUE-only guard under the next free derived rule ID. */
function addGuardRule(
  authored: Json,
  patch: Requirement,
  action: string,
  rule: {
    readonly boundOperationIds: readonly string[];
    readonly message: string;
    readonly fieldAnchors: readonly string[];
    readonly predicate: unknown;
  },
): void {
  const namespace = namespaceOf(authored);
  const rules = (authored.formulaRules ?? []) as Row[];
  const prefix = `${namespace}:${GUARD_MOVE_RULE_LOCAL_PREFIX}${localOf(patch.entity).replace(/^custom_/u, '')}_${slug(action)}_`;
  let n = 1;
  while (rules.some((rule) => rule.ruleId === `${prefix}${String(n)}`)) n += 1;
  authored.formulaRules = [
    ...rules,
    {
      kind: 'validationRule',
      schemaVersion: VALIDATION_NODE_VERSION,
      ruleId: `${prefix}${String(n)}`,
      targetId: patch.entity,
      boundOperationIds: rule.boundOperationIds,
      trigger: {
        kind: 'afterDefaultsOrChangedFields',
        schemaVersion: VALIDATION_NODE_VERSION,
      },
      absence: {
        kind: 'validationThreeValued',
        schemaVersion: VALIDATION_NODE_VERSION,
      },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: rule.message,
      fieldAnchors: rule.fieldAnchors,
      predicate: rule.predicate,
    },
  ] as unknown as Json['formulaRules'];
}

/**
 * SIGNED-MOVE-1: the guard whose whole predicate is "this slot is signed".
 * The record's edits stop with it in the state the move reaches and after it
 * (signed-terms.ts); the compiler checks that the move lands where the record
 * cannot be edited.
 */
function applySignedMove(
  authored: Json,
  patch: Requirement,
  field: string,
  move: {
    readonly typeLabel: string;
    readonly action: string;
    readonly target: string;
    readonly boundIds: readonly string[];
  },
): Outcome | null {
  const source = authored as unknown as Source;
  const { typeLabel, action } = move;
  const signatures = signaturesOf(source, patch.entity);
  const signature = signatures.find((slot) => slot.field === field);
  if (!signature)
    return invalid(
      signatures.length
        ? `${typeLabel} has no signature slot "${field}". Its signature slots are: ${signatures.map((slot) => slot.label).join(', ')}.`
        : `${typeLabel} has no signature slot, so a move cannot wait for a signature. Add one first.`,
    );
  if (
    (source.formulaRules ?? []).some(
      (rule) =>
        signedGuardField(rule as never) === field &&
        (rule.boundOperationIds as string[]).some((id) =>
          move.boundIds.includes(id),
        ),
    )
  )
    return invalid(
      `"${action}" on ${typeLabel} already waits for “${signature.label}”.`,
    );
  if (move.target === ref(activeMachine(source, patch.entity)?.initialState))
    return invalid(
      `"${action}" returns ${typeLabel} to “${firstStateLabel(source, patch.entity)}”, where it can still be edited, so it cannot wait for a signature.`,
    );
  const message =
    patch.message ?? signedMoveDefaultMessage(action, signature.signerLabel);
  addFieldGuard(authored, patch, action, move.boundIds, field, message);
  settleEditLimits(authored, patch.entity);
  return null;
}

/** EVERY-LINKED-1: whether only people make and move records of this type. */
const canStay = (source: Source, entityId: string): boolean => {
  try {
    return keptByPeople(
      source,
      entityId,
      guardable(source),
      directlyWrittenEntityIds(source as never),
    );
  } catch {
    return false;
  }
};
function staysRefusal(
  source: Source,
  type: string,
  machine: Row,
  transition: Row,
  condition: MoveConditionDefinition,
): string | null {
  if (!('stays' in condition) || !condition.stays) return null;
  const action = `"${String(transition.label)}" on ${type}`;
  if (condition.otherwise !== 'refuse')
    return `${action} only warns, so nothing can be kept so afterwards. Let it refuse, or leave that out.`;
  if (!stagesBehind(machine, transition).length)
    return `${action} leads to the first stage, so ${type} is not finished by it and nothing can be kept so afterwards.`;
  const from = (source.relations ?? []).find(
    (r) => r.relationId === condition.relationId,
  );
  const child = ref(from?.sourceEntity);
  return canStay(source, child)
    ? null
    : `${entityLabel(source, child)} records are also made or moved by the system or by a customer, so they cannot be kept so on a finished ${type}.`;
}

/** A condition on the record itself, or why it cannot be asked of this type. */
function ownCondition(
  source: Source,
  entityId: string,
  requires: Exclude<
    GuardMovePatch['requires'],
    {
      kind:
        | 'linkedIn'
        | 'signed'
        | 'filesGiven'
        | 'creditLimit'
        | 'billsPaid'
        | 'wordsAgreed'
        | 'whenThen';
    }
  >,
  otherwise: 'refuse' | 'warn',
  move: Parameters<typeof recordFactCondition>[5],
): MoveConditionDefinition | string {
  const type = entityLabel(source, entityId);
  switch (requires.kind) {
    case 'linkedHereIn':
    case 'countedInFull':
    case 'textGiven':
    case 'linkedActive':
    case 'linksAgree':
    case 'numberGiven':
    case 'hasLine':
    case 'bankMatched':
    case 'noOther':
    case 'unchangedFor':
    case 'linkedHas':
    case 'planHolds':
      return recordFactCondition(
        source,
        entityId,
        type,
        requires,
        otherwise,
        move,
      );
    case 'notBooked':
      if (!isBookedType(source, entityId))
        return `No record books a ${type}, so it is never booked.`;
      if (requires.stockLeaves && !requires.nobodyHas)
        return `How the stock of a ${type} leaves is said only for an action that waits until nothing has it.`;
      if (
        requires.stockLeaves &&
        !stockOfType(source.operations ?? [], entityId)
      )
        return `A ${type} is not stock here, so no slip takes it out of stock.`;
      return {
        kind: 'notBooked',
        ...(requires.nobodyHas ? { nobodyHas: true } : {}),
        ...(requires.stockLeaves ? { stockLeaves: requires.stockLeaves } : {}),
        otherwise,
      };
    case 'partsTaken':
      return takeOperationOf(source, entityId)
        ? { kind: 'partsTaken', otherwise }
        : `The lines of ${type} are not taken from stock.`;
    case 'partsBack':
      return takeOperationOf(source, entityId)
        ? { kind: 'partsBack', otherwise }
        : `The lines of ${type} are not taken from stock.`;
    case 'partsBilled':
      return takenBillingOf(source, entityId).length
        ? { kind: 'partsBilled', otherwise }
        : `No button of ${type} bills what was taken from stock.`;
    case 'clocksStopped':
      return isClockedType(source, entityId)
        ? { kind: 'clocksStopped', otherwise }
        : `Nobody clocks in on ${type}.`;
    case 'linesIn': {
      const table = lineAnswersOf(source, entityId).find(
        (one) => one.relationId === requires.lines,
      );
      const choice = table?.choices.find((c) => c.fieldId === requires.field);
      if (!table || !choice)
        return `${type} has no line table with that choice.`;
      if (
        requires.when &&
        !table.flags.some((flag) => flag.fieldId === requires.when)
      )
        return `${table.label} has no such yes/no field.`;
      const values: string[] = [];
      for (const wanted of requires.answers) {
        const option = choice.options.find((o) => same(o.label, wanted));
        if (!option)
          return `${choice.label} has no answer "${wanted}". Its answers are: ${choice.options.map((o) => o.label).join(', ')}.`;
        if (!values.includes(option.id)) values.push(option.id);
      }
      return {
        kind: 'linesIn',
        relationId: table.relationId,
        ...(requires.when ? { whenFieldId: requires.when } : {}),
        fieldId: choice.fieldId,
        values,
        ...(requires.whenNone ? { whenNone: requires.whenNone } : {}),
        ...(requires.stays ? { stays: requires.stays } : {}),
        otherwise,
      };
    }
  }
}

/** JOB-GAPS-276: the preview and the approver's sentence. */
export function filesGivenPreview(
  typeLabel: string,
  actions: readonly string[],
  fieldLabel: string,
): string {
  const named = [...new Set(actions)];
  return `${named.length <= 1 ? (named[0] ?? '') : `${named.slice(0, -1).join(', ')} and ${named.at(-1)!}`} on ${typeLabel} is refused while “${fieldLabel}” on the record holds no file. It is asked wherever the action is made: on the page, from a list or a board, as a step of another action, or by the assistant.`;
}

/** The slot or the files field a guard this member wrote waits for, or null
 * for any other rule. */
export function signedGuardField(rule: {
  readonly ruleId: string;
  readonly predicate: unknown;
}): string | null {
  return String(rule.ruleId).includes(`:${GUARD_MOVE_RULE_LOCAL_PREFIX}`)
    ? requiredFieldOfRule(rule)
    : null;
}

/** Which link or count a condition asks about, where it names one. */
const askedOf = (one: MoveConditionDefinition) =>
  one.kind === 'linkedHas'
    ? `${one.throughRelationId ?? ''}|${one.relationId}`
    : one.kind === 'unchangedFor'
      ? `${one.relationId ?? ''}|${one.fieldId}`
      : one.kind === 'linksAgree'
        ? [one.relationId, one.theirRelationId, one.ownRelationId].join('|')
        : 'relationId' in one
          ? one.relationId
          : one.kind === 'countedInFull'
            ? one.measureId
            : one.kind === 'textGiven'
              ? one.fieldId
              : '';

const isNobodyHas = (one: MoveConditionDefinition) =>
  one.kind === 'notBooked' && one.nobodyHas === true;

/**
 * BOOKING-EDGES-1: writes the condition on every move into the same stage, as
 * the guard rule does. FORM-GAPS-1: a text is asked for by its own action
 * alone, so it is written on that one move. A move whose own linked step brings the linked record
 * into a wanted stage does not wait: the compiler decides that from the design
 * as it stands (`doneByOwnStep`), so the order of two changes never matters.
 */
function addMoveCondition(
  source: Source,
  machine: Row,
  transition: Row,
  condition: MoveConditionDefinition,
  message: string | undefined,
  ofSome = false,
): Outcome | null {
  const entityId = ref(machine.entity);
  const typeLabel = entityLabel(source, entityId);
  if (message !== undefined)
    return invalid(
      'This rule says what it found by itself; leave your own sentence empty.',
    );
  const moves = ((machine.transitions ?? []) as Row[]).filter((move) =>
    condition.kind === 'textGiven'
      ? move === transition
      : ref(move.toState) === ref(transition.toState),
  );
  for (const move of moves) {
    const had = (move.conditions ?? []) as MoveConditionDefinition[];
    // SELL-HOME-1: the wider question takes the place of the older one, and
    // never makes a refusal a warning. OUTSIDE-1-A1: asked only of some records
    // it stands beside the older one, which goes on being asked of every one.
    const older = had.findIndex(
      (one) =>
        condition.kind === 'notBooked' &&
        condition.nobodyHas &&
        one.kind === 'notBooked' &&
        !one.nobodyHas &&
        (ofSome ||
          condition.otherwise === 'refuse' ||
          one.otherwise === 'warn'),
    );
    const beside = older >= 0 && (ofSome || had.some(isNobodyHas));
    if (older >= 0 && !beside) {
      move.conditions = had.with(older, condition);
      continue;
    }
    if (
      had.some(
        (one, at) =>
          !(beside && at === older) &&
          one.kind === condition.kind &&
          askedOf(one) === askedOf(condition),
      )
    )
      return invalid(
        `"${String(move.label)}" on ${typeLabel} already looks at this.`,
      );
    if (had.length >= MAX_MOVE_CONDITIONS)
      return invalid(
        `"${String(move.label)}" on ${typeLabel} already looks at ${String(MAX_MOVE_CONDITIONS)} things.`,
      );
    move.conditions = [...had, condition];
  }
  return null;
}

/**
 * SELL-HOME-1: by which actions another record can have one of these, and which
 * actions move it and do not count, with the reason. Read from the steps alone,
 * by the same question the runtime asks (`stepDoes`), never from a name.
 */
export function holdersSentence(source: Source, entityId: string): string {
  const design = mergedSteps(source);
  const type = entityLabel(source, entityId);
  const machine = activeMachine(source, entityId);
  const moves = (machine?.transitions ?? []) as Row[];
  const stage = (id: string) =>
    String(
      ((machine?.states ?? []) as Row[]).find((state) => state.stateId === id)
        ?.label ?? id,
    );
  const stopped = machine
    ? blockedStatesOf(
        source.operations ?? [],
        entityId,
        stateFieldIdOf(machine),
      )
    : new Set<string>();
  const counted = new Set<string>();
  const not = new Set<string>();
  const links = new Set<string>();
  for (const own of design.stateMachines ?? []) {
    if (own.lifecycle === 'retired') continue;
    for (const move of (own.transitions ?? []) as Row[])
      for (const step of stepsOfMove(design, move)) {
        const operation = (source.operations ?? []).find(
          (one) => one.operationId === step.operationId,
        );
        const moved =
          step.operationKind === 'move' && operation?.lifecycle !== 'retired'
            ? moves.find(
                (one) =>
                  one.transitionId ===
                  ref((operation?.effect as Row | undefined)?.transition),
              )
            : undefined;
        if (!moved) continue;
        const [from, to] = [ref(moved.fromState), ref(moved.toState)];
        const does = stepDoes(
          { from, to, keeps: step.keeps, asked: step.rule !== undefined },
          move.cancels === true,
          stopped,
        );
        const action = `“${String(move.label)}” on ${entityLabel(source, ref(own.entity))}`;
        if (does === 'keeps') counted.add(action);
        else if (does === 'other')
          not.add(
            `${action}, because neither “${stage(from)}” nor “${stage(to)}” stops bookings`,
          );
        else if (does === 'asked' && stopped.has(to))
          not.add(`${action}, because a company rule decides about it`);
        if (does === 'keeps' || does === 'lets')
          links.add(String(step.relationId));
      }
  }
  // A record an action opens takes over what the first one had (`holdLinks`).
  for (let grown = links.size > 0; grown;) {
    grown = false;
    for (const { lifecycle, opens, label: action } of source.operations ?? []) {
      const { entityId: opened, header } = (opens ?? {}) as {
        entityId?: string;
        header?: { from: string; to: string }[];
      };
      if (lifecycle === 'retired' || !opened) continue;
      for (const { from, to } of header ?? [])
        if (links.has(from)) {
          counted.add(
            `a ${entityLabel(source, opened)} record that “${String(action)}” opens`,
          );
          if (links.has(to)) continue;
          links.add(to);
          grown = true;
        }
    }
  }
  return [
    counted.size
      ? `Beside a booking, these count as having a ${type}: ${[...counted].sort().join('; ')}.`
      : `Only bookings are looked at: no action of another record takes a ${type} into a stage that stops bookings.`,
    ...(not.size ? [`These do not count: ${[...not].sort().join('; ')}.`] : []),
    `A record that only links to a ${type} does not count either; a rule that waits for the records that link to it looks at those.`,
  ].join(' ');
}

/** SELL-HOME-1: the stages these actions lead to in which it can be booked. */
function stillBookable(
  source: Source,
  entityId: string,
  actions: readonly string[],
): string[] {
  const machine = activeMachine(source, entityId);
  if (!machine) return [];
  const stopped = blockedStatesOf(
    source.operations ?? [],
    entityId,
    stateFieldIdOf(machine),
  );
  const states = (machine.states ?? []) as Row[];
  const to = new Set(
    ((machine.transitions ?? []) as Row[])
      .filter((move) => actions.includes(String(move.label)))
      .map((move) => ref(move.toState)),
  );
  return states
    .filter(
      ({ stateId }) => to.has(String(stateId)) && !stopped.has(String(stateId)),
    )
    .map(({ label: stage }) => String(stage));
}

/** The sentence the form, the assistant and the approver read. */
export const moveConditionSentence = (
  ...of: Parameters<typeof wholeConditionSentence>
): string =>
  wholeConditionSentence(...of) +
  askedWords(of[0], of[1], of[3]) +
  // The limit is kept afterwards whatever the action asked (credit-limit-kept).
  (of[3].kind === 'creditLimit' && of[3].askedWhen
    ? ' That is about this action alone: once a record counts as agreed, a change that makes it worth more is held to the limit, whether or not it was asked here.'
    : '');
function wholeConditionSentence(
  source: Source,
  entityId: string,
  actions: readonly string[],
  condition: MoveConditionDefinition,
  /** Actions that bring the linked record there with their own step. */
  itself: readonly string[] = [],
): string {
  const type = entityLabel(source, entityId);
  const both = (labels: readonly string[]) =>
    labels.length <= 1
      ? (labels[0] ?? '')
      : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)!}`;
  const moves = both(actions);
  if (condition.kind === 'creditLimit')
    return creditLimitSentence(source, entityId, actions, condition);
  if (condition.kind === 'billsPaid')
    return billsPaidSentence(source, entityId, actions, condition);
  if (condition.kind === 'wordsAgreed')
    return wordsAgreedSentence(
      type,
      moves,
      condition,
      changeHistoriesOf(source).includes(entityId),
    );
  const ends =
    condition.otherwise === 'warn'
      ? 'warns the person, who may still confirm,'
      : 'is refused';
  if (
    condition.kind === 'linkedHereIn' ||
    condition.kind === 'countedInFull' ||
    condition.kind === 'textGiven' ||
    condition.kind === 'linkedActive' ||
    condition.kind === 'linksAgree' ||
    condition.kind === 'hasLine' ||
    condition.kind === 'bankMatched' ||
    condition.kind === 'noOther' ||
    condition.kind === 'unchangedFor' ||
    condition.kind === 'linkedHas' ||
    condition.kind === 'planHolds'
  )
    return recordFactSentence(source, entityId, type, moves, condition);
  if (condition.kind === 'notBooked') {
    if (!condition.nobodyHas)
      return `${moves} on ${type} ${ends} while the ${type} is booked (held, confirmed or handed over).`;
    return [
      `${moves} on ${type} ${ends} while a ${type} is booked (held, confirmed or handed over) or anything else has it. Each is named with its day, only to a person who may read it. A booking of any one of a kind is not looked at.`,
      holdersSentence(source, entityId),
      ...(stockOfType(source.operations ?? [], entityId)
        ? [
            condition.stockLeaves
              ? `This takes nothing out of stock. Before the yes the person reads that, and which slip does: ${condition.stockLeaves === 'sale' ? 'that of the sale' : 'a stock adjustment'}.`
              : 'This takes nothing out of stock, and it is not said by which slip the stock leaves, so the person reads nothing about stock.',
          ]
        : []),
      ...stillBookable(source, entityId, actions).map(
        (stage) =>
          `A ${type} in “${stage}” can still be booked: that stage does not stop bookings.`,
      ),
    ].join(' ');
  }
  if (condition.kind === 'partsTaken')
    return `${moves} on ${type} ${ends} while its lines ask for parts not yet taken from stock, or hold parts to put back.`;
  if (condition.kind === 'partsBack')
    return `${moves} on ${type} ${ends} while something taken from stock for its lines is not put back, or a slip waits. The parts are named with their value to a person who may read them.`;
  if (condition.kind === 'partsBilled')
    return `${moves} on ${type} ${ends} while something taken from stock for its lines, and not put back, is on no issued invoice, or a slip waits. A draft invoice does not count. The parts are named with their value to a person who may read them.`;
  if (condition.kind === 'clocksStopped')
    return [
      `${moves} on ${type} ${ends} while anybody is clocked in on it.`,
      ...clockedLines(source as LineHoursSource)
        .filter((lines) => lines.parent.entityId === entityId)
        .map((lines) => LINE_HOURS_SENTENCES.asked(lines.label, type)),
    ].join(' ');
  if (condition.kind === 'linesIn') {
    const table = lineAnswersOf(source, entityId).find(
      (one) => one.relationId === condition.relationId,
    );
    const choice = table?.choices.find((c) => c.fieldId === condition.fieldId);
    const flag = table?.flags.find((f) => f.fieldId === condition.whenFieldId);
    const answers = condition.values.map(
      (value) => choice?.options.find((o) => o.id === value)?.label ?? value,
    );
    return `${moves} on ${type} ${ends} while a line of ${table?.label ?? 'its lines'}${flag ? ` marked ${flag.label}` : ''} has no ${choice?.label ?? 'answer'}, or one other than ${stagesInWords(answers)}. The lines are named. A ${type} without any line ${condition.whenNone ? 'is not affected' : `${ends} too`}.${condition.stays ? ` ${staysSentence(type, table?.label ?? 'its lines')}` : ''}`;
  }
  const relation = (source.relations ?? []).find(
    (r) => r.relationId === condition.relationId,
  );
  const targetId = ref(relation?.targetEntity);
  const states = (activeMachine(source, targetId)?.states ?? []) as Row[];
  const linked = entityLabel(source, targetId);
  const wanted = stagesInWords(
    condition.stateIds.map((id) =>
      String(states.find((s) => s.stateId === id)?.label ?? id),
    ),
  );
  return [
    ...(actions.length
      ? [
          `${moves} on ${type} ${ends} while the linked ${linked} is not ${wanted}. A ${type} that links to none is not affected.`,
        ]
      : []),
    ...(itself.length
      ? [
          `${both(itself)} on ${type} does not wait: its own linked step makes the ${linked} ${wanted}, unless another record still holds it. If that step is taken off, it waits too.`,
        ]
      : []),
  ].join(' ');
}

/** Of which records it was asked until now, where that changes. */
const askedChange = (
  source: unknown,
  entityId: string,
  was: { readonly askedWhen?: Condition | undefined },
  now: { readonly askedWhen?: Condition | undefined },
): string =>
  JSON.stringify(was.askedWhen) === JSON.stringify(now.askedWhen)
    ? ''
    : was.askedWhen
      ? ` Until now it was asked only when ${askedWhenWords(source, entityId, was.askedWhen)}${now.askedWhen ? '' : '; now it is asked of every record'}.`
      : ' Until now it was asked of every record.';

/** The guard rules of which the records they are asked of change (render.ts). */
export function guardAskedLines(from: unknown, to: unknown): string[] {
  return ((to as Source).formulaRules ?? []).flatMap((rule) => {
    const was = ((from as Source).formulaRules ?? []).find(
      ({ ruleId }) => ruleId === rule.ruleId,
    );
    const change = was
      ? askedChange(from, String(rule.targetId), was, rule)
      : '';
    return change
      ? [
          `${guardMoveRuleSentence(to as Source, rule as never) ?? String(rule.message)}${change}`,
        ]
      : [];
  });
}

/** FACTS-1: said to the approver, never left out. */
export const MUTUAL_WAIT_UNCHECKED =
  'Not checked: whether actions of these record types could wait for each other for good. There are too many rules and linked steps between them to follow. Try each action once with two open records before you rely on it.';

/** The conditions a change adds or takes off, in words (render.ts). */
export function moveConditionLines(from: Source, to: Source): string[] {
  const listed = (source: Source) => {
    const found = new Map<
      string,
      {
        entityId: string;
        actions: string[];
        itself: string[];
        condition: MoveConditionDefinition;
      }
    >();
    for (const machine of source.stateMachines ?? [])
      if (machine.lifecycle !== 'retired')
        for (const move of (machine.transitions ?? []) as Row[])
          for (const condition of (move.conditions ??
            []) as MoveConditionDefinition[]) {
            // CHANGE-ACT: said with what the action asks for (`render.ts`).
            if (asksField(move, condition) && !condition.askedWhen) continue;
            const entityId = ref(machine.entity);
            const key = JSON.stringify([
              entityId,
              ref(move.toState),
              condition,
            ]);
            const one = found.get(key) ?? {
              entityId,
              actions: [],
              itself: [],
              condition,
            };
            (doneByOwnStep(source, move, condition)
              ? one.itself
              : one.actions
            ).push(String(move.label));
            found.set(key, one);
          }
    return found;
  };
  /** EVERY-LINKED-1: an action into the same stage that does not look. */
  const roundabout = (
    source: Source,
    one: { entityId: string; condition: MoveConditionDefinition },
    key: string,
  ) => {
    if (!('stays' in one.condition) || !one.condition.stays) return '';
    const [, end] = JSON.parse(key) as [string, string];
    const others = (
      (activeMachine(source, one.entityId)?.transitions ?? []) as Row[]
    ).filter(
      (move) =>
        ref(move.toState) === end &&
        !((move.conditions ?? []) as MoveConditionDefinition[]).some(
          (c) => JSON.stringify(c) === JSON.stringify(one.condition),
        ),
    );
    return others.length
      ? ` ${others.map((move) => `“${String(move.label)}”`).join(' and ')} on ${entityLabel(source, one.entityId)} leads to the same stage and does not look, so an unfinished one can still stand there.`
      : '';
  };
  const before = listed(from);
  const said = (one: { actions: string[]; itself: string[] } | undefined) =>
    JSON.stringify([one?.actions, one?.itself]);
  /** FACTS-1: a rule or a linked step changed, and there are too many. */
  const waits = (source: Source) => {
    const design = mergedSteps(source);
    return JSON.stringify(
      (design.stateMachines ?? [])
        .filter((machine) => machine.lifecycle !== 'retired')
        .flatMap((machine) =>
          ((machine.transitions ?? []) as Row[]).map((move) => [
            move.transitionId,
            move.conditions ?? [],
            stepsOfMove(design, move),
          ]),
        ),
    );
  };
  const unchecked =
    waits(from) !== waits(to) && mutualWaitUnchecked(to)
      ? [MUTUAL_WAIT_UNCHECKED]
      : [];
  /** OUTSIDE-1-A1: the same thing, asked of other records before. */
  const asIt = (key: string) => {
    const [of, end, one] = JSON.parse(key) as [string, string, Row];
    return JSON.stringify([of, end, wordsByTitle(whatItAsks(one))]);
  };
  const askedBefore = new Map(
    [...before].map(([key, one]) => [asIt(key), one]),
  );
  const wasAsked = (
    key: string,
    one: { condition: MoveConditionDefinition },
  ) => {
    const was = before.has(key) ? undefined : askedBefore.get(asIt(key));
    return was
      ? wordsChangedSentence(was.condition, one.condition) +
          askedChange(from, was.entityId, was.condition, one.condition)
      : '';
  };
  const lines = [...listed(to)].flatMap(([key, one]) =>
    said(before.get(key)) === said(one) &&
    roundabout(from, one, key) === roundabout(to, one, key)
      ? []
      : [
          moveConditionSentence(
            to,
            one.entityId,
            one.actions,
            one.condition,
            one.itself,
          ) +
            wasAsked(key, one) +
            roundabout(to, one, key),
        ],
  );
  return [...lines, ...unchecked];
}

/**
 * The shape of a guard this member wrote, read back from a compiled rule (the
 * preview, and the runtime that names the blocking record): one link, one
 * target state field, the wanted state IDs. Anything else is not ours.
 */
export function linkedInGuardShape(rule: {
  readonly ruleId: string;
  readonly predicate: unknown;
}): { relationId: string; fieldId: string; stateIds: string[] } | null {
  if (!String(rule.ruleId).includes(`:${GUARD_MOVE_RULE_LOCAL_PREFIX}`))
    return null;
  return linkedStatesOf(rule.predicate);
}

/** The labels of the moves a rule holds, in the order of the lifecycle. */
function guardedActions(
  definition: Source,
  rule: { targetId: string; boundOperationIds: readonly string[] },
): string[] {
  const own = activeMachine(definition, rule.targetId);
  const order = ((own?.transitions ?? []) as Row[]).map((t) =>
    String(t.transitionId),
  );
  const transitionOf = (operationId: string) =>
    ref(
      (
        (definition.operations ?? []).find((o) => o.operationId === operationId)
          ?.effect as Row | undefined
      )?.transition,
    );
  return [...rule.boundOperationIds]
    .sort(
      (a, b) => order.indexOf(transitionOf(a)) - order.indexOf(transitionOf(b)),
    )
    .map((operationId) => {
      const operation = (definition.operations ?? []).find(
        (o) => o.operationId === operationId,
      );
      const transition = ((own?.transitions ?? []) as Row[]).find(
        (t) =>
          t.transitionId ===
          ref((operation?.effect as Row | undefined)?.transition),
      );
      return String(transition?.label ?? operation?.label ?? operationId);
    });
}

/** A compiled signature guard that is taken off, in words (render.ts). */
export function signedGuardRemovedSentence(
  definition: Source,
  rule: Parameters<typeof guardMoveRuleSentence>[1],
): string | null {
  const signed = signedGuardField(rule);
  const slot = signaturesOf(definition, rule.targetId).find(
    ({ field }) => field === signed,
  );
  return slot
    ? noLongerWaitsWords(
        entityLabel(definition, rule.targetId),
        guardedActions(definition, rule),
        slot.label,
      )
    : null;
}

/** The preview of a compiled guard this member wrote (render.ts). */
export function guardMoveRuleSentence(
  ...of: Parameters<typeof wholeGuardSentence>
): string | null {
  const said = wholeGuardSentence(...of);
  return said === null ? null : said + askedWords(of[0], of[1].targetId, of[1]);
}
function wholeGuardSentence(
  definition: Source,
  rule: {
    ruleId: string;
    targetId: string;
    boundOperationIds: readonly string[];
    predicate: unknown;
    askedWhen?: Condition | undefined;
  },
): string | null {
  const shape = linkedInGuardShape(rule);
  const signed = signedGuardField(rule);
  const actions = guardedActions(definition, rule);
  if (!shape && !signed) {
    // FACTS-OF-DATES-1: a rule of "When …, then …" before an action.
    const words = String(rule.ruleId).includes(
      `:${GUARD_MOVE_RULE_LOCAL_PREFIX}`,
    )
      ? whenThenSentence(definition, rule.targetId, rule.predicate)
      : null;
    return words
      ? `${orAsAnd(stagesInWords(actions))} on ${entityLabel(definition, rule.targetId)} is refused unless this holds: ${words}`
      : null;
  }
  if (!shape) {
    const slot = signaturesOf(definition, rule.targetId).find(
      ({ field }) => field === signed,
    );
    if (!slot) {
      const files = filesOf(definition, rule.targetId).find(
        ({ fieldId }) => fieldId === signed,
      );
      return files
        ? filesGivenPreview(
            entityLabel(definition, rule.targetId),
            actions,
            files.label,
          )
        : null;
    }
    const typeLabel = entityLabel(definition, rule.targetId);
    return signedMovePreview(typeLabel, actions, slot.label, slot.signerLabel);
  }
  const relation = (definition.relations ?? []).find(
    (r) => r.relationId === shape.relationId,
  );
  if (!relation) return null;
  const targetId = ref(relation.targetEntity);
  const machine = activeMachine(definition, targetId);
  const states = (machine?.states ?? []) as Row[];
  const labelOfState = (id: string) =>
    String(states.find((s) => s.stateId === id)?.label ?? id);
  return `${guardMovePreview(
    entityLabel(definition, rule.targetId),
    actions,
    entityLabel(definition, targetId),
    shape.stateIds.map(labelOfState),
  )} ${guardMoveEmptyLinkSentence(actions[0] ?? '', entityLabel(definition, targetId))}`;
}
