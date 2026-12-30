/** BOOKS-EASE-1: what a form offers for a question, as a person reads it. */
import assert from 'node:assert/strict';

const plain = (text: string) =>
  text
    .replace(/<[^>]*>/gu, ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .replace(/\s+/gu, ' ')
    .trim();
const attribute = (tag: string, name: string) =>
  plain(new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1] ?? '');

interface Offered {
  readonly id: string;
  readonly words: string;
}
/** The menu of a question. */
export function choicesIn(html: string, ask: string): readonly Offered[] {
  const [, menu] =
    new RegExp(`<select name="ask:${ask}"[^>]*>(.*?)</select>`, 'su').exec(
      html,
    ) ?? [];
  assert.ok(menu !== undefined, `there is no menu for ${ask}: ${plain(html)}`);
  return [...menu.matchAll(/<option[^>]*>[^<]*/gu)].flatMap(([one]) => {
    const id = attribute(one, 'value');
    return id ? [{ id, words: plain(one) }] : [];
  });
}
/** The one a person means by these words. */
export function choiceOf(
  html: string,
  ask: string,
  words: string | RegExp,
): string {
  const all = choicesIn(html, ask);
  const found = all.filter((one) =>
    typeof words === 'string' ? one.words === words : words.test(one.words),
  );
  assert.equal(
    found.length,
    1,
    `${ask}: ${all.map((o) => o.words).join('; ')}`,
  );
  return found[0]!.id;
}
/** What stands in a box or a menu when the form opens. */
export function boxOf(html: string, ask: string): string {
  const input = new RegExp(`<input[^>]* ?name="ask:${ask}"[^>]*>`, 'u').exec(
    html,
  )?.[0];
  if (input) return attribute(input, 'value');
  const [, menu] =
    new RegExp(`<select name="ask:${ask}"[^>]*>(.*?)</select>`, 'su').exec(
      html,
    ) ?? [];
  assert.ok(menu !== undefined, `nothing asks ${ask}`);
  return attribute(
    /<option[^>]* selected[^>]*>/u.exec(menu)?.[0] ?? '',
    'value',
  );
}
/** The rows that can be ticked for a question. */
export function ticksIn(
  html: string,
  ask: string,
): readonly (Offered & { readonly ticked: boolean })[] {
  return [
    ...html.matchAll(
      new RegExp(
        `<input type="checkbox" name="ask:${ask}@([^"]*)"[^>]*>`,
        'gu',
      ),
    ),
  ].map(([box, id]) => ({
    id: plain(id!),
    words: attribute(box, 'aria-label'),
    ticked: / checked/u.test(box),
  }));
}
