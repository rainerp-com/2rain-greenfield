/**
 * The setup checker reports facts and links. Customize draws its panel.
 */
import type { ToldSetUp } from '../../../packages/canonical-model/src/config-told.js';
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import type { FindingRow } from './findings-list.js';

export interface SetUpTelling {
  /** What the check says of a saved change; null: of the live design. It
   * answers null where there is nothing for this person to read. */
  setupFindings?(
    patchId: string | null,
    actor?: TrustedRequestContext,
  ): Promise<ToldSetUp | null>;
}

/** STOP-1: the same of a new version of ours. Absent, or null: nothing is said. */
export interface VersionTelling {
  versionWaits?(actor?: TrustedRequestContext): Promise<string | null>;
  /** Of the version with this ID, or else of the one that waits. */
  versionFindings?(
    actor?: TrustedRequestContext,
    pin?: undefined,
    upgradeId?: string,
  ): Promise<ToldSetUp | null>;
}
export const VERSION_SETUP = '/?customize&setup=version';

/** The address of the one list for the live design. */
export const LIVE_SETUP = '/?customize&setup=live';

/** A part of Customize, and the forms that stand in it. */
export interface CustomizePlace {
  readonly id: string;
  readonly title: string;
  readonly content: string;
}
/** Where a fault is cured: the first part of Customize that has a form for one
 * of its changes. `editors`: by the name of an editor, the change it drafts. */
export function pageOf(
  changes: readonly string[],
  places: readonly CustomizePlace[],
  editors: Readonly<Record<string, string>>,
): FindingRow['page'] {
  for (const change of changes) {
    const marks = [
      `value="${change}"`,
      ...Object.entries(editors).flatMap(([name, kind]) =>
        kind === change ? [`name="${name}"`, `?customize&amp;${name}=`] : [],
      ),
    ];
    const at = places.find(({ content }) =>
      marks.some((mark) => content.includes(mark)),
    );
    if (at)
      return { href: `/?customize#${at.id}`, label: `Customize: ${at.title}` };
  }
  return undefined;
}
