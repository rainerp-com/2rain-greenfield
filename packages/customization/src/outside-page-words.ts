import {
  outsidePagesOf,
  type OutsidePage,
} from '../../canonical-model/src/outside-page.js';
import { outsideFormsOf } from '../../canonical-model/src/outside-form.js';
import { outsideViewsOf } from '../../canonical-model/src/outside-view.js';

/** OUTSIDE-1: what the approver reads about a page: every word on it too. */
export function outsidePageSentences(from: unknown, to: unknown): string[] {
  const words = (def: unknown, one: OutsidePage) => {
    const parts = one.parts.map((part) => {
      if (part.kind === 'words') return `the text “${part.text}”`;
      if (part.kind === 'page')
        return `a button to “${outsidePagesOf(def).find((p) => p.pageId === part.pageId)?.title ?? part.pageId}”`;
      if ('formId' in part) {
        const form = outsideFormsOf(def).find((f) => f.formId === part.formId);
        const what = {
          form: 'the form',
          dates: 'the dates of the form',
          basket: 'what was kept for the form',
        }[part.kind];
        return `${what} “${form?.title ?? part.formId}”`;
      }
      const view = outsideViewsOf(def).find((v) => v.viewId === part.viewId);
      return `“${view?.title ?? part.viewId}” ${part.as === 'cards' ? 'as cards' : 'as a table'}`;
    });
    return `The page “${one.title}” (${one.address}) is for ${one.audience === 'everyone' ? 'everyone, also people nobody knows' : 'customers who are signed in'}${one.opensFirst ? '; a visit begins with it' : ''}. It shows ${parts.join(', then ')}.`;
  };
  const of = (def: unknown) =>
    new Map(outsidePagesOf(def).map((one) => [one.pageId, one]));
  const before = of(from);
  const after = of(to);
  const out: string[] = [];
  for (const [id, one] of after) {
    const old = before.get(id);
    const [is, was] = [words(to, one), old && words(from, old)];
    if (is !== was) out.push(was ? `${is} Before: ${was}` : is);
  }
  if (out.length)
    out.push(
      'Read the texts: they are what the company says to outsiders. This is only the page. No site or portal opens by it and nobody gets a right; staff can look at it as a preview.',
    );
  for (const [id, one] of before)
    if (!after.has(id))
      out.push(
        `The page “${one.title}” for people outside is taken off. Before: ${words(from, one)}`,
      );
  return out;
}
