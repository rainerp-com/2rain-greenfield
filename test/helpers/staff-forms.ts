/**
 * OPEN-MORE-1: a signed-in person's own pages over HTTP: the way to a form of
 * Customize, and an ordinary form of records, filled in as it was served.
 */
import assert from 'node:assert/strict';

import type { PageAnswer } from './engine-press.js';
import { visibleText, withoutElement } from './visible-text.js';

export type Visit = (
  path: string,
  form?: Record<string, string>,
) => Promise<PageAnswer & { readonly location?: string }>;

const plain = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** What a page says, without its scripts. */
export const pageSays = (html: string, most = 4000) =>
  visibleText(
    withoutElement(
      /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html,
      'script',
    ).replaceAll('<', ' <'),
  )
    .replaceAll(/\s+/gu, ' ')
    .trim()
    .slice(0, most);
/** The hidden boxes of a piece of a page, but the token of a session. */
export const hiddenOf = (html: string) =>
  Object.fromEntries(
    [...html.matchAll(/<input [^>]*type="hidden"[^>]*>/gu)].flatMap(([tag]) => {
      const name = /name="([^"]+)"/u.exec(tag)?.[1];
      return name && name !== '_csrf'
        ? [[plain(name), plain(/value="([^"]*)"/u.exec(tag)?.[1] ?? '')]]
        : [];
    }),
  ) as Record<string, string>;
/** A form as it stands on the page: its hidden boxes, what is filled in, ticked
 * and chosen there, and the press itself. */
export const asServed = (form: string, press?: string) => {
  const sent = hiddenOf(form);
  for (const [tag] of form.matchAll(/<input [^>]*>/gu)) {
    const name = /name="([^"]+)"/u.exec(tag)?.[1];
    const ticks = /type="(?:checkbox|radio)"/u.test(tag);
    if (
      !name ||
      /type="hidden"/u.test(tag) ||
      (ticks && !/ checked/u.test(tag))
    )
      continue;
    sent[plain(name)] = plain(/value="([^"]*)"/u.exec(tag)?.[1] ?? '');
  }
  for (const [, name, options] of form.matchAll(
    /<select[^>]* name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gu,
  )) {
    const all = [...options!.matchAll(/<option value="([^"]*)"([^>]*)>/gu)];
    const chosen = all.find(([, , more]) => /selected/u.test(more!)) ?? all[0];
    if (chosen) sent[plain(name!)] = plain(chosen[1]!);
  }
  if (press) {
    const [, name, value] = new RegExp(
      `<button[^>]* name="([^"]+)" value="([^"]*)"[^>]*>${press}<`,
      'u',
    ).exec(form) ?? [undefined, undefined, undefined];
    assert.ok(name, `the form has no press “${press}”`);
    sent[name] = plain(value!);
  }
  return sent;
};
/** The choices of a menu, each by the words a person reads. */
export const optionsOf = (html: string, name: string) =>
  Object.fromEntries(
    [
      ...(
        new RegExp(
          `<select[^>]* name="${name.replaceAll(/[\\^$.*+?()[\]{}|]/gu, '\\$&')}"[^>]*>([\\s\\S]*?)</select>`,
          'u',
        ).exec(html)?.[1] ?? ''
      ).matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</gu),
    ].map(([, value, label]) => [plain(label!).trim(), plain(value!)]),
  ) as Record<string, string>;

/** The form of a kind in Customize, opened on what the page offers, by its words. */
export async function customizeForm(
  visit: Visit,
  kind: string,
  offer: RegExp,
): Promise<{ readonly html: string; readonly typed: Record<string, string> }> {
  const { html } = await visit('/?customize');
  const way = new RegExp(
    `name="changeKind" value="${kind}"[\\s\\S]*?</form>`,
    'u',
  ).exec(html)?.[0];
  assert.ok(way, `Customize has no way to ${kind}: ${pageSays(html)}`);
  const offers = optionsOf(way, 'offer');
  const at = Object.keys(offers).find((label) => offer.test(label));
  assert.ok(at, `${kind} offers only ${Object.keys(offers).join('; ')}`);
  const form = await visit(
    `/?customize=&changeKind=${kind}&offer=${offers[at]!}`,
  );
  return { html: form.html, typed: hiddenOf(form.html) };
}

/** An ordinary form of new records, saved as a person saves it: as it was served,
 * with these boxes filled in by their names. */
export async function saveNew(
  visit: Visit,
  type: string,
  values: Record<string, string>,
  links: Record<string, string> = {},
  company?: string,
): Promise<string> {
  const ns = 'northstar.app:';
  const path = `/?${new URLSearchParams({
    surface: `${ns}surface.${type}_form`,
    ...(company && {
      [`${ns}parameter.${type}_get_legal_entity_scope`]: company,
    }),
  }).toString()}`;
  const { html } = await visit(path);
  const form = /<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u.exec(
    html,
  )?.[1];
  assert.ok(form, `no form of ${type}: ${pageSays(html)}`);
  const sent = asServed(form);
  const recordId = sent.recordId;
  assert.ok(recordId, 'the form names no record');
  for (const [name, value] of Object.entries(values))
    sent[`value:${ns}field.${type}_${name}`] = value;
  for (const [name, value] of Object.entries(links))
    sent[`relation:${ns}relation.${type}_${name}`] = value;
  const saved = await visit(path, sent);
  assert.ok(
    saved.status === 200 || saved.status === 303,
    `${type} was not saved (${String(saved.status)}): ${pageSays(saved.html)}`,
  );
  assert.doesNotMatch(
    saved.html,
    /data-form-refusal|role="alert"/u,
    `${type} was refused: ${pageSays(saved.html)}`,
  );
  return recordId;
}
/** The address of a list, or of one record, in one company. */
export const pageOf = (
  type: string,
  company: string,
  more: Record<string, string> = {},
) => {
  const ns = 'northstar.app:';
  const { record } = more;
  return `/?${new URLSearchParams({
    surface: `${ns}surface.${type}_${record ? 'detail' : 'list'}`,
    [`${ns}parameter.${type}_${record ? 'get' : 'list'}_legal_entity_scope`]:
      company,
    ...more,
  }).toString()}`;
};
