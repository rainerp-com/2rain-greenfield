/**
 * CURE-1: where fixes for one thing that does not fit are looked for. Customize
 * draws the page (`curesPanel`). Each fix is asked by itself, with everything it
 * changes, and a press writes an ordinary draft, which a person reads and approves.
 */
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import type { ToldCures } from '../../../packages/customization/src/config-cure-told.js';

export interface SetUpCuring {
  /** Fixes for one fault of a saved change, or of the live design (null). Absent:
   * nobody is offered one here. Null: nothing there for this person. */
  setupCures?(
    patchId: string | null,
    fault: string,
    actor?: TrustedRequestContext,
  ): Promise<ToldCures | null>;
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
