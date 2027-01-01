/**
 * Rebuild an ending on the same parent before relying on it. The release
 * digest alone cannot tell whether the right change ended. Two changes can
 * have the same effect today and different effects after the next upgrade.
 */
import { canonicalize } from '../../canonical-model/src/index.js';
import { withoutEngineButtons } from './engine-button-draft.js';
import { parseCustomizationPatch } from './patch.js';
import { recordedChange, withoutWritten } from './recorded-change.js';
import { authoredFromStored } from './stored-set-replay.js';
import type { LiveChange } from './what-stands.js';

/** Only the request is input. Recompute the description, companion changes,
 * what is left behind and every edit, including a packed difference. */
export async function reproducesLiveChange(
  stored: LiveChange,
  parent: NonNullable<Parameters<typeof recordedChange>[1]>,
  replay: (sent: LiveChange) => Promise<LiveChange | null>,
): Promise<boolean> {
  const { kind, of, member, old } = stored;
  const request: LiveChange = {
    kind,
    of,
    ...(member !== undefined && { member }),
    ...(old !== undefined && { old }),
  };
  if (stored.instead) {
    const parsed = parseCustomizationPatch(stored.instead);
    if (parsed.status !== 'parsed') return false;
    const authored = authoredFromStored(parsed.patch);
    if (
      !authored ||
      authored.kind === 'changeSet' ||
      authored.kind === 'declareLiveChange'
    )
      return false;
    request.instead = recordedChange(
      withoutEngineButtons(withoutWritten(authored)),
      parent,
    ) as unknown as Record<string, unknown>;
  }
  const made = await replay(request);
  return made !== null && canonicalize(made) === canonicalize(stored);
}
