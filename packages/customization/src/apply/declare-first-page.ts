import {
  firstPageChoices,
  firstPagePartKey,
  type FirstPage,
} from '../../../canonical-model/src/first-page.js';
import { ownPageThatOpens } from '../../../canonical-model/src/own-page.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { applyOwnPage } from './own-page.js';
import { type Json, type Outcome, list, refusal, version } from './shared.js';

/**
 * FIRST-PAGE-1: the whole page of one role, or none. No role, permission,
 * list or record is written. PAGES-1: without a role it is a page of the
 * company's own (`own-page.ts`).
 */
export function applyFirstPage(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareFirstPage' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_FIRST_PAGE_INVALID', sentence);
  const { roleKey } = patch;
  if (roleKey === undefined) return applyOwnPage(authored, patch);
  if (
    [
      patch.page,
      patch.title,
      patch.roles,
      patch.opensFirstFor,
      patch.menu,
      patch.texts,
      patch.asks,
    ].some((one) => one !== undefined)
  )
    return refuse(
      'State the first page of a role by the role and its parts alone. For a page with a name, texts or more roles, leave the role out and name them in roles.',
    );
  const pages = (authored.firstPages ?? []) as FirstPage[];
  const before = pages.find((page) => page.roleKey === roleKey);
  const role = list(authored, 'staffRoles').find(
    (one) => one.roleKey === roleKey,
  );
  if (!role && !(before && patch.parts.length === 0))
    return refuse(`Choose a listed role (${roleKey}).`);
  const name = String(role?.label ?? roleKey);
  const opens = patch.parts.length
    ? ownPageThatOpens(authored, roleKey)
    : undefined;
  if (opens)
    return refuse(
      `“${name}” opens “${opens.title}” first already. Change that page first.`,
    );
  const choices = new Map(
    firstPageChoices(authored).map((one) => [one.value, one.part]),
  );
  const parts = patch.parts.map((value) => choices.get(value));
  const unknown = parts.indexOf(undefined);
  if (unknown >= 0)
    return refuse(
      patch.parts[unknown] === 'late'
        ? 'Nothing says by when a stage must be done yet. Add “When a stage is late” first.'
        : `Choose a listed part (${patch.parts[unknown]!}).`,
    );
  if (new Set(patch.parts).size !== patch.parts.length)
    return refuse('Choose each part once.');
  if (
    (before?.parts ?? []).map(firstPagePartKey).join('\n') ===
    patch.parts.join('\n')
  )
    return refuse(
      before
        ? `The first page of “${name}” is exactly this already.`
        : `“${name}” has no first page to take off. Choose what it shows.`,
    );
  const next = [
    ...pages.filter((page) => page !== before),
    ...(parts.length ? [{ schemaVersion: version, roleKey, parts }] : []),
  ];
  if (next.length) authored.firstPages = next;
  else delete authored.firstPages;
  return null;
}
