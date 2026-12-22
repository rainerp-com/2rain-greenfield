import { isDeepStrictEqual } from 'node:util';
import {
  canonicalAuthoredProjection,
  canonicalize,
  normalizeApplicationPackage,
} from '@north-star/canonical-model';
import { isStaffFieldType } from '../../canonical-model/src/record-members.js';
import { applyCustomizationPatches } from './apply.js';
import { matchesCustomerCreditRefund } from './customer-credit-refund.js';
import {
  matchesLinkedDocument,
  receiptLineSource,
  staffChargeTargets,
  staffLineReferenceTargets,
  staffProgressTargets,
  staffSettlementTargets,
} from './linked-document-draft.js';
import {
  preparePatchForRecording,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';

/**
 * STAFF-PUBLISH-SET-1: several saved designs in one reviewed change. A set is
 * one ordinary `changeSet`; `designs` says which run of its members is which
 * saved design, in order, and which saved change each came from. The list is
 * a claim, never a permission: every reader rebuilds each design from its own
 * choices with the matcher a design sent alone must pass, on the application
 * the designs before it leave (`designSetProblem`).
 */
export type DesignSet = Extract<CustomizationPatch, { kind: 'changeSet' }> & {
  readonly designs: NonNullable<
    Extract<CustomizationPatch, { kind: 'changeSet' }>['designs']
  >;
};

/** One design of a saved change: the change alone, and where it was saved. */
export interface DesignPart {
  /** The saved change it came from; absent for the one first saved here. */
  readonly saved?: string;
  readonly change: CustomizationPatch;
}

/** A saved change as the set reads it. */
export interface SavedDesign {
  readonly patchId: string;
  readonly change: CustomizationPatch;
}

export function isDesignSet(change: CustomizationPatch): change is DesignSet {
  return change.kind === 'changeSet' && change.designs !== undefined;
}

/**
 * The designs of a saved change: itself, or each design a set lists. Null
 * when the list does not cover the members exactly, or names a design "first
 * saved here" anywhere but last.
 */
export function designParts(
  change: CustomizationPatch,
): readonly DesignPart[] | null {
  if (!isDesignSet(change)) return [{ change }];
  const parts: DesignPart[] = [];
  let at = 0;
  for (const [index, { saved, changes }] of change.designs.entries()) {
    const members = change.patches.slice(at, at + changes);
    if (
      members.length !== changes ||
      (saved === undefined && index !== change.designs.length - 1)
    )
      return null;
    at += changes;
    parts.push({
      ...(saved !== undefined && { saved }),
      change: members.length === 1 ? members[0]! : setOf(members),
    });
  }
  return at === change.patches.length ? parts : null;
}

const setOf = (
  patches: readonly SingleCustomizationPatch[],
): CustomizationPatch =>
  ({ kind: 'changeSet', patches: [...patches] }) as CustomizationPatch;

const membersOf = (
  change: CustomizationPatch,
): readonly SingleCustomizationPatch[] =>
  change.kind === 'changeSet' ? change.patches : [change];

/** What a design is called when it is saved again: its record type or field. */
export function designKey(change: CustomizationPatch): string {
  const [first] = membersOf(change);
  const fold = (value: string) => value.trim().toLowerCase();
  if (first?.kind === 'addRecordType') return 'recordType:' + fold(first.label);
  if (first?.kind === 'addField')
    return 'field:' + first.entity + ':' + fold(first.field.label);
  return 'change:' + canonicalize(change);
}

/** The key of the design a saved change adds: a set's own is its last. */
export function savedDesignKey(change: CustomizationPatch): string | null {
  const last = designParts(change)?.at(-1);
  return last ? designKey(last.change) : null;
}

/**
 * The saved changes, in the order given, as one set. A design two of them
 * share is taken once. `added` is a design not saved yet, built on them.
 */
export function composeDesignSet(
  saved: readonly SavedDesign[],
  added?: CustomizationPatch,
): DesignSet | null {
  const parts: DesignPart[] = [];
  const seen = new Set<string>();
  for (const row of saved) {
    const own = designParts(row.change);
    if (!own) return null;
    for (const part of own) {
      const bytes = canonicalize(part.change);
      if (seen.has(bytes)) continue;
      seen.add(bytes);
      parts.push({ saved: part.saved ?? row.patchId, change: part.change });
    }
  }
  if (added) parts.push({ change: added });
  if (parts.length < 2) return null;
  return {
    kind: 'changeSet',
    patches: parts.flatMap((part) => [...membersOf(part.change)]),
    designs: parts.map((part) => ({
      ...(part.saved !== undefined && { saved: part.saved }),
      changes: membersOf(part.change).length,
    })),
  } as DesignSet;
}

/** Whether two sets hold the same designs in the same order. */
export function sameDesigns(a: CustomizationPatch, b: CustomizationPatch) {
  const bytes = (change: CustomizationPatch) =>
    designParts(change)?.map((part) => canonicalize(part.change));
  const left = bytes(a);
  return left !== undefined && isDeepStrictEqual(left, bytes(b));
}

/**
 * Whether a saved design may be sent for review: rebuilt whole from the few
 * choices the signed-in Builder offers, on `authored`. A staff role never
 * matches: the database checks a role's delegation and counts its holders
 * only for a role sent alone.
 */
export function matchesStaffDesign(
  authored: unknown,
  change: CustomizationPatch,
): boolean {
  if (change.kind === 'addField')
    return (
      isStaffFieldType(change.field.type) &&
      isDeepStrictEqual(
        preparePatchForRecording({
          kind: 'addField',
          entity: change.entity,
          field: { type: change.field.type, label: change.field.label },
          screens: 'record',
        } as CustomizationPatch),
        change,
      )
    );
  return (
    change.kind === 'changeSet' &&
    change.designs === undefined &&
    (matchesCustomerCreditRefund(authored, change) ||
      matchesLinkedDocument(authored, change))
  );
}

/** The application after `change`, as the next design was drafted on it. */
export function authoredAfter(
  authored: unknown,
  change: CustomizationPatch,
): Record<string, unknown> | null {
  const applied = applyCustomizationPatches(
    authored as Record<string, unknown>,
    [change],
    undefined,
    true,
  );
  if (applied.status !== 'applied') return null;
  return canonicalAuthoredProjection(
    normalizeApplicationPackage(applied.authored),
  ) as unknown as Record<string, unknown>;
}

/**
 * The first design of a set that may not be sent, or null when every one may.
 * Each is judged by `matchesStaffDesign` on the application the ones before
 * it leave.
 */
export function designSetProblem(
  authored: unknown,
  parts: readonly DesignPart[],
): number | null {
  let base: unknown = authored;
  for (const [index, { change }] of parts.entries()) {
    if (!matchesStaffDesign(base, change)) return index;
    const next = authoredAfter(base, change);
    if (!next) return index;
    base = next;
  }
  return null;
}

function strings(value: unknown, found = new Set<string>()): Set<string> {
  if (typeof value === 'string') found.add(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, found);
  else if (typeof value === 'object' && value !== null)
    for (const v of Object.values(value)) strings(v, found);
  return found;
}

/**
 * The reads the Builder asks of an author before it offers what the designs
 * name: every query of each record type linked to, and of the lines behind a
 * document, order or delivery it builds on. It may ask for a line read a
 * plain link does not need; it never asks for fewer.
 */
export function designSetReads(
  authored: unknown,
  parts: readonly DesignPart[],
): readonly string[] {
  const reads = new Set<string>();
  let base: unknown = authored;
  for (const { change } of parts) {
    const named = strings(change);
    const targets = staffLineReferenceTargets(base);
    const readable = targets.map(({ target, label }) => ({ target, label }));
    for (const pick of [
      ...targets,
      ...staffChargeTargets(base, readable),
      ...staffProgressTargets(base, readable),
    ])
      if (pick.target.split('|').every((id) => named.has(id)))
        for (const id of pick.queries) reads.add(id);
    for (const pick of staffSettlementTargets(base, readable))
      if (named.has(pick.target))
        for (const target of targets)
          if (target.target === pick.party)
            for (const id of target.queries) reads.add(id);
    for (const { target } of targets)
      if (named.has(target))
        for (const source of [
          receiptLineSource(base, target),
          receiptLineSource(base, target, true),
        ])
          for (const id of source?.queries ?? []) reads.add(id);
    const next = authoredAfter(base, change);
    if (!next) break;
    base = next;
  }
  return [...reads];
}

/** What the author and the reviewer read above a set's changes. */
export function designSetText(titles: readonly string[]): string {
  return [
    `This review holds ${String(titles.length)} designs. They go live together or not at all, in this order:`,
    ...titles.map((title, index) => `${String(index + 1)}. ${title}`),
  ].join('\n');
}
