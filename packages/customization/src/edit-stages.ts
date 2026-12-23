/**
 * GREEN-TAG-1: the catalog the Customize form ("Where it can be edited")
 * reads: one target per record type you built whose lines are edited in some
 * of its stages, with the stages that can still be opened. The change is an
 * ordinary `extendLifecycle` member with `editableIn`, which the AI drafter
 * can propose with the same labels.
 */
import { editableStages } from './apply/lifecycle.js';
import { type Json, isTenantId, localOf } from './apply/shared.js';

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};

export interface EditStageTarget {
  readonly entity: string;
  readonly label: string;
  /** The stages it can be edited in today. */
  readonly open: readonly string[];
  /** The further stages the owner may open. */
  readonly stages: readonly string[];
}

const editorOf = (source: unknown, entity: string) =>
  rows(source, 'surfaces').find(
    (s) =>
      s.lifecycle !== 'retired' &&
      String(s.surfaceId).endsWith(`:surface.${localOf(entity)}_form`),
  )?.documentEditor as { editableStateIds?: string[] } | undefined;

export function editStageTargets(source: unknown): EditStageTarget[] {
  return rows(source, 'stateMachines')
    .flatMap((machine) => {
      const entity = String((machine.entity as Row | undefined)?.targetId);
      const host = rows(source, 'entities').find((e) => e.entityId === entity);
      const open = editorOf(source, entity)?.editableStateIds;
      if (
        machine.lifecycle === 'retired' ||
        !host ||
        host.lifecycle === 'retired' ||
        !isTenantId(entity) ||
        !open
      )
        return [];
      const states = rows(machine, 'states');
      const stages = states
        .filter((s) => !open.includes(String(s.stateId)))
        .map((s) => String(s.label))
        // Exactly the stages apply would open.
        .filter(
          (label) =>
            editableStages(source as Json, entity, [label], true) === null,
        );
      return stages.length
        ? [
            {
              entity,
              label: String(host.label ?? entity),
              open: states
                .filter((s) => open.includes(String(s.stateId)))
                .map((s) => String(s.label)),
              stages,
            },
          ]
        : [];
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The member for the ticked stages; throws the sentence the form shows. */
export function draftEditStages(
  targets: readonly EditStageTarget[],
  entity: string,
  stages: readonly string[],
) {
  const target = targets.find((t) => t.entity === entity);
  if (!target)
    throw new Error('Choose a record type whose stages can be opened.');
  const editableIn = target.stages.filter((stage) => stages.includes(stage));
  if (!editableIn.length || editableIn.length !== new Set(stages).size)
    throw new Error(
      `Tick at least one of these stages of ${target.label}: ${target.stages.join(', ')}.`,
    );
  return {
    kind: 'extendLifecycle' as const,
    entity,
    states: [],
    transitions: [],
    editableIn,
  };
}

/** What the review of a release says where a record type's stages opened. */
export function editStageSentences(from: unknown, to: unknown): string[] {
  return rows(to, 'stateMachines').flatMap((machine) => {
    const entity = String((machine.entity as Row | undefined)?.targetId);
    const before = editorOf(from, entity)?.editableStateIds;
    const now = editorOf(to, entity)?.editableStateIds;
    const opened = before && now?.filter((id) => !before.includes(id));
    if (!opened?.length) return [];
    const type = String(
      rows(to, 'entities').find((e) => e.entityId === entity)?.label ?? entity,
    );
    const names = rows(machine, 'states')
      .filter((s) => opened.includes(String(s.stateId)))
      .map((s) => String(s.label));
    return [editStageSentence(type, names)];
  });
}

export const editStageSentence = (type: string, stages: readonly string[]) =>
  `${type} and its lines can also be edited while it is ${stages.join(' or ')}. Whoever may edit it at its first stage may edit it there too, also the records already there, whatever was approved of them before.`;
