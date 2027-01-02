/**
 * CURE-1: the page that offers fixes for one thing that does not fit. Each is
 * asked by itself, with everything it changes, and a press writes an ordinary
 * draft: a person still reads and approves it. Nothing is worked out here.
 */
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import {
  asSentence,
  CURE_GOES,
  CURE_TELLS,
  cureQuestion,
  type FoundCure,
  type ToldCures,
} from '../../../packages/customization/src/config-cure-told.js';
import { escapeHtml } from './html.js';

export interface SetUpCuring {
  /** Fixes for one fault of a saved change, or of the live design (null). Absent:
   * nobody is offered one here. Null: nothing there for this person. */
  setupCures?(
    patchId: string | null,
    fault: string,
    actor?: TrustedRequestContext,
  ): Promise<ToldCures | null>;
}

const LIVE = 'live';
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

const SAID = Object.freeze({
  looking:
    'Fixes are being looked for. Each one is tried on a copy, so this can take a minute.',
  notLooked:
    'It could not be worked out whether there is a fix. That stops nothing.',
  busy: 'Other fixes are being looked for just now. Look again in a minute.',
  gone: 'This is not found any more in what you were reading. What is live, or the change, is another by now.',
});

const list = (
  [kind, title]: (typeof CURE_TELLS)[number],
  cure: FoundCure,
): string => {
  const all = cure.changes[kind];
  return all.length
    ? `<h4>${escapeHtml(title)}</h4><ul data-cure-tells="${kind}">${all
        .map(
          (one) =>
            `<li>${escapeHtml(kind === 'money' ? one : asSentence(one))}</li>`,
        )
        .join('')}</ul>`
    : '';
};

/** `press`: the form of one button, as the page around it draws them. */
export function curesPanel(
  said: ToldCures,
  asked: { readonly patchId: string | null; readonly fault: string },
  press: (fields: Readonly<Record<string, string>>) => string,
): string {
  const again = `<p><a href="${escapeHtml(curesAddress(asked.patchId, asked.fault))}">Look again</a></p>`;
  if (said.state !== 'found')
    return `<section class="panel" data-setup-cures="${said.state}"><p role="status">${SAID[said.state]}</p>${said.state === 'gone' ? '' : again}</section>`;
  const { fault, cures, cut } = said;
  const cureHtml = (cure: FoundCure) =>
    `<section class="panel" data-setup-cure="${cure.goes}"><h3>${escapeHtml(cure.says)}</h3>${CURE_TELLS.map((one) => list(one, cure)).join('')}${
      asked.patchId === null
        ? ''
        : `<p data-cure-goes>${escapeHtml(CURE_GOES[cure.goes])}</p>`
    }<p data-cure-question><strong>${escapeHtml(cureQuestion(cure))}</strong></p>${press(
      { of: asked.patchId ?? LIVE, fault: asked.fault, cure: cure.id },
    )}</section>`;
  return `<section class="panel" data-setup-cures="found"><p>${escapeHtml(fault)}</p>${
    cures.length
      ? '<p>Each of these was tried on a copy, and the check found nothing new. None of them goes in by itself: a press writes a draft, which somebody reads and approves like any other change.</p>'
      : '<p role="status" data-no-cure>No fix is known for this.</p>'
  }${cut ? '<p data-cures-cut>There are more ways than were tried.</p>' : ''}</section>${cures.map(cureHtml).join('')}`;
}
