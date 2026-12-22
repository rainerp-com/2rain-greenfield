/**
 * BOM-1: "Fill lines from a linked record" (`declareLineFill`) over the X29
 * Pattern -> Sheet fixture. The member is the X29 hand-written fill, said
 * through Customize; its recorded ID is derived from the link.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { withoutDocumentPosting } from './without-document-posting.js';
import { fill, fillHostPatches, id } from './line-fill-fixture.js';
import type { Authored } from './line-totals-fixture.js';

/** The ID the member records for the Sheet's Pattern link. */
export const memberFillId = id('operation', 'sheet_fill_pattern');

/** The same fill, written by hand as X29 JSON (design read, amendment 4). */
export const handWrittenFill = { ...structuredClone(fill), id: memberFillId };

export function fillMember(over: Record<string, unknown> = {}) {
  return {
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: fill.targetEntity,
    lines: fill.targetLines,
    sourceLink: fill.sourceLink,
    sourceLines: fill.sourceLines,
    quantity: fill.scale.targetQuantityField,
    batch: fill.scale.sourceBatchField,
    map: structuredClone(fill.map),
    states: [...fill.allowedStates],
    ...over,
  };
}

export const firstParty = (): Authored =>
  withoutDocumentPosting(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  ) as Authored;

export function recorded(member: unknown): CustomizationPatch {
  return preparePatchForRecording(CustomizationPatchSchema.parse(member));
}

/** Apply the host chain, then the given members; the outcome as is. */
export function applyWith(
  members: readonly unknown[],
  extraHost: readonly unknown[] = [],
) {
  return applyCustomizationPatches(firstParty(), [
    ...fillHostPatches(false, {}, extraHost).map((p) =>
      CustomizationPatchSchema.parse(p),
    ),
    ...members.map(recorded),
  ]);
}

/** The host chain plus the member, applied. */
export function memberFixture(
  member: unknown = fillMember(),
  extraHost: readonly unknown[] = [],
) {
  const result = applyWith([member], extraHost);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return {
    authored: result.authored as Authored,
    bindings: result.permissionBindings,
  };
}
