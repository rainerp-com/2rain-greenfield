/**
 * STOP-FIXES-1: small fixes that go into a change while somebody saves it. Which ones may
 * is said in `packages/customization/src/fix-alone.ts`; here they are written into
 * the change, by the person who saves it, as an ordinary draft.
 */
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import type { FoundCure } from '../../../packages/customization/src/config-cure-told.js';
import type { SetUpTelling } from './setup-findings-page.js';

export interface SetUpFixing {
  /** False or absent: every fix is asked. */
  readonly smallFixes?: boolean;
  /** The fix for this fault that may go in so; null: it is asked. */
  smallFix?(
    patchId: string,
    fault: string,
    actor: TrustedRequestContext | undefined,
    waitMs: number,
  ): Promise<FoundCure | null>;
}
/** So many go into one change; what is left is asked. */
const SMALL_FIXES = 3;
/** So long somebody who saves waits for all of them together. */
const SMALL_FIXES_MS = 20_000;

/**
 * The change that somebody just saved, with each small fix that it needs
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
  waitMs = SMALL_FIXES_MS,
): Promise<{ readonly outcome: T; readonly went: readonly FoundCure[] }> {
  let outcome: T & { readonly patchId: string } = saved;
  const went: FoundCure[] = [];
  if (!service.smallFixes) return { outcome, went };
  const until = performance.now() + waitMs;
  const left = () => until - performance.now();
  try {
    while (went.length < SMALL_FIXES && left() > 0) {
      const said = await service.setupFindings?.(outcome.patchId, actor);
      // The check goes on behind it: its answer is there a moment later.
      if (said?.state === 'notInTime') continue;
      if (said?.state !== 'checked') break;
      let fix: FoundCure | null | undefined;
      for (const { key } of said.brings) {
        if (left() <= 0) break;
        fix = await service.smallFix?.(outcome.patchId, key, actor, left());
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
