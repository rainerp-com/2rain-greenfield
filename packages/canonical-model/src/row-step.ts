import type { FileImportDesign } from './file-import.js';
import { accountRowSteps, pinnedAccountStep } from './account-row-step.js';
import { journalRowSteps, pinnedJournalSteps } from './journal-row-step.js';
import { linkableMove } from './linked-step.js';
import { mustFillOf } from './move-condition.js';
import {
  openItemRowSteps,
  pinnedOpenItemStep,
  type PinnedOperation,
} from './open-item-row-step.js';
import { active, rows, target, type Json } from './record-fact.js';
import { recordCodesOf } from './record-codes.js';
import { STEP_CATALOG, type StepKind } from './step-catalog.js';

/**
 * IMPORT-BOOKS-1: what the step catalogue offers for a record that was just
 * made from a row of somebody's list. An engine says it here for its own record
 * types; a block (a file of records, pasted rows, ticked rows) reads it and
 * knows no engine. Nothing here runs: each entry's
 * engine does (`StepEngine`), for whoever asks it.
 */
export interface RowStepAsk {
  readonly name: string;
  /** Stands beside the fields wherever columns are chosen. */
  readonly column: string;
  readonly label: string;
  readonly kind: 'textFieldType' | 'moneyFieldType' | 'enumFieldType';
  /** The choices of a list. */
  readonly options?: readonly {
    readonly optionId: string;
    readonly label: string;
  }[];
  readonly maximumLength?: number;
  /** Money: the field of the record that names its currency. */
  readonly currencyFieldId?: string;
  /** The fields of the record that take the same value when it is made. */
  readonly fills: readonly string[];
  /** Where the record keeps it afterwards, to find it again. */
  readonly keptIn?: string;
  /** A page may leave it out. */
  readonly optional?: true;
  /** The text of the record it stands in front of, where that is all that is
   * kept of it. */
  readonly before?: string;
  /** BOOKS-IN-1: said of a line and not of the record: it stands behind the text
   * of the record, with the number of its line. */
  readonly ofLine?: string;
}
export interface RowStep {
  readonly kind: StepKind;
  readonly operationId: string;
  readonly label: string;
  readonly posts: boolean;
  /** Its engine shows its figures before the yes (`prepareIssueConfirmation`). */
  readonly reviewed?: true;
  /** BOOKS-IN-1: it acts on a record with its lines, which this link leads
   * from: only a page whose rows are those lines has it. */
  readonly lines?: string;
  /** Its engine takes rows for a type of ours as for a company's own. */
  readonly builtIn?: true;
  /** Its operation has another step beside this one, so a page names its kind. */
  readonly byKind?: true;
  /** It makes no record: each row is an act on the company itself. */
  readonly act?: true;
  /** A list is one record, or one for each value of its key. The same value of
   * this column on two rows of one record is asked about by name, never added up
   * in silence; that its rows stand apart says nothing. */
  readonly once?: string;
  /** Whether such a record is there is the engine's to say, not that of its key:
   * others of the type have the same values in it. */
  readonly known?: 'byEngine';
  /** The date the engine gives the record (`starts.day` of its first reading). */
  readonly dated?: string;
  /** One row may say this word in place of its amount: it takes what makes both
   * sides of the record the same. */
  readonly rest?: string;
  /** What the list as a whole can be. The person says it, nothing guesses it. */
  readonly ways?: {
    readonly label: string;
    readonly choices: readonly {
      readonly id: string;
      readonly label: string;
    }[];
  };
  /** Its engine reads all records of a list together before any is made, and says
   * what each of them comes to (`StepEngine.turns`). */
  readonly turned?: true;
  /** Each record of a list stands on the one before: they are made one after
   * another, and go back the other way round. */
  readonly inOrder?: true;
  /** The text of the record that its engine writes then. */
  readonly memo?: string;
  /** So many lines one record may have. */
  readonly mostLines?: number;
  /** Numbers of the record or its lines that are money, with the field that
   * names their currency. */
  readonly amounts?: readonly {
    readonly fieldId: string;
    readonly currencyFieldId: string;
  }[];
  readonly asks: readonly RowStepAsk[];
  /** What it always sends beside what it asks. */
  readonly constants?: Readonly<Record<string, string>>;
  /** Fields and links without which it refuses: every row has them. */
  readonly needs: readonly string[];
  /** What it writes itself: never a column of somebody's list. */
  readonly writes: readonly string[];
  /** Two rows that are equal in all of these are one record. */
  readonly key: readonly string[];
  /** The operation that undoes it; none: it is not taken back with its list. */
  readonly undo: string | null;
  /** The entry of the catalogue that undoes it, where that is no button of its
   * own operation, and what it is told. */
  readonly undoneBy?: {
    readonly kind: StepKind;
    readonly answers: Readonly<Record<string, string>>;
    /** The answer that names another day, for what cannot go back on its own. */
    readonly day?: string;
  };
  /** The values of a stage field in which it is undone for good. */
  readonly gone?: {
    readonly fieldId: string;
    readonly values: readonly string[];
  };
  /** An amount of the record that others put on it: while it is not nothing, what
   * was done stays, with the reason in words. */
  readonly putOnIt?: { readonly fieldId: string; readonly says: string };
  /** What its way back does, for whoever presses it. */
  readonly undoes?: string;
  /** The same of those that go back on another day (`undoneBy.day`), which
   * stands in it as `{day}`. */
  readonly undoesLater?: string;
  /** What it does, for whoever approves it. */
  readonly says: string;
  /** A page for its rows to start from, which a company then changes. */
  readonly starts?: () => FileImportDesign | null;
}

