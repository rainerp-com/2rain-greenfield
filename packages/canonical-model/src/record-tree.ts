import { z } from 'zod';

import { compareCodeUnits } from './diagnostics.js';
import { isCustomizableRecordType } from './layout.js';
import { active, rows, target, type Json } from './record-fact.js';

/**
 * RECORD-TREE-1: a company says which links between its records lead up in a
 * tree: a part to the engine it is in, an engine to its machine, a machine to
 * its yard. One optional v6 key, `recordTrees`. The stored links stay the only
 * truth: no path is kept beside them. Which types stand in a tree follows from
 * its links. No type is named here, and a design without the key compiles to
 * the bytes it had.
 */

/** A lower runtime would let a record stand inside itself, without a word. */
export const RECORD_TREE_OPERATION_READER = 419;
export const MAX_RECORD_TREES = 16;
export const MAX_RECORD_TREE_LINKS = 32;
/** From a top down to the lowest record, both counted. */
export const RECORD_TREE_LEVELS = 20;

export const recordTreeSchemas = (id: z.ZodType<string>) => ({
  recordTrees: z
    .array(
      z.strictObject({
        treeId: id,
        label: z.string().trim().min(1).max(60),
        /** Each leads from a record to the one it stands in. */
        links: z.array(id).min(1).max(MAX_RECORD_TREE_LINKS),
      }),
    )
    .min(1)
    .max(MAX_RECORD_TREES)
    .refine(
      (all) => new Set(all.map((one) => one.treeId)).size === all.length,
      'recordTrees: one entry per tree',
    )
    .refine(
      (all) => all.every(({ links }) => new Set(links).size === links.length),
      'recordTrees: a link once in a tree',
    )
    .optional(),
});

export interface RecordTree {
  readonly treeId: string;
  readonly label: string;
  readonly links: readonly string[];
}
export const recordTreesOf = (def: unknown): readonly RecordTree[] =>
  rows(def, 'recordTrees').map((row) => ({
    treeId: String(row.treeId),
    label: String(row.label),
    links: (row.links as readonly unknown[]).map(String),
  }));
export const declaresRecordTrees = (def: unknown): boolean =>
  rows(def, 'recordTrees').length > 0;

const entityOf = (def: unknown, entityId: string) =>
  rows(def, 'entities').find((one) => one.entityId === entityId);

/** The links that can lead up: from one record a company may change to another,
 * never from a line, which goes with its record. A record of one company may
 * stand in one that all companies share, never the other way round. */
export function recordTreeLinks(def: unknown): readonly Json[] {
  const relations = rows(def, 'relations').filter(active);
  const lines = new Set(
    relations
      .filter((one) => one.ownership === 'parentScopedChild')
      .map((one) => target(one.sourceEntity)),
  );
  const stands = (entityId: string) =>
    isCustomizableRecordType(entityId) &&
    !lines.has(entityId) &&
    active(entityOf(def, entityId));
  return relations.filter(
    (one) =>
      one.ownership === 'reference' &&
      stands(target(one.sourceEntity)) &&
      stands(target(one.targetEntity)) &&
      (ofOneCompany(def, target(one.sourceEntity)) ||
        !ofOneCompany(def, target(one.targetEntity))),
  );
}
const ofOneCompany = (def: unknown, entityId: string) =>
  entityOf(def, entityId)?.companyOwnership === 'entityOwned';

/** Why these links make no tree, as a sentence; null when they do. */
export function recordTreeRefusal(
  def: unknown,
  tree: Pick<RecordTree, 'links'>,
): string | null {
  const can = new Set(
    recordTreeLinks(def).map((one) => String(one.relationId)),
  );
  const lacks = tree.links.find((id) => !can.has(id));
  if (lacks !== undefined)
    return `${lacks} cannot lead up in a tree. Choose links between record types you may change; the lines of a record go with it, and a record that all companies share cannot stand in one of a single company.`;
  return null;
}

/** The first tree of a design that cannot be, for the compiler. */
export function recordTreeProblem(
  def: unknown,
): { readonly treeId: string; readonly message: string } | null {
  for (const tree of recordTreesOf(def)) {
    const why = recordTreeRefusal(def, tree);
    if (why)
      return {
        treeId: tree.treeId,
        message: `The tree “${tree.label}”: ${why}`,
      };
  }
  return null;
}

/** A tree as a page, a write and a read are given it. */
export interface BoundRecordTree {
  readonly treeId: string;
  readonly label: string;
  readonly links: readonly {
    readonly relationId: string;
    readonly from: string;
    readonly to: string;
    /** What the record above is, for a sentence. */
    readonly toLabel: string;
  }[];
}
export const bindRecordTrees = (def: unknown): readonly BoundRecordTree[] => {
  const known = new Map(
    rows(def, 'relations').map((one) => [String(one.relationId), one]),
  );
  return recordTreesOf(def)
    .map(({ treeId, label, links }) => {
      const bound = [...links].sort(compareCodeUnits).map((relationId) => {
        const link = known.get(relationId);
        const to = target(link?.targetEntity);
        return {
          relationId,
          from: target(link?.sourceEntity),
          to,
          toLabel: String(entityOf(def, to)?.label ?? to),
        };
      });
      return {
        treeId,
        label,
        links: bound,
      };
    })
    .sort((a, b) => compareCodeUnits(a.treeId, b.treeId));
};
export const pinnedRecordTrees = (
  surfacePayload: unknown,
): readonly BoundRecordTree[] =>
  (
    surfacePayload as {
      readonly recordTrees?: readonly BoundRecordTree[];
    } | null
  )?.recordTrees ?? [];
