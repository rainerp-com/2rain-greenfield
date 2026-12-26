/**
 * START-UNDO-1: the presses that a button can undo, for the Customize form and
 * the assistant, and the member both write. What can be offered is asked of the
 * same check that apply and the compiler use (`takeBackProblem`).
 */
import { z } from 'zod';

import {
  takeBackSentence,
  undoablePresses,
} from '../../canonical-model/src/press-undo.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};

export interface PressUndoTarget {
  readonly entity: string;
  readonly entityLabel: string;
  readonly press: string;
  readonly pressLabel: string;
  /** For an action: the actions that lead straight back; none for a button. */
  readonly backs: readonly { readonly id: string; readonly label: string }[];
  /** What the author reads, by the way back. */
  readonly says: string;
}

const id = z.string().min(1).max(200);
export const PressUndoDraft = z.strictObject({
  press: id,
  back: id.optional(),
});
export const pressUndoName = 'Undo this start';

export function pressUndoTargets(definition: unknown): PressUndoTarget[] {
  // A design without a button and without a step makes nothing.
  if (
    !rows(definition, 'documentGenerations').length &&
    !rows(definition, 'operations').some((op) => op.lineStock !== undefined)
  )
    return [];
  return rows(definition, 'entities')
    .filter(
      ({ entityId, lifecycle }) =>
        lifecycle !== 'retired' && /:entity\.custom_/u.test(String(entityId)),
    )
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      return undoablePresses(definition, entityId).map(
        ({ operationId, label, backs }) => ({
          entity: entityId,
          entityLabel: String(entity.label),
          press: operationId,
          pressLabel: label,
          backs: backs.map((one) => ({
            id: one.operationId,
            label: one.label,
          })),
          says: takeBackSentence(definition, {
            schemaVersion: 'v6',
            operationId: '',
            label: pressUndoName,
            sourceEntityId: entityId,
            target: {
              kind: 'takeBack',
              pressOperationId: operationId,
              ...(backs[0] && { backOperationId: backs[0].operationId }),
            },
          }),
        }),
      );
    })
    .sort((a, b) =>
      `${a.entityLabel} ${a.pressLabel}`.localeCompare(
        `${b.entityLabel} ${b.pressLabel}`,
      ),
    );
}

export function draftPressUndo(
  targets: readonly PressUndoTarget[],
  label: string,
  input: unknown,
): DeclareDocumentGeneration {
  const { press, back } = PressUndoDraft.parse(input);
  const target = targets.find((one) => one.press === press);
  if (!target)
    throw new Error(
      targets.length
        ? `Choose a listed press to undo: ${targets.map((one) => `“${one.pressLabel}” on ${one.entityLabel}`).join(', ')}.`
        : 'There is no press that can be undone yet. It needs a button that makes its records once, and an action that calls each of them off.',
    );
  const chosen =
    back ?? (target.backs.length === 1 ? target.backs[0]!.id : back);
  if (
    target.backs.length
      ? !target.backs.some((one) => one.id === chosen)
      : chosen !== undefined
  )
    throw new Error(
      target.backs.length
        ? `Choose the action that leads back: ${target.backs.map((one) => `“${one.label}”`).join(', ')}.`
        : `“${target.pressLabel}” does not change a stage, so no action leads back.`,
    );
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: target.entity,
    target: { kind: 'takeBack', press, ...(chosen && { back: chosen }) },
  });
}
