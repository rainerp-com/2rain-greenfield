/**
 * SCREENS-JOIN-1: a form of a served page, sent as a browser sends it: to its
 * own `action`, with every control that is its own, wherever it stands.
 */
import assert from 'node:assert/strict';

const unescaped = (text: string) =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
const attribute = (tag: string, name: string) => {
  const found = new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(tag);
  return found ? unescaped(found[1]!) : null;
};
/** What a browser would send for this form: its own controls and those that
 * stand elsewhere and name it, and the address it goes to. */
export function formOf(html: string, id: string) {
  const at = html.search(new RegExp(`<form\\b[^>]*\\sid="${id}"`, 'u'));
  assert.notEqual(at, -1, `the page has the form ${id}`);
  const end = html.indexOf('</form>', at);
  const values: Record<string, string> = {};
  for (const found of html.matchAll(
    /<(input|select|textarea)\b[^>]*>(?:([\s\S]*?)<\/\1>)?/gu,
  )) {
    const tag = /^<[^>]*>/u.exec(found[0])![0];
    const name = attribute(tag, 'name');
    const own = attribute(tag, 'form');
    const inside = found.index > at && found.index < end;
    if (!name || (own === null ? !inside : own !== id)) continue;
    if (/\stype="(?:checkbox|radio)"/u.test(tag) && !/\schecked/u.test(tag))
      continue;
    if (tag.startsWith('<select')) {
      const options = [
        ...found[0].matchAll(/<option value="([^"]*)"([^>]*)>/gu),
      ];
      values[name] = unescaped(
        (options.find((one) => one[2]!.includes('selected')) ??
          options[0])?.[1] ?? '',
      );
    } else
      values[name] = tag.startsWith('<textarea')
        ? unescaped(
            html.slice(
              found.index + tag.length,
              html.indexOf('</textarea>', found.index),
            ),
          )
        : (attribute(tag, 'value') ?? '');
  }
  return {
    action: attribute(/^<[^>]*>/u.exec(html.slice(at))![0], 'action')!,
    values,
  };
}
export type PostedForm = ReturnType<typeof formOf>;

/** Opens a page, and sends a form with what a person typed over it. */
export function sender(
  baseUrl: string,
  headers: Readonly<Record<string, string>> = {},
) {
  const { origin } = new URL(baseUrl);
  return {
    open: async (address: string) => {
      const answer = await fetch(new URL(address, baseUrl), {
        redirect: 'manual',
        headers,
      });
      const html = await answer.text();
      assert.equal(answer.status, 200, html.slice(0, 500));
      return html;
    },
    send: async (
      { action, values }: PostedForm,
      typed: Readonly<Record<string, string>> = {},
    ) => {
      const answer = await fetch(new URL(action, baseUrl), {
        method: 'POST',
        redirect: 'manual',
        headers: { ...headers, origin },
        body: new URLSearchParams({ ...values, ...typed }),
      });
      return {
        status: answer.status,
        location: answer.headers.get('location'),
        html: await answer.text(),
      };
    },
  };
}
type Answer = Awaited<ReturnType<ReturnType<typeof sender>['send']>>;

/** The refused page still holds the record, its update and the revision that
 * was posted, and says why. */
export function stillThatEdit(
  refused: Answer,
  posted: PostedForm,
  words: RegExp,
): PostedForm {
  assert.equal(refused.status, 422, refused.html.slice(0, 500));
  assert.match(refused.html, words);
  const again = formOf(refused.html, 'surface-record-form');
  for (const name of ['recordId', 'operationId', 'expectedRevision', 'rowList'])
    assert.equal(again.values[name], posted.values[name], name);
  return again;
}
