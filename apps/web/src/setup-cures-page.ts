/**
 * CURE-1: where fixes for one thing that does not fit are looked for. Customize
 * draws the page (`curesPanel`). Each fix is asked by itself, with everything it
 * changes, and a press writes an ordinary draft, which a person reads and approves.
 */
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import type {
  FoundCure,
  ToldCures,
} from '../../../packages/customization/src/config-cure-told.js';
import type { SetUpTelling } from './setup-findings-page.js';

export interface SetUpCuring {
  /** Fixes for one fault of a saved change, or of the live design (null). Absent:
   * nobody is offered one here. Null: nothing there for this person. */
  setupCures?(
    patchId: string | null,
    fault: string,
    actor?: TrustedRequestContext,
  ): Promise<ToldCures | null>;
}

/** STOP-1: small fixes that go into a change without being asked. */
export interface SetUpFixing {
  /** False or absent: every fix is asked. */
  readonly smallFixes?: boolean;
  /** The fix for this fault that may go in so; null: it is asked. */
  smallFix?(
    patchId: string,
    fault: string,
    actor?: TrustedRequestContext,
  ): Promise<FoundCure | null>;
}
/** So many go into one change; what is left is asked. */
const SMALL_FIXES = 3;

/**
 * STOP-1: the change that somebody just saved, with each small fix that it needs
 * written into it by the very person who saves it. It is an ordinary draft, which
 * says what went in and is approved as a whole; the change as it was sent is there
 * yet. Whatever breaks on the way, the change stands as it was saved.
 */
export async function withSmallFixes<
  T extends { readonly status: string; readonly patchId?: string },
>(
  service: SetUpFixing & SetUpTelling,
  saved: T & { readonly patchId: string },
  draft: (change: FoundCure['change']) => Promise<T>,
  actor?: TrustedRequestContext,
): Promise<{ readonly outcome: T; readonly went: readonly FoundCure[] }> {
  let outcome: T & { readonly patchId: string } = saved;
  const went: FoundCure[] = [];
  if (!service.smallFixes) return { outcome, went };
  try {
    while (went.length < SMALL_FIXES) {
      const said = await service.setupFindings?.(outcome.patchId, actor);
      if (said?.state !== 'checked') break;
      let fix: FoundCure | null | undefined;
      for (const { key } of said.brings) {
        fix = await service.smallFix?.(outcome.patchId, key, actor);
        if (fix) break;
      }
      if (!fix) break;
      const next = await draft(fix.change);
      if (next.status !== 'drafted' || next.patchId === undefined) break;
      outcome = { ...next, patchId: next.patchId };
      went.push(fix);
    }
  } catch (error) {
    // The names in it may be of something this person may not read.
    console.error('SMALL_FIX_FAILED', {
      error: error instanceof Error ? error.name : 'unknown',
    });
  }
  return { outcome, went };
}

/** In the place of a change: what is live. */
export const LIVE = 'live';
/** The address where fixes for a fault are looked for. */
export const curesAddress = (patchId: string | null, fault: string): string =>
  `/?${new URLSearchParams({ customize: '', setup: 'fix', of: patchId ?? LIVE, fault }).toString()}`;

/** What is asked for, from an address or a form; null: nothing of ours. */
export function curesAsked(
  of: string | null | undefined,
  fault: string | null | undefined,
): { readonly patchId: string | null; readonly fault: string } | null {
  if (!of || !fault || fault.length > 2_000) return null;
  if (of !== LIVE && !/^[0-9a-f-]{36}$/u.test(of)) return null;
  return { patchId: of === LIVE ? null : of, fault };
}
