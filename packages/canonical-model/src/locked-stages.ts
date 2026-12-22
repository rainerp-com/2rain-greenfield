/**
 * BOOKED-STAGES-1: a stage in which records cannot be edited, as the owner
 * says it on the stage (`editing: 'locked'`). The refusal itself is the
 * precondition of the record's update, which also guards every write of its
 * lines; the compiler refuses a release whose locked stage can still be
 * edited (`documents.ts`), so the word on the stage is never only a word.
 */

/**
 * A runtime below this rung does not know the setting, so it could publish a
 * later change that drops the refusal; a release with one is refused below it.
 */
export const LOCKED_STAGE_OPERATION_READER = 145;

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};

/** The locked states of one lifecycle, in its own order. */
export function lockedStatesOf(machine: unknown): string[] {
  return rows(machine, 'states')
    .filter((state) => state.editing === 'locked')
    .map((state) => String(state.stateId));
}

/** Whether any active lifecycle has a stage where records are not edited. */
export function declaresLockedStages(revision: unknown): boolean {
  return rows(revision, 'stateMachines').some(
    (machine) =>
      machine.lifecycle !== 'retired' && lockedStatesOf(machine).length > 0,
  );
}
