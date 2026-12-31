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
/** What the browser sends of the form as it stands: every box, menu and tick. */
export function sentBy(html: string): Readonly<Record<string, string>> {
  const form = /<form method="post" data-step-ask[^>]*>.*?<\/form>/su.exec(
    html,
  )?.[0];
  assert.ok(form, 'there is no form that asks');
  return Object.fromEntries([
    ...[...form.matchAll(/<input[^>]*>/gu)].flatMap(([box]) => {
      const name = attribute(box, 'name');
      return !name || (/ type="checkbox"/u.test(box) && !/ checked/u.test(box))
        ? []
        : [[name, attribute(box, 'value')]];
    }),
    ...[...form.matchAll(/(<select[^>]*>)(.*?)<\/select>/gsu)].map(
      ([, menu, options]) => [
        attribute(menu!, 'name'),
        attribute(
          /<option[^>]* selected[^>]*>/u.exec(options!)?.[0] ?? '',
          'value',
        ),
      ],
    ),
    ...[...form.matchAll(/(<textarea[^>]*>)(.*?)<\/textarea>/gsu)].map(
      ([, box, text]) => [attribute(box!, 'name'), plain(text!)],
    ),
  ]) as Record<string, string>;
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
/** The answer a person gives to a question by the words of one that is offered:
 * out of its menu, or typed as the browser completes it in a long list. */
export function pick(
  html: string,
  ask: string,
  words: string | RegExp,
): Readonly<Record<string, string>> {
  const box = new RegExp(`<input[^>]*name="find:${ask}"[^>]*>`, 'u').exec(
    html,
  )?.[0];
  if (!box) return { [`ask:${ask}`]: choiceOf(html, ask, words) };
  const list = attribute(box, 'list');
  const [, offered = ''] =
    new RegExp(`<datalist id="${list}">(.*?)</datalist>`, 'su').exec(html) ??
    [];
  const all = [...offered.matchAll(/<option[^>]*>[^<]*/gu)].map(([one]) => ({
    typed: attribute(one, 'value'),
    words: plain(one),
  }));
  const found = all.filter((one) =>
    typeof words === 'string' ? one.words === words : words.test(one.words),
  );
  assert.equal(
    found.length,
    1,
    `${ask}: ${all.map((o) => o.words).join('; ')}`,
  );
  return { [`find:${ask}`]: found[0]!.typed };
}
/** Everything that is offered for a question, as it is read. */
export function wordsOf(html: string, ask: string): readonly string[] {
  const box = new RegExp(`<input[^>]*name="find:${ask}"[^>]*>`, 'u').exec(
    html,
  )?.[0];
  if (!box) return choicesIn(html, ask).map(({ words }) => words);
  const [, offered = ''] =
    new RegExp(
      `<datalist id="${attribute(box, 'list')}">(.*?)</datalist>`,
      'su',
    ).exec(html) ?? [];
  return [...offered.matchAll(/<option[^>]*>[^<]*/gu)].map(([one]) =>
    plain(one),
  );
}
/** What stands in a box or a menu when the form opens. */
export function boxOf(html: string, ask: string): string {
  const input = new RegExp(
    `<input[^>]* ?name="(?:ask|find):${ask}"[^>]*>`,
    'u',
  ).exec(html)?.[0];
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
