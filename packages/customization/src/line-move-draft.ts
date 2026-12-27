/**
 * LINES-MOVE-1: the line tables whose lines a button can move, for the
 * Customize form and the assistant, and the member both write. What can be
 * offered is asked of the same check that apply and the compiler use.
 */
import { z } from 'zod';

import {
  alongLinks,
  alwaysAgree,
  lineMoveProblem,
  lineTablesOf,
  movableStages,
} from '../../canonical-model/src/line-move.js';
import { relationLabels } from './relation-labels.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const ref = (value: unknown): string =>
  String((value as { targetId?: unknown } | null | undefined)?.targetId ?? '');

interface Choice {
  readonly id: string;
  readonly label: string;
}
export interface LineMoveTarget {
  readonly entity: string;
  readonly entityLabel: string;
  /** The line table's link to its record. */
  readonly lines: string;
  readonly linesLabel: string;
  /** Lines that belong to a moved one; all of them go along. */
  readonly along: readonly {
    readonly lines: string;
    readonly by: string;
    readonly label: string;
    readonly byLabel: string;
  }[];
  readonly stages: readonly Choice[];
  /** Always the same on both records: every customer and currency. */
  readonly always: readonly string[];
  /** Links and fields that can be asked to be alike, or copied. */
  readonly choices: readonly Choice[];
}

const id = z.string().min(1).max(200);
export const LineMoveDraft = z.strictObject({
  lines: id,
  whenStates: z.array(id).min(1).max(12).optional(),
  same: z.array(id).min(1).max(12).optional(),
  copy: z.array(id).min(1).max(24).optional(),
});
export const lineMoveName = 'Move chosen lines';

export function lineMoveTargets(definition: unknown): LineMoveTarget[] {
  const named = relationLabels(definition);
  return rows(definition, 'entities')
    .filter(
      ({ entityId, lifecycle }) =>
        lifecycle !== 'retired' && /:entity\.custom_/u.test(String(entityId)),
    )
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      const tables = lineTablesOf(definition, entityId);
      if (!tables.length) return [];
      const stages = movableStages(definition, entityId);
      const always = new Set(alwaysAgree(definition, entityId));
      const own = [
        ...rows(definition, 'relations').flatMap((r) =>
          r.lifecycle !== 'retired' &&
          r.ownership === 'reference' &&
          ref(r.sourceEntity) === entityId
            ? [{ id: String(r.relationId), label: named(String(r.relationId)) }]
            : [],
        ),
        ...rows(definition, 'fields').flatMap((f) =>
          f.lifecycle !== 'retired' && ref(f.entity) === entityId
            ? [{ id: String(f.fieldId), label: String(f.label) }]
            : [],
        ),
      ];
      return tables.flatMap((table) => {
        const links = alongLinks(definition, entityId, table.relationId, named);
        const along = links.filter(
          (one, at) =>
            links.findIndex((l) => l.entityId === one.entityId) === at,
        );
        const target = {
          kind: 'moveLines' as const,
          linesRelationId: table.relationId,
          ...(along.length && {
            along: along.map(({ relationId, byRelationId }) => ({
              relationId,
              byRelationId,
            })),
          }),
        };
        return lineMoveProblem(definition, {
          schemaVersion: 'v6',
          operationId: '',
          label: lineMoveName,
          sourceEntityId: entityId,
          ...(stages.length && { gateStateIds: stages.map((s) => s.id) }),
          target,
        }) === null &&
          // One button for each table.
          !rows(definition, 'documentGenerations').some(
            (g) =>
              (g.target as Row).kind === 'moveLines' &&
              (g.target as Row).linesRelationId === table.relationId,
          )
          ? [
              {
                entity: entityId,
                entityLabel: String(entity.label),
                lines: table.relationId,
                linesLabel: table.label,
                along: along.map((l) => ({
                  lines: l.relationId,
                  by: l.byRelationId,
                  label: l.label,
                  byLabel: l.byLabel,
                })),
                stages: stages.map((s) => ({ id: s.id, label: s.label })),
                always: own
                  .filter((one) => always.has(one.id))
                  .map((one) => one.label),
                choices: own.filter((one) => !always.has(one.id)),
              },
            ]
          : [];
      });
    });
}

export function draftLineMove(
  targets: readonly LineMoveTarget[],
  label: string,
  input: unknown,
): DeclareDocumentGeneration {
  const { lines, whenStates, same, copy } = LineMoveDraft.parse(input);
  const target = targets.find((one) => one.lines === lines);
  if (!target)
    throw new Error(
      targets.length
        ? `Choose listed lines to move: ${targets.map((one) => `${one.linesLabel} of ${one.entityLabel}`).join(', ')}.`
        : 'No record you built has lines that can be moved yet, or each has its button already.',
    );
  if (target.stages.length && !whenStates?.length)
    throw new Error(
      `Choose the stages of ${target.entityLabel} in which its lines may be moved: ${target.stages.map((s) => s.label).join(', ')}.`,
    );
  if (whenStates?.some((one) => !target.stages.some((s) => s.id === one)))
    throw new Error(`Choose listed stages of ${target.entityLabel}.`);
  if (
    [...(same ?? []), ...(copy ?? [])].some(
      (one) => !target.choices.some((c) => c.id === one),
    )
  )
    throw new Error(`Choose listed fields and links of ${target.entityLabel}.`);
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: target.entity,
    ...(whenStates && { gate: { states: whenStates } }),
    target: {
      kind: 'moveLines',
      lines,
      ...(target.along.length && {
        along: target.along.map(({ lines: table, by }) => ({
          lines: table,
          by,
        })),
      }),
      ...(same && { same }),
      ...(copy && { copy }),
    },
  });
}
