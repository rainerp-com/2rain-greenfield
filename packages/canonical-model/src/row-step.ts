import { linkableMove } from './linked-step.js';
import { openItemRowSteps } from './open-item-row-step.js';
import { active, rows, target } from './record-fact.js';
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
  readonly kind: 'textFieldType' | 'moneyFieldType';
  readonly maximumLength?: number;
  /** Money: the field of the record that names its currency. */
  readonly currencyFieldId?: string;
  /** The fields of the record that take the same value when it is made. */
  readonly fills: readonly string[];
  /** Where the record keeps it afterwards, to find it again. */
  readonly keptIn?: string;
}
export interface RowStep {
  readonly kind: StepKind;
  readonly operationId: string;
  readonly label: string;
  readonly posts: boolean;
  /** Its engine shows its figures before the yes (`prepareIssueConfirmation`). */
  readonly reviewed?: true;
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
  /** The values of a stage field in which it is undone for good. */
  readonly gone?: {
    readonly fieldId: string;
    readonly values: readonly string[];
  };
  /** What it does, for whoever approves it. */
  readonly says: string;
}

export const ASKED = 'asked.';
export const askedColumn = (name: string): string => `${ASKED}${name}`;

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
    const move = linkableMove(def as never, String(op.operationId), entityId);
    const transition = rows(machine, 'transitions').find(
      (t) => t.transitionId === move?.transitionId,
    );
    return move &&
      !move.problem &&
      !move.needsApproval &&
      target(transition?.fromState) === first
      ? [
          {
            kind: 'move' as const,
            operationId: String(op.operationId),
            label: String(op.label),
            posts: false,
            asks: [],
            needs: [],
            writes: [],
            key: [],
            undo: null,
            says: `Each record then does “${String(op.label)}”, in the same step, under the right of the person who confirms.`,
          },
        ]
      : [];
  });
}

/** Everything the catalogue offers for a new record of this type. */
export const rowStepsOf = (
  def: unknown,
  entityId: string,
): readonly RowStep[] =>
  [...openItemRowSteps(def, entityId), ...moveRowSteps(def, entityId)].filter(
    ({ kind }) => STEP_CATALOG[kind].onRow,
  );
export const rowStepOf = (
  def: unknown,
  entityId: string,
  operationId: string,
): RowStep | undefined =>
  rowStepsOf(def, entityId).find((one) => one.operationId === operationId);