export const ASKED = 'asked.';
export const askedColumn = (name: string): string => `${ASKED}${name}`;

const moveStep = (
  operationId: string,
  label: string,
  /** CHANGE-ACT: what it asks for and has to have. Each row makes a record, so
   * its columns say it, and the action finds it there. */
  needs: readonly string[],
): RowStep => ({
  kind: 'move',
  operationId,
  label,
  posts: false,
  asks: [],
  needs,
  writes: [],
  key: [],
  undo: null,
  says: `Each record then does “${label}”, in the same step, under the right of the person who confirms.`,
});

/** CHANGE-ACT: the design as it is for a move that asks for nothing, and what the
 * move has to have filled in. */
function withoutAsking(def: unknown, machine: Json, op: Json) {
  const transitionId = target((op.effect as Json | undefined)?.transition);
  const move = rows(machine, 'transitions').find(
    (one) => one.transitionId === transitionId,
  );
  const own = (one: Json) =>
    one.kind === 'textGiven' &&
    (one.asks === true ||
      rows(move, 'argumentFields').some((ref) => target(ref) === one.fieldId));
  if (
    !move ||
    (!rows(move, 'argumentFields').length &&
      !rows(move, 'conditions').some(own))
  )
    return { asked: def, needs: [] as string[] };
  const { argumentFields: _fields, conditions, ...bare } = move;
  void _fields;
  const left = rows({ conditions }, 'conditions').filter((one) => !own(one));
  return {
    asked: {
      ...(def as Json),
      stateMachines: rows(def, 'stateMachines').map((one) =>
        one === machine
          ? {
              ...one,
              transitions: rows(one, 'transitions').map((t) =>
                t === move
                  ? { ...bare, ...(left.length && { conditions: left }) }
                  : t,
              ),
            }
          : one,
      ),
    },
    needs: rows(move, 'conditions').flatMap((one) =>
      own(one) && one.otherwise === 'refuse' && one.askedWhen === undefined
        ? [String(one.fieldId)]
        : [],
    ),
  };
}

/** Moves out of the first stage. One that needs an approval, or posts, is not
 * offered: no figures of it stand on a page of rows. */
