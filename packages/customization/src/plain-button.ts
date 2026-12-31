/**
 * BUTTON-ACTS-1: the button of an engine's act as the platform words it, and IDs
 * that come from what they are of. On its own, so that a change kind can write
 * buttons without loading what drafts all of them.
 */
import { layoutDigest } from '../../canonical-model/src/layout.js';
import type {
  PopupOption,
  PopupRevision,
} from '../../canonical-model/src/popup-actions.js';

/** An ID that is the same however often the same change is drafted. */
export const fixedUuid = (of: unknown): string => {
  const hex = layoutDigest({ of });
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/** A button as the platform words it: every question is asked. */
export const plainButton = (
  option: PopupOption,
  label: string,
  everyPage = false,
): PopupRevision & {
  target: Extract<PopupRevision['target'], { kind: 'engineAction' }>;
} => {
  if (option.target.kind !== 'engineAction')
    throw new Error('Only an engine’s action has a button written for it.');
  const { action } = option.target;
  const [namespace, local] = option.surface.split(':surface.');
  return {
    schemaVersion: 'v6',
    surface: option.surface,
    slot: option.slot,
    ...(everyPage
      ? { place: 'everyPage' as const }
      : option.place && option.place !== 'record' && { place: option.place }),
    actionId: `${namespace!}:action.custom_${action.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}_${local!}`,
    revisionId: fixedUuid([option.surface, action]),
    predecessor: null,
    status: 'active',
    label: { schemaVersion: 'v6', text: label },
    target: option.target,
    inputs: option.fields.map((field) => ({
      schemaVersion: 'v6',
      binding: field.id,
      contractVersion: field.contractVersion,
      source: { schemaVersion: 'v6', kind: 'userEntry' },
    })),
  };
};
