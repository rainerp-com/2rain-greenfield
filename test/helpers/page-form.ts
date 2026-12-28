import assert from 'node:assert/strict';

import { pageText } from './visible-text.js';

const decoded = (text: string) =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/** What a form of a page would send now, found by a text that stands in it. */
export function formWith(html: string, mark: string): Record<string, string> {
  const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
    .map(([one]) => one)
    .find((one) => one.includes(mark));
  assert.ok(form, `no form with ${mark}: ${pageText(html).slice(0, 1500)}`);
  const fields: Record<string, string> = {};
  for (const [input] of form.matchAll(/<input\b[^>]*>/gu)) {
    const name = /\bname="([^"]+)"/u.exec(input)?.[1];
    // A box nobody ticked is not sent.
    if (name && (!/type="checkbox"/u.test(input) || / checked/u.test(input)))
      fields[decoded(name)] = decoded(
        /\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '',
      );
  }
  return fields;
}