function moveRowSteps(def: unknown, entityId: string): RowStep[] {
  if (
    rows(def, 'postingRules').some(
      (rule) =>
        rule.sourceTypeId === entityId || rule.sourceEntityId === entityId,
    )
  )
    return [];
  const machine = rows(def, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
  if (!machine) return [];
  const first = target(machine.initialState);
  return rows(def, 'operations').flatMap((op) => {
    const { asked, needs } = withoutAsking(def, machine, op);
    const move = linkableMove(asked as never, String(op.operationId), entityId);
    const transition = rows(machine, 'transitions').find(
      (t) => t.transitionId === move?.transitionId,
    );
    return move &&
      !move.problem &&
      !move.needsApproval &&
      target(transition?.fromState) === first
      ? [moveStep(String(op.operationId), String(op.label), needs)]
      : [];
  });
}

/** SCAN-1: a new record gets the code its row brings, under the edit of its
 * type. The code stays with the record when the list is taken back, as the code
 * of any removed record does. */
const codeStep = (operationId: string): RowStep => {
  const { label, asks } = STEP_CATALOG.addCode.onRow!;
  return {
    kind: 'addCode',
    operationId,
    label,
    posts: false,
    asks: asks.map((ask) => ({
      name: ask.id,
      column: askedColumn(ask.id),
      label: ask.label,
      kind: 'textFieldType',
      ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
      fills: [],
    })),
    needs: [],
    writes: [],
    key: asks.map((ask) => askedColumn(ask.id)),
    undo: null,
    says: 'Each record then gets the code its row says, in the same step, under the right to edit it of the person who confirms. A code that is in use already refuses its row.',
  };
};
const codeRowSteps = (def: unknown, entityId: string): RowStep[] =>
  recordCodesOf(def).some((one) => one.entityId === entityId)
    ? rows(def, 'operations')
        .filter(
          (op) =>
            active(op) &&
            (op.effect as { kind?: string } | undefined)?.kind ===
              'updateRecordEffect' &&
            target((op.effect as { entity?: unknown }).entity) === entityId,
        )
        .map(({ operationId }) => String(operationId))
        .sort()
        .slice(0, 1)
        .map(codeStep)
    : [];

/** Everything the catalogue offers for a new record of this type. */
export const rowStepsOf = (
  def: unknown,
  entityId: string,
): readonly RowStep[] =>
  [
    ...openItemRowSteps(def, entityId),
    ...journalRowSteps(def, entityId),
    ...accountRowSteps(def, entityId),
    ...moveRowSteps(def, entityId),
    ...codeRowSteps(def, entityId),
  ].filter(({ kind }) => STEP_CATALOG[kind].onRow);
export const rowStepOf = (
  def: unknown,
  entityId: string,
  operationId: string,
  kind?: string,
): RowStep | undefined =>
  rowStepsOf(def, entityId).find((one) => isStep(one, operationId, kind));
/** An operation with one step is named by itself; of several, those beside the
 * first by their kind too. */
export const isStep = (
  one: Pick<RowStep, 'operationId' | 'kind' | 'byKind'>,
  operationId: string | undefined,
  kind: string | undefined,
): boolean =>
  one.operationId === operationId &&
  (one.byKind ? one.kind === kind : kind === undefined);

/**
 * The same of a pinned release, whose bytes name the operation and nothing of
 * the catalogue: what an entry asks and says is of today, so a word or an ask
 * of ours that changes never changes a release a company has.
 */
export function pinnedRowStep(
  operations: readonly (PinnedOperation & {
    readonly label?: string | undefined;
    readonly effect: {
      readonly kind: string;
      readonly entity?: { readonly targetId: string } | undefined;
    };
  })[],
  entityId: string,
  operationId: string,
  isText: (fieldId: string) => boolean,
  kind?: string,
): RowStep | undefined {
  const op = operations.find((one) => one.operationId === operationId);
  if (op?.lifecycle !== 'active') return undefined;
  if (op.openItem)
    return pinnedOpenItemStep(operations, entityId, operationId, isText);
  const own = [
    ...pinnedJournalSteps(op, entityId),
    ...pinnedAccountStep(op, entityId),
  ];
  if (own.length || kind !== undefined)
    return own.find((one) => isStep(one, operationId, kind));
  if (
    op.effect.kind === 'updateRecordEffect' &&
    op.effect.entity?.targetId === entityId
  )
    return codeStep(operationId);
  return op.effect.kind === 'transitionStateEffect' &&
    op.effect.entity?.targetId === entityId
    ? moveStep(operationId, op.label ?? STEP_CATALOG.move.onRow!.label, [
        ...mustFillOf(op.effect),
      ])
    : undefined;
}
