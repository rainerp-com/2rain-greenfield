/**
 * OUTSIDE-1-A4: the page that shows the words an action asks a person to agree
 * to, before its yes. Every box is empty, also when the page is shown again.
 * What was ticked travels by the digest of the words that stood beside it.
 */
import type { WordsAsked } from '../../../packages/canonical-model/src/words-agreed.js';
import { escapeHtml } from './html.js';

const TICK = /^agree_([0-9a-f]{64})$/u;

/** The digests of the words this submission ticked. */
export const wordsTicked = (
  submission: Readonly<Record<string, unknown>>,
): readonly string[] =>
  Object.entries(submission).flatMap(([name, value]) => {
    const digest = TICK.exec(name)?.[1];
    return digest && value === 'yes' ? [digest] : [];
  });
export const isWordsTick = (name: string): boolean => TICK.test(name);

/** Which words still have to be read, and whether they are others than those
 * that were ticked; null: nothing. */
export function wordsStillToRead(
  asked: readonly WordsAsked[],
  ticked: readonly string[],
): { readonly words: readonly WordsAsked[]; readonly changed: boolean } | null {
  if (asked.every(({ digest }) => ticked.includes(digest))) return null;
  return {
    words: asked,
    changed: ticked.some(
      (digest) => !asked.some((one) => one.digest === digest),
    ),
  };
}

export function wordsQuestion(
  label: string,
  submission: Readonly<Record<string, string>>,
  requestUrl: string,
  { words, changed }: NonNullable<ReturnType<typeof wordsStillToRead>>,
): string {
  const { pathname, search } = new URL(
    requestUrl,
    'http://surface-runtime.local',
  );
  const action = escapeHtml(pathname + search);
  const kept = Object.entries(submission)
    .filter(
      ([name]) =>
        !isWordsTick(name) &&
        name !== 'confirmationGrant' &&
        name !== 'confirmed',
    )
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return `<main class="standalone__card" data-words-asked><h1>${escapeHtml(label)}</h1>${changed ? '<p role="alert">The words were changed since you read them. Nothing was agreed to and nothing was changed. These are the new ones.</p>' : ''}<p>Read this first. Your name, the time and these very words are kept with the record.</p><form method="post" action="${action}">${kept}${words
    .map(
      ({ digest, title, text }) =>
        `<section aria-labelledby="words_${digest}"><h2 id="words_${digest}">${escapeHtml(title)}</h2><p class="work-log-body">${escapeHtml(text)}</p><label><input type="checkbox" name="agree_${digest}" value="yes" required> I agree to “${escapeHtml(title)}”</label></section>`,
    )
    .join(
      '',
    )}<button class="primary-action" type="submit">Go on</button> <a class="secondary-action" href="${action}">Back to the record</a></form></main>`;
}
