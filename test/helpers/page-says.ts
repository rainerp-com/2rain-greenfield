/** WORDS-PLAIN: what the page of a refused press reads, as a person reads it. */
import { operationMessageRef } from '../../apps/web/src/gateway-error-codes.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { renderApplicationDiagnostic } from '../../apps/web/src/surface-runtime.js';
import { pageText } from './visible-text.js';

export function pageSays(refusal: unknown): string {
  const own = plainRefusalSentence(refusal);
  if (own) return own;
  const { html } = renderApplicationDiagnostic(
    422,
    operationMessageRef(refusal),
    refusal,
  );
  // The words under the heading; the frame around them is every page's.
  const said = /<\/h1>\s*<p[^>]*>([\s\S]*?)<\/p>/u.exec(html)?.[1];
  return pageText(said ?? html).trim();
}
/** The same of a press that has to be refused. */
export const saidOf = (press: Promise<unknown>): Promise<string> =>
  press.then(() => 'It went.', pageSays);
