import {
  canonicalAuthoredProjection,
  conditionReads,
  hasSource,
} from '../../canonical-model/src/index.js';
import { applyCustomizationPatches } from './apply.js';
import { settleEngineParts } from './apply/engine-written.js';
import {
  preparePatchForRecording,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';

/**
 * SMART-LIST-1: a drafted change as it is recorded: with the IDs the server
 * gives it, and with what it takes over of an engine written into it. What was
 * written before stays as it is, so recording a stored change again gives the
 * same bytes whatever engines declare by then. A change that is refused comes
 * back as it was: applying it says why.
 */
export function recordedChange(
  change: CustomizationPatch,
  parent?: Parameters<typeof canonicalAuthoredProjection>[0] &
    NonNullable<Parameters<typeof preparePatchForRecording>[1]>,
): CustomizationPatch {
  const prepared = preparePatchForRecording(change, parent);
  if (!parent) return prepared;
  const members = prepared.kind === 'changeSet' ? prepared.patches : [prepared];
  if (!members.some((member) => mayTakeOver(member, parent))) return prepared;
  const authored = canonicalAuthoredProjection(parent) as unknown as Record<
    string,
    unknown
  >;
  if (prepared.kind !== 'changeSet') {
    const settled = settleEngineParts(authored, prepared);
    return 'patch' in settled ? settled.patch : prepared;
  }
  // A member stands on what the ones before it made.
  const applied = applyCustomizationPatches(authored, [prepared]);
  return applied.status === 'applied'
    ? (applied.settled ?? prepared)
    : prepared;
}

/** `written`, and what a part of an engine brings (`writes`, PART-OPEN-1). */
const holdsWritten = (member: SingleCustomizationPatch): boolean =>
  'written' in member ||
  (member.kind === 'declareEnginePart' && 'writes' in member);

/** A change that came from outside, without what only drafting writes. */
export function withoutWritten(change: CustomizationPatch): CustomizationPatch {
  const plain = <T extends SingleCustomizationPatch>(member: T): T => {
    if (!holdsWritten(member)) return member;
    const { written, writes, ...rest } = member as T & {
      written?: unknown;
      writes?: unknown;
    };
    void written;
    void writes;
    return rest as unknown as T;
  };
  return change.kind === 'changeSet'
    ? change.patches.some(holdsWritten)
      ? { ...change, patches: change.patches.map(plain) }
      : change
    : plain(change);
}

function mayTakeOver(
  member: SingleCustomizationPatch,
  parent: { readonly surfaces?: readonly unknown[] },
): boolean {
  if (member.kind === 'saveListView')
    return (
      member.surface.includes(':source.') ||
      member.totals !== undefined ||
      member.days !== undefined ||
      member.columns.some((id) => id.includes(':figure.')) ||
      (member.conditions !== undefined &&
        conditionReads(member.conditions).some(({ kind }) => kind === 'engine'))
    );
  if (member.kind !== 'arrangeLayout') return false;
  const surface = (
    parent.surfaces as readonly { surfaceId: string; list?: unknown }[]
  )?.find(({ surfaceId }) => surfaceId === member.surface);
  return (
    !surface ||
    hasSource(surface.list) ||
    [
      ...(member.order ?? []),
      ...(member.hide ?? []),
      ...(member.relabel ?? []).map(({ field }) => field),
    ].some((id) => id.includes(':figure.'))
  );
}
